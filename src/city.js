// Procedural island city: road grid, blocks, buildings, parks, beach, props.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';
import { GROUPS } from './physics.js';

export const N = 8;              // blocks per side
export const BLOCK = 54;         // block size (m)
export const ROAD = 14;          // road width (m)
export const PITCH = BLOCK + ROAD;
export const HALF = (N * PITCH + ROAD) / 2;
export const PROMENADE = 6;
export const BEACH = 42;
export const ISLAND = HALF + PROMENADE + BEACH;
export const WATER_Y = -1.3;
export const CURB = 0.15;

class GeoBuilder {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  quad(a, b, c, d, n, uv, col) {
    const base = this.p.length / 3;
    for (const v of [a, b, c, d]) this.p.push(v[0], v[1], v[2]);
    const cols = Array.isArray(col) ? col : [col, col, col, col];
    for (let k = 0; k < 4; k++) { this.n.push(n[0], n[1], n[2]); this.c.push(cols[k].r, cols[k].g, cols[k].b); }
    this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
  get empty() { return this.p.length === 0; }
}

const WHITE = new THREE.Color(1, 1, 1);

// Box with world-space UVs on the walls (su x sv metres per texture repeat).
// o.ao darkens the bottom few metres of the walls (baked ambient occlusion).
function addBox(wall, x0, y0, z0, x1, y1, z1, o = {}) {
  const col = o.col || WHITE;
  const su = o.su || 16, sv = o.sv || 14, uo = o.uoff || 0, vo = o.voff || 0;
  const lx = (x1 - x0) / su, lz = (z1 - z0) / su;
  const faces = [
    [[x0, z1], [x1, z1], [0, 0, 1], uo, lx],
    [[x1, z0], [x0, z0], [0, 0, -1], uo + 0.5, lx],
    [[x1, z1], [x1, z0], [1, 0, 0], uo + 0.25, lz],
    [[x0, z0], [x0, z1], [-1, 0, 0], uo + 0.75, lz],
  ];
  const bands = [];
  if (o.ao) {
    const ya = Math.min(y1, y0 + (o.aoH || 2.5));
    bands.push([y0, ya, o.aoDark ?? 0.45]);
    if (ya < y1) bands.push([ya, y1, 1]);
  } else bands.push([y0, y1, 1]);
  for (const [L, R, n, u0, ul] of faces) {
    for (const [ya, yb, k] of bands) {
      const ca = k === 1 ? col : col.clone().multiplyScalar(k);
      wall.quad([L[0], ya, L[1]], [R[0], ya, R[1]], [R[0], yb, R[1]], [L[0], yb, L[1]], n, [u0, (ya - vo) / sv, u0 + ul, (yb - vo) / sv], [ca, ca, col, col]);
    }
  }
  if (o.top !== false) {
    const top = o.topB || wall;
    const ts = o.ts || 8;
    top.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [x0 / ts, z1 / ts, x1 / ts, z0 / ts], o.topCol || col);
  }
}

function addFlat(b, x0, z0, x1, z1, y, ts, col = WHITE) {
  b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [x0 / ts, z1 / ts, x1 / ts, z0 / ts], col);
}

const PAL = {
  glass: ['#a9c0d6', '#b9cbbd', '#c9baa6', '#aab6c9', '#c2c8d0'],
  office: ['#f2f0ea', '#ddd5c8', '#cbd5de', '#e8dcc8', '#d6d2cc'],
  residential: ['#f6dcc2', '#ebc6aa', '#d9e5ea', '#f2e8c9', '#e8d2da', '#d8e6cf', '#f0cfb5'],
  panel: ['#f0eee8', '#e4e0d4', '#dcd8cc', '#e9e2d6'],
  warehouse: ['#8c939b', '#a39c8e', '#7d8a8f', '#9aa1a8', '#b0a48d'],
  container: ['#b8432f', '#2f5fa8', '#3c8a52', '#d98b2b', '#6d6f73', '#a83a6e'],
};

export class City {
  constructor(game, seed = 1337) {
    this.game = game;
    this.rand = TX.rng(seed);
    this.roads = [];
    for (let i = 0; i <= N; i++) this.roads.push(-HALF + ROAD / 2 + i * PITCH);
    this.blocks = [];
    this.parkingSpots = [];
    this.trees = [];
    this.palms = [];
    this.lamps = [];
    this.footprints = []; // for minimap
    this.ramps = [];
    this.builders = {};
    this.colliders = [];
  }

  B(key) { return this.builders[key] || (this.builders[key] = new GeoBuilder()); }
  pick(arr) { return arr[Math.floor(this.rand() * arr.length)]; }
  rr(a, b) { return a + this.rand() * (b - a); }

  nodePos(i, j) { return { x: this.roads[i], z: this.roads[j] }; }

