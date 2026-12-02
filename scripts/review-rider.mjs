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
  const assetUrl = process.env.REFERENCE_GLB ? '/reference-rider.glb' : process.argv.includes('--male') ? '/src/art/male-surfer.glb' : undefined;
  if(!gameplay)await page.evaluate(async ([asset,direction,ratio])=>{
    window.shot=await(await import('/scripts/rider-views.ts')).inspection(asset,direction,ratio);
  },[assetUrl,process.argv.includes('--left')?-1:1,process.argv.includes('--contour')||process.argv.includes('--glutes')?2:1]);
  const wrists=process.argv.includes('--wrists');
  if(gameplay){
    const draw=await page.evaluateHandle(async ([direction,idle,rider])=>(await import('/scripts/gameplay-views.ts')).gameplayFrames(direction,idle,rider),
      [process.argv.includes('--left')?-1:1,lineup,process.argv.includes('--male')?'male':'female']);
    const ranges=hull?[[lineup?'lineup':'ride',0,lineup?360:960]]:[['pop-up',195,96],['return',624,192]];
    for(const [name,start,count] of ranges){
      const stride=hull?2:1;
      for(let i=0;i<count;i+=stride){
        const frame=await draw.evaluate((render,tick)=>render(tick),start+i);
        await writeFile(join(output,name+'-'+String(i/stride).padStart(4,'0')+'.jpg'),Buffer.from(frame,'base64'));
      }
    }
  }else if(process.argv.includes('--glute-motion')){
    // The full carve lasts 3.2 seconds. Advance it one frame per 1/60 s.
    for(let i=0;i<192;i++){
      const data=await page.evaluate(t=>{
        const frame=window.shot('CarveRight',t,'seatQuarter',true);
        return frame.toDataURL('image/jpeg',.96).split(',')[1];
      },i/192);
      await writeFile(join(output,'carve-'+String(i).padStart(4,'0')+'.jpg'),Buffer.from(data,'base64'));
    }
  }else if(process.argv.includes('--glutes')){
    for(const [clip,phase] of [['Bind',0],['Trim',.25],['CarveLeft',.75],['CarveRight',.75],
      ['PopUp',.47],['PaddleOutRight',.3],['LineupRight',0],['SettleRight',.77],['SettleLeft',.77]]){
      for(const angle of ['seatRear','seatProfile','seatQuarter','legStern']){
        for(const clay of [false,true]){
          const data=await page.evaluate(([c,t,a,n])=>window.shot(c,t,a,false,false,n),[clip,phase,angle,clay]);
          await writeFile(join(output,clip+'-'+angle+(clay?'-clay':'')+'.png'),Buffer.from(data,'base64'));
        }
      }
    }
  }else if(process.argv.includes('--contour')){
    for(const phase of [.65,.70,.75,.80,.85]){
      for(const [angle,clay] of [['legStern',false],['legStern',true],['legSide',true]]){
        const data=await page.evaluate(([t,a,neutral])=>window.shot('CarveRight',t,a,false,false,neutral),[phase,angle,clay]);
        await writeFile(join(output,'carve-'+Math.round(100*phase)+'-'+angle+(clay?'-clay':'')+'.png'),Buffer.from(data,'base64'));
      }
    }
  }else if(process.argv.includes('--leg-motion')){
    const draw=await page.evaluateHandle(()=>{
      const panel=document.createElement('canvas');panel.width=1200;panel.height=406;
      const ctx=panel.getContext('2d');
      return tick=>{
        for(const [i,angle] of ['legBow','legStern'].entries()){
          ctx.drawImage(window.shot('Replay',tick,angle,true),i*600,0,600,367);
        }
        ctx.fillStyle='#26353b';ctx.fillRect(0,367,1200,39);ctx.fillStyle='#f4ecdc';ctx.font='17px system-ui';
        ctx.fillText('From the nose',16,392);ctx.fillText('From the tail',616,392);
        ctx.fillText((tick/60).toFixed(2)+' s     1×',1070,392);
        return panel.toDataURL('image/jpeg',.95).split(',')[1];
      };
    });
    for(let tick=0;tick<840;tick+=2){
      const data=await draw.evaluate((render,t)=>render(t),tick);
      await writeFile(join(output,'leg-'+String(tick/2).padStart(4,'0')+'.jpg'),Buffer.from(data,'base64'));
    }
  }else if(process.argv.includes('--legs')){
    // Inspect the entry, loaded, and release frames on the same delivered skin.
    const phases={LineupRight:[0,.25],LineupLeft:[0,.75],PaddleOutRight:[.15,.3,.45,.65],
      PaddleOutLeft:[.15,.3,.45,.65],Paddle:[0,.5],Catch:[.5],PopUp:[.25,.47,.60,.82],
      Trim:[.25,.75],CarveLeft:[.25,.75],CarveRight:[.25,.75],KickOut:[.38,.95],
      SettleRight:[.22,.46,.77,.94],SettleLeft:[.22,.46,.77,.94]};
    for(const [clip,times] of Object.entries(phases))for(const phase of times){
      for(const angle of ['legBow','legSide','legStern']){
        const data=await page.evaluate(([c,t,a])=>window.shot(c,t,a,false,false,a==='legSide'),[clip,phase,angle]);
        await writeFile(join(output,clip+'-'+Math.round(100*phase)+'-'+angle+'.png'),Buffer.from(data,'base64'));
      }
    }
    const data=await page.evaluate(()=>window.shot('Bind',0,'legBow',false,true));
    await writeFile(join(output,'leg-weights.png'),Buffer.from(data,'base64'));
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
