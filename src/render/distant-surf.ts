import {DataTexture,LinearFilter,RGBAFormat} from 'three';

// Water-side silhouette in the 1672 × 941 coastal paintings. Their shoreline
// registration is shared across daylight, sunset and moonlight.
const coast=[
  [0,424],[200,423],[470,421],[695,419],[851,418],
  [852,437],[864,440],[887,440],[908,439],[924,437],[961,438],
  [980,436],[1005,435],[1017,433],[1024,432],[1025,450],
  [1044,452],[1061,452],[1080,450],[1083,454],[1104,458],[1125,458],
  [1149,460],[1170,460],[1195,458],[1210,457],[1215,460],
  [1230,458],[1253,457],[1270,456],[1292,455],[1310,454],
  [1335,458],[1360,460],[1390,465],[1420,470],[1450,474],
  [1474,478],[1476,490],[1494,491],[1511,490],[1520,495],
  [1550,496],[1580,495],[1603,498],[1630,497],[1650,496],[1671,495],
];
// Across the offshore outcrop there is still visible water behind the rock.
const rockTop=[[0,510],[832,510],[841,441],[849,440],[859,438],[865,435],
  [870,433],[876,428],[881,428],[890,434],[897,435],[905,432],
  [912,428],[918,424],[923,419],[929,413],[943,403],[952,390],[1671,390]];

export function coastlineTexture(day:HTMLImageElement){
  const canvas=document.createElement('canvas');
  canvas.width=1672;canvas.height=122;
  const ctx=canvas.getContext('2d')!;
  ctx.drawImage(day,0,400,1672,122,0,0,1672,122);
  const row=ctx.getImageData(0,0,1672,122).data;
  const pixels=new Uint8Array(canvas.width*4);
  let segment=0,topSegment=0;
  for(let x=0;x<canvas.width;x++){
    while(segment<coast.length-2 && x>coast[segment+1][0])segment++;
    const [a,y]=coast[segment],[b,z]=coast[segment+1];
    let edge=y+(z-y)*(x-a)/(b-a);
    if(x>=850){
      // Refine the outline against the actual rock and sand pixels. Warm
      // isolated flecks lower in the water are reflections.
      let solid=0;
      for(let py=Math.min(515,Math.ceil(edge)+14);py>=edge-14;py--){
        const i=((py-400)*1672+x)*4,r=row[i],g=row[i+1],b=row[i+2];
        const land=r>g+10 && r>b+12 || r<149 && g<r+7 && b<r+28;
        solid=land?solid+1:0;
        if(solid===3){edge=py+3;break}
      }
    }
    while(topSegment<rockTop.length-2 && x>rockTop[topSegment+1][0])topSegment++;
    const [left,top]=rockTop[topSegment],[right,next]=rockTop[topSegment+1];
    pixels[x*4]=Math.round(edge-390);
    pixels[x*4+1]=Math.round(top+(next-top)*(x-left)/(right-left)-390);
    pixels[x*4+3]=255;
  }
  // The distant wash uses the exact rock outline in R. The perspective
  // mesh dissolves over a wider coastal shelf in B as it rises over the bay.
  for(let x=0;x<canvas.width;x++){
    let sum=0,weight=0;
    for(let i=-80;i<=80;i+=4){
      const w=1-(i/82)**2;
      sum+=pixels[4*Math.max(0,Math.min(canvas.width-1,x+i))]*w;weight+=w;
    }
    pixels[4*x+2]=Math.round(sum/weight);
  }
  const texture=new DataTexture(pixels,canvas.width,1,RGBAFormat);
  texture.minFilter=texture.magFilter=LinearFilter;texture.needsUpdate=true;
  return texture;
}

