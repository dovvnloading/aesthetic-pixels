import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';

const output=resolve(process.env.CAPTURE_DIR||'docs/qa/contact-frames'),film=process.argv.includes('--film');
await mkdir(output,{recursive:true});
const url=pathToFileURL(resolve(process.env.REVIEW_HTML||'dist/index.html')).href+'?telemetry=1';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--enable-unsafe-swiftshader']});
const results=[],errors=[];
async function open({direction=1,phone=false,wide=false,pad=false,record=false}={}){
  const viewport=phone?(wide?{width:844,height:390}:{width:390,height:844}):{width:1280,height:720};
  const ctx=await browser.newContext({viewport,offline:true,hasTouch:phone,isMobile:phone,
    deviceScaleFactor:process.env.CI&&!record?.6:1});
  await ctx.addInitScript(({direction,pad})=>{
    localStorage.setItem('aftertide.comfort.v1',JSON.stringify({version:1,direction}));
    if(pad){
      window.testPad={connected:true,axes:[0,0],buttons:Array.from({length:18},()=>({pressed:false}))};
      Object.defineProperty(navigator,'getGamepads',{value:()=>[window.testPad]});
    }
  },{direction,pad});
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await page.clock.install({time:new Date('2025-01-01T12:00:00Z')});await page.clock.pauseAt(new Date('2025-01-01T12:01:00Z'));
  await page.goto(url);await page.locator('body[data-ready=true]').waitFor();
  let frame=0;const hz=record?30:10,marks=[];
  const stats=async()=>JSON.parse(await page.locator('#lab-output').textContent());
  async function advance(seconds){
    for(let i=0;i<Math.round(seconds*hz);i++){
      const before=Math.round(frame*1000/hz);frame++;
      await page.clock.fastForward(Math.round(frame*1000/hz)-before);
      if(record)await page.screenshot({path:join(output,'endless-'+String(frame-1).padStart(4,'0')+'.jpg'),quality:92});
    }
    return stats();
  }
  async function mark(action){marks.push({frame,action,...await stats()})}
  async function finish(name){results.push({name,marks});await ctx.close();console.log(name+' passed')}
  return {page,ctx,stats,advance,mark,marks,finish};
}
async function keyboard(direction){
  const {page,advance,mark,finish}=await open({direction,record:film&&direction===1});
  await advance(.4);await page.locator('#start').click();await mark('Start surfing');
  const start=await advance(.4);assert.equal(start.mode,'ride');assert.ok(start.endless&&start.distance>1.5&&start.speed>5);
  const first=await advance(3.8);assert.equal(first.gates,1);await mark('First gate');
  const toward=direction===1?'ArrowLeft':'ArrowRight',away=direction===1?'ArrowRight':'ArrowLeft';
  await page.keyboard.down(toward);await mark('Hold '+(direction===1?'left':'right'));
  const loaded=await advance(.85);assert.ok(loaded.vx*direction< -2.6);
  await advance(1.1);await page.keyboard.up(toward);await mark('Release the rail');
  const coast=await advance(.75);assert.ok(Math.abs(coast.vx)<1.1&&Math.abs(coast.rail)<.13);
  let s=coast;
  for(let n=0;n<12&&s.gateIndex<2;n++)s=await advance(.5);
  assert.ok(s.gateIndex===2&&s.streak===0&&s.gates===1&&s.distance>60&&s.mode==='ride');await mark('Missed pair · ride continues');
  await page.keyboard.down(away);await mark('Steer back toward the flags');await advance(.86);await page.keyboard.up(away);await mark('Release after the turn');
  for(let n=0;n<16&&s.gateIndex<3;n++)s=await advance(.5);
  assert.equal(s.gateIndex,3);assert.equal(s.gates,2);assert.equal(s.streak,1);await mark('Back through the next pair');
  await advance(2);
  await page.keyboard.press('Escape');assert.ok(await page.locator('#pause-dialog').evaluate(d=>d.open));
  const paused=await advance(.2);assert.equal((await advance(.5)).distance,paused.distance);
  await page.locator('#resume').click();assert.ok((await advance(.4)).distance>paused.distance+1);
  await finish(direction===1?'Right-hand endless run':'Left-hand endless run');
}
async function phone(wide){
  const {page,ctx,advance,mark,finish}=await open({phone:true,wide});
  await page.locator('#start').tap();await advance(.4);
  const cdp=await ctx.newCDPSession(page);
  const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  for(const [id,sign] of [['touch-left',-1],['touch-right',1]]){
    const button=page.locator('#'+id),rect=await button.boundingBox();assert.ok(rect);
    const finger={id:1,x:rect.x+rect.width/2,y:rect.y+rect.height/2};
    assert.ok(await button.evaluate((b,p)=>b.contains(document.elementFromPoint(p.x,p.y)),finger));
    await send('touchStart',[finger]);assert.ok((await advance(.8)).vx*sign>2);
    await send('touchCancel',[]);assert.equal((await advance(.4)).steer,0);
  }
  await send('touchStart',[{id:2,x:page.viewportSize().width*.2,y:page.viewportSize().height*.5}]);
  await advance(.5);await send('touchMove',[{id:2,x:page.viewportSize().width*.82,y:page.viewportSize().height*.5}]);
  assert.ok((await advance(.65)).vx>1);await send('touchEnd',[]);
  await advance(3.5);await mark('Touch rails, canceled touch and a drag across the water');
  await page.screenshot({path:join(output,wide?'landscape.jpg':'portrait.jpg'),quality:92});
  await finish(wide?'Landscape touch':'Portrait touch');
}
async function recovery(){
  const {page,advance,stats,mark,finish}=await open();
  await page.locator('#start').click();
  let s=await advance(4.2);
  assert.equal(s.streak,1);
  for(const [i,key] of ['ArrowLeft','ArrowRight','ArrowLeft'].entries()){
    await page.keyboard.down(key);
    const distance=s.distance;
    for(let n=0;n<18&&s.gateIndex<i+2;n++)s=await advance(.4);
    await page.keyboard.up(key);
    assert.equal(s.gates,1);assert.equal(s.gateIndex,i+2);assert.equal(s.streak,0);
    assert.ok(s.distance>distance+25&&s.mode==='ride');
  }
  await mark('Three consecutive misses');
  for(let turn=0;turn<30&&s.gateIndex===4;turn++){
    const error=s.gateX-s.x,key=error>0?'d':'a';
    if(Math.abs(error)>.60)await page.keyboard.down(key);
    s=await advance(.3);await page.keyboard.up(key);
  }
  assert.equal(s.streak,1);assert.equal(s.gates,2);assert.equal(s.gateIndex,5);
  await page.keyboard.press('Escape');assert.equal(await page.locator('#session-best').textContent(),'1');
  await page.getByRole('button',{name:'New run',exact:true}).click();
  assert.ok((await advance(.3)).distance<4);assert.equal((await stats()).gateIndex,0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('aftertide.best-gate-streak')),'1');
  await finish('Three missed pairs, recovery and deliberate restart');
}
async function controls(){
  const {page,advance,mark,finish}=await open({pad:true});
  const press=async n=>{await page.evaluate(i=>window.testPad.buttons[i].pressed=true,n);await advance(.2);
    await page.evaluate(i=>window.testPad.buttons[i].pressed=false,n);await advance(.2)};
  await press(0);assert.ok((await advance(.4)).endless);
  await page.evaluate(()=>window.testPad.axes[0]=-.8);assert.ok((await advance(.8)).vx< -2);
  await page.evaluate(()=>window.testPad.axes[0]=.06);assert.equal((await advance(.3)).steer,0);
  await page.evaluate(()=>window.testPad.buttons[15].pressed=true);assert.ok((await advance(.8)).vx>2);
  await page.evaluate(()=>window.testPad.connected=false);assert.equal((await advance(.3)).steer,0);
  await page.locator('#drift').click();assert.equal((await advance(.3)).drift,true);
  await page.mouse.move(240,340);await page.mouse.down();assert.ok((await advance(.6)).vx< -2);
  await page.mouse.move(1100,340);assert.ok((await advance(.7)).vx>2);await page.mouse.up();
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));assert.ok(await page.locator('#pause-dialog').evaluate(d=>d.open));
  await page.locator('#resume').click();assert.equal((await advance(.4)).drift,false);
  await mark('Controller launch, stick, D-pad, disconnect, mouse takeover and pause');
  await finish('Controller and mouse');
}
async function crossOrigin(){
  const {page,advance,mark,finish}=await open();
  await page.locator('#watch').click();
  let s=await advance(10);
  for(let interval=0;interval<60&&s.distance<2000;interval++)s=await advance(6);
  assert.ok(s.distance>=2000);
  for(let frame=0;frame<90&&s.distance<2047.3;frame++)s=await advance(.1);
  assert.ok(s.distance>=2047.3&&s.z< -2045);
  await mark('Before ocean origin change');
  await page.screenshot({path:join(output,'before-origin.jpg'),quality:92});
  const before=s;
  for(let frame=0;frame<5&&s.z< -1000;frame++)s=await advance(.1);
  assert.ok(s.distance>2048 && s.distance-before.distance<3 && Math.abs(s.z)<2);
  assert.ok(s.gateIndex>=before.gateIndex && s.mode==='ride' && s.drift);
  await mark('After ocean origin change');
  await page.screenshot({path:join(output,'after-origin.jpg'),quality:92});
  const next=s.gateIndex;
  for(let frame=0;frame<16&&s.gateIndex===next;frame++)s=await advance(.5);
  assert.equal(s.gateIndex,next+1);assert.equal(s.streak,s.gateIndex);assert.ok(s.distance>2050);
  await finish('Live origin change and next gate');
}
try{
  await keyboard(1);await keyboard(-1);await phone(false);await phone(true);await controls();await recovery();
  if(process.argv.includes('--distance'))await crossOrigin();
  assert.deepEqual(errors,[]);
  await writeFile(join(output,'endless.json'),JSON.stringify(results,null,2)+'\n');
}finally{await browser.close()}
