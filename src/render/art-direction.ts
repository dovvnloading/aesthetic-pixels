/** Original AFTERTIDE palette studies. No external artwork or textures. */
export type LightMode = 'day' | 'dusk' | 'moon';
export type StudyMode = 'a' | 'b' | 'c';
export interface ArtPalette {
  deep: string; water: string; shallow: string; foam: string;
  sand: string; stone: string; grass: string; leaf: string;
  sun: string; ambient: string; sky: string; light: number;
}
export const PALETTES: Record<LightMode, ArtPalette> = {
  day: { deep: '#14677a', water: '#289c9c', shallow: '#83d2b5', foam: '#f5f2cd', sand: '#e7d5a1', stone: '#aa946b', grass: '#75976a', leaf: '#3f765b', sun: '#fff1ce', ambient: '#b8dfd5', sky: '#7cbdb6', light: 2.5 },
  dusk: { deep: '#3b526f', water: '#6c8e9b', shallow: '#aec8b7', foam: '#ffe1b7', sand: '#e5bb8f', stone: '#997b70', grass: '#727e6a', leaf: '#4d6665', sun: '#ffc18b', ambient: '#a8a8c6', sky: '#b1b6bc', light: 2.1 },
  moon: { deep: '#132c47', water: '#254a64', shallow: '#527f89', foam: '#b8d6cb', sand: '#889a99', stone: '#515e70', grass: '#4d6d68', leaf: '#304d52', sun: '#bedbdc', ambient: '#6f8da6', sky: '#17344a', light: 1.6 },
};
export const STUDIES: Record<StudyMode, Partial<ArtPalette>> = {
  a: {},
  b: { deep: '#194768', water: '#328781', shallow: '#9ac6a3', foam: '#f2eed1', grass: '#7c9566', sand: '#e0cb98' },
  c: { deep: '#4b5d77', water: '#759b9d', shallow: '#c5d4b6', foam: '#ffe3bc', sand: '#e7c59c', sun: '#ffd2a0', ambient: '#c6bdc4' },
};
export const ART_DIRECTION = {
  name: 'Sun-washed coastal diorama', seed: 719, cameraAngleDegrees: 57,
  worldHeight: 62, desktopPixelScale: 2, portraitPixelScale: 1,
  coast: [
    [-85, -100], [-27, -100], [-27, -66], [-30, -53],
    [-25, -43], [-24, -36], [-20, -29], [-22, -20],
    [-29, -12], [-34, -5], [-36, 5], [-32, 14],
    [-36, 23], [-46, 33], [-58, 36], [-76, 29], [-85, 12],
  ] as [number, number][],
} as const;
