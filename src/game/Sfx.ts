// Web Audio ile sentezlenen sesler (harici ses dosyası/lisans gerekmez).
// iOS Safari: ses ancak bir kullanıcı dokunuşundan sonra açılabilir -> unlock().
import { Music } from './Music';

export class Sfx {
  music: Music | null = null;
  private musicWanted = false;
  private musicVol = 0.45;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  enabled = true;
  private noiseBuf: AudioBuffer | null = null;
  private lastHorn = 0;

  get unlocked() { return !!this.ctx && this.ctx.state === 'running'; }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        const comp = this.ctx.createDynamicsCompressor();
        this.master.connect(comp).connect(this.ctx.destination);
        const len = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      void this.ctx.resume().then(() => this.applyMusic());
      this.applyMusic();
    } catch { /* ses desteklenmiyor */ }
  }

  private ok() { return this.enabled && this.ctx && this.master && this.ctx.state === 'running'; }

  /** İki tonlu araba kornası */
  horn(duration = 0.35, delay = 0, pitch = 1) {
    if (!this.ok()) return;
    const ctx = this.ctx!, t = ctx.currentTime + delay;
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 1800;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.02);
    g.gain.setValueAtTime(0.22, t + duration);
    g.gain.linearRampToValueAtTime(0, t + duration + 0.05);
    for (const fr of [415 * pitch, 520 * pitch]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = fr;
      o.connect(f);
      o.start(t); o.stop(t + duration + 0.1);
    }
    f.connect(g).connect(this.master!);
  }

  /** Düğün konvoyu klasiği: "dıt dıt dıt-dıt-dıııt" */
  hornMelody(times = 1) {
    if (!this.ok()) return;
    const now = performance.now();
    if (now - this.lastHorn < 1500) return;
    this.lastHorn = now;
    const pattern = [[0, 0.16], [0.25, 0.16], [0.5, 0.12], [0.68, 0.12], [0.86, 0.5]];
    for (let r = 0; r < times; r++) for (const [d, len] of pattern) this.horn(len, r * 1.6 + d, r % 2 ? 1.06 : 1);
  }

  honk() { this.horn(0.18); this.horn(0.18, 0.25); }

  private noise(dur: number, freq: number, q: number, gain: number, delay = 0, type: BiquadFilterType = 'bandpass') {
    if (!this.ok()) return;
    const ctx = this.ctx!, t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master!);
    s.start(t); s.stop(t + dur);
  }

  crash() {
    if (!this.ok()) return;
    this.noise(0.6, 900, 0.7, 0.9);
    this.noise(0.9, 3500, 1.5, 0.35, 0.05);
    const ctx = this.ctx!, t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(35, t + 0.4);
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g).connect(this.master!);
    o.start(t); o.stop(t + 0.5);
  }

  firework(delay = 0) {
    if (!this.ok()) return;
    const ctx = this.ctx!, t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1800, t);
    o.frequency.exponentialRampToValueAtTime(500, t + 0.8);
    g.gain.setValueAtTime(0.04, t);
    g.gain.linearRampToValueAtTime(0, t + 0.8);
    o.connect(g).connect(this.master!);
    o.start(t); o.stop(t + 0.85);
    this.noise(0.9, 600, 0.5, 0.7, delay + 0.85, 'lowpass');
    this.noise(1.2, 5000, 0.8, 0.12, delay + 0.9);
  }

  chime() {
    if (!this.ok()) return;
    const ctx = this.ctx!;
    [880, 1108, 1318, 1760].forEach((fr, i) => {
      const t = ctx.currentTime + i * 0.08;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = fr;
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      o.connect(g).connect(this.master!);
      o.start(t); o.stop(t + 0.6);
    });
  }

  skid(dur = 1) { this.noise(dur, 2400, 6, 0.12); }

  rev() {
    if (!this.ok()) return;
    const ctx = this.ctx!, t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    o.type = 'sawtooth';
    f.type = 'lowpass'; f.frequency.value = 600;
    o.frequency.setValueAtTime(60, t);
    o.frequency.exponentialRampToValueAtTime(190, t + 0.6);
    o.frequency.exponentialRampToValueAtTime(90, t + 1.2);
    g.gain.setValueAtTime(0.0, t);
    g.gain.linearRampToValueAtTime(0.25, t + 0.1);
    g.gain.linearRampToValueAtTime(0, t + 1.2);
    o.connect(f).connect(g).connect(this.master!);
    o.start(t); o.stop(t + 1.25);
  }

  /** Arka plan müziği (özgün davul-zurna). Ses kilidi açılınca otomatik başlar. */
  setMusic(on: boolean, volume01: number) {
    this.musicWanted = on;
    this.musicVol = volume01;
    this.applyMusic();
  }
  /** Büyük hediyelerde coşku: tempo ve davul yoğunluğu artar */
  hype(seconds: number) {
    if (!this.music) return;
    this.music.energy = 1;
    clearTimeout(this.hypeTimer);
    this.hypeTimer = window.setTimeout(() => { if (this.music) this.music.energy = 0; }, seconds * 1000);
  }
  private hypeTimer = 0;
  private applyMusic() {
    if (!this.ctx || !this.master || this.ctx.state !== 'running') return;
    this.music ??= new Music(this.ctx, this.master);
    if (this.musicWanted && this.enabled) { this.music.start(); this.music.setVolume(this.musicVol); }
    else { this.music.setVolume(0); this.music.stop(); }
  }

  dispose() { this.music?.dispose(); this.music = null; void this.ctx?.close(); this.ctx = null; }
}
