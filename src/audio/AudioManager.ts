import { SettingsState } from '../types';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private ambienceGain: GainNode | null = null;
  private unlocked = false;
  private settings: SettingsState;

  constructor(settings: SettingsState) {
    this.settings = settings;
  }

  public updateSettings(settings: SettingsState): void {
    this.settings = settings;
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.engineGain) return;
    const now = this.ctx.currentTime;
    const m = settings.muted ? 0 : settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(m, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(settings.sfxVolume, now, 0.05);
    if (this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(settings.sfxVolume * 0.08, now, 0.1);
    }
  }

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.engineGain = this.ctx.createGain();
      this.ambienceGain = this.ctx.createGain();

      this.masterGain.gain.value = this.settings.muted ? 0 : this.settings.masterVolume;
      this.sfxGain.gain.value = this.settings.sfxVolume;
      this.engineGain.gain.value = 0;
      this.ambienceGain.gain.value = this.settings.sfxVolume * 0.06;

      this.sfxGain.connect(this.masterGain);
      this.engineGain.connect(this.masterGain);
      this.ambienceGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Continuous electric battery-rickshaw motor hum (2 detuned oscillators + lowpass)
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 480;
      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc1.type = 'triangle';
      this.engineOsc2.type = 'sawtooth';
      this.engineOsc1.frequency.value = 72;
      this.engineOsc2.frequency.value = 144;
      const g2 = this.ctx.createGain();
      g2.gain.value = 0.25;
      this.engineOsc1.connect(filter);
      this.engineOsc2.connect(g2);
      g2.connect(filter);
      filter.connect(this.engineGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Subtle Dhaka urban ambience (filtered brown-ish noise bed)
      const bufLen = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufLen; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 2.4;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const ambFilter = this.ctx.createBiquadFilter();
      ambFilter.type = 'bandpass';
      ambFilter.frequency.value = 260;
      ambFilter.Q.value = 0.6;
      noise.connect(ambFilter);
      ambFilter.connect(this.ambienceGain);
      noise.start();

      this.unlocked = true;
    } catch {
      this.unlocked = false;
    }
  }

  public updateEngine(speedMs: number, active: boolean, nitro: boolean, braking: boolean): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    const absSpd = Math.abs(speedMs);
    const pitch = 68 + absSpd * 10.5 + (nitro ? 55 : 0);
    const gain = (0.04 + Math.min(absSpd / 28, 1) * 0.12 + (nitro ? 0.05 : 0)) * this.settings.engineVolume;
    this.engineOsc1.frequency.setTargetAtTime(pitch, now, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(pitch * (nitro ? 2.5 : 2.02), now, 0.06);
    this.engineGain.gain.setTargetAtTime(gain, now, 0.08);
    if (braking && absSpd > 6 && Math.random() < 0.08) {
      this.tone(1850, 0.08, 'sine', 0.025, -450);
    }
  }

  public vibrate(pattern: number | number[]): void {
    if (!this.settings.vibration || !navigator.vibrate) return;
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore unsupported
    }
  }

  public playHorn(hornId: string): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    switch (hornId) {
      case 'horn_air':
        this.tone(330, 0.34, 'sawtooth', 0.2, 12);
        this.tone(415, 0.34, 'sawtooth', 0.16, 15);
        this.tone(494, 0.34, 'square', 0.08, 10);
        break;
      case 'horn_melody': {
        const notes = [523, 659, 784, 659];
        notes.forEach((n, idx) => {
          window.setTimeout(() => this.tone(n, 0.11, 'square', 0.14, 0), idx * 105);
        });
        break;
      }
      case 'horn_truck':
        this.tone(195, 0.48, 'sawtooth', 0.24, -8);
        this.tone(246, 0.48, 'sawtooth', 0.18, -6);
        break;
      default:
        // Classic BD easybike double beep
        this.tone(620, 0.11, 'square', 0.14, 0);
        this.tone(780, 0.11, 'triangle', 0.12, 0);
        window.setTimeout(() => {
          this.tone(620, 0.14, 'square', 0.14, 0);
          this.tone(780, 0.14, 'triangle', 0.12, 0);
        }, 145);
        break;
    }
    this.vibrate(35);
  }

  public playSoundBomb(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    // Deep bass shockwave + loud horn screech + noise burst
    this.tone(180, 0.65, 'sawtooth', 0.32, -135);
    this.tone(92, 0.72, 'square', 0.26, -50);
    this.tone(740, 0.28, 'sawtooth', 0.2, -320);
    this.noise(0.45, 0.32, 1200);
    this.vibrate([60, 30, 120]);
  }

  public playCrash(intensity = 1): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const clamped = Math.max(0.3, Math.min(1.6, intensity));
    this.noise(0.42 * clamped, 0.28 * clamped, 950);
    this.tone(145, 0.28, 'square', 0.22 * clamped, -95);
    this.tone(70, 0.38, 'sawtooth', 0.18 * clamped, -35);
    this.vibrate(Math.round(50 + clamped * 60));
  }

  public playCoin(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    this.tone(920, 0.09, 'sine', 0.14, 340);
    window.setTimeout(() => this.tone(1320, 0.14, 'sine', 0.12, 120), 65);
  }

  public playChargeTick(): void {
    if (!this.ctx || !this.sfxGain) return;
    this.tone(520, 0.08, 'sine', 0.06, 220);
  }

  public playNitro(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    this.noise(0.25, 0.14, 2400);
    this.tone(240, 0.25, 'sawtooth', 0.12, 320);
  }

  public playClick(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    this.tone(700, 0.045, 'triangle', 0.09, 120);
  }

  public playMissionComplete(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    [523, 659, 784, 1046].forEach((n, i) => {
      window.setTimeout(() => this.tone(n, 0.18, 'triangle', 0.16, 0), i * 110);
    });
    this.vibrate([40, 40, 90]);
  }

  public tone(freq: number, dur: number, type: OscillatorType = 'sawtooth', gain = 0.15, slide = 0): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide !== 0) {
      o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    }
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, gain: number, cutoff: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const sampleCount = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  public dispose(): void {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
  }
}
