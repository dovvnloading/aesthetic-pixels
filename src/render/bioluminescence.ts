import {MathUtils,type Vector4} from 'three';

const spacing=215;

/** Keep the three visible stretches of ocean registered through origin changes.
 * The returned density drives the light reflected onto the board and rider. */
export function updatePlanktonPatches(patches:Vector4[],x:number,z:number,time:number){
  const along=-z+.78*time+7*Math.sin(.072*x-.043*time);
  const cell=Math.floor(along/spacing);
  if(!patches[1].y || Math.floor(patches[1].x/spacing)!==cell){
    for(let i=0;i<patches.length;i++){
      const index=cell+i-1,id=MathUtils.euclideanModulo(index,251);
      const seed=(id*(37*id+71)%251)/251;
      patches[i].set(index*spacing+53+80*seed,1/(35+15*((.31+seed*9.3)%1)),1/(27+12*seed),seed);
    }
  }
  const patch=patches[1];
  const axial=(along-patch.x)*patch.y;
  const cross=(x-8*Math.sin(.042*along+5*patch.w)-11*Math.sin(21*patch.w))*patch.z;
  return (1-MathUtils.smoothstep(axial*axial+cross*cross,.10,1))*(.78+.22*Math.cos(17*patch.w));
}

export const planktonGLSL = /* glsl */ `
uniform sampler2D planktonMap;
uniform float night;
uniform vec4 planktonPatches[3];

vec3 planktonEmission(vec2 p,float t,float churn,float fresh){
  if(night<.002 || max(churn,fresh)<.002)return vec3(0.);
  float along=-p.y+.78*t+7.*sin(.072*p.x-.043*t);
  float index=floor(along/${spacing}.)-floor(planktonPatches[0].x/${spacing}.);
  vec4 colony=planktonPatches[int(clamp(index,0.,2.))];
  float longAxis=(along-colony.x)*colony.y;
  float current=8.*sin(along*.042+colony.w*5.)+11.*sin(colony.w*21.);
  float shortAxis=(p.x-current)*colony.z;
  float density=(1.-smoothstep(.10,1.,longAxis*longAxis+shortAxis*shortAxis))*(.78+.22*cos(17.*colony.w));
  if(density<.002)return vec3(0.);

  vec2 eddy=vec2(sin(.62*p.y-.49*t),sin(.47*p.x+.38*t+.7*sin(.26*p.y)));
  vec2 flow=p+.37*eddy+vec2(.11,-.16)*t;
  vec3 cloud=texture2D(planktonMap,mat2(.78,-.63,.63,.78)*flow*vec2(.123,.089)).rgb;
  vec3 specks=texture2D(planktonMap,mat2(.41,.91,-.91,.41)*flow*.38+.13*eddy+.27).rgb;
  // Blue light scatters below the disturbed skin. Turquoise pinpoints
  // concentrate in fresh foam and in the short-lived vortices at the rails.
  float haze=churn*(.43+1.55*cloud.b)+.15*fresh;
  float flashes=(fresh+.34*churn)*(.19+2.14*cloud.g+2.53*specks.g);
  vec3 light=vec3(.006,.40,1.15)*haze+vec3(.13,1.94,1.40)*flashes;
  // Keep nearby colonies readable as the painted grains approach subpixel
  // size. Integrate the bright core over its pixel and fade it out offshore.
  vec2 grid=mat2(.82,.57,-.57,.82)*flow*3.2;
  vec2 footprint=fwidth(grid);
  float pixel=max(footprint.x,footprint.y);
  if(pixel<.34){
    vec3 h=fract(floor(grid).xyx*vec3(.1031,.1137,.1379));
    h+=dot(h,h.yzx+19.19);
    vec2 jitter=fract((h.xx+h.yz)*h.zy);
    float r=length(fract(grid)-(.19+.62*jitter));
    float radius=.035+.055*jitter.y;
    float core=1.-smoothstep(radius,radius+max(.012,pixel*.65),r);
    float glow=exp(-r*r/(.013+.014*jitter.y));
    float cluster=smoothstep(.76,.96,fract(6.7*jitter.x+jitter.y)+.30*cloud.b);
    float visibility=cluster*(1.-smoothstep(.12,.34,pixel))*(.73+.27*sin(1.3*t+12.*jitter.y));
    light+=(fresh+.42*churn)*visibility*(vec3(.42,2.9,2.4)*core+vec3(.012,.38,.84)*glow);
  }
  return 1.-exp(-night*density*light);
}
`;
