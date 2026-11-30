import {Bone, MathUtils, Vector3} from 'three';

// Refine the Meshy bind skin once, before choreography is baked. Existing vertex
// indices and UV islands are preserved. Appended edge vertices are shared by faces.
export function refineAnkles(gltf,bin) {
  const extras=gltf.asset.extras??={};
  if(extras.ankleRig)return bin;
  const base=extras.aftertideBindData??{accessors:gltf.accessors.length,views:gltf.bufferViews.length,length:bin.length};
  const primitive=gltf.meshes[0].primitives[0],skin=gltf.skins[0];
  const nodes=gltf.nodes.map(n=>{
    const b=new Bone();b.position.fromArray(n.translation??[0,0,0]);
    b.quaternion.fromArray(n.rotation??[0,0,0,1]);b.scale.fromArray(n.scale??[1,1,1]);return b;
  });
  gltf.nodes.forEach((n,i)=>n.children?.forEach(j=>nodes[i].add(nodes[j])));
  const point=b=>b.getWorldPosition(new Vector3());
  const index=name=>gltf.nodes.findIndex(n=>n.name===name);
  const offsets={};
  function helper(name,parent,worldPoint){
    const p=nodes[parent].worldToLocal(worldPoint.clone()).toArray(),b=new Bone();
    b.position.fromArray(p);nodes[parent].add(b);nodes.push(b);
    const id=gltf.nodes.push({name,translation:p})-1;
    gltf.nodes[parent].children.push(id);skin.joints.push(id);
  }
  for(const side of ['Left','Right']){
    const calf=index(side+'Leg'),ankle=index(side+'Foot'),toe=index(side+'ToeBase');
    const old=point(nodes[ankle]),forefoot=point(nodes[toe]);
    const pivot=old.clone();pivot.y=.072;
    offsets[side]=pivot.clone().sub(old).toArray();
    // Move the fulcrum down to the malleoli. Keep the original forefoot in place.
    nodes[ankle].position.copy(nodes[calf].worldToLocal(pivot.clone()));
    gltf.nodes[ankle].translation=nodes[ankle].position.toArray();
    nodes[toe].position.copy(nodes[ankle].worldToLocal(forefoot));
    gltf.nodes[toe].translation=nodes[toe].position.toArray();
    helper(side+'CalfTwist',calf,point(nodes[calf]).lerp(pivot,.50));
    helper(side+'AnkleFlex',calf,pivot);
  }
  const replacements=new Map();
  const types={5121:Uint8Array,5123:Uint16Array,5126:Float32Array};
  function read(accessor,width) {
    const a=gltf.accessors[accessor],v=gltf.bufferViews[a.bufferView],T=types[a.componentType];
    const offset=bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0);
    return Array.from({length:a.count},(_,i)=>Array.from(new T(bin.buffer,offset+i*(v.byteStride??width*T.BYTES_PER_ELEMENT),width)));
  }
  function replace(accessor,array,width) {
    const a=gltf.accessors[accessor],typed=new types[a.componentType](array);
    replacements.set(a.bufferView,Buffer.from(typed.buffer));a.count=array.length/width;
  }
  const vertices=read(primitive.attributes.POSITION,3),normal=read(primitive.attributes.NORMAL,3);
  const uv=read(primitive.attributes.TEXCOORD_0,2),joints=read(primitive.attributes.JOINTS_0,4),weights=read(primitive.attributes.WEIGHTS_0,4);
  const triangles=read(primitive.indices,1).flat(),refined=[],edges=new Map();
  // UV islands duplicate vertices at exactly the same bind position. Use one
  // tangent plane there so refining the heel never opens a geometric seam.
  const seamNormals=new Map();
  const positionKey=p=>p.map(v=>Math.round(v*1e6)).join(',');
  vertices.forEach((p,i)=>{
    if(p[1]<.025||p[1]>.193)return;
    const k=positionKey(p),n=seamNormals.get(k)??new Vector3();
    n.add(new Vector3(...normal[i]));seamNormals.set(k,n);
  });
  for(const n of seamNormals.values())n.normalize();
  vertices.forEach((p,i)=>{const n=seamNormals.get(positionKey(p));if(n)normal[i]=n.toArray();});
  function midpoint(a,b){
    const p=vertices[a],q=vertices[b];
    if(Math.min(p[1],q[1])<.026||Math.max(p[1],q[1])>.192)return -1;
    if(Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])<.009)return -1;
    const key=a<b?a+':'+b:b+':'+a;
    if(edges.has(key))return edges.get(key);
    const blend=list=>list[a].map((v,k)=>(v+list[b][k])*.5);
    const i=vertices.length,center=blend(vertices);
    const na=new Vector3(...normal[a]),nb=new Vector3(...normal[b]),edge=new Vector3(...q).sub(new Vector3(...p));
    const rounded=new Vector3(...center).addScaledVector(na,-.19*edge.dot(na)).addScaledVector(nb,.19*edge.dot(nb));
    vertices.push(rounded.toArray());uv.push(blend(uv));
    const n=blend(normal),length=Math.hypot(...n)||1;normal.push(n.map(x=>x/length));
    const mixed=new Map();
    for(const v of [a,b])joints[v].forEach((id,j)=>mixed.set(id,(mixed.get(id)??0)+weights[v][j]*.5));
    const kept=[...mixed].sort((u,v)=>v[1]-u[1]).slice(0,4);
    while(kept.length<4)kept.push([0,0]);
    const total=kept.reduce((sum,e)=>sum+e[1],0);
    joints.push(kept.map(e=>e[0]));weights.push(kept.map(e=>e[1]/total));
    edges.set(key,i);return i;
  }
  for(let i=0;i<triangles.length;i+=3){
    const [a,b,c]=triangles.slice(i,i+3),ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a);
    if(ab>=0&&bc>=0&&ca>=0)refined.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);
    else if(ab>=0&&bc>=0)refined.push(ab,b,bc,a,ab,bc,a,bc,c);
    else if(bc>=0&&ca>=0)refined.push(bc,c,ca,b,bc,ca,b,ca,a);
    else if(ca>=0&&ab>=0)refined.push(ca,a,ab,c,ca,ab,c,ab,b);
    else if(ab>=0)refined.push(a,ab,c,ab,b,c);
    else if(bc>=0)refined.push(b,bc,a,bc,c,a);
    else if(ca>=0)refined.push(c,ca,b,ca,a,b);
    else refined.push(a,b,c);
  }
  const skinIndex=name=>skin.joints.indexOf(index(name));
  const parts=Object.fromEntries(['Left','Right'].map(side=>[side,Object.fromEntries(
    ['Foot','ToeBase','Toe_end','Leg','AnkleFlex','CalfTwist'].map(part=>[part,skinIndex(side+part)]))]));
  for(let i=0;i<vertices.length;i++){
    const [x,y,z]=vertices[i];
    if(y>.49)continue;
    const b=parts[x>0?'Left':'Right'];
    const old=new Map(joints[i].map((id,k)=>[id,0]));
    joints[i].forEach((id,k)=>old.set(id,old.get(id)+weights[i][k]));
    let influence;
    if(y<.207){
      // The Achilles transitions up the back of the ankle. The instep and
      // calcaneus stay with the foot. Share bend across successive joint rings.
      const h=y-.57*Math.max(0,z+.008);
      const flex=MathUtils.smootherstep(h,.032,.083),calf=MathUtils.smootherstep(h,.073,.155);
      const toes=(old.get(b.ToeBase)??0)+(old.get(b.Toe_end)??0);
      influence=new Map([[b.Foot,(1-flex)*(1-toes)],[b.ToeBase,(1-flex)*toes],
        [b.AnkleFlex,flex*(1-calf)],[b.CalfTwist,flex*calf]]);
    }else{
      const shin=old.get(b.Leg)??0,twist=1-MathUtils.smootherstep(y,.207,.49);
      old.set(b.Leg,shin*(1-twist));old.set(b.CalfTwist,shin*twist);influence=old;
    }
    const list=[...influence].filter(([,v])=>v>1e-7).sort((a,b)=>b[1]-a[1]).slice(0,4);
    const sum=list.reduce((s,v)=>s+v[1],0);
    while(list.length<4)list.push([0,0]);
    joints[i]=list.map(e=>e[0]);weights[i]=list.map(e=>e[1]/sum);
  }
  for(const [attribute,data,width] of [['POSITION',vertices,3],['NORMAL',normal,3],['TEXCOORD_0',uv,2],['JOINTS_0',joints,4],['WEIGHTS_0',weights,4]]){
    replace(primitive.attributes[attribute],data.flat(),width);
  }
  replace(primitive.indices,refined,1);
  const inverse=skin.joints.flatMap(id=>{
    nodes[id].updateWorldMatrix(true,false);return nodes[id].matrixWorld.clone().invert().toArray();
  });
  replace(skin.inverseBindMatrices,inverse,16);
  const chunks=[];let offset=0;
  for(const [i,view] of gltf.bufferViews.slice(0,base.views).entries()){
    const data=replacements.get(i)??bin.subarray(view.byteOffset,view.byteOffset+view.byteLength);
    const pad=(4-offset%4)%4;if(pad){chunks.push(Buffer.alloc(pad));offset+=pad;}
    view.byteOffset=offset;view.byteLength=data.length;chunks.push(data);offset+=data.length;
  }
  base.length=offset;extras.aftertideBindData=base;extras.ankleRig={offsets};
  return Buffer.concat(chunks);
}
