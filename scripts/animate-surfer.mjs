// Bake the board-space choreography onto the existing Meshy skin. Run with Node.
import { readFileSync, writeFileSync } from 'node:fs';
import { Bone, Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { bindTissue } from './tissue-skin.mjs';
import { tissueMotion } from './tissue-motion.mjs';
import { refineHips } from './hip-skin.mjs';
import { refineAnkles } from './ankle-skin.mjs';
import { skinSupport } from './skin-support.mjs';
import { choreography,correctivePoses,seatedShift } from './surf-choreography.mjs';

const asset = new URL('../src/art/plover-surfer.glb',import.meta.url);
const bytes = readFileSync(asset);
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
const sourceBin=bindTissue(gltf,hipBin,nodes);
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
    function cost(candidate) {
      knee.copy(base).addScaledVector(candidate,radius);
      let error=3*Math.max(0,minJointY-knee.y)**2;
      const separation=radial.copy(knee).sub(mid).dot(outward);
      error+=2.5*Math.max(0,.088-separation)**2;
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
  if(!palmLoad)return;
  const sign=arm.c.name.startsWith('Left')?1:-1;
  const rest=bind.get(arm.c.name);
  const axis=bind.get(fingertip.name).point.clone().sub(rest.point);
  const handBasis=basis(axis,new Vector3(sign*.91,.35,.22));
  const planted=basis(direction,new Vector3(0,1,0)).multiply(handBasis.invert()).multiply(rest.world);
  turn(arm.c,rot(arm.c).slerp(planted,palmLoad));
}
function poseHip(side,leg){
  const pelvis=rot(hips).multiply(bind.get('Hips').world.clone().invert());
  const thigh=rot(leg.a).multiply(bind.get(side+'UpLeg').world.clone().invert());
  const axis=bind.get(side+'Leg').point.clone().sub(bind.get(side+'UpLeg').point).normalize();
  const swing=new Quaternion().setFromUnitVectors(axis.clone().applyQuaternion(pelvis),axis.applyQuaternion(thigh));
  const swung=swing.clone().multiply(pelvis);
  turn(bones.get(side+'HipFlex'),new Quaternion().slerp(swing,.50).multiply(pelvis).multiply(bind.get(side+'HipFlex').world));
  turn(bones.get(side+'ThighSwing'),swung.slerp(thigh,.16).multiply(bind.get(side+'ThighSwing').world));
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
    solve(arm,p[side+'Hand'],p[side+'Elbow']);
    const fingertip=bones.get(side+'Hand_End'),direction=v(p[side+'Fingers']);
    const palm=p.seat?.[side==='Left'?0:1]??0;
    poseHand(arm,fingertip,direction,palm);
    if(palm>.001) {
      // The rear palm bears weight with the pelvis. Correct the wrist, so a long
      // finger touching the deck can never lift the entire seat off the board.
      const dt=sampleInterval;sampleInterval=0;
      for(let i=0;i<3;i++){
        support.update();
        const gap=support.clearance(side+'Hand');
        if(!Number.isFinite(gap) || Math.abs(gap-.002)<.0005)break;
        const wrist=pos(arm.c);wrist.y-=palm*(gap-.002);
        solve(arm,wrist.toArray(),p[side+'Elbow']);
        poseHand(arm,fingertip,direction,palm);
      }
      sampleInterval=dt;
    }
  }
  tissue.apply(p,lag);support.update();
  // Seat each authored frame on its lowest inboard patch. A submerged paddle
  // blade clears the rail horizontally and therefore cannot lift the rider.
  if(!fitting)hips.position.y+=.0006-support.clearance();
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
  pose:key==='sit'?p.lowSeat:p[key],seated:key==='sit'?p.side:undefined
})));
shapes.push({name:'StepOut',pose:correctivePoses[0].stepOut},{name:'Lowered',pose:correctivePoses[0].lowered});
shapes.push(...correctivePoses.map(p=>({name:'ShiftedSeat'+p.side,pose:p.highSeat,seated:p.side})));
function shapeWeights(p){
  const seat=p.seat??[0,0];
  const shifted=seats.map((sit,i)=>seat[i]*MathUtils.clamp(.5+((p.balance?.[0]??0)-sit.balance[0])/(2*seatedShift),0,1));
  return [...seat.map((w,i)=>w-shifted[i]),...(p.fold??[0,0]),...(p.gather??[0,0]),...(p.perch??[0,0]),
    ...(p.transfer??[0,0]),p.step?.[0]??0,p.crouch?.[0]??0,...shifted];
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
primitive.targets=shapes.map(({pose,seated},i)=>{
  apply(pose,true);
  const shape=support.corrective(i,seated);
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
      if((!b.children.length && !/CalfTwist|AnkleFlex|HipFlex|ThighSwing/.test(b.name)) || b.name.endsWith('Shoulder') || b.name.endsWith('ToeBase'))continue;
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
writeFileSync(asset,Buffer.concat([header,json,bin]));
console.log('Baked '+gltf.animations.length+' clips on '+bones.size+' rig joints.');
