import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';

// Hold the artwork projection fixed so camera movement and the foreground
// mesh cannot disguise a stationary row of painted breakers.
const server=await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
await server.listen();
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined,args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.route('**/surf-review',r=>r.fulfill({contentType:'text/html',body:'<title>Offshore surf</title>'}));
  await page.goto(server.resolvedUrls.local[0]+'surf-review');
  const result=await page.evaluate(async()=>{
    const {loadPaintings}=await import('/src/render/paint.ts');
    const {createWater}=await import('/src/render/water.ts');
    const {WebGLRenderer,Camera,Scene}=await import('/node_modules/three/build/three.module.js');
    const art=await loadPaintings(),sea=createWater(art),u=sea.uniforms;
    const gl=new WebGLRenderer(),scene=new Scene(),camera=new Camera();
    // Draw the offshore strip at native painting resolution.
    gl.setSize(1672,128);u.frame.value.set(1,128/941,0,390/941);scene.add(sea.backdrop);
    const canvas=document.createElement('canvas');canvas.width=1672;canvas.height=128;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    function sample(time){
      u.time.value=time;gl.render(scene,camera);ctx.drawImage(gl.domElement,0,0);
      return ctx.getImageData(0,0,1672,128).data;
    }
    ctx.drawImage(art.day.image,0,390,1672,128,0,0,1672,128);
    const original=ctx.getImageData(0,0,1672,128).data,results=[];
    for(const [light,color] of Object.entries({day:[.96,.97,.87],dusk:[1,.79,.69],moon:[.66,.83,.95]})){
      u.coastA.value=u.coastB.value=art[light];u.foamColor.value.fromArray(color);
      ctx.drawImage(art[light].image,0,390,1672,128,0,0,1672,128);
      const staticColor=ctx.getImageData(0,0,1672,128).data;
      const frames=Array.from({length:13},(_,t)=>sample(t));
      const paused=sample(12),same=paused.every((v,i)=>v===frames[12][i]);
      let lostCaps=0,newCaps=0,oldCaps=0,cliffChange=0;
      for(let y=421;y<437;y++)for(let x=570;x<824;x++){
        const i=4*((y-390)*1672+x);
        const red=frames.map(f=>f[i]),min=Math.min(...red),max=Math.max(...red);
        if(original[i]>175){
          oldCaps++;
          if(min<staticColor[i]-(light==='moon'?9:30))lostCaps++;
        }else if(original[i]<135 && max-min>32)newCaps++;
      }
      for(let y=395;y<419;y++)for(let x=1040;x<1300;x++){
        const i=4*((y-390)*1672+x);
        for(const frame of frames)cliffChange=Math.max(cliffChange,Math.abs(frame[i]-frames[0][i]));
      }
      results.push({light,same,oldCaps,lostCaps,newCaps,cliffChange});
    }
    return results;
  });
  for(const row of result){
    assert.ok(row.oldCaps>100 && row.lostCaps/row.oldCaps>.9,JSON.stringify(row));
    assert.ok(row.newCaps>200 && row.cliffChange===0 && row.same,JSON.stringify(row));
    console.log(row);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();await server.close()}
