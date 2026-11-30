import {MathUtils,Matrix4} from 'three';
import {DECK_HEIGHT,deckHeight} from '../src/render/longboard.ts';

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
  const groups=new Map(), all=[];
  let seatWeights=[0,0];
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
    const v={x,y,z,influences,seat:[]};
    if(!groups.has(part))groups.set(part,[]);
    groups.get(part).push(v);all.push(v);
  }
  function update() {
    nodes.filter(n=>!n.parent).forEach(n=>n.updateMatrixWorld(true));
    skin.joints.forEach((j,i)=>palette[i].multiplyMatrices(nodes[j].matrixWorld,inverse[i]));
  }
  function clearance(part) {
    let gap=Infinity;
    for(const vertex of (part?groups.get(part):all)){
      let {x,y,z,influences}=vertex;
      for(let i=0;i<vertex.seat.length;i++){
        const d=vertex.seat[i],w=seatWeights[i];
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
  function seatShape(side) {
    // Invert the blended skin matrix to express the pressure deformation in bind
    // space. The exported morph follows the original bones, normals and UV seams.
    const deltas=new Float32Array(all.length*3),matrix=new Matrix4();
    all.forEach(({x,y,z,influences,seat},i)=>{
      const heel=y<.082 && z<.023 && (side===0?x>0:x<0);
      if(!heel && (y<.57 || y>.98 || Math.abs(x)>.25))return;
      const m=matrix.elements;m.fill(0);
      for(const {m:bone,w} of influences)for(let k=0;k<16;k++)m[k]+=bone[k]*w;
      const px=m[0]*x+m[4]*y+m[8]*z+m[12],py=m[1]*x+m[5]*y+m[9]*z+m[13];
      const pz=m[2]*x+m[6]*y+m[10]*z+m[14],gap=py+DECK_HEIGHT-deckHeight(px,pz);
      // Linear skinning pulls the inseam up between the turned thighs. Restore
      // the soft-tissue volume behind the seam before shaping its loaded surface.
      const seam=heel?0:Math.exp(-Math.pow(x/.076,2)) * Math.exp(-Math.pow((y-.803)/.077,4));
      const back=1-MathUtils.smoothstep(z,.005,.078);
      const settle=.068*seam*back;
      if(gap>.012 && settle<.0001)return;
      const dy=Math.max(-settle,.0005-gap);
      const dz=-.016*seam*back;
      matrix.invert();
      const delta=[m[4]*dy+m[8]*dz,m[5]*dy+m[9]*dz,m[6]*dy+m[10]*dz];
      seat[side]=delta;deltas.set(delta,i*3);
    });
    return deltas;
  }
  return {update,clearance,seatShape,setSeatWeights(weights){seatWeights=weights??[0,0];}};
}
