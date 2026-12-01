// Every spatial harmonic joins at the floating-origin seam. Long runs keep
// millimetre precision around the board while distance continues to grow.
export const OCEAN_TILE=2048;
const k=2*Math.PI/OCEAN_TILE;
export function coastLine(distance:number){
  const p=distance*k;
  return 1.8*Math.sin(5*p)+1.25*Math.sin(12*p+.7)+.55*Math.sin(27*p+.4);
}
function endlessCrest(distance:number,time:number,direction:number){
  const p=distance*k;
  return coastLine(distance)-direction*(5.1+.75*Math.sin(9*p+time*.19)+.38*Math.sin(20*p-time*.24));
}
export function endlessField(x:number,z:number,time:number,direction:number){
  const p=-z*k,crest=endlessCrest(-z,time,direction);
  const across=(x-crest)*direction,index=Math.floor((across+14)/28),lane=across-index*28;
  let face=lane,swell=2.28+.43*Math.sin(7*p-time*.15)+.24*Math.sin(19*p+time*.21);
  let lip=.52+.42*Math.sin(12*p-time*.29+.85*Math.sin(23*p));
  // Neighbouring sets travel on their own fronts. Their envelopes die out
  // at the original trough on either side of the lane.
  if(index!==0){
    face-=2.7*Math.sin(13*p+index*2.3-time*.23)+1.3*Math.sin(27*p-index*1.7+time*.28);
    swell*=.60+.32*Math.sin(11*p+index*3.9-time*.21);
    lip=.48+.43*Math.sin(16*p+index*2.1-time*.33);
  }
  const width=face<0?6.5:4.65;
  const energy=(swell/3)*Math.exp(-((face/13)**2));
  const chop=.052*Math.sin(x*.91+204*p-time*1.4)+.032*Math.sin(x*1.62-315*p+time*1.53);
  const edge=Math.max(0,Math.min(1,(14-Math.abs(lane))/3));
  const height=swell*(Math.exp(-((face/width)**2))-.14*Math.exp(-(((face-9)/4.8)**2)))*edge*edge*(3-2*edge)+chop;
  return {height,face,energy,breaking:lip};
}
export const ENDLESS_GLSL=`
const float coastK=6.28318530718/2048.;
float coastLine(float distance){
 float p=distance*coastK;
 return 1.8*sin(5.*p)+1.25*sin(12.*p+.7)+.55*sin(27.*p+.4);
}
float endlessCrest(float dist,float t,float d){
 float p=dist*coastK;return coastLine(dist)-d*(5.1+.75*sin(9.*p+t*.19)+.38*sin(20.*p-t*.24));
}
float laneOffset(float p,float t,float index){
 return index==0.?0.:2.7*sin(13.*p+index*2.3-t*.23)+1.3*sin(27.*p-index*1.7+t*.28);
}
vec4 endlessField(vec2 pos,float t,float d){
 float p=-pos.y*coastK,across=(pos.x-endlessCrest(-pos.y,t,d))*d;
 float index=floor((across+14.)/28.),lane=across-28.*index;
 float face=lane-laneOffset(p,t,index);
 float swell=2.28+.43*sin(7.*p-t*.15)+.24*sin(19.*p+t*.21);
 float lip=.52+.42*sin(12.*p-t*.29+.85*sin(23.*p));
 if(index!=0.){
   swell*=.60+.32*sin(11.*p+index*3.9-t*.21);
   lip=.48+.43*sin(16.*p+index*2.1-t*.33);
 }
 float width=face<0.?6.5:4.65;
 float chop=.052*sin(pos.x*.91+204.*p-t*1.4)+.032*sin(pos.x*1.62-315.*p+t*1.53);
 float h=swell*(exp(-face*face/(width*width))-.14*exp(-((face-9.)*(face-9.)/23.04)))*(1.-smoothstep(11.,14.,abs(lane)))+chop;
 return vec4(h,face,lip,swell/3.*exp(-face*face/169.));
}`;
