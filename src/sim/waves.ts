import {endlessField,ENDLESS_GLSL} from './endless-wave.ts';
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

export const NEAR_WATER_STEP=.25;
// The reef has a long green shoulder and a fading inside section on either break.
export const REEF = { shoulderFade:94, shoulderEnd:130, insideFade:84, insideEnd:122, outside:-40 } as const;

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
  return WAVE.crestAngle * u + Math.sin(u * 0.14) * 1.1 + Math.sin(u * .41) * .26;
}

export function crestGradient(x: number, direction: 1 | -1): number {
  const u = x * direction;
  return direction * (WAVE.crestAngle + .154 * Math.cos(u * .14) + .1066 * Math.cos(u * .41));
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
  const shelf = smoothstep(-54, -24, crestZ) * (1 - smoothstep(REEF.insideFade, REEF.insideEnd, crestZ));
  const shoulder = smoothstep(-38, -22, u) * (1 - smoothstep(REEF.shoulderFade, REEF.shoulderEnd, u));
  const peel = -20 + (crestZ + 10) * 0.72;
  const peak = Math.exp(-Math.pow((u - peel) / 12, 2));
  const set = .96 + .04 * Math.cos(waveIndex * 1.72);
  const amplitude = WAVE.height * shelf * shoulder * set * (.82 + .20 * peak + .045 * Math.cos(u * .28 + waveIndex));
  const width = face < 0 ? WAVE.backWidth : WAVE.frontWidth;
  const crest = Math.exp(-Math.pow(face / width, 2));
  const trough = Math.exp(-Math.pow((face - 9) / 5, 2));
  const ripple = Math.sin(u * 0.38 + z * 0.24 - time * 0.7) * 0.035
    + Math.sin(u * 0.13 - z * 0.43 + time * 0.58) * 0.025;
  const packet = .60 + .40 * Math.sin(.21*u - .16*z + .51*time);
  const chop = packet * (.036*Math.sin(.86*u+.92*z-3.35*time)
    + .022*Math.sin(-1.08*u+.72*z-3.57*time+.7));
  const height = amplitude * (crest - 0.13 * trough) + ripple + chop;
  // The lip peels down the line instead of breaking everywhere simultaneously.
  const breaking = (1 - smoothstep(peel - 3, peel + 3, u)) * shelf * shoulder;
  const energy = amplitude / WAVE.height * Math.exp(-Math.pow(face / 12, 2));
  return { height, crestZ, face, breaking, energy, waveIndex };
}

export function waterHeight(x:number,z:number,time:number,direction:1|-1,endless=false){
  return endless?endlessField(x,z,time,direction).height:field(x,z,time,direction).height;
}

/** Upper surface of the reef and its peeling lip along a camera sightline. */
export function crestSurface(x:number,z:number,time:number,direction:1|-1,endless=false){
  const wave=endless?endlessField(x,z,time,direction):field(x,z,time,direction);
  if(endless){
    // Cover the rendered whitewater arc, including its 12 mm surface offset.
    // Horizontal chop can move the sheet up to 0.56 m off the crest.
    if(wave.face< -1.02||wave.face>3.45)return wave.height;
    const swellAtCrest=wave.energy*Math.exp(wave.face*wave.face/169);
    return wave.height+.012+1.22*(.022+.065*wave.breaking)*swellAtCrest;
  }
  // The whitewater sheet extends from the crest to at most 3.4 m shoreward.
  const lip=smoothstep(-1.05,-.25,wave.face)*(1-smoothstep(1.8,3.5,wave.face));
  return wave.height+lip*wave.breaking*wave.energy*.46;
}

// Water particles surge shoreward under the crest and draw back in the trough.
// The signed change in slope gives a bounded orbital excursion over a swell.
export function orbitalCurrent(x:number,z:number,time:number,direction:1|-1){
  const center=WAVE.origin+time*WAVE.speed+crestOffset(x,direction);
  const index=Math.round((z-center)/WAVE.spacing),crest=center+index*WAVE.spacing;
  const face=z-crest,width=WAVE.backWidth+(WAVE.frontWidth-WAVE.backWidth)*smoothstep(-2,2,face);
  const shelf=smoothstep(-54,-24,crest)*(1-smoothstep(REEF.insideFade,REEF.insideEnd,crest));
  const q=face/width;
  const speed=1.8*WAVE.height*WAVE.speed/(width*width)*(1-2*q*q)*Math.exp(-q*q)*shelf;
  return {x:-crestGradient(x,direction)*speed,z:speed};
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
uniform float endless;
${ENDLESS_GLSL}
float reefCrest(float u, float t, float index) {
  return -10.0 + t * 3.5 + index * 52.0 + .15 * u + 1.1 * sin(u * .14) + .26 * sin(u * .41);
}
vec4 waveInfo(vec2 p, float t, float direction) {
  if(endless>.5)return endlessField(p,t,direction);
  float u = p.x * direction;
  float center = reefCrest(u, t, 0.0);
  float index = floor((p.y - center + 26.0) / 52.0);
  float crestZ = center + index * 52.0;
  float face = p.y - crestZ;
  float shelf = smoothstep(-54.0, -24.0, crestZ) * (1.0 - smoothstep(${REEF.insideFade}.0, ${REEF.insideEnd}.0, crestZ));
  float shoulder = smoothstep(-38.0, -22.0, u) * (1.0 - smoothstep(${REEF.shoulderFade}.0, ${REEF.shoulderEnd}.0, u));
  float peel = -20.0 + (crestZ + 10.0) * 0.72;
  float peak = exp(-(u-peel)*(u-peel)/144.0);
  float setHeight = .96 + .04*cos(index*1.72);
  float amplitude = 2.8 * shelf * shoulder * setHeight * (.82+.20*peak+.045*cos(u*.28+index));
  float width = face < 0.0 ? 9.0 : 4.6;
  float crest = exp(-(face * face) / (width * width));
  float trough = exp(-(face - 9.0) * (face - 9.0) / 25.0);
  float ripple = sin(u * 0.38 + p.y * 0.24 - t * 0.7) * 0.035
    + sin(u * 0.13 - p.y * 0.43 + t * 0.58) * 0.025;
  float packet=.60+.40*sin(.21*u-.16*p.y+.51*t);
  float chop=packet*(.036*sin(.86*u+.92*p.y-3.35*t)+.022*sin(-1.08*u+.72*p.y-3.57*t+.7));
  float height = amplitude * (crest - 0.13 * trough) + ripple + chop;
  float breaking = (1.0 - smoothstep(peel - 3.0, peel + 3.0, u)) * shelf * shoulder;
  float energy = amplitude / 2.8 * exp(-face * face / 144.0);
  return vec4(height, face, breaking, energy);
}
float waveHeight(vec2 p, float t, float direction) {
  return waveInfo(p, t, direction).x;
}
`;
