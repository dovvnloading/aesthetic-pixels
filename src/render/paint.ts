import * as THREE from 'three';
import day from '../art/day.webp';
import dusk from '../art/dusk.webp';
import moon from '../art/moon.webp';
import rest from '../art/lineup.webp';
import paddle from '../art/paddle.webp';
import carve from '../art/carve.webp';
import seaLace from '../art/sea-lace.webp';
import spindrift from '../art/spindrift.png';

export const art = { day, dusk, moon, rest, paddle, carve, spindrift, seaLace };
export type LightMode = 'day' | 'dusk' | 'moon';
export type StudyMode = 'a' | 'b' | 'c';

export async function loadPaintings() {
  const loader = new THREE.TextureLoader();
  const entries = await Promise.all(Object.entries(art).map(async ([name, url]) => {
    const texture = await loader.loadAsync(url);
    // Custom painterly shaders work in the paintings' display-referred colour space.
    texture.flipY = false;
    texture.colorSpace = THREE.NoColorSpace;
    if (name === 'spindrift') texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    if (name === 'seaLace') texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
    return [name, texture] as const;
  }));
  return Object.fromEntries(entries) as Record<keyof typeof art, THREE.Texture>;
}
export type Paintings = Awaited<ReturnType<typeof loadPaintings>>;