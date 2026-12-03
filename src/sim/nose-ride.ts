import {clamp} from './waves.ts';

export const crossSteps = 4;
export interface NoseState {
  walk: number;       // Continuous footfall phase, from trim to hang five.
  support: number;    // How far forward the current section can carry the rider.
  strain: number;     // Accumulating loss of trim gives time to step back.
  stumbled: boolean;
}
export const initialNose = (): NoseState => ({walk:0,support:1,strain:0,stumbled:false});

// The bow starts pushing water before enough drag accumulates for a stumble.
export function bowPressure(nose?:NoseState){
  if(!nose)return 0;
  const excess=clamp((nose.walk/crossSteps-nose.support+.065)*2.8,0,1);
  return Math.max(excess*.62,nose.strain);
}

export function advanceNose(previous:NoseState, hold:boolean, face:number, energy:number, turn:number, dt:number): NoseState {
  // The steep forward shoulder supplies lift. The flats, back of the wave and
  // sustained turns take it away. Use a periodic profile across the swell seam.
  const shoulder = .5 + .5*Math.cos((face-4)*Math.PI/16);
  const available = clamp(.34 + .72*shoulder + .40*(energy-.69) - .52*Math.abs(turn), .16, 1.14);
  const support = previous.support + (available-previous.support)*(1-Math.exp(-2.2*dt));
  const forward = hold && !previous.stumbled;
  const walk = clamp(previous.walk + dt*(forward ? 1.42 : -2.65),0,crossSteps);
  const load = walk/crossSteps;
  const surplus = load-support;
  const strain = clamp(previous.strain + dt*(surplus>0 ? surplus*1.52 : surplus*2.6-.18),0,1);
  const stumbled = strain>=1 || (previous.stumbled && (hold || walk>0));
  return {walk,support,strain,stumbled};
}
