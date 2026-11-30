import * as THREE from 'three';
import { NEAR_WATER_STEP, WAVE_GLSL } from '../sim/waves.ts';
import type { Paintings } from './paint.ts';
import {coastlineTexture,distantSurfGLSL} from './distant-surf.ts';

export const coastMaskGLSL = /* glsl */ `
float coastEdge(float u) {
  return .449 + smoothstep(.48,.81,u)*.048 + smoothstep(.78,.92,u)*.045;
}
float seaCoverage(vec2 uv) {
  float shore=coastEdge(uv.x);
  return smoothstep(shore+.008,shore+.080,uv.y);
}`;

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

// The hull and the nearby water share a quarter-metre world lattice. Coarser
// rings keep the offshore surface within the original triangle budget.
function waterAxis(extent:number){
  const positive:number[]=[];
  for(let v=0;v<extent;){
    v+=v<8?NEAR_WATER_STEP:v<18?.5:v<34?1:2;
    positive.push(v);
  }
  return [...positive.map(v=>-v).reverse(),0,...positive];
}

export function createWater(art: Paintings) {
  const uniforms = {
    shoreline:{value:coastlineTexture(art.day.image)},surfReference:{value:art.day},
    endless:{value:0},courseOffset:{value:0},
    buoyPairs:{value:[new THREE.Vector4(),new THREE.Vector4()]},
    nextGate:{value:new THREE.Vector3()},
    night: {value:0}, coastA: { value: art.day }, coastB: { value: art.day }, lightMix: { value: 1 },
    frame: { value: new THREE.Vector4(1, 1, 0, 0) },
    surfaceMap: { value: art.seaLace }, viewport: { value: new THREE.Vector2() }, foamMap: { value: art.foamBreakup }, time: { value: 0 }, direction: { value: 1 },
    foamColor: { value: new THREE.Vector3(.94, .96, .87) },
    glassColor: { value: new THREE.Vector3(.14, .65, .65) },
    hull: {value:new THREE.Vector4()}, rider: { value: new THREE.Vector2() },
    heading: { value: new THREE.Vector2() }, study: { value: 0 },
  };
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, depthWrite: false, depthTest: false,
    vertexShader: `varying vec2 screen;
      void main(){screen=vec2(uv.x, 1.-uv.y);gl_Position=vec4(position.xy, .999, 1.);}`,
    fragmentShader: `${frameGLSL}
      ${distantSurfGLSL}
      varying vec2 screen;uniform float time,night;
      void main(){
        vec2 uv=artwork(screen);
        float sky=1.-smoothstep(.23,.42,uv.y);
        uv.x+=.0008*sin(time*.076+uv.y*9.)*sky*(1.-smoothstep(.55,.7,uv.x));
        vec3 col=coastalWater(uv,time);
        vec2 beacon=uv-vec2(.793,.154);
        float glow=exp(-dot(beacon,beacon)*2900.)*(.5+.5*cos(time*.85));
        col+=vec3(.17,.099,.028)*glow*night;
        gl_FragColor=vec4(col,1.);
      }`,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -2;
  const xGrid=waterAxis(120),zGrid=waterAxis(88);
  const geometry=new THREE.PlaneGeometry(1,1,xGrid.length-1,zGrid.length-1);
  const points=geometry.getAttribute('position');
  for(let z=0;z<zGrid.length;z++)for(let x=0;x<xGrid.length;x++)
    points.setXYZ(z*xGrid.length+x,xGrid[x],0,zGrid[z]);
  const water = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      uniform float time, direction;
      varying vec4 wave;
      varying vec3 world, baseProjection;
      varying float slope,acrossCourse;
      ${WAVE_GLSL}
      void main(){
        vec3 p = (modelMatrix * vec4(position,1.)).xyz;
        wave=waveInfo(p.xz,time,direction);
        acrossCourse=endless>.5?(p.x-endlessCrest(-p.z,time,direction))*direction:0.;
        vec2 stepAxis=endless>.5?vec2(direction*.14,0.):vec2(0.,.14);
        slope=(waveHeight(p.xz+stepAxis,time,direction)-wave.x)/.14;
        vec4 flatClip=projectionMatrix*viewMatrix*vec4(p,1.);
        baseProjection=vec3(flatClip.xy, flatClip.w);
        p.y = wave.x;
        world=p;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      ${frameGLSL}
      ${coastMaskGLSL}
      ${distantSurfGLSL}
      uniform sampler2D foamMap,surfaceMap;
      uniform vec2 viewport;
      uniform float time, direction, study,courseOffset,endless;
      uniform vec4 buoyPairs[2];
      uniform vec3 nextGate;
      uniform vec4 hull;
      uniform vec3 glassColor;
      uniform vec2 rider, heading;
      varying vec4 wave;
      varying vec3 world, baseProjection;
      varying float slope,acrossCourse;
      void main(){
        vec2 screen = vec2(.5,-.5)*baseProjection.xy/baseProjection.z+.5;
        vec2 raster=vec2(gl_FragCoord.x/viewport.x,1.-gl_FragCoord.y/viewport.y);
        vec2 viewUV=artwork(raster);
        vec2 flatUV=artwork(screen);
        vec2 p=world.xz+vec2(0.,courseOffset);
        float coast=coastEdge(flatUV.x);
        float sea=seaCoverage(flatUV);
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
        // A raised face projects over the sky. Sample farther down the
        // painted water there so one shoreline texel cannot stripe the lip.
        float raised=1.-smoothstep(coast+.018,coast+.080,uv.y);
        uv.y=mix(uv.y,clamp(flatUV.y,coast+.058,.975),raised);
        uv.y=min(uv.y,.987);
        vec3 color=coastalWater(uv,time);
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
        float faceDistance=endless>.5?acrossCourse-28.*floor((acrossCourse+14.)/28.):wave.y;
        float lip=faceDistance-turbulence;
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
        // Only wetted rails displace water. The aft wash breaks up in world
        // space while the board pulls away from the spray left on its old track.
        vec2 rel=world.xz-rider,axis=heading;
        float along=dot(rel,axis),across=dot(rel,vec2(axis.y,-axis.x));
        float t=clamp((along+1.40)/3.08,0.,1.);
        float beam=.312*pow(max(0.,4.*t*(1.-t)),.47)*(1.+.07*(t-.5));
        float rocker=.102*pow(max(0.,along/1.68),3.2)+.047*pow(max(0.,-along/1.4),3.5);
        float immersed=world.y-(hull.x+along*hull.y+across*hull.z+rocker);
        float wet=smoothstep(-.045,.025,immersed);
        float speed=smoothstep(.25,5.5,hull.w);
        float ends=smoothstep(-1.46,-1.15,along)*(1.-smoothstep(1.42,1.70,along));
        float edge=abs(across)-beam;
        float washWidth=.035+.085*speed;
        float washEdge=exp(-pow((edge-.015)/washWidth,2.))*ends*wet;
        float shadow=exp(-across*across/.14-along*along/1.3);
        color*=1.-.16*shadow;
        color=mix(color,foamColor,washEdge*(.065+.70*speed)*(.30+.70*lace.b));
        if(endless>.5){
          float inside=smoothstep(nextGate.x,nextGate.x+.36,world.x)*(1.-smoothstep(nextGate.y-.36,nextGate.y,world.x));
          float band=1.-smoothstep(.045,.19,abs(world.z-nextGate.z+.08*sin(world.x*4.+time)));
          color=mix(color,mix(foamColor,vec3(1.,.88,.57),.38),inside*band*(.15+.53*lace.g));
          for(int j=0;j<2;j++){
            vec4 pair=buoyPairs[j];
            float radius=min(length(world.xz-pair.xy),length(world.xz-pair.zw));
            color*=1.-.22*exp(-radius*radius/.20);
            float contact=(radius-.29)/.09,ring=(radius-.48-.055*sin(time*2.+float(j)))/.047;
            float waterline=exp(-contact*contact),ripple=exp(-ring*ring);
            color=mix(color,foamColor,(.46*waterline+.26*ripple)*(.52+.48*lace.g));
          }
        }
        if(study>.5 && study<1.5) color=mix(color,color*vec3(.72,.95,1.13),.75);
        if(study>1.5) color=mix(color,color*vec3(1.08,.92,.90)+vec3(.025,.012,.04),.85);
        gl_FragColor=vec4(color,sea);
      }`,
  }));
  water.frustumCulled = false;
  water.renderOrder = -1;
  return { backdrop, water, uniforms };
}
