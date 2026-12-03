import {MathUtils,PerspectiveCamera,Vector4} from 'three';
import type {SurfState} from '../sim/surf.ts';
import {coastLine} from '../sim/endless-wave.ts';
import {crestSurface} from '../sim/waves.ts';
import type {CameraOptions} from './surf-camera.ts';

/** Views the course from behind the rider. An unloaded rail lets the rider move across the frame. */
export class EndlessCamera {
  readonly lens=new PerspectiveCamera(43,1,.24,360);
  readonly artwork=new Vector4();
  private lastTime=NaN;
  private x=0;
  private height=0;
  private direction=0;
  private noseView=0;
  update(s:SurfState,aspect:number,angle:number,zoom:number,options:CameraOptions){
    const dt=s.time-this.lastTime,cut=!Number.isFinite(dt)||dt<0||dt>.3||this.direction!==s.breakDirection;
    this.lastTime=s.time;this.direction=s.breakDirection;
    const narrow=aspect<.8,intro=Boolean(options.intro),d=s.breakDirection;
    const viewTarget=MathUtils.smoothstep(s.nose?.walk??0,0,3.3);
    this.noseView+=(viewTarget-this.noseView)*(cut?1:1-Math.exp(-2.4*dt));
    const profile=options.reducedMotion?0:this.noseView;
    const span=(narrow?17.2:10.9)*(intro?1.18:1)*(1-.14*profile);
    const tangent=Math.tan(MathUtils.degToRad(43)/2);
    const room=Math.max(.1,Math.min(3.0,span*tangent*aspect*.59/zoom-1.05));
    const center=coastLine(s.rideDistance);
    const targetX=s.x-MathUtils.clamp(s.x-center,-room,room)*(1-.60*profile);
    this.x+=(targetX-this.x)*(cut?1:1-Math.exp(-6*dt));
    const azimuth=((intro?.34:narrow?.065:.205)+profile*(narrow?.33:.55))*d;
    const eye=this.lens.position;
    const cx=this.x+(intro&&!narrow?1.1*d:0),cz=s.z-.45;
    eye.set(cx+Math.sin(azimuth)*span,0,cz+Math.cos(azimuth)*span);
    const targetHeight=s.y+span*(.248+(angle-38)*.003);
    this.height+=(targetHeight-this.height)*(cut?1:1-Math.exp(-(options.reducedMotion?2.8:4.6)*dt));
    let floor=crestSurface(eye.x,eye.z,s.time,d,true)+.85;
    for(const a of [-1.25,0,1.55]){
      const x=s.x+a*Math.sin(s.yaw),z=s.z+a*Math.cos(s.yaw),y=s.y+a*Math.sin(s.pitch)+.18;
      for(let i=1;i<=24;i++){
        const u=i/24,h=crestSurface(x+(eye.x-x)*u,z+(eye.z-z)*u,s.time,d,true);
        floor=Math.max(floor,y+(h+.05-y)/u);
      }
    }
    eye.y=Math.max(floor,this.height);
    const horizon=MathUtils.clamp(.39-(eye.y-targetHeight)*zoom/(2*tangent*span),.10,.43);
    this.lens.lookAt(cx,eye.y,cz);this.lens.aspect=aspect;this.lens.zoom=zoom;this.lens.updateProjectionMatrix();
    const sy=Math.min(1,1.777/aspect, (.551)/(1-horizon))/Math.max(1,zoom);
    const sx=sy*aspect/1.777,cy=.449-horizon*sy;
    this.artwork.set(sx,sy,MathUtils.clamp((1-sx)*(narrow&&intro?.8:.38)+.018*Math.sin(s.rideDistance*.003),0,1-sx),cy);
    this.lens.projectionMatrix.elements[9]=2*horizon-1;this.lens.projectionMatrixInverse.copy(this.lens.projectionMatrix).invert();
    this.lens.updateMatrixWorld();
  }
}
