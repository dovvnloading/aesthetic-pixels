import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationMixer, Quaternion, Vector3 } from 'three';
import { contactRig } from '../scripts/rider-contact.mjs';
import {auditGlutes} from '../scripts/glute-profile.mjs';

test('the exported ribcage, chest and glutes carry graded weights on the intended tissue',async()=>{
  const {mesh}=await contactRig(),g=mesh.geometry;
  const names=mesh.skeleton.bones.map(b=>b.name);
  const regions=['LeftPectoral','RightPectoral','LeftGlute','RightGlute','LeftGluteFold','RightGluteFold','Ribcage'];
  const strong=new Map(regions.map(n=>[n,0])),feather=new Map(strong);
  for(let i=0;i<g.attributes.position.count;i++){
    const p=new Vector3().fromBufferAttribute(g.attributes.position,i);
    let total=0;
    for(let k=0;k<4;k++){
      const w=g.attributes.skinWeight.getComponent(i,k);
      total+=w;
      const name=names[g.attributes.skinIndex.getComponent(i,k)];
      if(w<=0 || !strong.has(name))continue;
      if(w>.5)strong.set(name,strong.get(name)!+1);
      if(w>.02 && w<.2)feather.set(name,feather.get(name)!+1);
      if(name==='Ribcage'){
        assert.ok(p.y>1.04 && p.y<1.35 && Math.abs(p.x)<.21);
      }else{
        assert.ok(name.startsWith('Left')?p.x>0:p.x<0);
        if(name.endsWith('GluteFold'))assert.ok(p.y>.75 && p.y<.93 && p.z<.011);
        else if(name.endsWith('Glute'))assert.ok(p.y>.775 && p.y<1 && p.z<.013);
        else assert.ok(p.y>1.117 && p.y<1.33 && p.z>.011);
      }
    }
    assert.ok(Math.abs(total-1)<1e-5);
  }
  for(const name of regions)assert.ok(strong.get(name)!>20 && feather.get(name)!>15,name+' skin gradient');
});

test('both lower glutes and outer hips hold the sculpt through rail loads and seat pressure',async()=>{
  const {bindDepthMetres,loadedRightCarve,poses}=await auditGlutes(undefined,60);
  type Range={min:number,max:number,minTime:number,maxTime:number};
  assert.equal(Object.keys(poses).length,15);
  for(const side of ['Left','Right'])assert.ok(bindDepthMetres[side+'Upper']>.15,side+' upper glute bind depth');
  for(const [name,ratio] of Object.entries(loadedRightCarve as Record<string,number>))
    assert.ok(ratio>=.89 && ratio<1.12,name+' marked carve depth '+ratio);
  for(const [clip,{regions}] of Object.entries(poses as Record<string,{regions:Record<string,Range>}>)){
    const seated=/Lineup|Settle|PaddleOut|Replay/.test(clip);
    for(const [part,r] of Object.entries(regions)){
      const minimum=part.endsWith('Upper')?.92:seated?.77:.88;
      assert.ok(r.min>=minimum && r.max<1.15,clip+' '+part+' depth '+JSON.stringify(r));
    }
  }
});

