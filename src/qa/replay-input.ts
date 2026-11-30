import type { SurfInput } from '../sim/surf.ts';

const IDLE: SurfInput = { steer: 0, paddle: false, trim: 0, kickOut: false, assist: false };

/** Inputs shared by the filmed ride and the contact checks. */
export function replayInput(tick: number, direction: 1 | -1): SurfInput {
  if (tick < 270) return { ...IDLE, paddle: true };
  if (tick >= 330 && tick < 390) return { ...IDLE, steer: -0.8 * direction };
  if (tick >= 390 && tick < 480) return { ...IDLE, steer: 0.8 * direction };
  if (tick >= 480 && tick < 528) return { ...IDLE, steer: -0.25 * direction };
  if (tick === 552) return { ...IDLE, kickOut: true };
  return IDLE;
}
