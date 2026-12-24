// Mission markers and short events: Rampage, street race, survival against time.
import * as THREE from 'three';
import { N } from './city.js';

const beamGeo = new THREE.CylinderGeometry(2.2, 2.2, 60, 24, 1, true).translate(0, 30, 0);
const ringGeo = new THREE.TorusGeometry(6.5, 0.45, 10, 40);

function beam(color) {
  const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.renderOrder = 4;
  return m;
}

class Rampage {
  constructor(mgr) {
    this.mgr = mgr;
    this.title = 'VAYRONKOR';
    this.time = 75;
    this.goal = 6;
    this.count = 0;
    mgr.game.weapons.give('rpg', 10);
    mgr.game.weapons.give('smg', 150);
    mgr.game.weapons.index = 2;
    mgr.game.hud.center('VAYRONKOR', `${this.time} soniyada ${this.goal} ta mashinani portlating!`, 3);
  }
  onCarDestroyed(byPlayer) { if (byPlayer) this.count++; }
  update(dt) {
    this.time -= dt;
    const g = this.mgr.game;
    g.hud.event(this.title, `Mashinalar: ${this.count} / ${this.goal}`, fmt(this.time), this.time < 10);
    if (this.count >= this.goal) return this.mgr.finish(true, 600 + Math.round(this.time) * 10);
    if (this.time <= 0) return this.mgr.finish(false);
  }
  markers() { return []; }
  dispose() {}
}

class Race {
  constructor(mgr) {
    this.mgr = mgr;
    const g = (this.game = mgr.game);
    this.title = "KO'CHA POYGASI";
    // random route on the road grid, starting at the nearest intersection
    const p = g.player.car.position;
    let cur = [0, 0], bd = Infinity;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const n = g.city.nodePos(i, j);
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d < bd) { bd = d; cur = [i, j]; }
    }
    const route = [];
    let prev = null;
    let dir = null;
    while (route.length < 10) {
      const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => {
        const i = cur[0] + dx, j = cur[1] + dz;
        return i >= 0 && j >= 0 && i <= N && j <= N && !(prev && prev[0] === i && prev[1] === j);
      });
      // long straights are more fun: prefer continuing, run 1-3 blocks before turning
      let pickDir = dir && opts.some((o) => o[0] === dir[0] && o[1] === dir[1]) && Math.random() < 0.6 ? dir : opts[Math.floor(Math.random() * opts.length)];
      dir = pickDir;
      prev = cur;
      cur = [cur[0] + dir[0], cur[1] + dir[1]];
      if (Math.random() < 0.5 || route.length === 9) route.push(g.city.nodePos(cur[0], cur[1]));
    }
    this.route = route;
    this.idx = 0;
    let dist = bd;
    for (let i = 1; i < route.length; i++) dist += Math.hypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z);
    this.time = Math.round(dist / 19 + 8);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#3dff7a', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.beam = beam('#3dff7a');
    g.scene.add(this.ring, this.beam);
    this.place();
    g.hud.center("KO'CHA POYGASI", `${route.length} ta nazorat nuqtasi, ${this.time} soniya`, 3);
  }
  place() {
    const c = this.route[this.idx];
    const next = this.route[this.idx + 1] || c;
    const prev = this.idx > 0 ? this.route[this.idx - 1] : this.game.player.car.position;
    this.ring.position.set(c.x, 4.5, c.z);
    const dx = (next.x - prev.x) || 0.001, dz = next.z - prev.z;
    this.ring.rotation.set(0, Math.atan2(dx, dz), 0);
    this.beam.position.set(c.x, 0, c.z);
  }
  update(dt) {
    const g = this.game;
    this.time -= dt;
    this.ring.rotation.z += dt;
    const car = g.player.car;
    if (!car) return this.mgr.finish(false, 0, 'MASHINADAN TUSHDINGIZ');
    const p = car.position;
    const c = this.route[this.idx];
    if (Math.hypot(p.x - c.x, p.z - c.z) < 10) {
      this.idx++;
      g.audio.pickup();
      if (this.idx >= this.route.length) return this.mgr.finish(true, 500 + Math.round(this.time) * 25);
      this.place();
    }
    g.hud.event(this.title, `Nazorat nuqtasi: ${this.idx} / ${this.route.length}`, fmt(this.time), this.time < 10);
    if (this.time <= 0) return this.mgr.finish(false);
  }
  markers() {
    const c = this.route[this.idx];
    return c ? [{ x: c.x, z: c.z, color: '#3dff7a', big: true }] : [];
  }
  dispose() { this.game.scene.remove(this.ring, this.beam); }
}

