import * as THREE from 'three';
import { REEF, WAVE, WAVE_GLSL } from '../sim/waves.ts';
import type { SurfState } from '../sim/surf.ts';
import type { Paintings } from './paint.ts';
import { coastMaskGLSL } from './water.ts';

/** A rolling sheet curls over the wave wherever the reef lip begins to peel. */
export function createWhitewater(art:Paintings,frame:{value:THREE.Vector4}) {
  const geometry=new THREE.PlaneGeometry(1,1,500,14);
  const sheets=[-1,0,1].map(()=>{
    const material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
      uniforms:{time:{value:0},direction:{value:1},index:{value:0},lace:{value:art.seaLace},frame,
        color:{value:new THREE.Vector3(.94,.96,.89)}},
      vertexShader:`
        ${WAVE_GLSL}
        uniform float time,direction,index;
        varying vec2 brushUV;varying vec3 baseProjection;varying float amount,edge,crestU;
        void main(){
          float x=mix(-42.,${REEF.shoulderEnd}.,uv.x)*direction;
          float u=x*direction;
          float crest=reefCrest(u,time,index);
          vec4 w=waveInfo(vec2(x,crest),time,direction);
          float swell=w.w,br=w.z;
          float chop=.30*sin(u*.65+time*.7)+.19*sin(u*1.32-time*.35)+.07*sin(u*2.32);
          float reach=(.58+br*2.75)*(.79+.21*sin(u*.7+time*.56));
          float q=uv.y, arc=q*3.14159;
          float z=crest+chop+q*reach-.45;
          float lift=(.022+.065*br)*(sin(arc)+.22*sin(arc*2.))*swell;
          float y=waveHeight(vec2(x,z),time,direction)+.012+lift;
          brushUV=vec2(u*.084-time*.028,z*.15-time*.30+q*.17);
          amount=br*swell;
          edge=q;crestU=u;
          vec4 flatClip=projectionMatrix*viewMatrix*vec4(x,0.,z,1.);
          baseProjection=vec3(flatClip.xy,flatClip.w);
          gl_Position=projectionMatrix*viewMatrix*vec4(x,y,z,1.);
        }`,
      fragmentShader:`${coastMaskGLSL}
        uniform sampler2D lace;uniform vec3 color;uniform float time;uniform vec4 frame;
        varying vec2 brushUV;varying vec3 baseProjection;varying float amount,edge,crestU;
        void main(){
          vec3 tex=texture2D(lace,brushUV).rgb;
          float teeth=.10*sin(crestU*1.7+time*.8)+.06*sin(crestU*3.1);
          float core=1.-smoothstep(.24,.76,edge+teeth);
          float holes=smoothstep(.15,.85,tex.r);
          float fade=smoothstep(0.,.08,edge)*(1.-smoothstep(.83,1.,edge));
          vec2 flatScreen=vec2(.5,-.5)*baseProjection.xy/baseProjection.z+.5;
          float water=seaCoverage(flatScreen*frame.xy+frame.zw);
          float peel=.67+.33*sin(crestU*1.12-time*.60+1.6*tex.g);
          float a=amount*water*fade*peel*(core*(.06+.28*tex.g)+holes*.77);
          if(a<.018)discard;
          vec3 light=color*(.90+.1*tex.g);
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
      u.time.value=s.time;u.direction.value=s.breakDirection;u.index.value=index+i-1;
      u.color.value.copy(color);
    });
  }
  return {sheets,update};
}
