// Synthesised sound effects with WebAudio: no audio files needed.
export class Audio {
  constructor() {
    this.ctx = null;
    this.listener = { x: 0, y: 0, z: 0 };
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    // shared noise buffer
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.initEngine();
  }

  // Freezes every sound, including the looping engine and tyre noise.
  setPaused(p) {
    if (!this.ctx) return;
    (p ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  vol(pos, range = 120) {
    if (!pos) return 1;
    const dx = pos.x - this.listener.x, dy = pos.y - this.listener.y, dz = pos.z - this.listener.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return Math.max(0, 1 - d / range) ** 1.6;
  }

  noiseBurst({ t = 0.2, f0 = 2000, f1 = 300, q = 0.8, gain = 1, type = 'lowpass', pos, range }) {
    if (!this.ctx) return;
    const v = gain * this.vol(pos, range);
    if (v < 0.01) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, now);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), now + t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(v, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + t);
    src.connect(f).connect(g).connect(this.master);
    src.start(now, Math.random());
    src.stop(now + t + 0.05);
  }

  tone({ t = 0.2, f0 = 440, f1 = 440, type = 'sine', gain = 0.5, pos, range }) {
    if (!this.ctx) return;
    const v = gain * this.vol(pos, range);
    if (v < 0.01) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(v, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + t);
    o.connect(g).connect(this.master);
    o.start(now);
    o.stop(now + t + 0.05);
  }

  gun(kind, pos) {
    if (kind === 'pistol') {
      this.noiseBurst({ t: 0.18, f0: 4000, f1: 400, gain: 0.7, pos });
      this.tone({ t: 0.08, f0: 180, f1: 60, type: 'square', gain: 0.25, pos });
    } else if (kind === 'smg') {
      this.noiseBurst({ t: 0.1, f0: 5000, f1: 700, gain: 0.5, pos });
      this.tone({ t: 0.05, f0: 220, f1: 80, type: 'square', gain: 0.15, pos });
    } else if (kind === 'rocket') {
      this.noiseBurst({ t: 0.6, f0: 900, f1: 200, q: 2, type: 'bandpass', gain: 0.8, pos });
    }
  }

  explosion(pos) {
    this.noiseBurst({ t: 1.6, f0: 1400, f1: 40, gain: 1.4, pos, range: 400 });
    this.tone({ t: 0.9, f0: 90, f1: 25, type: 'sine', gain: 1.0, pos, range: 400 });
  }

  impact(pos, strength = 1) {
    this.noiseBurst({ t: 0.25, f0: 900, f1: 120, gain: Math.min(1, 0.3 + strength * 0.5), pos, range: 90 });
    this.tone({ t: 0.18, f0: 120 + Math.random() * 60, f1: 50, type: 'triangle', gain: 0.4 * strength, pos, range: 90 });
  }

  hit(pos) { this.noiseBurst({ t: 0.06, f0: 3000, f1: 1500, type: 'bandpass', q: 3, gain: 0.35, pos, range: 60 }); }

  horn(pos) {
    this.tone({ t: 0.45, f0: 392, f1: 392, type: 'square', gain: 0.18, pos });
    this.tone({ t: 0.45, f0: 494, f1: 494, type: 'square', gain: 0.14, pos });
  }

  pickup() {
    this.tone({ t: 0.12, f0: 660, f1: 990, type: 'triangle', gain: 0.3 });
    setTimeout(() => this.tone({ t: 0.2, f0: 990, f1: 1320, type: 'triangle', gain: 0.3 }), 90);
  }

  fail() { this.tone({ t: 0.6, f0: 300, f1: 120, type: 'sawtooth', gain: 0.25 }); }

  initEngine() {
    const c = this.ctx;
    this.eng = {
      o1: c.createOscillator(), o2: c.createOscillator(), f: c.createBiquadFilter(), g: c.createGain(),
      sk: c.createBufferSource(), skf: c.createBiquadFilter(), skg: c.createGain(),
    };
    const e = this.eng;
    e.o1.type = 'sawtooth';
    e.o2.type = 'square';
    e.f.type = 'lowpass';
    e.f.frequency.value = 600;
    e.g.gain.value = 0;
    e.o1.connect(e.f); e.o2.connect(e.f); e.f.connect(e.g).connect(this.master);
    e.o1.start(); e.o2.start();
    e.sk.buffer = this.noise; e.sk.loop = true;
    e.skf.type = 'bandpass'; e.skf.frequency.value = 1800; e.skf.Q.value = 1.5;
    e.skg.gain.value = 0;
    e.sk.connect(e.skf).connect(e.skg).connect(this.master);
    e.sk.start();
  }

  engine(on, rpm01, throttle, skid) {
    if (!this.ctx) return;
    const e = this.eng, t = this.ctx.currentTime;
    const f = 38 + rpm01 * 120;
    e.o1.frequency.setTargetAtTime(f, t, 0.05);
    e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    e.f.frequency.setTargetAtTime(300 + rpm01 * 900 + throttle * 600, t, 0.08);
    e.g.gain.setTargetAtTime(on ? 0.05 + throttle * 0.06 + rpm01 * 0.04 : 0, t, 0.1);
    e.skg.gain.setTargetAtTime(on ? Math.min(0.25, skid * 0.25) : 0, t, 0.05);
  }
}
