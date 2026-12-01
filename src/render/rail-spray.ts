import * as THREE from 'three';
import {OCEAN_TILE} from '../sim/endless-wave.ts';
import {waterHeight} from '../sim/waves.ts';
import type {SurfState} from '../sim/surf.ts';
import type {createWater} from './water.ts';
import {planktonGLSL} from './bioluminescence.ts';

interface Release {
  x:number; y:number; z:number; dx:number; dz:number; vx:number; vz:number;
  rise:number; force:number; side:number; birth:number; distance:number;
}

// Cross-sections of the water leaving the rail. The outside edge follows a
// ballistic arc, while the inside edge stays on the moving surface.
export function createRailSpray(sea:ReturnType<typeof createWater>['uniforms']){
  const capacity=36,columns=6,lifetime=.53;
  const geometry=new THREE.BufferGeometry(),indices:number[]=[];
  const positions=new THREE.Float32BufferAttribute(new Float32Array(capacity*columns*3),3);
  const film=new THREE.Float32BufferAttribute(new Float32Array(capacity*columns*4),4);
  geometry.setAttribute('position',positions.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('film',film.setUsage(THREE.DynamicDrawUsage));
  for(let i=1;i<capacity;i++)for(let j=1;j<columns;j++){
    const b=i*columns+j,a=b-columns;
    indices.push(a-1,b-1,b,a-1,b,a);
  }
  geometry.setIndex(indices);geometry.setDrawRange(0,0);
  const material=new THREE.ShaderMaterial({
    uniforms:{foam:sea.breakerFoam,color:sea.foamColor,night:sea.night,time:sea.time,planktonMap:sea.planktonMap,
      planktonPatches:sea.planktonPatches,courseOffset:sea.courseOffset},
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    vertexShader:`attribute vec4 film;varying vec4 wash;varying vec2 waterPos;uniform float courseOffset;
      void main(){wash=film;waterPos=position.xz+vec2(0.,courseOffset);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      ${planktonGLSL}
      uniform sampler2D foam;uniform vec3 color;uniform float time;varying vec4 wash;varying vec2 waterPos;
      void main(){
        float q=wash.y;
        vec3 air=texture2D(foam,vec2(wash.x*.42+.23*wash.z,q*.80-.48*wash.z)).rgb;
        float veins=smoothstep(.22,.76,air.r);
        float ragged=1.-smoothstep(.58+.36*veins,1.,q);
        float opacity=wash.w*ragged*(.11+.73*veins)*(.56+.44*q);
        if(opacity<.012)discard;
        vec3 filmColor=color*mix(vec3(.55,.87,.92),vec3(1.),air.g);
        vec3 light=planktonEmission(waterPos,time,wash.w*(1.-q),wash.w*(.35+veins));
        gl_FragColor=vec4(mix(filmColor,vec3(.13,.86,1.),max(light.g,light.b))+(1.-filmColor)*light*.24,opacity);
      }`,
  });
  const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;mesh.renderOrder=2;
  const trail:Release[]=[];
  let lastZ=0;
  function update(s:SurfState,dt:number){
    if(dt<0)trail.length=0;
    else if(s.endless&&s.z-lastZ>OCEAN_TILE/2)for(const p of trail)p.z+=OCEAN_TILE;
    lastZ=s.z;
    while(trail.length&&s.time-trail[0].birth>=lifetime)trail.shift();
    const force=Math.min(1,Math.abs(s.railAngle)*1.12+s.spray*.65);
    const side=s.railAngle>0?-1:1,dx=Math.cos(s.yaw)*side,dz=-Math.sin(s.yaw)*side;
    if(s.mode==='ride'&&s.waterSpeed>2&&force>.17){
      const x=s.x-.83*Math.sin(s.yaw)+.27*dx,z=s.z-.83*Math.cos(s.yaw)+.27*dz;
      const y=waterHeight(x,z,s.time,s.breakDirection,s.endless);
      const rail=s.y-.83*Math.tan(s.pitch)+side*.27*Math.tan(s.bank);
      if(y>=rail-.065){
        const previous=trail.at(-1);
        if(previous&&(previous.side!==side||s.time-previous.birth>.11))trail.length=0;
        if(!trail.length||s.time-trail[trail.length-1].birth>=1/55){
          const swell=(waterHeight(x,z,s.time+.04,s.breakDirection,s.endless)-y)/.04;
          const distance=previous?previous.distance+Math.hypot(x-previous.x,z-previous.z):0;
          trail.push({x,y,z,dx,dz,vx:.23*s.vx,vz:.23*s.vz,rise:swell+.89+1.77*force,
            force,side,birth:s.time,distance});
        }
      }
    }
    for(let i=0;i<trail.length;i++){
      const p=trail[i],dt=s.time-p.birth,age=dt/lifetime;
      const reach=dt*(1.40+2.14*p.force);
      const crest=p.y+p.rise*dt-4.9*dt*dt;
      for(let j=0;j<columns;j++){
        const q=j/(columns-1);
        const x=p.x+(p.vx*dt+p.dx*reach)*q,z=p.z+(p.vz*dt+p.dz*reach)*q;
        const floor=waterHeight(x,z,s.time,s.breakDirection,s.endless);
        const lift=Math.max(0,crest-floor);
        const y=floor+.013+lift*(q+.23*Math.sin(Math.PI*q));
        const visibility=p.force*(1-age)*Math.min(1,lift*12)*Math.min(1,i*.7);
        const v=i*columns+j;
        positions.setXYZ(v,x,y,z);film.setXYZW(v,p.distance,q,age,visibility);
      }
    }
    geometry.setDrawRange(0,Math.max(0,trail.length-1)*(columns-1)*6);mesh.visible=trail.length>1;
    if(mesh.visible)positions.needsUpdate=film.needsUpdate=true;
  }
  return {mesh,update};
}
