import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createRider} from '../src/render/rider.ts';
import {createSurferAnimator} from '../src/render/surfer-animation.ts';

// The test runner has no image decoder. Keep the production skin, meshes and animation tracks.
const sharedRider = new URL('../src/art/plover-surfer.glb',import.meta.url);
async function readRig(asset) {
  const data=readFileSync(asset);
  const end=20+data.readUInt32LE(12);
  const model=JSON.parse(data.toString('utf8',20,end));
  model.materials=[{}];
  const json=Buffer.from(JSON.stringify(model));
  const padding=Buffer.alloc((4-json.length%4)%4,32);
  const glb=Buffer.concat([data.subarray(0,20),json,padding,data.subarray(end)]);
  glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(json.length+padding.length,12);
  return new GLTFLoader().parseAsync(Uint8Array.from(glb).buffer,'');
}

export async function contactRig(asset=sharedRider) {
  const model=await readRig(asset);
  const scene=model.scene;
  const animations=model.animations.length ? model.animations : (await readRig(sharedRider)).animations;
  const mesh=scene.getObjectByName('Mesh0');
  const animator=createSurferAnimator(scene,animations,mesh.skeleton);
  const {rider}=createRider(animator);
  const board=rider.children[0];
  const height=deckSampler(board.geometry);
  const points=mesh.geometry.attributes.position,weights=mesh.geometry.attributes.skinWeight,joints=mesh.geometry.attributes.skinIndex;
  const names=mesh.skeleton.bones.map(b=>b.name), tags=[], which=[];
  for(let i=0;i<points.count;i++){
    let influence=-1, name='';
    for(let k=0;k<4;k++) if(weights.getComponent(i,k)>influence) {
      influence=weights.getComponent(i,k);name=names[joints.getComponent(i,k)];
    }
    const tag=name.replace(/Toe.*/,'Foot').replace(/_End/,'');
    if(!tags.includes(tag))tags.push(tag);
    which.push(tags.indexOf(tag));
  }
  const vertex=new THREE.Vector3();
  function measure() {
    rider.updateMatrixWorld(true);
    const minima=tags.map(()=>Infinity);
    for(let i=0;i<points.count;i++){
      mesh.getVertexPosition(i,vertex).applyMatrix4(mesh.matrixWorld);
      const {x,y,z}=vertex;
      const tag=which[i];
      if(y-.19>minima[tag])continue;
      const gap=y-height(x,z);
      if(gap<minima[tag]){
        minima[tag]=gap;
      }
    }
    return Object.fromEntries(tags.map((tag,i)=>[tag,{gap:minima[i]}]));
  }
  return {rider,scene,mesh,animations,animator,measure,height};
}

// Bucket upward-facing triangles of the rendered board. Vertical rays use barycentric
// interpolation on those triangles, including at the rocker and rounded rails.
function deckSampler(geometry) {
  const p=geometry.attributes.position, ix=geometry.index, grid=new Map(), step=.05;
  const cell=n=>Math.floor(n/step), key=(x,z)=>x*1024+z;
  for(let i=0;i<(ix?.count??p.count);i+=3) {
    const [a,b,c]=[0,1,2].map(j=>new THREE.Vector3().fromBufferAttribute(p,ix?ix.getX(i+j):i+j));
    const u=b.clone().sub(a),v=c.clone().sub(a);
    const det=u.x*v.z-u.z*v.x;
    if(det>=-1e-12)continue;
    const tri={a,u,v,det};
    for(let x=cell(Math.min(a.x,b.x,c.x));x<=cell(Math.max(a.x,b.x,c.x));x++)
      for(let z=cell(Math.min(a.z,b.z,c.z));z<=cell(Math.max(a.z,b.z,c.z));z++) {
        const k=key(x,z);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(tri);
      }
  }
  return (x,z)=>{
    let deck=-Infinity;
    const tris=grid.get(key(cell(x),cell(z)));
    if(tris)for(const {a,u,v,det} of tris) {
      const dx=x-a.x,dz=z-a.z, s=(dx*v.z-dz*v.x)/det,t=(u.x*dz-u.z*dx)/det;
      if(s>=0&&t>=0&&s+t<=1)deck=Math.max(deck,a.y+s*u.y+t*v.y);
    }
    return deck;
  };
}
