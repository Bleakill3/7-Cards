class SoundEffects {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('seven_cards_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(val: boolean): void {
    this.muted = val;
    try {
      localStorage.setItem('seven_cards_muted', val ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }

  private getCtx(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playCardSelect(): void {
    this.tone(520, 0.04, 'triangle', 0.05);
  }

  public playLockIn(): void {
    this.tone(440, 0.06, 'sine', 0.06);
    setTimeout(() => this.tone(660, 0.08, 'sine', 0.06), 60);
  }

  public playDeal(): void {
    this.tone(320, 0.05, 'triangle', 0.04);
  }

  public playShowdownWin(): void {
    this.tone(523.25, 0.1, 'sine', 0.07);
    setTimeout(() => this.tone(659.25, 0.1, 'sine', 0.07), 90);
    setTimeout(() => this.tone(783.99, 0.18, 'sine', 0.08), 180);
  }

  private tone(freq: number, duration: number, type: OscillatorType, gainVal: number): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(gainVal, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // Ignore audio errors
    }
  }
}

export const soundFx = new SoundEffects();
