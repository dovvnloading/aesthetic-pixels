import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import surferUrl from '../art/plover-surfer.glb?url';
import { createSurferAnimator } from './surfer-animation.ts';

export async function loadSurfer() {
  const { scene, animations } = await new GLTFLoader().loadAsync(surferUrl);
  const mesh = scene.getObjectByName('Mesh0') as THREE.SkinnedMesh;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  return createSurferAnimator(scene, animations, mesh.skeleton);
}
