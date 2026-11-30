import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from '../src/art/plover-surfer.glb?url';
import { SurfSimulation } from '../src/sim/surf.ts';
import { replayInput } from '../src/qa/replay-input.ts';
import { createRider } from '../src/render/rider.ts';
import { createSurferAnimator } from '../src/render/surfer-animation.ts';

export async function inspection(asset=url,direction:1|-1=1) {
  const {scene:body,animations} = await new GLTFLoader().loadAsync(asset);
  const mesh=body.getObjectByName('Mesh0') as THREE.SkinnedMesh;
  mesh.castShadow=true;
  const animator=createSurferAnimator(body,animations,mesh.skeleton);
  const {rider}=createRider(animator);
  let simulation=new SurfSimulation(direction),tick=-1;
  const mixer=new THREE.AnimationMixer(body);
  const scene=new THREE.Scene();
  scene.background=new THREE.Color('#35424a');
  const sky=new THREE.HemisphereLight(0xfff4e5,0xb4c4db,1.65);
  const key=new THREE.DirectionalLight(0xfff1d6,2.0);
  key.position.set(-2,4,3);
  scene.add(rider,sky,key);
  const render=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.002;
  Object.assign(key.shadow.camera,{left:-1.8,right:1.8,top:1.8,bottom:-1.8,near:.1,far:10});
  key.shadow.camera.updateProjectionMatrix();
  render.shadowMap.enabled=true;render.shadowMap.type=THREE.PCFShadowMap;
  render.setSize(720,440);
  const camera=new THREE.OrthographicCamera(-1.37,1.37,.837,-.837,.01,12);
  const views={side:[-4,.58,.15],rail:[-4,.035,.04],stern:[1.45,.43,-3.4],bow:[-1.65,1.23,2.8],above:[-.2,4,.01],below:[-1.3,-2.7,1.0]};
  const originalMaterial=mesh.material;
  let weightMaterial:THREE.MeshStandardMaterial|undefined;
  function showWeights(){
    if(!weightMaterial){
      const palette:Record<string,THREE.Color>={
        Ribcage:new THREE.Color('#59c5b0'),LeftPectoral:new THREE.Color('#fa9c48'),
        RightPectoral:new THREE.Color('#d87952'),LeftGlute:new THREE.Color('#87a9ed'),RightGlute:new THREE.Color('#ad84d5'),
      };
      const g=mesh.geometry,colors=[],neutral=new THREE.Color('#505a62');
      for(let i=0;i<g.attributes.position.count;i++){
        const color=neutral.clone();
        for(let j=0;j<4;j++){
          const name=mesh.skeleton.bones[g.attributes.skinIndex.getComponent(i,j)].name;
          if(palette[name]){
            const w=g.attributes.skinWeight.getComponent(i,j);
            color.r+=w*(palette[name].r-neutral.r);color.g+=w*(palette[name].g-neutral.g);color.b+=w*(palette[name].b-neutral.b);
          }
        }
        colors.push(color.r,color.g,color.b);
      }
      g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      weightMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
    }
    mesh.material=weightMaterial;
  }
  return function shot(clip:string,phase:number,angle:keyof typeof views | "LeftHand" | "RightHand" | "LeftFoot" | "RightFoot" | "hipFront" | "hipRear" | "chest" | "glutes", raw=false, weights=false) {
    if(weights)showWeights();else mesh.material=originalMaterial;
    if(clip==='Bind'){
      mixer.stopAllAction();mesh.skeleton.pose();mesh.morphTargetInfluences?.fill(0);tick=-1;
    }else if(clip==='Replay'){
      if(tick<0 || phase<tick){mixer.stopAllAction();simulation=new SurfSimulation(direction);tick=0;animator.update(simulation.state);}
      while(tick<phase){simulation.step(replayInput(tick,direction),1/60);tick++;animator.update(simulation.state);}
    }else{
      tick=-1;mixer.stopAllAction();
      const animation=animations.find(a=>a.name===clip)!;
      const action=mixer.clipAction(animation).play();
      action.paused=true;action.time=animation.duration*phase;mixer.update(0);
    }
    let center=clip.startsWith('Carve')||clip==='Trim'?.76:.46;
    if(clip==='Replay')center=.56;
    if(angle==='above'||angle==='below') center=.18;
    if(angle==='rail')center=.07;
    if(angle==='stern')center=.24;
    camera.up.set(0,1,0);
    const wristView=angle==='LeftHand'||angle==='RightHand';
    const close=angle==='LeftFoot'||angle==='RightFoot';
    const hipView=angle==='hipFront'||angle==='hipRear';
    const tissueView=angle==='chest'||angle==='glutes';
    if(tissueView){
      rider.updateMatrixWorld(true);
      const pelvis=mesh.skeleton.getBoneByName('Hips')!;
      const center=pelvis.getWorldPosition(new THREE.Vector3());
      const right=new THREE.Vector3(1,0,0).applyQuaternion(pelvis.getWorldQuaternion(new THREE.Quaternion()));
      right.y=0;right.normalize();
      const forward=right.clone().cross(camera.up);
      if(angle==='chest')center.lerp(mesh.skeleton.getBoneByName('neck')!.getWorldPosition(new THREE.Vector3()),.84);
      else center.y+=.09;
      camera.position.copy(center).addScaledVector(right,angle==='chest'?-2.7:2.05)
        .addScaledVector(forward,angle==='chest'?2.0:-3.05);
      camera.position.y+=angle==='chest'?.65:.82;camera.lookAt(center);
    }else if(wristView){
      rider.updateMatrixWorld(true);
      const hand=mesh.skeleton.getBoneByName(angle)!.getWorldPosition(new THREE.Vector3());
      const tip=mesh.skeleton.getBoneByName(angle+'_End')!.getWorldPosition(new THREE.Vector3());
      const chest=mesh.skeleton.getBoneByName('Spine01')!.getWorldPosition(new THREE.Vector3());
      const outward=hand.clone().sub(chest);outward.y=0;outward.normalize();
      hand.lerp(tip,.18);
      camera.position.copy(hand).addScaledVector(outward,2.4);camera.position.y+=.81;
      camera.lookAt(hand);
    }else if(hipView){
      rider.updateMatrixWorld(true);
      const pelvis=mesh.skeleton.getBoneByName('Hips')!.getWorldPosition(new THREE.Vector3());
      camera.position.copy(pelvis).add(new THREE.Vector3(...(angle==='hipFront'?views.bow:views.stern)));
      camera.lookAt(pelvis);
    }else if(close){
      rider.updateMatrixWorld(true);
      const ankle=mesh.skeleton.getBoneByName(angle)!.getWorldPosition(new THREE.Vector3());
      const toe=mesh.skeleton.getBoneByName(angle.replace('Foot','ToeBase'))!.getWorldPosition(new THREE.Vector3());
      ankle.lerp(toe,.22);
      camera.position.copy(ankle).add(new THREE.Vector3(angle==='LeftFoot'?2.8:-2.8,.44,1.06));
      camera.lookAt(ankle);
    }else{
      camera.position.fromArray(views[angle]);camera.position.y+=center;
      if(angle==='above')camera.up.set(1,0,0);
      camera.lookAt(0,center,0);
    }
    camera.zoom=wristView?4.65:tissueView?(angle==='chest'?1.85:2.15):hipView?2.7:close?3.9:clip==='Replay'?.83:1;camera.updateProjectionMatrix();
    render.render(scene,camera);
    return raw?render.domElement:render.domElement.toDataURL('image/png').split(',')[1];
  }
}
