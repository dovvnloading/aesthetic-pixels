import paddleUrl from './assets/paddle.mp3';
import {bowPressure} from '../sim/nose-ride.ts';
import railUrl from './assets/rail.mp3';
import coveUrl from './assets/cove-surf.mp3';
import outsideLine from './assets/outside-line.mp3';
import ripCurrentRelay from './assets/rip-current-relay.mp3';
import reefUrl from './assets/reef-break.mp3';
import headlandUrl from './assets/headland.mp3';
import limiterSource from './peak-limiter.js?raw';
import cutTheEngine from './assets/cut-the-engine.mp3';
import cambioDeMano from './assets/cambio-de-mano.mp3';
import { PADDLE_CYCLE_SECONDS, type SurfState } from '../sim/surf.ts';

const soundtrack = [outsideLine, ripCurrentRelay, cutTheEngine, cambioDeMano];

async function decode(context: AudioContext, url: string): Promise<AudioBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load the recording.');
  return context.decodeAudioData(await response.arrayBuffer());
}

interface Layer {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export class OceanAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private sum?: GainNode;
  private levels = {music: 1, coast: 1, board: 1};
  private coastBus?: GainNode;
  private boardBus?: GainNode;
  private sea?: BiquadFilterNode;
  private recordingBus?: MediaStreamAudioDestinationNode;
  private cove?: Layer;
  private reef?: Layer;
  private headland?: AudioBuffer;
  private nextHeadland = 4;
  private song?: AudioBufferSourceNode;
  private musicGain?: GainNode;
  private nextSong = Math.floor(Math.random() * soundtrack.length);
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
      // Resume during the button gesture, before decoding the recordings.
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
    this.sum = context.createGain();
    let protection: AudioNode;
    const url = URL.createObjectURL(new Blob([limiterSource], {type:'text/javascript'}));
    try {
      await context.audioWorklet.addModule(url);
      protection = new AudioWorkletNode(context,'ocean-peak-limiter',{outputChannelCount:[2]});
    } catch {
      // Offline viewers without AudioWorklet use an oversampled soft ceiling.
      const guard = context.createWaveShaper();
      const curve = new Float32Array(8193);
      for (let i=0;i<curve.length;i++) {
        const x = 2*i/(curve.length-1)-1, a = Math.abs(x);
        curve[i] = Math.sign(x)*(a<=.5 ? a : .5+.2*Math.tanh((a-.5)/.2));
      }
      guard.curve = curve;
      guard.oversample = '4x';
      protection = guard;
    } finally {
      URL.revokeObjectURL(url);
    }
    if (this.disposed) return;
    this.sum.connect(protection).connect(this.master!);
    const rumble = context.createBiquadFilter();
    rumble.type = 'highpass';
    rumble.frequency.value = 43;
    rumble.Q.value = .707;
    this.sea = context.createBiquadFilter();
    this.sea.type = 'highshelf';
    this.sea.frequency.value = 4700;
    this.sea.gain.value = -2.8;
    this.sea.connect(rumble).connect(this.sum);
    const [surf, rail, paddle, reef, headland] = await Promise.all([coveUrl, railUrl, paddleUrl, reefUrl, headlandUrl].map(url => decode(context, url)));
    if (this.disposed) return;
    this.coastBus = context.createGain();
    this.coastBus.gain.value = this.levels.coast;
    this.coastBus.connect(this.sea);
    this.boardBus = context.createGain();
    this.boardBus.gain.value = this.levels.board;
    this.boardBus.connect(this.sea);
    const layer = (buffer: AudioBuffer, level: number, destination: AudioNode = this.coastBus!): Layer => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = context.createGain();
      gain.gain.value = level;
      source.connect(gain).connect(destination);
      source.start();
      return { source, gain };
    };
    this.cove = layer(surf, .32);
    this.reef = layer(reef, .32);
    this.headland = headland;
    this.musicGain = context.createGain();
    this.musicGain.gain.value = .62 * this.levels.music;
    this.musicGain.connect(this.sum);
    this.railPan = context.createStereoPanner();
    this.railPan.connect(this.boardBus);
    this.rail = layer(rail, 0, this.railPan);
    this.stroke = paddle;
    await this.playNextSong(context);
  }

  private async playNextSong(context: AudioContext) {
    for (let attempt = 0; attempt < soundtrack.length && !this.disposed; attempt++) {
      const url = soundtrack[this.nextSong];
      this.nextSong = (this.nextSong + 1) % soundtrack.length;
      let buffer: AudioBuffer;
      try {
        buffer = await decode(context, url);
      } catch {
        continue;
      }
      if (this.disposed) return;
      const song = context.createBufferSource();
      song.buffer = buffer;
      song.connect(this.musicGain!);
      song.onended = () => {
        song.disconnect();
        this.song = undefined;
        void this.playNextSong(context);
      };
      this.song = song;
      song.start();
      return;
    }
  }

  setMix(music: number, coast: number, board: number) {
    this.levels = {music, coast, board};
    if (!this.context) return;
    const now = this.context.currentTime;
    this.musicGain?.gain.setTargetAtTime(.62 * music, now, .025);
    this.coastBus?.gain.setTargetAtTime(coast, now, .025);
    this.boardBus?.gain.setTargetAtTime(board, now, .025);
  }

  setVolume(value: number) {
    if (!Number.isFinite(value)) return;
    const next = Math.max(0, Math.min(1, value));
    if (this.volume === next) return;
    this.volume = next;
    this.applyVolume();
  }

  update(state: SurfState) {
    const ctx = this.context;
    if (!ctx || this.paused || !this.requested || ctx.state !== 'running' || ctx.currentTime < this.nextMix) return;
    this.nextMix = ctx.currentTime + 0.12;
    const motion = Math.min(1, Math.hypot(state.vx, state.vz) / 8);
    const isRiding = state.mode === 'ride' || state.mode === 'kickout';
    this.reef?.gain.gain.setTargetAtTime(.32 + .08 * motion, ctx.currentTime, 1.2);
    if (this.headland && ctx.currentTime >= this.nextHeadland) {
      const breeze = ctx.createBufferSource(), pan = ctx.createStereoPanner(), level = ctx.createGain();
      breeze.buffer = this.headland;
      pan.pan.value = .35;
      level.gain.value = .32;
      breeze.connect(pan).connect(level).connect(this.coastBus!);
      breeze.onended = () => { breeze.disconnect(); pan.disconnect(); level.disconnect(); };
      breeze.start();
      this.nextHeadland = ctx.currentTime + this.headland.duration + 19 + Math.random() * 33;
    }
    const noseWash=bowPressure(state.nose)*.50;
    this.rail?.gain.gain.setTargetAtTime(isRiding ? motion * (.14 + Math.min(1,Math.abs(state.bank)) * .24 + noseWash) : 0,ctx.currentTime,.22);
    this.railPan?.pan.setTargetAtTime(state.bank * .6,ctx.currentTime,.24);
    const stroke = Math.floor(state.time * 2 / PADDLE_CYCLE_SECONDS);
    if (this.stroke && state.paddlePosture > .9 && stroke !== this.lastStroke && (state.mode === 'paddle' || state.mode === 'approach')) {
      const source = ctx.createBufferSource();
      source.buffer = this.stroke;
      source.playbackRate.value = stroke % 2 ? 1.035 : .985;
      const pan = ctx.createStereoPanner(), level = ctx.createGain();
      pan.pan.value = stroke % 2 ? .29 : -.29;
      level.gain.value = .22;
      source.connect(pan).connect(level).connect(this.boardBus!);
      source.onended = () => { source.disconnect(); pan.disconnect(); level.disconnect(); };
      source.start();
    }
    this.lastStroke = stroke;
    this.cove?.gain.gain.setTargetAtTime(.32 + motion * .05, ctx.currentTime, .65);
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
    if (this.song) {
      this.song.onended = null;
      this.song.stop();
      this.song.disconnect();
    }
    this.musicGain?.disconnect();
    this.coastBus?.disconnect();
    this.boardBus?.disconnect();
    for (const layer of [this.cove, this.rail, this.reef]) {
      layer?.source.stop();
      layer?.source.disconnect();
      layer?.gain.disconnect();
    }
    this.recordingBus?.stream.getTracks().forEach(track => track.stop());
    this.railPan?.disconnect();
    this.sea?.disconnect();
    this.sum?.disconnect();
    this.master?.disconnect();
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
  }
}
