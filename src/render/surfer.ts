import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import surferUrl from '../art/plover-surfer.glb?url';
import { createSurferAnimator } from './surfer-animation.ts';

import maleUrl from '../art/male-surfer.glb?url';
import type { Preferences } from '../preferences.ts';

export async function loadSurfer() {
  const { scene, animations } = await new GLTFLoader().loadAsync(surferUrl);
  const mesh = scene.getObjectByName('Mesh0') as THREE.SkinnedMesh;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  const animator = createSurferAnimator(scene, animations, mesh.skeleton);
  const original = { geometry: mesh.geometry, material: mesh.material };
  let male: THREE.SkinnedMesh | undefined;
  async function selectRider(choice: Preferences['rider']) {
    if (choice === 'male' && !male) {
      const asset = await new GLTFLoader().loadAsync(maleUrl);
      male = asset.scene.getObjectByName('Mesh0') as THREE.SkinnedMesh;
    }
    const selected = choice === 'male' ? male! : original;
    mesh.geometry = selected.geometry;
    mesh.material = selected.material;
  }
  return { ...animator, selectRider };
}
