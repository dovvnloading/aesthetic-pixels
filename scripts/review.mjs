import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const url=pathToFileURL(resolve('dist/index.html')).href;
const output=resolve(process.env.CAPTURE_DIR || 'docs/qa/plover-point');
await mkdir(output,{recursive:true});
const browser=await chromium.launch({
  channel:process.env.BROWSER_CHANNEL || undefined,
  args:['--enable-unsafe-swiftshader'],
});
const errors=[];
async function open(page,query='') {
  await page.goto(url+query);
  await page.locator('body[data-ready=true]').waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
}
function watch(page) {
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Unexpected online asset '+req.url())});
}
async function shot(page,name) {
  await page.screenshot({path:join(output,name+'.jpg'),quality:91});
}
async function waitForState(page,state) {
  await page.waitForFunction(value=>document.querySelector('#state-label').textContent===value,state,{timeout:18000});
}
try {
  const desktop=await browser.newContext({viewport:{width:1440,height:900},offline:true});
  const page=await desktop.newPage();
  watch(page);
  for(const [name,params] of [
    ['shore','?shore=1&tick=405'],['lineup','?tick=0'],['paddle','?tick=90&clean=1'],
    ['day','?tick=435&clean=1'],['dusk','?tick=435&clean=1&light=dusk'],['moon','?tick=435&clean=1&light=moon'],
  ]) {await open(page,params);await shot(page,name)}
  await open(page);
  await page.locator('#swell-report').click();
  assert.match(await page.locator('#report-crest').innerText(),/seconds/);
  await page.keyboard.press('Escape');
  await page.locator('#light').click();
  await page.locator('[data-light=dusk]').click();
  await page.keyboard.press('Escape');
  await page.locator('#sound').click();
  await page.locator('#sound[aria-pressed=true]').waitFor();
  await page.locator('#start').click();
  await page.keyboard.down('Space');await waitForState(page,'Riding the shoulder');await page.keyboard.up('Space');
  await page.keyboard.down('a');await page.waitForTimeout(450);await page.keyboard.up('a');
  await page.keyboard.down('d');await page.waitForTimeout(550);await page.keyboard.up('d');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#pause-dialog').evaluate(d=>d.open),true);
  await page.locator('#resume').click();
  await page.keyboard.down('e');await waitForState(page,'Kicking out');await page.keyboard.up('e');
  await waitForState(page,'In the lineup');
  await page.locator('#photo').click();
  const downloadPromise=page.waitForEvent('download');
  await page.locator('#save-photo').click();
  const photo=await downloadPromise;
  assert.match(photo.suggestedFilename(),/aftertide-dusk.*\.png$/);
  assert.equal(await photo.failure(),null);
  await page.locator('#close-photo').click();
  await page.locator('#settings').click();
  await page.locator('#show-hints').uncheck({force:true});
  await page.keyboard.press('Escape');
  await open(page);
  assert.equal(await page.locator('#light-label').innerText(),'Golden hour');
  await page.locator('#watch').click();await waitForState(page,'Riding the shoulder');
  assert.equal(await page.locator('#drift').getAttribute('aria-pressed'),'true');
  async function captureLeftLineup(p, name) {
    await p.locator('#settings').click();
    await p.locator('[data-direction="-1"]').click();
    await open(p,'?tick=0&light=day');
    await shot(p,name);
  }
  await captureLeftLineup(page,'left-lineup');
  await desktop.close();

  const mobile=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1,offline:true});
  const phone=await mobile.newPage();watch(phone);
  await open(phone,'?shore=1&tick=405');await shot(phone,'portrait-shore');
  await open(phone,'?tick=0');await shot(phone,'portrait-lineup');
  await open(phone);await phone.locator('#start').tap();
  const cdp=await mobile.newCDPSession(phone);
  const button=await phone.locator('#touch-paddle').boundingBox();
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:button.x+button.width/2,y:button.y+button.height/2}]});
  await waitForState(phone,'Riding the shoulder');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await phone.locator('#touch-exit').tap();
  await waitForState(phone,'In the lineup');
  await captureLeftLineup(phone,'portrait-left-lineup');
  await mobile.close();

  if(process.argv.includes('--record')) {
    const lab=await browser.newPage({viewport:{width:1280,height:720}});
    watch(lab);await open(lab,'?lab=1');
    await lab.locator('#sound').click();
    await lab.locator('#sound[aria-pressed=true]').waitFor();
    for(const direction of ['right','left']) {
      await lab.getByRole('button',{name:'Record '+direction+' wave',exact:true}).click();
      const link=lab.getByRole('link',{name:'Download ride recording',exact:true});
      await link.waitFor({timeout:65000});
      await lab.waitForFunction(side=>document.querySelector('a[aria-label="Download ride recording"]')?.download.includes(side),direction);
      const pending=lab.waitForEvent('download');await link.click();
      await (await pending).saveAs(join(output,direction+'-ride.webm'));
      const stats=JSON.parse(await lab.locator('#lab-output').textContent());
      assert.equal(stats.mode,'float');assert.equal(stats.rides,1);
      console.log(direction,JSON.stringify(stats));
    }
  }
  assert.deepEqual(errors,[]);
  console.log('Desktop, touch, offline launch, photo, lighting, sound, settings and complete rides passed.');
} finally {await browser.close()}
