import * as THREE from 'three';
import {waterHeight} from '../sim/waves.ts';
import type {SurfState} from '../sim/surf.ts';
import type {createWater} from './water.ts';

/** Reflect the animated rider and board about the local tangent of the swell.
 * A small square camera covers just the subject, including in portrait. */
export function createRiderReflection(sea:ReturnType<typeof createWater>['uniforms']){
  const target=new THREE.WebGLRenderTarget(256,256,{
    minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true,
  });
  sea.riderReflection.value=target.texture;
  const camera=new THREE.PerspectiveCamera(30,1,.12,120);
  camera.layers.set(1);
  const surface=new THREE.Vector3(),normal=new THREE.Vector3(),subject=new THREE.Vector3();
  function draw(gl:THREE.WebGLRenderer,scene:THREE.Scene,eye:THREE.Vector3,s:SurfState){
    const h=(dx:number,dz:number)=>waterHeight(s.x+dx,s.z+dz,s.time,s.breakDirection,s.endless);
    surface.set(s.x,h(0,0),s.z);
    normal.set(h(-.15,0)-h(.15,0),.30,h(0,-.15)-h(0,.15)).normalize();
    sea.reflectionPlane.value.set(normal.x,normal.y,normal.z,-normal.dot(surface));
    camera.position.copy(eye).sub(surface).reflect(normal).add(surface);
    subject.copy(surface);subject.y+=.65;
    camera.lookAt(subject);
    // Keep an ample border for the bow, the carving pose and the mip filter.
    camera.fov=THREE.MathUtils.radToDeg(2*Math.atan2(2.45,camera.position.distanceTo(subject)));
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    sea.reflectionProjection.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    gl.setRenderTarget(target);gl.setClearColor(0,0);gl.render(scene,camera);
    gl.setRenderTarget(null);gl.setClearColor(0x598f9a,1);
  }
  return {draw};
}
