import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {EndlessRun,courseGate} from '../src/sim/endless.ts';
import {coastLine,endlessField,OCEAN_TILE,swellFront} from '../src/sim/endless-wave.ts';
import {crestSurface} from '../src/sim/waves.ts';
import {EndlessCamera} from '../src/render/endless-camera.ts';
import {hullContactSampler} from '../scripts/hull-contact.ts';

const sides=[1,-1] as const;

test('a hands-off run and a Drift run both continue for a full hour across origin changes',t=>{
  for(const direction of sides){
    const drift=direction===-1,run=new EndlessRun(direction);
    let wraps=0;
    for(let tick=0;tick<3600*60;tick++){
      const lastZ=run.state.z;
      run.step({steer:0,drift});
      const s=run.state;
      if(s.z>lastZ)wraps++;
      assert.ok(s.z>-OCEAN_TILE && s.z<=0);
      assert.ok(s.z-run.previous.z<0 && s.z-run.previous.z>-.15);
      assert.ok(s.rideDistance>run.previous.rideDistance && s.waterSpeed>5);
      assert.equal(s.mode,'ride');
    }
    assert.ok(wraps>=10 && run.gateIndex>600);
    if(drift)assert.equal(run.streak,run.gateIndex);
    else assert.ok(run.gates>100 && run.gates<run.gateIndex);
    t.diagnostic(`${drift?'Drift':'Hands off'} · ${run.state.rideDistance.toFixed(1)} m · ${run.gates}/${run.gateIndex} gates · ${wraps} origin changes`);
  }
});

test('the entire course is reachable on either break with standard or roomy flags',()=>{
  for(const d of sides){
    let last=0;
    for(let i=0;i<10000;i++){
      const gate=courseGate(i,d),standard=courseGate(i,d,false);
      assert.ok(gate.distance-last>=24 && gate.distance-last<47);
      assert.ok(Math.abs(gate.x-coastLine(gate.distance))<3.56);
      assert.equal(standard.x,gate.x);assert.ok(gate.halfWidth>standard.halfWidth);
      last=gate.distance;
    }
  }
});

test('course, waves and local slopes join continuously at each floating-origin seam',()=>{
  for(const d of sides)for(const time of [0,78.31,2225.8])for(const z of [-.001,.001,-815.4])for(const x of [-58,-28,-14,-5,0,5,14,28,58]){
    const water=(x:number,z:number)=>endlessField(x,z,time,d);
    const a=water(x,z),b=water(x,z+OCEAN_TILE);
    for(const key of ['height','face','energy','breaking'] as const)assert.ok(Math.abs(a[key]-b[key])<1e-8);
    assert.ok(Math.abs(coastLine(z)-coastLine(z+OCEAN_TILE))<1e-9);
    const slope=(z:number)=>(water(x,z+.01).height-water(x,z-.01).height)/.02;
    assert.ok(Math.abs(slope(z)-slope(z+OCEAN_TILE))<1e-8);
  }
});

test('neighboring swell fronts can peel at different times on both breaks',()=>{
  for(const d of sides){
    const differences:number[]=[],shifts:number[]=[];
    for(let t=0;t<32;t+=.25){
      const central=endlessField(0,-62,t,d),outer=endlessField(28*d,-62,t,d);
      differences.push(outer.breaking-central.breaking);shifts.push(outer.face-central.face);
    }
    assert.ok(Math.min(...differences)<-.45 && Math.max(...differences)>.45);
    assert.ok(Math.max(...shifts)-Math.min(...shifts)>5);
  }
});

test('spilling crests travel shoreward on a continuous face on both breaks',()=>{
  for(const d of sides)for(const lane of [-1,0,1]){
    for(let tick=0;tick<180;tick++){
      const z=-16.75,t=tick/9,x=swellFront(z,t,d,lane);
      const advance=(swellFront(z,t+.25,d,lane)-x)*d;
      assert.ok(advance>.28 && advance<.90);
      assert.ok(Math.abs(x-swellFront(z+OCEAN_TILE,t,d,lane-11))<1e-8);
      const sample=(at:number)=>endlessField(x+at*d,z,t,d);
      assert.ok(Math.abs(sample(0).face)<1e-7);
      assert.ok(sample(0).height-(sample(-8).height+sample(8).height)/2>.25);
      for(let i=-10;i<10;i++){
        const a=sample(i),b=sample(i+.10);
        assert.ok(Math.abs(b.height-a.height)<.123);
        assert.ok(Math.abs(b.face-a.face-.10)<1e-7);
      }
    }
  }
});

