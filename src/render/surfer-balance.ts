import { Bone, MathUtils, Object3D, Quaternion, Skeleton, Vector3 } from 'three';
import {boardSection} from '../sim/board-shape.ts';
import type {SurfState} from '../sim/surf.ts';

const smooth=MathUtils.smootherstep;
const xAxis=new Vector3(1,0,0),zAxis=new Vector3(0,0,1);
const rotation=new Quaternion(),parentRotation=new Quaternion(),localDelta=new Quaternion();
const start=new Vector3(),joint=new Vector3(),tip=new Vector3(),axis=new Vector3(),pole=new Vector3();
const bend=new Vector3(),from=new Vector3(),to=new Vector3();

function turnWorld(bone:Bone,delta:Quaternion){
  bone.parent!.getWorldQuaternion(parentRotation);
  bone.quaternion.premultiply(localDelta.copy(parentRotation).invert().multiply(delta).multiply(parentRotation)).normalize();
}
function aim(bone:Bone,child:Bone,target:Vector3){
  bone.getWorldPosition(start);
  from.subVectors(child.getWorldPosition(tip),start).normalize();
  to.subVectors(target,start).normalize();
  turnWorld(bone,rotation.setFromUnitVectors(from,to));
}

// Keep the baked bend plane and lengths while the pelvis or scapula moves above
// a supporting limb. The twist, flex and pad joints follow the two adjacent links.
function supportChain(upper:Bone,lower:Bone,end:Bone,helpers:{bone:Bone,distal:number}[],
  hipHelpers:{bone:Bone,segment:'hip'|'knee',blend:number}[]=[]){
  const anchor=new Vector3(),goal=new Vector3(),originalEnd=new Quaternion(),originalLower=new Quaternion();
  const helperRotations=helpers.map(()=>new Quaternion());
  const bakedAxis=new Vector3(),bakedBend=new Vector3();
  const lowerDelta=new Quaternion(),endDelta=new Quaternion(),partial=new Quaternion(),current=new Quaternion();
  const originalParent=new Quaternion(),originalUpper=new Quaternion(),hipDelta=new Quaternion(),upperDelta=new Quaternion();
  const hipRotations=hipHelpers.map(()=>new Quaternion());
  const offsets=hipHelpers.map(()=>new Vector3()),knee=new Vector3(),center=new Vector3();
  let spanAtPlant=0;
  function setRelative(bone:Bone,base:Quaternion,delta:Quaternion){
    bone.parent!.getWorldQuaternion(parentRotation);
    bone.quaternion.copy(parentRotation.invert()).multiply(delta).multiply(base).normalize();
  }
  return {
    anchor,goal,
    save(){
      end.getWorldPosition(anchor);end.getWorldQuaternion(originalEnd);lower.getWorldQuaternion(originalLower);
      upper.getWorldPosition(start);
      spanAtPlant=start.distanceTo(anchor);
      bakedAxis.subVectors(anchor,start).normalize();
      bakedBend.subVectors(lower.getWorldPosition(joint),start);
      bakedBend.addScaledVector(bakedAxis,-bakedBend.dot(bakedAxis)).normalize();
      helpers.forEach(({bone},i)=>bone.getWorldQuaternion(helperRotations[i]));
      if(hipHelpers.length){
        upper.parent!.getWorldQuaternion(originalParent);upper.getWorldQuaternion(originalUpper);
        lower.getWorldPosition(knee);
        hipHelpers.forEach(({bone,segment},i)=>{
          bone.getWorldQuaternion(hipRotations[i]);
          if(segment==='knee')bone.getWorldPosition(offsets[i]).sub(knee);
        });
      }
    },
    takeLoad(clavicle:Bone,load:number){
      if(load<=0)return;
      clavicle.getWorldPosition(start);upper.getWorldPosition(joint);
      const reach=joint.distanceTo(goal);
      if(reach<=spanAtPlant+.001)return;
      // Glide the shoulder blade around the ribcage until the palm is in
      // reach, leaving the supporting elbow as soft as in its authored pose.
      const limit=MathUtils.lerp(reach,spanAtPlant+.001,load);
      const collar=start.distanceTo(joint),distance=start.distanceTo(goal);
      axis.subVectors(goal,start).normalize();
      pole.subVectors(joint,start);pole.addScaledVector(axis,-pole.dot(axis)).normalize();
      const along=MathUtils.clamp((collar*collar+distance*distance-limit*limit)/(2*distance),-collar,collar);
      bend.copy(start).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,collar*collar-along*along)));
      aim(clavicle,upper,bend);
    },
    solve(free:number){
      upper.getWorldPosition(start);lower.getWorldPosition(joint);end.getWorldPosition(tip);
      const a=start.distanceTo(joint),b=joint.distanceTo(tip);
      axis.subVectors(goal,start);
      const span=MathUtils.clamp(axis.length(),Math.abs(a-b)+.00001,a+b-.00001);
      axis.normalize();
      // Parallel transport the original bend plane. Projecting the elbow on
      // the new axis can flip it when the hand passes through extension.
      pole.copy(bakedBend).applyQuaternion(rotation.setFromUnitVectors(bakedAxis,axis));
      if(pole.lengthSq()<1e-12)return;
      const along=(a*a-b*b+span*span)/(2*span);
      bend.copy(start).addScaledVector(axis,along).addScaledVector(pole.normalize(),Math.sqrt(Math.max(0,a*a-along*along)));
      aim(upper,lower,bend);aim(lower,end,goal);
      // The planted sole or palm keeps its original deck orientation. A free
      // wrist inherits the forearm's swing, with a little drag at the hand.
      lowerDelta.copy(lower.getWorldQuaternion(current)).multiply(parentRotation.copy(originalLower).invert());
      if(hipHelpers.length){
        hipDelta.copy(upper.parent!.getWorldQuaternion(current)).multiply(parentRotation.copy(originalParent).invert());
        upperDelta.copy(upper.getWorldQuaternion(current)).multiply(parentRotation.copy(originalUpper).invert());
        lower.getWorldPosition(knee);
        hipHelpers.forEach(({bone,segment,blend},i)=>{
          if(segment==='hip')partial.copy(hipDelta).slerp(upperDelta,blend);
          else{
            partial.copy(upperDelta).slerp(lowerDelta,blend);
            center.copy(offsets[i]).applyQuaternion(partial).add(knee);
            bone.position.copy(bone.parent!.worldToLocal(center));
          }
          setRelative(bone,hipRotations[i],partial);
        });
      }
      endDelta.identity().slerp(lowerDelta,free*.72);
      helpers.forEach(({bone,distal},i)=>{
        partial.copy(lowerDelta).slerp(endDelta,distal);
        setRelative(bone,helperRotations[i],partial);
      });
      setRelative(end,originalEnd,endDelta);
    }
  };
}

