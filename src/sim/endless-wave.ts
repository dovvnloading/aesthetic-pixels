export const OCEAN_TILE=2048;
export const SWELL_LENGTH=32;
const k=2*Math.PI/OCEAN_TILE,frequency=2*Math.PI/SWELL_LENGTH;
export function coastLine(distance:number){
  const p=distance*k;
  return 1.8*Math.sin(5*p)+1.25*Math.sin(12*p+.7)+.55*Math.sin(27*p+.4);
}
function smooth(lo:number,hi:number,x:number){
  const u=Math.max(0,Math.min(1,(x-lo)/(hi-lo)));
  return u*u*(3-2*u);
}
function arrival(p:number,t:number){
  return 1.54+11*p-.465*t+.52*Math.sin(13*p-.136*t)+.25*Math.sin(31*p+.17*t+.9);
}
function crossSea(p:number,x:number,t:number){
  const crossing=.205*x-76*p-.83*t+.39*Math.sin(12*p-.14*t);
  const set=.5+.5*Math.sin(.061*x+14*p-.18*t+.47*Math.sin(33*p));
  return (.32+.235*set)*Math.cos(crossing)
    +.145*Math.cos(-.411*x+73*p-1.06*t+.51*Math.sin(.12*x+.25*t))
    +.047*Math.sin(.96*x+197*p-1.63*t)+.028*Math.sin(-1.59*x+297*p-2.11*t);
}
/** Signed distance and compression are evaluated in the moving swell frame.
 * Horizontal particle motion steepens the leading face. Its Jacobian stays
 * positive, so the surface, the floating hull and the crest always agree. */
export function endlessField(x:number,z:number,t:number,d:number){
  const p=-z*k,across=(x-coastLine(-z))*d;
  const phase=frequency*across+arrival(p,t);
  const wrapped=phase-2*Math.PI*Math.floor(phase/(2*Math.PI)+.5);
  const face=wrapped/frequency;
  const group=.53+.28*Math.sin(9*p+.087*across-.171*t)+.19*Math.sin(25*p-.041*across+.123*t);
  const wind=.49+.29*Math.sin(24*p+.107*across-.39*t+1.1)
    +.24*Math.sin(53*p-.078*across+.235*t+.83*Math.sin(8*p-.16*t));
  const breaking=smooth(.29,.77,wind+.17*(group-.43));
  const amplitude=.73+.84*group,steep=.29+.29*breaking;
  const skew=.67;
  let u=wrapped+steep*(Math.sin(wrapped-skew)+Math.sin(skew));
  for(let i=0;i<2;i++)u-=(u-steep*(Math.sin(u-skew)+Math.sin(skew))-wrapped)/(1-steep*Math.cos(u-skew));
  const swell=amplitude*(Math.cos(u)+.105*Math.cos(2*u));
  const surging=.52+.48*Math.sin(72*p+.78*t+.09*across+.48*Math.sin(21*p-.31*t));
  const edge=.36+1.32*surging*breaking;
  const spill=.19*breaking*Math.exp(-((face-edge)**2)/.91)*(.78+.22*Math.sin(247*p-t*1.57));
  const height=.28+swell+crossSea(p,across,t)+spill;
  const energy=.44+.35*group+.24*(.5+.5*Math.cos(u));
  return {height,face,energy,breaking};
}
// Centre of each crest relative to the coast. Choose the lane number in the
// same unwrapped phase as the rider before following it along the point.
export function swellFront(z:number,t:number,d:number,lane:number){
  return coastLine(-z)+d*(2*Math.PI*lane-arrival(-z*k,t))/frequency;
}

export const ENDLESS_GLSL=`
const float coastK=6.28318530718/2048.;
const float swellK=6.28318530718/32.;
float coastLine(float dist){
 float p=dist*coastK;return 1.8*sin(5.*p)+1.25*sin(12.*p+.7)+.55*sin(27.*p+.4);
}
float swellArrival(float p,float t){
 return 1.54+11.*p-.465*t+.52*sin(13.*p-.136*t)+.25*sin(31.*p+.17*t+.9);
}
float swellPhase(vec2 pos,float t,float d){
 return swellK*((pos.x-coastLine(-pos.y))*d)+swellArrival(-pos.y*coastK,t);
}
float swellFront(float z,float t,float d,float lane){
 return coastLine(-z)+d*(6.28318530718*lane-swellArrival(-z*coastK,t))/swellK;
}
float crossSwellPhase(float p,float x,float t){return .205*x-76.*p-.83*t+.39*sin(12.*p-.14*t);}
float spillEdge(float p,float x,float t,float breaking){
 return .36+1.32*breaking*(.52+.48*sin(72.*p+.78*t+.09*x+.48*sin(21.*p-.31*t)));
}
vec4 endlessField(vec2 pos,float t,float d){
 float p=-pos.y*coastK,x=(pos.x-coastLine(-pos.y))*d;
 float phase=swellK*x+swellArrival(p,t),w=phase-6.28318530718*floor(phase/6.28318530718+.5);
 float face=w/swellK,group=.53+.28*sin(9.*p+.087*x-.171*t)+.19*sin(25.*p-.041*x+.123*t);
 float wind=.49+.29*sin(24.*p+.107*x-.39*t+1.1)+.24*sin(53.*p-.078*x+.235*t+.83*sin(8.*p-.16*t));
 float breaking=smoothstep(.29,.77,wind+.17*(group-.43));
 float amp=.73+.84*group,steep=.29+.29*breaking;
 float u=w+steep*(sin(w-.67)+.620985987);
 for(int i=0;i<2;i++)u-=(u-steep*(sin(u-.67)+.620985987)-w)/(1.-steep*cos(u-.67));
 float crossSet=.5+.5*sin(.061*x+14.*p-.18*t+.47*sin(33.*p));
 float crossSea=(.32+.235*crossSet)*cos(crossSwellPhase(p,x,t))
   +.145*cos(-.411*x+73.*p-1.06*t+.51*sin(.12*x+.25*t))
   +.047*sin(.96*x+197.*p-1.63*t)+.028*sin(-1.59*x+297.*p-2.11*t);
 float edge=spillEdge(p,x,t,breaking);
 float spill=.19*breaking*exp(-(face-edge)*(face-edge)/.91)*(.78+.22*sin(247.*p-t*1.57));
 float height=.28+amp*(cos(u)+.105*cos(2.*u))+crossSea+spill;
 return vec4(height,face,breaking,.44+.35*group+.24*(.5+.5*cos(u)));
}`;
