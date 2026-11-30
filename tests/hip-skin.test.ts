import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationMixer, Box3, Ray, Triangle, Vector3 } from 'three';
import {SurfSimulation} from '../src/sim/surf.ts';
import {replayInput} from '../src/qa/replay-input.ts';
import { contactRig } from '../scripts/rider-contact.mjs';

test('both returns keep the waistband clear of the thighs around the twelve-second replay frame',async()=>{
  const {scene,mesh,animations,animator}=await contactRig();
  const mixer=new AnimationMixer(scene),model=mesh.geometry;
  const xyz=model.attributes.position,indices=model.index!;
  const rest=Array.from({length:xyz.count},(_,i)=>new Vector3().fromBufferAttribute(xyz,i));
  const posed=rest.map(p=>p.clone());
  function face(a:number,b:number,c:number,center:Vector3){
    return {center,triangle:new Triangle(posed[a],posed[b],posed[c]),bounds:new Box3()};
  }
  const waist:ReturnType<typeof face>[]=[],legs:typeof waist=[];
  const used=new Set<number>(),edges=new Map<string,{a:number,b:number,length:number}>();
  const waistVertex=(p:Vector3)=>Math.abs(p.x)<.20 && p.y>.89 && p.y<.965;
  for(let i=0;i<indices.count;i+=3){
    const ids=[indices.getX(i),indices.getX(i+1),indices.getX(i+2)];
    const [a,b,c]=ids,center=new Triangle(rest[a],rest[b],rest[c]).getMidpoint(new Vector3());
    if(Math.abs(center.x)>.205 || center.y<.58 || center.y>1.01)continue;
    const region=center.y>.88?waist:legs;
    region.push(face(a,b,c,center));ids.forEach(id=>used.add(id));
    ids.forEach((x,j)=>{
      const y=ids[(j+1)%3];
      if(waistVertex(rest[x]) && waistVertex(rest[y])){
        const key=Math.min(x,y)+'/'+Math.max(x,y);
        edges.set(key,{a:x,b:y,length:rest[x].distanceTo(rest[y])});
      }
    });
  }
  const ray=new Ray(),hit=new Vector3();
  function crosses(a:Triangle,b:Triangle){
    for(const [start,end] of [[a.a,a.b],[a.b,a.c],[a.c,a.a]]){
      ray.set(start,ray.direction.subVectors(end,start));
      if(ray.intersectTriangle(b.a,b.b,b.c,false,hit) &&
        start.distanceToSquared(hit)<start.distanceToSquared(end)-1e-10)return true;
    }
    return false;
  }
  assert.ok(edges.size>100 && waist.length>100 && legs.length>100);
  function checkSurface(side:string,time:number){
    for(const j of used)mesh.getVertexPosition(j,posed[j]);
    for(const f of [...waist,...legs])f.bounds.setFromPoints([f.triangle.a,f.triangle.b,f.triangle.c]);
    for(const w of waist)for(const l of legs){
      // Adjacent rings share the fold. Detect contact across distant pieces
      // of the bind surface, including the shirt hem and both shorts openings.
      if(w.center.distanceToSquared(l.center)<.12**2 || !w.bounds.intersectsBox(l.bounds))continue;
      assert.ok(!crosses(w.triangle,l.triangle) && !crosses(l.triangle,w.triangle),
        side+' waist intersects thigh at '+time);
    }
    const strain=[...edges.values()].map(e=>posed[e.a].distanceTo(posed[e.b])/e.length).sort((a,b)=>a-b);
    assert.ok(strain[Math.floor(strain.length*.95)]<1.28,side+' waistband stretched at '+time);
  }
  for(const side of ['Right','Left']){
    const clip=animations.find(c=>c.name==='Settle'+side)!;
    const action=mixer.clipAction(clip).play();action.paused=true;
    // The reported frame is 1.483 seconds into the recovery clip.
    for(let i=0;i<=30;i++){
      action.time=.77+i*(clip.duration-.77)/30;mixer.update(0);scene.updateMatrixWorld(true);
      checkSurface(side,action.time);
    }
    action.stop();
    const direction=side==='Right'?1:-1,sim=new SurfSimulation(direction);
    for(let tick=1;tick<=760;tick++){
      sim.step(replayInput(tick-1,direction));animator.update(sim.state);
      if(tick>=670 && tick%2===0){
        scene.updateMatrixWorld(true);checkSurface(side,sim.state.time);
      }
    }
  }
});
