/** Reproducible, non-visual surf-lab evidence. Run with Node >=22.13. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SurfSimulation, type SurfInput, type SurfState } from '../src/sim/surf.ts';
import { sampleWave, WAVE } from '../src/sim/waves.ts';

import { hullContactSampler } from './hull-contact.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, process.argv[2] ?? 'docs/qa/ride-trace.json');
const columns = ['tick', 'time', 'mode', 'x', 'y', 'z', 'vx', 'vz', 'yaw', 'bank', 'pitch', 'face', 'breaking', 'energy', 'spray'] as const;
const idle: SurfInput = { steer: 0, paddle: false, trim: 0, kickOut: false, assist: false };
const round = (value: number) => Number(value.toFixed(6));

function inputAt(tick: number, direction: 1 | -1, whitewater: boolean): SurfInput {
  if (tick < 270) return { ...idle, paddle: true };
  if (whitewater) {
    if (tick < 480) return { ...idle, steer: -direction };
    if (tick < 660) return { ...idle, steer: direction, trim: -1 };
    return idle;
  }
  if (tick >= 330 && tick < 390) return { ...idle, steer: -0.8 * direction };
  if (tick >= 390 && tick < 480) return { ...idle, steer: 0.8 * direction };
  if (tick >= 480 && tick < 528) return { ...idle, steer: -0.25 * direction };
  if (tick === 552) return { ...idle, kickOut: true };
  return idle;
}

function run(name: string, direction: 1 | -1, whitewater = false) {
  const sim = new SurfSimulation(direction);
  const samples: (string | number)[][] = [];
  const frames: SurfState[] = [];
  const controls: { tick: number; time: number; input: SurfInput }[] = [];
  let previousControl = '';
  let maxSpeed = 0;
  let maxStep = 0;
  const measure=hullContactSampler();
  let highestKeelGap=-Infinity,lowestFreeboard=Infinity,peakYawRate=0;
  for (let tick = 0; tick < 840; tick++) {
    const input = inputAt(tick, direction, whitewater);
    const serializedControl = JSON.stringify(input);
    if (serializedControl !== previousControl) {
      controls.push({ tick, time: round(tick / 60), input });
      previousControl = serializedControl;
    }
    const before = { ...sim.state };
    sim.step(input, 1 / 60);
    const s = sim.state;
    const wave = sampleWave(s.x, s.z, s.time, direction);
    frames.push({ ...s });
    maxSpeed = Math.max(maxSpeed, Math.hypot(s.vx, s.vz));
    maxStep = Math.max(maxStep, Math.hypot(s.x - before.x, s.z - before.z));
    const {keelGap,deckFreeboard}=measure(s);
    highestKeelGap=Math.max(highestKeelGap,keelGap);
    lowestFreeboard=Math.min(lowestFreeboard,deckFreeboard);
    peakYawRate=Math.max(peakYawRate,Math.abs(s.yaw-before.yaw)*60);
    if (tick % 12 === 0 || tick === 839) {
      samples.push([
        tick + 1, round(s.time), s.mode, round(s.x), round(s.y), round(s.z), round(s.vx), round(s.vz),
        round(s.yaw), round(s.bank), round(s.pitch), round(s.face), round(wave.breaking), round(s.energy), round(s.spray),
      ]);
    }
  }
  const events = sim.events.map(event => ({ ...event, time: round(event.time) }));
  const visited = events.map(event => event.to);
  let lastRail = 0;
  let railInputReversals = 0;
  for (const control of controls) {
    const rail = Math.sign(control.input.steer);
    if (rail && lastRail && rail !== lastRail) railInputReversals++;
    if (rail) lastRail = rail;
  }
  const outcome = {
    caughtMovingWave: visited.includes('catch'),
    completedPopup: visited.includes('popup') && visited.includes('ride'),
    railInputReversals,
    commandedKickout: visited.includes('kickout'),
    recoveredToFloat: sim.state.mode === 'float' && visited.includes('recovery'),
    reachedBoundary: sim.state.atBoundary,
    rideDuration: round(sim.state.lastRide),
    rideDistance: round(sim.state.lastRideDistance),
    maxSpeed: round(maxSpeed),
    maxStepDisplacement: round(maxStep),
    highestKeelGap:round(highestKeelGap), lowestCenterDeckFreeboard:round(lowestFreeboard),
    peakYawRate:round(peakYawRate),
    ...(whitewater ? {} : { dropFace: round(frames[389].face), climbFace: round(frames[479].face) }),
    finalPosition: [round(sim.state.x), round(sim.state.y), round(sim.state.z)],
  };
  if (!outcome.caughtMovingWave || !outcome.completedPopup || !outcome.recoveredToFloat || outcome.reachedBoundary
    || outcome.maxSpeed > 8.5 || highestKeelGap > .004 || outcome.commandedKickout === whitewater
    || (!whitewater && (railInputReversals !== 2 || frames[389].face < frames[479].face + 2))) {
    throw new Error(`Replay did not complete its required sequence: ${name}`);
  }
  return { name, direction, controls, events, outcome, samples, frames };
}

const right = run('right-hand-linked-turns-and-exit', 1);
const left = run('left-hand-linked-turns-and-exit', -1);
const whitewater = run('missed-shoulder-whitewater-recovery', 1, true);
let mirrorError = 0;
for (let i = 0; i < right.frames.length; i++) {
  const a = right.frames[i];
  const b = left.frames[i];
  mirrorError = Math.max(mirrorError, Math.abs(a.x + b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z));
}
if (mirrorError > 1e-9) throw new Error(`Mirrored replay differs by ${mirrorError} metres.`);

const sourceHashes = Object.fromEntries(['src/sim/surf.ts','src/sim/hull.ts','src/sim/board-shape.ts','src/sim/waves.ts','src/render/longboard.ts','scripts/hull-contact.ts','scripts/replay.ts'].map(path => [
  path, createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex'),
]));
const artifact = {
  schemaVersion: 2,
  evidenceKind: 'deterministic-simulation-not-visual',
  limitations: [
    'These traces establish simulation behavior; they are not gameplay recordings or visual quality evidence.',
    'The authored break is finite. Manual return to the lineup and Drift resets belong to the application layer.',
    'Keyboard, touch, GPU contact, camera comfort, and real-time performance require separate browser verification.',
  ],
  reproduce: 'node --experimental-strip-types scripts/replay.ts',
  sourceHashes,
  fixedStepSeconds: 1 / 60,
  durationSeconds: 14,
  sampleEveryTicks: 12,
  units: 'metres, seconds, radians',
  wave: WAVE,
  columns,
  maxMirroredPositionError: mirrorError,
  scenarios: [right, left, whitewater].map(({ frames: _frames, ...scenario }) => scenario),
};
mkdirSync(dirname(output), { recursive: true });
// Keep trajectory tuples on single lines so the artifact remains small and reviewable.
const json = JSON.stringify(artifact, null, 2).replace(/\[\n((?:\s+(?:"[^"\n]*"|-?[\d.e+]+),?\n)+)\s*\]/g,
  (_match, values: string) => `[${values.trim().split(/,?\n/).map((value: string) => value.trim().replace(/,$/, '')).join(', ')}]`);
writeFileSync(output, `${json}\n`);
console.log(JSON.stringify({ output, scenarios: artifact.scenarios.map(({ name, outcome }) => ({ name, ...outcome })), maxMirroredPositionError: mirrorError }, null, 2));
