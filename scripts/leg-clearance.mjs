import {Box3,Matrix3,Matrix4,Ray,Triangle,Vector3} from 'three';

// Refit material-space patches to the posed triangles. Touching at a single
// point is allowed. A segment piercing a non-adjacent surface is a crossing.
export function legClearance(mesh){
  const geometry=mesh.geometry,xyz=geometry.attributes.position,index=geometry.index;
  const rest=Array.from({length:xyz.count},(_,i)=>new Vector3().fromBufferAttribute(xyz,i));
  const posed=rest.map(p=>p.clone()),used=new Set(),faces=[];
  for(let i=0;i<index.count;i+=3){
    const ids=[0,1,2].map(j=>index.getX(i+j));
    const center=new Triangle(...ids.map(id=>rest[id])).getMidpoint(new Vector3());
    if(center.y>1.16 || Math.abs(center.x)>.24)continue;
    ids.forEach(id=>used.add(id));
    const restNormal=new Triangle(...ids.map(id=>rest[id])).getNormal(new Vector3());
    faces.push({center,restNormal,vertex:ids[0],points:ids.map(id=>posed[id]),box:new Box3()});
  }
  function tree(faces){
    const box=new Box3();
    if(faces.length<=8)return {box,faces};
    for(const f of faces)box.expandByPoint(f.center);
    const size=box.getSize(new Vector3()),axis=size.x>size.y&&size.x>size.z?'x':size.y>size.z?'y':'z';
    faces.sort((a,b)=>a.center[axis]-b.center[axis]);
    const mid=faces.length>>1;
    return {box,children:[tree(faces.slice(0,mid)),tree(faces.slice(mid))]};
  }
  function refit(node){
    node.box.makeEmpty();
    if(node.faces){for(const f of node.faces)node.box.union(f.box);}
    else for(const child of node.children)node.box.union(refit(child));
    return node.box;
  }
  const ray=new Ray(),hit=new Vector3();
  function crosses(a,b){
    for(let i=0;i<3;i++){
      const start=a[i],end=a[(i+1)%3];
      ray.set(start,ray.direction.subVectors(end,start));
      if(ray.intersectTriangle(...b,false,hit)){
        const distance=hit.distanceToSquared(start);
        if(distance>1e-12 && distance<start.distanceToSquared(end)-1e-10)return true;
      }
    }
    return false;
  }
  function intersect(a,b,minSpan){
    if(!a.box.intersectsBox(b.box))return;
    if(a.children){for(const c of a.children){const f=intersect(c,b,minSpan);if(f)return f;}return;}
    if(b.children){for(const c of b.children){const f=intersect(a,c,minSpan);if(f)return f;}return;}
    for(const f of a.faces)for(const g of b.faces){
      if(!f.box.intersectsBox(g.box)||f.center.distanceToSquared(g.center)<minSpan*minSpan)continue;
      if(crosses(f.points,g.points)||crosses(g.points,f.points))return [f,g].map(f=>f.center.toArray().map(v=>+v.toFixed(3)));
    }
  }
  const patch=predicate=>tree(faces.filter(f=>predicate(f.center)));
  const waist=patch(p=>p.y>.88),thigh=patch(p=>p.y>.56&&p.y<=.88);
  const shin=patch(p=>p.y<.42),left=patch(p=>p.y<.807&&p.x>0),right=patch(p=>p.y<.807&&p.x<0);
  const pairs={waistThigh:[waist,thigh,.12],waistShin:[waist,shin,.12],foldedKnee:[thigh,shin,.14],oppositeLegs:[left,right,.012]};
  // A pinched shin can turn triangles inside out without touching the
  // opposite leg. Compare the face to its bind normal in the moving joint frame.
  const shaft=faces.filter(({center:p})=>p.y>.268 && p.y<.742);
  const {skinIndex,skinWeight}=geometry.attributes,sk=mesh.skeleton;
  const frame=sk.bones.map(()=>new Matrix3()),m=new Matrix4(),inverse=new Matrix4();
  const transported=new Vector3(),normal=new Vector3(),e=new Vector3(),v=new Vector3();
  function reversedFace(){
    inverse.copy(mesh.matrixWorld).invert();
    for(let i=0;i<sk.bones.length;i++){
      m.multiplyMatrices(inverse,sk.bones[i].matrixWorld).multiply(sk.boneInverses[i]);
      frame[i].setFromMatrix4(m);
    }
    for(const f of shaft){
      const [a,b,c]=f.points;
      normal.subVectors(b,a).cross(e.subVectors(c,a)).normalize();
      transported.set(0,0,0);
      for(let j=0;j<4;j++){
        const weight=skinWeight.getComponent(f.vertex,j);
        if(weight)transported.addScaledVector(v.copy(f.restNormal).applyMatrix3(frame[skinIndex.getComponent(f.vertex,j)]),weight);
      }
      if(normal.dot(transported.normalize())<-.20)return f.center.toArray();
    }
  }
  return ()=>{
    for(const i of used)mesh.getVertexPosition(i,posed[i]);
    for(const f of faces)f.box.setFromPoints(f.points);
    for(const group of [waist,thigh,shin,left,right])refit(group);
    const issues=Object.fromEntries(Object.entries(pairs).map(([k,args])=>[k,intersect(...args)]).filter(([,v])=>v));
    const reversed=reversedFace();if(reversed)issues.reversedShaftFace=reversed;
    return issues;
  };
}