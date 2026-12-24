// AI traffic: cars follow the right-hand lane of the road grid with pure-pursuit steering.
import * as THREE from 'three';
import { Vehicle } from './vehicle.js';
import { N, ROAD } from './city.js';

const LANE = 3.3;
const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _t = new THREE.Vector3();
const TYPES = ['sedan', 'sedan', 'sedan', 'taxi', 'sports', 'van'];

export class Traffic {
  constructor(game) {
    this.game = game;
    this.target = 22;
    this.spawnT = 0;
  }

  get aiCars() { return this.game.vehicles.filter((v) => v.driver === 'ai' && !v.removed); }

  edgePoints(a, b) {
    const city = this.game.city;
    const A = city.nodePos(a[0], a[1]), B = city.nodePos(b[0], b[1]);
    const d = new THREE.Vector3(B.x - A.x, 0, B.z - A.z).normalize();
    const r = new THREE.Vector3(-d.z, 0, d.x);
    const off = ROAD / 2 + 1.5;
    const entry = new THREE.Vector3(A.x, 0, A.z).addScaledVector(d, off).addScaledVector(r, LANE);
    const exit = new THREE.Vector3(B.x, 0, B.z).addScaledVector(d, -off).addScaledVector(r, LANE);
    return { entry, exit, dir: d };
  }

