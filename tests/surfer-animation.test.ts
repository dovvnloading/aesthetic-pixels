import test from 'node:test';
import assert from 'node:assert/strict';
import { contactRig as rig } from '../scripts/rider-contact.mjs';
import * as THREE from 'three';
import { SurfSimulation, PADDLE_CYCLE_SECONDS, PADDLE_OUT_SECONDS } from '../src/sim/surf.ts';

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

test('the full skinned rider clears the board and retains support between animation keys',async()=>{
  const {scene,animations,measure}=await rig();
  const mixer=new THREE.AnimationMixer(scene);
  for(const clip of animations){
    const action=mixer.clipAction(clip).play();
    action.paused=true;
    // 37 Hz samples between both 30 and 60 Hz authoring keys.
    const frames=Math.ceil(clip.duration*37);
    for(let i=0;i<=frames;i++){
      action.time=clip.duration*i/frames;mixer.update(0);
      const nearest=Math.min(...Object.values(measure()).map(v=>v.gap));
      assert.ok(nearest>-.002 && nearest<.013,clip.name+' at '+action.time+' deck gap '+nearest);
    }
    action.stop();
  }
});

test('both seated poses keep a broad patch of the rear shorts on the rendered deck through breathing',async()=>{
  const {animator,rider,mesh,height}=await rig(),state=new SurfSimulation().state;
  // Points on the teal fabric, spread across both buttocks and front-to-back.
  // A foot, thigh or dangling finger cannot satisfy this contact assertion.
  const samples={
    Right:[3386,6684,659,3353,3417,9804,13603,10020,6674,13599,10026,9808,6659,13598,9802,6668],
    Left:[11594,13599,659,3353,3424,9802,6674,6652,13603,6657,6659,6651,6668,3417,10026,6653],
  };
  for(const direction of [1,-1] as const){
    state.breakDirection=direction;
    for(let i=0;i<=180;i++){
      state.time=i*7/180;animator.update(state);rider.updateMatrixWorld(true);
      const patch=samples[direction===1?'Right':'Left'].map(index=>{
        const v=mesh.getVertexPosition(index,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
        const gap=v.y-height(v.x,v.z);
        assert.ok(gap>=-.0008 && gap<.0025,'shorts '+index+' clearance '+gap);
        return v;
      });
      const size=new THREE.Box3().setFromPoints(patch).getSize(new THREE.Vector3());
      assert.ok(size.x>.24 && size.z>.05);
    }
  }
});

test('entering and interrupting a stroke recovers over the rail before the palms plant',async()=>{
  const {animator,measure}=await rig(),s=new SurfSimulation().state;
  function sample(mode:typeof s.mode,t:number,time:number,mount:number){
    Object.assign(s,{mode,modeTime:t,time,paddlePosture:mount});animator.update(s);
    const nearest=Math.min(...Object.values(measure()).map(v=>v.gap));
    assert.ok(nearest>-.0025 && nearest<.017,mode+' at '+t+' gap '+nearest);
  }
  for(const direction of [1,-1] as const) for(let beat=0;beat<4;beat++){
    s.breakDirection=direction;
    let time=beat*PADDLE_CYCLE_SECONDS/4;
    const mountFrames=beat===0?18:38;
    for(let i=0;i<=mountFrames;i++)sample('paddle',i/24,time+i/24,Math.min(1,i/24/PADDLE_OUT_SECONDS));
    time+=mountFrames/24;
    const catchFrames=beat===1?3:12;
    for(let i=0;i<=catchFrames;i++)sample('catch',i/30,time+i/30,1);
    time+=catchFrames/30;
    if(beat!==1){
      const popFrames=beat===3?14:5;
      for(let i=0;i<=popFrames;i++)sample('popup',i/30,time+i/30,0);
      time+=popFrames/30;
    }
    for(let i=0;i<=39;i++)sample('kickout',i/30,time+i/30,0);
    for(let i=0;i<=60;i++)sample('recovery',i/30,time+1.3+i/30,0);
  }
});

test('banking shifts the hips with planted feet and interrupted moves freeze in photo mode', async()=>{
  const {mesh,animator}=await rig();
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
