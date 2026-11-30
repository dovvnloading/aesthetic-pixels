import {Box3,MathUtils,Triangle,Vector3} from 'three';

// Keep a small contact margin between distant material patches on a folded
// hip. Search on the posed waist so the normal follows the loaded side.
export function hipClearance(points,faces){
  const waist=[];
  for(const f of faces){
    const [a,b,c]=f.map(i=>points[i]);
    const center=new Triangle(a.rest,b.rest,c.rest).getMidpoint(new Vector3());
    if(center.y<.885 || center.y>1.008 || Math.abs(center.x)>.20 || center.z<-.018)continue;
    waist.push({a,b,c,center,triangle:new Triangle(),normal:new Vector3()});
  }
  const thigh=points.filter(({rest:p})=>p.y>.664 && p.y<.856 && p.z>.006 && Math.abs(p.x)<.215);
  const box=new Box3(),nearest=new Vector3(),offset=new Vector3();
  const cell=n=>Math.floor(n/.045),key=(x,y,z)=>(x*128+y)*128+z;
  return ()=>{
    const grid=new Map();
    for(const w of waist){
      w.triangle.set(w.a.current,w.b.current,w.c.current);w.triangle.getNormal(w.normal);
      box.setFromPoints([w.a.current,w.b.current,w.c.current]).expandByScalar(.024);
      for(let x=cell(box.min.x);x<=cell(box.max.x);x++)for(let y=cell(box.min.y);y<=cell(box.max.y);y++){
        for(let z=cell(box.min.z);z<=cell(box.max.z);z++){
          const id=key(x,y,z);if(!grid.has(id))grid.set(id,[]);
          grid.get(id).push(w);
        }
      }
    }
    for(const {rest:p,current:v} of thigh){
      let minimum=.024**2,signed=Infinity,normal;
      for(const w of grid.get(key(cell(v.x),cell(v.y),cell(v.z)))??[]){
        if(p.distanceToSquared(w.center)<.116**2 || p.x*w.center.x<0)continue;
        w.triangle.closestPointToPoint(v,nearest);
        const d=offset.subVectors(v,nearest).lengthSq();
        if(d<minimum){minimum=d;signed=offset.dot(w.normal);normal=w.normal;}
      }
      // The front outer thigh sweeps past the hem between fitted poses.
      // Allow for that arc when shaping the loaded crease on either side.
      const margin=.005+.006*MathUtils.smootherstep(Math.abs(p.x),.07,.13)*MathUtils.smootherstep(p.z,.035,.09);
      if(normal && signed<margin){
        const extent=MathUtils.smootherstep(p.y,.664,.723)*(1-MathUtils.smootherstep(p.y,.839,.856));
        v.addScaledVector(normal,extent*(margin-signed)*(1-MathUtils.smootherstep(Math.sqrt(minimum),.015,.024)));
      }
    }
  };
}