  neighbors(n) {
    const out = [];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = n[0] + dx, j = n[1] + dz;
      if (i >= 0 && j >= 0 && i <= N && j <= N) out.push([i, j]);
    }
    return out;
  }

  planNext(ai) {
    const opts = this.neighbors(ai.to).filter((n) => !(n[0] === ai.from[0] && n[1] === ai.from[1]));
    // prefer going straight
    const dx = ai.to[0] - ai.from[0], dz = ai.to[1] - ai.from[1];
    const straight = opts.find((n) => n[0] - ai.to[0] === dx && n[1] - ai.to[1] === dz);
    const next = straight && Math.random() < 0.5 ? straight : opts[Math.floor(Math.random() * opts.length)];
    ai.from = ai.to;
    ai.to = next;
    const e = this.edgePoints(ai.from, ai.to);
    ai.wps.push(e.entry, e.exit);
    ai.dirs.push(e.dir, e.dir);
  }

  spawnOne(minD = 90, maxD = 240) {
    const game = this.game;
    const pp = game.player.position;
    for (let tries = 0; tries < 30; tries++) {
      const a = [Math.floor(Math.random() * (N + 1)), Math.floor(Math.random() * (N + 1))];
      const nb = this.neighbors(a);
      const b = nb[Math.floor(Math.random() * nb.length)];
      const e = this.edgePoints(a, b);
      const k = 0.2 + Math.random() * 0.5;
      const p = e.entry.clone().lerp(e.exit, k);
      const d = Math.hypot(p.x - pp.x, p.z - pp.z);
      if (d < minD || d > maxD) continue;
      if (game.vehicles.some((v) => !v.removed && Math.hypot(v.position.x - p.x, v.position.z - p.z) < 14)) continue;
      const type = TYPES[Math.floor(Math.random() * TYPES.length)];
      const car = new Vehicle(game, { x: p.x, z: p.z, yaw: Math.atan2(e.dir.x, e.dir.z), type });
      car.driver = 'ai';
      car.ai = { from: a, to: b, wps: [e.exit], dirs: [e.dir], stuckT: 0, flipT: 0, reverseT: 0, scaredT: 0, cruise: 12 + Math.random() * 4 };
      this.planNext(car.ai);
      // gentle initial speed so they don't start from zero in view
      car.body.setLinvel({ x: e.dir.x * 8, y: 0, z: e.dir.z * 8 }, true);
      game.vehicles.push(car);
      return car;
    }
    return null;
  }

  release(car) {
    car.driver = 'none';
    car.ai = null;
  }

  scare(car) {
    if (car.ai) car.ai.scaredT = 6;
  }

  fixedUpdate(dt) {
    const game = this.game;
    const vehicles = game.vehicles;
    const player = game.player;
    for (const car of vehicles) {
      if (car.driver !== 'ai' || car.removed) continue;
      const ai = car.ai;
      if (car.destroyed) { this.release(car); continue; }
      const p = car.position;
      const f = car.forward(_f);
      f.y = 0; f.normalize();
      _r.set(-f.z, 0, f.x);
      const speed = car.speed();

      // pop reached waypoints
      while (ai.wps.length) {
        const w = ai.wps[0];
        const dx = w.x - p.x, dz = w.z - p.z;
        const dist = Math.hypot(dx, dz);
        const passed = dx * ai.dirs[0].x + dz * ai.dirs[0].z < 0 && dist < 12;
        if (dist < 3.5 || passed) {
          ai.wps.shift();
          ai.dirs.shift();
          if (ai.wps.length < 3) this.planNext(ai);
        } else break;
      }
      // pure pursuit look-ahead along the waypoint polyline
      const look = 5 + Math.abs(speed) * 0.45;
      let remain = look;
      let from = _t.set(p.x, 0, p.z);
      const tgt = new THREE.Vector3();
      for (let i = 0; i < ai.wps.length; i++) {
        const w = ai.wps[i];
        const seg = Math.hypot(w.x - from.x, w.z - from.z);
        if (seg >= remain || i === ai.wps.length - 1) {
          const k = Math.min(1, remain / Math.max(seg, 0.001));
          tgt.set(from.x + (w.x - from.x) * k, 0, from.z + (w.z - from.z) * k);
          break;
        }
        remain -= seg;
        from = w;
      }
      const tx = tgt.x - p.x, tz = tgt.z - p.z;
      const angle = Math.atan2(tx * _r.x + tz * _r.z, tx * f.x + tz * f.z);

      // speed planning
      let want = ai.scaredT > 0 ? 22 : ai.cruise;
      if (ai.dirs.length >= 3) {
        const d0 = ai.dirs[0], d2 = ai.dirs[2];
        const turn = d0.x * d2.x + d0.z * d2.z < 0.7;
        const w = ai.wps[0];
        const dc = Math.hypot(w.x - p.x, w.z - p.z);
        if (turn && dc < 28) want = Math.min(want, 7.5);
      }
      if (Math.abs(angle) > 0.5) want = Math.min(want, 7);
      // obstacles ahead
      const check = (q, half = 2.3) => {
        const dx = q.x - p.x, dz = q.z - p.z;
        const fd = dx * f.x + dz * f.z;
        const ld = dx * _r.x + dz * _r.z;
        if (fd > 1.5 && fd < 18 && Math.abs(ld) < half) want = Math.min(want, Math.max(0, (fd - 7) * 0.9));
      };
      for (const o of vehicles) if (o !== car && !o.removed) check(o.position, 2.4);
      if (player.state === 'foot') check(player.position, 1.8);
      for (const ped of game.peds.list) if (ped.alive && ped.onRoad) check(ped.pos, 1.6);
      if (ai.scaredT > 0) { ai.scaredT -= dt; want = Math.max(want, 10); }

      let throttle = THREE.MathUtils.clamp((want - speed) * 0.4, -1, 1);
      let steer = THREE.MathUtils.clamp(angle * 2.0, -1, 1);
      if (want < 0.5 && speed < 1.5) throttle = 0;

      // stuck / flipped handling
      const up = car.up(_t);
      if (up.y < 0.4) { ai.flipT += dt; if (ai.flipT > 3) { this.release(car); continue; } } else ai.flipT = 0;
      if (want > 4 && Math.abs(speed) < 0.6) ai.stuckT += dt; else ai.stuckT = Math.max(0, ai.stuckT - dt);
      if (ai.stuckT > 4) { ai.reverseT = 1.6; ai.stuckT = 0; }
      if (ai.reverseT > 0) { ai.reverseT -= dt; throttle = -0.8; steer = -steer; }

      car.control(throttle, steer, false, dt);
    }
  }

  update(dt) {
    const game = this.game;
    const pp = game.player.position;
    // despawn far away cars that nobody cares about
    for (const car of game.vehicles) {
      if (car.removed || car === game.player.car || car.parked) continue;
      const p = car.position;
      const d = Math.hypot(p.x - pp.x, p.z - pp.z);
      const far = car.driver === 'ai' ? d > 300 : d > 200;
      if (far || p.y < -9) car.dispose();
    }
    game.vehicles = game.vehicles.filter((v) => !v.removed);
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.aiCars.length < this.target) {
      this.spawnT = 0.25;
      this.spawnOne();
    }
  }
}
