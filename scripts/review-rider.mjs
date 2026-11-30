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
  const hull=process.argv.includes('--hull'),lineup=process.argv.includes('--lineup');
  const gameplay=hull || process.argv.includes('--gameplay');
  if(!gameplay)await page.evaluate(async ([asset,direction])=>{
    window.shot=await(await import('/scripts/rider-views.ts')).inspection(asset,direction);
  },[process.env.REFERENCE_GLB?'/reference-rider.glb':undefined,process.argv.includes('--left')?-1:1]);
  const wrists=process.argv.includes('--wrists');
  if(gameplay){
    const draw=await page.evaluateHandle(async ([direction,idle])=>(await import('/scripts/gameplay-views.ts')).gameplayFrames(direction,idle),
      [process.argv.includes('--left')?-1:1,lineup]);
    const ranges=hull?[[lineup?'lineup':'ride',0,lineup?360:960]]:[['pop-up',195,96],['return',624,192]];
    for(const [name,start,count] of ranges){
      const stride=hull?2:1;
      for(let i=0;i<count;i+=stride){
        const frame=await draw.evaluate((render,tick)=>render(tick),start+i);
        await writeFile(join(output,name+'-'+String(i/stride).padStart(4,'0')+'.jpg'),Buffer.from(frame,'base64'));
      }
    }
  }else if(wrists || process.argv.includes('--tissue')){
    const draw=await page.evaluateHandle(wrists=>{
      const film=document.createElement('canvas');film.width=1024;film.height=350;
      const ctx=film.getContext('2d');
      return (clip,phase,clock,weights)=>{
        for(const [i,view] of (wrists?['LeftHand','RightHand']:['chest','glutes']).entries()){
          ctx.drawImage(window.shot(clip,phase,view,true,weights),i*512,0,512,313);
        }
        ctx.fillStyle='#26353b';ctx.fillRect(0,313,1024,37);
        ctx.fillStyle='#f4ecdc';ctx.font='17px system-ui';
        ctx.fillText(wrists?'Left wrist':weights?'Ribcage and pectoral weights':'Chest',12,338);
        ctx.fillText(wrists?'Right wrist':weights?'Left and right gluteal weights':'Pelvis',524,338);
        if(!weights)ctx.fillText((clip==='Replay'?'Ride  ':'Lineup  ')+clock.toFixed(2)+' s',885,338);
        return film.toDataURL('image/jpeg',.96).split(',')[1];
      };
    },wrists);
    if(!wrists){
      const still=await draw.evaluate(fn=>fn('Bind',0,0,true));
      await writeFile(join(output,'weights.jpg'),Buffer.from(still,'base64'));
    }
    const idle=process.argv.includes('--left')?'LineupLeft':'LineupRight';
    for(let i=0;i<(wrists?420:631);i++){
      const lineup=i>=420,time=(lineup?i-420:i)/30;
      const frame=await draw.evaluate((fn,[clip,phase,t])=>fn(clip,phase,t,false),
        [lineup?idle:'Replay',lineup?time/7:2*i,time]);
      await writeFile(join(output,(wrists?'wrists-':'body-')+String(i).padStart(4,'0')+'.jpg'),Buffer.from(frame,'base64'));
    }
  }else if(process.argv.includes('--motion')){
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
