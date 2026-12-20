import type { SfxName } from './constants';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  private ensure(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  resume() {
    this.ensure();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
  }

  private tone(
    type: OscillatorType,
    freq: number,
    dur: number,
    vol: number,
    freqEnd?: number,
    delay = 0
  ) {
    const ctx = this.ensure();
    if (!ctx || !this.master || this.muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
    }
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, vol: number, filterFreq: number, delay = 0) {
    const ctx = this.ensure();
    if (!ctx || !this.master || this.muted) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt);
    filt.connect(gain);
    gain.connect(this.master);
    src.start(t0);
  }

  play(name: SfxName) {
    switch (name) {
      case 'jump':
        this.tone('sine', 300, 0.18, 0.18, 620);
        this.noise(0.08, 0.05, 1200);
        break;
      case 'land':
        this.tone('sine', 150, 0.1, 0.14, 60);
        this.noise(0.07, 0.1, 500);
        break;
      case 'death':
        this.tone('square', 400, 0.12, 0.16, 80);
        this.tone('sawtooth', 200, 0.3, 0.14, 40, 0.05);
        this.noise(0.25, 0.18, 900);
        this.tone('square', 150, 0.25, 0.1, 30, 0.12);
        break;
      case 'clear':
        this.tone('sine', 523, 0.15, 0.14);
        this.tone('sine', 659, 0.15, 0.14, undefined, 0.1);
        this.tone('sine', 784, 0.15, 0.14, undefined, 0.2);
        this.tone('sine', 1047, 0.35, 0.16, undefined, 0.3);
        break;
      case 'click':
        this.tone('sine', 700, 0.05, 0.1, 900);
        break;
      case 'trap':
        this.tone('square', 220, 0.06, 0.1, 180);
        this.noise(0.06, 0.08, 2000);
        break;
      case 'bounce':
        this.tone('sine', 200, 0.2, 0.18, 700);
        this.noise(0.1, 0.06, 800);
        break;
      case 'gate':
        this.tone('sawtooth', 120, 0.3, 0.1, 400);
        this.tone('sine', 600, 0.3, 0.1, 200, 0.05);
        break;
      case 'unlock':
        this.tone('sine', 440, 0.1, 0.12);
        this.tone('sine', 660, 0.12, 0.12, undefined, 0.08);
        break;
      case 'saw':
        this.tone('sawtooth', 90, 0.4, 0.08, 70);
        this.noise(0.3, 0.07, 400);
        break;
      case 'crumble':
        this.noise(0.2, 0.14, 300);
        this.tone('sine', 100, 0.15, 0.1, 50);
        break;
    }
  }
}

export const audio = new AudioEngine();
