import {MathUtils,Matrix4,Vector3} from 'three';
import {hipSurface} from './hip-surface.mjs';
import {boardSection,DECK_HEIGHT,deckHeight} from '../src/render/longboard.ts';

// Evaluate the same four-weight skin as the renderer. Use deck clearance at each
// vertex instead of treating a wrist, knee or ankle joint as the contact point.
export function skinSupport(gltf,bytes,nodes) {
  const primitive=gltf.meshes[0].primitives[0],skin=gltf.skins[0];
  function read(index,width) {
    const a=gltf.accessors[index],v=gltf.bufferViews[a.bufferView];
    const size={5121:1,5123:2,5126:4}[a.componentType];
    const stride=v.byteStride??(width*size), start=(v.byteOffset??0)+(a.byteOffset??0);
    return (i,j)=>{
      const offset=start+i*stride+j*size;
      return size===4?bytes.readFloatLE(offset):bytes.readUIntLE(offset,size);
    };
  }
  const xyz=read(primitive.attributes.POSITION,3), joints=read(primitive.attributes.JOINTS_0,4);
  const weights=read(primitive.attributes.WEIGHTS_0,4),ibm=read(skin.inverseBindMatrices,16);
  const inverse=skin.joints.map((_,i)=>new Matrix4().fromArray(Array.from({length:16},(_,j)=>ibm(i,j))));
  const palette=inverse.map(()=>new Matrix4());
  const gluteFrames=['RightGlute','LeftGlute'].map(name=>palette[skin.joints.findIndex(id=>nodes[id].name===name)]);
  const groups=new Map(), all=[];
  let shapeWeights=[];
  for(let i=0;i<gltf.accessors[primitive.attributes.POSITION].count;i++) {
    const x=xyz(i,0),y=xyz(i,1),z=xyz(i,2), influences=[];
    let strongest=-1,name='';
    for(let k=0;k<4;k++) {
      const w=weights(i,k);if(!w)continue;
      const b=joints(i,k);
      influences.push({m:palette[b].elements,w});
      if(w>strongest){strongest=w;name=nodes[skin.joints[b]].name;}
    }
    const part=name.replace(/Toe.*/,'Foot').replace(/_End/,'');
    const v={x,y,z,influences,correctives:[]};
    if(!groups.has(part))groups.set(part,[]);
    groups.get(part).push(v);all.push(v);
  }
  const index=read(primitive.indices,1),normal=read(primitive.attributes.NORMAL,3);
  all.forEach((v,i)=>{v.i=i;v.normal=new Vector3(normal(i,0),normal(i,1),normal(i,2));});
  const fit=hipSurface(all,Array.from({length:gltf.accessors[primitive.indices].count},(_,i)=>index(i,0)));
  function update() {
    nodes.filter(n=>!n.parent).forEach(n=>n.updateMatrixWorld(true));
    skin.joints.forEach((j,i)=>palette[i].multiplyMatrices(nodes[j].matrixWorld,inverse[i]));
  }
  function clearance(part) {
    let gap=Infinity;
    for(const vertex of (part?groups.get(part):all)){
      let {x,y,z,influences}=vertex;
      for(let i=0;i<vertex.correctives.length;i++){
        const d=vertex.correctives[i],w=shapeWeights[i];
        if(d && w){x+=d[0]*w;y+=d[1]*w;z+=d[2]*w;}
      }
      let px=0,py=0,pz=0;
      for(const {m,w} of influences) {
        px+=w*(m[0]*x+m[4]*y+m[8]*z+m[12]);
        py+=w*(m[1]*x+m[5]*y+m[9]*z+m[13]);
        pz+=w*(m[2]*x+m[6]*y+m[10]*z+m[14]);
      }
      if(py>gap+.13)continue;
      gap=Math.min(gap,py+DECK_HEIGHT-deckHeight(px,pz));
    }
    return gap;
  }
  function corrective(index,seated,upperThighs=false) {
    const matrix=new Matrix4();
    const shape=fit(({influences})=>{
      const m=matrix.elements;m.fill(0);
      for(const {m:bone,w} of influences)for(let k=0;k<16;k++)m[k]+=bone[k]*w;
      return matrix;
    },(rest,p)=>{
      if(!seated)return;
      const heel=rest.y<.082 && rest.z<.023 && (seated==='Right'?rest.x>0:rest.x<0);
      if(!heel && (rest.y<.57 || rest.y>.94 || Math.abs(rest.x)>.24))return;
      let deck=deckHeight(p.x,p.z)-DECK_HEIGHT+(heel?.0005:.0001);
      if(!heel && rest.y>.754 && rest.z<.04){
        // Distribute bearing pressure past the rail over the width of the
        // seat pad. An abrupt end to the contact plane cuts a lip into the skin.
        const radius=boardSection(p.z).halfWidth;
        const edge=Math.min(Math.abs(p.x),radius*.945);
        const rim=deckHeight(edge,p.z)-DECK_HEIGHT+.0001;
        deck=Math.max(deck,rim-.32*Math.max(0,Math.abs(p.x)-edge));
      }
      // Load the underside of the seat while the femoral heads stay high
      // enough for the upper thighs to retain their round section.
      const pad=MathUtils.smootherstep(rest.y,.754,.792)*(1-MathUtils.smootherstep(rest.y,.858,.899))
        *(1-MathUtils.smootherstep(rest.z,-.006,.044))*(1-MathUtils.smootherstep(Math.abs(rest.x),.14,.184));
      p.y=Math.max(deck,p.y-.049*pad);
    },gluteFrames,Boolean(seated));
    all.forEach((v,i)=>{
      const delta=shape.position.subarray(i*3,i*3+3);
      if(upperThighs){
        const influence=MathUtils.smootherstep(v.y,.235,.30)*(1-MathUtils.smootherstep(v.y,.955,1.015));
        for(let k=0;k<3;k++){delta[k]*=influence;shape.normals[i*3+k]*=influence;}
      }
      if(delta.some(n=>n!==0))v.correctives[index]=delta;
    });
    return shape;
  }
  return {update,clearance,corrective,setShapeWeights(weights){shapeWeights=weights;}};
}
