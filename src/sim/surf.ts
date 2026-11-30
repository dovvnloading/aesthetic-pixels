import { WAVE, clamp, sampleWave, crestPosition, crestGradient } from './waves.ts';

export const PADDLE_OUT_SECONDS = 1.40;
export const PADDLE_CYCLE_SECONDS = 1 / .82;

export type SurfMode = 'float' | 'paddle' | 'approach' | 'catch' | 'popup' | 'ride' | 'kickout' | 'recovery';
export interface SurfInput {
  steer: number;
  paddle: boolean;
  trim: number;
  kickOut: boolean;
  assist: boolean;
}
export interface SurfState {
  time: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  bank: number;
  pitch: number;
  mode: SurfMode;
  modeTime: number;
  /** Progress between seated (0) and prone (1) on the fixed simulation clock. */
  paddlePosture: number;
  rideTime: number;
  rideDistance: number;
  totalDistance: number;
  rides: number;
  bestRide: number;
  waveIndex: number | null;
  breakDirection: 1 | -1;
  face: number;
  energy: number;
  spray: number;
  lastRide: number;
  lastRideDistance: number;
  atBoundary: boolean;
}
export interface SurfEvent {
  time: number;
  from: SurfMode;
  to: SurfMode;
}

const FIXED_DT = 1 / 60;
const BASE_INPUT: SurfInput = { steer: 0, paddle: false, trim: 0, kickOut: false, assist: false };
const damp = (current: number, target: number, rate: number, dt: number) => current + (target - current) * (1 - Math.exp(-rate * dt));
const angleDifference = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** A forgiving planing-board model, with a fixed clock independent of display FPS. */
export class SurfSimulation {
  state: SurfState;
  previous: SurfState;
  events: SurfEvent[] = [];
  private accumulator = 0;
  private missedTime = 0;

  constructor(direction: 1 | -1 = 1) {
    this.state = this.initialState(direction);
    this.previous = { ...this.state };
  }

  private initialState(direction: 1 | -1, time = 0): SurfState {
    const x = -10 * direction;
    return {
      time, x, y: sampleWave(x, 0, time, direction).height + 0.12, z: 0,
      vx: 0, vz: 0, yaw: 0, bank: 0, pitch: 0,
      mode: 'float', modeTime: 0, paddlePosture: 0, rideTime: 0, rideDistance: 0,
      totalDistance: 0, rides: 0, bestRide: 0, waveIndex: null,
      breakDirection: direction, face: 0, energy: 0, spray: 0,
      lastRide: 0, lastRideDistance: 0, atBoundary: false,
    };
  }

  get alpha(): number { return this.accumulator / FIXED_DT; }

  reset(direction = this.state.breakDirection): void {
    const rides = this.state.rides;
    const bestRide = this.state.bestRide;
    const totalDistance = this.state.totalDistance;
    const lastRide = this.state.lastRide;
    const lastRideDistance = this.state.lastRideDistance;
    const period = WAVE.spacing / WAVE.speed;
    const nextSet = (Math.floor(this.state.time / period) + 1) * period;
    this.state = { ...this.initialState(direction, nextSet), rides, bestRide, totalDistance, lastRide, lastRideDistance };
    this.previous = { ...this.state };
    this.accumulator = 0;
    this.missedTime = 0;
    this.events = [];
  }

