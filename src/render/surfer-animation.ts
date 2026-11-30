import * as THREE from 'three';
import type { SurfState } from '../sim/surf.ts';

type SurferMode = SurfState['mode'];
const smooth = THREE.MathUtils.smootherstep;
const isPaddling = (mode: SurferMode) => mode === 'paddle' || mode === 'approach';

/** The sim clock drives the clips, so paused frames, photo mode and replay use the same pose. */
export function createSurferAnimator(body: THREE.Object3D, clips: THREE.AnimationClip[], skeleton: THREE.Skeleton) {
  const mixer = new THREE.AnimationMixer(body);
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

  const hips = skeleton.getBoneByName('Hips')!;
  const bones = skeleton.bones;
  const rootTrack = new THREE.VectorKeyframeTrack(hips.name+'.position',[0],hips.position.toArray());
  const rotationTracks = bones.map(bone => new THREE.QuaternionKeyframeTrack(bone.name+'.quaternion',[0],bone.quaternion.toArray()));
  const interrupted = mixer.clipAction(new THREE.AnimationClip('Interrupted',1,[rootTrack,...rotationTracks])).play();
  interrupted.paused = true;
  interrupted.weight = 0;
  const entryLength = actions.get('PaddleOutRight')!.getClip().duration;
  let previousTime = NaN, previousMode: SurferMode = 'float', previousSide = 0;
  let previousAge = 0, previousMount = 0;
  let transitionStart = 0, transitionLength = 0, lowRecovery = false, lowExit = false;

  function update(s: SurfState) {
    const elapsed = s.time - previousTime;
    const seek = !Number.isFinite(elapsed) || elapsed < 0 || elapsed > .35 || s.breakDirection !== previousSide;
    const paddle = isPaddling(s.mode);
    const side = s.breakDirection === 1 ? 'Right' : 'Left';
    if (seek) {
      transitionLength = 0;
      lowRecovery = lowExit = false;
    } else if (s.mode !== previousMode) {
      // Interrupted moves start from the pose actually visible on the previous frame.
      const stillProne = isPaddling(previousMode) || previousMode === 'catch' || previousMode === 'float'
        || (previousMode === 'popup' && previousAge < .33);
      if (s.mode === 'kickout') lowExit = stillProne;
      if (s.mode === 'recovery') lowRecovery = stillProne || (previousMode === 'kickout' && lowExit);
      const earlyCatch = s.mode === 'catch' && previousMount < .98;
      if (s.mode === 'kickout' || s.mode === 'recovery' || earlyCatch) {
        hips.position.toArray(rootTrack.values);
        bones.forEach((bone,i) => bone.quaternion.toArray(rotationTracks[i].values));
        transitionStart = s.time;
        transitionLength = s.mode === 'recovery' ? .24 : .18;
      }
    }

    for (const action of actions.values()) action.weight = 0;
    if (s.mode === 'float' || paddle) {
      const mount = s.paddlePosture;
      const seated = 1 - smooth(mount,0,.22);
      const strokes = smooth(mount,.72,1);
      sample('Lineup'+side,s.time,seated,true);
      sample('PaddleOut'+side,mount*entryLength,1-seated-strokes);
      sample('Paddle',s.time,strokes,true);
    } else if (s.mode === 'catch') {
      const brace = smooth(s.modeTime,0,.38);
      sample('Paddle',s.time,1-brace,true);
      sample('PopUp',0,brace);
    } else if (s.mode === 'popup') {
      sample('PopUp',s.modeTime);
    } else if (s.mode === 'ride') {
      const rail = THREE.MathUtils.clamp(s.bank/.43,-1,1);
      const weight = smooth(Math.abs(rail),0,1);
      const beat = s.rideTime + .35 * Math.sin(s.rideTime) * s.pitch;
      sample('Trim',beat,1-weight,true);
      sample(rail < 0 ? 'CarveLeft' : 'CarveRight',beat,weight,true);
    } else if (s.mode === 'kickout') {
      if (lowExit) sample('PopUp',0);
      else sample('KickOut',s.modeTime);
    } else {
      const length = lowRecovery ? entryLength : actions.get('Settle'+side)!.getClip().duration;
      const breathe = smooth(s.modeTime,length-.12,length+.32);
      if (lowRecovery) sample('PaddleOut'+side,entryLength-s.modeTime,1-breathe);
      else sample('Settle'+side,s.modeTime,1-breathe);
      sample('Lineup'+side,s.time,breathe,true);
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
    previousTime = s.time;
    previousAge = s.modeTime;
    previousMount = s.paddlePosture;
    previousMode = s.mode;
    previousSide = s.breakDirection;
  }
  return { body, update };
}
