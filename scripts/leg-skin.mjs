import {MathUtils,Vector3} from 'three';
import {extendSkin} from './tissue-skin.mjs';

// Height of each ring in the bind mesh, in metres. The center ring runs
// through the patella, the outer rings approach the straight shafts.
export const kneeRings=[['CalfBend',.335],['ProximalCalf',.412],['KneeFlex',.491],
  ['DistalHamstring',.570],['FemurBend',.647],['FemurMid',.713]];

// Paint continuous bands across the knee hinge and along the femoral shaft.
// The hip crease slopes upward to the greater trochanter at the outer hip.
export function bindLegs(model,bin,nodes){
  if(model.asset.extras.legRig)return bin;
  const {joint,finish}=extendSkin(model,nodes);
  for(const side of ['Left','Right']){
    const pivot=part=>nodes.find(n=>n.name===side+part).getWorldPosition(new Vector3());
    for(const [part,y] of kneeRings){
      const knee=pivot('Leg'),to=pivot(y>knee.y?'UpLeg':'Foot');
      const center=knee.lerp(to,(y-knee.y)/(to.y-knee.y));
      joint(side+part,side+'UpLeg',center);
    }
  }
  const names=model.skins[0].joints.map(i=>nodes[i].name);
  const attributes=model.meshes[0].primitives[0].attributes;
  function read(name,T,width){
    const a=model.accessors[attributes[name]],v=model.bufferViews[a.bufferView];
    return new T(bin.buffer,bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0),a.count*width);
  }
  const xyz=read('POSITION',Float32Array,3),js=read('JOINTS_0',Uint8Array,4),ws=read('WEIGHTS_0',Float32Array,4);
  const smooth=MathUtils.smootherstep;
  const shaft=[['Leg',.268],...kneeRings,['ThighSwing',.762]];
  for(let i=0;i<xyz.length/3;i++){
    const [x,y,z]=xyz.subarray(3*i,3*i+3);
    if(y<.268 || y>1.008 || Math.abs(x)>.24)continue;
    const kept=new Map();let share=0;
    for(let k=0;k<4;k++){
      const id=js[4*i+k],weight=ws[4*i+k];
      const outsidePad=names[id].endsWith('Glute') && (y<=.775 || y>=1 || z>=.013 ||
        (names[id]==='LeftGlute')!==(x>0));
      if(outsidePad || names[id]==='Hips' || names[id].endsWith('CalfTwist') || /^(Left|Right)(Leg|UpLeg|HipFlex|ThighSwing)$/.test(names[id]))share+=weight;
      else if(weight)kept.set(id,weight);
    }
    if(!share)continue;
    const side=x>=0?'Left':'Right',other=x>=0?'Right':'Left';
    const line=.810+.065*smooth(Math.abs(x),.025,.16)+.008*smooth(z,-.06,.09);
    const mix=smooth(y,.83,.895)*(x>=0?1-smooth(x,-.033,.033):smooth(x,-.033,.033));
    const add=(name,w)=>{if(w>0){const id=names.indexOf(name);kept.set(id,(kept.get(id)??0)+w*share);}};
    // Two adjacent frames per row keep the whole cross-section round.
    // The outer calf retains its original ankle roll influence.
    const hip=smooth(y,line-.072,line+.004),waist=smooth(y,line+.004,line+.088);
    const calfRoll=(1-smooth(y,.207,.49))*(1-smooth(y,.278,.374));
    add(side+'CalfTwist',calfRoll);
    share*=1-calfRoll;
    const upper=shaft.findIndex(([,h])=>h>=y);
    if(upper>=1){
      const [a,lo]=shaft[upper-1],[b,hi]=shaft[upper],t=(y-lo)/(hi-lo);
      const direct=.19*smooth(y,.586,.648)*(1-smooth(y,.694,.762));
      add(side+'UpLeg',direct*(1-hip));
      add(side+a,(1-t)*(1-direct)*(1-hip));add(side+b,t*(1-direct)*(1-hip));
    }else if(upper===0)add(side+'Leg',1);
    else{
      add(side+'ThighSwing',(1-hip)*(1-mix));add(other+'ThighSwing',(1-hip)*mix);
    }
    add(side+'HipFlex',(hip-waist)*(1-mix));add(other+'HipFlex',(hip-waist)*mix);add('Hips',waist);
    const ranked=[...kept].sort((a,b)=>b[1]-a[1]).slice(0,4);
    const total=ranked.reduce((s,[,w])=>s+w,0);
    for(let k=0;k<4;k++){js[4*i+k]=ranked[k]?.[0]??0;ws[4*i+k]=(ranked[k]?.[1]??0)/total;}
  }
  model.asset.extras.legRig=true;
  return finish(bin);
}