import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationMixer, Quaternion, Vector3 } from 'three';
import { contactRig } from '../scripts/rider-contact.mjs';

// Cut closed rings through the bind surface. Carry the exact edge intersections
// through skinning so a twist that collapses the ankle is detectable in profile.
for(const region of ['ankle','wrist'])test('both '+region+'s retain their cross section and move continuously under load',async()=>{
  const {rider,scene,mesh,animations}=await contactRig();
  const mixer=new AnimationMixer(scene), geometry=mesh.geometry;
  const vertices=geometry.getAttribute('position'),indices=geometry.index!;
  type Edge={a:number,b:number,u:number};
  const sampled=new Map<number,Vector3>();
  function point(i:number){
    if(!sampled.has(i))sampled.set(i,new Vector3().fromBufferAttribute(vertices,i));
    return sampled.get(i)!;
  }
  const a=new Vector3(),b=new Vector3(),cross=new Vector3();
  function area(edges:Edge[][]){
    const normal=new Vector3();
    for(const [start,end] of edges){
      a.lerpVectors(point(start.a),point(start.b),start.u);
      b.lerpVectors(point(end.a),point(end.b),end.u);
      normal.add(cross.crossVectors(a,b));
    }
    return normal.length()*.5;
  }
  const wrist=region==='wrist';
  const bindPoint=(name:string)=>{
    const i=mesh.skeleton.bones.indexOf(mesh.skeleton.getBoneByName(name)!);
    return new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert());
  };
  const rings=[];
  const cuts=wrist?[-.055,-.035,-.015,0,.015,.030]:[.054,.070,.086,.102,.118,.134];
  for(const sign of [-1,1])for(const station of cuts){
    const side=sign===1?'Left':'Right',pivot=bindPoint(side+'Hand');
    const axis=pivot.clone().sub(bindPoint(side+'ForeArm')).normalize();
    const relative=new Vector3();
    function distance(i:number){
      return wrist?relative.fromBufferAttribute(vertices,i).sub(pivot).dot(axis):vertices.getY(i);
    }
    const segments:Edge[][]=[];
    for(let i=0;i<indices.count;i+=3){
      const ix=[indices.getX(i),indices.getX(i+1),indices.getX(i+2)];
      if(vertices.getX(ix[0])*sign<=0)continue;
      if(wrist && ix.some(j=>relative.fromBufferAttribute(vertices,j).distanceToSquared(pivot)>.14**2))continue;
      const hit:Edge[]=[];
      for(let j=0;j<3;j++){
        const a=ix[j],b=ix[(j+1)%3],ay=distance(a),by=distance(b);
        if((ay<station)===(by<station))continue;
        hit[by>ay?0:1]={a,b,u:(station-ay)/(by-ay)};
      }
      if(hit.length)segments.push(hit);
    }
    const rest=area(segments);
    assert.ok(segments.length>15 && rest>(wrist?.00055:.001));
    rings.push({segments,rest});
  }
  for(const clip of animations){
    const action=mixer.clipAction(clip).play();action.paused=true;
    const frames=Math.ceil(clip.duration*41);
    for(let i=0;i<=frames;i++){
      action.time=clip.duration*i/frames;mixer.update(0);rider.updateMatrixWorld(true);
      for(const [index,v] of sampled)mesh.getVertexPosition(index,v);
      for(const {segments,rest} of rings){
        const ratio=area(segments)/rest;
        assert.ok(ratio>(wrist?.92:.88) && ratio<(wrist?1.06:1.12),clip.name+' '+region+' area ratio '+ratio+' at '+action.time);
      }
    }
    const jointKeys=wrist?/(Hand|ForearmTwist|WristFlex|PalmHeel)\.quaternion$/:/(Foot|CalfTwist|AnkleFlex)\.quaternion$/;
    for(const track of clip.tracks.filter(t=>jointKeys.test(t.name))){
      for(let i=1;i<track.times.length;i++){
        const q=new Quaternion().fromArray(track.values,(i-1)*4).normalize();
        const next=new Quaternion().fromArray(track.values,i*4).normalize();
        assert.ok(q.angleTo(next)<.38,clip.name+' abrupt key on '+track.name);
      }
    }
    action.stop();
  }
});

test('feet and wrists complete the return to the seated pose without a rotation reset',async()=>{
  const {animations}=await contactRig();
  for(const side of ['Left','Right']){
    const rest=animations.find(c=>c.name==='Lineup'+side)!;
    const settle=animations.find(c=>c.name==='Settle'+side)!;
    for(const track of rest.tracks.filter(t=>/(Foot|CalfTwist|AnkleFlex|Hand|ForearmTwist|WristFlex|PalmHeel)\.quaternion$/.test(t.name))){
      const other=settle.tracks.find(t=>t.name===track.name)!;
      const end=new Quaternion().fromArray(other.values,other.values.length-4).normalize();
      const start=new Quaternion().fromArray(track.values).normalize();
      assert.ok(end.angleTo(start)<.015,side+' return changed '+track.name);
    }
  }
});
