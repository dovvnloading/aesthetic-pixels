import type { SurfInput } from '../sim/surf.ts';
import { SurfSimulation } from '../sim/surf.ts';

interface LabCallbacks {
  begin: (direction: 1 | -1) => SurfSimulation;
  complete: () => void;
  audioTrack: () => MediaStreamTrack | undefined;
}

interface Recording {
  recorder: MediaRecorder;
  stream: MediaStream;
  chunks: Blob[];
  direction: 1 | -1;
  discard: boolean;
}

const STEP = 1 / 60;
const TOTAL_TICKS = 840;
const IDLE: SurfInput = { steer: 0, paddle: false, trim: 0, kickOut: false, assist: false };

/** Same input schedule as scripts/replay.ts; only actual canvas frames are recorded. */
export function replayInput(tick: number, direction: 1 | -1): SurfInput {
  if (tick < 270) return { ...IDLE, paddle: true };
  if (tick >= 330 && tick < 390) return { ...IDLE, steer: -0.8 * direction };
  if (tick >= 390 && tick < 480) return { ...IDLE, steer: 0.8 * direction };
  if (tick >= 480 && tick < 528) return { ...IDLE, steer: -0.25 * direction };
  if (tick === 552) return { ...IDLE, kickOut: true };
  return IDLE;
}

/** Optional browser evidence controls. The application mounts this only for ?lab=1. */
export class SurfLab {
  private panel: HTMLElement;
  private status: HTMLElement;
  private download: HTMLAnchorElement;
  private portableDownload: HTMLAnchorElement;
  private portableReader: FileReader | null = null;
  private exportRevision = 0;
  private cancelButton: HTMLButtonElement;
  private sim: SurfSimulation | null = null;
  private direction: 1 | -1 = 1;
  private tick = 0;
  private accumulator = 0;
  private lastStatusTick = -1;
  private running = false;
  private disposed = false;
  private recording: Recording | null = null;
  private recordingFailure = '';
  private downloadUrl: string | null = null;
  private stopFrame = 0;

