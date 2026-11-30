import {pathToFileURL} from 'node:url';
import {AnimationMixer,Quaternion,Vector3} from 'three';
import {legClearance} from './leg-clearance.mjs';
import {contactRig} from './rider-contact.mjs';
import {SurfSimulation} from '../src/sim/surf.ts';
import {replayInput} from '../src/qa/replay-input.ts';

// Each section is a set of oriented material line segments. Its endpoints
// stay on the same triangle edges as the skin moves, even under twist.
const cuts={
  pelvis:[.836,.846,.855,.875,.895,.915,.935,.955,.975,1.005],upperThigh:[.753,.776,.800,.813,.821],
  midThigh:[.57,.607,.647,.685,.72],knee:[.448,.475,.498,.522,.545],
  calf:[.164,.216,.278,.336,.389,.426],ankle:[.055,.075,.096,.119,.139],
};
export function legSections(mesh){
  const {position}=mesh.geometry.attributes,index=mesh.geometry.index;
  const rest=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i));
  const posed=rest.map(v=>v.clone()),used=new Set(),rings=[];
  for(const [region,heights] of Object.entries(cuts))for(const y of heights)for(const side of region==='pelvis'?[0]:[-1,1]){
    const segments=[];
    for(let i=0;i<index.count;i+=3){
      const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)];
      if(ids.some(j=>Math.abs(rest[j].x)>.245) || (side && ids.every(j=>rest[j].x*side<0)))continue;
      const hit=[];
      for(let k=0;k<3;k++){
        const a=ids[k],b=ids[(k+1)%3],dy=rest[b].y-rest[a].y;
        if((rest[a].y<y)===(rest[b].y<y))continue;
        hit[dy>0?0:1]={a,b,t:(y-rest[a].y)/dy};used.add(a);used.add(b);
      }
      if(hit.length)segments.push(hit);
    }
    const ends=new Map(),point=new Vector3();
    for(const pair of segments)for(const [j,p] of pair.entries()){
      point.lerpVectors(rest[p.a],rest[p.b],p.t);
      const id=point.toArray().map(n=>Math.round(n*1e5)).join('/');
      ends.set(id,(ends.get(id)??0)+(j===0?1:-1));
    }
    if(segments.length<8 || [...ends.values()].some(x=>x))throw Error('Open section at '+region+' '+side+' '+y);
    rings.push({region,y,side,segments});
  }
  const a=new Vector3(),b=new Vector3(),cross=new Vector3(),normal=new Vector3();
  function area(r){
    normal.set(0,0,0);
    for(const [p,q] of r.segments){
      a.lerpVectors(posed[p.a],posed[p.b],p.t);b.lerpVectors(posed[q.a],posed[q.b],q.t);
      normal.add(cross.crossVectors(a,b));
    }
    return normal.length()*.5;
  }
  for(const ring of rings)ring.bind=area(ring);
  return ()=>{for(const i of used)mesh.getVertexPosition(i,posed[i]);
    return rings.map(r=>({region:r.region,y:r.y,side:r.side,ratio:area(r)/r.bind}));};
}

function legSeams(mesh){
  const xyz=mesh.geometry.attributes.position,duplicates=new Map(),pairs=[];
  const a=new Vector3(),b=new Vector3();
  for(let i=0;i<xyz.count;i++){
    a.fromBufferAttribute(xyz,i);
    if(a.y>1.02 || Math.abs(a.x)>.235)continue;
    const key=a.toArray().map(v=>Math.round(v*1e6)).join('/');
    if(duplicates.has(key))pairs.push([duplicates.get(key),i]);
    else duplicates.set(key,i);
  }
  return ()=>{
    let distance=0;
    for(const [i,j] of pairs)distance=Math.max(distance,mesh.getVertexPosition(i,a).distanceToSquared(mesh.getVertexPosition(j,b)));
    return Math.sqrt(distance);
  };
}

function femurTwist(mesh){
  const sk=mesh.skeleton;
  const frame=name=>{
    const b=sk.getBoneByName(name),rest=sk.boneInverses[sk.bones.indexOf(b)].clone().invert();
    const pivot=new Vector3().setFromMatrixPosition(rest);
    const inv=new Quaternion().setFromRotationMatrix(rest).invert(),q=new Quaternion();
    return {pivot,delta:()=>b.getWorldQuaternion(q).multiply(inv)};
  };
  const pelvis=frame('Hips');
  const legs=['Left','Right'].map(side=>{
    const thigh=frame(side+'UpLeg');
    return {side,thigh,axis:frame(side+'Leg').pivot.sub(thigh.pivot).normalize()};
  });
  const a=new Vector3(),b=new Vector3(),swing=new Quaternion();
  return ()=>legs.map(({side,thigh,axis})=>{
    const base=pelvis.delta(),q=thigh.delta();
    swing.setFromUnitVectors(a.copy(axis).applyQuaternion(base),b.copy(axis).applyQuaternion(q)).multiply(base);
    const rel=swing.invert().multiply(q);
    return {side,degrees:2*Math.atan2(Math.abs(rel.x*axis.x+rel.y*axis.y+rel.z*axis.z),Math.abs(rel.w))*180/Math.PI};
  });
}

export async function auditLegs(asset,frequency=60,checkCrossings=false){
  const {scene,mesh,animations,animator}=await contactRig(asset);
  const sample=legSections(mesh),mixer=new AnimationMixer(scene);
  const twist=femurTwist(mesh),seams=legSeams(mesh);
  const clearance=checkCrossings?legClearance(mesh):undefined,result={};
  function register(group,t){
    scene.updateMatrixWorld(true);
    const entry=result[group]??={frames:0,regions:{},twist:{degrees:0},seamGap:0,crossings:{}};
    entry.frames++;
    entry.seamGap=Math.max(entry.seamGap,seams());
    for(const {side,degrees} of twist()){
      if(degrees>entry.twist.degrees)entry.twist={degrees,side,time:t};
    }
    if(clearance){
      for(const [pair,centers] of Object.entries(clearance())){
        const issue=entry.crossings[pair]??={frames:0,time:t,centers};
        issue.frames++;
      }
    }
    for(const r of sample()){
      if(!Number.isFinite(r.ratio)||r.ratio<=0)throw Error('Invalid section at '+group+' '+t);
      const range=entry.regions[r.region]??={min:Infinity,max:0};
      const at=[+t.toFixed(3),r.y,r.side];
      if(r.ratio<range.min){range.min=r.ratio;range.minAt=at;}
      if(r.ratio>range.max){range.max=r.ratio;range.maxAt=at;}
    }
  }
  for(const clip of animations){
    const action=mixer.clipAction(clip).play();action.paused=true;
    const frames=Math.ceil(clip.duration*frequency);
    for(let i=0;i<=frames;i++){
      action.time=i*clip.duration/frames;
      mixer.update(0);register(clip.name,action.time);
    }
    action.stop();
  }
  for(const direction of [1,-1]){
    const sim=new SurfSimulation(direction);
    for(let tick=0;tick<=840;tick++){
      if(tick)sim.step(replayInput(tick-1,direction));
      animator.update(sim.state);register('Replay'+direction,sim.state.time);
    }
  }
  return result;
}


if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=await auditLegs(process.argv[2],120,true);
  console.log(JSON.stringify(report,(key,value)=>typeof value==='number'?Number(value.toFixed(7)):value,2));
}
