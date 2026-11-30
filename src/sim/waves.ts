/** Shared analytic reef break. Metres / seconds; +z is shoreward. */
export const WAVE = Object.freeze({
  speed: 3.5,
  spacing: 52,
  origin: -10,
  height: 2.8,
  frontWidth: 4.6,
  backWidth: 9,
  crestAngle: 0.15,
});

export interface WaveSample {
  height: number;
  dx: number;
  dz: number;
  crestZ: number;
  face: number;
  breaking: number;
  energy: number;
  waveIndex: number;
}

export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const smoothstep = (a: number, b: number, x: number) => {
  const n = clamp((x - a) / (b - a), 0, 1);
  return n * n * (3 - 2 * n);
};

export function crestOffset(x: number, direction: 1 | -1 = 1): number {
  const u = x * direction;
  return WAVE.crestAngle * u + Math.sin(u * 0.055) * 0.65;
}

export function crestPosition(x: number, time: number, waveIndex: number, direction: 1 | -1 = 1): number {
  return WAVE.origin + time * WAVE.speed + waveIndex * WAVE.spacing + crestOffset(x, direction);
}

function field(x: number, z: number, time: number, direction: 1 | -1): Omit<WaveSample, 'dx' | 'dz'> {
  const u = x * direction;
  const center = WAVE.origin + time * WAVE.speed + crestOffset(x, direction);
  const waveIndex = Math.floor((z - center + WAVE.spacing * 0.5) / WAVE.spacing);
  const crestZ = center + waveIndex * WAVE.spacing;
  const face = z - crestZ;
  // The wave shoals over the reef and dissipates in the shallow inside water.
  const shelf = smoothstep(-54, -24, crestZ) * (1 - smoothstep(38, 67, crestZ));
  const shoulder = smoothstep(-38, -22, u) * (1 - smoothstep(31, 55, u));
  const amplitude = WAVE.height * shelf * shoulder * (0.9 + 0.1 * Math.cos(u * 0.045));
  const width = face < 0 ? WAVE.backWidth : WAVE.frontWidth;
  const crest = Math.exp(-Math.pow(face / width, 2));
  const trough = Math.exp(-Math.pow((face - 9) / 5, 2));
  const ripple = Math.sin(u * 0.38 + z * 0.24 - time * 0.7) * 0.035
    + Math.sin(u * 0.13 - z * 0.43 + time * 0.58) * 0.025;
  const height = amplitude * (crest - 0.13 * trough) + ripple;
  // The lip peels down the line instead of breaking everywhere simultaneously.
  const peel = -22 + (crestZ + 10) * 0.72;
  const breaking = (1 - smoothstep(peel - 3, peel + 3, u)) * shelf * shoulder;
  const energy = amplitude / WAVE.height * Math.exp(-Math.pow(face / 12, 2));
  return { height, crestZ, face, breaking, energy, waveIndex };
}

export function sampleWave(x: number, z: number, time: number, direction: 1 | -1 = 1): WaveSample {
  const sample = field(x, z, time, direction);
  const delta = 0.06;
  return {
    ...sample,
    dx: (field(x + delta, z, time, direction).height - field(x - delta, z, time, direction).height) / (2 * delta),
    dz: (field(x, z + delta, time, direction).height - field(x, z - delta, time, direction).height) / (2 * delta),
  };
}

/** Same field as the CPU. p is world (x,z); result is height, face, breaking, energy. */
export const WAVE_GLSL = /* glsl */ `
vec4 waveInfo(vec2 p, float t, float direction) {
  float u = p.x * direction;
  float center = -10.0 + t * 3.5 + 0.15 * u + sin(u * 0.055) * 0.65;
  float index = floor((p.y - center + 26.0) / 52.0);
  float crestZ = center + index * 52.0;
  float face = p.y - crestZ;
  float shelf = smoothstep(-54.0, -24.0, crestZ) * (1.0 - smoothstep(38.0, 67.0, crestZ));
  float shoulder = smoothstep(-38.0, -22.0, u) * (1.0 - smoothstep(31.0, 55.0, u));
  float amplitude = 2.8 * shelf * shoulder * (0.9 + 0.1 * cos(u * 0.045));
  float width = face < 0.0 ? 9.0 : 4.6;
  float crest = exp(-pow(face / width, 2.0));
  float trough = exp(-pow((face - 9.0) / 5.0, 2.0));
  float ripple = sin(u * 0.38 + p.y * 0.24 - t * 0.7) * 0.035
    + sin(u * 0.13 - p.y * 0.43 + t * 0.58) * 0.025;
  float height = amplitude * (crest - 0.13 * trough) + ripple;
  float peel = -22.0 + (crestZ + 10.0) * 0.72;
  float breaking = (1.0 - smoothstep(peel - 3.0, peel + 3.0, u)) * shelf * shoulder;
  float energy = amplitude / 2.8 * exp(-pow(face / 12.0, 2.0));
  return vec4(height, face, breaking, energy);
}
float waveHeight(vec2 p, float t, float direction) {
  return waveInfo(p, t, direction).x;
}
`;
