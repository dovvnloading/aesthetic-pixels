import test from 'node:test';
import assert from 'node:assert/strict';
import { SurfSimulation, type SurfInput } from '../src/sim/surf.ts';
import { REEF, WAVE, sampleWave, crestPosition } from '../src/sim/waves.ts';

import { hullContactSampler } from '../scripts/hull-contact.ts';

const idle: SurfInput = { steer: 0, paddle: false, trim: 0, kickOut: false, assist: false };
const paddling: SurfInput = { ...idle, paddle: true };
function advance(sim: SurfSimulation, seconds: number, input: SurfInput = idle, fps = 60) {
  for (let i = 0; i < Math.round(seconds * fps); i++) sim.step(input, 1 / fps);
}
function riding(direction: 1 | -1 = 1) {
  const sim = new SurfSimulation(direction);
  advance(sim, 6, paddling);
  assert.equal(sim.state.mode, 'ride');
  return sim;
}
const close = (a: number, b: number, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);

test('a crest physically propagates shoreward at the configured speed', () => {
  const x = 6;
  const before = crestPosition(x, 2, 0);
  const after = crestPosition(x, 5, 0);
  close(after - before, WAVE.speed * 3);
  assert.ok(sampleWave(x, before + 2, 2).dz < -0.2, 'front face has a downhill slope');
  assert.ok(sampleWave(x, before - 3, 2).dz > 0.1, 'back of wave is distinct');
});

test('floating does not silently catch a passing wave or acquire boat power', () => {
  const sim = new SurfSimulation();
  let landward=0,seaward=0,excursion=0,lowRoll=Infinity,highRoll=-Infinity;
  for(let i=0;i<60*60;i++){
    sim.step();const s=sim.state;
    landward=Math.max(landward,s.vz);seaward=Math.min(seaward,s.vz);
    excursion=Math.max(excursion,Math.hypot(s.x+10,s.z));
    lowRoll=Math.min(lowRoll,s.bank);highRoll=Math.max(highRoll,s.bank);
  }
  assert.equal(sim.state.mode,'float');
  assert.equal(sim.state.rideDistance,0);
  assert.ok(landward>.10 && seaward<-.10 && excursion>.18 && excursion<1);
  assert.ok(highRoll-lowRoll>.10);
  assert.equal(sim.events.length, 0);
});

test('paddling in the flat outside water is speed-limited and has no boost', () => {
  const sim = new SurfSimulation();
  sim.state.x = 0;
  sim.state.z = -39;
  advance(sim, 2, paddling);
  assert.equal(sim.state.mode, 'paddle');
  assert.ok(Math.hypot(sim.state.vx, sim.state.vz) < 1.45);
  assert.ok(!sim.events.some(event => event.to === 'catch'));
  advance(sim, 4);
  assert.ok(sim.state.waterSpeed < .05, 'paddle thrust decays to the local drift');
});

test('a normal first paddle catches the actual wave then visibly pops up', () => {
  const sim = new SurfSimulation();
  advance(sim, 6, paddling);
  assert.deepEqual(sim.events.slice(0, 5).map(event => event.to), ['paddle', 'approach', 'catch', 'popup', 'ride']);
  const catchEvent = sim.events.find(event => event.to === 'catch')!;
  assert.ok(catchEvent.time > 2 && catchEvent.time < 5);
  const popupEvent = sim.events.find(event => event.to === 'popup')!;
  const rideEvent = sim.events.find(event => event.to === 'ride')!;
  assert.ok(popupEvent.time - catchEvent.time >= 0.4);
  assert.ok(rideEvent.time - popupEvent.time >= 0.79);
  assert.equal(sim.state.mode, 'ride');
  assert.ok(sim.state.x > -6, 'rider travels along the crest');
  assert.ok(sim.state.z > 10, 'crest transports rider shoreward');
  assert.ok(sim.state.face > 0 && sim.state.face < 9);
});

