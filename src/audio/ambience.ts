/**
 * AFTERTIDE's soundscape is generated here; it contains no sampled or licensed audio.
 * Nothing is constructed or played until setEnabled(true), called from a gesture.
 */
export interface SurfAudioState {
  time: number;
  mode: string;
  vx: number;
  vz: number;
  bank: number;
}

type NoiseLayer = {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode;
};

const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));

export class OceanAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private limiter?: DynamicsCompressorNode;
  private reverb?: ConvolverNode;
  private wet?: GainNode;
  private swell?: NoiseLayer;
  private shore?: NoiseLayer;
  private wind?: NoiseLayer;
  private spray?: NoiseLayer;
  private layers: NoiseLayer[] = [];
  private voices = new Set<OscillatorNode>();
  private requested = false;
  private paused = false;
  private disposed = false;
  private volume = 0.65;
  private requestVersion = 0;
  private suspendTimer?: ReturnType<typeof setTimeout>;
  private nextMix = 0;
  private nextGull = 0;
  private nextChime = 0;
  private lastResumeAttempt = -Infinity;
  private randomState = 0x6a09e667;

  /** Returns true when enabling was accepted; false when muted or audio is unavailable. */
  async setEnabled(enabled: boolean): Promise<boolean> {
    if (this.disposed) return false;
    this.requested = enabled;
    const version = ++this.requestVersion;
    this.cancelSuspend();

    if (!enabled) {
      this.fadeMaster(0, 0.06);
      this.suspendAfterFade();
      return false;
    }

    try {
      if (!this.context) this.createGraph();
      const context = this.context;
      if (!context || context.state === 'closed') return false;
      if (context.state !== 'running') await context.resume();
      if (version !== this.requestVersion || !this.requested || this.disposed) return false;
      if (context.state !== 'running') {
        this.requested = false;
        return false;
      }
      this.nextMix = 0;
      this.nextGull = context.currentTime + 12 + this.random() * 12;
      this.nextChime = context.currentTime + 18 + this.random() * 10;
      this.fadeMaster(this.paused ? 0 : this.volume * 0.44, 0.35);
      if (this.paused) this.suspendAfterFade();
      return true;
    } catch {
      if (version === this.requestVersion) this.requested = false;
      this.fadeMaster(0, 0.03);
      // A browser or device may deny audio. The ocean remains fully playable.
      return false;
    }
  }

  setVolume(value: number): void {
    if (!Number.isFinite(value)) return;
    this.volume = clamp(value, 0, 1);
    this.fadeMaster(this.requested && !this.paused ? this.volume * 0.44 : 0, 0.08);
  }

  update(state: SurfAudioState): void {
    const context = this.context;
    if (!this.requested || this.paused || this.disposed || !context) return;
    if (context.state !== 'running') {
      // Some mobile browsers interrupt an established context when a tab is hidden.
      const now = performance.now();
      if (context.state !== 'closed' && now - this.lastResumeAttempt > 5000) {
        this.lastResumeAttempt = now;
        void context.resume().then(() => {
          if (this.requested && !this.paused && !this.disposed) {
            this.fadeMaster(this.volume * 0.44, 0.35);
          }
        }).catch(() => { /* The next sound-button gesture can retry. */ });
      }
      return;
    }

    const now = context.currentTime;
    // Updating at 10 Hz prevents a render loop from filling the automation queue.
    if (now < this.nextMix) return;
    this.nextMix = now + 0.1;
    const time = Number.isFinite(state.time) ? state.time : now;
    const speed = clamp(Math.hypot(state.vx || 0, state.vz || 0), 0, 18);
    const bank = clamp(Math.abs(state.bank || 0), 0, 1);
    const riding = ['ride', 'riding', 'trim', 'carve'].includes(state.mode);
    const catching = ['catch', 'catching', 'popup', 'pop-up'].includes(state.mode);
    const paddling = ['paddle', 'paddling', 'approach'].includes(state.mode);
    const breath = 0.5 + 0.5 * Math.sin(time * 0.34 - 0.8);
    const shoreWash = breath * breath;
    const distantWind = 0.5 + 0.5 * Math.sin(time * 0.081 + 2.6);

    if (this.swell) {
      this.target(this.swell.gain.gain, 0.21 + breath * 0.07 + (riding ? 0.07 : 0), now, 0.7);
      this.target(this.swell.filter.frequency, 350 + breath * 180 + (riding ? 180 : 0), now, 0.7);
    }
    if (this.shore) {
      this.target(this.shore.gain.gain, 0.055 + shoreWash * 0.16 + (catching ? 0.045 : 0), now, 1);
      this.target(this.shore.filter.frequency, 680 + shoreWash * 550, now, 0.8);
    }
    if (this.wind) {
      this.target(this.wind.gain.gain, 0.028 + distantWind * 0.018, now, 1.8);
      this.target(this.wind.pan.pan, Math.sin(time * 0.045) * 0.25, now, 2);
    }
    if (this.spray) {
      const rail = riding ? 0.028 + speed * 0.003 + bank * 0.065 : paddling ? 0.008 : 0;
      this.target(this.spray.gain.gain, rail, now, 0.16);
      this.target(this.spray.filter.frequency, 1000 + speed * 55 + bank * 550, now, 0.22);
      this.target(this.spray.pan.pan, clamp((state.bank || 0) * 0.4, -0.5, 0.5), now, 0.25);
    }

    if (now >= this.nextGull) {
      this.gull(now + 0.04);
      this.nextGull = now + 28 + this.random() * 23;
    }
    if (now >= this.nextChime) {
      this.chime(now + 0.04);
      this.nextChime = now + 24 + this.random() * 19;
    }
  }

  pause(paused: boolean): void {
    if (this.disposed || this.paused === paused) return;
    this.paused = paused;
    this.cancelSuspend();
    if (paused) {
      this.fadeMaster(0, 0.055);
      this.suspendAfterFade();
    } else if (this.requested && this.context && this.context.state !== 'closed') {
      void this.context.resume().then(() => {
        if (this.requested && !this.paused && !this.disposed) {
          this.nextMix = 0;
          this.fadeMaster(this.volume * 0.44, 0.35);
        }
      }).catch(() => { /* A later user gesture can restore audio permission. */ });
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.requested = false;
    this.requestVersion++;
    this.cancelSuspend();
    for (const layer of this.layers) {
      try { layer.source.stop(); } catch { /* Already stopped. */ }
      layer.source.disconnect();
      layer.filter.disconnect();
      layer.gain.disconnect();
      layer.pan.disconnect();
    }
    this.layers = [];
    for (const voice of this.voices) {
      try { voice.stop(); } catch { /* Already ended. */ }
      voice.disconnect();
    }
    this.voices.clear();
    this.master?.disconnect();
    this.limiter?.disconnect();
    this.reverb?.disconnect();
    this.wet?.disconnect();
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
  }

  private createGraph(): void {
    if (typeof window === 'undefined') throw new Error('Audio needs a browser.');
    const BrowserContext = window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!BrowserContext) throw new Error('Web Audio is unavailable.');
    const context = new BrowserContext({ latencyHint: 'playback' });
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = 0;
    this.limiter = context.createDynamicsCompressor();
    this.limiter.threshold.value = -20;
    this.limiter.knee.value = 18;
    this.limiter.ratio.value = 3;
    this.limiter.attack.value = 0.025;
    this.limiter.release.value = 0.55;
    this.master.connect(this.limiter).connect(context.destination);

    const softNoise = this.noiseBuffer(14, true);
    const airyNoise = this.noiseBuffer(11, false);
    this.swell = this.layer(softNoise, 'lowpass', 430, 0.26, 0, 0.83, 0);
    this.shore = this.layer(airyNoise, 'bandpass', 920, 0.12, -0.48, 0.79, 3.4);
    this.wind = this.layer(softNoise, 'highpass', 190, 0.035, 0.2, 0.64, 7.2);
    this.spray = this.layer(airyNoise, 'bandpass', 1300, 0, 0, 1.03, 5.6);

    this.reverb = context.createConvolver();
    const impulse = context.createBuffer(2, Math.floor(context.sampleRate * 1.65), context.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      let smoothed = 0;
      for (let i = 0; i < data.length; i++) {
        smoothed += ((this.random() * 2 - 1) - smoothed) * 0.19;
        data[i] = smoothed * Math.pow(1 - i / data.length, 3.4);
      }
    }
    this.reverb.buffer = impulse;
    this.wet = context.createGain();
    this.wet.gain.value = 0.15;
    this.reverb.connect(this.wet).connect(this.master);
  }

  private noiseBuffer(seconds: number, colored: boolean): AudioBuffer {
    const context = this.context!;
    const length = Math.floor(context.sampleRate * seconds);
    const overlap = Math.floor(context.sampleRate * 0.8);
    const buffer = context.createBuffer(2, length, context.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const raw = new Float32Array(length + overlap);
      let low = 0;
      let mid = 0;
      for (let i = 0; i < raw.length; i++) {
        const white = this.random() * 2 - 1;
        low = low * 0.996 + white * 0.004;
        mid = mid * 0.965 + white * 0.035;
        raw[i] = colored ? clamp(low * 3.5 + mid * 1.6 + white * 0.055, -1, 1) : white * 0.48;
      }
      const out = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        // Overlap the end into the beginning. The loop boundary remains continuous.
        const crossfade = i < overlap ? 0.5 - 0.5 * Math.cos(Math.PI * i / overlap) : 1;
        out[i] = i < overlap ? raw[length + i]! * (1 - crossfade) + raw[i]! * crossfade : raw[i]!;
      }
    }
    return buffer;
  }

  private layer(buffer: AudioBuffer, type: BiquadFilterType, frequency: number, gain: number, pan: number, rate: number, offset: number): NoiseLayer {
    const context = this.context!;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = 0.34;
    const level = context.createGain();
    level.gain.value = gain;
    const stereo = context.createStereoPanner();
    stereo.pan.value = pan;
    source.connect(filter).connect(level).connect(stereo).connect(this.master!);
    source.start(0, offset % buffer.duration);
    const layer = { source, filter, gain: level, pan: stereo };
    this.layers.push(layer);
    return layer;
  }

  private gull(at: number): void {
    const context = this.context!;
    const side = (this.random() > 0.5 ? 1 : -1) * (0.5 + this.random() * 0.3);
    const base = 610 + this.random() * 140;
    for (let phrase = 0; phrase < 2; phrase++) {
      const when = at + phrase * 0.34;
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(base * 0.87, when);
      oscillator.frequency.exponentialRampToValueAtTime(base * 1.13, when + 0.09);
      oscillator.frequency.exponentialRampToValueAtTime(base * 0.8, when + 0.3);
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0, when);
      envelope.gain.linearRampToValueAtTime(phrase === 0 ? 0.013 : 0.009, when + 0.075);
      envelope.gain.exponentialRampToValueAtTime(0.0001, when + 0.34);
      const pan = context.createStereoPanner();
      pan.pan.value = side;
      oscillator.connect(envelope).connect(pan).connect(this.master!);
      pan.connect(this.reverb!);
      this.finishVoice(oscillator, when, when + 0.4, [envelope, pan]);
    }
  }

  private chime(at: number): void {
    const context = this.context!;
    // A distant, nearly subliminal bamboo chime in a warm pentatonic register.
    const notes = [146.832, 164.814, 195.998, 220, 261.626];
    const root = Math.floor(this.random() * notes.length);
    const side = this.random() * 0.5 - 0.25;
    for (let note = 0; note < 2; note++) {
      const when = at + note * 0.7;
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = notes[(root + note * 2) % notes.length]!;
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0, when);
      envelope.gain.linearRampToValueAtTime(note === 0 ? 0.015 : 0.009, when + 0.065);
      envelope.gain.exponentialRampToValueAtTime(0.0001, when + 4.8);
      const pan = context.createStereoPanner();
      pan.pan.value = side;
      oscillator.connect(envelope).connect(pan).connect(this.master!);
      pan.connect(this.reverb!);
      this.finishVoice(oscillator, when, when + 5, [envelope, pan]);
    }
  }

  private finishVoice(oscillator: OscillatorNode, start: number, stop: number, nodes: AudioNode[]): void {
    this.voices.add(oscillator);
    oscillator.onended = () => {
      oscillator.disconnect();
      nodes.forEach(node => node.disconnect());
      this.voices.delete(oscillator);
    };
    oscillator.start(start);
    oscillator.stop(stop);
  }

  private target(parameter: AudioParam, value: number, now: number, timeConstant: number): void {
    parameter.setTargetAtTime(value, now, timeConstant);
  }

  private fadeMaster(value: number, timeConstant: number): void {
    if (!this.context || !this.master || this.context.state === 'closed') return;
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(value, now, timeConstant);
  }

  private suspendAfterFade(): void {
    this.cancelSuspend();
    this.suspendTimer = setTimeout(() => {
      this.suspendTimer = undefined;
      if ((!this.requested || this.paused) && this.context?.state === 'running') {
        void this.context.suspend().catch(() => {});
      }
    }, 450);
  }

  private cancelSuspend(): void {
    if (this.suspendTimer !== undefined) {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = undefined;
    }
  }

  private random(): number {
    this.randomState ^= this.randomState << 13;
    this.randomState ^= this.randomState >>> 17;
    this.randomState ^= this.randomState << 5;
    return (this.randomState >>> 0) / 4294967296;
  }
}
