import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.route('**/surface-review',r=>r.fulfill({contentType:'text/html',body:'<canvas style="width:800px;height:450px"></canvas>'}));
  await page.goto(server.resolvedUrls.local[0]+'surface-review');
  const results=await page.evaluate(async()=>{
    const {CoastalRenderer}=await import('/src/render/renderer.ts');
    const {loadPaintings}=await import('/src/render/paint.ts');
    const {loadSurfer}=await import('/src/render/surfer.ts');
    const {EndlessRun}=await import('/src/sim/endless.ts');
    const {OCEAN_TILE}=await import('/src/sim/endless-wave.ts');
    const {DataTexture}=await import('/node_modules/three/build/three.module.js');
    const [art,rider]=await Promise.all([loadPaintings(),loadSurfer()]);
    const canvas=document.querySelector('canvas'),game=new CoastalRenderer(canvas,art,rider);
    const run=new EndlessRun();
    while(run.state.rideDistance<2047.4)run.step({steer:0,drift:true},.2);
    const original={...run.state},translated={...original,z:original.z+OCEAN_TILE};
    const gl=game.renderer.getContext(),u=game.sea.uniforms,gate={gateIndex:run.gateIndex};
    const clear=new DataTexture(new Uint8Array(4),1,1);clear.needsUpdate=true;
    function sample(){
      game.renderer.render(game.scene,game.camera);
      // WebGL reads from the bottom. This strip is all foreground water.
      const w=canvas.width,h=Math.floor(canvas.height*.41);
      const pixels=new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return pixels;
    }
    function difference(a,b){
      let total=0,changed=0;
      for(let i=0;i<a.length;i+=4){
        const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
        total+=d;if(d>6)changed++;
      }
      return {mean:total/(.75*a.length),changed};
    }
    const records=[];
    for(const light of ['day','dusk','moon']){
      game.setLight(light);game.render(original,1,gate);
      const base=sample(),still=difference(base,sample());
      const reflection=u.riderReflection.value;u.riderReflection.value=clear;
      const subject=difference(base,sample());u.riderReflection.value=reflection;
      const sun=u.glintColor.value.clone();u.glintColor.value.set(0,0,0);
      const glints=difference(base,sample());u.glintColor.value.copy(sun);
      // Freeze rider, direction, camera and course. Advance the material clock.
      u.time.value+=.75;const motion=difference(base,sample());
      game.render(translated,0,gate);const rebase=difference(base,sample());
      records.push({light,still,subject,glints,motion,rebase});
    }
    return records;
  });
  for(const row of results){
    console.log(row);
    assert.equal(row.still.changed,0);
    assert.ok(row.subject.changed>40 && row.glints.changed>80);
    assert.ok(row.motion.mean>1.8 && row.motion.changed>10000);
    assert.ok(row.rebase.mean<.6);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();await server.close()}
