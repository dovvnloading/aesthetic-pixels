import {clamp,waterHeight} from './waves.ts';
import {boardSection,foilHeight} from './board-shape.ts';
import type {SurfState} from './surf.ts';

const stations=[
  {along:-1.02,beam:.16,weight:.15},
  {along:-.35,beam:.235,weight:.23},
  {along:0,beam:.245,weight:.24},
  {along:.35,beam:.24,weight:.23},
  {along:1.02,beam:.18,weight:.15},
].map(station=>{
  const {halfWidth,rocker}=boardSection(station.along);
  const sine=-Math.sqrt(1-(station.beam/halfWidth)**2);
  return {...station,bottom:foilHeight(rocker,sine)};
});
const smooth=(x:number)=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
const pulse=(t:number,start:number,peak:number,end:number)=>smooth((t-start)/(peak-start))*(1-smooth((t-peak)/(end-peak)));

/** Ten waterplane samples drive heave and moments on the same rigid hull as the rider. */
export class HullResponse {
  private heaveRate=0;
  private pitchRate=0;
  private rollRate=0;
  private planing=0;
  private lastWater:number[]=[];
  private lastKeelLimit:number|undefined;

  update(s:SurfState,rail:number,stroke:number,speed:number,dt:number){
    const moving=s.mode==='ride'||s.mode==='popup'||s.mode==='catch'||s.mode==='kickout';
    this.planing+=(smooth((speed-.9)/3.4)*(moving?1:0)-this.planing)*(1-Math.exp(-2.7*dt));
    const planing=this.planing;
    const seat=s.mode==='float'||s.mode==='paddle'||s.mode==='approach'?1-smooth(s.paddlePosture):
      s.mode==='recovery'?smooth((s.modeTime-.85)/.62):0;
    // The hands load the forward deck, then the feet catch the board. During
    // remount the weight moves aft and reaches the seat before the torso settles.
    const press=s.mode==='popup'?pulse(s.modeTime,0,.17,.37):0;
    const landing=s.mode==='popup'?pulse(s.modeTime,.35,.49,.72):0;
    const seatedLoad=s.mode==='recovery'?pulse(s.modeTime,1.03,1.35,1.76):0;
    const trim=.010+.045*seat+.027*planing-.049*press+.036*landing+.038*seatedLoad;
    const lean=rail+stroke*.076+s.breakDirection*(seat*(.067+.028*Math.sin(s.time*2*Math.PI/7))+.069*seatedLoad);
    const waterline=-.014+.016*planing-.017*press-.023*landing-.016*seatedLoad;
    const cosYaw=Math.cos(s.yaw),sinYaw=Math.sin(s.yaw);
    const cosRoll=Math.cos(s.bank),sinRoll=Math.sin(s.bank);
    const cosPitch=Math.cos(s.pitch),sinPitch=Math.sin(s.pitch);
    let lift=0,pitchMoment=0,rollMoment=0,lengthMoment=0,beamMoment=0,index=0;
    let keelLimit=waterHeight(s.x,s.z,s.time,s.breakDirection)-foilHeight(0,-1)*cosRoll*cosPitch;
    for(const station of stations){
      const z=station.along;
      // As the board planes, the wetted footprint shifts toward the tail.
      const weight=station.weight*.5*(1-.43*planing*z);
      for(const side of [-1,1]){
        const x=side*station.beam,forward=z*cosPitch-x*sinRoll*sinPitch,right=x*cosRoll;
        const surfaceHeight=waterHeight(s.x+sinYaw*forward+cosYaw*right,s.z+cosYaw*forward-sinYaw*right,s.time,s.breakDirection);
        const surfaceRise=(surfaceHeight-(this.lastWater[index]??surfaceHeight))/dt;
        this.lastWater[index++]=surfaceHeight;
        const boardHeight=s.y+z*sinPitch+x*sinRoll*cosPitch;
        const depth=surfaceHeight+waterline+z*trim-boardHeight;
        const relativeSpeed=surfaceRise-this.heaveRate-z*cosPitch*this.pitchRate-x*cosRoll*cosPitch*this.rollRate;
        // Once a station lifts free, gravity remains and water cannot pull it down.
        const clearance=boardHeight+station.bottom*cosRoll*cosPitch-surfaceHeight;
        keelLimit=Math.max(keelLimit,s.y-clearance);
        const wetted=1-smooth((clearance+.003)/.033);
        const support=clamp(9.81+91*depth+145*Math.max(0,depth-.022)+12.5*relativeSpeed,0,33.81);
        const force=wetted*support-9.81;
        lift+=force*weight;
        pitchMoment+=z*force*weight;
        rollMoment+=x*force*weight;
        lengthMoment+=z*z*weight;beamMoment+=x*x*weight;
      }
    }
    this.heaveRate+=lift*dt;
    this.pitchRate+=.61*pitchMoment/lengthMoment*dt;
    // Moving the rider's load across the stringer applies a moment even
    // after the opposite rail has lifted free of the surface.
    const deepRail=smooth((Math.abs(s.bank)-.50)/.52);
    const leverage=lean*s.bank>0?1-.74*deepRail:1;
    const riderMoment=4.15*lean*cosRoll*leverage;
    this.rollRate+=(.49*(rollMoment+riderMoment)/beamMoment-2.1*deepRail*this.rollRate)*dt;
    s.y+=this.heaveRate*dt;
    // When the turn crosses a steep lip, discard the upward velocity left by
    // the previous face once the last wetted station unloads. Follow the
    // moving water through the exit with the same keel and rail contact points.
    if(s.y>keelLimit-.004){
      s.y=keelLimit-.004;
      if(this.lastKeelLimit!==undefined)this.heaveRate=Math.min(this.heaveRate,(keelLimit-this.lastKeelLimit)/dt);
    }
    this.lastKeelLimit=keelLimit;
    s.pitch+=this.pitchRate*dt;
    s.bank+=this.rollRate*dt;
  }
}
