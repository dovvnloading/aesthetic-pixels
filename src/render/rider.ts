import * as THREE from 'three';
import { WAVE_GLSL } from '../sim/waves.ts';
import type { SurfState } from '../sim/surf.ts';
import type { Paintings } from './paint.ts';

/** The painted rig lies along the board's actual heading in world space.
 * Its waterline is a strip of vertices sampled on the same reef as the ocean. */
export function createRider(art: Paintings) {
  const uniforms = {
    portrait: { value: art.rest }, origin: { value: new THREE.Vector2() },
    heading: { value: new THREE.Vector2(0, 1) }, time: { value: 0 },
    mode: { value: 0 }, bank: { value: 0 }, stance: { value: 1 },
    direction: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) },
  };
  const geometry = new THREE.PlaneGeometry(1, 1, 30, 26);
  function layer(reflection: boolean) {
    const material = new THREE.ShaderMaterial({
      uniforms, transparent: true, side: THREE.DoubleSide, forceSinglePass: true,
      depthTest: false, depthWrite: false,
      defines: { REFLECTION: Number(reflection) },
      vertexShader: `
        uniform float time,mode,bank,stance,direction;
        uniform vec2 origin,heading;
        varying vec2 tex;
        ${WAVE_GLSL}
        void main(){
          tex=vec2(uv.x,1.-uv.y);
          float resting=1.-step(.1,mode);
          float deck=mix(.595+.35*tex.x,.61+.24*tex.x,resting);
          float up=deck-tex.y;
          float skin=smoothstep(.06,.28,up);
          float stroke=sin(time*6.2);
          float paddle=1.-step(.1,abs(mode-1.));
          float reach=paddle*skin*(1.-smoothstep(.02,.57,tex.x));
          float along=(.5-tex.x)*3.3;
          along+=.23*reach*stroke + skin*(.035*sin(time*1.7)+bank*.32);
          vec2 lateral=vec2(heading.y,-heading.x);
          float rail=clamp(up,-.15,.15);
          vec2 p=origin+heading*along+lateral*(skin*bank*.36);
          float water=waveHeight(p,time,direction);
          float centre=waveHeight(origin,time,direction);
          float rise=up*1.71+max(0.,up-.10)*.9*stance;
          rise*=mix(1.,.76,resting);
          rise+=skin*(.018*sin(time*2.1)+paddle*.035*stroke);
          rise+=rail*bank*.31;
          float y=mix(water,centre,skin*.77)+.035+rise;
          #if REFLECTION == 1
            y=water-.06-rise*.42;
            p.x+=sin(tex.y*38.+time*2.5)*.035;
          #endif
          vec4 viewPosition=viewMatrix*vec4(p.x,y,p.y,1.);
          // A board heading straight at the lens still needs a readable seated silhouette.
          float breadth=(viewMatrix*vec4(heading.x,0.,heading.y,0.)).x;
          float visible=direction*max(abs(breadth),.80);
          viewPosition.x+=(visible-breadth)*along*resting;
          gl_Position=projectionMatrix*viewPosition;
        }`,
      fragmentShader: `
        uniform sampler2D portrait; uniform vec3 tint;
        varying vec2 tex;
        void main(){
          vec4 c=texture2D(portrait,tex);
          if(c.a<.06) discard;
          #if REFLECTION == 1
            gl_FragColor=vec4(mix(c.rgb,vec3(.07,.29,.29),.68),c.a*.12);
          #else
            gl_FragColor=vec4(c.rgb*tint,c.a);
          #endif
        }`,
    });
    const mesh=new THREE.Mesh(geometry,material);
    mesh.frustumCulled=false;
    mesh.renderOrder=reflection?1:2;
    return mesh;
  }
  const rider=layer(false), reflection=layer(true);
  function update(s: SurfState) {
    const riding=['ride','popup','kickout'].includes(s.mode);
    const paddling=['paddle','approach','catch'].includes(s.mode);
    uniforms.portrait.value=riding?art.carve:paddling?art.paddle:art.rest;
    uniforms.mode.value=riding?2:paddling?1:0;
    uniforms.origin.value.set(s.x,s.z);
    uniforms.heading.value.set(Math.sin(s.yaw),Math.cos(s.yaw));
    uniforms.time.value=s.time;
    uniforms.direction.value=s.breakDirection;
    uniforms.bank.value=s.bank;
    const pop=s.mode==='popup'?Math.min(1,.34+s.modeTime*.88):1;
    uniforms.stance.value=pop*(1-.18*Math.abs(s.bank));
  }
  return { rider, reflection, uniforms, update };
}