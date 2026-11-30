import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';

const output=resolve(process.env.CAPTURE_DIR || 'docs/qa/contact-frames');
await mkdir(output,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage();
  await page.route('**/rider-review',r=>r.fulfill({contentType:'text/html',body:'<title>Rider review</title>'}));
  if(process.env.REFERENCE_GLB)await page.route('**/reference-rider.glb',route=>route.fulfill({path:resolve(process.env.REFERENCE_GLB),contentType:'model/gltf-binary'}));
  await page.goto(server.resolvedUrls.local[0]+'rider-review');
  await page.evaluate(async ([asset,direction])=>{
    window.shot=await(await import('/scripts/rider-views.ts')).inspection(asset,direction);
  },[process.env.REFERENCE_GLB?'/reference-rider.glb':undefined,process.argv.includes('--left')?-1:1]);
  if(process.argv.includes('--motion')){
    const movie=await page.evaluateHandle(()=>{
      const film=document.createElement('canvas');film.width=1080;film.height=440;
      const ctx=film.getContext('2d');
      return tick=>{
        ctx.drawImage(window.shot('Replay',tick,'bow',true),0,0,720,440);
        ctx.drawImage(window.shot('Replay',tick,'LeftFoot',true),720,0,360,220);
        ctx.drawImage(window.shot('Replay',tick,'RightFoot',true),720,220,360,220);
        ctx.font='14px system-ui';ctx.fillStyle='white';
        ctx.fillText('Left ankle',732,22);ctx.fillText('Right ankle',732,242);
        return film.toDataURL('image/jpeg',.95).split(',')[1];
      };
    });
    for(let tick=0;tick<=840;tick+=2){
      const frame=await movie.evaluate((render,t)=>render(t),tick);
      await writeFile(join(output,'frame-'+String(tick/2).padStart(4,'0')+'.jpg'),Buffer.from(frame,'base64'));
    }
  }else if(process.argv.includes('--hips')){
    // Fixed ticks keep the old and revised recoveries synchronized at 60 Hz.
    for(let tick=636;tick<=780;tick+=2){
      for(const angle of ['hipFront','hipRear','bow']){
        const frame=await page.evaluate(([t,view])=>window.shot('Replay',t,view),[tick,angle]);
        await writeFile(join(output,'tick-'+tick+'-'+angle+'.png'),Buffer.from(frame,'base64'));
      }
    }
  }else{
    const phases={
      LineupRight:[0],LineupLeft:[.25],PaddleOutRight:[.22,.43,.62,.82],
      Paddle:[0,.16,.30,.49,.7,.85],Catch:[.25,.5,.75],PopUp:[0,.20,.36,.50,.66,.82],
      Trim:[.25],CarveLeft:[.4],CarveRight:[.4],KickOut:[.5,.95],
      SettleRight:[.2,.38,.57,.79],PaddleOutLeft:[.46],SettleLeft:[.36],
    };
    const angles=process.argv.includes('--ankles')?['LeftFoot','RightFoot']:['side','bow','above','below','rail','stern'];
    for(const [clip,times] of Object.entries(phases)) for(const phase of times) for(const angle of angles){
      const data=await page.evaluate(args=>window.shot(...args),[clip,phase,angle]);
      await writeFile(join(output,clip+'-'+Math.round(phase*100)+'-'+angle+'.png'),Buffer.from(data,'base64'));
    }
  }
  console.log('Saved rider and board views to',output);
} finally {await browser.close();await server.close()}
