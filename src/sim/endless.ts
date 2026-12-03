import {clamp} from './waves.ts';
import {coastLine,endlessField,OCEAN_TILE} from './endless-wave.ts';
import {PlaningHull} from './planing.ts';
import type {SurfState} from './surf.ts';

import {advanceNose,initialNose,crossSteps} from './nose-ride.ts';

const step=1/60,railLimit=5.1;
const follow=(from:number,to:number,rate:number)=>from+(to-from)*(1-Math.exp(-rate*step));
const noise=(n:number)=>{let v=Math.imul(n^0x25c1,0x45d9f3b);v=Math.imul(v^(v>>>16),0x45d9f3b);return ((v^(v>>>16))>>>0)/4294967296};
export interface Gate {index:number;distance:number;x:number;halfWidth:number}
export function courseGate(index:number,direction:1|-1,roomy=true):Gate{
  const distance=24+index*36+(index===0?0:10*(noise(index*3)-.5));
  const lane=index===0?0:Math.sin(index*1.87+.3)*(2.65+.9*noise(index*3+1));
  return {index,distance,x:coastLine(distance)+direction*lane,halfWidth:roomy?2.35:1.55};
}
export interface RunInput {steer:number;nose?:boolean;drift?:boolean;roomy?:boolean}

/** Continuous down-the-line travel. Both rails are always playable and there is no terminal state. */
export class EndlessRun {
  state:SurfState;
  previous:SurfState;
  gateIndex=0;
  gates=0;
  streak=0;
  lastGateTime=-Infinity;
  lastGateMade=false;
  private accumulator=0;
  private lane=0;
  private lateral=0;
  private speed=6.1;
  private pressure=0;
  private hull=new PlaningHull();
  constructor(direction:1|-1=1){
    const x=coastLine(0),wave=endlessField(x,0,0,direction);
    this.state={endless:true,nose:initialNose(),mode:'ride',modeTime:0,time:0,x,z:0,y:wave.height-.014,vx:0,vz:-this.speed,
      yaw:Math.PI,bank:0,pitch:0,railAngle:0,hipBalance:0,shoulderBalance:0,armBalance:0,
      waterSpeed:this.speed,paddlePosture:0,rideTime:0,rideDistance:0,totalDistance:0,rides:0,bestRide:0,waveIndex:0,
      breakDirection:direction,face:wave.face,energy:wave.energy,breaking:wave.breaking,spray:0,lastRide:0,
      lastRideDistance:0,atBoundary:false,awaitingNextWave:false};
    const surface=(dx:number,dz:number)=>endlessField(x+dx,dz,0,direction).height;
    this.state.bank=Math.atan((surface(-.06,0)-surface(.06,0))/.12);
    this.state.pitch=Math.atan((surface(0,-.06)-surface(0,.06))/.12);
    this.previous={...this.state};
  }
  get alpha(){return this.accumulator/step}
  setDirection(direction:1|-1){
    const s=this.state;
    if(s.breakDirection===direction)return;
    const distance=s.rideDistance;
    const coastSlope=(coastLine(distance+.1)-coastLine(distance-.1))/.2;
    const waterline=endlessField(s.x,s.z,s.time,s.breakDirection).height;
    this.lane=-this.lane;this.lateral=-this.lateral;this.pressure=-this.pressure;
    s.breakDirection=direction;s.x=coastLine(distance)+this.lane;
    const surface=endlessField(s.x,s.z,s.time,direction);
    s.y+=surface.height-waterline;s.face=surface.face;s.energy=surface.energy;s.breaking=surface.breaking;
    s.vx=2*coastSlope*this.speed-s.vx;s.waterSpeed=Math.hypot(s.vx,s.vz);
    s.yaw=2*(Math.PI-Math.atan(coastSlope))-s.yaw;s.bank=-s.bank;s.railAngle=-s.railAngle;
    s.hipBalance=-s.hipBalance;s.shoulderBalance=-s.shoulderBalance;s.armBalance=-s.armBalance;
    this.hull=new PlaningHull();Object.assign(this.previous,s);
  }
  step(input:RunInput,dt=step){
    if(!Number.isFinite(dt)||dt<=0)return;
    this.accumulator+=Math.min(dt,.25);
    while(this.accumulator+1e-10>=step){
      Object.assign(this.previous,this.state);
      this.tick(input);this.accumulator=Math.max(0,this.accumulator-step);
    }
  }
  private tick(input:RunInput){
    const s=this.state,d=s.breakDirection;
    const gate=courseGate(this.gateIndex,d,input.roomy);
    const helm=input.drift?clamp((gate.x-coastLine(gate.distance)-this.lane)*.65,-.82,.82):
      Number.isFinite(input.steer)?clamp(input.steer,-1,1):0;
    this.pressure=follow(this.pressure,helm,9);
    const nose=s.nose=advanceNose(s.nose!,!!input.nose&&!input.drift,s.face,s.energy,this.pressure,step);
    const forward=nose.walk/crossSteps;
    const drag=nose.strain*(nose.stumbled?2.5:1.35);
    const boost=this.lastGateMade?Math.exp(-Math.max(0,s.time-this.lastGateTime)*.70):0;
    this.speed=follow(this.speed,6.05+.7*Math.sin(s.rideDistance*.021)+.65*s.energy+.85*boost-drag,1.55);
    // Ease out rail pressure as the board reaches the edge of the face.
    // Opposite pressure always has full authority, including on the first tick back.
    const edge=clamp((railLimit-Math.sign(helm)*this.lane)/.95,0,1);
    this.lateral=follow(this.lateral,helm*4.8*edge*(1-.52*forward),helm===0?7.4:5.8);
    this.lane=clamp(this.lane+this.lateral*step,-railLimit,railLimit);
    const distance=s.rideDistance+this.speed*step;
    s.z-=this.speed*step;
    if(s.z<=-OCEAN_TILE){s.z+=OCEAN_TILE;this.previous.z+=OCEAN_TILE}
    const x=coastLine(distance)+this.lane;
    s.vx=(x-s.x)/step;s.vz=-this.speed;s.x=x;s.time+=step;
    s.modeTime=s.rideTime=s.time;s.rideDistance=s.totalDistance=distance;
    const wave=endlessField(x,s.z,s.time,d);
    s.face=wave.face;s.energy=wave.energy;s.breaking=wave.breaking;
    s.yaw=follow(s.yaw,Math.PI-Math.atan2(s.vx,this.speed)+.085*d,7.6);
    s.waterSpeed=Math.hypot(s.vx,s.vz);
    const railLoad=.19*this.pressure*edge+.20*this.lateral/4.8;
    s.railAngle=follow(s.railAngle,railLoad+.035*d*Math.sin(distance*.18),6);
    s.spray=clamp(.09+.58*Math.abs(this.lateral/4.8)+.14*boost,0,1);
    this.hull.update(s,step);
    s.hipBalance=follow(s.hipBalance,clamp(s.bank-.38*s.railAngle,-.62,.62),11);
    s.shoulderBalance=follow(s.shoulderBalance,s.hipBalance,8.4);
    s.armBalance=follow(s.armBalance,s.shoulderBalance,6.3);
    if(distance>=gate.distance){
      const f=clamp((gate.distance-this.previous.rideDistance)/(distance-this.previous.rideDistance),0,1);
      const crossingX=this.previous.x+(s.x-this.previous.x)*f;
      this.lastGateMade=Math.abs(crossingX-gate.x)<=gate.halfWidth;
      this.lastGateTime=s.time;this.gateIndex++;
      if(this.lastGateMade){this.gates++;this.streak++}
      else this.streak=0;
    }
  }
}
