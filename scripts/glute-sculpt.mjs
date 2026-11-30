import {MathUtils,Vector3} from 'three';

// Split long edges around the seat before shaping it. A marked edge is
// shared by both incident triangles, including matching copies at UV seams.
function refineSeat(model,bin){
  const base=model.asset.extras.aftertideBindData,primitive=model.meshes[0].primitives[0];
  function attribute(index){
    const a=model.accessors[index],v=model.bufferViews[a.bufferView];
    const T={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
    const width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
    return {a,v,T,width,values:Array.from(new T(bin.buffer,bin.byteOffset+v.byteOffset+(a.byteOffset??0),a.count*width))};
  }
  const attrs=Object.fromEntries(Object.entries(primitive.attributes).map(([k,i])=>[k,attribute(i)]));
  const pos=attrs.POSITION.values,indices=attribute(primitive.indices),out=[],edges=new Map();
  const p=new Vector3(),q=new Vector3();
  const inSeat=v=>v.y>.733&&v.y<1.078&&Math.abs(v.x)<.222&&v.z<.055;
  function midpoint(a,b){
    const key=Math.min(a,b)*65536+Math.max(a,b);
    if(edges.has(key))return edges.get(key);
    p.fromArray(pos,3*a);q.fromArray(pos,3*b);
    if(!inSeat(p)||!inSeat(q)||p.distanceToSquared(q)<.009**2){edges.set(key,-1);return -1;}
    const i=pos.length/3,weights=new Map(),jw=attrs.WEIGHTS_0.values,ji=attrs.JOINTS_0.values;
    for(const v of [a,b])for(let j=0;j<4;j++)weights.set(ji[4*v+j],(weights.get(ji[4*v+j])??0)+jw[4*v+j]);
    const top=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=top.reduce((s,v)=>s+v[1],0);
    for(const [name,{width,values}] of Object.entries(attrs))for(let j=0;j<width;j++){
      if(name==='JOINTS_0')values.push(top[j]?.[0]??0);
      else if(name==='WEIGHTS_0')values.push((top[j]?.[1]??0)/sum);
      else values.push(.5*(values[a*width+j]+values[b*width+j]));
    }
    q.fromArray(attrs.NORMAL.values,3*i).normalize().toArray(attrs.NORMAL.values,3*i);
    edges.set(key,i);return i;
  }
  for(let i=0;i<indices.values.length;i+=3){
    const [a,b,c]=indices.values.slice(i,i+3),ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a);
    if(ab>=0&&bc>=0&&ca>=0)out.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);
    else if(ab>=0&&bc>=0)out.push(ab,b,bc,a,ab,bc,a,bc,c);
    else if(bc>=0&&ca>=0)out.push(bc,c,ca,b,bc,ca,b,ca,a);
    else if(ca>=0&&ab>=0)out.push(ca,a,ab,c,ca,ab,c,ab,b);
    else if(ab>=0)out.push(a,ab,c,ab,b,c);
    else if(bc>=0)out.push(b,bc,a,bc,c,a);
    else if(ca>=0)out.push(c,ca,b,ca,a,b);
    else out.push(a,b,c);
  }
  if(pos.length/3>=65536)throw Error('Seat exceeds the skin template index width');
  indices.values=out;indices.a.max=[pos.length/3-1];
  const changed=new Map();
  for(const {a,T,values,width} of [...Object.values(attrs),indices]){
    changed.set(a.bufferView,Buffer.from(T.from(values).buffer));a.count=values.length/width;
  }
  const parts=[];let length=0;
  for(let i=0;i<base.views;i++){
    const v=model.bufferViews[i],old=v.byteOffset??0;
    const bytes=changed.get(i)??bin.subarray(old,old+v.byteLength),padding=(4-length%4)%4;
    if(padding){parts.push(Buffer.alloc(padding));length+=padding;}
    v.byteOffset=length;v.byteLength=bytes.length;parts.push(bytes);length+=bytes.length;
  }
  base.length=length;
  return Buffer.concat(parts);
}