test('chest and glute surfaces deform independently of the rigid skeleton during breathing and strokes',async()=>{
  const {rider,scene,mesh,animations}=await contactRig(),mixer=new AnimationMixer(scene);
  const g=mesh.geometry,bones=mesh.skeleton.bones;
  const controls=bones.filter(b=>/Pectoral|Glute|Ribcage/.test(b.name)).map(b=>({b,rest:b.position.clone()}));
  const samples=controls.filter(({b})=>b.name!=='Ribcage').map(({b})=>{
    const index=bones.indexOf(b),verts:number[]=[];
    for(let i=0;i<g.attributes.position.count;i++)for(let k=0;k<4;k++)
      if(g.attributes.skinIndex.getComponent(i,k)===index && g.attributes.skinWeight.getComponent(i,k)>.62)verts.push(i);
    assert.ok(verts.length>=12);
    return {name:b.name,verts,parent:mesh.skeleton.getBoneByName(b.name.endsWith('Glute')?'Hips':'Spine01')!};
  });
  function center(verts:number[]){
    const c=new Vector3(),p=new Vector3();
    for(const v of verts)c.add(mesh.getVertexPosition(v,p).applyMatrix4(mesh.matrixWorld));
    return c.divideScalar(verts.length);
  }
  for(const clipName of ['LineupRight','LineupLeft','Paddle','PopUp']){
    const clip=animations.find(c=>c.name===clipName)!;
    const action=mixer.clipAction(clip).play();action.paused=true;
    const motion=samples.map(()=>[] as Vector3[]),peak=samples.map(()=>0);
    for(let i=0;i<=48;i++){
      action.time=clip.duration*i/48;mixer.update(0);rider.updateMatrixWorld(true);
      const withSkin=samples.map(s=>center(s.verts));
      const saved=controls.map(({b})=>({position:b.position.clone(),scale:b.scale.clone()}));
      for(const {b,rest} of controls){b.position.copy(rest);b.scale.setScalar(1);}
      rider.updateMatrixWorld(true);
      samples.forEach((s,j)=>{
        const local=withSkin[j].sub(center(s.verts)).applyQuaternion(s.parent.getWorldQuaternion(new Quaternion()).invert());
        motion[j].push(local);peak[j]=Math.max(peak[j],local.length());
      });
      controls.forEach(({b},j)=>{b.position.copy(saved[j].position);b.scale.copy(saved[j].scale);});
    }
    for(const [j,s] of samples.entries()){
      const excursion=Math.max(...motion[j].flatMap(a=>motion[j].map(b=>a.distanceTo(b))));
      const minimum=clipName==='PopUp'?.014:s.name.includes('Glute')?.0035:.008;
      assert.ok(peak[j]<.05 && excursion>minimum,clipName+' '+s.name+' secondary excursion '+excursion);
    }
    action.stop();
  }
});

test('the chest and upper glutes retain their bind profile through pop-up and seated loading',async()=>{
  const {scene,mesh,rider,animations}=await contactRig(),mixer=new AnimationMixer(scene);
  const vertices=mesh.geometry.attributes.position,point=new Vector3();
  const samples=[];
  for(const side of [-1,1])for(const chest of [true,false]){
    const bone=mesh.skeleton.getBoneByName(chest?'Spine01':'Hips')!;
    const inverseBind=mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(bone)];
    const anchor=chest?.066:-.034,sign=chest?1:-1,patch=[];
    for(let i=0;i<vertices.count;i++){
      const {x,y,z}=point.fromBufferAttribute(vertices,i);
      if(chest?x*side>.011 && x*side<.158 && y>1.153 && y<1.296 && z>.074:
        x*side>.013 && x*side<.161 && y>.831 && y<.961 && z<-.045)patch.push(i);
    }
    // Carry the same ten outermost bind vertices through every pose. Measure
    // projection along the attachment normal in the moving rib or pelvis frame.
    const ids=patch.sort((a,b)=>sign*(vertices.getZ(b)-vertices.getZ(a))).slice(0,10);
    assert.equal(ids.length,10);
    const depth=ids.reduce((sum,i)=>sum+sign*(vertices.getZ(i)-anchor),0);
    samples.push({chest,ratio(){
      const local=bone.matrixWorld.clone().multiply(inverseBind).invert().multiply(mesh.matrixWorld);
      return ids.reduce((sum,i)=>sum+sign*(mesh.getVertexPosition(i,point).applyMatrix4(local).z-anchor),0)/depth;
    }});
  }
  for(const clip of animations.filter(c=>/Lineup|PopUp|Settle/.test(c.name))){
    const action=mixer.clipAction(clip).play();action.paused=true;
    for(let i=0;i<=90;i++){
      action.time=clip.duration*i/90;mixer.update(0);rider.updateMatrixWorld(true);
      for(const s of samples){
        const ratio=s.ratio();
        assert.ok(s.chest?ratio>.94 && ratio<1.06:ratio>.92 && ratio<1.14,
          clip.name+' '+(s.chest?'chest':'glute')+' depth ratio '+ratio+' at '+action.time);
      }
    }
    action.stop();
  }
});
