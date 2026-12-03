import { REEF, WAVE, clamp, sampleWave, crestPosition, crestGradient, orbitalCurrent } from './waves.ts';
import { HullResponse } from './hull.ts';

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
  nose?: import('./nose-ride.ts').NoseState;
  endless?: boolean;
  time: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  /** World roll and the rider's lean relative to the supporting water. */
  bank: number;
  railAngle: number;
  hipBalance: number;
  shoulderBalance: number;
  armBalance: number;
  waterSpeed: number;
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
  breaking: number;
  spray: number;
  lastRide: number;
  lastRideDistance: number;
  atBoundary: boolean;
  awaitingNextWave: boolean;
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
  private hull = new HullResponse();
  private yawRate = 0;
  private steering = 0;
  private lineHeading = 0;

  constructor(direction: 1 | -1 = 1) {
    this.state = this.initialState(direction);
    this.previous = { ...this.state };
  }

  private initialState(direction: 1 | -1, time = 0): SurfState {
    const x = -10 * direction;
    const surface=sampleWave(x,0,time,direction);
    const bank=Math.atan(surface.dx)+direction*.067;
    return {
      time, x, y: surface.height-.014, z: 0,
      vx: 0, vz: 0, yaw: 0, railAngle:0, waterSpeed:0, bank, pitch: Math.atan(surface.dz)+.055,
      hipBalance:bank, shoulderBalance:bank, armBalance:bank,
      mode: 'float', modeTime: 0, paddlePosture: 0, rideTime: 0, rideDistance: 0,
      totalDistance: 0, rides: 0, bestRide: 0, waveIndex: null,
      breakDirection: direction, face:surface.face, energy:surface.energy, breaking:surface.breaking, spray:0,
      lastRide: 0, lastRideDistance: 0, atBoundary: false, awaitingNextWave:false,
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
    this.hull=new HullResponse();
    this.yawRate=0;
    this.steering=0;
    this.lineHeading=0;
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
    if(next==='recovery')s.awaitingNextWave=true;
    if(next==='catch')s.awaitingNextWave=false;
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

  private turn(rate:number,dt:number){
    // A fin damps angular velocity. A reversal must unload one rail and cross
    // through zero angular speed before the other rail takes the turn.
    this.yawRate+=clamp((rate-this.yawRate)*5.2,-3.7,3.7)*dt;
    this.state.yaw+=this.yawRate*dt;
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
    const flow=orbitalCurrent(s.x,s.z,s.time,direction);
    const throughWater=Math.hypot(s.vx-flow.x,s.vz-flow.z);
    let rollDemand=0,strokeMoment=0;
    s.face = wave.face;
    s.energy = wave.energy;
    s.spray = damp(s.spray, 0, 3, dt);

    if (input.kickOut && (s.mode === 'ride' || s.mode === 'popup' || s.mode === 'catch')) this.mode('kickout');

    if (s.mode === 'float' || s.mode === 'paddle' || s.mode === 'approach') {
      const paddle = Boolean(input.paddle);
      // Between sets, stroke across the channel toward the open shoulder.
      // Continuing straight toward shore after a missed crest strands the
      // paddler in broken water even when the next set reaches the reef.
      const peak=-20+(s.z+6)*.72,u=s.x*direction;
      const outsideZ=clamp((u+17)/.72-10,-16,8);
      const reposition=s.z>-12 && (wave.face<-.65 || wave.face>16 || (wave.breaking>.92 && u<peak+2));
      let heading=steer*.82;
      if(trim<-.65)heading=Math.PI-steer*.85;
      else if(reposition && paddle){
        const across=direction*(.5+clamp((peak+7-u)*.36,-.26,1.25))+steer*.50;
        heading=Math.atan2(across,clamp((outsideZ-s.z)*.37,-1,.22));
      }
      const phase=s.time/PADDLE_CYCLE_SECONDS%1;
      const pull=(beat:number)=>beat<.52?Math.sin(Math.PI*beat/.52)**2:0;
      const left=pull(phase),right=pull((phase+.5)%1);
      const wet=clamp((s.paddlePosture-.72)/.28,0,1);
      strokeMoment=paddle?direction*(left-right)*wet:0;
      if(paddle || steer || trim<-.65){
        const limit=.9+Math.min(throughWater*.30,.44);
        this.turn(clamp(angleDifference(heading,s.yaw)*2,-limit,limit)-.24*strokeMoment,dt);
      }else{
        const beamFlow=(flow.x-s.vx)*Math.cos(s.yaw)-(flow.z-s.vz)*Math.sin(s.yaw);
        this.turn(clamp(beamFlow*.23,-.24,.24),dt);
      }
      const effort=paddle?1.34+wet*(left+right-.52)*.72:0;
      s.vx=damp(s.vx,flow.x+Math.sin(s.yaw)*effort,1.55,dt);
      s.vz=damp(s.vz,flow.z+Math.cos(s.yaw)*effort,1.55,dt);
      const approaching = wave.face > -.65 && wave.face < 10 && wave.energy > 0.35 && wave.breaking<.94;
      this.mode(paddle ? (approaching ? 'approach' : 'paddle') : 'float');
      const aligned = Math.cos(s.yaw) > (input.assist ? 0.30 : 0.53);
      const fastEnough = s.vz > (input.assist?.36:.45);
      if (paddle && trim>=-.65 && aligned && fastEnough && wave.face > -0.4 && wave.face < (input.assist ? 5.2 : 4.6)
        && wave.energy > 0.62 && wave.breaking < 0.92 && !s.atBoundary) {
        s.waveIndex = wave.waveIndex;
        s.rideTime = 0;
        s.rideDistance = 0;
        this.missedTime = 0;
        this.lineHeading=direction*.91;
        this.mode('catch');
      }
      rollDemand=-steer*.075;
    } else if (s.mode === 'catch' || s.mode === 'popup') {
      // Smooth acceleration into the actual moving face, then a timed human pop-up.
      const targetFace = 3.9;
      const carry = WAVE.speed + (targetFace - wave.face) * 0.9;
      s.vz = damp(s.vz, carry, 3.8, dt);
      s.vx = damp(s.vx, direction * (s.mode === 'popup' ? 2.6 : 0.7)+steer*(s.mode==='popup'?1.6:.72), 2.2, dt);
      this.lineHeading=direction*clamp(direction*(this.lineHeading+steer*.72*dt),-.96,2.08);
      this.turn(clamp(angleDifference(Math.atan2(s.vx-flow.x,s.vz-flow.z)+steer*.26,s.yaw)*3,-1.2,1.2),dt);
      rollDemand=-steer*(s.mode==='popup'?.24:.12);
      if (wave.energy < 0.3) this.mode('recovery');
      else if (s.mode === 'catch' && s.modeTime >= 0.4) this.mode('popup');
      else if (s.mode === 'popup' && s.modeTime >= 0.8) this.mode('ride');
    } else if (s.mode === 'ride') {
      // Rails convert gravity down the wave into travel along the shoulder.
      // The wave's local transport exists only while the board remains on its face.
      this.steering=damp(this.steering,steer,9,dt);
      const rail=this.steering;
      // Rail pressure changes course. Unweighting the rail carries that line
      // through the turn, including a cutback toward the breaking pocket.
      const turnSpeed=clamp(.89+.115*throughWater,.95,1.53);
      this.lineHeading=direction*clamp(direction*(this.lineHeading+rail*turnSpeed*dt),-.96,2.08);
      const turnCommand=4.4*angleDifference(this.lineHeading,s.yaw)+.50*rail;
      this.turn(clamp(turnCommand,-1.53,1.53),dt);
      const slopeForce = Math.max(0, -wave.dz) * 9.81;
      const whitewaterDrag = wave.breaking * Math.max(0, 1 - wave.face / 4) * 1.15;
      const planingSpeed=clamp(2.75+.90*slopeForce-1.1*whitewaterDrag,1.7,6.8);
      s.vx=damp(s.vx,flow.x+Math.sin(s.yaw)*planingSpeed,1.65+.5*Math.abs(rail),dt);
      const faceTarget=clamp(4.15-1.85*(direction*s.yaw-.91)-.68*direction*rail+trim*2.85,.65,9.2);
      const crestDx = crestGradient(s.x,direction);
      const waveCarry = WAVE.speed + crestDx * s.vx;
      // Passive rail lift balances the downslope pull. Player trim shifts that balance.
      const railBalance = clamp((faceTarget-wave.face)*1.65,-2.8,3.5);
      s.vz = damp(s.vz, waveCarry + railBalance, 2.8, dt);
      rollDemand=-rail*.44-.085*this.yawRate;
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
      const heading=direction*2.10;
      const speed=throughWater*Math.exp(-1.08*dt);
      this.turn(clamp(angleDifference(heading,s.yaw)*2.2,-1.45,1.45)*clamp(speed/.8,0,1),dt);
      // Change the track as the nose comes around. The last part of the arc
      // carries into recovery with the existing linear and angular momentum.
      const blend=1-Math.exp(-4.2*dt);
      const dx=(s.vx-flow.x)*(1-blend)+Math.sin(s.yaw)*throughWater*blend;
      const dz=(s.vz-flow.z)*(1-blend)+Math.cos(s.yaw)*throughWater*blend;
      const length=Math.hypot(dx,dz)||1;
      s.vx=flow.x+speed*dx/length;
      s.vz=flow.z+speed*dz/length;
      rollDemand=-.24*this.yawRate*clamp(speed/2,0,1);
      if (s.modeTime > 1.3) this.mode('recovery');
    } else {
      s.vx=damp(s.vx,flow.x,1.45,dt);
      s.vz=damp(s.vz,flow.z,1.45,dt);
      this.turn(0,dt);
      if (s.modeTime > 2.1) {
        s.waveIndex = null;
        this.mode('float');
      }
    }

    // An authored finite break: reaching its quiet inside water ends a ride safely.
    const speed = Math.hypot(s.vx, s.vz);
    if (speed > 8.5) { s.vx *= 8.5 / speed; s.vz *= 8.5 / speed; }
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    s.totalDistance += Math.hypot(s.vx, s.vz) * dt;
    const downLine=direction*s.x;
    if (downLine < -32 || downLine > REEF.shoulderEnd || s.z > REEF.insideEnd || s.z < REEF.outside) {
      if (!s.atBoundary && s.mode !== 'recovery' && s.mode !== 'float') this.mode('recovery');
      s.atBoundary = true;
      if (downLine < -32 || downLine > REEF.shoulderEnd) s.vx = 0;
      if (s.z < REEF.outside || s.z > REEF.insideEnd) s.vz = 0;
      s.x = direction*clamp(downLine,-32,REEF.shoulderEnd);
      s.z = clamp(s.z,REEF.outside,REEF.insideEnd);
    } else if (downLine> -31.5 && downLine<REEF.shoulderEnd-.5 && s.z>REEF.outside+.5 && s.z<REEF.insideEnd-.5) s.atBoundary = false;
    wave = sampleWave(s.x, s.z, s.time, direction);
    if (s.mode === 'paddle' || s.mode === 'approach') s.paddlePosture = Math.min(1,s.paddlePosture + dt/PADDLE_OUT_SECONDS);
    else if (s.mode === 'float') s.paddlePosture = Math.max(0,s.paddlePosture - dt/PADDLE_OUT_SECONDS);
    else s.paddlePosture = s.mode === 'catch' ? 1 : 0;
    if(s.mode!=='ride')this.steering=damp(this.steering,0,5.5,dt);
    s.waterSpeed=Math.hypot(s.vx-flow.x,s.vz-flow.z);
    s.railAngle=damp(s.railAngle,rollDemand,6.5,dt);
    this.hull.update(s,s.railAngle,strokeMoment,s.waterSpeed,dt);
    // The rider anticipates part of a commanded turn. The uncommanded roll
    // travels from the loaded hip through the ribs and on into the free arm.
    const roll=clamp(s.bank-.38*s.railAngle,-.62,.62);
    s.hipBalance=damp(s.hipBalance,roll,11,dt);
    s.shoulderBalance=damp(s.shoulderBalance,s.hipBalance,8.4,dt);
    s.armBalance=damp(s.armBalance,s.shoulderBalance,6.3,dt);
    s.face = wave.face;
    s.energy = wave.energy;
    s.breaking = wave.breaking;
  }
}
