import type { GameEvent } from './engine';

type ToneOptions = {
  frequency: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  slideTo?: number;
  delay?: number;
};

export class SoundFx {
  muted = false;

  private ctx: AudioContext | null = null;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  unlock(): void {
    const ctx = this.ensure();
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  }

  play(event: GameEvent): void {
    switch (event.type) {
      case 'move':
        this.tone({ frequency: 200, duration: 0.045, type: 'square', volume: 0.012 });
        break;
      case 'rotate':
        this.tone({ frequency: 340, duration: 0.055, type: 'triangle', volume: 0.02 });
        break;
      case 'lock':
        this.tone({
          frequency: 150,
          duration: 0.07,
          type: 'square',
          volume: 0.02,
          slideTo: 100,
        });
        break;
      case 'harddrop':
        this.tone({
          frequency: 100,
          duration: 0.11,
          type: 'sawtooth',
          volume: 0.025,
          slideTo: 55,
        });
        break;
      case 'clear': {
        const count = event.count;
        this.tone({
          frequency: 440 + count * 90,
          duration: 0.16,
          type: 'sine',
          volume: 0.05,
          slideTo: 660 + count * 90,
        });
        break;
      }
      case 'restore':
        this.tone({
          frequency: 300,
          duration: 0.45,
          type: 'sine',
          volume: 0.05,
          slideTo: 900,
        });
        this.tone({
          frequency: 600,
          duration: 0.35,
          type: 'triangle',
          volume: 0.035,
          slideTo: 1200,
          delay: 0.08,
        });
        break;
      case 'secure':
        this.tone({
          frequency: 560,
          duration: 0.14,
          type: 'triangle',
          volume: 0.045,
          slideTo: 840,
        });
        break;
      case 'overflow':
        this.tone({
          frequency: 170,
          duration: 0.4,
          type: 'sawtooth',
          volume: 0.04,
          slideTo: 55,
        });
        break;
      case 'won':
        [523, 659, 784, 1047].forEach((frequency, index) =>
          this.tone({
            frequency,
            duration: 0.35,
            type: 'triangle',
            volume: 0.055,
            delay: index * 0.11,
          }),
        );
        break;
      case 'lost':
        [320, 250, 190, 130].forEach((frequency, index) =>
          this.tone({
            frequency,
            duration: 0.3,
            type: 'sawtooth',
            volume: 0.035,
            slideTo: frequency * 0.7,
            delay: index * 0.11,
          }),
        );
        break;
      default:
        break;
    }
  }

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      try {
        const AudioCtor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) return null;
        this.ctx = new AudioCtor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(options: ToneOptions): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const { frequency, duration, type = 'sine', volume = 0.04, slideTo, delay = 0 } = options;
    const start = ctx.currentTime + delay;
    const end = start + duration;

    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(20, frequency), start);
    if (slideTo) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), end);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(end + 0.02);
  }
}
