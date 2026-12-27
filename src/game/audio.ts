/**
 * Lightweight synthesized Web Audio API tactile card foley for Solatro.
 * Safe in headless browsers and SSR (gracefully no-ops when muted or unavailable).
 */

const MUTE_STORAGE_KEY = 'solatro_muted_v1';

function loadInitialMuteState(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMuteState(muted: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore quota or privacy sandbox errors
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = loadInitialMuteState();

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
    saveMuteState(value);
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    saveMuteState(this.muted);
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const durationSec = 0.25;
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.055,
    delay = 0,
    attack = 0.008
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(attack, duration * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  private filteredNoise(
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q = 1.6,
    gainPeak = 0.05,
    delay = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(80, freqStart), now);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), now + duration);
    }
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.006, duration * 0.35));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(now);
    source.stop(now + duration + 0.02);
  }

  /** Subtle linen-stock card flip / snap. */
  public cardFlip(pitchMultiplier = 1): void {
    const p = Math.max(0.7, Math.min(1.5, pitchMultiplier));
    this.filteredNoise(0.058, 'bandpass', 2400 * p, 950 * p, 1.4, 0.052, 0);
    this.tone(240 * p, 130 * p, 0.045, 'triangle', 0.028, 0.003, 0.004);
  }

  /** Ceramic & brass poker chip clink. */
  public chipClink(delay = 0, pitchMultiplier = 1): void {
    const p = Math.max(0.75, Math.min(1.4, pitchMultiplier));
    // Short dry ceramic transient
    this.filteredNoise(0.022, 'highpass', 3800 * p, 2900 * p, 1.1, 0.032, delay);
    // Two inharmonic metallic partials for an authentic subtle clink
    this.tone(2380 * p, 2320 * p, 0.075, 'sine', 0.024, delay, 0.002);
    this.tone(3920 * p, 3810 * p, 0.06, 'sine', 0.014, delay + 0.002, 0.002);
  }

  /** Shimmering ascending bell chime when a Joker wildcard is banked. */
  public jokerChime(): void {
    this.tone(523.25, 523.25, 0.24, 'triangle', 0.048, 0);
    this.tone(659.25, 659.25, 0.26, 'triangle', 0.046, 0.065);
    this.tone(783.99, 783.99, 0.34, 'sine', 0.052, 0.13);
    this.tone(1046.5, 1046.5, 0.42, 'sine', 0.032, 0.195);
    this.tone(1567.98, 1567.98, 0.26, 'sine', 0.014, 0.21);
  }

  /** Low damped thud on bust / missed round target / Joker destruction. */
  public bustThud(): void {
    this.tone(148, 44, 0.28, 'sine', 0.095, 0, 0.005);
    this.tone(98, 38, 0.24, 'triangle', 0.045, 0.01, 0.006);
    this.filteredNoise(0.14, 'lowpass', 340, 110, 0.9, 0.048, 0);
  }

  /** Crisp whip-snap + tense pluck when a Sabotage is applied. */
  public sabotageSnap(): void {
    this.filteredNoise(0.052, 'bandpass', 2200, 620, 2.2, 0.08, 0);
    this.tone(415, 165, 0.11, 'triangle', 0.055, 0.008, 0.003);
    this.tone(311.13, 293.66, 0.22, 'sine', 0.042, 0.055, 0.006);
  }

  public select(selected: boolean): void {
    this.cardFlip(selected ? 1.12 : 0.88);
  }

  public discard(): void {
    this.cardFlip(0.84);
    this.cardFlip(0.76);
    this.filteredNoise(0.11, 'bandpass', 1400, 520, 1.0, 0.035, 0.035);
  }

  public playHand(strength: number): void {
    const base = 270 + strength * 24;
    this.cardFlip(1.06);
    this.tone(base, base * 1.1, 0.12, 'triangle', 0.048, 0.02);
    this.chipClink(0.055, 0.95 + Math.min(strength, 8) * 0.035);
    if (strength >= 4) {
      this.chipClink(0.115, 1.08 + Math.min(strength, 8) * 0.03);
    }
    if (strength >= 6) {
      this.tone(base * 1.5, base * 1.72, 0.24, 'sine', 0.042, 0.14);
    }
  }

  public jokerBanked(): void {
    this.jokerChime();
  }

  public jokerDestroyed(): void {
    this.sabotageSnap();
    this.bustThud();
  }

  public shopBuy(): void {
    this.chipClink(0, 1.0);
    this.chipClink(0.058, 1.18);
  }

  public roundClear(): void {
    this.chipClink(0, 0.98);
    this.tone(392, 392, 0.14, 'triangle', 0.046, 0.02);
    this.tone(493.88, 493.88, 0.16, 'triangle', 0.046, 0.095);
    this.tone(587.33, 587.33, 0.3, 'sine', 0.052, 0.175);
  }

  public shieldSave(): void {
    this.tone(330, 440, 0.18, 'triangle', 0.052, 0);
    this.chipClink(0.09, 1.12);
    this.tone(523.25, 392, 0.26, 'sine', 0.045, 0.14);
  }

  public gameOver(): void {
    this.bustThud();
    this.tone(261.63, 220, 0.22, 'triangle', 0.04, 0.08);
    this.tone(196.0, 164.81, 0.36, 'sine', 0.036, 0.22);
  }
}

export const sound = new SoundEngine();
