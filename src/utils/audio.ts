class SoundEngine {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    gainPeak: number,
    delaySec = 0,
    type: OscillatorType = 'sine'
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playRoundStart(enabled: boolean) {
    if (!enabled) return;
    this.playTone(523.25, 0.16, 0.06, 0);
    this.playTone(659.25, 0.22, 0.06, 0.08);
  }

  playTick(enabled: boolean) {
    if (!enabled) return;
    this.playTone(880, 0.06, 0.025, 0, 'triangle');
  }

  playTurnLock(enabled: boolean) {
    if (!enabled) return;
    this.playTone(440, 0.14, 0.05, 0);
    this.playTone(587.33, 0.2, 0.055, 0.07);
  }

  playReveal(enabled: boolean) {
    if (!enabled) return;
    this.playTone(523.25, 0.16, 0.045, 0);
  }

  playRowFlip(enabled: boolean, kind: 'unique' | 'shared' | 'invalid') {
    if (!enabled) return;
    if (kind === 'shared') {
      // Twin chime for Same Brain!
      this.playTone(587.33, 0.16, 0.05, 0);
      this.playTone(880, 0.22, 0.055, 0.06);
      return;
    }
    if (kind === 'unique') {
      this.playTone(659.25, 0.14, 0.045, 0);
      return;
    }
    this.playTone(293.66, 0.1, 0.03, 0, 'triangle');
  }

  playVerdictFanfare(enabled: boolean, isTie: boolean) {
    if (!enabled) return;
    if (isTie) {
      this.playTone(523.25, 0.22, 0.045, 0);
      this.playTone(659.25, 0.28, 0.045, 0.09);
      return;
    }
    this.playTone(523.25, 0.18, 0.045, 0);
    this.playTone(659.25, 0.2, 0.045, 0.07);
    this.playTone(783.99, 0.34, 0.055, 0.14);
  }
}

export const soundEngine = new SoundEngine();
