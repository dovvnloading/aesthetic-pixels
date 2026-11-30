export type Light = 'day' | 'dusk' | 'moon';
export interface Preferences {
  version: 1; sound: boolean; volume: number; assist: boolean;
  reducedMotion: boolean; hints: boolean; light: Light; direction: 1 | -1;
}
export const PREFERENCE_KEY = 'aftertide.comfort.v1';
export function readPreferences(raw: string | null, reducedMotion = false): Preferences {
  const defaults: Preferences = { version: 1, sound: false, volume: .55, assist: true, reducedMotion, hints: true, light: 'day', direction: 1 };
  if (!raw) return defaults;
  try {
    const p = JSON.parse(raw);
    if (!p || p.version !== 1) return defaults;
    return { version: 1,
      sound: typeof p.sound === 'boolean' ? p.sound : defaults.sound,
      volume: typeof p.volume === 'number' && Number.isFinite(p.volume) ? Math.max(0, Math.min(1, p.volume)) : defaults.volume,
      assist: typeof p.assist === 'boolean' ? p.assist : defaults.assist,
      reducedMotion: typeof p.reducedMotion === 'boolean' ? p.reducedMotion : defaults.reducedMotion,
      hints: typeof p.hints === 'boolean' ? p.hints : defaults.hints,
      light: ['day','dusk','moon'].includes(p.light) ? p.light : 'day',
      direction: p.direction === -1 ? -1 : 1,
    };
  } catch { return defaults; }
}
