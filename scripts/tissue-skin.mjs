import {Bone,MathUtils,Quaternion,Vector3} from 'three';

// Positions are measured on the Meshy bind surface, in metres. Each joint's
// bind axes face along the anatomical axes even when its parent is rotated.
export const tissueNames=['Ribcage','LeftPectoral','RightPectoral','LeftGlute','RightGlute'];

export function bindTissue(model,bin,nodes) {
  const extras=model.asset.extras;
  if(extras.tissueRig)return bin;
  const skin=model.skins[0],base=extras.aftertideBindData,attrs=model.meshes[0].primitives[0].attributes;
  const names=skin.joints.map(id=>nodes[id].name);
  function joint(name,parentName,x,y,z){
    const parent=nodes.find(b=>b.name===parentName),bone=new Bone();
    bone.name=name;parent.add(bone);
    bone.position.copy(parent.worldToLocal(new Vector3(x,y,z)));
    bone.quaternion.copy(parent.getWorldQuaternion(new Quaternion())).invert();
    const id=nodes.push(bone)-1;
    model.nodes.push({name,translation:bone.position.toArray(),rotation:bone.quaternion.toArray()});
    (model.nodes[nodes.indexOf(parent)].children??=[]).push(id);
    skin.joints.push(id);names.push(name);
  }
  joint('Ribcage','Spine01',0,1.155,.014);
  for(const [side,sign] of [['Left',1],['Right',-1]]){
    joint(side+'Pectoral','Ribcage',sign*.078,1.266,.066);
    joint(side+'Glute','Hips',sign*.078,.813,-.044);
  }
  const ids=Object.fromEntries(names.map((name,i)=>[name,i]));
  function attribute(name,T,width){
    const a=model.accessors[attrs[name]],v=model.bufferViews[a.bufferView];
    return new T(bin.buffer,bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0),a.count*width);
  }
  const point=attribute('POSITION',Float32Array,3),weights=attribute('WEIGHTS_0',Float32Array,4),joints=attribute('JOINTS_0',Uint8Array,4);
  const smooth=MathUtils.smootherstep;
  function band(value,begin,low,high,end){return smooth(value,begin,low)*(1-smooth(value,high,end));}

  for(let i=0;i<point.length/3;i++){
    const x=point[i*3],y=point[i*3+1],z=point[i*3+2],lateral=Math.abs(x);
    const side=x>=0?'Left':'Right';
    const glute=band(y,.776,.856,.899,.999)*band(lateral,.001,.054,.114,.204)
      *(1-smooth(z,-.067,.012))*.94;
    const ribs=band(y,1.044,1.137,1.254,1.346)*(1-smooth(lateral,.138,.207));
    if(glute+ribs<=.00001)continue;
    const pec=band(y,1.118,1.194,1.245,1.328)*band(lateral,.006,.046,.122,.181)*smooth(z,.012,.095);
    const paint=new Map();
    function add(id,w){if(w>0)paint.set(id,(paint.get(id)??0)+w);}
    for(let k=0;k<4;k++){
      const id=joints[i*4+k],w=weights[i*4+k];
      if(!w)continue;
      if(id===ids.Hips && glute){
        add(ids[side+'Glute'],w*glute);add(id,w*(1-glute));
      }else if(ribs && (id===ids.Spine01 || id===ids.Spine02 || id===ids.Spine || names[id].endsWith('Shoulder'))){
        // The rib wall carries the rashguard; the pectoral field follows the
        // raised arm. Keep the shoulder cap and the neckline on the original rig.
        const share=ribs*(id===ids.Spine02?.58:names[id].endsWith('Shoulder')?.70:.96);
        add(ids[side+'Pectoral'],w*share*pec*.92);
        add(ids.Ribcage,w*share*(1-pec*.92));add(id,w*(1-share));
      }else add(id,w);
    }
    const influences=[...paint].sort((a,b)=>b[1]-a[1]).slice(0,4);
    const sum=influences.reduce((total,[,w])=>total+w,0);
    for(let k=0;k<4;k++){
      joints[i*4+k]=influences[k]?.[0]??0;
      weights[i*4+k]=(influences[k]?.[1]??0)/sum;
    }
  }
  const a=model.accessors[skin.inverseBindMatrices],view=model.bufferViews[a.bufferView];
  if(view.byteOffset+view.byteLength!==base.length)throw Error('Expected inverse binds at the end of the source skin');
  const inverse=new Float32Array(skin.joints.length*16);
  skin.joints.forEach((id,i)=>{
    nodes[id].updateWorldMatrix(true,false);
    nodes[id].matrixWorld.clone().invert().toArray(inverse,i*16);
  });
  view.byteLength=inverse.byteLength;a.count=skin.joints.length;base.length=view.byteOffset+view.byteLength;
  extras.tissueRig=true;
  return Buffer.concat([bin.subarray(0,view.byteOffset),Buffer.from(inverse.buffer)]);
}
