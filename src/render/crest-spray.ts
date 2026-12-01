import * as THREE from 'three';
import {WAVE_GLSL} from '../sim/waves.ts';
import {coastMaskGLSL,seaDistanceGLSL,type createWater} from './water.ts';

/** Sparse airborne water from the same moving crests that feed the foam. */
export function createCrestSpray(sea:ReturnType<typeof createWater>['uniforms']){
  const positions:number[]=[];
  for(let lane=-1;lane<=1;lane++)for(let site=-120;site<=120;site++){
    for(let drop=0;drop<4;drop++)positions.push(site,lane,drop);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  const screenHeight={value:720};
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{time:sea.time,endless:sea.endless,direction:sea.direction,rider:sea.rider,courseOffset:sea.courseOffset,
      frame:sea.frame,shoreline:sea.shoreline,foamColor:sea.foamColor,screenHeight,foamMap:sea.foamMap,atlas:sea.crestPlumes},
    vertexShader:`
      ${WAVE_GLSL}
      ${seaDistanceGLSL}
      ${coastMaskGLSL}
      uniform float time,direction,courseOffset,screenHeight;
      uniform vec2 rider;uniform vec4 frame;
      varying vec3 mist;
      float random1(float n){return fract(sin(n)*14375.13);}
      void main(){
        float center=endless>.5?rider.y+courseOffset:rider.x*direction;
        float cell=floor(center/.48)+position.x;
        float seed=mod(cell,2047.)+37.*position.y+61.*position.z;
        float clock=time*(.67+.29*random1(seed+19.))+random1(seed+7.);
        float age=fract(clock),burst=seed+mod(floor(clock),151.)*13.;
        float along=(cell+.86*random1(burst+12.))*.48;
        float index=position.y+floor((rider.y+10.-3.5*time)/52.+.5);
        vec2 peak=vec2(along*direction,reefCrest(along,time,index));
        if(endless>.5){
          float z=along-courseOffset;
          index=floor(swellPhase(rider,time,direction)/6.28318530718+.5)+position.y;
          peak=vec2(swellFront(z,time,direction,index)+.18*direction,z);
        }
        vec4 wave=waveInfo(peak,time,direction);
        float strength=smoothstep(.44,.89,wave.z)*wave.w;
        float pocket=smoothstep(.02,.85,sin(along*.82-time*1.1+1.1*sin(along*.39+time*.54)));
        float range=length(peak-cameraPosition.xz);
        float opacity=strength*pocket*(1.-smoothstep(32.,61.,range))*(1.-smoothstep(105.,118.,abs(position.x)));
        vec4 flatClip=projectionMatrix*viewMatrix*vec4(peak.x,0.,peak.y,1.);
        vec2 screen=.5+vec2(.5,-.5)*flatClip.xy/max(.01,flatClip.w);
        opacity*=seaCoverage(screen*frame.xy+frame.zw)*smoothstep(.01,.18,age)*(1.-smoothstep(.36,1.,age));
        float dust=step(2.,position.z);
        float drift=age*(.28+.68*random1(burst+2.))-.07;
        vec2 wind=endless>.5?vec2(-direction,.32):vec2(.34*direction,-1.);
        vec2 horizontal=peak+drift*wind;
        float rise=age*(1.-age)*(.30+.96*strength*random1(burst+17.));
        vec4 eye=viewMatrix*vec4(horizontal.x,wave.x*swellAtRange(range)+.025+rise,horizontal.y,1.);
        gl_Position=projectionMatrix*eye;
        float diameter=mix(.013+.026*random1(burst+5.),.09+.19*age,dust);
        gl_PointSize=clamp(.5*screenHeight*projectionMatrix[1][1]*diameter/max(.1,-eye.z),1.,40.);
        mist=vec3(opacity*mix(.79,.25,dust),random1(burst+3.),dust);
      }`,
    fragmentShader:`
      uniform sampler2D foamMap,atlas;uniform vec3 foamColor;varying vec3 mist;
      void main(){
        if(mist.x<.009)discard;
        vec2 xy=gl_PointCoord-.5;
        xy.y+=mist.z*(.31*xy.x+.08*sin(7.*xy.x+mist.y*9.));
        float falloff=1.-smoothstep(.08,1.,4.*dot(xy,xy));
        float grain=texture2D(foamMap,xy*.48+mist.y).r;
        float tile=floor(mist.y*3.99);
        float droplets=texture2D(atlas,(vec2(mod(tile,2.),floor(tile*.5))+.01+.98*gl_PointCoord)*.5).a;
        gl_FragColor=vec4(foamColor,falloff*mist.x*mix(1.,droplets*(.65+.35*grain),mist.z));
      }`,
  });
  const points=new THREE.Points(geometry,material);
  points.frustumCulled=false;points.renderOrder=.5;
  return {points,screenHeight};
}
