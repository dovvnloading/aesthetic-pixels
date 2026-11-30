import test from 'node:test';
import assert from 'node:assert/strict';
import {AnimationMixer} from 'three';
import {auditLegs} from '../scripts/leg-anatomy.mjs';
import {legClearance} from '../scripts/leg-clearance.mjs';
import {contactRig} from '../scripts/rider-contact.mjs';

test('the exported lower body carries normalized weights on its own side of the inseam',async()=>{
  const {mesh}=await contactRig(),{position,skinWeight,skinIndex}=mesh.geometry.attributes;
  const painted=new Map<string,number>();
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i);
    if(y>1.02 || Math.abs(x)>.235)continue;
    let sum=0;
    for(let k=0;k<4;k++){
      const weight=skinWeight.getComponent(i,k),bone=mesh.skeleton.bones[skinIndex.getComponent(i,k)];
      assert.ok(bone && Number.isFinite(weight) && weight>=0);
      sum+=weight;
      if(weight<=1e-6)continue;
      if(y<=.821 && Math.abs(x)>.003)assert.ok(!bone.name.startsWith(x>0?'Right':'Left'),bone.name+' leaks across the inseam');
      if(weight>=.15)painted.set(bone.name,1+(painted.get(bone.name)??0));
    }
    assert.ok(Math.abs(sum-1)<1e-5);
  }
  for(const side of ['Left','Right'])for(const part of ['HipFlex','ThighSwing','FemurMid','FemurBend',
    'DistalHamstring','KneeFlex','ProximalCalf','CalfBend']){
    assert.ok((painted.get(side+part)??0)>12,side+part+' lacks a weighted band');
  }
});

test('the leading thigh clears the waistband between tuck and foot plant',async()=>{
  const {mesh,rider,scene,animations}=await contactRig();
  const mixer=new AnimationMixer(scene),clearance=legClearance(mesh);
  const action=mixer.clipAction(animations.find(c=>c.name==='PopUp')!).play();
  action.paused=true;
  for(let tick=82;tick<=119;tick++){
    action.time=tick/240;mixer.update(0);rider.updateMatrixWorld(true);
    assert.deepEqual(clearance(),{},'pop-up contact at '+action.time+' s');
  }
});

test('the pelvis and legs retain their section and clear each other across all clips and both rides',async()=>{
  // 37 Hz lands between exported keys. Gameplay runs at the actual 60 Hz tick.
  const report=await auditLegs(undefined,37,true);
  assert.equal(Object.keys(report).length,15);
  const floor:Record<string,number>={pelvis:.76,upperThigh:.80,midThigh:.90,knee:.90,calf:.88,ankle:.88};
  type PoseAudit={
    crossings:Record<string,unknown>;
    twist:{degrees:number};
    seamGap:number;
    regions:Record<string,{min:number,max:number,minAt:number[],maxAt:number[]}>;
  };
  for(const [name,pose] of Object.entries(report as Record<string,PoseAudit>)){
    assert.deepEqual(pose.crossings,{},name+' surface crossing '+JSON.stringify(pose.crossings));
    assert.ok(pose.twist.degrees<78,name+' femur twist '+JSON.stringify(pose.twist));
    assert.ok(pose.seamGap<.00002,name+' split UV seam '+pose.seamGap);
    for(const [region,limit] of Object.entries(floor)){
      const {min,max,minAt,maxAt}=pose.regions[region];
      assert.ok(min>=limit,name+' '+region+' area '+min+' at '+minAt);
      assert.ok(max<1.22,name+' '+region+' area '+max+' at '+maxAt);
    }
  }
});