// Perspective compresses the intervals between offshore swell lines. Each
// moving line has its own peeling, short-lived crests and trailing foam.
export const distantSurfGLSL=`
uniform sampler2D shoreline,surfReference,breakerFoam;
uniform vec3 foamColor;
float surfNoise(float x,float seed){
  float i=floor(x),f=fract(x);
  vec2 h=fract(sin(vec2(i,i+1.)*127.1+seed*311.7)*43758.5453);
  return mix(h.x,h.y,f*f*(3.-2.*f));
}
vec3 coastalWater(vec2 uv,float t){
  vec3 painted=paint(uv);
  if(uv.y<.437 || uv.y>.635)return painted;
  vec2 rock=390.+255.*texture2D(shoreline,vec2(uv.x,.5)).rg;
  float shore=rock.x;
  float horizon=424.-6.*smoothstep(0.,.51,uv.x);
  float depth=max(0.,uv.y*941.-horizon);
  if(uv.y*941.<horizon-1.)return painted;

  vec2 pixel=uv*vec2(1672.,941.);
  vec3 reference=texture2D(surfReference,uv).rgb;
  // Water also lies behind the little offshore rocks. Classify those gaps
  // from the daylight painting, which is registered with all three skies.
  float blue=smoothstep(.04,.13,reference.g-reference.r);
  float nearRock=smoothstep(838.,863.,pixel.x);
  float openSea=smoothstep(.0,2.8,depth);
  float localDepth=pixel.y-shore;
  float behind=1.-smoothstep(rock.y-1.4,rock.y+.1,pixel.y);
  float waterMask=mix(openSea,max(smoothstep(.0,4.,localDepth),openSea*max(blue,behind)),nearRock)
       *(1.-smoothstep(55.,108.,depth));
  // Small detached rock tips and their antialiased edges lie in front of
  // offshore water on both sides of the primary silhouette.
  float stone=smoothstep(.003,.025,reference.r-reference.g)
             *smoothstep(.015,.049,reference.r-reference.b)
             *(1.-smoothstep(.72,.87,reference.r));
  waterMask*=1.-stone*smoothstep(817.,835.,pixel.x)*(1.-smoothstep(14.,26.,localDepth));
  if(waterMask<=0.)return painted;
  float wake=sin(pixel.x*.038-t*.96+depth*.25);
  vec2 drift=vec2(2.4*sin(depth*.24+t*.77)+wake,.69*wake)/vec2(1672.,941.);
  vec3 water=paint(uv+drift*mix(smoothstep(1.,9.,depth),smoothstep(6.,16.,localDepth),nearRock));
  // Take clean pigment from below this column's breakers. Keeping the x
  // coordinate preserves reflection paths and the changing colour of the bay.
  float reef=smoothstep(475.,555.,pixel.x)*(1.-smoothstep(820.,879.,pixel.x))
           *(1.-smoothstep(16.,29.,depth));
  float shoreFoam=smoothstep(818.,872.,pixel.x)*smoothstep(.48,.78,reference.r)
                  *(1.-smoothstep(8.,28.,localDepth));
  float erase=max(reef,shoreFoam);
  float cleanY=481.+71.*smoothstep(810.,1620.,pixel.x)+.52*depth+1.5*wake;
  vec2 cleanUV=vec2(uv.x+drift.x,cleanY/941.);
  vec3 under=.48*paint(cleanUV)+.28*paint(cleanUV+vec2(.0051,.0034))
             +.24*paint(cleanUV-vec2(.0063,.0026));
  water=mix(water,under,erase);
  // Sparse opposing sets of painted crests. The lane recedes in perspective,
  // while each crest peels, spreads and spends itself at a different time.
  float froth=0.,greenFace=0.;
  for(int i=0;i<4;i++){
    float lane=float(i);
    float spacing=95.+lane*38.;
    float track=pixel.x/spacing+lane*.413;
    float cell=floor(track),u=fract(track);
    float seed=surfNoise(cell,lane+51.);
    float cycle=t/(5.8+4.2*seed)+surfNoise(cell,lane+12.);
    float age=fract(cycle);
    seed=surfNoise(cell,lane+52.+floor(cycle)*4.);
    float life=smoothstep(.01,.29,age)*(1.-smoothstep(.61,.98,age));
    float center=.30+.15*seed+.23*age;
    float extent=(.32+.24*seed)*(.55+.75*age);
    float along=(u-center)/extent+.5;
    float bend=sin(4.3*along+2.7*seed+age)+.28*sin(11.6*along+3.7*age);
    float level=3.+lane*lane*2.5+5.*seed+age*(4.+lane*1.8)+(.55+.36*lane)*bend;
    float scale=(.48+lane*.20)*(.50+life*.50);
    float v=(depth-level)/scale;
    if(along<=0. || along>=1. || v< -7. || v>8.)continue;
    // Sample actual brush shapes from the GPT-painted offshore reef. The
    // colour comes from the active lighting; only crest coverage is sampled.
    float brushIndex=floor(seed*2.99);
    float sx=mix(brushIndex<1.?627.:brushIndex<2.?706.:781.,brushIndex<1.?700.:brushIndex<2.?780.:831.,along);
    float sy=(brushIndex<1.?425.:brushIndex<2.?427.:429.)+v+.9*sin(along*7.+age*5.);
    vec3 brush=texture2D(surfReference,vec2(sx,sy)/vec2(1672.,941.)).rgb;
    float ink=smoothstep(.43,.85,brush.r)*smoothstep(-6.,-2.8,v)*(1.-smoothstep(3.5,7.,v));
    float edge=smoothstep(0.,.20,along)*(1.-smoothstep(.73,1.,along));
    vec3 air=texture2D(breakerFoam,vec2(along*1.77+.31*seed-.088*t,v*.107-.14*t)).rgb;
    float peel=smoothstep(-.28,.25,.24+age*1.22-along);
    float comb=ink*(.63+.37*air.g);
    float cap=(1.-smoothstep(.18,1.72,abs(v+.31*bend)))*(.51+.46*air.r);
    float wash=smoothstep(.7,1.7,v)*(1.-smoothstep(2.0,6.3,v))*smoothstep(.39,.77,air.r);
    froth=max(froth,edge*life*peel*(max(comb,cap)+.42*wash));
    greenFace=max(greenFace,edge*life*(1.-smoothstep(.8,6.,abs(v-1.)))*(1.-comb));
  }
  float haze=mix(.50,.94,smoothstep(2.,19.,depth));
  // Smaller lines run in towards the rocks and break in the shallows.
  float washPhase=depth*.093+t*.21+.27*sin(pixel.x*.031+t*.44);
  float washLine=1.-smoothstep(.035,.19,abs(fract(washPhase+.5)-.5));
  float pockets=surfNoise(pixel.x*.028-t*.52,13.)*surfNoise(pixel.x*.082+t*.18,36.);
  float wash=washLine*smoothstep(.035,.55,pockets)*smoothstep(0.,2.4,localDepth)
             *(1.-smoothstep(7.,20.,localDepth))*smoothstep(842.,932.,pixel.x);
  froth=max(froth,wash*.77);
  water*=mix(vec3(1.),vec3(.74,.97,.93),greenFace*.78);
  vec3 distantFoam=mix(foamColor,paint(vec2(715.5,428.5)/vec2(1672.,941.)),.72);
  return mix(painted,mix(water,distantFoam,froth*haze),waterMask);
}`;