test('paddling against the approaching wave does not catch it', () => {
  const sim = new SurfSimulation();
  sim.state.yaw = Math.PI;
  advance(sim, 5, { ...paddling, trim: -1 });
  assert.ok(!sim.events.some(event => event.to === 'catch'));
  assert.ok(sim.state.z < -4);
});

test('rail input changes wave-relative line, banks the board, and trades height for speed', () => {
  const low = riding();
  const high = riding();
  const trim = riding();
  advance(low, 2, { ...idle, steer: -1 });
  advance(high, 2, { ...idle, steer: 1 });
  advance(trim, 2);
  assert.ok(high.state.face < trim.state.face - 1.5);
  assert.ok(low.state.face > trim.state.face + 1.5);
  assert.ok(high.state.y > low.state.y + 1.5);
  const bankOnFace = ({state:s}: SurfSimulation) => {
    const surface = sampleWave(s.x,s.z,s.time,s.breakDirection);
    return s.bank - Math.atan(surface.dx*Math.cos(s.yaw) - surface.dz*Math.sin(s.yaw));
  };
  assert.ok(high.state.railAngle < -.4 && low.state.railAngle > .4);
  assert.ok(bankOnFace(high) < -.25 && bankOnFace(low) > .25);
  assert.ok(high.state.bank < 0 && low.state.bank > 0);
  assert.ok(high.state.spray > 0.2 && low.state.spray > 0.2);
  assert.ok(Math.hypot(high.state.vx, high.state.vz) < Math.hypot(trim.state.vx, trim.state.vz));
});

test('a turn retains momentum instead of reversing velocity instantly', () => {
  const sim = riding();
  const vx = sim.state.vx;
  sim.step({ ...idle, steer: -1 });
  assert.ok(sim.state.vx > vx * 0.95);
  assert.ok(sim.state.yaw > 0);
});

test('kick-out stores one completed ride and settles into floating', () => {
  const sim = riding();
  sim.step({ ...idle, kickOut: true });
  assert.equal(sim.state.mode, 'kickout');
  assert.equal(sim.state.rides, 1);
  assert.ok(sim.state.lastRide > 1);
  advance(sim, 4);
  assert.equal(sim.state.mode, 'float');
  assert.equal(sim.state.rides, 1);
  assert.equal(sim.state.waveIndex, null);
  assert.ok(sim.state.waterSpeed < .1);
  assert.ok(sim.events.some(event => event.to === 'recovery'));
});

test('both breaks allow a full cutback, a released line and a return carve', () => {
  for (const direction of [1,-1] as const) {
    const sim = riding(direction);
    advance(sim,2,{...idle,steer:-direction});
    assert.ok(direction*sim.state.vx < -2.5);
    advance(sim,.55);
    const heading = sim.state.yaw, x=sim.state.x;
    advance(sim,.45);
    assert.ok(Math.abs(sim.state.yaw-heading)<.12 && Math.abs(sim.state.railAngle)<.02);
    assert.ok(direction*(sim.state.x-x) < -1 && direction*sim.state.vx < -2);
    advance(sim,2,{...idle,steer:direction});
    assert.ok(direction*sim.state.vx > 2);
    assert.equal(sim.state.mode,'ride');
  }
});

test('leaving the wave face loses planing energy and recovers gently', () => {
  const sim = riding();
  sim.state.z += 18;
  advance(sim, 1);
  assert.equal(sim.state.mode, 'recovery');
  advance(sim, 3);
  assert.equal(sim.state.mode, 'float');
  assert.ok(sim.state.waterSpeed < .1);
});

