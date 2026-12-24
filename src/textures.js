// Procedural textures drawn on canvas: no external image assets.
import * as THREE from 'three';

export function rng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTexture(c, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function addNoise(ctx, w, h, amount, rand) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

// One facade texture = 4 bays wide x 4 floors high (16m x 14m in world space).
export function facadeTexture(style, seed = 1) {
  const r = rng(seed);
  const S = 512;
  const [c, g] = makeCanvas(S, S);
  const bay = S / 4;
  const floor = S / 4;

  if (style === 'glass') {
    g.fillStyle = '#d9dde2';
    g.fillRect(0, 0, S, S);
    for (let fy = 0; fy < 4; fy++) {
      for (let bx = 0; bx < 4; bx++) {
        const x = bx * bay + 4, y = fy * floor + 6, w = bay - 8, h = floor - 12;
        const grad = g.createLinearGradient(x, y, x + w, y + h);
        const tone = 30 + r() * 30;
        grad.addColorStop(0, `rgb(${tone + 40},${tone + 70},${tone + 100})`);
        grad.addColorStop(0.55, `rgb(${tone},${tone + 20},${tone + 45})`);
        grad.addColorStop(1, `rgb(${tone + 25},${tone + 45},${tone + 70})`);
        g.fillStyle = grad;
        g.fillRect(x, y, w, h);
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.fillRect(x + w * 0.15, y, w * 0.12, h);
        g.fillStyle = 'rgba(200,205,210,0.9)';
        g.fillRect(x + w / 2 - 1, y, 2, h);
      }
    }
    addNoise(g, S, S, 10, r);
  } else if (style === 'office') {
    g.fillStyle = '#e6e2da';
    g.fillRect(0, 0, S, S);
    for (let fy = 0; fy < 4; fy++) {
      const y = fy * floor + floor * 0.3, h = floor * 0.5;
      const grad = g.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, '#5c7892');
      grad.addColorStop(1, '#22313f');
      g.fillStyle = grad;
      g.fillRect(0, y, S, h);
      for (let bx = 0; bx <= 8; bx++) {
        g.fillStyle = '#cfcac0';
        g.fillRect(bx * (S / 8) - 3, y, 6, h);
      }
      for (let bx = 0; bx < 8; bx++) {
        if (r() < 0.25) {
          g.fillStyle = 'rgba(230,225,210,0.55)';
          g.fillRect(bx * (S / 8) + 3, y, S / 8 - 6, h * (0.3 + r() * 0.5));
        }
      }
    }
    addNoise(g, S, S, 14, r);
  } else if (style === 'residential') {
    g.fillStyle = '#efe7dc';
    g.fillRect(0, 0, S, S);
    for (let fy = 0; fy < 4; fy++) {
      for (let bx = 0; bx < 4; bx++) {
        const cx = bx * bay + bay / 2, y = fy * floor + floor * 0.22;
        const w = bay * 0.46, h = floor * 0.56;
        g.fillStyle = '#b8ad9e';
        g.fillRect(cx - w / 2 - 5, y - 5, w + 10, h + 10);
        const lit = r() < 0.12;
        g.fillStyle = lit ? '#e8d6a0' : (r() < 0.5 ? '#3a4b5c' : '#2c3946');
        g.fillRect(cx - w / 2, y, w, h);
        g.fillStyle = '#efe7dc';
        g.fillRect(cx - 2, y, 4, h);
        g.fillRect(cx - w / 2, y + h * 0.4, w, 3);
        if (r() < 0.3) {
          g.fillStyle = r() < 0.5 ? '#a8584a' : '#5a7a4a';
          g.fillRect(cx - w / 2, y, w, h * (0.25 + r() * 0.4));
        }
        if (r() < 0.35) {
          g.fillStyle = '#8f8678';
          g.fillRect(cx - w / 2 - 12, y + h - 4, w + 24, 10);
          g.fillStyle = '#6d665c';
          for (let k = 0; k < 7; k++) g.fillRect(cx - w / 2 - 10 + k * ((w + 20) / 6), y + h - 18, 3, 16);
        }
      }
    }
    addNoise(g, S, S, 16, r);
  } else {
    // panel blocks
    g.fillStyle = '#e9e7e1';
    g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(120,118,110,0.6)';
    g.lineWidth = 3;
    for (let fy = 0; fy <= 4; fy++) { g.beginPath(); g.moveTo(0, fy * floor); g.lineTo(S, fy * floor); g.stroke(); }
    for (let bx = 0; bx <= 4; bx++) { g.beginPath(); g.moveTo(bx * bay, 0); g.lineTo(bx * bay, S); g.stroke(); }
    for (let fy = 0; fy < 4; fy++) {
      for (let bx = 0; bx < 4; bx++) {
        const x = bx * bay + bay * 0.28, y = fy * floor + floor * 0.3;
        const w = bay * 0.44, h = floor * 0.42;
        g.fillStyle = r() < 0.1 ? '#e2cf92' : '#33414f';
        g.fillRect(x, y, w, h);
        g.fillStyle = '#e9e7e1';
        g.fillRect(x + w / 2 - 2, y, 4, h);
      }
    }
    addNoise(g, S, S, 18, r);
  }
  return toTexture(c);
}

