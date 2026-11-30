import {MathUtils,Vector3} from 'three';
import {extendSkin} from './tissue-skin.mjs';

// The Meshy wrist pivots sit near the outer edge of each wrist. Move each pivot
// to the centre of its narrowest section while keeping the fingers in bind space.
export function bindWrists(model,bin,nodes){
  const extras=model.asset.extras;
  if(extras.wristRig)return bin;
  const {joint,finish}=extendSkin(model,nodes),skin=model.skins[0];
  const attrs=model.meshes[0].primitives[0].attributes;
  function attribute(key,T,width){
    const a=model.accessors[attrs[key]],v=model.bufferViews[a.bufferView];
    return new T(bin.buffer,bin.byteOffset+v.byteOffset+(a.byteOffset??0),a.count*width);
  }
  const xyz=attribute('POSITION',Float32Array,3),js=attribute('JOINTS_0',Uint8Array,4),ws=attribute('WEIGHTS_0',Float32Array,4);
  const point=new Vector3();
  for(const side of ['Left','Right']){
    const find=part=>nodes.find(b=>b.name===side+part);
    const elbow=find('ForeArm').getWorldPosition(new Vector3()),hand=find('Hand'),tip=find('Hand_End');
    const pivot=hand.getWorldPosition(new Vector3()).add(side==='Left'?new Vector3(-.012,.005,-.002):new Vector3(.009,.006,-.003));
    const fingers=tip.getWorldPosition(new Vector3()),axis=pivot.clone().sub(elbow).normalize();
    function move(b,p){
      b.position.copy(b.parent.worldToLocal(p.clone()));model.nodes[nodes.indexOf(b)].translation=b.position.toArray();
    }
    move(hand,pivot);move(tip,fingers);
    joint(side+'ForearmTwist',side+'ForeArm',elbow.clone().lerp(pivot,.50));
    joint(side+'WristFlex',side+'ForeArm',pivot);
    joint(side+'PalmHeel',side+'ForeArm',pivot);
    const id=part=>skin.joints.indexOf(nodes.indexOf(find(part)));
    const fore=id('ForeArm'),wrist=id('WristFlex'),heel=id('PalmHeel'),twist=id('ForearmTwist'),palm=id('Hand'),end=id('Hand_End');
    for(let i=0;i<xyz.length/3;i++){
      const ranked=new Map();let share=0;
      for(let k=0;k<4;k++){
        const j=js[4*i+k],w=ws[4*i+k];
        if(j===fore || j===palm || j===end)share+=w;
        else if(w)ranked.set(j,w);
      }
      if(!share)continue;
      const d=point.fromArray(xyz,3*i).sub(pivot).dot(axis);
      const roll=MathUtils.smootherstep(d,-.205,-.063);
      const flex=MathUtils.smootherstep(d,-.056,-.015);
      const carpal=MathUtils.smootherstep(d,-.025,.013);
      const grip=MathUtils.smootherstep(d,.003,.041);
      ranked.set(fore,share*(1-roll));
      ranked.set(twist,share*roll*(1-flex));
      ranked.set(wrist,share*roll*flex*(1-carpal));
      ranked.set(heel,share*roll*flex*carpal*(1-grip));
      ranked.set(palm,share*roll*flex*carpal*grip);
      const kept=[...ranked].sort((a,b)=>b[1]-a[1]).slice(0,4);
      const sum=kept.reduce((n,[,w])=>n+w,0);
      for(let k=0;k<4;k++){js[4*i+k]=kept[k]?.[0]??0;ws[4*i+k]=(kept[k]?.[1]??0)/sum;}
    }
  }
  extras.wristRig=true;
  return finish(bin);
}
