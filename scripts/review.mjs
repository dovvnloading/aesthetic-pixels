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
const stats=page=>page.locator('#lab-output').evaluate(o=>JSON.parse(o.textContent));
async function waitForTravel(page,threshold){
  await page.waitForFunction(target=>JSON.parse(document.querySelector('#lab-output').textContent).distance>target,threshold,{timeout:35000});
}
try {
  const desktop=await browser.newContext({viewport:{width:1440,height:900},offline:true});
  const page=await desktop.newPage();watch(page);
  for(const [name,params] of [
    ['endless-shore','?shore=1&tick=405'],['endless','?tick=424'],
    ['endless-dusk','?tick=424&clean=1&light=dusk'],['endless-moon','?tick=424&clean=1&light=moon'],
  ]){await open(page,params);await shot(page,name)}
  await open(page,'?telemetry=1');
  await page.locator('#swell-report').click();
  assert.match(await page.locator('#report-gate').innerText(),/\d+ m/);
  await page.keyboard.press('Escape');
  await page.locator('#light').click();await page.locator('[data-light=dusk]').click();await page.keyboard.press('Escape');
  await page.locator('#sound').click();await page.locator('#sound[aria-pressed=true]').waitFor();
  await page.locator('[data-rider=male]').click();
  await page.locator('[data-rider=male][aria-pressed=true]').waitFor();
  await page.locator('#start').click();await waitForTravel(page,25);
  const dial = await page.locator('.bank-dial').boundingBox();
  const needle = await page.locator('#bank-needle').boundingBox();
  assert.ok(dial && needle && needle.width > 0 && needle.height > 0);
  assert.ok(needle.x >= dial.x && needle.y >= dial.y
    && needle.x + needle.width <= dial.x + dial.width
    && needle.y + needle.height <= dial.y + dial.height, 'Bank pointer stays inside its instrument');
  assert.equal((await stats(page)).streak,1);
  await page.keyboard.down('a');await page.waitForFunction(()=>JSON.parse(document.querySelector('#lab-output').textContent).vx< -2);await page.keyboard.up('a');
  await page.keyboard.down('d');await page.waitForFunction(()=>JSON.parse(document.querySelector('#lab-output').textContent).vx>2);await page.keyboard.up('d');
  await page.keyboard.press('Escape');assert.ok(await page.locator('#pause-dialog').evaluate(d=>d.open));
  await page.locator('#pause-dialog [data-open=help-dialog]').click();
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#pause-dialog').evaluate(d=>d.open));
  assert.ok(await page.locator('#pause-dialog [data-open=help-dialog]').evaluate(b=>b===document.activeElement));
  await page.locator('#resume').click();await page.locator('#photo').click();
  const downloadPromise=page.waitForEvent('download');await page.locator('#save-photo').click();
  const photo=await downloadPromise;assert.match(photo.suggestedFilename(),/aftertide-dusk.*\.png$/);assert.equal(await photo.failure(),null);
  await page.locator('#close-photo').click();await page.locator('#settings').click();
  await page.locator('#music').press('Home');
  await page.locator('#coast').press('Home');
  await page.locator('#coast').press('ArrowRight');
  assert.equal(await page.locator('#music-value').textContent(),'0%');
  assert.equal(await page.locator('#board-value').textContent(),'100%');
  await page.locator('[data-section=surf]').click();await page.locator('#show-hints').uncheck({force:true});await page.locator('[data-direction="-1"]').click();
  const distance=(await stats(page)).distance;await waitForTravel(page,distance+5);
  await open(page,'?telemetry=1');
  assert.equal(await page.locator('#light-label').innerText(),'Golden hour');
  assert.equal(await page.locator('[data-rider=male]').getAttribute('aria-pressed'),'true');
  await page.locator('[data-rider=female]').click();
  await page.locator('[data-rider=female][aria-pressed=true]').waitFor();
  await page.locator('#settings').click();
  assert.equal(await page.locator('#music').inputValue(),'0');
  assert.equal(await page.locator('#coast').inputValue(),'1');
  assert.equal(await page.locator('#show-hints').isChecked(),false);
  assert.equal(await page.locator('[data-direction="-1"]').getAttribute('aria-pressed'),'true');
  await page.keyboard.press('Escape');await page.locator('#watch').click();await waitForTravel(page,26);
  assert.equal((await stats(page)).gates,1);assert.equal(await page.locator('#drift').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#surf-prompt').isVisible(),false);
  await page.keyboard.press('ArrowRight');
  await page.locator('#drift[aria-pressed=false]').waitFor({state:'attached'});
  await desktop.close();

  const mobile=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1,offline:true});
  const phone=await mobile.newPage();watch(phone);
  await open(phone,'?shore=1&tick=405');await shot(phone,'endless-portrait-shore');
  await open(phone,'?tick=424');await shot(phone,'endless-portrait');
  await open(phone,'?telemetry=1');await phone.locator('#start').tap();await waitForTravel(phone,2);
  await phone.locator('#touch-right').tap();await phone.waitForFunction(()=>JSON.parse(document.querySelector('#lab-output').textContent).vx>1);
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
  console.log('Desktop, touch, offline launch, photo, lighting, sound, settings and the endless run passed.');
} finally {await browser.close()}
