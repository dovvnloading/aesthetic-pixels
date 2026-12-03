import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {EndlessRun} from '../src/sim/endless.ts';
import {bowPressure} from '../src/sim/nose-ride.ts';
import {contactRig} from '../scripts/rider-contact.mjs';

test('both breaks give a readable warning and time to retreat before the nose catches',()=>{
  for(const side of [1,-1] as const){
    const saved=new EndlessRun(side),held=new EndlessRun(side);
    let warning=0,caught=0;
    for(let i=0;i<1200;i++){
      held.step({steer:0,nose:true});
      saved.step({steer:0,nose:warning===0});
      const nose=held.state.nose!;
      if(i===180)assert.equal(nose.walk,4);
      if(!warning&&nose.walk===4&&bowPressure(nose)>.28)warning=i;
      if(!caught&&nose.stumbled)caught=i;
      assert.equal(saved.state.nose!.stumbled,false);
    }
    assert.ok(warning>180 && caught-warning>45);
    assert.equal(saved.state.nose!.walk,0);
    assert.equal(saved.state.nose!.strain,0);
    assert.equal(held.state.nose!.walk,0);
    held.step({steer:0});held.step({steer:0,nose:true});
    assert.ok(held.state.nose!.walk>0);
  }
});

test('cross-steps plant alternate feet and reach the nose on both production rigs',async()=>{
  for(const asset of ['plover-surfer','male-surfer']){
    const {animator,mesh,measure}=await contactRig(new URL('../src/art/'+asset+'.glb',import.meta.url));
    const state=new EndlessRun().state;
    const foot=(name:string)=>mesh.skeleton.getBoneByName(name).getWorldPosition(new Vector3());
    for(const walk of [.5,1.5,2.5,3.5,4,3.5,2.5,1.5,.5,0]){
      state.nose!.walk=walk;
      animator.update(state);
      const gap=measure();
      const leftSwings=Math.floor(walk)%2===1;
      const planted=leftSwings?'RightFoot':'LeftFoot',swing=leftSwings?'LeftFoot':'RightFoot';
      assert.ok(Math.abs(gap[planted].gap)<.025,asset+' planted sole at '+walk);
      if(walk%1)assert.ok(gap[swing].gap>.075,asset+' swing clearance at '+walk);
      if(walk===4){
        assert.ok(foot('LeftToeBase').z>1.63);
        assert.ok(foot('RightFoot').z>1.15);
      }
    }
  }
});
