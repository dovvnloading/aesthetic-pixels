import {boardSection,deckHeight,foilHeight} from './board-shape.ts';
import {endlessField} from './endless-wave.ts';
import type {SurfState} from './surf.ts';
import {bowPressure} from './nose-ride.ts';
import {clamp} from './waves.ts';

const contacts=[-1.05,-.55,0,.55,1.04].flatMap(z=>{
  const section=boardSection(z);
  return [-.70,0,.70].map(t=>({z,x:t*section.halfWidth,y:foilHeight(section.rocker,-Math.sqrt(1-t*t)),deck:deckHeight(0,z)}));
});

/** A planing hull follows the moving water under its footprint. Rail pressure
 * shifts its roll while the stringer and wetted rail bound its freeboard. */
export class PlaningHull {
  private pitchRate=0;private rollRate=0;private heaveRate=0;
  private lastTarget:number|undefined;
  update(s:SurfState,dt:number){
    const sin=Math.sin(s.yaw),cos=Math.cos(s.yaw);
    const height=(beam:number,along:number)=>endlessField(s.x+beam*cos+along*sin,s.z-beam*sin+along*cos,s.time,s.breakDirection).height;
    const nose=s.nose;
    const noseLoad=nose ? .009*nose.walk+.148*bowPressure(nose) : 0;
    const pitch=Math.atan2(height(0,.92)-height(0,-.92),1.84)+.027-noseLoad;
    const bank=clamp(Math.atan2(height(.28,0)-height(-.28,0),.56)+s.railAngle*.88,-.83,.83);
    this.pitchRate+=((pitch-s.pitch)*79-15*this.pitchRate)*dt;
    this.rollRate+=((bank-s.bank)*85-15.2*this.rollRate)*dt;
    s.pitch+=this.pitchRate*dt;s.bank+=this.rollRate*dt;
    const cp=Math.cos(s.pitch),sp=Math.sin(s.pitch),cb=Math.cos(s.bank),sb=Math.sin(s.bank);
    let keel=-Infinity,deck=-Infinity,target=0;
    for(const p of contacts){
      const r=p.x*cb-p.y*sb,vertical=p.x*sb+p.y*cb;
      const f=p.z*cp-vertical*sp;
      const surface=height(r,f);
      keel=Math.max(keel,surface-(vertical*cp+p.z*sp));
      if(p.x!==0)continue;
      target+=(surface-p.z*sp)*.2;
      if(Math.abs(p.z)<.60)deck=Math.max(deck,height(-p.deck*sb,p.z*cp-p.deck*cb*sp)-p.z*sp-p.deck*cb*cp);
    }
    target-=.009;
    const rise=this.lastTarget===undefined?0:(target-this.lastTarget)/dt;
    this.lastTarget=target;
    this.heaveRate+=((target-s.y)*67+(rise-this.heaveRate)*12)*dt;
    const previous=s.y;
    s.y=clamp(s.y+this.heaveRate*dt,Math.min(deck+.012,keel-.012),keel-.012);
    this.heaveRate=(s.y-previous)/dt;
  }
}
