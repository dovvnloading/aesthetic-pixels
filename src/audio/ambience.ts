import paddleUrl from './assets/paddle.mp3';
import railUrl from './assets/rail.mp3';
import coveUrl from './assets/cove-surf.mp3';
import scoreUrl from './assets/plover-point.mp3';
import { PADDLE_CYCLE_SECONDS, type SurfState } from '../sim/surf.ts';

interface Layer {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export class OceanAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private recordingBus?: MediaStreamAudioDestinationNode;
  private cove?: Layer;
  private score?: Layer;
  private rail?: Layer;
  private stroke?: AudioBuffer;
  private lastStroke = -1;
  private railPan?: StereoPannerNode;
  private loading?: Promise<void>;
  private requested = false;
  private paused = false;
  private disposed = false;
  private volume = 0.65;
  private version = 0;
  private nextMix = 0;
  private suspendTimer?: ReturnType<typeof setTimeout>;

  async setEnabled(enabled: boolean): Promise<boolean> {
    if (this.disposed) return false;
    const version = ++this.version;
    this.requested = enabled;
    this.applyVolume();
    if (!enabled) return false;
    try {
      if (!this.context) {
        this.context = new AudioContext({ latencyHint: 'playback' });
        this.master = this.context.createGain();
        this.master.gain.value = 0;
        this.master.connect(this.context.destination);
      }
      // Resume during the button gesture, before decoding either recording.
      const resume = this.context.resume();
      this.loading ??= this.loadLayers(this.context).catch(error => {
        this.loading = undefined;
        throw error;
      });
      await Promise.all([resume, this.loading]);
      if (version !== this.version || this.disposed) return this.requested;
      this.applyVolume();
      return true;
    } catch {
      if (version === this.version) {
        this.requested = false;
        this.applyVolume();
      }
      return this.requested;
    }
  }

  private async loadLayers(context: AudioContext) {
    const decode = async (url: string) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Could not load the recording.');
      return context.decodeAudioData(await response.arrayBuffer());
    };
    const [surf, music, rail, paddle] = await Promise.all([coveUrl, scoreUrl, railUrl, paddleUrl].map(decode));
    if (this.disposed) return;
    const layer = (buffer: AudioBuffer, level: number, destination: AudioNode = this.master!): Layer => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = context.createGain();
      gain.gain.value = level;
      source.connect(gain).connect(destination);
      source.start();
      return { source, gain };
    };
    this.cove = layer(surf, 0.68);
    this.score = layer(music, 0.31);
    this.railPan = context.createStereoPanner();
    this.railPan.connect(this.master!);
    this.rail = layer(rail, 0, this.railPan);
    this.stroke = paddle;
  }

  setVolume(value: number) {
    if (!Number.isFinite(value)) return;
    this.volume = Math.max(0, Math.min(1, value));
    this.applyVolume();
  }

  update(state: SurfState) {
    const ctx = this.context;
    if (!ctx || this.paused || !this.requested || ctx.state !== 'running' || ctx.currentTime < this.nextMix) return;
    this.nextMix = ctx.currentTime + 0.12;
    const motion = Math.min(1, Math.hypot(state.vx, state.vz) / 8);
    const isRiding = state.mode === 'ride' || state.mode === 'kickout';
    this.rail?.gain.gain.setTargetAtTime(isRiding ? motion * (.18 + Math.abs(state.bank) * .38) : 0,ctx.currentTime,.22);
    this.railPan?.pan.setTargetAtTime(state.bank * .6,ctx.currentTime,.24);
    const stroke = Math.floor(state.time * 2 / PADDLE_CYCLE_SECONDS);
    if (this.stroke && state.paddlePosture > .9 && stroke !== this.lastStroke && (state.mode === 'paddle' || state.mode === 'approach')) {
      const source = ctx.createBufferSource();
      source.buffer = this.stroke;
      source.playbackRate.value = stroke % 2 ? 1.035 : .985;
      const pan = ctx.createStereoPanner(), level = ctx.createGain();
      pan.pan.value = stroke % 2 ? .29 : -.29;
      level.gain.value = .22;
      source.connect(pan).connect(level).connect(this.master!);
      source.onended = () => { source.disconnect(); pan.disconnect(); level.disconnect(); };
      source.start();
    }
    this.lastStroke = stroke;
    this.cove?.gain.gain.setTargetAtTime(0.68 + motion * 0.22, ctx.currentTime, 0.65);
    this.score?.gain.gain.setTargetAtTime(0.31 - motion * 0.075, ctx.currentTime, 1.4);
  }

  pause(paused: boolean) {
    if (this.paused === paused || this.disposed) return;
    this.paused = paused;
    if (!paused && this.requested && this.context) void this.context.resume().catch(() => {});
    this.applyVolume();
  }

  private applyVolume() {
    clearTimeout(this.suspendTimer);
    const ctx = this.context;
    if (!ctx || !this.master || ctx.state === 'closed') return;
    const active = this.requested && !this.paused;
    const gain = this.master.gain;
    gain.cancelScheduledValues(ctx.currentTime);
    gain.setTargetAtTime(active ? this.volume : 0, ctx.currentTime, active ? 0.24 : 0.055);
    if (!active) this.suspendTimer = setTimeout(() => {
      if ((!this.requested || this.paused) && ctx.state === 'running') void ctx.suspend().catch(() => {});
    }, 400);
  }

  /** Only the game mix is captured. Each recorder owns its cloned track. */
  recordingTrack(): MediaStreamTrack | undefined {
    if (!this.requested || !this.master || !this.context) return;
    if (!this.recordingBus) {
      this.recordingBus = this.context.createMediaStreamDestination();
      this.master.connect(this.recordingBus);
    }
    return this.recordingBus.stream.getAudioTracks()[0]?.clone();
  }

  dispose() {
    this.disposed = true;
    this.requested = false;
    ++this.version;
    clearTimeout(this.suspendTimer);
    for (const layer of [this.score, this.cove, this.rail]) {
      layer?.source.stop();
      layer?.source.disconnect();
      layer?.gain.disconnect();
    }
    this.recordingBus?.stream.getTracks().forEach(track => track.stop());
    this.railPan?.disconnect();
    this.master?.disconnect();
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
  }
}
