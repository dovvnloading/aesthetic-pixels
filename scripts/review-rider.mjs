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
  await page.goto(server.resolvedUrls.local[0]+'rider-review');
  await page.evaluate(async()=>{window.shot=await(await import('/scripts/rider-views.ts')).inspection()});
  const phases={
    LineupRight:[0],LineupLeft:[.25],PaddleOutRight:[.22,.43,.62,.82],
    Paddle:[0,.16,.30,.49,.7,.85],Catch:[.25,.5,.75],PopUp:[0,.20,.36,.50,.66,.82],
    Trim:[.25],CarveLeft:[.4],CarveRight:[.4],KickOut:[.5,.95],
    SettleRight:[.2,.38,.57,.79],PaddleOutLeft:[.46],SettleLeft:[.36],
  };
  for(const [clip,times] of Object.entries(phases)) for(const phase of times) for(const angle of ['side','bow','above','below','rail','stern']){
    const data=await page.evaluate(args=>window.shot(...args),[clip,phase,angle]);
    await writeFile(join(output,clip+'-'+Math.round(phase*100)+'-'+angle+'.png'),Buffer.from(data,'base64'));
  }
  console.log('Saved rider and board views to',output);
} finally {await browser.close();await server.close()}