export function roofTexture() {
  const r = rng(77);
  const S = 256;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#8a8884';
  g.fillRect(0, 0, S, S);
  addNoise(g, S, S, 40, r);
  g.strokeStyle = 'rgba(60,60,60,0.25)';
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, S); g.stroke();
    g.beginPath(); g.moveTo(0, i * 64); g.lineTo(S, i * 64); g.stroke();
  }
  return toTexture(c);
}

export function asphaltTexture() {
  const r = rng(5);
  const S = 512;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#3b3d40';
  g.fillRect(0, 0, S, S);
  addNoise(g, S, S, 34, r);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '20,20,22' : '90,90,92'},${0.05 + r() * 0.08})`;
    g.beginPath();
    g.ellipse(r() * S, r() * S, 10 + r() * 50, 6 + r() * 30, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  return toTexture(c);
}

export function sidewalkTexture() {
  const r = rng(9);
  const S = 256;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#a19c93';
  g.fillRect(0, 0, S, S);
  addNoise(g, S, S, 22, r);
  g.strokeStyle = 'rgba(80,78,72,0.55)';
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, S); g.stroke();
    g.beginPath(); g.moveTo(0, i * 64); g.lineTo(S, i * 64); g.stroke();
  }
  return toTexture(c);
}

export function grassTexture() {
  const r = rng(11);
  const S = 256;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#5e8a3a';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 3000; i++) {
    const v = r();
    g.fillStyle = v < 0.5 ? 'rgba(70,110,40,0.5)' : 'rgba(120,160,70,0.4)';
    g.fillRect(r() * S, r() * S, 2, 3 + r() * 3);
  }
  return toTexture(c);
}

export function sandTexture() {
  const r = rng(13);
  const S = 256;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#dcc79a';
  g.fillRect(0, 0, S, S);
  addNoise(g, S, S, 30, r);
  return toTexture(c);
}

export function waterNormalTexture() {
  const S = 256;
  const [c, g] = makeCanvas(S, S);
  const img = g.createImageData(S, S);
  const waves = [];
  const r = rng(21);
  for (let i = 0; i < 9; i++) {
    waves.push({ fx: Math.round(r() * 6 - 3) || 1, fy: Math.round(r() * 6 - 3) || 2, a: 0.4 + r(), p: r() * 6.28 });
  }
  const h = (x, y) => {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin(((w.fx * x + w.fy * y) / S) * Math.PI * 2 + w.p);
    return v;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = h(x + 1, y) - h(x - 1, y);
      const dy = h(x, y + 1) - h(x, y - 1);
      const n = new THREE.Vector3(-dx * 2.2, -dy * 2.2, 1).normalize();
      const i = (y * S + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return toTexture(c, { srgb: false });
}

export function particleTexture() {
  const S = 64;
  const [c, g] = makeCanvas(S, S);
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return toTexture(c, { repeat: false });
}

export function scorchTexture() {
  const S = 128;
  const [c, g] = makeCanvas(S, S);
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(10,8,6,0.95)');
  grad.addColorStop(0.5, 'rgba(20,16,12,0.7)');
  grad.addColorStop(1, 'rgba(20,16,12,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return toTexture(c, { repeat: false });
}

export function hazardTexture() {
  const S = 128;
  const [c, g] = makeCanvas(S, S);
  g.fillStyle = '#f2b822';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#1b1b1b';
  for (let i = -S; i < S * 2; i += 32) {
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 - S, S); g.lineTo(i - S, S);
    g.fill();
  }
  return toTexture(c);
}

// Roughness/metalness + normal maps derived from a facade canvas:
// dark (glass) pixels become glossy, metallic and recessed; walls stay matte.
export function surfaceMaps(canvas, { threshold = 0.42, wallRough = 0.85, glassRough = 0.06, depth = 3 } = {}) {
  const S = canvas.width, H = canvas.height;
  const src = canvas.getContext('2d').getImageData(0, 0, S, H).data;
  const mask = new Float32Array(S * H);
  for (let i = 0; i < S * H; i++) {
    const r = src[i * 4] / 255, g = src[i * 4 + 1] / 255, b = src[i * 4 + 2] / 255;
    const lum = 0.3 * r + 0.55 * g + 0.15 * b;
    mask[i] = lum < threshold ? 1 : 0;
  }
  // blur the mask a little for bevelled edges
  const blur = new Float32Array(S * H);
  const R = 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < S; x++) {
    let s = 0, n = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const xx = (x + dx + S) % S, yy = (y + dy + H) % H;
      s += mask[yy * S + xx]; n++;
    }
    blur[y * S + x] = s / n;
  }
  const [rc, rg] = makeCanvas(S, H);
  const [nc, ng] = makeCanvas(S, H);
  const ri = rg.createImageData(S, H), ni = ng.createImageData(S, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, k = i * 4;
    const m = mask[i];
    ri.data[k] = 255;
    ri.data[k + 1] = (m ? glassRough : wallRough) * 255;
    ri.data[k + 2] = m ? 235 : 10;
    ri.data[k + 3] = 255;
    const hl = blur[y * S + ((x - 1 + S) % S)], hr = blur[y * S + ((x + 1) % S)];
    const hu = blur[((y - 1 + H) % H) * S + x], hd = blur[((y + 1) % H) * S + x];
    // glass is recessed: height = 1 - blur
    const dx = (hl - hr) * -depth, dy = (hu - hd) * -depth;
    const len = Math.hypot(dx, dy, 1);
    ni.data[k] = (dx / len * 0.5 + 0.5) * 255;
    ni.data[k + 1] = (-dy / len * 0.5 + 0.5) * 255;
    ni.data[k + 2] = (1 / len * 0.5 + 0.5) * 255;
    ni.data[k + 3] = 255;
  }
  rg.putImageData(ri, 0, 0);
  ng.putImageData(ni, 0, 0);
  return { roughnessMap: toTexture(rc, { srgb: false }), normalMap: toTexture(nc, { srgb: false }) };
}

// Ground floor shop fronts: 4 shops wide (16m) x 4.5m tall.
export function shopTexture(seed = 3) {
  const r = rng(seed);
  const W = 512, H = 144;
  const [c, g] = makeCanvas(W, H);
  g.fillStyle = '#d8d2c6';
  g.fillRect(0, 0, W, H);
  const signs = ['#c0392b', '#1f618d', '#117a65', '#b9770e', '#6c3483', '#2e4053', '#a04000', '#1e8449'];
  for (let s = 0; s < 4; s++) {
    const x0 = s * 128;
    // pilaster
    g.fillStyle = '#b7afa2';
    g.fillRect(x0, 0, 8, H);
    // sign band
    g.fillStyle = signs[Math.floor(r() * signs.length)];
    g.fillRect(x0 + 12, 10, 104, 22);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let k = 0; k < 5; k++) g.fillRect(x0 + 22 + k * 17, 17, 11, 8);
    // shop window (dark glass) + door
    const grad = g.createLinearGradient(0, 40, 0, H);
    grad.addColorStop(0, '#3e5566');
    grad.addColorStop(1, '#16222c');
    g.fillStyle = grad;
    g.fillRect(x0 + 14, 42, 66, 92);
    g.fillRect(x0 + 86, 42, 28, 98);
    // display items
    for (let k = 0; k < 4; k++) {
      g.fillStyle = `hsl(${Math.floor(r() * 360)},45%,${35 + r() * 20}%)`;
      g.fillRect(x0 + 18 + k * 15, 104 + r() * 12, 10, 30);
    }
    g.fillStyle = '#8a8277';
    g.fillRect(x0 + 99, 42, 2, 98);
    g.fillStyle = '#9c9488';
    g.fillRect(x0 + 10, 134, 108, 10);
  }
  addNoise(g, W, H, 10, r);
  return toTexture(c);
}

export function cloudTexture() {
  const W = 1024, H = 256;
  const [c, g] = makeCanvas(W, H);
  const r = rng(99);
  // value-noise fbm, tileable horizontally
  const grid = (n) => { const a = []; for (let i = 0; i < n * n; i++) a.push(r()); return a; };
  const octs = [8, 16, 32, 64].map((n) => ({ n, g: grid(n) }));
  const sample = (o, u, v) => {
    const n = o.n, x = u * n, y = v * n;
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const at = (i, j) => o.g[((j % n + n) % n) * n + ((i % n + n) % n)];
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
  };
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    let f = 0, a = 0.5;
    for (const o of octs) { f += sample(o, u, v * 0.25) * a; a *= 0.5; }
    let d = Math.max(0, (f - 0.47) * 3.2);
    // fade towards the horizon (bottom rows) and the zenith
    d *= Math.min(1, (1 - v) * 4) * Math.min(1, v * 3 + 0.2);
    const k = (y * W + x) * 4;
    const shade = 235 + (1 - Math.min(1, d)) * 20 - Math.min(1, d) * 30;
    img.data[k] = shade; img.data[k + 1] = shade; img.data[k + 2] = shade + 8;
    img.data[k + 3] = Math.min(1, d) * 230;
  }
  g.putImageData(img, 0, 0);
  const t = toTexture(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
