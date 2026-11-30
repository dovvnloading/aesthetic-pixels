/** Original AFTERTIDE palette studies. No external artwork or textures. */
export type LightMode = 'day' | 'dusk' | 'moon';
export type StudyMode = 'a' | 'b' | 'c';
export interface ArtPalette {
  deep: string; water: string; shallow: string; foam: string;
  sand: string; stone: string; grass: string; leaf: string;
  sun: string; ambient: string; sky: string; light: number;
}
export const PALETTES: Record<LightMode, ArtPalette> = {
  day: { deep: '#104d57', water: '#27877d', shallow: '#8bceb1', foam: '#fff2d2', sand: '#e2bc7d', stone: '#a17d56', grass: '#66945d', leaf: '#2f6c4e', sun: '#ffe4b3', ambient: '#a9d3ce', sky: '#78b4ab', light: 3.0 },
  dusk: { deep: '#3b526f', water: '#6c8e9b', shallow: '#aec8b7', foam: '#ffe1b7', sand: '#e5bb8f', stone: '#997b70', grass: '#727e6a', leaf: '#4d6665', sun: '#ffc18b', ambient: '#a8a8c6', sky: '#b1b6bc', light: 2.1 },
  moon: { deep: '#132c47', water: '#254a64', shallow: '#527f89', foam: '#b8d6cb', sand: '#889a99', stone: '#515e70', grass: '#4d6d68', leaf: '#304d52', sun: '#bedbdc', ambient: '#6f8da6', sky: '#17344a', light: 1.6 },
};
export const STUDIES: Record<StudyMode, Partial<ArtPalette>> = {
  a: {},
  b: { deep: '#194768', water: '#328781', shallow: '#9ac6a3', foam: '#f2eed1', grass: '#7c9566', sand: '#e0cb98' },
  c: { deep: '#4b5d77', water: '#759b9d', shallow: '#c5d4b6', foam: '#ffe3bc', sand: '#e7c59c', sun: '#ffd2a0', ambient: '#c6bdc4' },
};
export const ART_DIRECTION = {
  name: 'Sunwashed surf island', seed: 719, cameraAngleDegrees: 38,
  worldHeight: 46, desktopPixelScale: 2, portraitPixelScale: 1,
  coast: [
    [-58, -39], [-52, -49], [-41, -51], [-34, -46],
    [-31, -38], [-24, -31], [-23, -23], [-27, -17],
    [-27, -8], [-25, 4], [-28, 15], [-34, 20],
    [-34, 31], [-42, 40], [-52, 36], [-58, 22], [-62, -4],
  ] as [number, number][],
} as const;
