import { sampleWave, WAVE } from './sim/waves.ts';
import type { SurfState } from './sim/surf.ts';

export function crestCountdown(s:SurfState): number {
  const phase=((s.face % WAVE.spacing)+WAVE.spacing)%WAVE.spacing;
  return phase/WAVE.speed;
}

/** A forward sample of the actual wave train at the board, in metres. */
export function drawForecast(canvas:HTMLCanvasElement,s:SurfState) {
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const w=canvas.width,h=canvas.height;
  ctx.clearRect(0,0,w,h);ctx.strokeStyle='rgba(255,246,216,.20)';ctx.lineWidth=1.4;
  for(const y of [h*.25,h*.66,h*.91]) {
    ctx.beginPath();ctx.setLineDash([3,6]);ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();
  }
  ctx.setLineDash([]);
  const line=new Path2D();const pad=4;
  for(let i=0;i<=100;i++){
    const x=pad+(w-2*pad)*i/100;
    const sample=sampleWave(s.x,s.z,s.time+i*.38,s.breakDirection);
    const y=h*.85-sample.height/WAVE.height*h*.68;
    if(i===0)line.moveTo(x,y);else line.lineTo(x,y);
  }
  ctx.lineWidth=2.7;ctx.strokeStyle='#f3d393';ctx.stroke(line);
  line.lineTo(w-pad,h);line.lineTo(pad,h);line.closePath();
  const fill=ctx.createLinearGradient(0,0,0,h);fill.addColorStop(0,'rgba(249,211,143,.25)');fill.addColorStop(1,'rgba(249,211,143,0)');
  ctx.fillStyle=fill;ctx.fill(line);
}