  constructor(private canvas: HTMLCanvasElement, private callbacks: LabCallbacks) {
    this.panel = document.createElement('aside');
    this.panel.setAttribute('aria-label', 'Surf lab controls');
    this.panel.id = 'surf-lab-controls';
    Object.assign(this.panel.style, {
      position: 'fixed', left: '16px', bottom: '100px', zIndex: '90', width: '288px',
      maxWidth: 'calc(100vw - 32px)', padding: '14px', border: '1px solid #cdd8bd66',
      borderRadius: '10px', background: '#173b3bf2', color: '#f4efda',
      boxShadow: '0 8px 32px #10292b33', font: '12px/1.45 system-ui, sans-serif',
      letterSpacing: '0', textTransform: 'none', pointerEvents: 'auto',
    });
    const title = document.createElement('strong');
    title.textContent = 'SURF LAB';
    Object.assign(title.style, { display: 'block', marginBottom: '4px', letterSpacing: '0.12em', fontSize: '10px' });
    const explanation = document.createElement('p');
    explanation.textContent = 'A complete ride, from paddle to recovery.';
    Object.assign(explanation.style, { margin: '0 0 10px', font: '12px/1.45 system-ui, sans-serif', color: '#d4dfd0' });
    const buttons = document.createElement('div');
    Object.assign(buttons.style, { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' });
    const supported = typeof MediaRecorder !== 'undefined' && typeof canvas.captureStream === 'function';
    for (const record of [false, true]) {
      for (const direction of [1, -1] as const) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `${record ? 'Record' : 'Replay'} ${direction === 1 ? 'right' : 'left'} wave`;
        this.styleButton(button);
        if (record && !supported) {
          button.disabled = true;
          button.title = 'This browser does not support recording a canvas.';
          button.style.opacity = '0.5';
        }
        button.addEventListener('click', () => this.start(direction, record));
        buttons.append(button);
      }
    }
    this.status = document.createElement('p');
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite');
    this.status.textContent = supported
      ? 'Record captures the live canvas. Nothing is uploaded.'
      : 'Canvas recording is unavailable here. Replay still works.';
    Object.assign(this.status.style, { margin: '10px 0 0', font: '11px/1.45 system-ui, sans-serif', color: '#d4dfd0', minHeight: '30px' });
    this.cancelButton = document.createElement('button');
    this.cancelButton.type = 'button';
    this.cancelButton.textContent = 'Cancel replay';
    this.cancelButton.hidden = true;
    this.styleButton(this.cancelButton);
    this.cancelButton.style.marginTop = '8px';
    this.cancelButton.addEventListener('click', () => this.cancel());
    this.download = document.createElement('a');
    this.download.textContent = 'Download ride recording';
    this.download.hidden = true;
    Object.assign(this.download.style, { marginTop: '10px', color: '#f3d49b', textDecoration: 'underline', fontSize: '12px' });
    this.portableDownload = document.createElement('a');
    this.portableDownload.textContent = 'Download portable recording';
    this.portableDownload.setAttribute('aria-label', 'Download portable recording');
    this.portableDownload.hidden = true;
    Object.assign(this.portableDownload.style, { display: 'none', marginTop: '6px', color: '#d4dfd0', textDecoration: 'underline', fontSize: '11px' });
    this.panel.append(title, explanation, buttons, this.status, this.cancelButton, this.download, this.portableDownload);
    // These controls must never create a canvas drag or propagate a held pointer.
    this.panel.addEventListener('pointerdown', event => event.stopPropagation());
    this.panel.addEventListener('pointerup', event => event.stopPropagation());
    document.body.append(this.panel);
  }

  get active(): boolean { return this.running; }

  private styleButton(button: HTMLButtonElement): void {
    Object.assign(button.style, {
      minHeight: '36px', padding: '7px 8px', border: '1px solid #afc8b35c',
      borderRadius: '5px', background: '#edf0da10', color: '#f4efda', cursor: 'pointer',
      font: '11px/1.3 system-ui, sans-serif', letterSpacing: '0', textTransform: 'none',
      whiteSpace: 'normal', boxShadow: 'none',
    });
  }

  private start(direction: 1 | -1, record: boolean): void {
    if (this.disposed) return;
    this.cancel(false);
    this.direction = direction;
    this.tick = 0;
    this.accumulator = 0;
    this.lastStatusTick = -1;
    this.recordingFailure = '';
    try {
      this.sim = this.callbacks.begin(direction);
    } catch (error) {
      this.status.textContent = `The replay could not begin: ${error instanceof Error ? error.message : 'unknown error'}`;
      return;
    }
    this.running = true;
    this.cancelButton.hidden = false;
    if (record) this.startRecording(direction);
    this.updateStatus();
  }

  private startRecording(direction: 1 | -1): void {
    let stream: MediaStream | null = null;
    try {
      if (typeof MediaRecorder === 'undefined' || typeof this.canvas.captureStream !== 'function') {
        throw new Error('Canvas recording is unavailable in this browser.');
      }
      stream = this.canvas.captureStream(24);
      const audio = this.callbacks.audioTrack();
      if (audio) stream.addTrack(audio);
      const codecs = audio ? ['vp9,opus','vp8,opus'] : ['vp9','vp8'];
      const mimeType = [...codecs.map(codec => 'video/webm;codecs=' + codec), 'video/webm']
        .find(type => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 })
        : new MediaRecorder(stream);
      const session: Recording = { recorder, stream, chunks: [], direction, discard: false };
      this.recording = session;
      recorder.ondataavailable = event => {
        if (!session.discard && event.data.size > 0) session.chunks.push(event.data);
      };
      recorder.onstop = () => this.finishRecording(session);
      recorder.onerror = () => {
        session.discard = true;
        this.recordingFailure = 'Recording failed; the replay will continue.';
        if (this.recording === session) this.stopRecording(false);
        this.updateStatus();
      };
      recorder.start(250);
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      this.recording = null;
      this.recordingFailure = error instanceof Error ? error.message : 'Recording is unavailable; replay still works.';
    }
  }

