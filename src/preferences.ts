export type Light = 'day' | 'dusk' | 'moon';
export interface Preferences {
  version: 1; rider: 'female' | 'male'; sound: boolean; volume: number; assist: boolean;
  music: number; coast: number; board: number;
  reducedMotion: boolean; hints: boolean; light: Light; direction: 1 | -1;
}
export const PREFERENCE_KEY = 'aftertide.comfort.v1';
function readLevel(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
}
export function readPreferences(raw: string | null, reducedMotion = false): Preferences {
  const defaults: Preferences = { version: 1, rider: 'female', sound: false, volume: .55, music: 1, coast: 1, board: 1, assist: true, reducedMotion, hints: true, light: 'day', direction: 1 };
  if (!raw) return defaults;
  try {
    const p = JSON.parse(raw);
    if (!p || p.version !== 1) return defaults;
    return { version: 1, rider: p.rider === 'male' ? 'male' : 'female',
      sound: typeof p.sound === 'boolean' ? p.sound : defaults.sound,
      volume: readLevel(p.volume, defaults.volume),
      music: readLevel(p.music, defaults.music),
      coast: readLevel(p.coast, defaults.coast),
      board: readLevel(p.board, defaults.board),
      assist: typeof p.assist === 'boolean' ? p.assist : defaults.assist,
      reducedMotion: typeof p.reducedMotion === 'boolean' ? p.reducedMotion : defaults.reducedMotion,
      hints: typeof p.hints === 'boolean' ? p.hints : defaults.hints,
      light: ['day','dusk','moon'].includes(p.light) ? p.light : 'day',
      direction: p.direction === -1 ? -1 : 1,
    };
  } catch { return defaults; }
}
