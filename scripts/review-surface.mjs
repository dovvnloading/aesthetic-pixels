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
    function sample(full=false){
      game.renderer.render(game.scene,game.camera);
      // WebGL reads from the bottom. This strip is all foreground water.
      const w=canvas.width,h=full?canvas.height:Math.floor(canvas.height*.41);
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
      const plankton=u.planktonMap.value;u.planktonMap.value=clear;
      const emissionMap=difference(base,sample());u.planktonMap.value=plankton;
      const reflection=u.riderReflection.value;u.riderReflection.value=clear;
      const subject=difference(base,sample());u.riderReflection.value=reflection;
      const sun=u.glintColor.value.clone();u.glintColor.value.set(0,0,0);
      const glints=difference(base,sample());u.glintColor.value.copy(sun);
      // Freeze rider, direction, camera and course. Advance the material clock.
      u.time.value+=.75;const motion=difference(base,sample());
      game.render(translated,0,gate);const rebase=difference(base,sample());
      records.push({light,still,subject,glints,motion,rebase,emissionMap});
    }
    // Isolate the optical contribution of the spilling crest through the
    // actual gameplay lens, including the middle-distance water.
    const breakers=[];
    for(const direction of [1,-1]){
      const ride=new EndlessRun(direction);
      for(let i=0;i<470;i++)ride.step({steer:i<105?0:i<185?-direction:i<250?0:i<375?direction:0});
      const state={...ride.state},options={gateIndex:ride.gateIndex};
      game.setLight('day');game.render(state,1,options);
      const withFoam=sample(true),foam=u.spillingCrest.value;
      u.spillingCrest.value=clear;
      const visible=difference(withFoam,sample(true));
      u.spillingCrest.value=foam;
      game.render({...state,z:state.z+OCEAN_TILE},0,options);
      const seam=difference(withFoam,sample(true));
      breakers.push({direction,visible,seam});
    }
    const blooms=[];
    for(const direction of [1,-1]){
      const ride=new EndlessRun(direction);
      game.setLight('moon');
      for(const seconds of [8,19,42]){
        while(ride.state.time<seconds-.001){
          ride.step({steer:0,drift:true},.125);
          if(ride.state.time>seconds-1.2)game.render(ride.state,.125,{gateIndex:ride.gateIndex});
        }
        // Keep the same board, camera, water and moon when isolating the wake.
        const lit=sample(),wakeMaterial=game.wake.mesh.material;
        wakeMaterial.uniforms.night={value:0};
        const wake=difference(lit,sample());wakeMaterial.uniforms.night=u.night;
        const moon=u.night.value;u.night.value=0;
        const water=difference(lit,sample());u.night.value=moon;
        blooms.push({direction,seconds,wake,water});
      }
    }
    return {records,breakers,blooms};
  });
  assert.deepEqual(errors,[]);
  for(const row of results.records){
    console.log(row);
    assert.equal(row.still.changed,0);
    assert.ok(row.subject.changed>40 && row.glints.changed>80);
    assert.ok(row.motion.mean>1.8 && row.motion.changed>10000);
    assert.ok(row.rebase.mean<.6);
    if(row.light!=='moon')assert.equal(row.emissionMap.changed,0);
  }
  for(const row of results.breakers){
    console.log(row);
    assert.ok(row.visible.changed>900 && row.seam.mean<.65,JSON.stringify(row));
  }
  for(const row of results.blooms){
    console.log(row);
    if(row.seconds===19)assert.ok(row.wake.changed===0 && row.water.changed===0,JSON.stringify(row));
    else assert.ok(row.wake.changed>150 && row.water.changed>3000,JSON.stringify(row));
  }
}finally{await browser.close();await server.close()}
