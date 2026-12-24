// Low-poly humanoid built from boxes, with procedural walk / aim animation.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const matCache = new Map();
export function mat(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra }));
  return matCache.get(key);
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const rbox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 2, r);
const GEO = {
  torso: rbox(0.5, 0.62, 0.28, 0.08),
  belt: rbox(0.46, 0.12, 0.27, 0.04),
  head: rbox(0.26, 0.29, 0.27, 0.07),
  hair: rbox(0.29, 0.11, 0.3, 0.05),
  eye: box(0.045, 0.045, 0.02),
  brow: box(0.07, 0.018, 0.02),
  arm: rbox(0.13, 0.5, 0.14, 0.05),
  hand: rbox(0.11, 0.13, 0.12, 0.04),
  leg: rbox(0.19, 0.8, 0.21, 0.06),
  shoe: rbox(0.2, 0.12, 0.3, 0.04),
  collar: rbox(0.3, 0.06, 0.22, 0.02),
  gun: box(0.07, 0.4, 0.12),
};

const SKIN = ['#f1c9a5', '#e0ac85', '#c68863', '#9c6a48', '#6e4a33'];
const SHIRT = ['#c0392b', '#2e86c1', '#27ae60', '#f39c12', '#8e44ad', '#ecf0f1', '#34495e', '#16a085', '#d35400', '#e84393', '#f1c40f'];
const PANTS = ['#2c3e50', '#1b2631', '#5d4037', '#424949', '#1f4e79', '#7b6a58'];
const HAIR = ['#1b1b1b', '#3b2416', '#6b4423', '#a07040', '#d8b16a', '#777'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function randomLook() {
  return { skin: pick(SKIN), shirt: pick(SHIRT), pants: pick(PANTS), hair: pick(HAIR), shoes: '#222' };
}

function part(geo, color, y, parent, name) {
  const m = new THREE.Mesh(geo, mat(color));
  m.position.y = y;
  m.castShadow = true;
  m.name = name || '';
  parent.add(m);
  return m;
}

export function createCharacter(look = randomLook()) {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  root.add(hips);

  const torso = part(GEO.torso, look.shirt, 0.33, hips, 'torso');
  part(GEO.belt, look.pants, -0.29, torso);
  const head = part(GEO.head, look.skin, 0.79, hips, 'head');
  part(GEO.hair, look.hair, 0.15, head);
  part(GEO.collar, look.shirt, 0.31, torso).scale.set(1, 1, 1);
  for (const sx of [-0.06, 0.06]) {
    const e = new THREE.Mesh(GEO.eye, mat('#1a1a1a'));
    e.position.set(sx, 0.03, 0.136);
    head.add(e);
    const b = new THREE.Mesh(GEO.brow, mat(look.hair));
    b.position.set(sx, 0.075, 0.137);
    head.add(b);
  }

  const mkArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.33 * side, 0.6, 0);
    hips.add(pivot);
    const arm = part(GEO.arm, look.shirt, -0.25, pivot, 'arm');
    part(GEO.hand, look.skin, -0.3, arm);
    return { pivot, mesh: arm };
  };
  const mkLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.12 * side, 0, 0);
    hips.add(pivot);
    const leg = part(GEO.leg, look.pants, -0.42, pivot, 'leg');
    const shoe = part(GEO.shoe, look.shoes, -0.42, leg);
    shoe.position.z = 0.04;
    return { pivot, mesh: leg };
  };
  const armL = mkArm(1), armR = mkArm(-1), legL = mkLeg(1), legR = mkLeg(-1);

  const gun = new THREE.Mesh(GEO.gun, mat('#1e1e1e', { metalness: 0.6, roughness: 0.4 }));
  gun.position.set(0, -0.5, 0.05);
  gun.castShadow = true;
  gun.visible = false;
  armR.mesh.add(gun);

  return { root, hips, torso, head, armL, armR, legL, legR, gun, phase: Math.random() * 10, look };
}

// speed in m/s; aimPitch radians (when aiming)
export function animateCharacter(c, dt, speed, opts = {}) {
  const s = Math.min(speed / 4.5, 1.4);
  c.phase += dt * (speed > 0.1 ? 2.2 + speed * 1.35 : 0);
  const sw = Math.sin(c.phase);
  const k = THREE.MathUtils.damp;
  const amp = speed > 0.1 ? 0.55 + s * 0.35 : 0;
  const air = opts.airborne;
  c.legL.pivot.rotation.x = k(c.legL.pivot.rotation.x, air ? -0.5 : sw * amp, 14, dt);
  c.legR.pivot.rotation.x = k(c.legR.pivot.rotation.x, air ? 0.3 : -sw * amp, 14, dt);
  c.armL.pivot.rotation.x = k(c.armL.pivot.rotation.x, air ? -2.4 : -sw * amp * 0.8, 14, dt);
  c.armL.pivot.rotation.z = k(c.armL.pivot.rotation.z, air ? 0.4 : 0.06, 10, dt);
  if (opts.aiming) {
    c.armR.pivot.rotation.x = k(c.armR.pivot.rotation.x, -Math.PI / 2 - (opts.aimPitch || 0), 25, dt);
    c.armR.pivot.rotation.z = k(c.armR.pivot.rotation.z, 0, 20, dt);
  } else {
    c.armR.pivot.rotation.x = k(c.armR.pivot.rotation.x, air ? -2.4 : sw * amp * 0.8, 14, dt);
    c.armR.pivot.rotation.z = k(c.armR.pivot.rotation.z, air ? -0.4 : -0.06, 10, dt);
  }
  c.hips.position.y = 0.92 + Math.abs(Math.cos(c.phase)) * 0.05 * s;
  c.torso.rotation.y = sw * 0.08 * s;
  c.torso.rotation.x = k(c.torso.rotation.x, speed > 5 ? 0.16 : 0.02, 8, dt);
}
