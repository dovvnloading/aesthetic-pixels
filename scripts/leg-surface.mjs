import {MathUtils,Matrix3,Vector3} from 'three';

// Fair a meridian along the muscle, without averaging the two sides of the
// limb together. The local linear fit handles uneven vertex density and UV
// seams. Its intercept gives the position on the fair surface at this vertex.
export function legSurface(points,faces){
  const smooth=MathUtils.smootherstep,area=new Float64Array(points.length);
  const a=new Vector3(),b=new Vector3();
  for(const tri of faces){
    const [p,q,r]=tri.map(i=>points[i].rest);
    const w=a.subVectors(q,p).cross(b.subVectors(r,p)).length()/6;
    for(const i of tri)area[i]+=w;
  }
  // Use the measured centers of the calf, patella and quadriceps. The
  // muscle belly moves relative to the bone along a neutral leg.
  const stations=Array.from({length:2},()=>Array.from({length:71},()=>({loX:Infinity,hiX:-Infinity,loZ:Infinity,hiZ:-Infinity})));
  for(const p of points){
    const {x,y,z}=p.rest;
    if(Math.abs(x)>.223 || y<.103 || y>.834)continue;
    for(let j=Math.max(0,Math.ceil((y-.136)/.01));j<=Math.min(70,Math.floor((y-.104)/.01));j++){
      const r=stations[x<0?0:1][j];r.loX=Math.min(r.loX,x);r.hiX=Math.max(r.hiX,x);
      r.loZ=Math.min(r.loZ,z);r.hiZ=Math.max(r.hiZ,z);
    }
  }
  const bands=[new Map(),new Map()],step=.035;
  const vertices=[];
  for(const [i,p] of points.entries()){
    const {x,y,z}=p.rest;
    if(y<.12 || y>1.02 || Math.abs(x)>.216)continue;
    const side=x>=0?1:-1;
    const u=MathUtils.clamp((y-.12)/.01,0,70),rows=stations[x<0?0:1],lo=rows[Math.floor(u)],hi=rows[Math.ceil(u)];
    const cx=.5*MathUtils.lerp(lo.loX+lo.hiX,hi.loX+hi.hiX,u%1);
    const cz=.5*MathUtils.lerp(lo.loZ+lo.hiZ,hi.loZ+hi.hiZ,u%1);
    const angle=Math.atan2(side*(x-cx),z-cz),bin=Math.floor(y/step),bandsHere=bands[x>=0?1:0];
    const v={p,y,angle,area:area[i],bin,bandsHere};vertices.push(v);
    if(!bandsHere.has(bin))bandsHere.set(bin,[]);
    bandsHere.get(bin).push(v);
  }
  const stencil=[];
  for(const {p,y,angle,bin,bandsHere} of vertices){
    if(y<.235||y>.949)continue;
    const glute=smooth(y,.80,.87)*(1-smooth(p.rest.z,-.064,-.004));
    const centerFold=(1-smooth(Math.abs(p.rest.x),.009,.049))*smooth(y,.795,.827);
    const gain=smooth(y,.235,.31)*(1-smooth(y,.861,.949))*(1-.94*glute)*(1-centerFold);
    if(gain<1e-5)continue;
    const terms=[],matrix=new Matrix3();matrix.elements.fill(0);
    for(let j=bin-6;j<=bin+6;j++)for(const v of bandsHere.get(j)??[]){
      const h=(v.y-y)/.053;
      let d=v.angle-angle;
      if(d>Math.PI)d-=2*Math.PI;else if(d< -Math.PI)d+=2*Math.PI;
      d/=.19;
      if(Math.abs(h)>3 || Math.abs(d)>2.8)continue;
      const w=v.area*Math.exp(-.5*(h*h+d*d)),r=[1,h,d];
      for(let k=0;k<3;k++)for(let l=0;l<3;l++)matrix.elements[k+3*l]+=w*r[k]*r[l];
      terms.push([v.p,r,w]);
    }
    if(matrix.determinant()<1e-15)continue;
    const m=matrix.invert().elements;
    stencil.push({p,gain,neighbors:terms.map(([n,r,w])=>[n,w*(m[0]+m[3]*r[1]+m[6]*r[2])]),fair:new Vector3()});
  }
  return (strength=1)=>{
    for(const s of stencil){
      s.fair.set(0,0,0);
      for(const [n,w] of s.neighbors)s.fair.addScaledVector(n.current,w);
    }
    for(const {p,gain,fair} of stencil)p.current.lerp(fair,gain*strength);
  };
}