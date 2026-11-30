// Bake the board-space choreography onto the existing Meshy skin. Run with Node.
import { readFileSync, writeFileSync } from 'node:fs';
import { Bone, Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { choreography } from './surf-choreography.mjs';

const asset = new URL('../src/art/plover-surfer.glb',import.meta.url);
const bytes = readFileSync(asset);
const jsonEnd = 20 + bytes.readUInt32LE(12);
const gltf = JSON.parse(bytes.toString('utf8',20,jsonEnd));
const sourceBin = bytes.subarray(jsonEnd+8);
const nodes = gltf.nodes.map(node=>{
  const bone=new Bone();
  bone.name=node.name;
  bone.position.fromArray(node.translation??[0,0,0]);
  bone.quaternion.fromArray(node.rotation??[0,0,0,1]);
  bone.scale.fromArray(node.scale??[1,1,1]);
  return bone;
});
gltf.nodes.forEach((n,i)=>n.children?.forEach(j=>nodes[i].add(nodes[j])));
const bones = new Map(gltf.skins[0].joints.map(i=>[nodes[i].name,nodes[i]]));
const v = xyz => new Vector3(...xyz);
const pos = b => b.getWorldPosition(new Vector3());
const rot = b => b.getWorldQuaternion(new Quaternion());
const angles = xyz => new Quaternion().setFromEuler(new Euler(...xyz,'YXZ'));
const bind = new Map([...bones].map(([name,b])=>[name,{local:b.quaternion.clone(),world:rot(b),point:pos(b)}]));
const hips=bones.get('Hips');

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
function solve(limb,target,pole,minJointY) {
  const {a,b,upper,lower}=limb;
  const pivot=pos(a),axis=v(target).sub(pivot);
  const distance=MathUtils.clamp(axis.length(),Math.abs(upper-lower)+.001,upper+lower-.001);
  axis.normalize();
  const along=(upper*upper-lower*lower+distance*distance)/(2*distance);
  const radius=Math.sqrt(Math.max(0,upper*upper-along*along));
  const bend=v(pole);bend.addScaledVector(axis,-bend.dot(axis)).normalize();
  if(minJointY!==undefined) clearDeck(bend,axis,pivot.y+axis.y*along,radius,minJointY);
  // When a limb passes near full extension its preferred pole can cross the limb
  // axis. Carry the bend plane through that singularity without twisting the skin.
  if (sampleInterval && limb.previousBend) {
    const transport=new Quaternion().setFromUnitVectors(limb.lastAxis,axis);
    const previous=limb.previousBend.clone().applyQuaternion(transport);
    const angle=Math.atan2(axis.dot(previous.clone().cross(bend)),previous.dot(bend));
    const limit=sampleInterval*(minJointY===undefined?9:7.5);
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
function apply(p) {
  for(const [name,b] of bones) b.quaternion.copy(bind.get(name).local);
  hips.position.fromArray(p.hips);
  turn(hips,angles(p.pelvis).multiply(bind.get('Hips').world));
  offset('Spine02',p.chest.map(x=>x*.42));offset('Spine01',p.chest.map(x=>x*.58));
  offset('neck',p.head.map(x=>x*.46));offset('Head',p.head.map(x=>x*.54));
  for(const {side,leg,arm,sole} of limbs) {
    const rotation=angles(p[side+'Sole']);
    const upInFootSpace=new Vector3(0,1,0).applyQuaternion(rotation.clone().invert());
    const target=[...p[side+'Foot']];
    for(const point of sole) target[1]=Math.max(target[1],.002-point.dot(upInFootSpace));
    solve(leg,target,p[side+'Knee'],.069);
    turn(leg.c,rotation.multiply(bind.get(side+'Foot').world));
    solve(arm,p[side+'Hand'],p[side+'Elbow']);
    aim(arm.c,bones.get(side+'Hand_End'),v(p[side+'Fingers']));
  }
}

const original=gltf.asset.extras?.aftertideBindData;
if(gltf.animations?.length && !original) throw new Error('Asset has animation from another author.');
const base=original??{accessors:gltf.accessors.length,views:gltf.bufferViews.length,length:gltf.buffers[0].byteLength};
gltf.asset.extras={...gltf.asset.extras,aftertideBindData:base};
gltf.accessors.length=base.accessors;gltf.bufferViews.length=base.views;gltf.animations=[];
const chunks=[sourceBin.subarray(0,base.length)];
let offsetBytes=base.length;
function accessor(values,width,min,max) {
  const data=Float32Array.from(values);
  const padding=(4-offsetBytes%4)%4;
  if(padding){chunks.push(Buffer.alloc(padding));offsetBytes+=padding;}
  const view=gltf.bufferViews.push({buffer:0,byteOffset:offsetBytes,byteLength:data.byteLength})-1;
  chunks.push(Buffer.from(data.buffer));offsetBytes+=data.byteLength;
  return gltf.accessors.push({bufferView:view,componentType:5126,count:data.length/width,
    type:{1:'SCALAR',3:'VEC3',4:'VEC4'}[width],...(min?{min,max}:{})})-1;
}
for(const {name,seconds,pose} of choreography) {
  const frames=Math.ceil(seconds*30), times=[], tracks=new Map();
  const record=(node,path,value)=>{
    const key=node.name+'.'+path;
    if(!tracks.has(key))tracks.set(key,{node:nodes.indexOf(node),path,width:value.length,values:[]});
    const track=tracks.get(key), last=track.values.length-4;
    // q and -q describe the same rotation. Store consecutive keys on one hemisphere.
    if(path==='rotation' && last>=0 && value.reduce((sum,n,i)=>sum+n*track.values[last+i],0)<0) value=value.map(n=>-n);
    track.values.push(...value);
  };
  for(let i=0;i<=frames;i++){
    sampleInterval=i===0?0:seconds/frames;
    times.push(i*seconds/frames);apply(pose(i/frames));
    record(hips,'translation',hips.position.toArray());
    for(const b of bones.values()){
      if(!b.children.length || b.name.endsWith('Shoulder') || b.name.endsWith('ToeBase'))continue;
      record(b,'rotation',b.quaternion.toArray());
    }
  }
  const input=accessor(times,1,[0],[Math.fround(seconds)]);
  const animation={name,samplers:[],channels:[]};
  for(const {node,path,width,values} of tracks.values()){
    const output=accessor(values,width);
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
console.log('Baked '+gltf.animations.length+' clips on '+bones.size+' Meshy joints.');