test('holds, reversals and missed pairs have the same outcome at 30, 60 and 144 fps',()=>{
  for(const direction of sides){
    const rides=[30,60,144].map(rate=>{
      const run=new EndlessRun(direction);
      for(const steer of [0,-1,1,0,.47,-.63,1,0]){
        for(let i=0;i<rate*3;i++)run.step({steer},1/rate);
      }
      return run;
    });
    for(const run of rides.slice(1)){
      assert.deepEqual(run.state,rides[0].state);assert.equal(run.gates,rides[0].gates);
      assert.equal(run.streak,rides[0].streak);
    }
  }
});

test('changing breaks preserves the run, water contact, the current gate and screen steering',()=>{
  const run=new EndlessRun();
  for(let i=0;i<310;i++)run.step({steer:i<240?0:-1});
  const before={...run.state},freeboard=(s:typeof before)=>s.y-endlessField(s.x,s.z,s.time,s.breakDirection).height;
  const gates=run.gates,index=run.gateIndex;
  run.setDirection(-1);
  assert.equal(run.gates,gates);assert.equal(run.gateIndex,index);
  assert.equal(run.state.rideDistance,before.rideDistance);assert.equal(run.state.time,before.time);
  assert.ok(Math.abs(freeboard(run.state)-freeboard(before))<1e-9);
  assert.ok(Math.abs(before.x+run.state.x-2*coastLine(before.rideDistance))<1e-9);
  assert.deepEqual(run.state,run.previous);
  for(let i=0;i<60;i++)run.step({steer:-1});
  assert.ok(run.state.vx<-3);
});

test('both rails keep the hull wetted, the standing deck clear and the rider visible through reversals and origin changes',t=>{
  const measure=hullContactSampler(),point=new Vector3();
  for(const direction of sides){
    const run=new EndlessRun(direction);
    const views=[16/9,390/844,844/390].map(aspect=>({aspect,camera:new EndlessCamera()}));
    let maxKeel=-Infinity,minDeck=Infinity,maxBank=0;
    for(let i=0;i<680*60;i++){
      const command=[-1,1,0,.5,1,-.55,0][Math.floor(i/166)%7];
      run.step({steer:command});
      if(i%10)continue;
      const s=run.state;maxBank=Math.max(maxBank,Math.abs(s.bank));
      if(i%60===0){
        const {keelGap,deckFreeboard}=measure(s);
        maxKeel=Math.max(maxKeel,keelGap);minDeck=Math.min(minDeck,deckFreeboard);
      }
      for(const {aspect,camera} of views){
        camera.update(s,aspect,38,1,{});
        for(const [along,up] of [[-1.36,0],[1.36,0],[0,1.5]]){
          point.set(s.x+along*Math.sin(s.yaw),s.y+up+along*Math.sin(s.pitch),s.z+along*Math.cos(s.yaw)).project(camera.lens);
          assert.ok(Math.abs(point.x)<.97 && Math.abs(point.y)<.97 && point.z>0 && point.z<1,
            `clipped at ${s.time}s, aspect ${aspect}, ndc ${point.x}, ${point.y}`);
        }
        if(i%60===0){
          const eye=camera.lens.position;
          for(const along of [-1.25,0,1.55]){
            const x=s.x+along*Math.sin(s.yaw),z=s.z+along*Math.cos(s.yaw),y=s.y+along*Math.sin(s.pitch)+.18;
            for(let n=1;n<24;n++){
              const u=n/24,h=crestSurface(x+(eye.x-x)*u,z+(eye.z-z)*u,s.time,direction,true);
              assert.ok(y+(eye.y-y)*u>h,`sightline blocked at ${s.time}s, aspect ${aspect}`);
            }
          }
        }
      }
    }
    assert.ok(maxKeel<.004 && minDeck>.003 && maxBank<.90);
    t.diagnostic(`Break ${direction} · worst keel gap ${maxKeel.toFixed(4)} m · minimum center deck clearance ${minDeck.toFixed(4)} m`);
  }
});
