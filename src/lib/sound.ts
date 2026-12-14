export type SoundName =
  | 'tap'
  | 'select'
  | 'deselect'
  | 'draw'
  | 'discard'
  | 'take'
  | 'turn'
  | 'win'
  | 'lose'
  | 'message'
  | 'quick'
  | 'reaction'
  | 'start'
  | 'error';

type ToneOptions = {
  freq: number;
  endFreq?: number;
  duration: number;
  delay?: number;
  type?: OscillatorType;
  gain?: number;
};

/**
 * Tiny Web Audio synthesizer — no audio downloads, no idle processing.
 * The AudioContext is only created or resumed after a user gesture.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** Call from a user gesture to unlock audio on iOS Safari. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!this.ctx) {
      try {
        this.ctx = new Ctor();
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    const Ctor = typeof window !== 'undefined'
      ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
    if (!Ctor) return null;
    if (!this.ctx) {
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private tone(ctx: AudioContext, opts: ToneOptions): void {
    const start = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.freq, start);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), start + opts.duration);
    }
    const peak = opts.gain ?? 0.05;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.018, opts.duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + opts.duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + opts.duration + 0.03);
  }

  play(name: SoundName): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      switch (name) {
        case 'tap':
          this.tone(ctx, { freq: 520, duration: 0.045, type: 'sine', gain: 0.028 });
          break;
        case 'select':
          this.tone(ctx, { freq: 620, endFreq: 780, duration: 0.06, type: 'triangle', gain: 0.04 });
          break;
        case 'deselect':
          this.tone(ctx, { freq: 520, endFreq: 400, duration: 0.05, type: 'triangle', gain: 0.03 });
          break;
        case 'draw':
          this.tone(ctx, { freq: 380, endFreq: 640, duration: 0.07, type: 'triangle', gain: 0.045 });
          this.tone(ctx, { freq: 740, duration: 0.05, delay: 0.055, type: 'sine', gain: 0.025 });
          break;
        case 'discard':
          this.tone(ctx, { freq: 250, endFreq: 150, duration: 0.085, type: 'triangle', gain: 0.06 });
          break;
        case 'take':
          this.tone(ctx, { freq: 460, endFreq: 600, duration: 0.055, type: 'triangle', gain: 0.045 });
          this.tone(ctx, { freq: 700, duration: 0.055, delay: 0.05, type: 'sine', gain: 0.03 });
          break;
        case 'turn':
          this.tone(ctx, { freq: 587.33, duration: 0.12, type: 'sine', gain: 0.045 });
          this.tone(ctx, { freq: 880, duration: 0.16, delay: 0.12, type: 'sine', gain: 0.045 });
          break;
        case 'start':
          this.tone(ctx, { freq: 392, duration: 0.1, type: 'triangle', gain: 0.045 });
          this.tone(ctx, { freq: 523.25, duration: 0.1, delay: 0.09, type: 'triangle', gain: 0.045 });
          this.tone(ctx, { freq: 659.25, duration: 0.16, delay: 0.18, type: 'triangle', gain: 0.05 });
          break;
        case 'win':
          [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) =>
            this.tone(ctx, { freq, duration: 0.24, delay: i * 0.11, type: 'triangle', gain: 0.055 }),
          );
          this.tone(ctx, { freq: 1567.98, duration: 0.3, delay: 0.44, type: 'sine', gain: 0.03 });
          break;
        case 'lose':
          [392, 349.23, 293.66].forEach((freq, i) =>
            this.tone(ctx, { freq, duration: 0.17, delay: i * 0.12, type: 'sine', gain: 0.035 }),
          );
          break;
        case 'message':
          this.tone(ctx, { freq: 880, duration: 0.045, type: 'sine', gain: 0.028 });
          this.tone(ctx, { freq: 1046.5, duration: 0.06, delay: 0.05, type: 'sine', gain: 0.025 });
          break;
        case 'quick':
          this.tone(ctx, { freq: 660, endFreq: 880, duration: 0.09, type: 'triangle', gain: 0.04 });
          break;
        case 'reaction':
          this.tone(ctx, { freq: 500, endFreq: 940, duration: 0.075, type: 'sine', gain: 0.04 });
          break;
        case 'error':
          this.tone(ctx, { freq: 220, endFreq: 170, duration: 0.13, type: 'triangle', gain: 0.045 });
          break;
      }
    } catch {
      // Audio failures should never interrupt gameplay.
    }
  }
}

export const soundEngine = new SoundEngine();
