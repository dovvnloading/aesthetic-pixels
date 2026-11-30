import * as THREE from 'three';
import { WAVE_GLSL } from '../sim/waves.ts';
import type { Paintings } from './paint.ts';

const frameGLSL = /* glsl */ `
uniform sampler2D coastA, coastB;
uniform float lightMix;
uniform vec4 frame;
vec2 artwork(vec2 screen) { return screen * frame.xy + frame.zw; }
vec3 paint(vec2 uv) {
  uv = clamp(uv, .001, .999);
  return mix(texture2D(coastA, uv).rgb, texture2D(coastB, uv).rgb, lightMix);
}
`;

export function createWater(art: Paintings) {
  const uniforms = {
    night: {value:0}, coastA: { value: art.day }, coastB: { value: art.day }, lightMix: { value: 1 },
    frame: { value: new THREE.Vector4(1, 1, 0, 0) },
    surfaceMap: { value: art.seaLace }, viewport: { value: new THREE.Vector2() }, foamMap: { value: art.foamBreakup }, time: { value: 0 }, direction: { value: 1 },
    foamColor: { value: new THREE.Vector3(.94, .96, .87) },
    glassColor: { value: new THREE.Vector3(.14, .65, .65) },
    strength: { value: 1 }, rider: { value: new THREE.Vector2() },
    heading: { value: new THREE.Vector2() }, study: { value: 0 },
  };
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, depthWrite: false, depthTest: false,
    vertexShader: `varying vec2 screen;
      void main(){screen=vec2(uv.x, 1.-uv.y);gl_Position=vec4(position.xy, .999, 1.);}`,
    fragmentShader: `${frameGLSL}
      varying vec2 screen;uniform float time,night;
      void main(){
        vec2 uv=artwork(screen);
        float sky=1.-smoothstep(.23,.42,uv.y);
        uv.x+=.0008*sin(time*.076+uv.y*9.)*sky*(1.-smoothstep(.55,.7,uv.x));
        vec3 col=paint(uv);
        vec2 beacon=uv-vec2(.793,.154);
        float glow=exp(-dot(beacon,beacon)*2900.)*(.5+.5*cos(time*.85));
        col+=vec3(.17,.099,.028)*glow*night;
        gl_FragColor=vec4(col,1.);
      }`,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -2;
  const geometry = new THREE.PlaneGeometry(240, 175, 240, 162);
  geometry.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      uniform float time, direction;
      varying vec4 wave;
      varying vec3 world, baseProjection;
      varying float slope;
      ${WAVE_GLSL}
      void main(){
        vec3 p = (modelMatrix * vec4(position,1.)).xyz;
        wave=waveInfo(p.xz,time,direction);
        slope=(waveHeight(p.xz+vec2(0.,.14),time,direction)-wave.x)/.14;
        vec4 flatClip=projectionMatrix*viewMatrix*vec4(p,1.);
        baseProjection=vec3(flatClip.xy, flatClip.w);
        p.y = wave.x;
        world=p;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      ${frameGLSL}
      uniform sampler2D foamMap, surfaceMap;
      uniform vec2 viewport;
      uniform float time, direction, strength, study;
      uniform vec3 foamColor, glassColor;
      uniform vec2 rider, heading;
      varying vec4 wave;
      varying vec3 world, baseProjection;
      varying float slope;
      void main(){
        vec2 screen = vec2(.5,-.5)*baseProjection.xy/baseProjection.z+.5;
        vec2 raster=vec2(gl_FragCoord.x/viewport.x,1.-gl_FragCoord.y/viewport.y);
        vec2 viewUV=artwork(raster);
        vec2 flatUV=artwork(screen);
        vec2 p=world.xz;
        float coast=.449 + smoothstep(.48,.81,flatUV.x)*.048 + smoothstep(.78,.92,flatUV.x)*.045;
        float sea=smoothstep(coast+.008,coast+.080,flatUV.y);
        // Only the offshore surface is displaced. Keep the exact shape of the shore.
        if(sea < .001) discard;
        float focus=smoothstep(.46,.79,flatUV.y);
        vec2 detailUV = p*vec2(.045,.072) + vec2(time*.014, -time*.031);
        vec3 lace=texture2D(foamMap,detailUV).rgb;
        vec3 broad=texture2D(foamMap,p*vec2(.014,.029)+vec2(.07,-time*.008)).rgb;
        vec2 drift=vec2(sin(p.y*.64+p.x*.23-time*.72)+.7*sin(p.x*1.34+time*.6),
                        sin(p.x*.52-p.y*.38+time*.58));
        vec2 uv=mix(viewUV,flatUV,.18)+focus*(drift*vec2(.0017,.0033)+(broad.gb-.5)*.014);
        uv.y += sin(p.y*.17-time*.68)*.006*focus;
        uv.y=clamp(uv.y,coast+.018,.987);
        vec3 color=paint(uv);
        vec2 flow=p*vec2(.052,.088)+vec2(time*.016,-time*.062);
        flow+=vec2(broad.g,broad.b)*.14;
        vec3 brush=texture2D(surfaceMap,flow).rgb;
        float thread=smoothstep(.13,.91,brush.r);
        float brushShade=brush.g-.61;
        float face=clamp(-slope*1.9,0.,1.);
        float height=clamp(wave.x/2.8,0.,1.);
        color*=1.+slope*.32;
        color*=1.+brushShade*.26*focus;
        // Diffuse transmission brightens the thin lip. Facing water stays deeper.
        float transmission=height*(.58+.36*clamp(broad.g,0.,1.));
        vec3 facePaint=glassColor*(.70+.42*height+.19*brushShade);
        color=mix(color,facePaint,transmission*.44);
        color=mix(color,glassColor,(.10*height+.26*face)*wave.w);
        color+=foamColor*(.046*height+.028*(lace.b-.5))*focus;
        // The turbulent band grows only behind the peeling part of the crest.
        float turbulence=(broad.g-.5)*2.9+(lace.b-.5)*.65;
        float lip=wave.y-turbulence;
        float br=wave.z*wave.w;
        float froth=exp(-((lip+.6)*(lip+.6))/1.96)*br;
        float wash=smoothstep(-10.,-1.,lip)*(1.-smoothstep(-1.,2.6,lip))*br;
        float network=smoothstep(.35,.74,lace.r+.42*(broad.b-.5));
        float white=clamp(froth*(.38+.62*lace.b)+wash*network*.86,0.,.95);
        float crestLine=exp(-abs(lip)*4.5)*smoothstep(.30,.66,broad.g)*wave.w;
        float lipCap=exp(-abs(lip)*2.75)*wave.w;
        float scallop=smoothstep(.22,.69,broad.g+lace.b*.17);
        float threadZone=wave.w*(.17+.31*exp(-abs(lip)*.18)+.40*br);
        float trailing=thread*threadZone*smoothstep(-1.5,1.8,lip);
        float lacing=thread*wash*.97+trailing+thread*.10*focus;
        color=mix(color,foamColor,clamp(white+crestLine*.38+lipCap*(.34+.47*scallop)+lacing,0.,.96));
        // Local rail wash, contact shadow and soft concentric ripples.
        vec2 rel=p-rider;
        vec2 axis=normalize(heading+vec2(.0001,0.));
        float along=dot(rel,axis), across=dot(rel,vec2(-axis.y,axis.x));
        float radius=length(vec2(along*.65,across*1.13));
        color*=1.-.25*exp(-radius*radius*2.);
        float ring=sin(radius*17.-time*3.8+.9*lace.b);
        color+=foamColor*max(0.,ring-.7)*.18*exp(-radius*.8)*smoothstep(.55,1.,radius);
        float rail=exp(-((abs(across)-.33)*(abs(across)-.33))/.0256)*exp(-along*along*.85);
        color=mix(color,foamColor,rail*(.2+.4*lace.b)*strength);
        if(study>.5 && study<1.5) color=mix(color,color*vec3(.72,.95,1.13),.75);
        if(study>1.5) color=mix(color,color*vec3(1.08,.92,.90)+vec3(.025,.012,.04),.85);
        gl_FragColor=vec4(color,sea);
      }`,
  }));
  water.frustumCulled = false;
  water.renderOrder = -1;
  return { backdrop, water, uniforms };
}