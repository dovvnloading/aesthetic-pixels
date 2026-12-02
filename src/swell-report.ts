import { sampleWave, WAVE } from './sim/waves.ts';
import type { SurfState } from './sim/surf.ts';
import {endlessField} from './sim/endless-wave.ts';

import inkUrl from './art/interface/forecast-ink.webp';
const ink = new Image();
ink.src = inkUrl;

/** A forward sample of the actual wave train at the board, in metres. */
export function drawForecast(canvas:HTMLCanvasElement,s:SurfState) {
  const ctx=canvas.getContext('2d');
  if (!ctx || !ink.complete || !ink.naturalWidth) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  for (let x = 2; x < width - 2; x += 3) {
    const step = 100 * (x - 2) / (width - 4);
    const surface = s.endless
      ? endlessField(s.x, s.z - step * .7, s.time + step * .12, s.breakDirection)
      : sampleWave(s.x, s.z, s.time + step * .38, s.breakDirection);
    const y = height * (.85 - surface.height / WAVE.height * .68);
    ctx.drawImage(ink, x, y, 4, 4);
  }
}