  staticBox(x0, y0, z0, x1, y1, z1) {
    const d = RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)
      .setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
      .setCollisionGroups(GROUPS.static)
      .setFriction(0.9);
    this.game.world.createCollider(d);
  }

  staticCyl(x, y, z, halfH, r) {
    const d = RAPIER.ColliderDesc.cylinder(halfH, r).setTranslation(x, y + halfH, z).setCollisionGroups(GROUPS.static);
    this.game.world.createCollider(d);
  }

  generate() {
    const R = this.rand;
    // --- blocks ---
    const ramp = { bi: 5, bj: 2 };
    for (let bi = 0; bi < N; bi++) {
      for (let bj = 0; bj < N; bj++) {
        const cx = (this.roads[bi] + this.roads[bi + 1]) / 2;
        const cz = (this.roads[bj] + this.roads[bj + 1]) / 2;
        const d = Math.max(Math.abs(bi - (N - 1) / 2), Math.abs(bj - (N - 1) / 2));
        let type;
        const r = R();
        if (bi === ramp.bi && bj === ramp.bj) type = 'stunt';
        else if (d <= 1) type = r < 0.78 ? 'towers' : (r < 0.9 ? 'plaza' : 'park');
        else if (d <= 2) type = r < 0.62 ? 'mid' : (r < 0.8 ? 'park' : 'parking');
        else type = r < 0.38 ? 'residential' : (r < 0.7 ? 'industrial' : (r < 0.86 ? 'park' : 'parking'));
        const block = { bi, bj, cx, cz, type, x0: cx - BLOCK / 2, z0: cz - BLOCK / 2, x1: cx + BLOCK / 2, z1: cz + BLOCK / 2 };
        this.blocks.push(block);
        this.buildBlock(block);
      }
    }
    this.buildGround();
    this.buildRoadMarkings();
    this.buildBeach();
    this.buildMeshes();
    this.buildInstanced();
    this.buildMinimapImage();
  }

  buildBlock(b) {
    const { x0, z0, x1, z1 } = b;
    // sidewalk slab
    const sw = this.B('sidewalk');
    addFlat(sw, x0, z0, x1, z1, CURB, 4);
    const curb = this.B('concrete');
    const cc = new THREE.Color('#9d9a93');
    addBox(curb, x0, 0, z0, x1, CURB, z1, { col: cc, top: false, su: 4, sv: 4 });
    this.staticBox(x0, -0.5, z0, x1, CURB, z1);
    this.footprints.push({ x0, z0, x1, z1, kind: 'block', type: b.type });

    // lamps + trees along the sidewalk edge
    const edgeInset = 1.0;
    const step = 18;
    const sides = [
      [x0 + edgeInset, z0 + edgeInset, x1 - edgeInset, z0 + edgeInset, 0],
      [x1 - edgeInset, z0 + edgeInset, x1 - edgeInset, z1 - edgeInset, -Math.PI / 2],
      [x1 - edgeInset, z1 - edgeInset, x0 + edgeInset, z1 - edgeInset, Math.PI],
      [x0 + edgeInset, z1 - edgeInset, x0 + edgeInset, z0 + edgeInset, Math.PI / 2],
    ];
    for (const [ax, az, bx, bz, yaw] of sides) {
      const len = Math.hypot(bx - ax, bz - az);
      for (let t = 6; t < len - 4; t += step) {
        const k = t / len;
        const x = ax + (bx - ax) * k, z = az + (bz - az) * k;
        this.lamps.push({ x, z, yaw });
        this.staticCyl(x, CURB, z, 3.5, 0.13);
        if (b.type !== 'industrial' && t + step / 2 < len - 4 && this.rand() < 0.75) {
          const k2 = (t + step / 2) / len;
          const tx = ax + (bx - ax) * k2, tz = az + (bz - az) * k2;
          this.trees.push({ x: tx, z: tz, y: CURB, s: this.rr(0.8, 1.15) });
          this.staticCyl(tx, CURB, tz, 1.5, 0.28);
        }
      }
    }

    // inner area
    const ix0 = x0 + 5, iz0 = z0 + 5, ix1 = x1 - 5, iz1 = z1 - 5;
    const fn = {
      towers: () => this.buildTowers(ix0, iz0, ix1, iz1),
      mid: () => this.buildLots(ix0, iz0, ix1, iz1, ['office', 'residential', 'panel'], 14, 38),
      residential: () => this.buildLots(ix0, iz0, ix1, iz1, ['residential', 'panel'], 8, 18),
      industrial: () => this.buildIndustrial(ix0, iz0, ix1, iz1),
      park: () => this.buildPark(ix0 - 1, iz0 - 1, ix1 + 1, iz1 + 1),
      plaza: () => this.buildPlaza(ix0 - 1, iz0 - 1, ix1 + 1, iz1 + 1),
      parking: () => this.buildParking(ix0 - 1, iz0 - 1, ix1 + 1, iz1 + 1),
      stunt: () => this.buildStunt(ix0 - 1, iz0 - 1, ix1 + 1, iz1 + 1),
    }[b.type];
    fn();
  }

  building(x0, z0, x1, z1, h, style, opts = {}) {
    const y0 = opts.y0 ?? CURB;
    const col = new THREE.Color(opts.color || this.pick(PAL[style] || PAL.office));
    const c = this.B('concrete');
    const atGround = y0 <= CURB + 0.01;
    const shop = atGround && ['office', 'residential', 'panel'].includes(style) && h > 9 && this.rand() < 0.75;
    let wy0 = y0;
    if (shop) {
      const sh = 4.5;
      addBox(this.B('shop'), x0, y0, z0, x1, y0 + sh, z1, { col: new THREE.Color('#ffffff'), uoff: Math.floor(this.rand() * 4) * 0.25, su: 16, sv: 4.5, voff: y0, top: false, ao: true, aoH: 1.6, aoDark: 0.6 });
      const lc = col.clone().multiplyScalar(0.82);
      addBox(c, x0 - 0.3, y0 + sh - 0.05, z0 - 0.3, x1 + 0.3, y0 + sh + 0.4, z1 + 0.3, { col: lc, su: 4, sv: 4 });
      // awnings over some shop fronts
      const awn = ['#b03a2e', '#1f618d', '#196f3d', '#d4ac0d', '#6c3483', '#ca6f1e', '#f0f0f0'];
      for (let x = x0 + 0.6; x < x1 - 3.5; x += 4) {
        if (this.rand() < 0.35) addBox(c, x, y0 + 3.0, z1, x + 3.4, y0 + 3.18, z1 + 1.4, { col: new THREE.Color(this.pick(awn)), su: 4, sv: 4 });
        if (this.rand() < 0.35) addBox(c, x, y0 + 3.0, z0 - 1.4, x + 3.4, y0 + 3.18, z0, { col: new THREE.Color(this.pick(awn)), su: 4, sv: 4 });
      }
      wy0 = y0 + sh + 0.4;
    }
    const wall = this.B('f_' + style);
    addBox(wall, x0, wy0, z0, x1, y0 + h, z1, { col, uoff: Math.floor(this.rand() * 4) * 0.25, topB: this.B('roof'), ts: 8, topCol: new THREE.Color('#bdbab4'), ao: atGround && !shop });
    this.staticBox(x0, y0, z0, x1, y0 + h, z1);
    this.footprints.push({ x0, z0, x1, z1, kind: 'building', h: y0 + h });
    // cornice + parapet + rooftop units
    const top = y0 + h;
    const pc = col.clone().multiplyScalar(0.78);
    addBox(c, x0 - 0.25, top - 0.5, z0 - 0.25, x1 + 0.25, top, z1 + 0.25, { col: pc, su: 4, sv: 4, top: false });
    const p = 0.35;
    addBox(c, x0, top, z0, x1, top + 0.9, z0 + p, { col: pc, su: 4, sv: 4 });
    addBox(c, x0, top, z1 - p, x1, top + 0.9, z1, { col: pc, su: 4, sv: 4 });
    addBox(c, x0, top, z0 + p, x0 + p, top + 0.9, z1 - p, { col: pc, su: 4, sv: 4 });
    addBox(c, x1 - p, top, z0 + p, x1, top + 0.9, z1 - p, { col: pc, su: 4, sv: 4 });
    const units = 1 + Math.floor(this.rand() * 3);
    for (let k = 0; k < units; k++) {
      const w = this.rr(2, 4), d = this.rr(2, 4), hh = this.rr(1.2, 2.6);
      const ux = this.rr(x0 + 2, Math.max(x0 + 2.1, x1 - 2 - w)), uz = this.rr(z0 + 2, Math.max(z0 + 2.1, z1 - 2 - d));
      addBox(c, ux, top, uz, ux + w, top + hh, uz + d, { col: new THREE.Color('#c8c6c0'), su: 4, sv: 4, ao: true, aoH: 0.6, aoDark: 0.6 });
    }
    if (this.rand() < 0.3 && x1 - x0 > 10) {
      // water tank on legs
      const tx = this.rr(x0 + 3, x1 - 6), tz = this.rr(z0 + 3, z1 - 6);
      for (const [lx, lz] of [[0, 0], [2.6, 0], [0, 2.6], [2.6, 2.6]]) addBox(c, tx + lx, top, tz + lz, tx + lx + 0.2, top + 2.2, tz + lz + 0.2, { col: new THREE.Color('#5d5a55'), su: 4, sv: 4 });
      addBox(c, tx - 0.2, top + 2.2, tz - 0.2, tx + 3, top + 5, tz + 3, { col: new THREE.Color('#8b6f52'), su: 4, sv: 4 });
    }
    if (h > 80) {
      addBox(c, (x0 + x1) / 2 - 0.25, top, (z0 + z1) / 2 - 0.25, (x0 + x1) / 2 + 0.25, top + 18, (z0 + z1) / 2 + 0.25, { col: new THREE.Color('#9a9a9a'), su: 4, sv: 4 });
    }
    return top;
  }

  buildTowers(x0, z0, x1, z1) {
    const style = this.rand() < 0.6 ? 'glass' : 'office';
    const podH = this.rr(6, 10);
    const podTop = this.building(x0, z0, x1, z1, podH, 'office', { color: this.pick(PAL.office) });
    const two = this.rand() < 0.4;
    if (two) {
      const w = this.rr(15, 18);
      this.building(x0 + 2, z0 + 2, x0 + 2 + w, z0 + 2 + w, this.rr(40, 95), style, { y0: podTop });
      this.building(x1 - 2 - w, z1 - 2 - w, x1 - 2, z1 - 2, this.rr(40, 95), style, { y0: podTop });
    } else {
      const w = this.rr(20, 30), d = this.rr(20, 30);
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const h = this.rr(70, 150);
      const t = this.building(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, h, style, { y0: podTop });
      if (this.rand() < 0.6) this.building(cx - w / 3, cz - d / 3, cx + w / 3, cz + d / 3, this.rr(8, 20), style, { y0: t + 0.9 });
    }
  }

  buildLots(x0, z0, x1, z1, styles, hMin, hMax) {
    const gx = 1 + Math.floor(this.rand() * 3), gz = 1 + Math.floor(this.rand() * 3);
    const lw = (x1 - x0) / gx, ld = (z1 - z0) / gz;
    for (let a = 0; a < gx; a++) {
      for (let c = 0; c < gz; c++) {
        const lx0 = x0 + a * lw, lz0 = z0 + c * ld;
        if (gx * gz > 2 && this.rand() < 0.12) {
          this.trees.push({ x: lx0 + lw / 2, z: lz0 + ld / 2, y: CURB, s: this.rr(1, 1.3) });
          this.staticCyl(lx0 + lw / 2, CURB, lz0 + ld / 2, 1.5, 0.3);
          continue;
        }
        const m = 1.2;
        const style = this.pick(styles);
        const h = this.rr(hMin, hMax);
        const t = this.building(lx0 + m, lz0 + m, lx0 + lw - m, lz0 + ld - m, h, style);
        if (this.rand() < 0.25 && lw > 14 && ld > 14) {
          this.building(lx0 + m + 3, lz0 + m + 3, lx0 + lw - m - 3, lz0 + ld - m - 3, this.rr(4, 12), style, { y0: t + 0.9 });
        }
      }
    }
  }

  buildIndustrial(x0, z0, x1, z1) {
    const w = this.rr(24, 40), d = this.rr(16, 26);
    const wx = x0 + this.rr(0, x1 - x0 - w), wz = z0;
    this.building(wx, wz, wx + w, wz + d, this.rr(8, 12), 'warehouse_', { color: this.pick(PAL.warehouse) });
    // yard asphalt
    addFlat(this.B('asphalt'), x0 - 1, z0 + d + 1, x1 + 1, z1 + 1, CURB + 0.005, 16);
    // containers
    const c = this.B('concrete');
    const n = 3 + Math.floor(this.rand() * 5);
    for (let k = 0; k < n; k++) {
      const along = this.rand() < 0.5;
      const cw = along ? 6 : 2.4, cd = along ? 2.4 : 6;
      const cx = this.rr(x0, x1 - cw), cz = this.rr(z0 + d + 3, z1 - cd);
      const col = new THREE.Color(this.pick(PAL.container));
      const stack = this.rand() < 0.3 ? 2 : 1;
      addBox(c, cx, CURB, cz, cx + cw, CURB + 2.6 * stack, cz + cd, { col, su: 2, sv: 2.6 });
      this.staticBox(cx, CURB, cz, cx + cw, CURB + 2.6 * stack, cz + cd);
      this.footprints.push({ x0: cx, z0: cz, x1: cx + cw, z1: cz + cd, kind: 'building', h: 2.6 * stack });
    }
  }

  buildPark(x0, z0, x1, z1) {
    const g = this.B('grass');
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const pw = 3;
    // grass quadrants with cross paths
    addFlat(g, x0, z0, cx - pw, cz - pw, CURB + 0.01, 6);
    addFlat(g, cx + pw, z0, x1, cz - pw, CURB + 0.01, 6);
    addFlat(g, x0, cz + pw, cx - pw, z1, CURB + 0.01, 6);
    addFlat(g, cx + pw, cz + pw, x1, z1, CURB + 0.01, 6);
    // fountain
    const c = this.B('concrete');
    addBox(c, cx - 4, CURB, cz - 4, cx + 4, CURB + 0.7, cz + 4, { col: new THREE.Color('#d8d4cc'), su: 4, sv: 4, top: false });
    addFlat(this.B('pool'), cx - 3.6, cz - 3.6, cx + 3.6, cz + 3.6, CURB + 0.5, 4);
    addBox(c, cx - 0.6, CURB, cz - 0.6, cx + 0.6, CURB + 2.4, cz + 0.6, { col: new THREE.Color('#d8d4cc'), su: 4, sv: 4 });
    this.staticBox(cx - 4, CURB, cz - 4, cx + 4, CURB + 0.7, cz + 4);
    const n = 10 + Math.floor(this.rand() * 10);
    for (let k = 0; k < n; k++) {
      const qx = this.rand() < 0.5 ? this.rr(x0 + 2, cx - pw - 2) : this.rr(cx + pw + 2, x1 - 2);
      const qz = this.rand() < 0.5 ? this.rr(z0 + 2, cz - pw - 2) : this.rr(cz + pw + 2, z1 - 2);
      this.trees.push({ x: qx, z: qz, y: CURB, s: this.rr(0.9, 1.5) });
      this.staticCyl(qx, CURB, qz, 1.5, 0.3);
    }
    this.footprints.push({ x0, z0, x1, z1, kind: 'park' });
  }

  buildPlaza(x0, z0, x1, z1) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const c = this.B('concrete');
    // monument
    addBox(c, cx - 5, CURB, cz - 5, cx + 5, CURB + 1.2, cz + 5, { col: new THREE.Color('#cfc8b8'), su: 4, sv: 4 });
    addBox(c, cx - 1.5, CURB + 1.2, cz - 1.5, cx + 1.5, CURB + 14, cz + 1.5, { col: new THREE.Color('#e2d9c4'), su: 4, sv: 4 });
    this.staticBox(cx - 5, CURB, cz - 5, cx + 5, CURB + 1.2, cz + 5);
    this.staticBox(cx - 1.5, CURB + 1.2, cz - 1.5, cx + 1.5, CURB + 14, cz + 1.5);
    for (const [tx, tz] of [[x0 + 4, z0 + 4], [x1 - 4, z0 + 4], [x0 + 4, z1 - 4], [x1 - 4, z1 - 4]]) {
      this.trees.push({ x: tx, z: tz, y: CURB, s: 1.2 });
      this.staticCyl(tx, CURB, tz, 1.5, 0.3);
    }
    this.plazaCenter = this.plazaCenter || { x: cx, z: cz + 9 };
    this.footprints.push({ x0: cx - 5, z0: cz - 5, x1: cx + 5, z1: cz + 5, kind: 'building', h: 14 });
  }

  buildParking(x0, z0, x1, z1) {
    addFlat(this.B('asphalt'), x0, z0, x1, z1, CURB + 0.005, 16);
    const lines = this.B('paint');
    const rows = [z0 + 7, z1 - 7];
    for (const rz of rows) {
      for (let x = x0 + 3; x < x1 - 3; x += 3.2) {
        addFlat(lines, x - 0.06, rz - 2.6, x + 0.06, rz + 2.6, CURB + 0.012, 1);
        if (x + 3.2 < x1 - 3 && this.rand() < 0.4) {
          this.parkingSpots.push({ x: x + 1.6, z: rz, yaw: rz < (z0 + z1) / 2 ? 0 : Math.PI });
        }
      }
    }
    this.footprints.push({ x0, z0, x1, z1, kind: 'lot' });
  }

  buildStunt(x0, z0, x1, z1) {
    addFlat(this.B('asphalt'), x0, z0, x1, z1, CURB + 0.005, 16);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.addRamp(cx - 12, CURB, z0 + 4, 0, 7, 14, 3.2);
    this.addRamp(cx + 12, CURB, z1 - 4, Math.PI, 7, 14, 3.2);
    this.addRamp(x0 + 4, CURB, cz, Math.PI / 2, 6, 10, 2.0);
    this.addRamp(x1 - 4, CURB, cz, -Math.PI / 2, 6, 10, 2.0);
    // platform
    const c = this.B('concrete');
    addBox(c, cx - 6, CURB, cz - 6, cx + 6, CURB + 3.2, cz + 6, { col: new THREE.Color('#a8a49b'), su: 4, sv: 4 });
    this.staticBox(cx - 6, CURB, cz - 6, cx + 6, CURB + 3.2, cz + 6);
    this.addRamp(cx, CURB, cz - 6 - 12, 0, 8, 12, 3.2);
    this.footprints.push({ x0, z0, x1, z1, kind: 'lot' });
    this.stuntCenter = { x: cx, z: cz };
  }

  // Wedge rising along local +z from (x,z) with given yaw.
  addRamp(x, y, z, yaw, w, len, h) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const tr = (lx, ly, lz) => new THREE.Vector3(x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs);
    const pts = [
      tr(-w / 2, 0, 0), tr(w / 2, 0, 0), tr(-w / 2, 0, len), tr(w / 2, 0, len),
      tr(-w / 2, h, len), tr(w / 2, h, len),
    ];
    const flat = new Float32Array(pts.flatMap((p) => [p.x, p.y, p.z]));
    const d = RAPIER.ColliderDesc.convexHull(flat);
    if (d) {
      d.setCollisionGroups(GROUPS.static).setFriction(0.8);
      this.game.world.createCollider(d);
    }
    this.ramps.push(pts);
    const end = tr(0, 0, len);
    this.footprints.push({ x0: Math.min(x, end.x) - w / 2, z0: Math.min(z, end.z) - w / 2, x1: Math.max(x, end.x) + w / 2, z1: Math.max(z, end.z) + w / 2, kind: 'ramp' });
  }

  buildGround() {
    const world = this.game.world;
    // island + seabed
    world.createCollider(RAPIER.ColliderDesc.cuboid(ISLAND, 5, ISLAND).setTranslation(0, -5, 0).setCollisionGroups(GROUPS.static).setFriction(1.0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -12, 0).setCollisionGroups(GROUPS.static));
    // asphalt over city area
    addFlat(this.B('road'), -HALF, -HALF, HALF, HALF, 0, 16);
    // promenade ring
    const sw = this.B('sidewalk');
    const P = HALF + PROMENADE;
    const cc = new THREE.Color('#9d9a93');
    const ring = [[-P, -P, P, -HALF], [-P, HALF, P, P], [-P, -HALF, -HALF, HALF], [HALF, -HALF, P, HALF]];
    for (const [a, b, c, d] of ring) {
      addFlat(sw, a, b, c, d, CURB, 4);
      this.staticBox(a, -0.5, b, c, CURB, d);
    }
    addBox(this.B('concrete'), -P, 0, -P, P, CURB, P, { col: cc, top: false, su: 4, sv: 4 });
    // sand ring
    const S = this.B('sand');
    const I = ISLAND;
    for (const [a, b, c, d] of [[-I, -I, I, -P], [-I, P, I, I], [-I, -P, -P, P], [P, -P, I, P]]) addFlat(S, a, b, c, d, 0, 8);
    // sea wall
    addBox(this.B('concrete'), -I, -6, -I, I, 0, I, { col: new THREE.Color('#8f8a80'), top: false, su: 4, sv: 4 });
  }

  buildBeach() {
    const P = HALF + PROMENADE;
    for (let k = 0; k < 70; k++) {
      const side = Math.floor(this.rand() * 4);
      const t = this.rr(-ISLAND + 8, ISLAND - 8);
      const o = this.rr(P + 6, ISLAND - 6);
      const [x, z] = side === 0 ? [t, o] : side === 1 ? [t, -o] : side === 2 ? [o, t] : [-o, t];
      this.palms.push({ x, z, s: this.rr(0.85, 1.25), r: this.rand() * Math.PI * 2 });
      this.staticCyl(x, 0, z, 3, 0.25);
    }
    // big jump ramps into the sea
    this.addRamp(0, 0, P + 14, 0, 9, 18, 4.5);
    this.addRamp(P + 14, 0, -60, Math.PI / 2, 9, 18, 4.5);
    this.beachRamp = { x: 0, z: P + 6 };
  }

  buildRoadMarkings() {
    const dashes = [];
    const cross = [];
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i < N; i++) {
        const a = this.roads[i] + ROAD / 2, b = this.roads[i + 1] - ROAD / 2;
        for (let x = a + 6; x < b - 6; x += 6) dashes.push({ x: x + 1.5, z: this.roads[j], yaw: Math.PI / 2, w: 0.22, l: 3 });
        for (const ex of [a + 2.2, b - 2.2]) for (let s = -5.5; s <= 5.5; s += 1.1) cross.push({ x: ex, z: this.roads[j] + s, yaw: Math.PI / 2, w: 0.5, l: 3 });
      }
    }
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j < N; j++) {
        const a = this.roads[j] + ROAD / 2, b = this.roads[j + 1] - ROAD / 2;
        for (let z = a + 6; z < b - 6; z += 6) dashes.push({ x: this.roads[i], z: z + 1.5, yaw: 0, w: 0.22, l: 3 });
        for (const ez of [a + 2.2, b - 2.2]) for (let s = -5.5; s <= 5.5; s += 1.1) cross.push({ x: this.roads[i] + s, z: ez, yaw: 0, w: 0.5, l: 3 });
      }
    }
    // zebra stripes run parallel to the traffic, like the dashes
    const all = [...dashes, ...cross];
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: '#e9e6dc', roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new THREE.InstancedMesh(geo, mat, all.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    all.forEach((d, k) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.yaw);
      s.set(d.w, 1, d.l);
      p.set(d.x, 0.012, d.z);
      m.compose(p, q, s);
      mesh.setMatrixAt(k, m);
    });
    mesh.receiveShadow = true;
    this.game.scene.add(mesh);
  }

  buildMeshes() {
    const scene = this.game.scene;
    const facade = {};
    for (const st of ['glass', 'office', 'residential', 'panel']) facade[st] = TX.facadeTexture(st, st.length * 31);
    const roof = TX.roofTexture();
    const shopTex = TX.shopTexture(5);
    const fm = (tex, extra = {}) => {
      const m = TX.surfaceMaps(tex.image, extra.maps);
      return new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 1, metalness: 1, roughnessMap: m.roughnessMap, metalnessMap: m.roughnessMap, normalMap: m.normalMap, normalScale: new THREE.Vector2(1, 1), envMapIntensity: extra.env ?? 1.6 });
    };
    const mats = {
      f_glass: fm(facade.glass, { env: 2.0, maps: { threshold: 0.62 } }),
      f_office: fm(facade.office, { maps: { threshold: 0.6 } }),
      f_residential: fm(facade.residential, { env: 1.3, maps: { threshold: 0.4 } }),
      f_panel: fm(facade.panel, { env: 1.3 }),
      shop: fm(shopTex, { env: 1.5, maps: { threshold: 0.5 } }),
      f_warehouse_: new THREE.MeshStandardMaterial({ map: roof, vertexColors: true, roughness: 0.7, metalness: 0.3 }),
      roof: new THREE.MeshStandardMaterial({ map: roof, vertexColors: true, roughness: 0.95 }),
      concrete: new THREE.MeshStandardMaterial({ map: roof, vertexColors: true, roughness: 0.9 }),
      sidewalk: new THREE.MeshStandardMaterial({ map: TX.sidewalkTexture(), vertexColors: true, roughness: 0.92 }),
      road: new THREE.MeshStandardMaterial({ map: TX.asphaltTexture(), vertexColors: true, roughness: 0.88 }),
      asphalt: new THREE.MeshStandardMaterial({ map: TX.asphaltTexture(), vertexColors: true, roughness: 0.88 }),
      grass: new THREE.MeshStandardMaterial({ map: TX.grassTexture(), vertexColors: true, roughness: 1 }),
      sand: new THREE.MeshStandardMaterial({ map: TX.sandTexture(), vertexColors: true, roughness: 1 }),
      paint: new THREE.MeshStandardMaterial({ color: '#f2efe6', vertexColors: true, roughness: 0.8 }),
      pool: new THREE.MeshStandardMaterial({ color: '#3d8fb0', vertexColors: true, roughness: 0.05, metalness: 0.2 }),
    };
    for (const [key, b] of Object.entries(this.builders)) {
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.build(), mats[key] || mats.concrete);
      mesh.receiveShadow = true;
      mesh.castShadow = !['road', 'sidewalk', 'grass', 'sand', 'paint', 'pool', 'asphalt'].includes(key);
      mesh.name = key;
      scene.add(mesh);
    }
    // ramps
    const rampMat = new THREE.MeshStandardMaterial({ map: TX.hazardTexture(), roughness: 0.6 });
    for (const pts of this.ramps) {
      const g = new ConvexGeometry(pts);
      // planar UVs so the hazard stripes show
      const pos = g.attributes.position;
      const uv = [];
      for (let k = 0; k < pos.count; k++) uv.push((pos.getX(k) + pos.getZ(k)) / 4, pos.getY(k) / 4);
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const mesh = new THREE.Mesh(g, rampMat);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  buildInstanced() {
    const scene = this.game.scene;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    // trees: round broadleaf (3 merged blobs) and conifers
    const trunkG = new THREE.CylinderGeometry(0.16, 0.26, 3.2, 6).translate(0, 1.6, 0);
    const blob = (r, x, y, z) => new THREE.IcosahedronGeometry(r, 1).translate(x, y, z);
    const crownG = mergeGeometries([blob(1.9, 0, 4.5, 0), blob(1.4, 1.1, 3.9, 0.5), blob(1.3, -0.9, 4.0, -0.7), blob(1.2, 0.2, 5.6, -0.3)]);
    const coneG = mergeGeometries([
      new THREE.ConeGeometry(2.0, 3.2, 7).translate(0, 3.6, 0),
      new THREE.ConeGeometry(1.6, 2.8, 7).translate(0, 5.0, 0),
      new THREE.ConeGeometry(1.1, 2.4, 7).translate(0, 6.3, 0),
    ]);
    const isCone = this.trees.map(() => this.rand() < 0.28);
    const nCone = isCone.filter(Boolean).length;
    const trunk = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: '#6b4a33', roughness: 1 }), this.trees.length);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, flatShading: true });
    const crown = new THREE.InstancedMesh(crownG, leafMat, this.trees.length - nCone);
    const cones = new THREE.InstancedMesh(coneG, leafMat, Math.max(1, nCone));
    cones.count = nCone;
    const c = new THREE.Color();
    let ci = 0, ki = 0;
    this.trees.forEach((t, k) => {
      q.setFromAxisAngle(up, this.rand() * 6.28);
      s.setScalar(t.s);
      p.set(t.x, t.y, t.z);
      m.compose(p, q, s);
      trunk.setMatrixAt(k, m);
      s.set(t.s * this.rr(0.9, 1.15), t.s * this.rr(0.85, 1.2), t.s * this.rr(0.9, 1.15));
      m.compose(p, q, s);
      if (isCone[k]) {
        c.setHSL(this.rr(0.3, 0.38), this.rr(0.3, 0.45), this.rr(0.18, 0.26));
        cones.setMatrixAt(ki, m); cones.setColorAt(ki++, c);
      } else {
        c.setHSL(this.rr(0.2, 0.3), this.rr(0.4, 0.6), this.rr(0.26, 0.38));
        crown.setMatrixAt(ci, m); crown.setColorAt(ci++, c);
      }
    });
    for (const im of [trunk, crown, cones]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }

    // palms
    const pTrunkG = new THREE.CylinderGeometry(0.14, 0.24, 7, 6).translate(0, 3.5, 0);
    const leaf = new THREE.ConeGeometry(3.4, 1.4, 7, 1, true).translate(0, 7.1, 0);
    const pTrunk = new THREE.InstancedMesh(pTrunkG, new THREE.MeshStandardMaterial({ color: '#8b6b4a', roughness: 1 }), this.palms.length);
    const pLeaf = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ color: '#4f8a35', roughness: 0.9, flatShading: true, side: THREE.DoubleSide }), this.palms.length);
    const tilt = new THREE.Quaternion();
    this.palms.forEach((t, k) => {
      q.setFromAxisAngle(up, t.r);
      tilt.setFromAxisAngle(new THREE.Vector3(1, 0, 0), this.rr(-0.12, 0.12));
      q.multiply(tilt);
      s.setScalar(t.s);
      p.set(t.x, 0, t.z);
      m.compose(p, q, s);
      pTrunk.setMatrixAt(k, m);
      pLeaf.setMatrixAt(k, m);
    });
    for (const im of [pTrunk, pLeaf]) { im.castShadow = true; scene.add(im); }

    // lamps
    const poleG = new THREE.CylinderGeometry(0.08, 0.12, 7, 6).translate(0, 3.5, 0);
    const armG = new THREE.BoxGeometry(0.1, 0.1, 2.2).translate(0, 6.9, -1.0);
    const headG = new THREE.BoxGeometry(0.45, 0.16, 0.9).translate(0, 6.82, -2.0);
    const lampMat = new THREE.MeshStandardMaterial({ color: '#4a4f55', roughness: 0.5, metalness: 0.6 });
    const headMat = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#ffe7a8', emissiveIntensity: 0.6 });
    const pole = new THREE.InstancedMesh(poleG, lampMat, this.lamps.length);
    const arm = new THREE.InstancedMesh(armG, lampMat, this.lamps.length);
    const head = new THREE.InstancedMesh(headG, headMat, this.lamps.length);
    this.lamps.forEach((l, k) => {
      // arm points towards the road (outward from block)
      q.setFromAxisAngle(up, l.yaw);
      s.setScalar(1);
      p.set(l.x, CURB, l.z);
      m.compose(p, q, s);
      pole.setMatrixAt(k, m); arm.setMatrixAt(k, m); head.setMatrixAt(k, m);
    });
    for (const im of [pole, arm, head]) { im.castShadow = true; scene.add(im); }
  }

  buildMinimapImage() {
    const ext = ISLAND + 60;
    const px = 1.4;
    const size = Math.ceil(ext * 2 * px);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const tx = (x) => (x + ext) * px;
    g.fillStyle = '#2b6f8f';
    g.fillRect(0, 0, size, size);
    g.fillStyle = '#d9c393';
    g.fillRect(tx(-ISLAND), tx(-ISLAND), ISLAND * 2 * px, ISLAND * 2 * px);
    g.fillStyle = '#a7a49c';
    const P = HALF + PROMENADE;
    g.fillRect(tx(-P), tx(-P), P * 2 * px, P * 2 * px);
    g.fillStyle = '#4a4c50';
    g.fillRect(tx(-HALF), tx(-HALF), HALF * 2 * px, HALF * 2 * px);
    const colors = { block: '#b5b1a8', park: '#6f9a48', lot: '#5d5f63', ramp: '#e3a72f' };
    for (const f of this.footprints) {
      if (f.kind === 'building') g.fillStyle = f.h > 40 ? '#6d7480' : '#878b90';
      else g.fillStyle = colors[f.kind] || '#999';
      g.fillRect(tx(f.x0), tx(f.z0), (f.x1 - f.x0) * px, (f.z1 - f.z0) * px);
    }
    this.minimap = { canvas: c, ext, px };
  }

  // Sidewalk loop around a block for pedestrians (rectangle inset from the curb).
  sidewalkLoop(b) {
    const i = 2.6;
    return { x0: b.x0 + i, z0: b.z0 + i, x1: b.x1 - i, z1: b.z1 - i };
  }
}
