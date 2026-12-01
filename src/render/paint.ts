import * as THREE from 'three';
import day from '../art/day.webp';
import dusk from '../art/dusk.webp';
import moon from '../art/moon.webp';
import seaLace from '../art/sea-lace.webp';
import foamBreakup from '../art/foam-breakup.webp';
import windRipples from '../art/wind-ripples.webp';
import reefBed from '../art/reef-bed.webp';
import buoy from '../art/course-buoy.webp';
import breakerFoam from '../art/breaker-foam.webp';
import waveGlass from '../art/wave-glass.webp';
import crestPlumes from '../art/crest-plumes.webp';
import crossSea from '../art/cross-sea.webp';
import spillingCrest from '../art/spilling-crest.webp';
import plankton from '../art/plankton.webp';

export const art = { day, dusk, moon, foamBreakup, seaLace, windRipples, crossSea, reefBed, breakerFoam, waveGlass, crestPlumes, spillingCrest, plankton, buoy };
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
    if(name==='spillingCrest'){texture.wrapS=THREE.MirroredRepeatWrapping;texture.anisotropy=4}
    if(name==='plankton'){texture.wrapS=texture.wrapT=THREE.MirroredRepeatWrapping;texture.anisotropy=4}
    if (['seaLace','foamBreakup','reefBed','breakerFoam','waveGlass'].includes(name)) texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
    if (name === 'windRipples' || name === 'crossSea') {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
    }
    return [name, texture] as const;
  }));
  return Object.fromEntries(entries) as Record<keyof typeof art, THREE.Texture>;
}
export type Paintings = Awaited<ReturnType<typeof loadPaintings>>;
