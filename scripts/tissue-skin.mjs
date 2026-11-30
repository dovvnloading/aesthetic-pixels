import {Bone,MathUtils,Quaternion,Vector3} from 'three';

// Positions are measured on the Meshy bind surface, in metres. Each joint's
// bind axes face along the anatomical axes even when its parent is rotated.
export const tissueNames=['Ribcage','LeftPectoral','RightPectoral','LeftGlute','RightGlute'];

export function extendSkin(model,nodes){
  const skin=model.skins[0],base=model.asset.extras.aftertideBindData;
  function joint(name,parentName,point){
    const parent=nodes.find(b=>b.name===parentName),bone=new Bone();
    bone.name=name;parent.add(bone);
    bone.position.copy(parent.worldToLocal(point.clone()));
    bone.quaternion.copy(parent.getWorldQuaternion(new Quaternion())).invert();
    const id=nodes.push(bone)-1;
    model.nodes.push({name,translation:bone.position.toArray(),rotation:bone.quaternion.toArray()});
    (model.nodes[nodes.indexOf(parent)].children??=[]).push(id);
    skin.joints.push(id);
  }
  function finish(bin){
    const a=model.accessors[skin.inverseBindMatrices],view=model.bufferViews[a.bufferView];
    if(view.byteOffset+view.byteLength!==base.length)throw Error('Expected inverse binds at the end of the source skin');
    const inverse=new Float32Array(skin.joints.length*16);
    skin.joints.forEach((id,i)=>{
      nodes[id].updateWorldMatrix(true,false);
      nodes[id].matrixWorld.clone().invert().toArray(inverse,i*16);
    });
    view.byteLength=inverse.byteLength;a.count=skin.joints.length;base.length=view.byteOffset+view.byteLength;
    return Buffer.concat([bin.subarray(0,view.byteOffset),Buffer.from(inverse.buffer)]);
  }
  return {joint,finish};
}

export function bindTissue(model,bin,nodes) {
  const extras=model.asset.extras;
  if(extras.tissueRig)return bin;
  const skin=model.skins[0],attrs=model.meshes[0].primitives[0].attributes;
  const {joint,finish}=extendSkin(model,nodes);
  joint('Ribcage','Spine01',new Vector3(0,1.155,.014));
  for(const [side,sign] of [['Left',1],['Right',-1]]){
    joint(side+'Pectoral','Ribcage',new Vector3(sign*.078,1.266,.066));
    joint(side+'Glute','Hips',new Vector3(sign*.078,.813,-.044));
  }
  const names=skin.joints.map(id=>nodes[id].name);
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
  extras.tissueRig=true;
  return finish(bin);
}

// Bind each sculpted mound to a coherent moving frame. Residual shoulder and
// femur weights belong in the attachment margins, where the surface can fold.
export function preserveProfiles(model,bin){
  const extras=model.asset.extras;
  if(extras.profileRig)return;
  const primitive=model.meshes[0].primitives[0],skin=model.skins[0];
  const names=skin.joints.map(id=>model.nodes[id].name);
  function read(name,T,width){
    const a=model.accessors[primitive.attributes[name]],v=model.bufferViews[a.bufferView];
    return new T(bin.buffer,bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0),a.count*width);
  }
  const pos=read('POSITION',Float32Array,3),js=read('JOINTS_0',Uint8Array,4),ws=read('WEIGHTS_0',Float32Array,4);
  const smooth=MathUtils.smootherstep;
  function band(x,a,b,c,d){return smooth(x,a,b)*(1-smooth(x,c,d));}
  for(let i=0;i<pos.length/3;i++){
    const x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2],side=x>=0?'Left':'Right',u=Math.abs(x);
    const cup=band(y,1.118,1.157,1.284,1.329)*band(u,.006,.031,.145,.18)*smooth(z,.015,.072);
    const pad=band(y,.802,.875,.935,.991)*band(u,.003,.034,.137,.184)*(1-smooth(z,-.056,.011));
    const coverage=Math.max(cup,pad);
    if(!coverage)continue;
    const id=names.indexOf(side+(cup?'Pectoral':'Glute'));
    const weighted=new Map([[id,coverage]]);
    for(let k=0;k<4;k++){
      const j=js[i*4+k];weighted.set(j,(weighted.get(j)??0)+(1-coverage)*ws[i*4+k]);
    }
    const ranked=[...weighted].sort((a,b)=>b[1]-a[1]).slice(0,4);
    const sum=ranked.reduce((s,[,w])=>s+w,0);
    for(let k=0;k<4;k++){js[4*i+k]=ranked[k]?.[0]??0;ws[4*i+k]=(ranked[k]?.[1]??0)/sum;}
  }
  extras.profileRig=true;
}

// The lower glute spans the pelvis and the upper femur. Give its posterior
// surface its own attachment. A straight blend from the thigh to the upper
// glute pulls this strip forward when the knee comes up.
export function bindGluteFolds(model,bin,nodes){
  if(model.asset.extras.gluteFoldRig)return bin;
  const skin=model.skins[0],attrs=model.meshes[0].primitives[0].attributes;
  const {joint,finish}=extendSkin(model,nodes);
  for(const [side,sign] of [['Left',1],['Right',-1]]){
    joint(side+'GluteFold',side+'Glute',new Vector3(sign*.083,.856,-.039));
  }
  const names=skin.joints.map(id=>nodes[id].name);
  function read(name,T,width){
    const a=model.accessors[attrs[name]],v=model.bufferViews[a.bufferView];
    return new T(bin.buffer,bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0),a.count*width);
  }
  const positions=read('POSITION',Float32Array,3),joints=read('JOINTS_0',Uint8Array,4),weights=read('WEIGHTS_0',Float32Array,4);
  const smooth=MathUtils.smootherstep;
  for(let i=0;i<positions.length/3;i++){
    const x=positions[3*i],y=positions[3*i+1],z=positions[3*i+2],u=Math.abs(x);
    // The fold is lower at the midline and ascends towards the outer hip.
    const h=y-.024*smooth(u,.05,.15);
    const patch=smooth(h,.765,.819)*(1-smooth(h,.840,.892))*smooth(u,.007,.044)
      *(1-smooth(u,.144,.194))*(1-smooth(z,-.048,.002));
    if(patch<1e-6)continue;
    const id=names.indexOf((x>0?'Left':'Right')+'GluteFold');
    const influences=[[id,.94*patch]];
    for(let j=0;j<4;j++)influences.push([joints[4*i+j],weights[4*i+j]*(1-.94*patch)]);
    influences.sort((a,b)=>b[1]-a[1]);
    const kept=influences.slice(0,4),sum=kept.reduce((n,entry)=>n+entry[1],0);
    for(const [j,[index,weight]] of kept.entries()){
      joints[i*4+j]=index;weights[i*4+j]=weight/sum;
    }
  }
  model.asset.extras.gluteFoldRig=true;
  return finish(bin);
}
