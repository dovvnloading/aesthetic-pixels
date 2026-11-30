import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';

// Use production controls for every run. The lab HUD only supplies measurements.
const output=resolve(process.env.CAPTURE_DIR||'docs/qa/contact-frames');
const film=process.argv.includes('--film'),results=[],errors=[];
await mkdir(output,{recursive:true});
const url=pathToFileURL(resolve(process.env.REVIEW_HTML||'dist/index.html')).href;
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--enable-unsafe-swiftshader']});
async function session({direction=1,touch=false,landscape=false,pad=false,assist=true}={}){
  const viewport=touch?(landscape?{width:844,height:390}:{width:390,height:844}):{width:1280,height:720};
  const ctx=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,offline:true});
  await ctx.addInitScript(({direction,assist,pad})=>{
    localStorage.setItem('aftertide.comfort.v1',JSON.stringify({version:1,direction,assist}));
    if(pad){
      window.qaPad={connected:true,axes:[0,0],buttons:Array.from({length:18},()=>({pressed:false,value:0}))};
      Object.defineProperty(navigator,'getGamepads',{value:()=>[window.qaPad]});
    }
  },{direction,assist,pad});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await page.clock.install({time:new Date('2025-01-01T12:00:00Z')});
  await page.clock.pauseAt(new Date('2025-01-01T12:01:00Z'));
  await page.goto(url+'?lab=1&shore=1');await page.locator('body[data-ready=true]').waitFor();
  await page.addStyleTag({content:'#surf-lab-controls,#lab-output{display:none!important}'});
  let frame=0,capture=false;
  const marks=[];
  const stats=async()=>JSON.parse(await page.locator('#lab-output').textContent());
  async function advance(seconds){
    for(let i=0;i<Math.round(seconds*30);i++){
      const t=Math.round(frame*1000/30);frame++;
      await page.clock.fastForward(Math.round(frame*1000/30)-t);
      if(capture)await page.screenshot({path:join(output,'steering-'+String(frame-1).padStart(4,'0')+'.jpg'),quality:92});
    }
    return stats();
  }
  async function mark(action){marks.push({frame,action,...await stats()})}
  return {ctx,page,advance,stats,mark,marks,record:()=>{capture=film}};
}
function expectMode(s,mode){assert.equal(s.mode,mode,JSON.stringify(s))}
async function rideWithKeys(direction){
  const {ctx,page,advance,mark,marks,record}=await session({direction,assist:direction===1});
  try{
    const pocket=direction===1?'a':'d',shoulder=direction===1?'d':'a';
    await page.locator('#start').click();if(direction===1)record();
    await mark('Paddle out');expectMode(await advance(6),'ride');
    await page.keyboard.down(pocket);await mark('Hold '+pocket.toUpperCase()+' · cut back');
    const back=await advance(2.15);expectMode(back,'ride');assert.ok(back.vx*direction< -1,'cutback must reverse down-line travel');
    await page.keyboard.up(pocket);await mark('Release · carry the line');
    const coast=await advance(.55),held=await advance(.45);
    assert.ok(Math.abs(held.yaw-coast.yaw)<.18&&direction*held.vx< -1&&Math.abs(held.rail)<.08,'released rail lost the selected course');
    await page.keyboard.down(shoulder);await mark('Hold '+shoulder.toUpperCase()+' · return to shoulder');
    const turn=await advance(2);expectMode(turn,'ride');assert.ok(turn.vx*direction>1,'return carve');
    await page.keyboard.up(shoulder);await page.keyboard.down('w');await mark('W · climb');const high=await advance(.85);
    await page.keyboard.up('w');await page.keyboard.down('s');await mark('S · drop');const low=await advance(1.25);
    assert.ok(low.face-high.face>1.5,'climb and drop changed the line');
    await page.keyboard.up('s');await page.keyboard.press('e');await mark('Tap E · kick out');expectMode(await advance(.35),'kickout');
    await page.keyboard.press('Space');await mark('Space · queue next wave');await advance(7.8);
    const second=await advance(.65);expectMode(second,'ride');assert.equal(second.rides,1);
    await mark('Second wave');await advance(.50);
    results.push({input:'keyboard',direction,marks});
  }finally{await ctx.close()}
}
async function delayedStart(){
  const {ctx,page,advance,mark,marks}=await session();
  try{
    await page.locator('#start').click();await advance(.45);await page.keyboard.press('Space');
    expectMode(await advance(6),'float');await mark('Rest through the first crest');
    await page.keyboard.press('Space');let s=await advance(.5);
    for(let n=0;n<40&&s.mode!=='ride';n++)s=await advance(.5);
    expectMode(s,'ride');await mark('Caught the next set after resting');
    await page.locator('#drift').click();assert.equal(await page.locator('#drift').getAttribute('aria-pressed'),'true');
    await page.keyboard.down('ArrowLeft');await advance(.4);
    assert.equal(await page.locator('#drift').getAttribute('aria-pressed'),'false');
    await page.keyboard.press('Escape');assert.equal(await page.locator('#pause-dialog').evaluate(d=>d.open),true);
    await page.keyboard.up('ArrowLeft');await page.keyboard.press('Escape');
    assert.equal((await advance(.35)).steer,0);await mark('Manual takeover and clean pause/resume');
    await page.keyboard.down('d');await advance(.3);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    assert.ok(await page.locator('#pause-dialog').evaluate(d=>d.open));
    const paused=await advance(.35);assert.equal((await advance(.65)).tick,paused.tick);
    await page.keyboard.up('d');await page.locator('#resume').click();
    assert.equal((await advance(.4)).steer,0);await mark('Focus loss paused the wave and released the rail');
    results.push({input:'late start and focus',marks});
  }finally{await ctx.close()}
}
async function mouseRide(){
  const {ctx,page,advance,mark,marks}=await session();
  try{
    await page.locator('#start').click();expectMode(await advance(6),'ride');
    await page.mouse.move(610,330);await page.mouse.down();await page.mouse.move(475,327);
    const cut=await advance(2.1);assert.ok(cut.vx< -1);
    await page.mouse.move(748,326);assert.ok((await advance(2.2)).vx>1);
    await page.mouse.up();assert.equal((await advance(.35)).steer,0);await mark('Reversed a mouse drag and released');
    await page.locator('#lineup-action').click();expectMode(await advance(.35),'kickout');
    await advance(3.6);await page.locator('#lineup-action').click();expectMode(await advance(6.5),'ride');
    await mark('Mouse-only second wave');results.push({input:'mouse',marks});
  }finally{await ctx.close()}
}
async function touchRide(landscape){
  const {ctx,page,advance,mark,marks}=await session({touch:true,landscape,direction:landscape?-1:1});
  try{
    await page.locator('#start').tap();expectMode(await advance(6),'ride');
    const cdp=await ctx.newCDPSession(page);
    async function finger(id,name){
      const el=page.locator('#'+name),b=await el.boundingBox();assert.ok(b,name+' visible');
      const point={id,x:b.x+b.width/2,y:b.y+b.height/2};
      assert.equal(await el.evaluate((e,p)=>e.contains(document.elementFromPoint(p.x,p.y)),point),true,name+' hit target');
      return point;
    }
    const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    const steer=await finger(1,landscape?'touch-right':'touch-left'),drop=await finger(2,'touch-paddle');
    await send('touchStart',[steer]);await send('touchStart',[steer,drop]);
    const cut=await advance(2.10);expectMode(cut,'ride');assert.ok((landscape?-1:1)*cut.vx< -1);await mark('Two-finger carve and drop');
    await page.screenshot({path:join(output,landscape?'landscape-carve.jpg':'portrait-carve.jpg'),quality:92});
    await send('touchEnd',[steer]);await send('touchCancel',[]);assert.equal((await advance(.4)).steer,0);
    const climb=await finger(3,'touch-climb');await send('touchStart',[climb]);
    assert.ok((await advance(1.2)).face<cut.face-1);await send('touchEnd',[]);
    await page.locator('#touch-exit').tap();expectMode(await advance(.4),'kickout');
    await page.locator('#touch-paddle').tap();expectMode(await advance(8.7),'ride');await mark('Touch-only second wave');
    results.push({input:landscape?'touch landscape':'touch portrait',marks});
  }finally{await ctx.close()}
}
async function controllerRide(){
  const {ctx,page,advance,mark,marks}=await session({pad:true});
  try{
    const button=async n=>{await page.evaluate(i=>window.qaPad.buttons[i].pressed=true,n);await advance(.07);
      await page.evaluate(i=>window.qaPad.buttons[i].pressed=false,n);await advance(.07)};
    await button(0);expectMode(await advance(6),'ride');
    await page.evaluate(()=>window.qaPad.axes[0]=-.70);const cut=await advance(2);assert.ok(cut.yaw<0);
    await page.evaluate(()=>window.qaPad.axes[0]=.06);assert.equal((await advance(.4)).steer,0);
    await page.evaluate(()=>window.qaPad.buttons[15].pressed=true);assert.ok((await advance(1.9)).vx>1);
    await page.evaluate(()=>window.qaPad.buttons[15].pressed=false);
    await button(9);assert.ok(await page.locator('#pause-dialog').evaluate(d=>d.open));await button(9);
    await button(1);expectMode(await advance(.3),'kickout');await button(0);expectMode(await advance(8.7),'ride');
    await page.evaluate(()=>window.qaPad.axes[0]=.85);await advance(.3);
    await page.evaluate(()=>window.qaPad.connected=false);assert.equal((await advance(.35)).steer,0);
    await mark('Controller launch, analog cutback, D-pad, pause, exit, second wave and disconnect');results.push({input:'standard gamepad mapping',marks});
  }finally{await ctx.close()}
}
async function continuousWaves(drift){
  const {ctx,page,advance,mark,marks}=await session();
  try{
    await page.locator(drift?'#watch':'#start').click();
    expectMode(await advance(6),'ride');
    let next=await advance(12);
    for(let n=0;n<15&&next.rides===0;n++)next=await advance(1.2);
    assert.equal(next.rides,1);await mark('First wave ended naturally');
    if(!drift){
      await advance(3);expectMode(await advance(.4),'float');
      assert.equal(await page.locator('#lineup-action').textContent(),'Next wave');
      await page.locator('#lineup-action').click();
    }
    for(let n=0;n<12&&next.mode!=='ride';n++)next=await advance(1);
    expectMode(next,'ride');assert.equal(next.rides,1);await mark('Riding a second wave after natural recovery');
    results.push({input:drift?'Drift':'natural wave end',marks});
  }finally{await ctx.close()}
}
async function interruptedPopup(){
  const {ctx,page,advance,mark,marks}=await session();
  try{
    await page.locator('#settings').click();await page.locator('#show-hints').uncheck();
    await page.keyboard.press('Escape');await page.locator('#start').click();
    expectMode(await advance(3.8),'popup');
    const action=page.locator('#lineup-action');
    assert.equal(await action.textContent(),'Kick out');
    await action.click();expectMode(await advance(.4),'kickout');await mark('Mouse exit during pop-up with hints off');
    await action.click();await advance(.3);assert.equal(await action.textContent(),'Cancel next');
    await action.click();expectMode(await advance(4.5),'float');
    assert.equal(await action.textContent(),'Next wave');
    await action.click();const caught=await advance(6.2);expectMode(caught,'ride');
    assert.equal(caught.rides,0);await mark('Canceled the queue, rested, then caught the next wave');
    results.push({input:'interrupted pop-up',marks});
  }finally{await ctx.close()}
}
try{
  for(const [name,check] of [['right',()=>rideWithKeys(1)],['left',()=>rideWithKeys(-1)],['late',delayedStart],
    ['mouse',mouseRide],['portrait',()=>touchRide(false)],['landscape',()=>touchRide(true)],['pad',controllerRide],
    ['natural finish',()=>continuousWaves(false)],['Drift',()=>continuousWaves(true)],['early exit',interruptedPopup]]){
    await check();console.log(name+' passed');await writeFile(join(output,'playability.json'),JSON.stringify(results,null,2)+'\n');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
