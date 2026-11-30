import * as THREE from 'three';
import { waterHeight } from '../sim/waves.ts';
import type { SurfState } from '../sim/surf.ts';
import { createWhitewater } from './whitewater.ts';
import { createWater } from './water.ts';
import { createRider } from './rider.ts';
import type { loadSurfer } from './surfer.ts';
import { createSpray } from './spray.ts';
import { createGulls } from './wildlife.ts';
import type { LightMode, StudyMode, Paintings } from './paint.ts';

interface RenderOptions { intro?: boolean; reducedMotion?: boolean }
const look = {
  day:  { foam:[.96,.97,.87], glass:[.14,.66,.63], tint:[1,1,1] },
  dusk: { foam:[1,.79,.69], glass:[.35,.40,.53], tint:[.96,.78,.76] },
  moon: { foam:[.66,.83,.95], glass:[.10,.35,.48], tint:[.59,.67,.85] },
};
const ART_ASPECT=1672/941;
const tangent=Math.tan(THREE.MathUtils.degToRad(37)/2);
const smooth=(rate:number,dt:number)=>1-Math.exp(-rate*dt);

/** Perspective surf over a shared displaced reef, with a parallax coastal matte. */
export class CoastalRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene=new THREE.Scene();
  private camera=new THREE.PerspectiveCamera(37,1,.3,430);
  private lip:ReturnType<typeof createWhitewater>;
  private sea:ReturnType<typeof createWater>;
  private actor:ReturnType<typeof createRider>;
  private sky=new THREE.HemisphereLight(0xfff4de,0x88bbb1,1.65);
  private sun=new THREE.DirectionalLight(0xffedd1,2.05);
  private spray=createSpray();
  private gulls=createGulls();
  private light:LightMode='day';
  private study:StudyMode='a';
  private width=1; private height=1; private zoom=1; private angle=38;
  private anchor=new THREE.Vector2();
  private desired=new THREE.Vector3();
  private lookAt=new THREE.Vector3();
  private focalHeight=0; private frames=0; private lastTime=NaN;
  private lastState?:SurfState; private options:RenderOptions={};
  private colors={foam:new THREE.Vector3(),glass:new THREE.Vector3(),tint:new THREE.Vector3()};
  private previousNight=0;
  constructor(private canvas:HTMLCanvasElement,private art:Paintings,surfer:Awaited<ReturnType<typeof loadSurfer>>) {
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    this.renderer.setClearColor(0x598f9a);
    this.lip=createWhitewater(art);this.sea=createWater(art);this.actor=createRider(surfer);
    this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(1024,1024);
    Object.assign(this.sun.shadow.camera,{left:-2.3,right:2.3,top:2.3,bottom:-2.3,near:.1,far:18});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias=.002;
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=THREE.PCFShadowMap;
    this.scene.add(this.sun.target);
    this.scene.add(this.sea.backdrop,this.sea.water,...this.lip.sheets,...this.gulls.birds,this.sky,this.sun,this.actor.rider,this.spray.points);
    this.setLight('day');this.resize();
  }
  resize() {
    this.width=Math.max(1,this.canvas.clientWidth);this.height=Math.max(1,this.canvas.clientHeight);
    const ratio=Math.min(devicePixelRatio||1,1.65,2300/this.width,1600/this.height);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width,this.height,false);
    this.camera.aspect=this.width/this.height;
  }
  setLight(light:LightMode) {
    const u=this.sea.uniforms;
    if(light!==this.light){
      u.coastA.value=u.lightMix.value>.5?u.coastB.value:u.coastA.value;
      u.coastB.value=this.art[light];u.lightMix.value=0;
    }
    this.light=light;const p=look[light];
    this.colors.foam.fromArray(p.foam);this.colors.glass.fromArray(p.glass);this.colors.tint.fromArray(p.tint);
  }
  setStudy(study:StudyMode){this.study=study;this.sea.uniforms.study.value=['a','b','c'].indexOf(study)}
  setZoom(zoom:number){this.zoom=THREE.MathUtils.clamp(zoom,.65,1.65)}
  setCameraAngle(angle:number){this.angle=THREE.MathUtils.clamp(angle,30,78)}
  render(s:SurfState,dt:number,options:RenderOptions={}) {
    this.lastState=s;this.options=options;
    const reset=!Number.isFinite(this.lastTime)||s.time<this.lastTime-.03||s.time-this.lastTime>.28;
    const delta=reset?-1:s.time-this.lastTime;
    const advance=reset?1:smooth(2.8,delta>0?dt:0);
    const u=this.sea.uniforms;
    const portrait=this.width/this.height<.86;
    const wideDistance=portrait?17.9:15.4;
    const distance=options.intro?wideDistance:portrait?12.9:9.35;
    // Look along the shoulder so the retreating crest cannot mask the rider.
    const azimuth=(options.intro?-1.10:-1.68)*s.breakDirection;
    const anchor=options.intro?(portrait?.44:.60):.5;
    const left=(anchor-.5)*distance*2*tangent*this.camera.aspect;
    const lead=options.reducedMotion?0:Math.min(s.vx*.14,.6);
    const targetX=s.x-left*Math.cos(azimuth)+lead;
    const targetZ=s.z+left*Math.sin(azimuth);
    this.anchor.x+=(targetX-this.anchor.x)*advance;
    this.anchor.y+=(targetZ-this.anchor.y)*advance;
    // Let the camera ride the swell while the board can rise or settle within the frame.
    const swell=waterHeight(s.x,s.z,s.time,s.breakDirection)+.12;
    const y=(3.04+(this.angle-38)*.064)*distance/wideDistance+(options.reducedMotion?0:swell*(options.intro?.46:.86));
    this.focalHeight+=(y-this.focalHeight)*advance;
    this.desired.set(this.anchor.x+Math.sin(azimuth)*distance,this.focalHeight,this.anchor.y+Math.cos(azimuth)*distance);
    this.lookAt.set(this.anchor.x,this.focalHeight,this.anchor.y);
    this.camera.position.copy(this.desired);this.camera.lookAt(this.lookAt);
    const aspect=this.camera.aspect;
    const paintingZoom=Math.max(1,this.zoom);
    const sx=Math.min(1,aspect/ART_ASPECT)/paintingZoom,sy=Math.min(1,ART_ASPECT/aspect)/paintingZoom;
    // Keep the lighthouse in the portrait crop and sea level stable on ultrawide screens.
    const pan=options.reducedMotion?0:.012*Math.tanh((s.x+10)/22);
    const cx=THREE.MathUtils.clamp((1-sx)*(portrait?.81:.51)+pan,Math.min(0,1-sx),Math.max(0,1-sx));
    const cy=(1-sy)*.45;
    u.frame.value.set(sx,sy,cx,cy);
    const horizon=(.449-cy)/sy;
    this.camera.zoom=this.zoom;this.camera.updateProjectionMatrix();
    this.camera.projectionMatrix.elements[9]=horizon*2-1;
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.sea.water.position.set(Math.round(s.x/2)*2,0,Math.round(s.z/2)*2);
    u.viewport.value.set(this.canvas.width,this.canvas.height);
    u.time.value=s.time;u.direction.value=s.breakDirection;
    u.rider.value.set(s.x,s.z);u.heading.value.set(Math.sin(s.yaw),Math.cos(s.yaw));
    u.hull.value.set(s.y,Math.tan(s.pitch),Math.tan(s.bank)/Math.cos(s.pitch),s.waterSpeed);
    const blend=reset?1:smooth(5,dt);
    u.lightMix.value=Math.min(1,u.lightMix.value+(reset?1:dt*1.7));
    u.foamColor.value.lerp(this.colors.foam,blend);u.glassColor.value.lerp(this.colors.glass,blend);
    this.sky.color.setRGB(this.colors.tint.x,this.colors.tint.y,this.colors.tint.z);
    this.sun.color.copy(this.sky.color);
    this.sun.intensity=this.light==='moon'?.9:2.05;
    this.sun.target.position.set(s.x,s.y,s.z);
    this.sun.position.set(s.x-5,s.y+9,s.z+3);
    this.actor.update(s);this.spray.update(s,delta,this.canvas.height);
    this.spray.color.value.copy(u.foamColor.value);
    this.previousNight+=((this.light==='moon'?1:0)-this.previousNight)*blend;
    u.night.value=this.previousNight;
    this.lip.update(s,u.foamColor.value);
    this.camera.updateMatrixWorld();
    this.gulls.update(s.time,this.previousNight,this.camera,u.frame.value);
    this.renderer.render(this.scene,this.camera);this.frames++;this.lastTime=s.time;
  }
  capture(){
    if(this.lastState)this.render(this.lastState,0,this.options);
    return this.canvas.toDataURL('image/png');
  }
  getStats() {
    const info=this.renderer.info;
    return {frames:this.frames,drawCalls:info.render.calls,triangles:info.render.triangles,geometries:info.memory.geometries,
      textures:info.memory.textures,width:this.canvas.width,height:this.canvas.height,cameraAngle:this.angle,zoom:this.zoom,light:this.light,study:this.study};
  }
}