import {Bone, MathUtils, Vector3} from 'three';

// Rebind the femoral heads inside the pelvis and carry leg twist below the
// inguinal crease. The original Meshy UVs and the ankle rig stay in bind space.
export function refineHips(model,bin) {
  const extras=model.asset.extras;
  if(extras.hipRig)return bin;
  const skin=model.skins[0],base=extras.aftertideBindData,primitive=model.meshes[0].primitives[0];
  const bones=model.nodes.map(n=>{
    const b=new Bone();
    b.position.fromArray(n.translation??[0,0,0]);
    b.quaternion.fromArray(n.rotation??[0,0,0,1]);
    b.scale.fromArray(n.scale??[1,1,1]);
    return b;
  });
  model.nodes.forEach((n,i)=>n.children?.forEach(j=>bones[i].add(bones[j])));
  const index=name=>model.nodes.findIndex(n=>n.name===name);
  const world=i=>bones[i].getWorldPosition(new Vector3());
  function move(i,position){
    const b=bones[i];b.position.copy(b.parent.worldToLocal(position.clone()));
    model.nodes[i].translation=b.position.toArray();
  }
  function helper(parent,name,pivot){
    const id=bones.length,b=new Bone();bones[parent].add(b);bones.push(b);
    model.nodes.push({name});model.nodes[parent].children.push(id);
    move(id,pivot);skin.joints.push(id);
  }
  for(const side of ['Left','Right']){
    const hip=index(side+'UpLeg'),knee=index(side+'Leg');
    const kneePoint=world(knee),children=model.nodes[knee].children.map(j=>[j,world(j)]);
    const pivot=world(hip);pivot.x=side==='Left'?.092:-.092;pivot.y=.865;pivot.z=.017;
    move(hip,pivot);
    kneePoint.y=.491;move(knee,kneePoint);
    for(const [id,p] of children)move(id,p);
    helper(index('Hips'),side+'HipFlex',pivot);
    helper(index('Hips'),side+'ThighSwing',pivot);
  }
  const attr=name=>{
    const a=model.accessors[primitive.attributes[name]],v=model.bufferViews[a.bufferView];
    const T=a.componentType===5121?Uint8Array:Float32Array;
    return new T(bin.buffer,bin.byteOffset+v.byteOffset+(a.byteOffset??0),a.count*(name==='POSITION'?3:4));
  };
  const xyz=attr('POSITION'),joints=attr('JOINTS_0'),weights=attr('WEIGHTS_0');
  const names=skin.joints.map(i=>model.nodes[i].name),pelvis=names.indexOf('Hips');
  const ids=Object.fromEntries(['Left','Right'].map(side=>[side,Object.fromEntries(
    ['UpLeg','Leg','HipFlex','ThighSwing'].map(key=>[key,names.indexOf(side+key)]))]));
  const smooth=MathUtils.smootherstep;
  for(let i=0;i<xyz.length/3;i++){
    const x=xyz[3*i],y=xyz[3*i+1],z=xyz[3*i+2];
    if(y<.43 || y>1.08)continue;
    const w=new Map();let available=0;
    for(let k=0;k<4;k++){
      const id=joints[i*4+k],weight=weights[i*4+k];
      if(!weight)continue;
      if(names[id]==='Hips'||/^(Left|Right)(UpLeg|Leg)$/.test(names[id]))available+=weight;
      else w.set(id,weight);
    }
    if(available<.001)continue;
    const add=(id,v)=>w.set(id,(w.get(id)??0)+available*v);
    const group=ids[x>=0?'Left':'Right'];
    const kneeShare=1-smooth(y,.45,.54);
    // The seam rises at the outer hip and sits lower between the two thighs.
    const outer=smooth(Math.abs(x),.015,.155);
    const jointLine=.806+.067*outer+.012*smooth(z,-.06,.09);
    const joint=smooth(y,jointLine-.13,jointLine+.082);
    const upper=smooth(y,jointLine-.080,jointLine+.056);
    const thigh=1-joint;
    const roll=smooth(y,.56,.738);
    add(group.Leg,kneeShare);
    add(group.UpLeg,(1-kneeShare)*thigh*(1-roll));
    const bridge=smooth(y,.755,.80);
    const sideMix=MathUtils.lerp(x>=0?1:0,smooth(x,-.055,.055),bridge);
    const swing=(1-kneeShare)*thigh*roll;
    add(ids.Left.ThighSwing,swing*sideMix);add(ids.Right.ThighSwing,swing*(1-sideMix));
    // Blend both sides at the central inseam and attach the waist to the pelvis.
    const flex=(1-kneeShare)*joint*(1-upper);
    add(ids.Left.HipFlex,flex*sideMix);add(ids.Right.HipFlex,flex*(1-sideMix));
    add(pelvis,(1-kneeShare)*joint*upper);
    const ranked=[...w].filter(([,v])=>v>1e-7).sort((a,b)=>b[1]-a[1]).slice(0,4);
    const sum=ranked.reduce((total,v)=>total+v[1],0);
    for(let k=0;k<4;k++){joints[i*4+k]=ranked[k]?.[0]??0;weights[i*4+k]=(ranked[k]?.[1]??0)/sum;}
  }
  const a=model.accessors[skin.inverseBindMatrices],v=model.bufferViews[a.bufferView];
  if(v.byteOffset+v.byteLength!==base.length)throw Error('Expected inverse binds at the end of the source skin');
  const inverse=new Float32Array(skin.joints.length*16);
  skin.joints.forEach((j,i)=>{bones[j].updateWorldMatrix(true,false);bones[j].matrixWorld.clone().invert().toArray(inverse,i*16);});
  v.byteLength=inverse.byteLength;a.count=skin.joints.length;base.length=v.byteOffset+v.byteLength;
  extras.hipRig=true;
  return Buffer.concat([bin.subarray(0,v.byteOffset),Buffer.from(inverse.buffer)]);
}