class Stunt {
  constructor(mgr) {
    this.mgr = mgr;
    this.game = mgr.game;
    this.title = 'KASKADYOR';
    this.time = 60;
    this.goal = 25; // total metres of air
    this.air = 0;
    this.best = 0;
    this.cur = 0;
    this.game.hud.center('KASKADYOR', `Rampalardan sakrab, havoda ${this.goal} metr uching!`, 3);
  }
  update(dt) {
    const g = this.game;
    this.time -= dt;
    const car = g.player.car;
    if (!car) return this.mgr.finish(false, 0, 'MASHINADAN TUSHDINGIZ');
    const inAir = car.wheelsOnGround() === 0 && car.position.y > 1.2;
    if (inAir) {
      const v = car.body.linvel();
      this.cur += Math.hypot(v.x, v.z) * dt;
    } else if (this.cur > 0) {
      if (this.cur > 4) { this.air += this.cur; g.hud.center(`+${this.cur.toFixed(1)} m`, '', 1.2); g.audio.pickup(); }
      this.cur = 0;
    }
    g.hud.event(this.title, `Havoda: ${(this.air + this.cur).toFixed(1)} / ${this.goal} m`, fmt(this.time), this.time < 10);
    if (this.air >= this.goal) return this.mgr.finish(true, 700 + Math.round(this.time) * 10);
    if (this.time <= 0) return this.mgr.finish(false);
  }
  markers() {
    const s = this.game.city.stuntCenter;
    return s ? [{ x: s.x, z: s.z, color: '#ff9a3d', big: true }] : [];
  }
  dispose() {}
}

function fmt(t) {
  t = Math.max(0, t);
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class Events {
  constructor(game) {
    this.game = game;
    this.active = null;
    const city = game.city;
    const blocks = city.blocks;
    const center = blocks.find((b) => b.type === 'plaza') || blocks[Math.floor(blocks.length / 2)];
    const lot = blocks.find((b) => b.type === 'parking' && Math.abs(b.bi - 3.5) < 3) || blocks[10];
    this.spots = [
      { type: 'rampage', name: 'VAYRONKOR', needCar: false, x: center.cx, z: center.z0 + 2.5, color: '#ffd84a' },
      { type: 'race', name: "KO'CHA POYGASI", needCar: true, x: city.nodePos(2, 5).x, z: city.nodePos(2, 5).z, color: '#3dff7a' },
      { type: 'stunt', name: 'KASKADYOR', needCar: true, x: city.stuntCenter.x, z: city.stuntCenter.z - 22, color: '#ff9a3d' },
    ];
    void lot;
    for (const s of this.spots) {
      s.beam = beam(s.color);
      s.beam.position.set(s.x, 0, s.z);
      s.cool = 0;
      game.scene.add(s.beam);
    }
  }

  mapMarkers() {
    if (this.active) return this.active.markers();
    return this.spots.filter((s) => s.cool <= 0).map((s) => ({ x: s.x, z: s.z, color: s.color }));
  }

  start(spot) {
    const T = { rampage: Rampage, race: Race, stunt: Stunt }[spot.type];
    this.active = new T(this);
    this.activeSpot = spot;
    for (const s of this.spots) s.beam.visible = false;
  }

  finish(ok, reward = 0, msg) {
    const g = this.game;
    if (!this.active) return;
    this.active.dispose();
    this.active = null;
    g.hud.event(null);
    if (ok) {
      g.player.money += reward;
      g.hud.center('BAJARILDI!', `+$${reward}`, 3.5);
      g.audio.pickup();
    } else {
      g.hud.center(msg || 'MUVAFFAQIYATSIZ', '', 3);
      g.audio.fail();
    }
    this.activeSpot.cool = 8;
    for (const s of this.spots) s.beam.visible = true;
  }

  fail(reason) {
    if (this.active && reason === 'dead') this.finish(false, 0, "O'LDINGIZ");
  }

  onCarDestroyed(byPlayer) { this.active?.onCarDestroyed?.(byPlayer); }

  update(dt) {
    const g = this.game;
    if (this.active) { this.active.update(dt); return; }
    const p = g.player.state === 'car' && g.player.car ? g.player.car.position : g.player.position;
    if (!g.player.alive) return;
    let hint = null;
    for (const s of this.spots) {
      s.beam.material.opacity = 0.22 + Math.sin(g.time * 3) * 0.06;
      if (s.cool > 0) { s.cool -= dt; s.beam.visible = s.cool <= 0; continue; }
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (d < 4.5) {
        if (s.needCar && g.player.state !== 'car') hint = `${s.name}: buning uchun mashina kerak`;
        else { this.start(s); return; }
      }
    }
    if (hint) g.hud.hint(hint);
  }
}