test('falling behind the shoulder and climbing into the broken lip causes gentle recovery', () => {
  const sim = new SurfSimulation();
  advance(sim, 4.5, paddling);
  advance(sim, 3.5, { ...idle, steer: -1 });
  advance(sim, 3.7, { ...idle, steer: 1, trim: -1 });
  assert.equal(sim.state.mode, 'recovery');
  assert.ok(!sim.events.some(event => event.to === 'kickout'));
  assert.equal(sim.state.atBoundary, false);
  advance(sim, 3);
  assert.equal(sim.state.mode, 'float');
  assert.equal(sim.state.rides, 1);
});

test('the moving longboard keeps a wetted hull and recovers its freeboard after loading',()=>{
  const measure=hullContactSampler();
  for(const steer of [-.65,.65]){
    const sim=new SurfSimulation();
    let dryDeck=0,frames=0;
    for(let i=0;i<960;i++){
      sim.step({...idle,paddle:i<270,steer:i>295 && i<485?steer:0,kickOut:i===552});
      const contact=measure(sim.state);
      assert.ok(contact.keelGap<.004,'whole hull cleared the water at '+sim.state.time);
      assert.ok(contact.deckFreeboard>-.05,'center deck submerged at '+sim.state.time);
      if(contact.deckFreeboard>0)dryDeck++;
      frames++;
    }
    assert.ok(dryDeck/frames>.95);
  }
});

test('both breaks stay stable across late catches, rail reversals and interrupted exits',()=>{
  const measure=hullContactSampler();
  for(let run=0;run<64;run++){
    const direction=run%2===0?1:-1,sim=new SurfSimulation(direction);
    for(let i=0;i<60*35;i++){
      const t=i/60;
      sim.step({paddle:t<4.8 || Math.cos(.3*t+run)>.2,
        steer:t<4?0:direction*Math.sin(t*(.4+(run%7)*.4)+run),
        trim:.95*Math.sin(.7*t+run),kickOut:i===460+(run%15)*12,assist:run%3===0});
      const s=sim.state;
      assert.ok(Math.abs(s.bank)<1.05 && Math.abs(s.pitch)<.70);
      if(i%6===0){
        const c=measure(s);
        assert.ok(c.keelGap<.012 && c.deckFreeboard>-.040,
          'waterline on route '+run+' at '+t+' s: '+JSON.stringify(c));
      }
    }
  }
});

test('the fin carries a carve into the exit and a released board keeps its heading',()=>{
  const sim=riding();
  let oldYaw=sim.state.yaw,oldRate=(oldYaw-sim.previous.yaw)*60,entry=0;
  for(let i=0;i<540;i++){
    sim.step({...idle,steer:i<55?1:i<110?-1:0,kickOut:i===120});
    const s=sim.state,rate=(s.yaw-oldYaw)*60;
    assert.ok(Math.abs(rate)<1.60 && Math.abs(rate-oldRate)*60<3.71);
    if(s.mode==='float'){
      if(sim.previous.mode!=='float')entry=s.yaw;
      assert.ok(Math.abs(s.yaw-entry)<.14,'unpowered heading reset');
    }
    oldRate=rate;oldYaw=s.yaw;
  }
  assert.equal(sim.state.mode,'float');
});

test('30, 60, and 144 Hz display schedules produce identical simulation state and transitions', () => {
  const runs = [30, 60, 144].map(fps => {
    const sim = new SurfSimulation();
    advance(sim, 8, paddling, fps);
    return sim;
  });
  for (const sim of runs.slice(1)) {
    assert.deepEqual(sim.state, runs[0].state);
    assert.deepEqual(sim.events, runs[0].events);
  }
});

test('mirrored breaks mirror catch, travel, banking, and surface shape', () => {
  const right = riding(1);
  const left = riding(-1);
  advance(right, 1, { ...idle, steer: 0.4 });
  advance(left, 1, { ...idle, steer: -0.4 });
  close(right.state.x, -left.state.x);
  close(right.state.z, left.state.z);
  close(right.state.y, left.state.y);
  close(right.state.bank, -left.state.bank);
  assert.deepEqual(right.events, left.events);
});

