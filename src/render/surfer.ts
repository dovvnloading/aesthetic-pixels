import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import surferUrl from '../art/plover-surfer.glb?url';
import type { SurfState } from '../sim/surf.ts';

const V = (x=0, y=0, z=0) => new THREE.Vector3(x,y,z);
const X = V(1,0,0), Y = V(0,1,0), Z = V(0,0,1);
type Pose = { rotations: THREE.Quaternion[]; pelvis: THREE.Vector3 };
type Position = [number, number, number];

export async function loadSurfer() {
  const { scene } = await new GLTFLoader().loadAsync(surferUrl);
  const mesh = scene.getObjectByName('Mesh0') as THREE.SkinnedMesh;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.skeleton.pose();
  scene.updateMatrixWorld(true);
  const bones = mesh.skeleton.bones;
  const named = new Map(bones.map(b => [b.name,b]));
  const joint = (name: string) => {
    const result = named.get(name);
    if (!result) throw new Error('Missing surfer joint ' + name);
    return result;
  };
  const hips = joint('Hips');
  const point = (b: THREE.Object3D) => b.getWorldPosition(V());
  const orientation = (b: THREE.Object3D) => b.getWorldQuaternion(new THREE.Quaternion());
  const snapshot = (): Pose => ({rotations:bones.map(b=>b.quaternion.clone()),pelvis:hips.position.clone()});
  const bind = snapshot();
  function restore() {
    bones.forEach((b,i)=>b.quaternion.copy(bind.rotations[i]));
    hips.position.copy(bind.pelvis);
    scene.updateMatrixWorld(true);
  }
  function rotateWorld(b: THREE.Bone, rotation: THREE.Quaternion) {
    const q = rotation.multiply(orientation(b));
    b.quaternion.copy(orientation(b.parent!).invert().multiply(q));
    b.updateWorldMatrix(false,true);
  }
  function aim(name: string, childName: string, direction: THREE.Vector3) {
    const b = joint(name);
    const current = point(joint(childName)).sub(point(b)).normalize();
    rotateWorld(b,new THREE.Quaternion().setFromUnitVectors(current,direction.normalize()));
  }
  function tilt(name: string, axis: THREE.Vector3, angle: number) {
    rotateWorld(joint(name),new THREE.Quaternion().setFromAxisAngle(axis,angle));
  }
  function pelvis(y: number, z: number, pitch: number) {
    hips.position.copy(hips.parent!.worldToLocal(V(0,y,z)));
    hips.updateWorldMatrix(false,true);
    tilt('Hips',X,pitch);
  }
  // Solve the actual exported thigh/shin lengths, keeping the foot planted.
  function plant(side: string, ankle: Position, pole: Position, toe: Position) {
    const upper = side+'UpLeg', lower = side+'Leg', foot = side+'Foot';
    const hip = point(joint(upper)), knee = point(joint(lower));
    const thigh = hip.distanceTo(knee), shin = knee.distanceTo(point(joint(foot)));
    const target = V(...ankle), line = target.clone().sub(hip);
    const d = THREE.MathUtils.clamp(line.length(),Math.abs(shin-thigh)+0.001,shin+thigh-0.001);
    line.normalize();
    const along = (thigh*thigh-shin*shin+d*d)/(2*d);
    const bend = V(...pole);
    bend.addScaledVector(line,-bend.dot(line)).normalize();
    const kneeOffset = line.clone().multiplyScalar(along).addScaledVector(bend,Math.sqrt(Math.max(0,thigh*thigh-along*along)));
    aim(upper,lower,kneeOffset);
    aim(lower,foot,target.sub(point(joint(lower))));
    aim(foot,side+'ToeBase',V(...toe));
  }
  function arm(side: string, upper: Position, lower: Position) {
    aim(side+'Arm',side+'ForeArm',V(...upper));
    aim(side+'ForeArm',side+'Hand',V(...lower));
  }
  function seated(direction: number) {
    restore();
    pelvis(.214,-.20,-.20);
    const far = direction === 1 ? 'Left' : 'Right', near = direction === 1 ? 'Right' : 'Left';
    plant(far,[direction*.115,.10,.443],[0,1,.18],[direction*.04,-.63,.92]);
    plant(near,[-direction*.175,.111,.162],[-direction*.20,1,1],[-direction*.10,-.72,.82]);
    // Rest the near hand on the raised knee and the far hand beside the hip.
    arm(near,[-direction*.22,-.93,.22],[direction*.14,-.25,.82]);
    arm(far,[direction*.18,-.98,-.20],[-direction*.06,-.98,-.10]);
    tilt('Head',Y,-direction*.20);
    return snapshot();
  }
  function stroke(phase: number) {
    restore();
    pelvis(.156,-.04,1.45);
    tilt('Spine01',X,-.10);
    tilt('neck',X,-.36);
    tilt('Head',X,-.35);
    for(const [index,side] of ['Left','Right'].entries()){
      const sign = index===0?1:-1, wave = Math.sin(phase + Math.PI*index), reach=Math.cos(phase+Math.PI*index);
      const lift=Math.max(0,-wave);
      arm(side,[sign*(.50+.36*lift),-.24+lift*.52,reach*.87],[sign*(.10+.28*lift),-.55+.82*lift,reach+.18]);
      aim(side+'UpLeg',side+'Leg',V(sign*.12,-.07,-1));
      aim(side+'Leg',side+'Foot',V(sign*.075,.17+.13*wave,-1));
      aim(side+'Foot',side+'ToeBase',V(sign*.03,-.22,-1));
    }
    return snapshot();
  }
  function standing(bank: number, low: boolean) {
    restore();
    pelvis(low?.44:.60-.055*Math.abs(bank),-.056,.13+(low?.34:0));
    const ankleY=.113;
    plant('Left',[.37,ankleY,.00],[.30,0,1],[.50,-.81,.73]);
    plant('Right',[-.32,ankleY,-.07],[-.21,0,1],[-.12,-.78,.8]);
    tilt('Spine02',Z,bank*.20);
    tilt('Spine01',Y,.24);
    tilt('neck',Y,.44);
    tilt('Head',Y,.37);
    arm('Left',[.96,-.36+bank*.36,.18],[.84,-.30+bank*.21,.43]);
    arm('Right',[-.98,-.21-bank*.42,.14],[-.80,-.21-bank*.31,.48]);
    return snapshot();
  }
  const rightSit=seated(1), leftSit=seated(-1), pulses=Array.from({length:8},(_,i)=>stroke(i*Math.PI/4));
  const low=standing(0,true), left=standing(-1,false), upright=standing(0,false), right=standing(1,false);
  restore();
  const body = new THREE.Group();
  body.add(scene);
  const interim = new THREE.Quaternion();
  const pelvisTarget=V();
  let lastTime=NaN, bodyYaw=0;
  function update(s: SurfState) {
    const paddle = ['paddle','approach','catch'].includes(s.mode);
    const ride = ['ride','kickout','popup'].includes(s.mode);
    const sit=s.breakDirection===1?rightSit:leftSit;
    let a=sit, b=sit, weight=0, desiredYaw=0;
    if(paddle){
      const cycle=(s.time*.82%1)*pulses.length, i=Math.floor(cycle);
      a=pulses[i]; b=pulses[(i+1)%pulses.length]; weight=cycle-i;
    }else if(ride){
      desiredYaw=-1.31;
      if(s.mode==='popup'){
        const t=THREE.MathUtils.smoothstep(s.modeTime,0,.8);
        a=t<.42?pulses[0]:low; b=t<.42?low:upright;
        weight=t<.42?t/.42:(t-.42)/.58;
        desiredYaw*=t;
      }else{
        a=upright; b=s.bank<0?left:right; weight=Math.min(1,Math.abs(s.bank)*2.15);
      }
    }
    const dt=s.time-lastTime;
    const alpha=!Number.isFinite(dt)||dt<0||dt>.27?1:1-Math.exp(-dt*16);
    bones.forEach((bone,i)=>{
      interim.slerpQuaternions(a.rotations[i],b.rotations[i],weight);
      bone.quaternion.slerp(interim,alpha);
    });
    hips.position.lerp(pelvisTarget.lerpVectors(a.pelvis,b.pelvis,weight),alpha);
    bodyYaw+=alpha*(desiredYaw-bodyYaw);
    body.rotation.y=bodyYaw;
    lastTime=s.time;
  }
  return {body,update};
}
