// Linked stereo look-ahead. Measure four fractional phases with a windowed
// sinc so a crest between samples can turn down both channels together.
class OceanPeakLimiter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.delay = Math.ceil(sampleRate * .006);
    const size = this.delay + 16;
    this.left = new Float32Array(size);
    this.right = new Float32Array(size);
    this.peaks = new Float32Array(size);
    this.times = new Float64Array(size);
    this.coefficients = [];
    for (let phase = 1; phase < 4; phase++) {
      const row = [];
      for (let tap = 0; tap < 12; tap++) {
        const x = tap - 5 - phase / 4;
        row.push(Math.sin(Math.PI*x)/(Math.PI*x) * (.5+.5*Math.cos(Math.PI*x/6)));
      }
      const sum = row.reduce((a,b)=>a+b,0);
      this.coefficients.push(row.map(v=>v/sum));
    }
    this.head = this.tail = this.frame = 0;
    this.gain = 1;
    this.attack = -Math.expm1(-1/(sampleRate*.00055));
    this.release = -Math.expm1(-1/(sampleRate*.12));
  }

  process(inputs, outputs) {
    const input = inputs[0], output = outputs[0], size = this.left.length;
    const ceiling = .7413; // -2.6 dBTP, including room for codec overshoot.
    for (let i = 0; i < output[0].length; i++, this.frame++) {
      const slot = this.frame % size;
      this.left[slot] = input[0]?.[i] ?? 0;
      this.right[slot] = input[1]?.[i] ?? this.left[slot];
      let peak = Math.max(Math.abs(this.left[slot]),Math.abs(this.right[slot]));
      for (const row of this.coefficients) {
        let l = 0, r = 0, index = (slot+size-11)%size;
        for (let tap = 0; tap < row.length; tap++) {
          l += row[tap]*this.left[index];
          r += row[tap]*this.right[index];
          if (++index === size) index = 0;
        }
        peak = Math.max(peak, Math.abs(l), Math.abs(r));
      }
      // A monotonic queue retains the highest peak across the delay line.
      while (this.head < this.tail && this.times[this.head%size] < this.frame-this.delay) this.head++;
      while (this.head < this.tail && this.peaks[(this.tail-1)%size] <= peak) this.tail--;
      this.peaks[this.tail%size] = peak;
      this.times[this.tail++%size] = this.frame;
      const target = Math.min(1,ceiling/Math.max(this.peaks[this.head%size],1e-9));
      this.gain += (target-this.gain)*(target<this.gain ? this.attack : this.release);
      const read = (slot+size-this.delay)%size;
      output[0][i] = this.left[read]*this.gain;
      if (output[1]) output[1][i] = this.right[read]*this.gain;
    }
    return true;
  }
}
registerProcessor('ocean-peak-limiter', OceanPeakLimiter);
