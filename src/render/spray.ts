import * as THREE from 'three';
import type { SurfState } from '../sim/surf.ts';
import { waterHeight } from '../sim/waves.ts';

const SIZE=144;
interface Droplet {x:number;z:number;y:number;vx:number;vz:number;vy:number;age:number;life:number;size:number;mist:boolean}
export function createSpray() {
  const positions=new Float32Array(SIZE*3), sizes=new Float32Array(SIZE), alpha=new Float32Array(SIZE);
  const geometry=new THREE.BufferGeometry();
  const position=new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage);
  const size=new THREE.BufferAttribute(sizes,1).setUsage(THREE.DynamicDrawUsage);
  const opacity=new THREE.BufferAttribute(alpha,1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',position);geometry.setAttribute('radius',size);geometry.setAttribute('opacity',opacity);
  const mat=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false, uniforms:{scale:{value:800},color:{value:new THREE.Vector3(.92,.96,.9)}},
    vertexShader:`attribute float opacity,radius;uniform float scale;varying float a;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;
      gl_PointSize=clamp(scale*radius/-p.z,1.,50.);a=opacity;}`,
    fragmentShader:`varying float a;uniform vec3 color;void main(){
      vec2 p=gl_PointCoord-.5;float d=dot(p,p)*4.;if(d>=1.)discard;
      gl_FragColor=vec4(color,a*(1.-smoothstep(.18,1.,d)));}`,
  });
  const points=new THREE.Points(geometry,mat);points.frustumCulled=false;points.renderOrder=3;
  const drops:Droplet[]=[];
  let accumulator=0,seed=719;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  function update(s:SurfState,dt:number,height:number) {
    if(dt<0||dt>.26){drops.length=0;accumulator=0;dt=0}
    const riding=s.mode==='ride'||s.mode==='popup';
    const speed=Math.max(0,s.waterSpeed-.24);
    accumulator+=dt*(riding?Math.min(5.5,speed)*(5+8*s.spray):Math.min(speed,2)*9);
    while(accumulator>=1){
      accumulator--;
      if(drops.length>=SIZE)drops.shift();
      const side=rand()<.5-.40*THREE.MathUtils.clamp(s.railAngle/.44,-1,1)?1:-1,angle=s.yaw;
      const rail=(.22+rand()*.11)*side, along=-.3-rand()*1.1;
      const x=s.x+Math.sin(angle)*along+Math.cos(angle)*rail;
      const z=s.z+Math.cos(angle)*along-Math.sin(angle)*rail;
      const mist=riding&&rand()<.28+s.spray*.27;
      drops.push({x,z,y:waterHeight(x,z,s.time,s.breakDirection)+.045,
        vx:Math.cos(angle)*side*(.24+rand()*(mist?1.9:.45)),vz:-Math.sin(angle)*side*.32,
        vy:mist?.42+rand()*(.9+s.spray):0,age:0,life:mist?.48+rand()*.32:1.15+rand()*.9,
        size:mist?.018+rand()*.05:.055+rand()*.13,mist});
    }
    let count=0;
    for(let i=drops.length-1;i>=0;i--){
      const p=drops[i];p.age+=dt;
      if(p.age>p.life){drops.splice(i,1);continue}
      p.x+=p.vx*dt;p.z+=p.vz*dt;
      if(p.mist){p.vy-=dt*3.1;p.y+=p.vy*dt}
      else p.y=waterHeight(p.x,p.z,s.time,s.breakDirection)+.055;
      positions[count*3]=p.x;positions[count*3+1]=p.y;positions[count*3+2]=p.z;
      const age=p.age/p.life;
      sizes[count]=p.size*(p.mist?1:1+age*1.9);
      alpha[count]=(1-age)*(p.mist?.72:.62);
      count++;
    }
    position.needsUpdate=size.needsUpdate=opacity.needsUpdate=true;
    geometry.setDrawRange(0,count);mat.uniforms.scale.value=height*1.5;
  }
  return {points,update,color:mat.uniforms.color};
}