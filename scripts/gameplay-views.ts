import {CoastalRenderer} from '../src/render/renderer.ts';
import {loadSurfer} from '../src/render/surfer.ts';
import {loadPaintings} from '../src/render/paint.ts';
import {SurfSimulation} from '../src/sim/surf.ts';
import {replayInput} from '../src/qa/replay-input.ts';

// Render every simulation tick with the production camera. The capture clock
// stays at 60 fps even if the recording machine needs longer to draw a frame.
export async function gameplayFrames(direction:1|-1=1,lineup=false, rider:'female'|'male'='female', seatedTicks=0){
  const [paintings,surfer]=await Promise.all([loadPaintings(),loadSurfer()]);
  await surfer.selectRider(rider);
  const canvas=document.createElement('canvas');
  canvas.style.width='1600px';canvas.style.height='900px';
  document.body.append(canvas);
  const renderer=new CoastalRenderer(canvas,paintings,surfer),sim=new SurfSimulation(direction);
  const film=document.createElement('canvas');film.width=canvas.width;film.height=canvas.height;
  const context=film.getContext('2d')!;
  let tick=0;
  renderer.render(sim.state,0);
  return (target:number)=>{
    while(tick<target){
      sim.step(lineup || tick<seatedTicks ? undefined : replayInput(tick-seatedTicks,direction),1/60);
      renderer.render(sim.state,1/60);tick++;
    }
    context.drawImage(canvas,0,0);
    context.fillStyle='rgba(18,42,46,.72)';context.fillRect(22,film.height-55,155,33);
    context.font='17px system-ui';context.fillStyle='#fff6de';
    context.fillText('00:'+String(Math.floor(tick/60)).padStart(2,'0')+'.'+String(Math.floor((tick%60)*100/60)).padStart(2,'0')+'     1×',34,film.height-32);
    return film.toDataURL('image/jpeg',.95).split(',')[1];
  };
}
