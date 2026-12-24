// Performance overlay (F3 or P): FPS, slowest frames, script time and render load.
export const QUALITY = ['Past', "O'rta", 'Yuqori'];
const WINDOW = 600;  // frames kept for the averages
const WARMUP = 1000; // ms ignored after a reset: pauses and quality changes cause hitches

export class FrameStats {
  constructor() {
    this.ms = new Float32Array(WINDOW);
    this.reset();
  }

  reset() {
    this.n = 0;
    this.i = 0;
    this.skip = WARMUP;
  }

  add(ms) {
    if (this.skip > 0) { this.skip -= ms; return; }
    this.ms[this.i] = ms;
    this.i = (this.i + 1) % WINDOW;
    if (this.n < WINDOW) this.n++;
  }

  // fps: average over the window; low: average of the slowest 1% of frames
  result() {
    if (!this.n) return null;
    const a = this.ms.slice(0, this.n).sort();
    const avg = (from) => {
      let s = 0;
      for (let k = from; k < a.length; k++) s += a[k];
      return s / (a.length - from);
    };
    const slow = Math.max(1, Math.round(a.length * 0.01));
    return { fps: 1000 / avg(0), low: 1000 / avg(a.length - slow) };
  }
}

export class Perf {
  constructor(game) {
    this.game = game;
    this.el = document.getElementById('perf');
    this.stats = new FrameStats();
    this.on = false;
    this.last = 0;
    this.js = 0;
    this.shownAt = 0;
    // the composer renders several passes per frame: count them all together
    game.renderer.info.autoReset = false;
  }

  toggle() {
    this.on = !this.on;
    this.el.classList.toggle('hidden', !this.on);
    this.shownAt = 0;
  }

  begin() {
    this.start = performance.now();
    if (this.last) {
      // paused or in the background: these frames say nothing about gameplay
      if (this.game.paused || document.hidden) this.stats.reset();
      else this.stats.add(this.start - this.last);
    }
    this.last = this.start;
    this.game.renderer.info.reset();
  }

  end() {
    const now = performance.now();
    this.js += (now - this.start - this.js) * 0.05;
    if (!this.on || now - this.shownAt < 500) return;
    this.shownAt = now;
    const { renderer, quality } = this.game;
    const { render, memory } = renderer.info;
    const r = this.stats.result();
    const s = renderer.domElement;
    this.el.textContent = [
      r ? `FPS ${r.fps.toFixed(0)}   eng sekin 1%: ${r.low.toFixed(0)}` : "FPS o'lchanmoqda...",
      `Sifat: ${QUALITY[quality]}   ${s.width}x${s.height}`,
      `JS: ${this.js.toFixed(1)} ms`,
      `Chizish: ${render.calls}   uchburchak: ${(render.triangles / 1e6).toFixed(2)} mln`,
      `Geometriya: ${memory.geometries}   tekstura: ${memory.textures}`,
    ].join('\n');
  }
}
