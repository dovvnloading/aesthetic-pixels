import {AnimationMixer,Vector3} from 'three';
import {pathToFileURL} from 'node:url';
import {contactRig} from './rider-contact.mjs';
import {replayInput} from '../src/qa/replay-input.ts';
import {SurfSimulation} from '../src/sim/surf.ts';

// Compare the same material on each side, in the moving pelvis frame.
// Triangle area weighting keeps a dense seam from dominating the result.
export function gluteProfile(mesh){
  const g=mesh.geometry,attr=g.attributes.position,rest=Array.from({length:attr.count},(_,i)=>new Vector3().fromBufferAttribute(attr,i));
  const areas=new Float64Array(attr.count),a=new Vector3(),b=new Vector3();
  for(let j=0;j<g.index.count;j+=3){
    const i=g.index.getX(j),k=g.index.getX(j+1),l=g.index.getX(j+2);
    const share=a.subVectors(rest[k],rest[i]).cross(b.subVectors(rest[l],rest[i])).length()/6;
    areas[i]+=share;areas[k]+=share;areas[l]+=share;
  }
  const sk=mesh.skeleton,pelvis=sk.getBoneByName('Hips'),ibm=sk.boneInverses[sk.bones.indexOf(pelvis)];
  const socket=.017,zones=[];
  for(const [name,sign] of [['Left',1],['Right',-1]]){
    for(const [part,x0,x1,y0,y1,zMax] of [
      ['Lower',.045,.116,.817,.850,-.042],
      ['Outer',.099,.157,.813,.875,-.032],
      ['Upper',.040,.146,.865,.934,-.046],
    ]){
      const ids=[],weights=[];let area=0,depth=0;
      for(const [i,{x,y,z}] of rest.entries()){
        if(sign*x<=x0||sign*x>=x1||y<=y0||y>=y1||z>=zMax)continue;
        ids.push(i);weights.push(areas[i]);area+=areas[i];depth+=areas[i]*(socket-z);
      }
      if(ids.length<20)throw Error('Insufficient skin coverage on '+name+part);
      zones.push({name:name+part,ids,weights,depth,bindDepth:depth/area});
    }
  }
  const local=pelvis.matrixWorld.clone();
  return {bindDepth:Object.fromEntries(zones.map(z=>[z.name,z.bindDepth])),sample(){
    local.copy(pelvis.matrixWorld).multiply(ibm).invert().multiply(mesh.matrixWorld);
    return Object.fromEntries(zones.map(({name,ids,weights,depth})=>{
      let total=0;
      for(let j=0;j<ids.length;j++)total+=weights[j]*(socket-mesh.getVertexPosition(ids[j],a).applyMatrix4(local).z);
      return [name,total/depth];
    }));
  }};
}

export async function auditGlutes(asset,frequency=60){
  const {rider,scene,mesh,animations,animator}=await contactRig(asset);
  const profile=gluteProfile(mesh),mixer=new AnimationMixer(scene),poses={};
  function record(name,t){
    rider.updateMatrixWorld(true);
    const group=poses[name]??={frames:0,regions:{}};
    group.frames++;
    for(const [part,value] of Object.entries(profile.sample())){
      const bounds=group.regions[part]??={min:Infinity,max:-Infinity};
      if(value<bounds.min){bounds.min=value;bounds.minTime=t;}
      if(value>bounds.max){bounds.max=value;bounds.maxTime=t;}
    }
  }
  let marked;
  for(const clip of animations){
    const action=mixer.clipAction(clip).play();action.paused=true;
    const steps=Math.ceil(clip.duration*frequency);
    for(let i=0;i<=steps;i++){
      action.time=i*clip.duration/steps;mixer.update(0);record(clip.name,action.time);
    }
    if(clip.name==='CarveRight'){
      action.time=.75*clip.duration;mixer.update(0);rider.updateMatrixWorld(true);marked=profile.sample();
    }
    action.stop();
  }
  for(const d of [1,-1]){
    const sim=new SurfSimulation(d);
    for(let tick=0;tick<=840;tick++){
      if(tick)sim.step(replayInput(tick-1,d));animator.update(sim.state);record('Replay'+d,sim.state.time);
    }
  }
  return {bindDepthMetres:profile.bindDepth,loadedRightCarve:marked,poses};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(JSON.stringify(await auditGlutes(process.argv[2],120),(k,v)=>typeof v==='number'?+v.toFixed(5):v,2));
}
