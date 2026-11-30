import {MathUtils,PerspectiveCamera,Vector3,Vector4} from 'three';
import type {SurfState} from '../sim/surf.ts';
import {crestSurface,waterHeight} from '../sim/waves.ts';

const artAspect=1672/941,paintedHorizon=.449;
const tangent=Math.tan(MathUtils.degToRad(37)/2);
export interface CameraOptions {intro?:boolean;reducedMotion?:boolean}

/** A shoreward three-quarter view that keeps the board in sight as a set passes. */
export class SurfCamera {
  readonly lens=new PerspectiveCamera(37,1,.3,430);
  readonly artwork=new Vector4();
  private anchor=new Vector3();
  private lastX=NaN;private lastZ=NaN;private lastTime=NaN;private lastDirection=0;
  private lastIntro=false;private lastAspect=NaN;private lastAngle=NaN;private lastComfort=false;
  private clearanceHeight=0;
  private azimuth=0;

  update(s:SurfState,aspect:number,angle:number,zoom:number,options:CameraOptions){
    const {intro=false,reducedMotion=false}=options,portrait=aspect<.86;
    // A narrow phone still needs room for a full longboard broadside.
    const span=Math.max(intro?(portrait?17.9:15.4):9.35,1.65+1.74/(.88*tangent*aspect));
    const elapsed=s.time-this.lastTime;
    const cut=!Number.isFinite(elapsed)||elapsed<-.03||elapsed>.28||this.lastDirection!==s.breakDirection
      ||this.lastIntro!==intro||this.lastAspect!==aspect||this.lastAngle!==angle||this.lastComfort!==reducedMotion
      ||Math.hypot(s.x-this.lastX,s.z-this.lastZ)>3.5;
    const dt=Math.max(0,elapsed);
    // Let the boom follow a portion of the turn. A world-fixed azimuth looks
    // straight down the stringer when the board comes around after kick-out.
    // See both sides of a cutback. Looking directly along a negative
    // down-line course makes a real reversal appear stationary on screen.
    const turningView=s.mode==='ride'?1:s.mode==='popup'?MathUtils.smootherstep(s.modeTime,0,.8):
      s.mode==='kickout'?1-MathUtils.smootherstep(s.modeTime,0,1.3):0;
    const bend=1-Math.cos(s.yaw);
    const desiredAzimuth=(intro?-1.10:MathUtils.lerp(-1.12+.66*bend,-.23+.14*bend,turningView))*s.breakDirection;
    this.azimuth+=(desiredAzimuth-this.azimuth)*(cut?1:1-Math.exp(-(reducedMotion?1.4:2.25)*dt));
    const sin=Math.sin(this.azimuth),cos=Math.cos(this.azimuth);
    const follow=cut?1:1-Math.exp(-3.7*dt);
    const compose=intro?((portrait?.44:.60)-.5)*span*2*tangent*aspect:0;
    const prediction=cut?0:.22+(reducedMotion?.09:.22)*turningView;
    this.anchor.x+=(s.x-compose*cos+s.vx*prediction-this.anchor.x)*follow;
    this.anchor.z+=(s.z+compose*sin+s.vz*prediction-this.anchor.z)*follow;
    const sideLag=(this.anchor.x-s.x)*cos-(this.anchor.z-s.z)*sin;
    const sideRoom=Math.max(.02,.82*aspect*tangent*(span-1.6)/zoom-1.7);
    const trim=MathUtils.clamp(sideLag,-sideRoom,sideRoom)-sideLag;
    this.anchor.x+=trim*cos;this.anchor.z-=trim*sin;
    // Follow the broad swell in both comfort modes. Filtering out short chop
    // keeps the horizon calm. Look ahead slightly on the rising wave face.
    const spread=reducedMotion?.56:.24,anticipate=reducedMotion?.23:.14;
    const t=s.time+anticipate,d=s.breakDirection;
    const swell=.5*waterHeight(s.x,s.z,t,d)+.25*(waterHeight(s.x,s.z,t-spread,d)+waterHeight(s.x,s.z,t+spread,d));
    const slope=(intro?.193:.219)+(angle-38)*.00255;
    const eyeHeight=span*slope+(intro?.70:1)*swell;
    this.anchor.y+=(eyeHeight-this.anchor.y)*(cut?1:1-Math.exp(-(reducedMotion?2.3:3.5)*dt));
    const eye=this.lens.position;
    eye.set(this.anchor.x+sin*span,this.anchor.y,this.anchor.z+cos*span);
    let floor=crestSurface(eye.x,eye.z,s.time,d)+1.0;
    let horizon=intro?.445:MathUtils.clamp(.708-zoom*(slope-.024)/(2*tangent),.035,.52);
    let ceiling=Infinity;
    // Protect the view of both ends of the hull as well as the rider. Solve
    // for the height of the eye along each ray over the displaced water.
    const intervals=Math.ceil(span/.50),headingX=Math.sin(s.yaw),headingZ=Math.cos(s.yaw);
    for(const along of [-1.40,0,1.68]){
      const x=s.x+along*headingX,z=s.z+along*headingZ;
      const boardHeight=s.y+along*Math.sin(s.pitch);
      const depth=(eye.x-x)*sin+(eye.z-z)*cos;
      const bottom=intro?.85:portrait?.80:.82;
      ceiling=Math.min(ceiling,boardHeight+(bottom-horizon)*2*tangent*depth/zoom);
      const target=Math.max(boardHeight,waterHeight(x,z,s.time,d))+(along===0?.27:.13);
      for(let i=1;i<=intervals;i++){
        const u=i/intervals,px=x+(eye.x-x)*u,pz=z+(eye.z-z)*u;
        // Foam can wash over the rail itself. Keep the foreground clear
        // from the edge of that contact patch to the camera's near plane.
        const lip=MathUtils.smoothstep(u*span,.45,1.45);
        const surface=lip<1?MathUtils.lerp(waterHeight(px,pz,s.time,d),crestSurface(px,pz,s.time,d),lip)
          :crestSurface(px,pz,s.time,d);
        floor=Math.max(floor,target+(surface+.065+.12*u-target)/u);
      }
    }
    this.clearanceHeight=cut?floor:Math.max(floor,this.clearanceHeight+(floor-this.clearanceHeight)*(1-Math.exp(-2.7*dt)));
    // A dropping nose should stay above the HUD. Lower the boom while it
    // has open water, then shift the framing if a foreground crest is higher.
    eye.y=Math.max(Math.min(eye.y,ceiling),this.clearanceHeight);
    horizon-=Math.max(eye.y-ceiling,0)*zoom/(2*tangent*(span-1.68));
    this.lens.lookAt(this.anchor.x,eye.y,this.anchor.z);
    this.lens.aspect=aspect;this.lens.zoom=zoom;this.lens.updateProjectionMatrix();

    // An off-axis lens leaves more water below the horizon and keeps the
    // rider framed when zooming. Crop the coastal painting to the same horizon.
    const safeZoom=Math.max(1,zoom);
    const sy=Math.min(Math.min(1,artAspect/aspect)/safeZoom,(1-paintedHorizon)/(1-horizon),
      horizon>0?paintedHorizon/horizon:Infinity);
    const sx=sy*aspect/artAspect,cy=MathUtils.clamp(paintedHorizon-horizon*sy,0,1-sy);
    const pan=reducedMotion?0:.012*Math.tanh((s.x+10)/22);
    this.artwork.set(sx,sy,MathUtils.clamp((1-sx)*(portrait?.81:.51)+pan,0,1-sx),cy);
    this.lens.projectionMatrix.elements[9]=2*(paintedHorizon-cy)/sy-1;
    this.lens.projectionMatrixInverse.copy(this.lens.projectionMatrix).invert();
    this.lens.updateMatrixWorld();
    this.lastTime=s.time;this.lastX=s.x;this.lastZ=s.z;this.lastDirection=d;this.lastIntro=intro;
    this.lastAspect=aspect;this.lastAngle=angle;this.lastComfort=reducedMotion;
  }
}
