import { Bone, MathUtils, Object3D, Quaternion, Skeleton, Vector3 } from 'three';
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
function supportChain(upper:Bone,lower:Bone,end:Bone,helpers:{bone:Bone,distal:number}[]){
  const anchor=new Vector3(),goal=new Vector3(),originalEnd=new Quaternion(),originalLower=new Quaternion();
  const helperRotations=helpers.map(()=>new Quaternion());
  const bakedAxis=new Vector3(),bakedBend=new Vector3();
  const lowerDelta=new Quaternion(),endDelta=new Quaternion(),partial=new Quaternion(),current=new Quaternion();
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
    return {
      sign:i===0?1:-1,clavicle:bone(side+'Shoulder'),
      leg:supportChain(bone(side+'UpLeg'),bone(side+'Leg'),bone(side+'Foot'),[helper('CalfTwist',.22),helper('AnkleFlex',.54)]),
      arm:supportChain(bone(side+'Arm'),bone(side+'ForeArm'),bone(side+'Hand'),
        [helper('ForearmTwist',0),helper('WristFlex',.34),helper('PalmHeel',.68)]),
      hand:bone(side+'Hand'),
    };
  });
  const baked=skeleton.bones.map(b=>b.quaternion.clone()),rootPosition=new Vector3();
  const frame=new Quaternion(),across=new Vector3(),long=new Vector3(),p=new Vector3(),offset=new Vector3();
  let applied=false;
  function restore(){
    if(!applied)return;
    skeleton.bones.forEach((b,i)=>b.quaternion.copy(baked[i]));
    hips.position.copy(rootPosition);applied=false;
  }
  function apply(s:SurfState){
    // Work in deck axes regardless of heading, pitch or inspection camera.
    body.getWorldQuaternion(frame);
    across.copy(xAxis).applyQuaternion(frame);long.copy(zAxis).applyQuaternion(frame);
    const upright=smooth(body.worldToLocal(neck.getWorldPosition(p)).y-hips.position.y,.22,.46);
    if(upright<.0001)return;
    skeleton.bones.forEach((b,i)=>baked[i].copy(b.quaternion));
    rootPosition.copy(hips.position);applied=true;
    for(const {leg,arm} of limbs){leg.save();arm.save();}
    const standing=smooth(hips.position.y,.06,.43);
    const hip=s.hipBalance*upright,ribs=s.shoulderBalance*upright,hand=s.armBalance*upright;
    const difference=ribs-hand;
    hips.position.x+=hip*(.021+.176*standing);
    hips.position.y-=standing*.026*Math.abs(hip);
    const roll=(b:Bone,angle:number)=>turnWorld(b,rotation.setFromAxisAngle(long,angle));
    roll(hips,-hip*(.012+.24*standing));
    roll(lumbar,-ribs*(.40-.13*standing));
    roll(chest,-ribs*.38);
    roll(neck,-ribs*.13);
    // Shift onto the loaded foot as the nose drops. The seated pelvis remains
    // borne by its fitted contact patch and the gaze rides above the shoulders.
    turnWorld(chest,rotation.setFromAxisAngle(across,.18*s.pitch*upright));
    for(const {sign,clavicle,leg,arm,hand:wrist} of limbs){
      leg.goal.copy(leg.anchor);leg.solve(0);
      const height=body.worldToLocal(p.copy(arm.anchor)).y;
      const free=smooth(height,.085,.245);
      roll(clavicle,free*(-.21*hand-.34*difference));
      wrist.getWorldPosition(arm.goal);
      arm.goal.lerp(arm.anchor,1-free*.62);
      // Let the low-side arm reach out around the rail. The elbow goes first;
      // the wrist opens farther across the board as the rotation slows down.
      offset.set(-.26*hand-.22*difference,sign*(.26*hand+.14*difference),sign*.08*hand);
      arm.goal.addScaledVector(offset.applyQuaternion(frame),free);
      arm.takeLoad(clavicle,1-free);
      arm.solve(free);
    }
  }
  return {restore,apply};
}