export function createSurferBalance(body:Object3D,skeleton:Skeleton){
  const bone=(name:string)=>skeleton.getBoneByName(name)!;
  const hips=bone('Hips'),lumbar=bone('Spine02'),chest=bone('Spine01'),neck=bone('neck');
  const limbs=['Left','Right'].map((side,i)=>{
    const helper=(name:string,distal:number)=>({bone:bone(side+name),distal});
    const proximal=(name:string,segment:'hip'|'knee',blend:number)=>({bone:bone(side+name),segment,blend});
    return {
      sign:i===0?1:-1,clavicle:bone(side+'Shoulder'),
      leg:supportChain(bone(side+'UpLeg'),bone(side+'Leg'),bone(side+'Foot'),[helper('CalfTwist',.22),helper('AnkleFlex',.54)],
        bone(side+'FemurMid')?[proximal('HipFlex','hip',.5),proximal('ThighSwing','hip',.95),proximal('FemurMid','knee',0),
          proximal('FemurBend','knee',0),proximal('CalfBend','knee',1),proximal('DistalHamstring','knee',.20),proximal('KneeFlex','knee',.5),proximal('ProximalCalf','knee',.80)]:[]),
      arm:supportChain(bone(side+'Arm'),bone(side+'ForeArm'),bone(side+'Hand'),
        [helper('ForearmTwist',0),helper('WristFlex',.34),helper('PalmHeel',.68)]),
      hand:bone(side+'Hand'), foot:bone(side+'Foot'),
    };
  });
  const neutralPelvis=skeleton.boneInverses[skeleton.bones.indexOf(hips)].clone().invert();
  const pelvisRestInverse=new Quaternion().setFromRotationMatrix(neutralPelvis).invert();
  const chestRestInverse=new Quaternion().setFromRotationMatrix(skeleton.boneInverses[skeleton.bones.indexOf(chest)]);
  const pelvisFrame=new Quaternion(),ribFrame=new Quaternion(),ribUp=new Vector3(),hingeAxis=new Vector3();
  const gravityUp=new Vector3(),localUp=new Vector3(),pelvisForward=new Vector3();
  const localDown=new Vector3(0,-1,0).applyQuaternion(new Quaternion().setFromRotationMatrix(neutralPelvis).invert());
  const loadedLegs=['Left','Right'].map(side=>[bone(side+'UpLeg'),bone(side+'Leg')]);
  const down=new Vector3(),femur=new Vector3(),socket=new Vector3(),currentPelvis=new Quaternion();
  const baked=skeleton.bones.map(b=>b.quaternion.clone()),rootPosition=new Vector3();
  const rings=skeleton.bones.filter(b=>/CalfBend|ProximalCalf|KneeFlex|DistalHamstring|FemurBend|FemurMid/.test(b.name));
  const bakedCenters=rings.map(b=>b.position.clone());
  const frame=new Quaternion(),across=new Vector3(),long=new Vector3(),p=new Vector3(),offset=new Vector3();
  const up=new Vector3(),solePoint=new Vector3();
  let applied=false;
  function restore(){
    if(!applied)return;
    skeleton.bones.forEach((b,i)=>b.quaternion.copy(baked[i]));
    rings.forEach((b,i)=>b.position.copy(bakedCenters[i]));
    hips.position.copy(rootPosition);applied=false;
  }
  function apply(s:SurfState,handSupport:number){
    // Work in deck axes regardless of heading, pitch or inspection camera.
    body.getWorldQuaternion(frame);
    across.copy(xAxis).applyQuaternion(frame);long.copy(zAxis).applyQuaternion(frame);
    // As both arms take the load, the authored kneeling pose carries the
    // board. A standing hip correction here could drive a knee into the ribs.
    const upright=(1-handSupport)*smooth(body.worldToLocal(neck.getWorldPosition(p)).y-hips.position.y,.22,.46);
    if(upright<.0001)return;
    skeleton.bones.forEach((b,i)=>baked[i].copy(b.quaternion));
    rings.forEach((b,i)=>bakedCenters[i].copy(b.position));
    rootPosition.copy(hips.position);applied=true;
    for(const {leg,arm} of limbs){leg.save();arm.save();}
    const standing=smooth(hips.position.y,.06,.43);
    // A high knee has less room for pelvic translation on a lifted rail.
    // Preserve the shoulder response while the thigh passes the abdomen.
    down.copy(localDown).applyQuaternion(hips.getWorldQuaternion(currentPelvis));
    let flex=0;
    for(const [upper,lower] of loadedLegs){
      femur.subVectors(lower.getWorldPosition(femur),upper.getWorldPosition(socket)).normalize();
      flex=Math.max(flex,-down.dot(femur));
    }
    const hip=s.hipBalance*upright*(1-.58*standing*smooth(flex,.07,.36));
    const ribs=s.shoulderBalance*upright,hand=s.armBalance*upright;
    const difference=ribs-hand;
    const riding=s.mode==='ride'?(s.endless?1:smooth(s.modeTime,0,.35)):0;
    // Targets are offsets from the authored trim stance. The back foot passes
    // on the heel side. A planted foot stays fixed as the hips pass over it.
    const walk=s.nose?.walk??0, strain=s.nose?.strain??0;
    const reach=smooth(walk,0,1)+smooth(walk,2,3)*.54;
    const lead=smooth(walk,1,2)*.65+smooth(walk,3,4)*.54;
    const stepPhase=walk%1, lift=Math.sin(Math.PI*stepPhase)**2;
    const steppingLeft=Math.floor(walk)%2===1;
    const posture=smooth(walk,0,1.3);
    const travel=(reach+lead)*.5;
    if(walk>0)for(const {arm} of limbs)arm.anchor.addScaledVector(long,travel);
    hips.position.z+=travel-.085*strain;
    hips.position.y+=posture*(.09-.15*strain)+.025*lift;
    hips.position.x+=(steppingLeft?-.028:.028)*lift;
    hips.position.x+=hip*(.021+.176*standing);
    hips.position.y-=standing*(.026+.042*riding)*Math.abs(hip);
    const roll=(b:Bone,angle:number)=>turnWorld(b,rotation.setFromAxisAngle(long,angle));
    roll(hips,-hip*(.012+.24*standing+.43*riding));
    if(riding>0){
      // A banked deck pitches a sideways stance nose-down. Keep the belt line
      // closer to level and let the planted legs absorb the remaining angle.
      const cp=Math.cos(s.pitch);
      gravityUp.set(cp*Math.sin(s.bank),cp*Math.cos(s.bank),Math.sin(s.pitch)).applyQuaternion(frame);
      hips.getWorldQuaternion(pelvisFrame).multiply(pelvisRestInverse);
      hingeAxis.copy(xAxis).applyQuaternion(pelvisFrame);
      pelvisForward.set(0,0,1).applyQuaternion(pelvisFrame);
      localUp.set(0,1,0).applyQuaternion(pelvisFrame);
      const tilt=Math.atan2(-pelvisForward.dot(gravityUp),localUp.dot(gravityUp));
      const supportedTilt=.11+.16*Math.tanh((tilt-.11)/.16);
      turnWorld(hips,rotation.setFromAxisAngle(hingeAxis,(supportedTilt-tilt)*riding));
    }
    roll(lumbar,-ribs*(.40-.13*standing));
    roll(chest,-ribs*.38);
    roll(neck,-ribs*.13);
    // Shift onto the loaded foot as the nose drops. The seated pelvis remains
    // borne by its fitted contact patch and the gaze rides above the shoulders.
    turnWorld(chest,rotation.setFromAxisAngle(across,.18*s.pitch*upright));
    if(riding>0){
      // The stance turns across the stringer. Measure flexion around the rider's
      // own left-right axis so rail counterbalance cannot fold the lower back.
      hips.getWorldQuaternion(pelvisFrame).multiply(pelvisRestInverse);
      chest.getWorldQuaternion(ribFrame).multiply(chestRestInverse);
      hingeAxis.copy(xAxis).applyQuaternion(pelvisFrame);
      ribUp.set(0,1,0).applyQuaternion(ribFrame).applyQuaternion(pelvisFrame.invert());
      const flexion=Math.atan2(ribUp.z,ribUp.y);
      const ridingFlexion=.22+.12*Math.tanh((flexion-.22)/.12);
      const correction=(ridingFlexion-flexion)*riding;
      turnWorld(lumbar,rotation.setFromAxisAngle(hingeAxis,.60*correction));
      turnWorld(chest,rotation.setFromAxisAngle(hingeAxis,.40*correction));
    }
    for(const {sign,clavicle,leg,arm,hand:wrist,foot} of limbs){
      leg.goal.copy(leg.anchor);
      if(walk>0){
        const left=sign===1, delta=left?lead:reach;
        body.worldToLocal(solePoint.copy(leg.anchor));
        const rocker=boardSection(solePoint.z+delta).rocker-boardSection(solePoint.z).rocker;
        solePoint.z+=delta;
        solePoint.x+=sign*.055*lift*(left===steppingLeft?1:0);
        if(left)solePoint.x-=.065*smooth(walk,3,4);
        solePoint.y+=rocker+(left===steppingLeft?.12*lift:0);
        leg.goal.copy(body.localToWorld(solePoint));
      }
      leg.solve(0);
      if(walk>0){
        // Turn each foot towards the tip during its own swing.
        const angle=sign===1?.68*smooth(walk,1,2):1.16*smooth(walk,0,1);
        turnWorld(foot,rotation.setFromAxisAngle(up.set(0,1,0).applyQuaternion(frame),angle));
        const rockerSlope=.194*Math.pow(Math.max(0,solePoint.z)/1.68,2.2);
        turnWorld(foot,rotation.setFromAxisAngle(across,-rockerSlope*posture));
      }
      const height=body.worldToLocal(p.copy(arm.anchor)).y;
      const free=smooth(height,.085,.245);
      roll(clavicle,free*(-.21*hand-.34*difference));
      wrist.getWorldPosition(arm.goal);
      arm.goal.lerp(arm.anchor,1-free*.62);
      // Let the low-side arm reach out around the rail. The elbow goes first;
      // the wrist opens farther across the board as the rotation slows down.
      offset.set(-.26*hand-.22*difference,sign*(.26*hand+.14*difference),sign*.08*hand);
      offset.y+=posture*(.14+.23*strain);
      offset.z+=sign*posture*(.12+.10*strain);
      arm.goal.addScaledVector(offset.applyQuaternion(frame),free);
      arm.takeLoad(clavicle,1-free);
      arm.solve(free);
    }
  }
  return {restore,apply};
}
