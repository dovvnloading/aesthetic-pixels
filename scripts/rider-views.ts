import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from '../src/art/plover-surfer.glb?url';
import { SurfSimulation } from '../src/sim/surf.ts';
import { replayInput } from '../src/qa/lab.ts';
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
  return function shot(clip:string,phase:number,angle:keyof typeof views | "LeftFoot" | "RightFoot" | "hipFront" | "hipRear", raw=false) {
    if(clip==='Replay'){
      if(tick<0 || phase<tick){simulation=new SurfSimulation(direction);tick=0;animator.update(simulation.state);}
      while(tick<phase){simulation.step(replayInput(tick,direction),1/60);tick++;animator.update(simulation.state);}
    }else{
      mixer.stopAllAction();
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
    const close=angle==='LeftFoot'||angle==='RightFoot';
    const hipView=angle==='hipFront'||angle==='hipRear';
    if(hipView){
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
    camera.zoom=hipView?2.7:close?3.9:clip==='Replay'?.83:1;camera.updateProjectionMatrix();
    render.render(scene,camera);
    return raw?render.domElement:render.domElement.toDataURL('image/png').split(',')[1];
  }
}
