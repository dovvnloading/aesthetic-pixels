import {MathUtils,Quaternion,Vector3} from 'three';
import {tissueNames} from './tissue-skin.mjs';

const smooth=MathUtils.smootherstep;
const sides=['Left','Right'];
const dynamic=tissueNames.filter(name=>name!=='Ribcage');
const world=b=>b.getWorldPosition(new Vector3());

export function tissueMotion(bones) {
  const controls=tissueNames.map(name=>bones.get(name));
  const rest=new Map(controls.map(b=>[b.name,{position:b.position.clone(),rotation:b.quaternion.clone()}]));

  function reset(){
    for(const b of controls){
      b.position.copy(rest.get(b.name).position);b.scale.setScalar(1);
    }
  }
  function move(b,x,y,z){
    b.position.copy(rest.get(b.name).position).add(new Vector3(x,y,z).applyQuaternion(rest.get(b.name).rotation));
  }

  // Excite a damped spring with the acceleration of each attachment in board
  // space. Integrate at a fixed substep and store the displacement in anatomical
  // space. The exported clips therefore also scrub and run backwards correctly.
  function inertia(poses,seconds,loop,placeTorso){
    const last=poses.length-1,dt=seconds/last,keys=poses.map(()=>({}));
    const samples=poses.map(p=>{
      reset();placeTorso(p);
      return Object.fromEntries(dynamic.map(name=>{
        const bone=bones.get(name);
        return [name,{p:world(bone),inverse:bone.getWorldQuaternion(new Quaternion()).invert()}];
      }));
    });
    for(const name of dynamic){
      const chest=name.endsWith('Pectoral'),frequency=chest?3.05:3.85,damping=chest?.76:.86;
      const omega=2*Math.PI*frequency,offset=new Vector3(),velocity=new Vector3(),drive=new Vector3();
      const force=new Vector3(),steps=Math.ceil(dt*240),h=dt/steps;
      // Warm up a complete cycle so the loop seam retains velocity.
      for(let i=loop?-last:0;i<=(loop?last-1:last);i++){
        const j=loop?(i+last)%last:i,at=samples[j][name];
        const prev=loop?(j-1+last)%last:Math.max(0,j-1);
        const next=loop?(j+1)%last:Math.min(last,j+1);
        drive.copy(samples[prev][name].p).add(samples[next][name].p).addScaledVector(at.p,-2)
          .multiplyScalar(-1/(dt*dt)).applyQuaternion(at.inverse).clampLength(0,chest?14:16);
        if(!loop && (j===0||j===last))drive.setScalar(0);
        for(let k=0;k<steps;k++){
          force.copy(drive).addScaledVector(offset,-omega*omega).addScaledVector(velocity,-2*damping*omega);
          velocity.addScaledVector(force,h);offset.addScaledVector(velocity,h);
        }
        if(i>=0){
          const envelope=loop?1:smooth(Math.min(j,last-j)*dt,0,.095);
          const limit=chest?.024:.019,length=offset.length();
          keys[j][name]=offset.clone().multiplyScalar(envelope*(length?limit*Math.tanh(length/limit)/length:1));
        }
      }
      if(loop)keys[last][name]=keys[0][name].clone();
    }
    reset();return keys;
  }

  function apply(p,lag={}){
    const seat=p.seat??[0,0],pressure=seat[0]+seat[1];
    const rib=bones.get('Ribcage'),breath=p.breath?.[0]??0;
    const prone=smooth(p.pelvis[0],.84,1.44)*(1-smooth(p.hips[1],.11,.25));
    // Bucket-handle expansion at the sides and elevation of the sternum.
    rib.scale.set(1+.035*breath,1+.012*breath,1+.047*breath*(1-.72*prone));
    move(rib,0,.0045*breath,.004*breath*(1-prone));
    for(const side of sides){
      const sign=side==='Left'?1:-1,chest=bones.get(side+'Pectoral'),glute=bones.get(side+'Glute');
      const arm=bones.get(side+'Arm'),femur=bones.get(side+'UpLeg');
      const upper=world(bones.get(side+'ForeArm')).sub(world(arm)).normalize()
        .applyQuaternion(rib.getWorldQuaternion(new Quaternion()).invert());
      const thigh=world(bones.get(side+'Leg')).sub(world(femur)).normalize()
        .applyQuaternion(glute.getWorldQuaternion(new Quaternion()).invert());
      const reach=MathUtils.clamp(upper.z,-1,1),adduct=MathUtils.clamp(-upper.x*sign,-1,1);
      const c=lag[chest.name]??new Vector3(),g=lag[glute.name]??new Vector3();
      const gravity=new Vector3(0,-1,0).applyQuaternion(rib.getWorldQuaternion(new Quaternion()).invert());
      // The chest follows humeral reach and spreads against the board in prone.
      // Limit displacement normal to the deck as the chest takes support.
      move(chest,sign*(.007*reach+.008*prone)+c.x+.008*gravity.x,
        .010*reach+.004*adduct+.0035*breath+.010*gravity.y+c.y,
        .006*adduct-.015*prone+.008*gravity.z+c.z*(1-.84*prone));
      chest.scale.set(1+.043*prone+.018*adduct,1+.030*reach,1-.070*prone-.016*reach);
      const weightShift=p.balance?.[0]??0;
      const loaded=pressure*(.75+sign*.25*weightShift);
      const flex=smooth(thigh.z,-.12,.95);
      // Hip extension recruits the glute on the upstroke of a flutter kick.
      const kick=prone*smooth(p[side+'Foot'][1]-p.hips[1],.064,.189);
      const stabilize=(1-pressure)*smooth(p.hips[1],.18,.49)*(.58+sign*.42*weightShift);
      // Gluteal tissue widens about the lower attachment as a cheek takes load.
      // The free upper mass follows changes in femur angle and pelvis velocity.
      move(glute,sign*(.014*loaded+.004*stabilize)+g.x,
        .006*flex*(1-pressure)+.006*kick+g.y*(1-.94*pressure),
        -.009*stabilize-.009*kick-.014*loaded-.004*flex+g.z*(1-.63*pressure));
      const height=1-.16*loaded+.025*stabilize-.050*kick;
      const width=1+.096*loaded+.040*stabilize+.036*kick;
      glute.scale.set(width,height,(1+.035*stabilize)/(height*width));
    }
  }
  return {controls,reset,inertia,apply};
}
