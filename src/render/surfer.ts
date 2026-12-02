import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import surferUrl from '../art/plover-surfer.glb?url';
import maleUrl from '../art/male-surfer.glb?url';
import type { Preferences } from '../preferences.ts';
import type { SurfState } from '../sim/surf.ts';
import { createSurferAnimator } from './surfer-animation.ts';

async function loadRig(url: string) {
  const { scene, animations } = await new GLTFLoader().loadAsync(url);
  const mesh = scene.getObjectByName('Mesh0') as THREE.SkinnedMesh;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  return createSurferAnimator(scene, animations, mesh.skeleton);
}

export async function loadSurfer() {
  const female = await loadRig(surferUrl);
  const body = new THREE.Group();
  body.add(female.body);
  let active = female;
  let male: typeof female | undefined;

  async function selectRider(choice: Preferences['rider']) {
    if (choice === 'male') male ??= await loadRig(maleUrl);
    const next = choice === 'male' ? male! : female;
    if (next === active) return;
    body.remove(active.body);
    next.body.traverse(part => { part.layers.mask = body.layers.mask; });
    body.add(next.body);
    active = next;
  }

  return { body, selectRider, update: (state: SurfState) => active.update(state) };
}
