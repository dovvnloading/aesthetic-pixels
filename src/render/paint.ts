import * as THREE from 'three';
import day from '../art/day.webp';
import dusk from '../art/dusk.webp';
import moon from '../art/moon.webp';
import seaLace from '../art/sea-lace.webp';
import foamBreakup from '../art/foam-breakup.webp';
import buoy from '../art/course-buoy.webp';

export const art = { day, dusk, moon, foamBreakup, seaLace, buoy };
export type LightMode = 'day' | 'dusk' | 'moon';
export type StudyMode = 'a' | 'b' | 'c';

export async function loadPaintings() {
  const loader = new THREE.TextureLoader();
  const entries = await Promise.all(Object.entries(art).map(async ([name, url]) => {
    const texture = await loader.loadAsync(url);
    // Custom painterly shaders work in the paintings' display-referred colour space.
    texture.flipY = false;
    texture.colorSpace = THREE.NoColorSpace;
    if(name==='buoy'){texture.flipY=true;texture.colorSpace=THREE.SRGBColorSpace}
    if (name === 'seaLace' || name === 'foamBreakup') texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
    return [name, texture] as const;
  }));
  return Object.fromEntries(entries) as Record<keyof typeof art, THREE.Texture>;
}
export type Paintings = Awaited<ReturnType<typeof loadPaintings>>;