  /** Call from the application RAF in place of its ordinary simulation step. */
  advance(dt: number): void {
    if (!this.running || !this.sim || this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    this.accumulator += Math.min(dt, 0.25);
    while (this.accumulator + 1e-10 >= STEP && this.tick < TOTAL_TICKS) {
      this.sim.step(replayInput(this.tick, this.direction), STEP);
      this.tick++;
      this.accumulator = Math.max(0, this.accumulator - STEP);
    }
    if (this.tick - this.lastStatusTick >= 30) this.updateStatus();
    if (this.tick >= TOTAL_TICKS) {
      this.running = false;
      this.cancelButton.hidden = true;
      this.callbacks.complete();
      this.status.textContent = this.recording ? 'Ride complete. Finishing the recording…' : 'Ride complete: paddle, catch, two turns, exit, recovery.';
      // Let the application paint its final frozen frame before stopping capture.
      if (this.recording) {
        this.stopFrame = requestAnimationFrame(() => {
          this.stopFrame = 0;
          this.stopRecording(true);
        });
      }
    }
  }

  private updateStatus(): void {
    if (!this.running) return;
    this.lastStatusTick = this.tick;
    const action = this.recording ? 'Recording' : 'Replaying';
    const side = this.direction === 1 ? 'right' : 'left';
    const elapsed = (this.tick / 60).toFixed(1);
    const state = this.sim?.state.mode ?? 'float';
    this.status.textContent = `${action} ${side} wave · ${elapsed} / 14.0 s · ${state}${this.recordingFailure ? `. ${this.recordingFailure}` : ''}`;
  }

  private stopRecording(keep: boolean): void {
    const session = this.recording;
    if (!session) return;
    session.discard = !keep;
    if (session.recorder.state !== 'inactive') {
      try { session.recorder.stop(); }
      catch {
        session.discard = true;
        this.finishRecording(session);
      }
    } else this.finishRecording(session);
    // An interrupted recorder must release its canvas capture track immediately.
    if (!keep) session.stream.getTracks().forEach(track => track.stop());
  }

  private finishRecording(session: Recording): void {
    session.stream.getTracks().forEach(track => track.stop());
    session.recorder.ondataavailable = null;
    session.recorder.onstop = null;
    session.recorder.onerror = null;
    if (this.recording === session) this.recording = null;
    if (session.discard || this.disposed) return;
    if (!session.chunks.length) {
      this.status.textContent = 'The browser produced no video frames. You can replay or try recording again.';
      return;
    }
    const blob = new Blob(session.chunks, { type: session.recorder.mimeType || 'video/webm' });
    if (this.downloadUrl) URL.revokeObjectURL(this.downloadUrl);
    this.downloadUrl = URL.createObjectURL(blob);
    const side = session.direction === 1 ? 'right' : 'left';
    const extension = blob.type.includes('mp4') ? 'mp4' : 'webm';
    this.download.href = this.downloadUrl;
    this.download.download = `aftertide-${side}-ride.${extension}`;
    this.download.hidden = false;
    this.download.style.display = 'block';
    this.download.setAttribute('aria-label', 'Download ride recording');
    this.download.title = `${side === 'right' ? 'Right' : 'Left'}-hand wave gameplay recording`;
    this.status.textContent = `Recording ready · ${side} wave · ${(blob.size / 1_048_576).toFixed(1)} MB. Download it below.`;
    this.preparePortableExport(blob, this.download.download);
  }

  private cancelPortableExport(clearLink = false): void {
    this.exportRevision++;
    const reader = this.portableReader;
    this.portableReader = null;
    if (reader) {
      reader.onload = null;
      reader.onerror = null;
      reader.onabort = null;
      if (reader.readyState === FileReader.LOADING) reader.abort();
    }
    if (clearLink) {
      this.portableDownload.removeAttribute('href');
      this.portableDownload.hidden = true;
      this.portableDownload.style.display = 'none';
    }
  }

  /** A normal data-URL export for browsers that cannot transfer blob links. */
  private preparePortableExport(blob: Blob, filename: string): void {
    this.cancelPortableExport(true);
    if (blob.size > 8 * 1024 * 1024 || typeof FileReader === 'undefined') return;
    const revision = this.exportRevision;
    const reader = new FileReader();
    this.portableReader = reader;
    const release = () => {
      reader.onload = null;
      reader.onerror = null;
      reader.onabort = null;
      if (this.portableReader === reader) this.portableReader = null;
    };
    reader.onload = () => {
      if (!this.disposed && revision === this.exportRevision && typeof reader.result === 'string') {
        this.portableDownload.href = reader.result;
        this.portableDownload.download = filename;
        this.portableDownload.hidden = false;
        this.portableDownload.style.display = 'block';
        this.portableDownload.title = 'The same captured canvas footage in a portable download link';
      }
      release();
    };
    reader.onerror = () => { release(); };
    reader.onabort = () => { release(); };
    try { reader.readAsDataURL(blob); }
    catch { release(); }
  }

  cancel(announce = true): void {
    const wasRunning = this.running;
    this.running = false;
    this.sim = null;
    this.accumulator = 0;
    this.cancelPortableExport();
    if (this.stopFrame) { cancelAnimationFrame(this.stopFrame); this.stopFrame = 0; }
    this.stopRecording(false);
    this.cancelButton.hidden = true;
    if (wasRunning) this.callbacks.complete();
    if (announce) this.status.textContent = 'Replay cancelled. Start either wave when you’re ready.';
  }

  dispose(): void {
    if (this.disposed) return;
    this.cancel(false);
    this.disposed = true;
    this.cancelPortableExport(true);
    if (this.downloadUrl) URL.revokeObjectURL(this.downloadUrl);
    this.downloadUrl = null;
    this.panel.remove();
  }
}
