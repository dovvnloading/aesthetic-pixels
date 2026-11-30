import {MathUtils,Vector3} from 'three';

// Measure the actual contour in the posed mesh. Restore girth into the
// unloaded sides of the thigh while the anterior hip crease stays compressed.
export function thighSections(points,faces,wholeLeg=false){
  const step=.018,first=wholeLeg ? .234 : .63,rings=[[],[]];
  for(const [i,side] of [-1,1].entries())for(let k=0;k<=(wholeLeg?32:10);k++){
    const height=first+k*step,edges=[];
    for(const face of faces){
      const tri=face.map(id=>points[id]);
      if(tri.some(p=>Math.abs(p.rest.x)>.245) || tri.every(p=>p.rest.x*side<0))continue;
      const hit=[];
      for(let j=0;j<3;j++){
        const a=tri[j],b=tri[(j+1)%3],dy=b.rest.y-a.rest.y;
        if((a.rest.y<height)===(b.rest.y<height))continue;
        hit[dy>0?0:1]={a,b,t:(height-a.rest.y)/dy};
      }
      if(hit.length)edges.push(hit);
    }
    rings[i].push({edges});
  }
  const a=new Vector3(),b=new Vector3(),cross=new Vector3(),axis=new Vector3();
  function measure(r,key){
    const center=new Vector3(),normal=new Vector3();let perimeter=0;
    for(const [p,q] of r.edges){
      a.lerpVectors(p.a[key],p.b[key],p.t);b.lerpVectors(q.a[key],q.b[key],q.t);
      const w=a.distanceTo(b);
      center.addScaledVector(a,w).addScaledVector(b,w);perimeter+=w;
      normal.add(cross.crossVectors(a,b));
    }
    return {center:center.divideScalar(2*perimeter),area:.5*normal.length(),axis:normal.normalize()};
  }
  for(const r of rings.flat())r.rest=measure(r,'rest');
  return function restore(){
    for(const r of rings.flat()){
      r.pose=measure(r,'current');
      r.gain=MathUtils.clamp(Math.sqrt((wholeLeg ? .975 : .98)*r.rest.area/r.pose.area)-1,0,wholeLeg ? .24 : .42);
    }
    for(const p of points){
      const {x,y,z}=p.rest;
      if(y<first || y>.876 || Math.abs(x)>.24)continue;
      const column=rings[x<0?0:1],last=column.length-1,u=Math.min(last,(y-first)/step);
      const lo=column[Math.floor(u)],hi=column[Math.ceil(u)],t=u%1;
      const center=a.lerpVectors(lo.pose.center,hi.pose.center,t);
      axis.lerpVectors(lo.pose.axis,hi.pose.axis,t).normalize();
      const radial=b.subVectors(p.current,center);
      radial.addScaledVector(axis,-radial.dot(axis));
      // The surface fairing and interpolation between two deep hip folds
      // both draw the upper quadriceps inward. Leave radial support in the
      // belly below the crease, tapering it out before the hip or knee.
      const quad=wholeLeg ? .031*Math.exp(-(((y-.719)/.039)**2)) : 0;
      const gain=(quad+MathUtils.lerp(lo.gain,hi.gain,t))*MathUtils.smootherstep(y,first,first+.036)
        *(1-MathUtils.smootherstep(y,.803,.876));
      const crease=MathUtils.smootherstep(z,.005,.088)*MathUtils.smootherstep(y,.701,.769);
      const inseam=MathUtils.smootherstep(y,.792,.83)*(1-MathUtils.smootherstep(Math.abs(x),.01,.047));
      p.current.addScaledVector(radial,gain*(1-inseam)*(1-(wholeLeg ? .48 : .96)*crease));
    }
  };
}
