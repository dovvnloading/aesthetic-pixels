import * as THREE from 'three';
import { REEF, WAVE, WAVE_GLSL } from '../sim/waves.ts';
import type { SurfState } from '../sim/surf.ts';
import type { Paintings } from './paint.ts';
import { coastMaskGLSL, seaDistanceGLSL, type createWater } from './water.ts';

/** A rolling sheet curls over the wave wherever the reef lip begins to peel. */
export function createWhitewater(art:Paintings,{frame,shoreline}:Pick<ReturnType<typeof createWater>['uniforms'],'frame'|'shoreline'>) {
  const geometry=new THREE.PlaneGeometry(1,1,500,14);
  const sheets=[-1,0,1].map(()=>{
    const material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
      uniforms:{time:{value:0},direction:{value:1},index:{value:0},endless:{value:0},originZ:{value:0},courseOffset:{value:0},lace:{value:art.seaLace},foam:{value:art.foamBreakup},frame,shoreline,
        color:{value:new THREE.Vector3(.94,.96,.89)}},
      vertexShader:`
        ${WAVE_GLSL}
        ${seaDistanceGLSL}
        uniform float time,direction,index,originZ,courseOffset;
        varying vec2 brushUV;varying vec3 baseProjection;varying float amount,edge,crestU;
        void main(){
          float x=mix(-42.,${REEF.shoulderEnd}.,uv.x)*direction;
          float u=endless>.5?originZ+mix(-110.,22.,uv.x):x*direction;
          float crest=reefCrest(u,time,index);
          vec2 peak=endless>.5?vec2(endlessCrest(-u,time,direction)+(index*28.+laneOffset(-u*coastK,time,index))*direction,u):vec2(x,crest);
          vec4 w=waveInfo(peak,time,direction);
          float swell=w.w,br=w.z;
          float brushAlong=u+courseOffset;
          float chop=.30*sin(brushAlong*.65+time*.7)+.19*sin(brushAlong*1.32-time*.35)+.07*sin(brushAlong*2.32);
          float reach=(.58+br*2.75)*(.79+.21*sin(brushAlong*.7+time*.56));
          float q=uv.y, arc=q*3.14159;
          float z=crest+chop+q*reach-.45;
          if(endless>.5){z=u;x=peak.x+direction*(chop+q*reach-.45);}
          float lift=(.022+.065*br)*(sin(arc)+.22*sin(arc*2.))*swell;
          float range=length(vec2(x,z)-cameraPosition.xz),fade=swellAtRange(range);
          float y=(waveHeight(vec2(x,z),time,direction)+.012+lift)*fade;
          brushUV=vec2(brushAlong*.13+time*.032,q*.79-time*.18);
          amount=br*swell*fade;
          edge=q;crestU=brushAlong;
          vec4 flatClip=projectionMatrix*viewMatrix*vec4(x,0.,z,1.);
          baseProjection=vec3(flatClip.xy,flatClip.w);
          gl_Position=projectionMatrix*viewMatrix*vec4(x,y,z,1.);
        }`,
      fragmentShader:`${coastMaskGLSL}
        uniform sampler2D lace,foam;uniform vec3 color;uniform float time;uniform vec4 frame;
        varying vec2 brushUV;varying vec3 baseProjection;varying float amount,edge,crestU;
        void main(){
          float grain=texture2D(foam,brushUV*.63).r;
          vec3 tex=texture2D(lace,brushUV+vec2(.15*grain,.24*grain)).rgb;
          float teeth=.10*sin(crestU*1.7+time*.8)+.06*sin(crestU*3.1);
          float core=1.-smoothstep(.24,.76,edge+teeth);
          float holes=smoothstep(.15,.85,tex.r);
          float fade=smoothstep(0.,.08,edge)*(1.-smoothstep(.83,1.,edge));
          vec2 flatScreen=vec2(.5,-.5)*baseProjection.xy/baseProjection.z+.5;
          float water=seaCoverage(flatScreen*frame.xy+frame.zw);
          float peel=.71+.29*sin(crestU*.73-time*.60+3.4*grain);
          float a=amount*water*fade*peel*(core*(.19+.53*grain)+holes*.89);
          if(a<.018)discard;
          vec3 light=color*(.84+.16*grain);
          gl_FragColor=vec4(light,min(.94,a));
        }`,
    });
    const m=new THREE.Mesh(geometry,material);m.frustumCulled=false;m.renderOrder=0;
    return m;
  });
  function update(s:SurfState,color:THREE.Vector3) {
    const index=Math.round((s.z-WAVE.origin-s.time*WAVE.speed)/WAVE.spacing);
    sheets.forEach((m,i)=>{
      const u=m.material.uniforms;
      u.time.value=s.time;u.direction.value=s.breakDirection;u.index.value=(s.endless?0:index)+i-1;
      u.endless.value=Number(!!s.endless);u.originZ.value=Math.floor(s.z/2)*2;
      u.courseOffset.value=s.endless?-s.rideDistance-s.z:0;
      u.color.value.copy(color);
    });
  }
  return {sheets,update};
}
