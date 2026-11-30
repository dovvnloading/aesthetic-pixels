import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createSurferAnimator } from '../src/render/surfer-animation.ts';
import { SurfSimulation } from '../src/sim/surf.ts';

// Exercise the production loader, animation tracks and skin weights without a GPU.
async function rig() {
  const data=readFileSync(new URL('../src/art/plover-surfer.glb',import.meta.url));
  const end=20+data.readUInt32LE(12);
  const model=JSON.parse(data.toString('utf8',20,end));
  model.materials=[{}];
  const json=Buffer.from(JSON.stringify(model));
  const padding=Buffer.alloc((4-json.length%4)%4,32);
  const glb=Buffer.concat([data.subarray(0,20),json,padding,data.subarray(end)]);
  glb.writeUInt32LE(glb.length,8);
  glb.writeUInt32LE(json.length+padding.length,12);
  const {scene,animations}=await new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer,'');
  const mesh=scene.getObjectByName('Mesh0') as THREE.SkinnedMesh;
  return {scene,mesh,animations};
}

test('the exported paddle, balance and seated cycles close seamlessly', async()=>{
  const {animations}=await rig();
  const loops=['Paddle','Trim','CarveLeft','CarveRight','LineupLeft','LineupRight'];
  for(const name of loops){
    const clip=animations.find(c=>c.name===name)!;
    let largestSwing=0;
    for(const track of clip.tracks.filter(t=>t.name.endsWith('.quaternion'))){
      const start=new THREE.Quaternion().fromArray(track.values).normalize();
      const end=new THREE.Quaternion().fromArray(track.values,track.values.length-4).normalize();
      assert.ok(start.angleTo(end)<.002,name+' seam on '+track.name);
      for(let i=4;i<track.values.length;i+=4) {
        const key=new THREE.Quaternion().fromArray(track.values,i).normalize();
        largestSwing=Math.max(largestSwing,start.angleTo(key));
      }
    }
    assert.ok(largestSwing>.18,name+' must move on the skeleton');
  }
});

test('the soles clear the deck through the tuck, landing and return to sitting', async()=>{
  const {scene,mesh,animations}=await rig();
  const mixer=new THREE.AnimationMixer(scene);
  const joints=mesh.geometry.getAttribute('skinIndex'),weights=mesh.geometry.getAttribute('skinWeight');
  const feet=mesh.skeleton.bones.map(b=>/^(Left|Right)(Foot|Toe)/.test(b.name));
  const soleVertices=[];
  for(let i=0;i<joints.count;i++) {
    let influence=0;
    for(let j=0;j<4;j++) if(feet[joints.getComponent(i,j)]) influence+=weights.getComponent(i,j);
    if(influence>.85) soleVertices.push(i);
  }
  assert.ok(soleVertices.length>100);
  const vertex=new THREE.Vector3();
  for(const clip of animations.filter(c=>/PopUp|PaddleOut|Settle/.test(c.name))) {
    const action=mixer.clipAction(clip).play();
    action.paused=true;
    let lowest=Infinity;
    for(let frame=0;frame<=100;frame++) {
      action.time=clip.duration*frame/100;
      mixer.update(0);
      scene.updateMatrixWorld(true);
      for(const i of soleVertices) lowest=Math.min(lowest,mesh.getVertexPosition(i,vertex).y);
    }
    assert.ok(lowest>-.008,clip.name+' lowest sole vertex '+lowest+' m');
    action.stop();
  }
});

test('banking shifts the hips with planted feet and interrupted moves freeze in photo mode', async()=>{
  const {scene,mesh,animations}=await rig();
  const animator=createSurferAnimator(scene,animations,mesh.skeleton);
  const state=new SurfSimulation().state;
  state.mode='ride';
  const point=(name:string)=>mesh.skeleton.getBoneByName(name)!.getWorldPosition(new THREE.Vector3());
  const anchors=[point('LeftFoot'),point('RightFoot')];
  let leftHip=0,rightHip=0;
  for(let frame=0;frame<=120;frame++) {
    state.rideTime=state.time=frame/60;
    state.bank=.43*Math.sin(Math.PI*frame/60);
    animator.update(state);
    for(const [i,name] of ['LeftFoot','RightFoot'].entries()){
      if(frame===0)anchors[i]=point(name);
      assert.ok(point(name).distanceTo(anchors[i])<.022,'foot moved on the deck during blend');
    }
    if(frame===30)leftHip=point('Hips').x;
    if(frame===90)rightHip=point('Hips').x;
  }
  assert.ok(leftHip-rightHip>.15);
  const hand=point('RightHand');
  state.mode='kickout';state.time+=1/60;state.modeTime=0;
  animator.update(state);
  assert.ok(point('RightHand').distanceTo(hand)<.002,'interruption starts from the visible pose');
  state.modeTime=.075;state.time+=.075;animator.update(state);
  const frozen=point('RightHand');
  for(let i=0;i<5;i++)animator.update(state);
  assert.ok(point('RightHand').distanceTo(frozen)<.0001,'a repeated photo frame moved the rig');
});
