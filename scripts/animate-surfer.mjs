// Bake the board-space choreography onto the existing Meshy skin. Run with Node.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { Bone, Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { bindGluteFolds,bindTissue,preserveProfiles } from './tissue-skin.mjs';
import { sculptGlutes } from './glute-sculpt.mjs';
import { bindLegs,kneeRings } from './leg-skin.mjs';
import { bindWrists } from './wrist-skin.mjs';
import { tissueMotion } from './tissue-motion.mjs';
import { refineHips } from './hip-skin.mjs';
import { refineAnkles } from './ankle-skin.mjs';
import { skinSupport } from './skin-support.mjs';
import { choreography,correctivePoses,ridingHipFits,seatedShift } from './surf-choreography.mjs';

const asset = new URL('../src/art/plover-surfer.glb',import.meta.url);
// An optional bind GLB allows topology and weight edits to bake off the live asset.
const bytes = readFileSync(process.argv[2]??asset);
const jsonEnd = 20 + bytes.readUInt32LE(12);
const gltf = JSON.parse(bytes.toString('utf8',20,jsonEnd));
const hipBin = refineHips(gltf,refineAnkles(gltf,bytes.subarray(jsonEnd+8)));
const nodes = gltf.nodes.map(node=>{
  const bone=new Bone();
  bone.name=node.name;
  bone.position.fromArray(node.translation??[0,0,0]);
  bone.quaternion.fromArray(node.rotation??[0,0,0,1]);
  bone.scale.fromArray(node.scale??[1,1,1]);
  return bone;
});
gltf.nodes.forEach((n,i)=>n.children?.forEach(j=>nodes[i].add(nodes[j])));
const tissueBin=bindTissue(gltf,hipBin,nodes);
preserveProfiles(gltf,tissueBin);
const legBin=bindLegs(gltf,bindWrists(gltf,tissueBin,nodes),nodes);
const sourceBin=sculptGlutes(gltf,bindGluteFolds(gltf,legBin,nodes));
const bones = new Map(gltf.skins[0].joints.map(i=>[nodes[i].name,nodes[i]]));
const v = xyz => new Vector3(...xyz);
const pos = b => b.getWorldPosition(new Vector3());
const rot = b => b.getWorldQuaternion(new Quaternion());
const angles = xyz => new Quaternion().setFromEuler(new Euler(...xyz,'YXZ'));
const bind = new Map([...bones].map(([name,b])=>[name,{local:b.quaternion.clone(),world:rot(b),point:pos(b)}]));
const hips=bones.get('Hips');
const tissue=tissueMotion(bones);
const support=skinSupport(gltf,sourceBin,nodes);

function turn(b,q) {
  b.quaternion.copy(rot(b.parent).invert().multiply(q)).normalize();
}
function aim(b,child,direction) {
  const axis=pos(child).sub(pos(b)).normalize();
  turn(b,new Quaternion().setFromUnitVectors(axis,direction.clone().normalize()).multiply(rot(b)));
}
function basis(axis,normal) {
  const x=axis.clone().normalize(),y=normal.clone().normalize(),z=x.clone().cross(y).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,z.clone().cross(x),z));
}
function chain(upper,middle,end) {
  const a=bones.get(upper), b=bones.get(middle), c=bones.get(end);
  const u=pos(b).sub(pos(a)), l=pos(c).sub(pos(b)), normal=u.clone().cross(l).normalize();
  return {a,b,c,upper:u.length(),lower:l.length(),
    upperBasis:basis(u,normal).invert().multiply(bind.get(upper).world),
    lowerBasis:basis(l,normal).invert().multiply(bind.get(middle).world)};
}

// The lowest part of the sole moves from heel to toes as the ankle rotates.
// Measure the skinned mesh in its bind pose to keep that outline clear of the deck.
function footOutline(side) {
  const primitive=gltf.meshes[0].primitives[0];
  function element(attribute) {
    const accessor=gltf.accessors[primitive.attributes[attribute]],view=gltf.bufferViews[accessor.bufferView];
    const width=accessor.type==='VEC3'?3:4;
    const size={5121:1,5123:2,5126:4}[accessor.componentType];
    return (index,component)=>{
      const offset=(view.byteOffset??0)+(accessor.byteOffset??0)+index*(view.byteStride??width*size)+component*size;
      return size===4?sourceBin.readFloatLE(offset):sourceBin.readUIntLE(offset,size);
    };
  }
  const joint=element('JOINTS_0'),weight=element('WEIGHTS_0'),point=element('POSITION');
  const skin=gltf.skins[0].joints.map(i=>nodes[i].name);
  const ankle=bind.get(side+'Foot').point, outline=[];
  for(let i=0;i<gltf.accessors[primitive.attributes.POSITION].count;i++) {
    let influence=0;
    for(let j=0;j<4;j++) {
      const name=skin[joint(i,j)];
      if(name===side+'Foot'||name.startsWith(side+'Toe'))influence+=weight(i,j);
    }
    if(influence>.8)outline.push(new Vector3(point(i,0),point(i,1),point(i,2)).sub(ankle));
  }
  return outline;
}

