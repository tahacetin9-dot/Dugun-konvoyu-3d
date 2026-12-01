// Özgün, telifsiz düğün konvoyu müziği: Web Audio ile gerçek zamanlı sentezlenen davul + zurna.
// Hicaz makamı esintili, 2/4 halay ritminde; hiçbir kayıt/şarkı kullanılmaz (yayında telif sorunu olmaz).
// Zamanlama "ileriye bakan zamanlayıcı" ile yapılır: notalar ses saatinde önceden planlanır, takılma olmaz.

// Hicaz dizisi (D kökenli): D Eb F# G A Bb C D — Hz
const D4 = 293.66;
const HICAZ = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16, 17, 19].map((s) => D4 * 2 ** (s / 12));
// 4 cümlelik özgün melodi (dizi indeksi; -1 = es). Her eleman bir sekizlik.
const PHRASES: number[][] = [
  [4, 4, 5, 4, 3, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0],
  [7, 7, 6, 5, 6, 5, 4, 3, 4, 5, 4, 3, 2, 1, 2, -1],
  [4, 5, 6, 7, 8, 7, 6, 5, 6, 5, 4, 3, 4, 3, 2, 1],
  [2, 3, 4, 3, 2, 1, 0, 1, 2, 1, 0, -1, 0, 0, -1, -1],
];
// davul: 1 = DÜM (tokmak), 2 = tek (çubuk), 0 = boş — 16 sekizlik (iki ölçü 2/4 x 2)
const DRUM = [1, 0, 2, 2, 1, 0, 2, 0, 1, 0, 2, 2, 1, 2, 2, 2];

export class Music {
  private timer: number | null = null;
  private next = 0;
  private step = 0;
  private bus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  tempo = 132; // BPM (çeyrek)
  energy = 0; // büyük hediyelerde coşku (0..1)

  constructor(private ctx: AudioContext, out: AudioNode) {
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(out);
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  get playing() { return this.timer !== null; }

  setVolume(v: number) {
    if (!this.bus) return;
    this.bus.gain.setTargetAtTime(Math.max(0, Math.min(1, v)) * 0.55, this.ctx.currentTime, 0.3);
  }

  start() {
    if (this.timer !== null) return;
    this.next = this.ctx.currentTime + 0.1;
    this.step = 0;
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private schedule() {
    const eighth = 60 / (this.tempo * (1 + this.energy * 0.12)) / 2;
    while (this.next < this.ctx.currentTime + 0.25) {
      const s = this.step;
      const phrase = PHRASES[Math.floor(s / 16) % PHRASES.length];
      const i = s % 16;
      const note = phrase[i];
      const drum = DRUM[i];
      if (drum === 1) this.dum(this.next);
      if (drum === 2) this.tek(this.next, i % 4 === 3 ? 0.5 : 0.8);
      if (this.energy > 0.3 && i % 2 === 1) this.tek(this.next + eighth / 2, 0.35);
      if (note >= 0) {
        // ardışık aynı nota ise bağla (zurnanın uzun nefesi)
        let len = 1;
        while (i + len < 16 && phrase[i + len] === note && len < 2) len++;
        const prev = i > 0 ? phrase[i - 1] : -1;
        if (!(prev === note && i > 0 && phrase[i - 2] !== note && len === 1 && Math.random() < 0)) this.zurna(this.next, HICAZ[note], eighth * len * 0.95, prev >= 0 && prev !== note);
      }
      this.next += eighth;
      this.step = (this.step + 1) % (16 * PHRASES.length);
    }
  }

  /** Zurna: parlak, nazal çift kamışlı ses — testere + kare dalga, bant geçiren filtre, vibrato, süsleme */
  private zurna(t: number, f: number, dur: number, slide: boolean) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.9;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 250;
    const vib = ctx.createOscillator();
    const vibG = ctx.createGain();
    vib.frequency.value = 5.8; vibG.gain.value = f * 0.012;
    vib.connect(vibG);
    for (const [type, mul, lvl] of [['sawtooth', 1, 0.5], ['square', 1.003, 0.25]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      // süsleme: notaya alttan kayarak gir
      o.frequency.setValueAtTime(slide ? f * 0.94 * mul : f * mul, t);
      o.frequency.exponentialRampToValueAtTime(f * mul, t + 0.04);
      vibG.connect(o.frequency);
      const og = ctx.createGain(); og.gain.value = lvl;
      o.connect(og).connect(hp);
      o.start(t); o.stop(t + dur + 0.05);
    }
    hp.connect(bp).connect(g).connect(this.bus!);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.02);
    g.gain.setValueAtTime(0.2, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0, t + dur);
    vib.start(t); vib.stop(t + dur + 0.05);
  }

  /** Davul tokmak vuruşu: derin "DÜM" */
  private dum(t: number) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.18);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(this.bus!);
    o.start(t); o.stop(t + 0.4);
    this.hit(t, 400, 0.25, 0.08, 'lowpass');
  }

  /** Davul çubuk vuruşu: kuru "tek" */
  private tek(t: number, vel: number) { this.hit(t, 2600, 0.35 * vel, 0.06, 'highpass'); }

  private hit(t: number, freq: number, gain: number, dur: number, type: BiquadFilterType) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.bus!);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.01);
  }

  dispose() { this.stop(); this.bus?.disconnect(); this.bus = null; }
}
