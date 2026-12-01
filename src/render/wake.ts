import * as THREE from 'three';
import {WAVE_GLSL} from '../sim/waves.ts';
import type {SurfState} from '../sim/surf.ts';
import {OCEAN_TILE} from '../sim/endless-wave.ts';
import type {createWater} from './water.ts';
import {planktonGLSL} from './bioluminescence.ts';

interface TrackPoint {x:number;z:number;rightX:number;rightZ:number;time:number;distance:number;load:number;speed:number}
const life=2.35,interval=1/24,rows=Math.ceil(life/interval)+3,columns=7;

/** Foam stays where the tail released it, tracing the actual carve on the moving face. */
export function createWake(sea:ReturnType<typeof createWater>['uniforms']){
  const geometry=new THREE.BufferGeometry();
  const positions=new THREE.Float32BufferAttribute(new Float32Array(rows*columns*3),3).setUsage(THREE.DynamicDrawUsage);
  const detail=new THREE.Float32BufferAttribute(new Float32Array(rows*columns*4),4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',positions);geometry.setAttribute('detail',detail);
  const indices:number[]=[];
  for(let r=0;r<rows-1;r++)for(let c=0;c<columns-1;c++){
    const i=r*columns+c;indices.push(i,i+columns,i+1,i+1,i+columns,i+columns+1);
  }
  geometry.setIndex(indices);geometry.setDrawRange(0,0);
  const material=new THREE.ShaderMaterial({
    transparent:true,premultipliedAlpha:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    uniforms:{foam:sea.foamMap,lace:sea.surfaceMap,time:sea.time,endless:sea.endless,direction:sea.direction,
      color:sea.foamColor,night:sea.night,planktonMap:sea.planktonMap,planktonPatches:sea.planktonPatches,courseOffset:sea.courseOffset},
    vertexShader:`
      ${WAVE_GLSL}
      uniform float time,direction,courseOffset;attribute vec4 detail;varying vec4 trail;varying vec2 waterPos;
      void main(){
        vec3 world=position;
        world.y=waveHeight(world.xz,time,direction)+.015;
        waterPos=world.xz+vec2(0.,courseOffset);
        trail=detail;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${planktonGLSL}
      uniform sampler2D foam,lace;uniform vec3 color;uniform float time;varying vec4 trail;varying vec2 waterPos;
      void main(){
        float crossRail=trail.x,age=trail.y;
        vec2 uv=vec2(trail.z*.24+age*.12,crossRail*.57+age*.17);
        float grain=texture2D(foam,uv).r;
        float bubbles=texture2D(lace,uv*2.75+vec2(.12*grain,0.)).r;
        float crossFlow=abs(crossRail+.28*(grain-.50)+.055*sin(trail.z*1.4+age*3.));
        float edge=1.-smoothstep(.69,1.,crossFlow);
        float rail=(crossFlow-.64-.14*age)/(.14+.14*age);
        float feathers=exp(-rail*rail)*(.28+.72*grain);
        float churn=exp(-3.2*crossFlow*crossFlow)*(1.-age)*(.20+.80*grain);
        float stirring=trail.w*(1.-smoothstep(.1,1.,age))*edge;
        float opacity=clamp(stirring*(.065+feathers*.85+.30*churn+bubbles*.63),0.,.83);
        vec3 aerated=mix(color*vec3(.58,.88,.96),color,smoothstep(.22,.77,bubbles+.44*feathers));
        float curls=.48+.31*sin(trail.z*1.73+3.4*crossRail+age*2.+1.4*grain);
        float whirl=(crossRail-curls*sin(trail.z*1.08+age*2.5))/(.17+.13*age);
        float eddy=exp(-whirl*whirl)*(1.-.55*age);
        vec3 light=planktonEmission(waterPos,time,stirring*(.17+.51*grain+.44*churn+.55*eddy),
          stirring*(.08+1.50*feathers+.65*bubbles+.74*eddy));
        // The stirred water also emits light through gaps in the foam.
        gl_FragColor=vec4(aerated*opacity+light*(.86-.39*opacity),opacity);
      }`,
  });
  const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;mesh.renderOrder=-.5;
  const track:TrackPoint[]=[];
  let lastTime=-Infinity,lastZ=0;
  function update(s:SurfState,dt:number){
    if(dt<0||s.time<lastTime)track.length=0;
    else if(s.endless&&s.z-lastZ>OCEAN_TILE/2)for(const p of track)p.z+=OCEAN_TILE;
    lastZ=s.z;
    if(dt===0)return;
    lastTime=s.time;
    while(track.length&&s.time-track[0].time>life)track.shift();
    let last=track.at(-1);
    const rightX=Math.cos(s.yaw),rightZ=-Math.sin(s.yaw);
    const x=s.x+rightZ*.97,z=s.z-rightX*.97;
    if(last&&Math.hypot(last.x-x,last.z-z)>3){track.length=0;last=undefined}
    const active=s.mode==='ride'||s.mode==='popup'||s.mode==='kickout';
    let head:TrackPoint|undefined;
    if(active&&s.waterSpeed>1){
      const distance=last?last.distance+Math.hypot(x-last.x,z-last.z):0;
      const sample={x,z,rightX,rightZ,time:s.time,distance,load:s.railAngle,speed:Math.min(1,s.waterSpeed/5)};
      if(!last||s.time-last.time>=interval-1e-5)track.push(sample);
      else head=sample;
    }
    // A live cross-section at the tail bridges the gap between foam samples,
    // including on high-refresh displays and during a fast change of rail.
    const count=track.length+Number(!!head);
    for(let r=0;r<count;r++){
      const p=track[r]??head!,age=(s.time-p.time)/life;
      for(let c=0;c<columns;c++){
        const across=2*c/(columns-1)-1;
        const beam=across*(.27+Math.sqrt(age)*(.54+.78*p.speed))*(1-.96*across*p.load);
        positions.setXYZ(r*columns+c,p.x+p.rightX*beam,0,p.z+p.rightZ*beam+.22*age);
        detail.setXYZW(r*columns+c,across,age,p.distance,p.speed*(.84-.66*across*p.load));
      }
    }
    positions.needsUpdate=detail.needsUpdate=true;
    geometry.setDrawRange(0,Math.max(0,count-1)*(columns-1)*6);
  }
  return {mesh,update};
}