const limbs=['Left','Right'].map(side=>({
  side, sole:footOutline(side), leg:chain(side+'UpLeg',side+'Leg',side+'Foot'),arm:chain(side+'Arm',side+'ForeArm',side+'Hand'),
}));

// Rotate the bend around the hip-to-ankle line if the preferred knee position
// crosses the deck. The end effector stays fixed throughout the correction.
function clearDeck(bend,axis,centerY,radius,floor) {
  const minComponent=(floor-centerY)/Math.max(radius,.00001);
  if(bend.y>=minComponent) return;
  const up=new Vector3(0,1,0).addScaledVector(axis,-axis.y);
  const vertical=up.length();
  if(vertical<.0001) return;
  up.divideScalar(vertical);
  const side=axis.clone().cross(up);
  const component=MathUtils.clamp(minComponent/vertical,-1,1);
  const sign=bend.dot(side)<0?-1:1;
  bend.copy(up).multiplyScalar(component).addScaledVector(side,sign*Math.sqrt(1-component*component));
}
let sampleInterval=0;
function solve(limb,target,pole,minJointY,refit=false) {
  const {a,b,upper,lower}=limb;
  const pivot=pos(a),axis=v(target).sub(pivot);
  const distance=MathUtils.clamp(axis.length(),Math.abs(upper-lower)+.001,upper+lower-.001);
  axis.normalize();
  const along=(upper*upper-lower*lower+distance*distance)/(2*distance);
  const radius=Math.sqrt(Math.max(0,upper*upper-along*along));
  const bend=v(pole);bend.addScaledVector(axis,-bend.dot(axis)).normalize();
  if(minJointY!==undefined) clearDeck(bend,axis,pivot.y+axis.y*along,radius,minJointY);
  if(!refit && minJointY!==undefined && radius>.01) {
    // Guide a folding calf around the pelvis. A pole alone can point through the
    // abdomen while a foot is sweeping past the hip during a pop-up or remount.
    const origin=pos(hips),spine=pos(bones.get('Spine01')).sub(origin),length=spine.lengthSq();
    const ankle=pivot.clone().addScaledVector(axis,distance);
    const base=pivot.clone().addScaledVector(axis,along);
    const opposite=pos(bones.get(a.name.startsWith('Left')?'RightUpLeg':'LeftUpLeg'));
    const outward=pivot.clone().sub(opposite).normalize(),mid=pivot.clone().lerp(opposite,.5);
    const test=new Vector3(),knee=new Vector3(),radial=new Vector3();
    const hipFrame=rot(hips).multiply(bind.get('Hips').world.clone().invert());
    const restShaft=bind.get(b.name).point.clone().sub(bind.get(a.name).point).normalize();
    const shaft=restShaft.clone().applyQuaternion(hipFrame),restUpper=bind.get(a.name).world.clone().invert();
    function cost(candidate) {
      knee.copy(base).addScaledVector(candidate,radius);
      let error=3*Math.max(0,minJointY-knee.y)**2;
      const separation=radial.copy(knee).sub(mid).dot(outward);
      error+=2.5*Math.max(0,.088-separation)**2;
      // Several pole directions reach the same foot. Reject solutions which
      // spin the femur about its shaft as the surfer folds over the planted leg.
      const femur=knee.clone().sub(pivot).normalize();
      const swung=new Quaternion().setFromUnitVectors(shaft,femur).multiply(hipFrame);
      const actual=basis(femur,candidate.clone().cross(axis)).multiply(limb.upperBasis).multiply(restUpper);
      const residual=swung.invert().multiply(actual);
      const axial=Math.abs(2*Math.atan2(Math.abs(restShaft.dot(new Vector3(residual.x,residual.y,residual.z))),Math.abs(residual.w)));
      error+=.065*Math.max(0,axial-1.10)**2;
      for(const u of [0,.22,.45,.68]){
        radial.copy(test.copy(knee).lerp(ankle,u)).sub(origin);
        const h=MathUtils.clamp(radial.dot(spine)/length,0,1);
        radial.addScaledVector(spine,-h);
        error+=Math.max(0,.186-radial.length())**2;
      }
      return error;
    }
    let best=cost(bend);
    if(best>.00001){
      const preferred=bend.clone(),candidate=new Vector3();
      for(let j=1;j<=28;j++)for(const sign of [-1,1]){
        const angle=j*Math.PI/28;
        candidate.copy(preferred).applyAxisAngle(axis,angle*sign);
        const score=cost(candidate)+.00015*angle*angle;
        if(score<best){best=score;bend.copy(candidate);}
      }
    }
  }
  // When a limb passes near full extension its preferred pole can cross the limb
  // axis. Carry the bend plane through that singularity without twisting the skin.
  if ((sampleInterval || refit) && limb.previousBend) {
    const transport=new Quaternion().setFromUnitVectors(limb.lastAxis,axis);
    const previous=limb.previousBend.clone().applyQuaternion(transport);
    const angle=Math.atan2(axis.dot(previous.clone().cross(bend)),previous.dot(bend));
    const limit=refit?0:sampleInterval*(minJointY===undefined?9:8.5);
    bend.copy(previous).applyAxisAngle(axis,MathUtils.clamp(angle,-limit,limit));
  }
  limb.previousBend=bend.clone();limb.lastAxis=axis;
  const thigh=axis.clone().multiplyScalar(along).addScaledVector(bend,radius);
  const shin=axis.clone().multiplyScalar(distance).sub(thigh);
  const normal=thigh.clone().cross(shin).normalize();
  turn(a,basis(thigh,normal).multiply(limb.upperBasis));
  turn(b,basis(shin,normal).multiply(limb.lowerBasis));
}
function offset(bone,delta) {
  const b=bones.get(bone);
  const local=bind.get(bone).local,rest=bind.get(bone).world;
  // Delta is expressed in the character's neutral anatomical coordinates.
  b.quaternion.copy(local).multiply(rest.clone().invert()).multiply(angles(delta)).multiply(rest);
}
function poseHand(arm,fingertip,direction,palmLoad) {
  arm.c.quaternion.copy(bind.get(arm.c.name).local);
  aim(arm.c,fingertip,direction);
  const side=arm.c.name.startsWith('Left')?'Left':'Right';
  const rest=bind.get(arm.c.name),axis=bind.get(fingertip.name).point.clone().sub(rest.point).normalize();
  const palmNormal=side==='Left'?new Vector3(.910,.328,.255):new Vector3(-.925,.333,.185);
  const dorsal=palmNormal.clone().addScaledVector(axis,-axis.dot(palmNormal)).normalize();
  let wanted=rot(arm.c);
  if(palmLoad){
    const flat=direction.clone();flat.y=0;
    const palmAxis=axis.clone().addScaledVector(palmNormal,-axis.dot(palmNormal));
    const planted=basis(direction,new Vector3(0,1,0)).multiply(basis(axis,dorsal).invert());
    const level=basis(flat,new Vector3(0,1,0)).multiply(basis(palmAxis,palmNormal).invert());
    planted.slerp(level,arm.seatedLoad).multiply(rest.world);
    wanted.slerp(planted,palmLoad);
  }
  const fore=rot(arm.b).multiply(bind.get(arm.b.name).world.clone().invert());
  wanted.multiply(rest.world.clone().invert());
  const shaft=rest.point.clone().sub(bind.get(arm.b.name).point).normalize();
  const relative=fore.clone().invert().multiply(wanted);
  if(relative.w<0)relative.set(-relative.x,-relative.y,-relative.z,-relative.w);
  const roll=2*Math.atan2(relative.x*shaft.x+relative.y*shaft.y+relative.z*shaft.z,relative.w);
  const dt=arm.bakeDt;
  let twist=MathUtils.clamp(roll,-1.34,1.34);
  if(dt)twist=arm.lastRoll+MathUtils.clamp(twist-arm.lastRoll,-dt*10,dt*10);
  arm.nextRoll=twist;
  const rolled=fore.clone().multiply(new Quaternion().setFromAxisAngle(shaft,twist));
  // Resolve flexion and radial deviation in the rolled forearm frame. The palm
  // can extend to brace on the deck without folding sideways at the thumb.
  const target=axis.clone().applyQuaternion(wanted).applyQuaternion(rolled.clone().invert());
  const lateral=axis.clone().cross(dorsal).normalize();
  const yaw=MathUtils.clamp(Math.asin(MathUtils.clamp(target.dot(lateral),-1,1)),-.49,.49);
  const pitch=MathUtils.clamp(Math.atan2(target.dot(dorsal),target.dot(axis)),-.78,.95);
  const heading=axis.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(dorsal,Math.sin(pitch))
    .multiplyScalar(Math.cos(yaw)).addScaledVector(lateral,Math.sin(yaw));
  const bend=new Quaternion().setFromUnitVectors(axis,heading);
  arm.nextBend=dt?arm.lastBend.clone().rotateTowards(bend,dt*12):bend;
  turn(bones.get(side+'ForearmTwist'),rolled.clone().multiply(bind.get(side+'ForearmTwist').world));
  const rotation=rolled.clone().multiply(arm.nextBend).slerp(wanted,palmLoad);
  const relativePalm=fore.clone().invert().multiply(rotation);
  arm.nextPalm=dt&&arm.lastPalm?arm.lastPalm.clone().rotateTowards(relativePalm,dt*20):relativePalm;
  rotation.copy(fore).multiply(arm.nextPalm);
  turn(bones.get(side+'WristFlex'),rolled.clone().slerp(rotation,.34).multiply(bind.get(side+'WristFlex').world));
  turn(bones.get(side+'PalmHeel'),rolled.slerp(rotation,.68).multiply(bind.get(side+'PalmHeel').world));
  turn(arm.c,rotation.multiply(rest.world));
}
function fitPalm(side,arm,fingertip,direction,pole,load){
  for(let i=0;i<5;i++){
    support.update();
    const gap=Math.min(support.clearance(side+'Hand'),support.clearance(side+'PalmHeel'));
    if(!Number.isFinite(gap) || Math.abs(gap-.001)<.0003)break;
    const wrist=pos(arm.c);wrist.y-=load*(gap-.001);
    solve(arm,wrist.toArray(),pole,undefined,true);
    poseHand(arm,fingertip,direction,load);
  }
}
function poseHip(side,leg){
  const pelvis=rot(hips).multiply(bind.get('Hips').world.clone().invert());
  const thigh=rot(leg.a).multiply(bind.get(side+'UpLeg').world.clone().invert());
  const axis=bind.get(side+'Leg').point.clone().sub(bind.get(side+'UpLeg').point).normalize();
  const swing=new Quaternion().setFromUnitVectors(axis.clone().applyQuaternion(pelvis),axis.applyQuaternion(thigh));
  const swung=swing.clone().multiply(pelvis);
  turn(bones.get(side+'HipFlex'),new Quaternion().slerp(swing,.50).multiply(pelvis).multiply(bind.get(side+'HipFlex').world));
  turn(bones.get(side+'ThighSwing'),swung.clone().slerp(thigh,.16).multiply(bind.get(side+'ThighSwing').world));
  const shin=rot(leg.b).multiply(bind.get(side+'Leg').world.clone().invert());
  // Sweep material rings along a circular fillet. A linear blend around a
  // single pivot shortens the back of the thigh into the top of the calf.
  const knee=pos(leg.b),upper=knee.clone().sub(pos(leg.a)).normalize();
  const lower=pos(leg.c).sub(knee).normalize(),bend=upper.angleTo(lower);
  const normal=lower.clone().addScaledVector(upper,-upper.dot(lower)).normalize();
  const radius=.124,tangent=radius*Math.tan(bend*.5);
  for(const [part,y] of kneeRings){
    const name=side+part,b=bones.get(name),rest=bind.get(name);
    const distance=rest.point.distanceTo(bind.get(side+'Leg').point)*(y<.491?1:y>.491?-1:0);
    let center,w;
    if(bend<.001 || Math.abs(distance)>=tangent){
      w=distance<0?0:1;
      center=knee.clone().addScaledVector(w?lower:upper,distance);
    }else{
      const t=.5+distance/(2*tangent),slope=2*tangent/(radius*bend);
      w=t+t*(1-t)*(1-2*t)*(slope-1);
      center=knee.clone().addScaledVector(upper,radius*Math.sin(w*bend)-tangent)
        .addScaledVector(normal,radius*(1-Math.cos(w*bend)));
    }
    b.position.copy(b.parent.worldToLocal(center));
    const unroll=.46*MathUtils.smootherstep(y,.579,.713);
    const orientation=thigh.clone().slerp(swung,unroll).slerp(shin,w);
    turn(b,orientation.multiply(rest.world));
  }
}
function poseAnkle(side,leg,wanted,loose,dangling) {
  const shin=rot(leg.b).multiply(bind.get(side+'Leg').world.clone().invert());
  const rotation=wanted.clone();
  if(loose>0)rotation.slerp(shin.clone().multiply(angles([.61,0,0])),loose);
  if(dangling>0) {
    // A dangling foot settles toes-down under gravity. Keep its roll from the
    // relaxed leg instead of imposing the board's flat orientation on the ankle.
    const forward=new Vector3(0,0,1).applyQuaternion(rotation);
    const down=new Vector3(side==='Left'?.38:-.38,-.68,.62).normalize();
    const settle=new Quaternion().setFromUnitVectors(forward,down);
    rotation.premultiply(new Quaternion().slerp(settle,.90*dangling));
  }
  const calfAxis=pos(leg.c).sub(pos(leg.b)).normalize();
  const toe=bind.get(side+'ToeBase').point.clone().sub(bind.get(side+'Foot').point).normalize().applyQuaternion(rotation);
  const towardKnee=calfAxis.clone().negate(),angle=toe.angleTo(towardKnee);
  if(angle<1.27)rotation.premultiply(new Quaternion().setFromAxisAngle(towardKnee.cross(toe).normalize(),1.27-angle));
  // Swing the foot at the ankle; transfer axial rotation gradually up the calf.
  const relative=rotation.clone().multiply(shin.clone().invert());
  if(relative.w<0)relative.set(-relative.x,-relative.y,-relative.z,-relative.w);
  const twist=2*Math.atan2(relative.x*calfAxis.x+relative.y*calfAxis.y+relative.z*calfAxis.z,relative.w);
  let calfTwist=MathUtils.clamp(twist*.72,-1.18,1.18);
  if(leg.bakeDt && leg.lastTwist!==undefined)calfTwist=leg.lastTwist+MathUtils.clamp(calfTwist-leg.lastTwist,-leg.bakeDt*12,leg.bakeDt*12);
  leg.nextTwist=calfTwist;
  const lower=new Quaternion().setFromAxisAngle(calfAxis,calfTwist).multiply(shin);
  // Limit articulation in the co-rotating calf frame. A shortest-path halfway
  // quaternion is ambiguous at 180 degrees and would flip the helper in a tuck.
  const goal=new Quaternion().rotateTowards(lower.clone().invert().multiply(rotation),1.49);
  leg.nextAnkle=leg.lastAnkle && leg.bakeDt?leg.lastAnkle.clone().rotateTowards(goal,leg.bakeDt*14):goal;
  rotation.copy(lower).multiply(leg.nextAnkle);
  turn(leg.c,rotation.clone().multiply(bind.get(side+'Foot').world));
  turn(bones.get(side+'CalfTwist'),lower.clone().multiply(bind.get(side+'CalfTwist').world));
  turn(bones.get(side+'AnkleFlex'),lower.slerp(rotation,.52).multiply(bind.get(side+'AnkleFlex').world));
}
function placeTorso(p) {
  hips.position.fromArray(p.hips);
  turn(hips,angles(p.pelvis).multiply(bind.get('Hips').world));
  offset('Spine02',p.chest.map(x=>x*.42));offset('Spine01',p.chest.map(x=>x*.58));
}
function apply(p,fitting=false,lag) {
  support.setShapeWeights(fitting?[]:shapeWeights(p));
  for(const [name,b] of bones) b.quaternion.copy(bind.get(name).local);
  tissue.reset();placeTorso(p);
  offset('neck',p.head.map(x=>x*.46));offset('Head',p.head.map(x=>x*.54));
  for(const {side,leg,arm,sole} of limbs) {
    leg.bakeDt=sampleInterval;
    const rotation=angles(p[side+'Sole']);
    const upInFootSpace=new Vector3(0,1,0).applyQuaternion(rotation.clone().invert());
    const pivotShift=v(gltf.asset.extras.ankleRig.offsets[side]).applyQuaternion(rotation);
    const target=v(p[side+'Foot']).add(pivotShift).toArray();
    const dangling=p.seat?.[side==='Right'?0:1]??0;
    const loose=Math.max(p[side+'FreeAnkle'][0],MathUtils.smootherstep(Math.abs(target[0]),.235,.43)*.94);
    const inboard=1-MathUtils.smootherstep(Math.abs(target[0]),.383,.45);
    let floor=target[1];
    const railRoom=.026*MathUtils.smootherstep(Math.abs(target[0]),.22,.32);
    for(const point of sole) floor=Math.max(floor,.002+railRoom-point.dot(upInFootSpace));
    target[1]=MathUtils.lerp(target[1],floor,inboard);
    solve(leg,target,p[side+'Knee'],.049);
    poseHip(side,leg);
    poseAnkle(side,leg,rotation,loose,dangling);
    // Set the heel on the real cambered deck independently of the seat.
    const seated=(p.seat?.[0]??0)+(p.seat?.[1]??0);
    if(seated*inboard>.001){
      support.update();
      const gap=support.clearance(side+'Foot');
      // During fitting, allow the heel pad to compress over its footprint.
      // Playback applies that pressure shape and seats it flush with the resin.
      const heelGap=fitting?-.0045:.00045;
      if(Number.isFinite(gap))target[1]-=inboard*seated*(gap-heelGap);
      const interval=sampleInterval;sampleInterval=0;
      solve(leg,target,p[side+'Knee'],.049,true);sampleInterval=interval;
      poseHip(side,leg);
      poseAnkle(side,leg,rotation,loose,dangling);
    }
    leg.lastTwist=leg.nextTwist;leg.lastAnkle=leg.nextAnkle;
    const seatedLoad=p.seat?.[side==='Left'?0:1]??0;
    const sign=side==='Left'?1:-1;
    // The scapula rotates up and protracts with a reaching arm. Keep the
    // humerus outside the raised chest contour when the IK chain straightens.
    const spine=bones.get('Spine01'),rest=bind.get(spine.name);
    const chestFrame=rot(spine).multiply(rest.world.clone().invert());
    const shoulderRest=bind.get(side+'Arm').point;
    const reach=v(p[side+'Hand']).sub(pos(spine)).applyQuaternion(chestFrame.clone().invert())
      .add(rest.point).sub(shoulderRest);
    const forward=MathUtils.smootherstep(reach.z,.015,.26);
    const raised=MathUtils.smootherstep(reach.y,-.12,.18);
    const reachLoad=Math.max(forward,raised);
    offset(side+'Shoulder',[0,sign*(.10*seatedLoad-.23*forward),sign*(.32*reachLoad-.31*seatedLoad)]);
    const outward=new Vector3(sign,0,0).applyQuaternion(chestFrame);
    const separation=reach.x*sign/Math.max(.15,reach.length());
    const widen=Math.max(0,.26-separation)*Math.min(.55,reach.length())*reachLoad;
    const handGoal=v(p[side+'Hand']).addScaledVector(outward,widen);
    arm.bakeDt=sampleInterval;
    solve(arm,handGoal.toArray(),p[side+'Elbow']);
    const fingertip=bones.get(side+'Hand_End'),direction=v(p[side+'Fingers']);
    const relaxed=p[side+'RelaxedWrist']?.[0];
    if(relaxed){
      const shaft=pos(arm.c).sub(pos(arm.b)).normalize();
      shaft.y-=.16;
      direction.normalize().lerp(shaft.normalize(),relaxed).normalize();
    }
    const nominal=p[side+'Hand'];
    const brace=(1-MathUtils.smootherstep(nominal[1],.075,.16))*(1-MathUtils.smootherstep(Math.abs(nominal[0]),.21,.32));
    arm.seatedLoad=seatedLoad;
    const palm=Math.max(arm.seatedLoad,brace);
    poseHand(arm,fingertip,direction,palm);
    if(palm>.001)fitPalm(side,arm,fingertip,direction,p[side+'Elbow'],palm);
    arm.lastRoll=arm.nextRoll;arm.lastBend=arm.nextBend;arm.lastPalm=arm.nextPalm;
  }
  tissue.apply(p,lag);support.update();
  // Seat each authored frame on its lowest inboard patch. A submerged paddle
  // blade clears the rail horizontally and therefore cannot lift the rider.
  if(!fitting){
    hips.position.y+=.0006-support.clearance();
    // Align the bearing palm to the final deck height after seating the hips.
    // Both the wrist pivot and the palm plane must agree with the loaded pose.
    for(const {side,arm} of limbs){
      const load=p.seat?.[side==='Left'?0:1]??0;
      if(load>.001)fitPalm(side,arm,bones.get(side+'Hand_End'),v(p[side+'Fingers']),p[side+'Elbow'],load);
    }
  }
}

