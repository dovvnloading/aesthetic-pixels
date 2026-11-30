import * as THREE from 'three';
import { SurfCamera, type CameraOptions } from './surf-camera.ts';
import type { SurfState } from '../sim/surf.ts';
import { createWhitewater } from './whitewater.ts';
import { createWater } from './water.ts';
import { createRider } from './rider.ts';
import type { loadSurfer } from './surfer.ts';
import { createSpray } from './spray.ts';
import { createWake } from './wake.ts';
import {EndlessCamera} from './endless-camera.ts';
import {createCourseBuoys} from './course-buoys.ts';
import {courseGate} from '../sim/endless.ts';
import { createGulls } from './wildlife.ts';
import type { LightMode, StudyMode, Paintings } from './paint.ts';

const look = {
  day:  { foam:[.96,.97,.87], glass:[.14,.66,.63], tint:[1,1,1] },
  dusk: { foam:[1,.79,.69], glass:[.35,.40,.53], tint:[.96,.78,.76] },
  moon: { foam:[.66,.83,.95], glass:[.10,.35,.48], tint:[.59,.67,.85] },
};
const smooth=(rate:number,dt:number)=>1-Math.exp(-rate*dt);

/** Perspective surf over a shared displaced reef, with a parallax coastal matte. */
export class CoastalRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene=new THREE.Scene();
  private view=new SurfCamera();
  private coastView=new EndlessCamera();
  private buoys:ReturnType<typeof createCourseBuoys>;
  private camera=this.view.lens;
  private lip:ReturnType<typeof createWhitewater>;
  private sea:ReturnType<typeof createWater>;
  private actor:ReturnType<typeof createRider>;
  private sky=new THREE.HemisphereLight(0xfff4de,0x88bbb1,1.65);
  private sun=new THREE.DirectionalLight(0xffedd1,2.05);
  private spray=createSpray();
  private wake:ReturnType<typeof createWake>;
  private gulls=createGulls();
  private light:LightMode='day';
  private study:StudyMode='a';
  private width=1; private height=1; private zoom=1; private angle=38;
  private frames=0; private lastTime=NaN;
  private lastDirection=0;
  private lastState?:SurfState; private options:CameraOptions={};
  private colors={foam:new THREE.Vector3(),glass:new THREE.Vector3(),tint:new THREE.Vector3()};
  private previousNight=0;
  constructor(private canvas:HTMLCanvasElement,private art:Paintings,surfer:Awaited<ReturnType<typeof loadSurfer>>) {
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
    this.renderer.setClearColor(0x598f9a);
    this.sea=createWater(art);this.lip=createWhitewater(art,this.sea.uniforms.frame);this.actor=createRider(surfer);
    this.wake=createWake(art.foamBreakup,art.seaLace);
    this.buoys=createCourseBuoys(art.buoy);this.scene.add(this.buoys.group);
    this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(1024,1024);
    Object.assign(this.sun.shadow.camera,{left:-2.3,right:2.3,top:2.3,bottom:-2.3,near:.1,far:18});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias=.002;
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=THREE.PCFShadowMap;
    this.scene.add(this.sun.target);
    this.scene.add(this.sea.backdrop,this.sea.water,this.wake.mesh,...this.lip.sheets,...this.gulls.birds,this.sky,this.sun,this.actor.rider,this.spray.points);
    this.setLight('day');this.resize();
  }
  resize() {
    this.width=Math.max(1,this.canvas.clientWidth);this.height=Math.max(1,this.canvas.clientHeight);
    const ratio=Math.min(devicePixelRatio||1,1.65,2300/this.width,1600/this.height);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width,this.height,false);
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
  render(s:SurfState,dt:number,options:CameraOptions & {gateIndex?:number;roomy?:boolean}={}) {
    this.lastState=s;this.options=options;
    const reset=!Number.isFinite(this.lastTime)||s.time<this.lastTime-.03||s.time-this.lastTime>.28||s.breakDirection!==this.lastDirection;
    this.lastDirection=s.breakDirection;
    const delta=reset?-1:s.time-this.lastTime;
    const u=this.sea.uniforms;
    const view=s.endless?this.coastView:this.view;
    view.update(s,this.width/this.height,this.angle,this.zoom,options);this.camera=view.lens;
    u.frame.value.copy(view.artwork);u.endless.value=Number(!!s.endless);
    u.courseOffset.value=s.endless?-s.rideDistance-s.z:0;
    if(s.endless)u.buoyPairs.value.forEach((pair,i)=>{
      const g=courseGate(Math.max(0,(options.gateIndex??0)-1)+i,s.breakDirection,options.roomy);
      const z=s.z-(g.distance-s.rideDistance);pair.set(g.x-g.halfWidth,z,g.x+g.halfWidth,z);
      if(g.index===(options.gateIndex??0))u.nextGate.value.set(g.x-g.halfWidth,g.x+g.halfWidth,z);
    });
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
    this.wake.update(s,delta,u.foamColor.value);
    this.spray.color.value.copy(u.foamColor.value);
    this.previousNight+=((this.light==='moon'?1:0)-this.previousNight)*blend;
    u.night.value=this.previousNight;
    this.lip.update(s,u.foamColor.value);
    this.buoys.update(s,options.gateIndex??0,options.roomy??true,this.colors.tint);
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
