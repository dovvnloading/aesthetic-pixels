import {MathUtils,Quaternion,Vector3} from 'three';
import {tissueNames} from './tissue-skin.mjs';

const smooth=MathUtils.smootherstep;
const sides=['Left','Right'];
const dynamic=tissueNames.filter(name=>name!=='Ribcage');
const world=b=>b.getWorldPosition(new Vector3());

export function tissueMotion(bones) {
  const controls=[...tissueNames,'LeftGluteFold','RightGluteFold'].map(name=>bones.get(name));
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
      const chest=name.endsWith('Pectoral'),frequency=chest?2.55:2.95,damping=chest?.63:.70;
      const omega=2*Math.PI*frequency,offset=new Vector3(),velocity=new Vector3(),drive=new Vector3();
      const force=new Vector3(),steps=Math.ceil(dt*240),h=dt/steps;
      // Warm up a complete cycle so the loop seam retains velocity.
      for(let i=loop?-last:0;i<=(loop?last-1:last);i++){
        const j=loop?(i+last)%last:i,at=samples[j][name];
        const prev=loop?(j-1+last)%last:Math.max(0,j-1);
        const next=loop?(j+1)%last:Math.min(last,j+1);
        drive.copy(samples[prev][name].p).add(samples[next][name].p).addScaledVector(at.p,-2)
          .multiplyScalar(-1/(dt*dt)).clampLength(0,chest?17:18);
        if(!loop && (j===0||j===last))drive.setScalar(0);
        for(let k=0;k<steps;k++){
          force.copy(drive).addScaledVector(offset,-omega*omega).addScaledVector(velocity,-2*damping*omega);
          velocity.addScaledVector(force,h);offset.addScaledVector(velocity,h);
        }
        if(i>=0){
          const envelope=loop?1:smooth(Math.min(j,last-j)*dt,0,.095);
          const limit=chest?.036:.030,length=offset.length();
          keys[j][name]=offset.clone().applyQuaternion(at.inverse).multiplyScalar(envelope*(length?limit*Math.tanh(length/limit)/length:1));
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
    rib.scale.set(1+.035*breath,1+.012*breath,1+.019*breath*(1-.72*prone));
    move(rib,0,.0070*breath,.0015*breath*(1-prone));
    for(const side of sides){
      const sign=side==='Left'?1:-1,chest=bones.get(side+'Pectoral'),glute=bones.get(side+'Glute');
      const arm=bones.get(side+'Arm'),femur=bones.get(side+'UpLeg');
      const upper=world(bones.get(side+'ForeArm')).sub(world(arm)).normalize()
        .applyQuaternion(rib.getWorldQuaternion(new Quaternion()).invert());
      const thigh=world(bones.get(side+'Leg')).sub(world(femur)).normalize()
        .applyQuaternion(glute.getWorldQuaternion(new Quaternion()).invert());
      const reach=MathUtils.clamp(upper.z,-1,1),adduct=MathUtils.clamp(-upper.x*sign,-1,1);
      const c=lag[chest.name]??new Vector3(),g=lag[glute.name]??new Vector3();
      // Transport the sculpt with the rib wall. Secondary movement is primarily
      // tangential; the attachment supports the forward projection of the bust.
      const normalLag=.0035*Math.tanh(c.z/.016);
      move(chest,sign*(.004*reach+.002*prone)+c.x,
        .010*reach+.004*adduct+.0055*breath+c.y,
        .0015*adduct+.001*breath+normalLag);
      // Breathing expands the ribs underneath the chest. Cancel the inherited
      // stretch on the outer mass so exhaling does not shrink its volume.
      chest.scale.set(1/rib.scale.x,1/rib.scale.y,1/rib.scale.z);
      const weightShift=p.balance?.[0]??0;
      const loaded=pressure*(.75+sign*.25*weightShift);
      const flex=smooth(thigh.z,-.12,.95);
      // Hip extension recruits the glute on the upstroke of a flutter kick.
      const kick=prone*smooth(p[side+'Foot'][1]-p.hips[1],.064,.189);
      const stabilize=(1-pressure)*smooth(p.hips[1],.18,.49)*(.58+sign*.42*weightShift);
      // Gluteal tissue widens about the lower attachment as a cheek takes load.
      // The free upper mass follows changes in femur angle and pelvis velocity.
      move(glute,sign*(.012*loaded+.004*stabilize)+g.x,
        .006*flex*(1-pressure)+.009*kick+g.y*(1-.94*pressure),
        -.003*stabilize-.004*kick-.002*loaded-.002*flex+.0045*Math.tanh(g.z/.016));
      const height=1-.080*loaded+.015*stabilize-.035*kick;
      const width=1+.062*loaded+.027*stabilize+.028*kick;
      glute.scale.set(width,height,(1+.035*stabilize)/(height*width));
      // The inferior fibres wrap around the femur under hip flexion. Carry
      // the fold through a fraction of that swing, keeping the sacral origin
      // still. Once seated, the contact shape carries pressure into the deck.
      const fold=bones.get(side+'GluteFold'),attachment=rest.get(fold.name);
      const swing=new Quaternion().setFromUnitVectors(new Vector3(0,-1,0),thigh);
      const carry=.18+.11*pressure,load=flex*(1-pressure);
      fold.quaternion.copy(attachment.rotation).multiply(new Quaternion().slerp(swing,carry));
      move(fold,sign*.004*load,-.003*load,-.007*load);
    }
  }
  return {controls,reset,inertia,apply};
}