const original=gltf.asset.extras?.aftertideBindData;
if(gltf.animations?.length && !original) throw new Error('Asset has animation from another author.');
const base=original??{accessors:gltf.accessors.length,views:gltf.bufferViews.length,length:gltf.buffers[0].byteLength};
gltf.asset.extras={...gltf.asset.extras,aftertideBindData:base};
gltf.accessors.length=base.accessors;gltf.bufferViews.length=base.views;gltf.animations=[];
const chunks=[sourceBin.subarray(0,base.length)];
let offsetBytes=base.length;
function bufferView(data){
  const padding=(4-offsetBytes%4)%4;
  if(padding){chunks.push(Buffer.alloc(padding));offsetBytes+=padding;}
  const view=gltf.bufferViews.push({buffer:0,byteOffset:offsetBytes,byteLength:data.byteLength})-1;
  chunks.push(Buffer.from(data.buffer,data.byteOffset,data.byteLength));offsetBytes+=data.byteLength;
  return view;
}
function accessor(values,width,min,max) {
  const data=Float32Array.from(values),view=bufferView(data);
  return gltf.accessors.push({bufferView:view,componentType:5126,count:data.length/width,
    type:{1:'SCALAR',3:'VEC3',4:'VEC4'}[width],...(min?{min,max}:{})})-1;
}
const primitive=gltf.meshes[0].primitives[0];
// Fit both ends of each seated weight transfer to the deck. Interpolating
// these patches lets the upper glutes move while the loaded underside stays put.
const seats=correctivePoses.map(p=>p.sit);
const shapes=['sit','fold','gather','perch','transfer'].flatMap(key=>correctivePoses.map(p=>({
  name:({sit:'Seated',fold:'Folded',gather:'Gathered',perch:'Perched',transfer:'Transfer'})[key]+p.side,
  pose:p[key],seated:key==='sit'?p.side:undefined
})));
shapes.push({name:'StepOut',pose:correctivePoses[0].stepOut},{name:'Lowered',pose:correctivePoses[0].lowered});
for(const [key,label] of [['lowSeat','LowSeat'],['highSeat','HighSeat'],['halfLow','HalfLowSeat'],['halfHigh','HalfHighSeat'],['deepLow','DeepLowSeat'],['deepHigh','DeepHighSeat']]){
  shapes.push(...correctivePoses.map(p=>({name:label+p.side,pose:p[key],seated:p.side})));
}
shapes.push(...correctivePoses.map(p=>({name:'Pass'+p.side,pose:p.pass})));
shapes.push(...ridingHipFits.map(([name,pose])=>({name,pose,upperThighs:true})));
function shapeWeights(p){
  const seat=p.seat??[0,0];
  const pass=p.footPass?.[0]??0;
  const riding=(p.hipFit??Array(ridingHipFits.length-1).fill(0)).map(w=>w*(1-pass));
  const shift=seats.map(sit=>MathUtils.clamp(((p.balance?.[0]??0)-sit.balance[0])/seatedShift,-1,1));
  const deep=Math.sin(2*Math.PI/7);
  const knots=[-1,-deep,-.5,0,.5,deep,1];
  const at=(index)=>seat.map((w,i)=>{
    const s=shift[i],v=knots[index];
    const lo=knots[index-1]??v-1,hi=knots[index+1]??v+1;
    return w*Math.max(0,s<v?(s-lo)/(v-lo):(hi-s)/(hi-v));
  });
  return [...at(3),...(p.fold??[0,0]),...(p.gather??[0,0]),...(p.perch??[0,0]),
    ...(p.transfer??[0,0]),p.step?.[0]??0,p.crouch?.[0]??0,...at(0),...at(6),...at(2),...at(4),
    ...at(1),...at(5),...(p.pass??[0,0]),...riding,pass];
}
function morphAccessor(data){
  const indices=[],values=[],min=[0,0,0],max=[0,0,0];
  for(let i=0;i<data.length;i+=3){
    if(!data[i]&&!data[i+1]&&!data[i+2])continue;
    indices.push(i/3);
    for(let j=0;j<3;j++){
      const value=data[i+j];values.push(value);min[j]=Math.min(min[j],value);max[j]=Math.max(max[j],value);
    }
  }
  // Only the moving patches occupy space in the shipped asset.
  const sparse={count:indices.length,indices:{bufferView:bufferView(Uint16Array.from(indices)),componentType:5123},
    values:{bufferView:bufferView(Float32Array.from(values))}};
  return gltf.accessors.push({componentType:5126,type:'VEC3',count:data.length/3,min,max,sparse})-1;
}
primitive.targets=shapes.map(({pose,seated,upperThighs},i)=>{
  apply(pose,true);
  const shape=support.corrective(i,seated,upperThighs);
  return {POSITION:morphAccessor(shape.position),NORMAL:morphAccessor(shape.normals)};
});
gltf.meshes[0].weights=shapes.map(()=>0);
gltf.meshes[0].extras={...gltf.meshes[0].extras,targetNames:shapes.map(s=>s.name)};
for(const {name,seconds,pose} of choreography) {
  const frames=Math.ceil(seconds*(/PaddleOut|Settle|PopUp/.test(name)?120:seconds<2?60:30)), times=[], tracks=new Map();
  const record=(node,path,value)=>{
    const key=node.name+'.'+path;
    if(!tracks.has(key))tracks.set(key,{node:nodes.indexOf(node),path,width:value.length,values:[]});
    const track=tracks.get(key), last=track.values.length-4;
    // q and -q describe the same rotation. Store consecutive keys on one hemisphere.
    if(path==='rotation' && last>=0 && value.reduce((sum,n,i)=>sum+n*track.values[last+i],0)<0) value=value.map(n=>-n);
    track.values.push(...value);
  };
  const poses=Array.from({length:frames+1},(_,i)=>pose(i/frames));
  const loop=/^(Lineup|Paddle$|Carve|Trim)/.test(name);
  const inertia=tissue.inertia(poses,seconds,loop,placeTorso);
  for(let i=0;i<=frames;i++){
    sampleInterval=i===0?0:seconds/frames;
    const p=poses[i];
    times.push(i*seconds/frames);apply(p,false,inertia[i]);
    for(const b of tissue.controls){
      record(b,'translation',b.position.toArray());record(b,'scale',b.scale.toArray());
    }
    record(nodes.find(n=>n.name==='Mesh0'),'weights',shapeWeights(p));
    record(hips,'translation',hips.position.toArray());
    for(const b of bones.values()){
      if((!b.children.length && !/GluteFold|CalfTwist|AnkleFlex|HipFlex|ThighSwing|FemurMid|KneeFlex|DistalHamstring|ProximalCalf|CalfBend|FemurBend|ForearmTwist|WristFlex|PalmHeel/.test(b.name)) || b.name.endsWith('ToeBase'))continue;
      if(kneeRings.some(([part])=>b.name.endsWith(part)))record(b,'translation',b.position.toArray());
      record(b,'rotation',b.quaternion.toArray());
    }
  }
  // Curved rails can pass through a rotating foot between two otherwise clear
  // keys. Check subframes with the same quaternion interpolation used by glTF.
  if(seconds<2){
    const lift=new Float32Array(frames+1),next=new Quaternion();
    const root=tracks.get(hips.name+'.translation').values;
    for(let frame=0;frame<frames;frame++)for(const u of [.25,.5,.75]){
      for(const {node,path,width,values} of tracks.values()){
        const i=frame*width,j=i+width;
        if(path==='rotation')nodes[node].quaternion.fromArray(values,i).slerp(next.fromArray(values,j),u);
        else if(path==='translation'||path==='scale'){
          const property=path==='translation'?'position':'scale';
          nodes[node][property].set(...[0,1,2].map(k=>MathUtils.lerp(values[i+k],values[j+k],u)));
        }
        else support.setShapeWeights(shapes.map((_,k)=>MathUtils.lerp(values[i+k],values[j+k],u)));
      }
      support.update();
      const correction=.0005-support.clearance();
      lift[frame]=Math.max(lift[frame],correction);
      lift[frame+1]=Math.max(lift[frame+1],correction);
    }
    for(let i=0;i<lift.length;i++)root[i*3+1]+=lift[i];
  }
  const input=accessor(times,1,[0],[Math.fround(seconds)]);
  const animation={name,samplers:[],channels:[]};
  for(const {node,path,width,values} of tracks.values()){
    const output=accessor(values,path==='weights'?1:width);
    const sampler=animation.samplers.push({input,output,interpolation:'LINEAR'})-1;
    animation.channels.push({sampler,target:{node,path}});
  }
  gltf.animations.push(animation);
}
gltf.buffers[0].byteLength=offsetBytes;
function chunk(type,data,fill) {
  const aligned=Math.ceil(data.length/4)*4, result=Buffer.alloc(8+aligned,fill);
  result.writeUInt32LE(aligned);result.write(type,4,'ascii');data.copy(result,8);return result;
}
const json=chunk('JSON',Buffer.from(JSON.stringify(gltf)),32), bin=chunk('BIN\0',Buffer.concat(chunks),0);
const header=Buffer.from(bytes.subarray(0,12));header.writeUInt32LE(12+json.length+bin.length,8);
const staging=new URL('./plover-surfer-'+process.pid+'.tmp',asset);
writeFileSync(staging,Buffer.concat([header,json,bin]));
renameSync(staging,asset);
console.log('Baked '+gltf.animations.length+' clips on '+bones.size+' rig joints.');
