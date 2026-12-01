import * as THREE from 'three';
import {courseGate} from '../sim/endless.ts';
import {endlessField} from '../sim/endless-wave.ts';
import {swellAtRange} from './water.ts';
import type {SurfState} from '../sim/surf.ts';

export function createCourseBuoys(map:THREE.Texture){
  const group=new THREE.Group();
  const buoys=Array.from({length:10},()=>{
    const material=new THREE.SpriteMaterial({map,depthWrite:false,transparent:true});
    const buoy=new THREE.Sprite(material);buoy.center.set(.36,.085);buoy.scale.set(1.06,1.59,1);
    buoy.renderOrder=1;group.add(buoy);return buoy;
  });
  function update(s:SurfState,index:number,roomy:boolean,tint:THREE.Vector3,eye:THREE.Vector3){
    group.visible=!!s.endless;
    if(!group.visible)return;
    for(let row=0;row<5;row++){
      const id=Math.max(0,index-1)+row,gate=courseGate(id,s.breakDirection,roomy);
      const ahead=gate.distance-s.rideDistance,z=s.z-ahead;
      for(let side=0;side<2;side++){
        const buoy=buoys[row*2+side],x=gate.x+(side?1:-1)*gate.halfWidth;
        buoy.visible=ahead> -13&&ahead<145;
        if(!buoy.visible)continue;
        const water=endlessField(x,z,s.time,s.breakDirection);
        const fade=swellAtRange(Math.hypot(eye.x-x,eye.z-z));
        buoy.position.set(x,water.height*fade-.045,z);
        buoy.material.rotation=.057*Math.sin(s.time*1.24+id*1.7+side*.8);
        buoy.material.color.setRGB(tint.x,tint.y,tint.z);
        buoy.material.opacity=(id===index?1:.84)*fade;
      }
    }
  }
  return {group,update};
}
