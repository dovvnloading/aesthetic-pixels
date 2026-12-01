import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const processor = readFileSync(new URL('../src/audio/peak-limiter.js', import.meta.url), 'utf8');

for (const rate of [44100, 48000, 96000]) {
  test(`stereo master preserves quiet passages and controls intersample overloads at ${rate} Hz`, () => {
    let limiter;
    runInNewContext(processor, {
      sampleRate: rate, AudioWorkletProcessor: class {},
      registerProcessor: (_name, Processor) => { limiter = new Processor(); },
    });
    const left = [], right = [];
    // A quarter-rate sinusoid at 45 degrees has true peaks 3 dB above
    // its sampled peaks. Alternate clean signal, overload and release.
    for (let base=0;base<rate;base+=128) {
      const signal = Float32Array.from({length:128}, (_, i) => {
        const t = (base+i)/rate;
        return (t>.15 && t<.40 ? 2.5 : .15)*Math.sin((base+i)*Math.PI/2 + Math.PI/4);
      });
      const output = [new Float32Array(128), new Float32Array(128)];
      limiter.process([[signal, signal.map(x=>x*.25)]], [output]);
      left.push(...output[0]);
      right.push(...output[1]);
    }
    assert.ok(left.every((x,i)=>Number.isFinite(x) && Math.abs(right[i]-x*.25)<1e-6));
    const envelope = (t:number) => Math.SQRT2*Math.abs(left[Math.floor(rate*t)]);
    assert.ok(Math.abs(envelope(.1)-.15)<.0001);
    assert.ok(envelope(.2)>.69 && envelope(.2)<.76);
    assert.ok(envelope(.9)>.145 && envelope(.9)<=.151);
    assert.ok(left.every(x=>Math.abs(x)*Math.SQRT2<.79));
  });
}
