/**
 * Lightweight synthesized Web Audio API tactile card foley for Solatro.
 * Safe in headless browsers and SSR (gracefully no-ops when muted or unavailable).
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.06,
    delay = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public select(selected: boolean): void {
    if (selected) {
      this.tone(420, 560, 0.065, 'triangle', 0.045);
    } else {
      this.tone(440, 320, 0.06, 'triangle', 0.035);
    }
  }

  public discard(): void {
    this.tone(260, 140, 0.11, 'sine', 0.055);
    this.tone(200, 110, 0.12, 'triangle', 0.035, 0.035);
  }

  public playHand(strength: number): void {
    const base = 260 + strength * 26;
    this.tone(base, base * 1.12, 0.12, 'triangle', 0.06, 0);
    this.tone(base * 1.25, base * 1.38, 0.14, 'triangle', 0.055, 0.065);
    if (strength >= 5) {
      this.tone(base * 1.5, base * 1.75, 0.22, 'sine', 0.06, 0.12);
    }
  }

  public jokerBanked(): void {
    this.tone(523.25, 523.25, 0.12, 'triangle', 0.06, 0);
    this.tone(659.25, 659.25, 0.14, 'triangle', 0.06, 0.08);
    this.tone(783.99, 783.99, 0.26, 'sine', 0.065, 0.16);
  }

  public jokerDestroyed(): void {
    this.tone(280, 120, 0.18, 'sawtooth', 0.045, 0);
    this.tone(190, 75, 0.26, 'sawtooth', 0.04, 0.09);
  }

  public shopBuy(): void {
    this.tone(587.33, 880, 0.11, 'triangle', 0.055, 0);
    this.tone(880, 1174.66, 0.16, 'sine', 0.045, 0.06);
  }

  public roundClear(): void {
    this.tone(392, 392, 0.12, 'triangle', 0.055, 0);
    this.tone(493.88, 493.88, 0.12, 'triangle', 0.055, 0.09);
    this.tone(587.33, 587.33, 0.26, 'triangle', 0.065, 0.18);
  }

  public shieldSave(): void {
    this.tone(330, 440, 0.18, 'triangle', 0.06, 0);
    this.tone(520, 390, 0.24, 'sine', 0.055, 0.12);
  }

  public gameOver(): void {
    this.tone(293.66, 261.63, 0.18, 'triangle', 0.055, 0);
    this.tone(246.94, 196.0, 0.34, 'triangle', 0.055, 0.16);
  }
}

export const sound = new SoundEngine();
