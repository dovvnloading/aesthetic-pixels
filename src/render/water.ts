import * as THREE from 'three';
import { NEAR_WATER_STEP, WAVE_GLSL } from '../sim/waves.ts';
import type { Paintings } from './paint.ts';
import {coastlineTexture,distantSurfGLSL} from './distant-surf.ts';
import {surfaceLightGLSL} from './surface-light.ts';
import {planktonGLSL} from './bioluminescence.ts';

export const coastMaskGLSL = /* glsl */ `
uniform sampler2D shoreline;
float seaCoverage(vec2 uv) {
  float shore=(390.+255.*texture2D(shoreline,vec2(uv.x,.5)).b)/941.;
  return smoothstep(shore+.009,shore+.080,uv.y);
}`;

const farSwellStart=46,farSwellEnd=116;
export const swellAtRange=(distance:number)=>1-THREE.MathUtils.smoothstep(distance,farSwellStart,farSwellEnd);
export const seaDistanceGLSL = `
float swellAtRange(float range){return 1.-smoothstep(${farSwellStart}.,${farSwellEnd}.,range);}
`;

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
// rings carry the surface into the offshore breakers before the mesh ends.
function waterAxis(extent:number){
  const positive:number[]=[];
  for(let v=0;v<extent;){
    v+=v<8?NEAR_WATER_STEP:v<18?.5:v<34?1:v<70?2:6;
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
    surfaceMap: { value: art.seaLace }, foamMap: { value: art.foamBreakup }, windRipples:{value:art.windRipples},reefBed:{value:art.reefBed},
    breakerFoam:{value:art.breakerFoam},spillingCrest:{value:art.spillingCrest},crestPlumes:{value:art.crestPlumes},
    waveGlass:{value:art.waveGlass},crossSea:{value:art.crossSea},planktonMap:{value:art.plankton},
    planktonPatches:{value:[new THREE.Vector4(),new THREE.Vector4(),new THREE.Vector4()]},
    time: { value: 0 }, direction: { value: 1 },
    foamColor: { value: new THREE.Vector3(.94, .96, .87) },
    glassColor: { value: new THREE.Vector3(.14, .65, .65) },
    deepColor:{value:new THREE.Vector3(.035,.32,.39)},glintColor:{value:new THREE.Vector3(2.5,1.8,1.05)},
    waterLight:{value:new THREE.Vector3(-.4,.4,-.82).normalize()},skyFrame:{value:new THREE.Vector4()},
    riderReflection:{value:null as THREE.Texture|null},reflectionProjection:{value:new THREE.Matrix4()},reflectionPlane:{value:new THREE.Vector4()},
    bowLoad: {value:0}, hull: {value:new THREE.Vector4()}, rider: { value: new THREE.Vector2() },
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
  const xGrid=waterAxis(136),zGrid=waterAxis(136);
  const geometry=new THREE.PlaneGeometry(1,1,xGrid.length-1,zGrid.length-1);
  const points=geometry.getAttribute('position');
  for(let z=0;z<zGrid.length;z++)for(let x=0;x<xGrid.length;x++)
    points.setXYZ(z*xGrid.length+x,xGrid[x],0,zGrid[z]);
  const water = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      uniform float time, direction;uniform vec3 waterLight;
      varying vec4 wave;
      varying vec3 world, baseProjection;
      varying vec2 gradient,crossing;
      varying float acrossCourse,sunlit;
      ${WAVE_GLSL}
      ${seaDistanceGLSL}
      void main(){
        vec3 p = (modelMatrix * vec4(position,1.)).xyz;
        wave=waveInfo(p.xz,time,direction);
        float raw=p.z-reefCrest(p.x*direction,time,0.);
        acrossCourse=endless>.5?swellPhase(p.xz,time,direction)/swellK:wave.y+52.*floor(raw/52.+.5);
        float lon=-p.z*coastK,offshore=(p.x-coastLine(-p.z))*direction;
        crossing=vec2(crossSwellPhase(lon,offshore,time),spillEdge(lon,offshore,time,wave.z));
        float distanceFade=swellAtRange(length(p.xz-cameraPosition.xz));
        float blocker=waveHeight(p.xz+waterLight.xz*4.6,time,direction);
        sunlit=mix(1.,smoothstep(-.32,.48,wave.x+4.6*waterLight.y-blocker),distanceFade);
        gradient=(vec2(waveHeight(p.xz+vec2(.14,0.),time,direction),
                       waveHeight(p.xz+vec2(0.,.14),time,direction))-wave.x)*distanceFade/.14;
        vec4 flatClip=projectionMatrix*viewMatrix*vec4(p,1.);
        baseProjection=vec3(flatClip.xy, flatClip.w);
        p.y = wave.x*distanceFade;
        world=p;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      ${frameGLSL}
      ${coastMaskGLSL}
      ${surfaceLightGLSL}
      ${planktonGLSL}
      uniform sampler2D foamMap,surfaceMap,breakerFoam,spillingCrest;
      uniform float time, direction, study,courseOffset,endless;
      uniform vec4 buoyPairs[2];
      uniform vec3 nextGate;
      uniform float bowLoad;
      uniform vec4 hull;
      uniform vec3 foamColor;
      uniform vec2 rider, heading;
      varying vec4 wave;
      varying vec3 world, baseProjection;
      varying vec2 gradient,crossing;
      varying float acrossCourse,sunlit;
      void main(){
        vec2 screen = vec2(.5,-.5)*baseProjection.xy/baseProjection.z+.5;
        vec2 flatUV=artwork(screen);
        vec2 p=world.xz+vec2(0.,courseOffset);
        float range=length(world.xz-cameraPosition.xz);
        float sea=seaCoverage(flatUV)*(1.-smoothstep(76.,116.,range));
        if(sea<.003)discard;
        vec3 color=waterRadiance(world,p,gradient,wave.w,range,time,rider,sunlit);

        // Foam moves with the crest, spills down its face and separates into
        // smaller films. Resolve the wave index per pixel across the trough.
        float spacing=endless>.5?32.:52.;
        float face=acrossCourse-spacing*floor(acrossCourse/spacing+.5);
        float alongCrest=endless>.5?p.y:p.x*direction;
        vec2 foamUV=vec2(alongCrest,face)*vec2(.096,.135)+vec2(time*.031,-time*.145);
        vec3 broad=texture2D(foamMap,vec2(alongCrest*.043-time*.015,face*.061-time*.035)).rgb;
        vec3 lace=texture2D(foamMap,foamUV+.19*broad.r).rgb;
        float turbulence, freshFoam;
        if(endless>.5){
          // Fresh water spills down the leading face. A crest outruns the
          // older films, which stretch out and drain on its trailing side.
          float compression=wave.z;
          float burst=clamp(compression+.25*(broad.r-.49),0.,1.);
          float front=face-.47*crossing.y-.72*(broad.r-.45)-.19*sin(alongCrest*1.12-time*1.31);
          float width=3.8+5.2*burst;
          float shear=.019*sin(alongCrest*.91+time*.72)+.039*(lace.g-.48);
          vec2 foamCoord=vec2(.069*(alongCrest+.58*time)+.078*broad.g,.399+front/width+shear);
          float comb=texture2D(spillingCrest,foamCoord).r;
          float previous=texture2D(spillingCrest,vec2(foamCoord.x*.79-.23+.016*time,
            .47-(front+2.4+1.2*broad.g)/(width*1.65))).r;
          float older=smoothstep(.3,3.7,-front)*(1.-smoothstep(6.,12.,-front));
          vec3 bubbles=texture2D(breakerFoam,vec2(alongCrest*.235-time*.039,front*.25-time*.19)+.16*broad.rg).rgb;
          float cap=smoothstep(.085,.78,comb)*smoothstep(.06,.80,burst);
          float residue=texture2D(surfaceMap,p*.145+vec2(-.024,.018)*time+.11*broad.rg).r;
          float remnants=previous*older*(.08+.55*burst)*(.42+.76*residue);
          float crossFace=(crossing.x-6.2831853*floor(crossing.x/6.2831853+.5))/.31;
          float second=0.;
          if(abs(crossFace)<3.8){
            float opportunity=smoothstep(.46,.89,broad.r+.24*compression)*smoothstep(.25,3.5,abs(face));
            vec2 secondaryUV=vec2(.113*dot(p,vec2(.75,-.66))-.024*time+.13*lace.g,.397+crossFace/4.2);
            second=texture2D(spillingCrest,secondaryUV).r*opportunity*.62;
          }
          float foam=clamp(cap*(.80+.27*bubbles.g)+remnants+second,0.,.985);
          float backlit=exp(-front*front/8.2)*(.22+.78*compression);
          float cells=texture2D(waveGlass,vec2(alongCrest*.081+.017*time,front*.15-.047*time)+.12*broad.rg).g;
          color=mix(color,glassColor*(.99+.39*cells),backlit*(.09+.14*cells));
          vec3 shadowFoam=mix(deepColor,foamColor,.61);
          vec3 chalk=mix(shadowFoam,foamColor,.25+.71*bubbles.g)*(.94+.06*sunlit);
          // Light catches the seaward edge of coarse bubbles and falls
          // away inside the little cavities between them.
          vec2 toSun=vec2(waterLight.z*.006,waterLight.x*direction*.012);
          float relief=comb-texture2D(spillingCrest,foamCoord+toSun).r;
          chalk=mix(chalk,foamColor,clamp(.12+1.18*relief+.21*bubbles.r,0.,.86));
          chalk*=1.-.18*max(0.,-relief);
          float aeration=exp(-(front-1.0)*(front-1.0)/(1.6+3.*burst))*burst*(.21+.27*bubbles.g);
          color=mix(color,mix(glassColor,foamColor,.33),aeration);
          color=mix(color,chalk,foam);
          turbulence=backlit*(.64+.53*cells)+.49*remnants+.29*second;
          freshFoam=cap*(.45+.80*bubbles.g)+.42*remnants+.62*second;
        }else{
          float film=texture2D(surfaceMap,foamUV*1.65+vec2(.26*broad.r,.14*lace.g)).r;
          float lip=face-(broad.r-.49)*1.85;
          float activity=smoothstep(.12,.82,wave.z+.32*(broad.r-.46))*wave.w;
          float froth=exp(-lip*lip/1.25)*activity;
          float spill=smoothstep(-4.8,-.35,lip)*(1.-smoothstep(.5,3.7,lip))*activity;
          float laceMask=smoothstep(.21,.75,film);
          float air=froth*(.39+.61*lace.r)+spill*(.22*lace.r+.78*laceMask);
          float lines=laceMask*wave.w*(.27*activity+.07)*exp(-abs(lip)*.18);
          vec3 aerated=mix(glassColor,foamColor,.32);
          color=mix(color,aerated,spill*.28);
          color=mix(color,foamColor*(.81+.10*lace.r+.09*sunlit),clamp(air+lines,0.,.96));
          turbulence=exp(-lip*lip/11.)*activity+.41*spill;
          freshFoam=air+.57*lines;
        }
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
        float washWidth=.018+.040*speed+.018*lace.r;
        float railDistance=(edge-.007)/washWidth;
        float washEdge=exp(-railDistance*railDistance)*ends*wet;
        float shadow=exp(-across*across/.14-along*along/1.3);
        color*=1.-.24*shadow;
        color=mix(color,foamColor,washEdge*(.055+.52*speed)*(.24+.76*smoothstep(.32,.72,lace.r)));
        if(bowLoad>.015){
          float bow=smoothstep(.32,1.14,along)*(1.-smoothstep(1.55,1.76,along));
          float flare=max(0.,1.60-along)*(.16+.26*bowLoad);
          float ribbon=(edge-flare)/(.035+.13*bowLoad);
          float froth=exp(-ribbon*ribbon)*bow*bowLoad*(.38+.62*lace.g);
          color=mix(color,foamColor,froth);
          freshFoam+=froth;
        }
        float railHalo=edge/(.09+.12*speed);
        turbulence+=speed*ends*wet*exp(-railHalo*railHalo);
        freshFoam+=1.30*speed*washEdge;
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
            turbulence+=.17*ripple;
            freshFoam+=.25*waterline;
          }
        }
        color+=(1.-color)*planktonEmission(p,time,turbulence,freshFoam);
        if(study>.5 && study<1.5) color=mix(color,color*vec3(.72,.95,1.13),.75);
        if(study>1.5) color=mix(color,color*vec3(1.08,.92,.90)+vec3(.025,.012,.04),.85);
        gl_FragColor=vec4(color,sea);
      }`,
  }));
  water.frustumCulled = false;
  water.renderOrder = -1;
  return { backdrop, water, uniforms };
}
