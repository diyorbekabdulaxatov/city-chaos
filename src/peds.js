// Pedestrians walking around block sidewalks; they panic, flee, and become ragdolls.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createCharacter, animateCharacter } from './character.js';
import { Ragdoll } from './ragdoll.js';
import { GROUPS } from './physics.js';
import { CURB } from './city.js';

class Ped {
  constructor(mgr, block, t) {
    this.mgr = mgr;
    const game = (this.game = mgr.game);
    this.loop = game.city.sidewalkLoop(block);
    const L = this.loop;
    this.len = 2 * (L.x1 - L.x0 + L.z1 - L.z0);
    this.t = t ?? Math.random() * this.len;
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.walk = 1.1 + Math.random() * 0.5;
    this.speed = this.walk;
    this.hp = 50;
    this.alive = true;
    this.fleeT = 0;
    this.pauseT = 0;
    this.goto = null;
    this.onRoad = false;
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.char = createCharacter();
    game.scene.add(this.char.root);
    this.body = game.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = game.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.33).setTranslation(0, 0.85, 0).setSensor(true).setCollisionGroups(GROUPS.ped), this.body);
    game.owners.set(this.collider.handle, { kind: 'ped', obj: this });
    this.pointAt(this.t, this.pos);
  }

  pointAt(t, out) {
    const L = this.loop;
    const w = L.x1 - L.x0, h = L.z1 - L.z0;
    t = ((t % this.len) + this.len) % this.len;
    if (t < w) return out.set(L.x0 + t, CURB, L.z0);
    t -= w;
    if (t < h) return out.set(L.x1, CURB, L.z0 + t);
    t -= h;
    if (t < w) return out.set(L.x1 - t, CURB, L.z1);
    t -= w;
    return out.set(L.x0, CURB, L.z1 - t);
  }

  nearestT(x, z) {
    const L = this.loop;
    const cx = THREE.MathUtils.clamp(x, L.x0, L.x1), cz = THREE.MathUtils.clamp(z, L.z0, L.z1);
    const w = L.x1 - L.x0, h = L.z1 - L.z0;
    const d = [Math.abs(cz - L.z0), Math.abs(cx - L.x1), Math.abs(cz - L.z1), Math.abs(cx - L.x0)];
    const k = d.indexOf(Math.min(...d));
    if (k === 0) return cx - L.x0;
    if (k === 1) return w + (cz - L.z0);
    if (k === 2) return w + h + (L.x1 - cx);
    return 2 * w + h + (L.z1 - cz);
  }

  flee(from) {
    if (!this.alive) return;
    this.fleeT = 5 + Math.random() * 3;
    this.speed = 4.5 + Math.random() * 1.5;
    if (from && !this.goto) {
      const a = this.pointAt(this.t + 1, new THREE.Vector3());
      const b = this.pointAt(this.t - 1, new THREE.Vector3());
      this.dir = a.distanceToSquared(from) > b.distanceToSquared(from) ? 1 : -1;
    }
  }

  update(dt, near) {
    if (!this.alive) return;
    const prev = this.pos.clone();
    if (this.goto) {
      const dx = this.goto.x - this.pos.x, dz = this.goto.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.3) { this.goto = null; this.onRoad = false; }
      else {
        const s = Math.min(d, this.speed * dt);
        this.pos.x += (dx / d) * s; this.pos.z += (dz / d) * s;
        this.pos.y = d > 1.5 ? 0 : CURB;
      }
    } else if (this.pauseT > 0) {
      this.pauseT -= dt;
    } else {
      this.t += this.dir * this.speed * dt;
      this.pointAt(this.t, this.pos);
      if (this.fleeT <= 0 && Math.random() < dt * 0.02) this.pauseT = 1 + Math.random() * 3;
      if (this.fleeT <= 0 && Math.random() < dt * 0.01) this.dir *= -1;
    }
    if (this.fleeT > 0) { this.fleeT -= dt; if (this.fleeT <= 0) this.speed = this.walk; }
    const mv = Math.hypot(this.pos.x - prev.x, this.pos.z - prev.z);
    if (mv > 0.0005) this.yaw = Math.atan2(this.pos.x - prev.x, this.pos.z - prev.z);
    this.body.setNextKinematicTranslation(this.pos);
    const root = this.char.root;
    root.visible = near;
    if (near) {
      root.position.copy(this.pos);
      const diff = Math.atan2(Math.sin(this.yaw - root.rotation.y), Math.cos(this.yaw - root.rotation.y));
      root.rotation.y += diff * Math.min(1, dt * 10);
      animateCharacter(this.char, dt, mv / Math.max(dt, 1e-4), {});
    }
  }

  shot(dir, dmg, point) {
    this.game.effects.blood(point, dir);
    this.hp -= dmg;
    if (this.hp <= 0) this.die(new THREE.Vector3(dir.x * 5, 2.5, dir.z * 5));
    else this.flee(point);
  }

  die(vel) {
    if (!this.alive) return;
    this.alive = false;
    const game = this.game;
    this.char.root.visible = true;
    this.char.root.position.copy(this.pos);
    this.char.root.updateMatrixWorld(true);
    const rd = new Ragdoll(game, this.char, vel, Math.min(6, vel.length() * 0.3));
    game.ragdolls.push(rd);
    this.dispose();
    this.mgr.panic(this.pos, 25);
  }

  dispose() {
    const game = this.game;
    game.owners.delete(this.collider.handle);
    game.world.removeRigidBody(this.body);
    game.scene.remove(this.char.root);
    this.alive = false;
    this.removed = true;
  }
}

export class Peds {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.target = 60;
    this.spawnT = 0;
  }

  blocksNear(p, minD, maxD) {
    return this.game.city.blocks.filter((b) => {
      const d = Math.hypot(b.cx - p.x, b.cz - p.z);
      return d >= minD && d <= maxD;
    });
  }

  spawn(minD, maxD) {
    const p = this.game.player.position;
    const blocks = this.blocksNear(p, minD, maxD);
    if (!blocks.length) return null;
    const b = blocks[Math.floor(Math.random() * blocks.length)];
    const ped = new Ped(this, b);
    if (Math.hypot(ped.pos.x - p.x, ped.pos.z - p.z) < minD * 0.5) { ped.dispose(); return null; }
    this.list.push(ped);
    return ped;
  }

  spawnFleeing(at) {
    // find the closest block and run onto its sidewalk
    const blocks = this.game.city.blocks;
    let best = blocks[0], bd = Infinity;
    for (const b of blocks) {
      const d = Math.hypot(b.cx - at.x, b.cz - at.z);
      if (d < bd) { bd = d; best = b; }
    }
    const ped = new Ped(this, best);
    ped.t = ped.nearestT(at.x, at.z);
    ped.goto = ped.pointAt(ped.t, new THREE.Vector3());
    ped.pos.set(at.x, 0, at.z);
    ped.onRoad = true;
    ped.flee(this.game.player.position);
    this.list.push(ped);
  }

  panic(point, radius) {
    for (const p of this.list) {
      if (p.alive && p.pos.distanceToSquared(point) < radius * radius) p.flee(point);
    }
  }

  update(dt) {
    const game = this.game;
    const pp = game.player.position;
    for (const p of this.list) {
      const d = Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z);
      if (d > 230) { p.dispose(); continue; }
      p.update(dt, d < 140);
    }
    this.list = this.list.filter((p) => !p.removed);
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.list.length < this.target) {
      this.spawnT = 0.15;
      this.spawn(this.list.length < this.target * 0.6 ? 20 : 70, 200);
    }
  }
}