// Reshape the bind mesh. The same surface carries the body, swimsuit and
// shirt hem, so their fit survives every pose and every UV split.
export function sculptGlutes(model,bin){
  if(model.asset.extras.gluteSculpt)return bin;
  bin=refineSeat(model,bin);
  const primitive=model.meshes[0].primitives[0],attrs=primitive.attributes;
  function read(index,T,width){
    const a=model.accessors[index],v=model.bufferViews[a.bufferView];
    return new T(bin.buffer,bin.byteOffset+v.byteOffset+(a.byteOffset??0),a.count*width);
  }
  const pos=read(attrs.POSITION,Float32Array,3),normals=read(attrs.NORMAL,Float32Array,3);
  const faces=read(primitive.indices,model.accessors[primitive.indices].componentType===5123?Uint16Array:Uint32Array,1);
  const smooth=MathUtils.smootherstep,weld=new Map(),vertices=[],surface=[];
  for(let i=0;i<pos.length/3;i++){
    const x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2],u=Math.abs(x);
    const key=[x,y,z].map(v=>Math.round(v*1e6)).join('/');
    if(!weld.has(key)){
      const p=new Vector3(x,y,z);
      const span=smooth(y,.748,.812)*(1-smooth(y,.972,1.064))*(1-smooth(u,.192,.224));
      const high=Math.exp(-.5*((y-.908)/.082)**2);
      const lobe=Math.exp(-.5*((u-.084)/.083)**2)*(.35+.65*smooth(u,0,.054));
      p.z-=.067*span*high*lobe*(1-smooth(z,-.064,.048));
      p.x+=Math.sign(x)*.021*span*high*smooth(u,.035,.141)*(1-smooth(z,-.025,.083));
      const resurface=span*(1-smooth(z,.010,.095));
      const vertex={p,normal:new Vector3(),resurface,neighbors:new Set()};
      weld.set(key,vertex);surface.push(vertex);
    }
    vertices.push(weld.get(key));
  }
  const a=new Vector3(),b=new Vector3();
  for(let j=0;j<faces.length;j+=3){
    const p=vertices[faces[j]],q=vertices[faces[j+1]],r=vertices[faces[j+2]];
    const normal=a.subVectors(q.p,p.p).cross(b.subVectors(r.p,p.p));
    p.normal.add(normal);q.normal.add(normal);r.normal.add(normal);
    for(let edge=0;edge<3;edge++){
      const v=vertices[faces[j+edge]],n=vertices[faces[j+(edge+1)%3]];
      if(v!==n){v.neighbors.add(n);n.neighbors.add(v);}
    }
  }
  const patches=surface.filter(v=>v.resurface>0);
  for(const v of patches){
    v.normal.normalize();v.fair=new Vector3();v.terms=[];let total=0;
    for(const n of v.neighbors){const w=1/Math.max(.001,v.p.distanceTo(n.p));v.terms.push([n,w]);total+=w;}
    for(const term of v.terms)term[1]/=total;
  }
  // Fair the old garment ridges off the enlarged lobes before fitting the poses.
  for(let i=0;i<46;i++){
    for(const v of patches){v.fair.set(0,0,0);for(const [n,w] of v.terms)v.fair.addScaledVector(n.p,w);}
    // Keep each texel at its authored height and lateral station. Tangential
    // smoothing would make the stitched hem wander between dense UV islands.
    for(const v of patches){
      const dz=v.fair.sub(v.p).dot(v.normal)*v.normal.z;
      v.p.z+=dz*(i%2?-.23:.62)*v.resurface;
    }
  }
  for(const v of surface)v.normal.set(0,0,0);
  for(let j=0;j<faces.length;j+=3){
    const p=vertices[faces[j]],q=vertices[faces[j+1]],r=vertices[faces[j+2]];
    if(!p.resurface&&!q.resurface&&!r.resurface)continue;
    const n=a.subVectors(q.p,p.p).cross(b.subVectors(r.p,p.p));
    p.normal.add(n);q.normal.add(n);r.normal.add(n);
  }
  for(const v of surface)v.normal.normalize();
  const lo=new Vector3(Infinity,Infinity,Infinity),hi=lo.clone().negate();
  for(const [i,v] of vertices.entries()){
    v.p.toArray(pos,3*i);lo.min(v.p);hi.max(v.p);
    if(v.resurface)a.fromArray(normals,3*i).lerp(v.normal,v.resurface).normalize().toArray(normals,3*i);
  }
  // Subdivision can put a midpoint on the opposite side of the cleft from
  // one of its endpoints. The two muscle pads attach separately to the sacrum.
  const joints=read(attrs.JOINTS_0,Uint8Array,4),weights=read(attrs.WEIGHTS_0,Float32Array,4);
  const names=model.skins[0].joints.map(id=>model.nodes[id].name),sacrum=names.indexOf('Hips');
  for(const [i,{p}] of vertices.entries()){
    if(p.y<.72||p.y>1.078||Math.abs(p.x)>.23)continue;
    let reassigned=false;
    for(let k=0;k<4;k++){
      const j=4*i+k,name=names[joints[j]];
      if(!weights[j]||!name.includes('Glute'))continue;
      const fold=name.endsWith('Fold');
      const outsideAttachment=fold?p.y<=.75||p.y>=.93||p.z>=.011:p.y<=.775||p.y>=1||p.z>=.013;
      if((name.startsWith('Left')?p.x<=0:p.x>=0) || outsideAttachment){
        joints[j]=sacrum;reassigned=true;
      }
    }
    if(reassigned){
      const paint=new Map();
      for(let j=4*i;j<4*i+4;j++)if(weights[j])paint.set(joints[j],(paint.get(joints[j])??0)+weights[j]);
      const kept=[...paint].sort((a,b)=>b[1]-a[1]);
      for(let k=0;k<4;k++){joints[4*i+k]=kept[k]?.[0]??0;weights[4*i+k]=kept[k]?.[1]??0;}
    }
  }
  model.accessors[attrs.POSITION].min=lo.toArray();model.accessors[attrs.POSITION].max=hi.toArray();
  model.asset.extras.gluteSculpt=true;
  return bin;
}
