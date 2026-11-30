import test from 'node:test';
import assert from 'node:assert/strict';
import { SurfSimulation, type SurfInput } from '../src/sim/surf.ts';
import { WAVE, sampleWave, crestPosition } from '../src/sim/waves.ts';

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
  advance(sim, 25);
  assert.equal(sim.state.mode, 'float');
  close(sim.state.x, -10);
  close(sim.state.z, 0);
  close(sim.state.totalDistance, 0);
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
  assert.ok(Math.hypot(sim.state.vx, sim.state.vz) < 0.02, 'release damps paddle momentum');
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
  assert.ok(high.state.bank < -0.3 && low.state.bank > 0.3);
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
  assert.ok(Math.hypot(sim.state.vx, sim.state.vz) < 0.1);
  assert.ok(sim.events.some(event => event.to === 'recovery'));
});

test('leaving the wave face loses planing energy and recovers gently', () => {
  const sim = riding();
  sim.state.z += 18;
  advance(sim, 1);
  assert.equal(sim.state.mode, 'recovery');
  advance(sim, 3);
  assert.equal(sim.state.mode, 'float');
  assert.ok(Math.hypot(sim.state.vx, sim.state.vz) < 0.1);
});

test('falling behind the shoulder and climbing into the broken lip causes gentle recovery', () => {
  const sim = new SurfSimulation();
  advance(sim, 4.5, paddling);
  advance(sim, 3.5, { ...idle, steer: -1 });
  advance(sim, 3, { ...idle, steer: 1, trim: -1 });
  assert.equal(sim.state.mode, 'recovery');
  assert.ok(!sim.events.some(event => event.to === 'kickout'));
  assert.equal(sim.state.atBoundary, false);
  advance(sim, 3);
  assert.equal(sim.state.mode, 'float');
  assert.equal(sim.state.rides, 1);
});

test('board contact follows the exact sampled surface throughout a ride', () => {
  const sim = new SurfSimulation();
  for (let i = 0; i < 600; i++) {
    sim.step({ ...paddling, steer: i > 300 ? Math.sin(i / 60) * 0.6 : 0 });
    const s = sim.state;
    close(s.y, sampleWave(s.x, s.z, s.time, s.breakDirection).height + 0.12);
  }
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

test('assistance still waits for a moving wave and performs the same catch sequence', () => {
  const sim = new SurfSimulation();
  advance(sim, 1, { ...idle, assist: true });
  assert.ok(!sim.events.some(event => event.to === 'catch'));
  advance(sim, 6, { ...idle, assist: true });
  assert.equal(sim.state.mode, 'ride');
  assert.ok(sim.events.some(event => event.to === 'popup'));
});

test('a bounded long session stays finite and returns from the edge without a recovery loop', () => {
  const sim = new SurfSimulation();
  advance(sim, 20, paddling);
  assert.equal(sim.state.atBoundary, true);
  advance(sim, 300);
  assert.equal(sim.state.mode, 'float');
  assert.ok(sim.events.filter(event => event.to === 'recovery').length <= 2);
  assert.ok(sim.state.x >= -25 && sim.state.x <= 35 && sim.state.z <= 59);
  for (const value of Object.values(sim.state)) if (typeof value === 'number') assert.ok(Number.isFinite(value));
  assert.ok(sim.events.length <= 64);
  const best = sim.state.bestRide;
  sim.reset(-1);
  assert.equal(sim.state.breakDirection, -1);
  assert.equal(sim.state.mode, 'float');
  assert.equal(sim.state.bestRide, best);
  assert.equal(sim.state.atBoundary, false);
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
