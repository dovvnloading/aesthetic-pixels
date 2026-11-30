import {Euler,Quaternion,Vector3} from 'three';
import type {SurfState} from '../src/sim/surf.ts';
import {NEAR_WATER_STEP,waterHeight} from '../src/sim/waves.ts';
import {longboardGeometry} from '../src/render/longboard.ts';

// Sample the shipped hull against the two rendered water triangles in each cell.
export function hullContactSampler(){
  const geometry=longboardGeometry(),position=geometry.attributes.position;
  const points:Vector3[]=[];
  for(let i=0;i<position.count-2;i+=4){
    if(Math.floor(i/48)%4===0)points.push(new Vector3().fromBufferAttribute(position,i));
  }
  geometry.dispose();
  const point=new Vector3(),rotation=new Quaternion(),euler=new Euler(0,0,0,'YXZ');
  return (s:SurfState)=>{
    const step=NEAR_WATER_STEP,heights=new Map<number,number>();
    function height(x:number,z:number){
      const key=x*65536+z;
      let h=heights.get(key);
      if(h===undefined){
        h=waterHeight(x*step,z*step,s.time,s.breakDirection,s.endless);
        heights.set(key,h);
      }
      return h;
    }
    rotation.setFromEuler(euler.set(-s.pitch,s.yaw,s.bank));
    let keelGap=Infinity,deckFreeboard=Infinity;
    for(const p of points){
      point.copy(p).applyQuaternion(rotation);
      const gx=(s.x+point.x)/step,gz=(s.z+point.z)/step;
      const x=Math.floor(gx),z=Math.floor(gz),u=gx-x,v=gz-z;
      const right=height(x+1,z),far=height(x,z+1);
      const water=u+v<=1?height(x,z)*(1-u-v)+right*u+far*v:
        height(x+1,z+1)*(u+v-1)+right*(1-v)+far*(1-u);
      const gap=s.y+point.y-water;
      keelGap=Math.min(keelGap,gap);
      if(Math.abs(p.x)<.04 && Math.abs(p.z)<.60 && p.y>.045)
        deckFreeboard=Math.min(deckFreeboard,gap);
    }
    return {keelGap,deckFreeboard};
  };
}
