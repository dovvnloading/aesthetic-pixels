import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const target=pathToFileURL(resolve(process.env.REVIEW_HTML??'dist/index.html')).href+'?play=1';
const output=resolve(process.env.CAPTURE_DIR??'docs/qa/contact-frames');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--enable-unsafe-swiftshader']});
try{
  const portrait=process.argv.includes('--portrait'),reducedMotion=process.argv.includes('--reduced');
  const page=await browser.newPage({viewport:portrait?{width:390,height:844}:{width:1238,height:835},
    reducedMotion:reducedMotion?'reduce':'no-preference',offline:true});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  if(process.argv.includes('--left'))await page.addInitScript(()=>{
    localStorage.setItem('aftertide.comfort.v1',JSON.stringify({version:1,direction:-1}));
  });
  await page.clock.install({time:new Date('2025-01-01T12:00:00Z')});
  await page.clock.pauseAt(new Date('2025-01-01T12:01:00Z'));
  await page.goto(target);await page.locator('body[data-ready=true]').waitFor();
  // Use the keyboard and the actual return-to-lineup transition on two waves.
  // Render at 30 Hz on a controlled clock. The game simulation steps at 60 Hz.
  let frame=0;
  async function advance(seconds){
    for(let i=0;i<Math.round(seconds*30);i++){
      const start=Math.round(frame*1000/30);frame++;
      await page.clock.fastForward(Math.round(frame*1000/30)-start);
    }
  }
  async function ride(){
    await page.keyboard.down('Space');await advance(6);await page.keyboard.up('Space');
    assert.equal(await page.locator('#state-label').textContent(),'Riding the shoulder');
    await advance(2);await page.keyboard.press('e');await advance(5);
  }
  await ride();await advance(10);await page.keyboard.press('r');await advance(.8);
  await ride();await advance(21.6);await page.keyboard.press('r');
  const times=[.85,1.75,2.50,2.90,3.15,3.50,3.85,4.20,4.65,5.15,5.75,6.50];
  const marks=new Map(times.map(time=>[Math.round(time*30),time]));
  const film=process.argv.includes('--film');
  let reference=0;
  for(let i=1;i<=195;i++){
    await advance(1/30);
    const mark=marks.get(i);
    if(!film && !mark)continue;
    if(film)await page.screenshot({path:join(output,'frame-'+String(i-1).padStart(4,'0')+'.jpg'),quality:92});
    if(!mark)continue;
    const subtitle=await page.locator('#footer-subtitle').textContent();
    assert.match(subtitle,/2 waves/);assert.equal(await page.locator('#state-label').textContent(),'In the lineup');
    const image=await page.screenshot({path:join(output,'lineup-'+mark.toFixed(2)+'.jpg'),quality:92});
    // Measure the rashguard in the recorded pixels. A water sheet can hide
    // the player even when the simulated position projects inside the frame.
    const pixels=await page.evaluate(async encoded=>{
      const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
      const img=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
      const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
      const cx=canvas.getContext('2d');cx.drawImage(img,0,0);img.close();
      const {width:w,height:h}=canvas;
      const {data}=cx.getImageData(.32*w,.29*h,.36*w,.54*h);let count=0;
      for(let j=0;j<data.length;j+=4){
        const r=data[j],g=data[j+1],b=data[j+2];
        if(r>66 && r>1.85*g && r>2.25*b)count++;
      }
      return count;
    },image.toString('base64'));
    if(!reference){reference=pixels;assert.ok(reference>160,'rider missing from the first lineup frame');}
    assert.ok(pixels>.43*reference,'rider hidden at '+mark+' seconds after return');
    console.log(mark,subtitle,pixels+' rashguard pixels');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