  step(input: SurfInput = BASE_INPUT, dt = FIXED_DT): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.accumulator += Math.min(dt, 0.25);
    while (this.accumulator + 1e-10 >= FIXED_DT) {
      this.previous = { ...this.state };
      this.tick(input);
      this.accumulator = Math.max(0, this.accumulator - FIXED_DT);
    }
  }

  private mode(next: SurfMode): void {
    const s = this.state;
    if (s.mode === next) return;
    if ((next === 'kickout' || next === 'recovery') && (s.mode === 'ride' || s.mode === 'popup')) {
      if (s.rideTime > 0.5) {
        s.rides++;
        s.lastRide = s.rideTime;
        s.lastRideDistance = s.rideDistance;
        s.bestRide = Math.max(s.bestRide, s.rideTime);
      }
    }
    this.events.push({ time: s.time, from: s.mode, to: next });
    if (this.events.length > 64) this.events.shift();
    s.mode = next;
    s.modeTime = 0;
  }

  private tick(input: SurfInput): void {
    const s = this.state;
    const dt = FIXED_DT;
    const steer = Number.isFinite(input.steer) ? clamp(input.steer, -1, 1) : 0;
    const trim = Number.isFinite(input.trim) ? clamp(input.trim, -1, 1) : 0;
    const direction = s.breakDirection;
    s.time += dt;
    s.modeTime += dt;
    let wave = sampleWave(s.x, s.z, s.time, direction);
    s.face = wave.face;
    s.energy = wave.energy;
    s.spray = damp(s.spray, 0, 3, dt);

    if (input.kickOut && (s.mode === 'ride' || s.mode === 'popup' || s.mode === 'catch')) this.mode('kickout');

    if (s.mode === 'float' || s.mode === 'paddle' || s.mode === 'approach') {
      const paddle = Boolean(input.paddle || input.assist);
      // Holding the paddle key is only human paddle power. It never becomes a boost.
      const heading = steer * 1.15 + (trim < -0.65 ? Math.PI : 0);
      s.yaw += angleDifference(heading, s.yaw) * (1 - Math.exp(-2.2 * dt));
      const effort = paddle ? 1.45 : 0;
      const stroke = 0.94 + 0.06 * Math.sin(s.time * 6.2);
      s.vx = damp(s.vx, Math.sin(s.yaw) * effort * stroke, 1.3, dt);
      s.vz = damp(s.vz, Math.cos(s.yaw) * effort * stroke, 1.3, dt);
      const approaching = wave.face > -1 && wave.face < 9 && wave.energy > 0.4;
      this.mode(paddle ? (approaching ? 'approach' : 'paddle') : 'float');
      const aligned = Math.cos(s.yaw) > (input.assist ? 0.35 : 0.6);
      const fastEnough = s.vz > 0.5;
      if (paddle && aligned && fastEnough && wave.face > -0.4 && wave.face < (input.assist ? 5.2 : 4.6)
        && wave.energy > 0.62 && wave.breaking < 0.92 && !s.atBoundary) {
        s.waveIndex = wave.waveIndex;
        s.rideTime = 0;
        s.rideDistance = 0;
        this.missedTime = 0;
        this.mode('catch');
      }
      s.bank = damp(s.bank, steer * -0.08, 3, dt);
    } else if (s.mode === 'catch' || s.mode === 'popup') {
      // Smooth acceleration into the actual moving face, then a timed human pop-up.
      const targetFace = 3.9;
      const carry = WAVE.speed + (targetFace - wave.face) * 0.9;
      s.vz = damp(s.vz, carry, 3.8, dt);
      s.vx = damp(s.vx, direction * (s.mode === 'popup' ? 2.6 : 0.7), 2.2, dt);
      s.yaw += angleDifference(Math.atan2(s.vx, s.vz), s.yaw) * (1 - Math.exp(-4 * dt));
      if (wave.energy < 0.3) this.mode('recovery');
      else if (s.mode === 'catch' && s.modeTime >= 0.4) this.mode('popup');
      else if (s.mode === 'popup' && s.modeTime >= 0.8) this.mode('ride');
    } else if (s.mode === 'ride') {
      // Rails convert gravity down the wave into travel along the shoulder.
      // The wave's local transport exists only while the board remains on its face.
      const automaticCarve = input.assist && Math.abs(steer) < 0.06 ? Math.sin(s.rideTime * 0.65) * 0.16 * direction : 0;
      const rail = clamp(steer + automaticCarve, -1, 1);
      const targetYaw = direction * 0.88 + rail * 1.12;
      const yawDelta = angleDifference(targetYaw, s.yaw);
      s.yaw += yawDelta * (1 - Math.exp(-2.6 * dt));
      const slopeForce = Math.max(0, -wave.dz) * 9.81;
      const whitewaterDrag = wave.breaking * Math.max(0, 1 - wave.face / 4) * 1.15;
      s.vx += (slopeForce * Math.sin(s.yaw) * 0.78 - s.vx * (0.68 + whitewaterDrag)) * dt;
      const faceTarget = clamp(4.1 - rail * direction * 3.1 + trim * 2.4, input.assist ? 1.9 : 0.7, input.assist ? 6.3 : 8.1);
      const crestDx = crestGradient(s.x,direction);
      const waveCarry = WAVE.speed + crestDx * s.vx;
      // Passive rail lift balances the downslope pull. Player trim shifts that balance.
      const railBalance = (faceTarget - wave.face) * (input.assist ? 1.8 : 1.3);
      s.vz = damp(s.vz, waveCarry + railBalance, 2.5, dt);
      s.bank = damp(s.bank, -rail * 0.44 - yawDelta * 0.14, 5, dt);
      const speed = Math.hypot(s.vx, s.vz);
      s.spray = clamp(Math.abs(rail) * speed * 0.11, 0, 1);
      s.rideTime += dt;
      s.rideDistance += speed * dt;
      const attachedCrest = crestPosition(s.x, s.time, s.waveIndex ?? wave.waveIndex, direction);
      const attachedFace = s.z - attachedCrest;
      const brokenLip = wave.breaking > 0.78 && attachedFace < 1.6;
      const outOfFace = attachedFace < -2.6 || attachedFace > 11 || wave.energy < 0.22 || brokenLip;
      this.missedTime = outOfFace ? this.missedTime + dt : Math.max(0, this.missedTime - dt);
      if (this.missedTime > 0.65) this.mode('recovery');
    } else if (s.mode === 'kickout') {
      // Turn over the back, shed planing speed, and settle gently into the water.
      const target = -direction * 2.6;
      s.yaw += angleDifference(target, s.yaw) * (1 - Math.exp(-1.8 * dt));
      s.vx = damp(s.vx, Math.sin(s.yaw) * 0.65, 1.4, dt);
      s.vz = damp(s.vz, -0.6, 1.7, dt);
      s.bank = damp(s.bank, direction * 0.25, 4, dt);
      if (s.modeTime > 1.3) this.mode('recovery');
    } else {
      s.vx = damp(s.vx, 0, 1.7, dt);
      s.vz = damp(s.vz, 0, 1.7, dt);
      s.bank = damp(s.bank, 0, 3, dt);
      if (s.modeTime > 2.1) {
        s.waveIndex = null;
        this.mode('float');
      }
    }

    // A authored finite break: reaching its quiet inside water ends a ride safely.
    const speed = Math.hypot(s.vx, s.vz);
    if (speed > 8.5) { s.vx *= 8.5 / speed; s.vz *= 8.5 / speed; }
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    s.totalDistance += Math.hypot(s.vx, s.vz) * dt;
    if (s.x < -25 || s.x > 35 || s.z > 59 || s.z < -40) {
      if (!s.atBoundary && s.mode !== 'recovery' && s.mode !== 'float') this.mode('recovery');
      s.atBoundary = true;
      if (s.x < -25 || s.x > 35) s.vx = 0;
      if (s.z < -40 || s.z > 59) s.vz = 0;
      s.x = clamp(s.x, -25, 35);
      s.z = clamp(s.z, -40, 59);
    } else if (s.x > -24.5 && s.x < 34.5 && s.z > -39.5 && s.z < 58.5) s.atBoundary = false;
    wave = sampleWave(s.x, s.z, s.time, direction);
    if (s.mode === 'paddle' || s.mode === 'approach') s.paddlePosture = Math.min(1,s.paddlePosture + dt/PADDLE_OUT_SECONDS);
    else if (s.mode === 'float') s.paddlePosture = Math.max(0,s.paddlePosture - dt/PADDLE_OUT_SECONDS);
    else s.paddlePosture = s.mode === 'catch' ? 1 : 0;
    s.y = wave.height + 0.12;
    s.face = wave.face;
    s.energy = wave.energy;
    const alongSlope = wave.dx * Math.sin(s.yaw) + wave.dz * Math.cos(s.yaw);
    s.pitch = damp(s.pitch, Math.atan(alongSlope), 8, dt);
  }
}