test('easy catches waits for paddle input and leaves the rails to the player', () => {
  const sim = new SurfSimulation();
  advance(sim, 6, { ...idle, assist: true });
  assert.equal(sim.state.mode,'float');
  assert.deepEqual(sim.events,[]);
  for(let i=0;i<17*60 && sim.state.mode!=='ride';i++)sim.step({...paddling,assist:true});
  assert.equal(sim.state.mode, 'ride');
  assert.ok(sim.events.some(event => event.to === 'popup'));
  const a=riding(), b=riding();
  advance(a,2,{...idle,steer:-.85,assist:true});
  advance(b,2,{...idle,steer:-.85});
  assert.deepEqual(a.state,b.state);
});

test('a late paddler can catch within the next set on either break',()=>{
  for(const direction of [1,-1] as const) for(const assist of [false,true]) {
    for(const delay of [0,2,4,6,8,10,12,14]) for(const angle of [0,.45,1,-1]) {
      const sim=new SurfSimulation(direction);
      advance(sim,delay);
      for(let i=0;i<18*60 && sim.state.mode!=='ride';i++)sim.step({...paddling,steer:direction*angle,assist});
      assert.equal(sim.state.mode,'ride',JSON.stringify({direction,assist,delay,angle}));
      assert.ok(sim.events.find(event=>event.to==='catch')!.time-delay < 16);
    }
  }
});

test('a bounded long session stays finite and returns from the edge without a recovery loop', () => {
  for(const direction of [1,-1] as const){
    const sim = new SurfSimulation(direction);
    advance(sim, 20, paddling);
    assert.equal(sim.state.mode,'ride');
    assert.ok(sim.state.rideDistance>95);
    advance(sim, 50, paddling);
    assert.equal(sim.state.atBoundary, true);
    assert.equal(sim.state.awaitingNextWave,true);
    assert.equal(sim.state.rides,1);
    advance(sim, 300);
    assert.equal(sim.state.mode, 'float');
    assert.ok(sim.events.filter(event => event.to === 'recovery').length <= 2);
    const downLine=sim.state.x*direction;
    assert.ok(downLine>=-32 && downLine<=REEF.shoulderEnd && sim.state.z<=REEF.insideEnd && sim.state.z>=REEF.outside);
    for (const value of Object.values(sim.state)) if (typeof value === 'number') assert.ok(Number.isFinite(value));
    assert.ok(sim.events.length <= 64);
    const best = sim.state.bestRide;
    sim.reset(-1);
    assert.equal(sim.state.breakDirection, -1);
    assert.equal(sim.state.mode, 'float');
    assert.equal(sim.state.bestRide, best);
    assert.equal(sim.state.atBoundary, false);
  }
});

test('extreme and invalid inputs cannot destabilize the clock or speed', () => {
  const sim = riding();
  sim.step({ ...idle, steer: NaN, trim: Infinity }, NaN);
  for (let i = 0; i < 600; i++) {
    sim.step({ ...paddling, steer: i % 2 ? 100 : -100, trim: i % 3 ? 100 : -100 });
    assert.ok(Math.hypot(sim.state.vx, sim.state.vz) <= 8.5 + 1e-9);
    assert.ok(Number.isFinite(sim.state.y));
  }
});

test('the next set preserves the session and offers another catchable wave', () => {
  const sim = riding();
  sim.step({ ...idle, kickOut: true });
  advance(sim, 4);
  const completed = sim.state.rides;
  const firstCrest = sampleWave(0, crestPosition(0, 0, 0), 0).height;
  sim.reset();
  assert.equal(sim.state.rides, completed);
  const time = sim.state.time;
  const nextCrest = sampleWave(0, crestPosition(0, time, -1), time).height;
  assert.ok(Math.abs(firstCrest - nextCrest) > .03);
  advance(sim, 7, paddling);
  assert.equal(sim.state.mode, 'ride');
});
