import * as THREE from 'three';
import {jointClearance} from './joint-clearance.ts';
import { PADDLE_CYCLE_SECONDS, type SurfState } from '../sim/surf.ts';
import {createSurferBalance} from './surfer-balance.ts';

type SurferMode = SurfState['mode'];
const smooth = THREE.MathUtils.smootherstep;
const isPaddling = (mode: SurferMode) => mode === 'paddle' || mode === 'approach';

/** The sim clock drives the clips, so paused frames, photo mode and replay use the same pose. */
export function createSurferAnimator(body: THREE.Object3D, clips: THREE.AnimationClip[], skeleton: THREE.Skeleton) {
  const mixer = new THREE.AnimationMixer(body);
  const balance=createSurferBalance(body,skeleton);
  const actions = new Map(clips.map(clip => {
    const action = mixer.clipAction(clip).play();
    action.paused = true;
    action.weight = 0;
    return [clip.name, action] as const;
  }));
  function sample(name: string, seconds: number, weight = 1, loop = false) {
    if (weight <= 0) return;
    const action = actions.get(name);
    if (!action) throw new Error('Missing surfer animation ' + name);
    const length = action.getClip().duration;
    action.time = loop ? THREE.MathUtils.euclideanModulo(seconds,length) : THREE.MathUtils.clamp(seconds,0,length);
    action.weight = weight;
  }

  const bones = skeleton.bones;
  const animatedTracks=new Set(clips.flatMap(clip=>clip.tracks.map(t=>t.name)));
  const transforms=bones.flatMap(bone=>(['position','scale'] as const)
    .filter(key=>animatedTracks.has(bone.name+'.'+key))
    .map(key=>({value:bone[key],track:new THREE.VectorKeyframeTrack(bone.name+'.'+key,[0],bone[key].toArray())})));
  const rotationTracks = bones.map(bone => new THREE.QuaternionKeyframeTrack(bone.name+'.quaternion',[0],bone.quaternion.toArray()));
  const mesh=body.getObjectByName('Mesh0') as THREE.SkinnedMesh;
  const weights=mesh.morphTargetInfluences!;
  const applyClearance=jointClearance(mesh);
  const shapeTrack=new THREE.NumberKeyframeTrack(mesh.name+'.morphTargetInfluences',[0],weights);
  const interrupted = mixer.clipAction(new THREE.AnimationClip('Interrupted',1,[...transforms.map(t=>t.track),shapeTrack,...rotationTracks])).play();
  interrupted.paused = true;
  interrupted.weight = 0;
  const entryLength = actions.get('PaddleOutRight')!.getClip().duration;
  let previousTime = NaN, previousMode: SurferMode = 'float', previousSide = 0;
  let previousAge = 0, previousMount = 0, catchMount = 1;
  let transitionStart = 0, transitionLength = 0;
  let lineupOrigin=0;
  const braceTime=.20;
  // The low recovery retraces mount -> glide -> brace -> pop in board space.
  // Reversing this path keeps a wet hand outside the rail at any interruption.
  let unwind: {start:number, distance:number, gatherAge:number, gatherMount:number, speed:number} | undefined;

  function gather(side:string,time:number,age:number,from:number) {
    const finish=smooth(age,0,braceTime);
    const mount=THREE.MathUtils.lerp(from,1,finish);
    const stroke=smooth(from,.92,1)*(1-finish);
    const seat=1-smooth(mount,0,.05);
    sample('Lineup'+side,time-lineupOrigin,seat,true);
    sample('PaddleOut'+side,mount*entryLength,Math.max(0,1-stroke-seat));
    sample('Paddle',time+(side==='Left'?PADDLE_CYCLE_SECONDS/2:0),stroke,true);
  }

  function update(s: SurfState) {
    balance.restore();
    const elapsed = s.time - previousTime;
    const seek = !Number.isFinite(elapsed) || elapsed < 0 || elapsed > .35 || s.breakDirection !== previousSide;
    const paddle = isPaddling(s.mode);
    const side = s.breakDirection === 1 ? 'Right' : 'Left';
    if (seek) {
      transitionLength = 0;
      unwind=undefined;catchMount=1;
      lineupOrigin=0;
    } else if (s.mode !== previousMode) {
      const exiting=s.mode==='kickout'||s.mode==='recovery';
      const low=isPaddling(previousMode)||previousMode==='float'||previousMode==='catch'||previousMode==='popup';
      if(!exiting)unwind=undefined;
      if(s.mode==='catch')catchMount=previousMount;
      if(exiting && low) {
        let distance=previousMount*entryLength, gatherAge=braceTime, gatherMount=previousMount;
        if(previousMode==='popup')distance=entryLength+braceTime+previousAge;
        else if(previousMode==='catch'){
          distance=entryLength+Math.max(0,previousAge-braceTime);
          gatherAge=Math.min(previousAge,braceTime);gatherMount=catchMount;
        } else if(previousMount>.92) {distance=entryLength;gatherAge=0;}
        const speed=s.mode==='recovery'?Math.max(1,(distance+braceTime-gatherAge)/2.04):1;
        unwind={start:s.time,distance,gatherAge,gatherMount,speed};
        transitionLength=0;
      } else if(exiting && !unwind) {
        for(const {track,value} of transforms)value.toArray(track.values);
        shapeTrack.values.set(weights);
        bones.forEach((bone,i) => bone.quaternion.toArray(rotationTracks[i].values));
        transitionStart = s.time;
        transitionLength = s.mode === 'recovery' ? .24 : .18;
      }
    }

    if(s.mode==='recovery' && !unwind){
      lineupOrigin=s.time-s.modeTime+actions.get('Settle'+side)!.getClip().duration;
    }
    for (const action of actions.values()) action.weight = 0;
    if (s.mode === 'float' || paddle) {
      const mount = s.paddlePosture;
      const seated = 1 - smooth(mount,0,.05);
      const strokes = smooth(mount,.92,1);
      sample('Lineup'+side,s.time-lineupOrigin,seated,true);
      sample('PaddleOut'+side,mount*entryLength,1-seated-strokes);
      sample('Paddle',s.time+(side==='Left'?PADDLE_CYCLE_SECONDS/2:0),strokes,true);
    } else if (s.mode === 'catch') {
      if(s.modeTime<braceTime)gather(side,s.time,s.modeTime,catchMount);
      else sample('Catch',s.modeTime-braceTime);
    } else if (s.mode === 'popup') {
      sample('PopUp',s.modeTime);
    } else if (s.mode === 'ride') {
      const rail = THREE.MathUtils.clamp(s.railAngle/.43,-1,1);
      const weight = smooth(Math.abs(rail),0,1);
      const beat = s.rideTime + .35 * Math.sin(s.rideTime) * s.pitch;
      sample('Trim',beat,1-weight,true);
      sample(rail < 0 ? 'CarveLeft' : 'CarveRight',beat,weight,true);
    } else if(unwind) {
      const t=(s.time-unwind.start)*unwind.speed,release=braceTime-unwind.gatherAge;
      if(t<release)gather(side,s.time,t+unwind.gatherAge,unwind.gatherMount);
      else {
        const distance=unwind.distance-(t-release);
        if(distance>entryLength+braceTime)sample('PopUp',distance-entryLength-braceTime);
        else if(distance>entryLength)sample('Catch',distance-entryLength);
        else {
          const breathe=smooth(-distance,0,.32);
          sample('PaddleOut'+side,distance,1-breathe);
          sample('Lineup'+side,s.time-lineupOrigin,breathe,true);
        }
      }
    } else if (s.mode === 'kickout') sample('KickOut',s.modeTime);
    else {
      const length=actions.get('Settle'+side)!.getClip().duration;
      const breathe=smooth(s.modeTime,length,length+.10);
      sample('Settle'+side,s.modeTime,1-breathe);
      sample('Lineup'+side,s.time-lineupOrigin,breathe,true);
    }
    interrupted.weight = 0;
    if (transitionLength > 0) {
      const t = smooth(s.time-transitionStart,0,transitionLength);
      if (t < 1) {
        for (const action of actions.values()) action.weight *= t;
        interrupted.weight = 1-t;
      } else transitionLength = 0;
    }
    mixer.update(0);
    const mount=actions.get('PaddleOut'+side)!;
    balance.apply(s,mount.weight*smooth(mount.time/entryLength,.06,.22));
    applyClearance?.();
    previousTime = s.time;
    previousAge = s.modeTime;
    previousMount = s.paddlePosture;
    previousMode = s.mode;
    previousSide = s.breakDirection;
  }
  return { body, update, applyClearance };
}
