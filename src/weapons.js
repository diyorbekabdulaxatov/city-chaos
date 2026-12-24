// Hitscan guns and rockets, aimed through the camera crosshair.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GROUPS } from './physics.js';

export const WEAPONS = [
  { id: 'pistol', name: 'Pistolet', rate: 0.26, dmg: 34, spread: 0.006, auto: false, sound: 'pistol', ammo: Infinity },
  { id: 'smg', name: 'Avtomat', rate: 0.085, dmg: 16, spread: 0.022, auto: true, sound: 'smg', ammo: 240 },
  { id: 'rpg', name: 'Raketa (RPG)', rate: 0.9, dmg: 0, spread: 0, auto: false, sound: 'rocket', rocket: true, ammo: 8 },
];

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();
const _t = new THREE.Vector3();
const rocketGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.7, 8).rotateX(Math.PI / 2);
const rocketMat = new THREE.MeshStandardMaterial({ color: '#4b5320', emissive: '#ff8a2a', emissiveIntensity: 0.3 });

export class Weapons {
  constructor(game) {
    this.game = game;
    this.list = WEAPONS.map((w) => ({ ...w }));
    this.index = 0;
    this.cooldown = 0;
    this.lastFire = -10;
    this.rockets = [];
  }

  get current() { return this.list[this.index]; }
  get recentlyFired() { return this.game.time - this.lastFire < 0.7; }

  give(id, ammo) {
    const w = this.list.find((x) => x.id === id);
    if (w) w.ammo = Math.min(w.ammo + ammo, 999);
  }

  update(dt) {
    const { game } = this;
    const input = game.input;
    for (let i = 0; i < this.list.length; i++) if (input.hit('Digit' + (i + 1))) this.index = i;
    if (input.mouse.wheel) this.index = (this.index + this.list.length + input.mouse.wheel) % this.list.length;
    this.cooldown -= dt;
    const w = this.current;
    const p = game.player;
    const can = p.state === 'foot' || p.state === 'car';
    const trigger = w.auto ? input.mouse.left : input.mouse.leftPressed;
    if (can && trigger && this.cooldown <= 0 && w.ammo > 0 && input.locked) this.fire(w);
    this.updateRockets(dt);
  }

  muzzlePos(out) {
    const p = this.game.player;
    if (p.state === 'car') {
      const c = p.car.position;
      return out.set(c.x, c.y + 1.5, c.z);
    }
    const gun = p.char.gun;
    gun.updateWorldMatrix(true, false);
    return gun.localToWorld(out.set(0, -0.22, 0));
  }

  aimPoint(out, excludeBody) {
    const cam = this.game.camera;
    const dir = cam.getWorldDirection(_d);
    // start the ray slightly in front of the camera so it skips the player
    const origin = _t.copy(cam.position).addScaledVector(dir, this.game.player.state === 'car' ? 7 : 2.5);
    const hit = this.game.world.castRay(new RAPIER.Ray(origin, dir), 400, true, undefined, GROUPS.qShots, undefined, excludeBody);
    return out.copy(origin).addScaledVector(dir, hit ? hit.timeOfImpact : 400);
  }

  fire(w) {
    const { game } = this;
    const player = game.player;
    this.cooldown = w.rate;
    this.lastFire = game.time;
    if (w.ammo !== Infinity) w.ammo--;
    const exclude = player.state === 'car' ? player.car.body : undefined;
    const target = this.aimPoint(new THREE.Vector3(), exclude);
    const origin = this.muzzlePos(_o);
    const dir = target.clone().sub(origin).normalize();
    game.audio.gun(w.sound, origin);
    if (w.rocket) {
      this.spawnRocket(origin.clone().addScaledVector(dir, 0.5), dir, exclude);
      game.rig.addShake(0.15);
      return;
    }
    dir.x += (Math.random() - 0.5) * w.spread * 2;
    dir.y += (Math.random() - 0.5) * w.spread * 2;
    dir.z += (Math.random() - 0.5) * w.spread * 2;
    dir.normalize();
    game.effects.muzzle(origin, dir);
    game.rig.addShake(0.03);
    const hit = game.world.castRayAndGetNormal(new RAPIER.Ray(origin, dir), 300, true, undefined, GROUPS.qShots, undefined, exclude);
    const end = origin.clone().addScaledVector(dir, hit ? hit.timeOfImpact : 300);
    game.effects.tracer(origin, end);
    if (hit) this.onHit(hit.collider, end, hit.normal, dir, w.dmg);
    // bullets whizzing near people scare them
    game.peds.panic(end, 18);
  }

  onHit(collider, point, normal, dir, dmg) {
    const { game } = this;
    const owner = game.owners.get(collider.handle);
    if (!owner) {
      game.effects.sparks(point, normal, 5);
      return;
    }
    if (owner.kind === 'car') {
      owner.obj.damage(dmg * 0.22, true);
      owner.obj.body.applyImpulseAtPoint({ x: dir.x * dmg * 12, y: dir.y * dmg * 12, z: dir.z * dmg * 12 }, point, true);
      game.effects.sparks(point, normal, 7);
      game.audio.hit(point);
      if (owner.obj.driver === 'ai') game.traffic.scare(owner.obj);
      game.hud.hitMarker();
    } else if (owner.kind === 'ped') {
      owner.obj.shot(dir, dmg, point);
      game.hud.hitMarker();
    } else if (owner.kind === 'ragdoll') {
      const m = owner.body.mass();
      owner.body.applyImpulseAtPoint({ x: dir.x * 6 * m, y: dir.y * 6 * m + 1, z: dir.z * 6 * m }, point, true);
      game.effects.blood(point, dir);
    }
  }

  spawnRocket(pos, dir, exclude) {
    const m = new THREE.Mesh(rocketGeo, rocketMat);
    m.position.copy(pos);
    m.lookAt(pos.clone().add(dir));
    this.game.scene.add(m);
    this.rockets.push({ mesh: m, pos: pos.clone(), vel: dir.clone().multiplyScalar(70), life: 5, exclude, trail: 0 });
  }

  updateRockets(dt) {
    const { game } = this;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      r.vel.y -= 2 * dt;
      const step = r.vel.length() * dt;
      const dir = _d.copy(r.vel).normalize();
      const hit = game.world.castRay(new RAPIER.Ray(r.pos, dir), step, true, undefined, GROUPS.qShots, undefined, r.exclude);
      if (hit || r.life <= 0) {
        const at = r.pos.clone().addScaledVector(dir, hit ? Math.max(0, hit.timeOfImpact - 0.2) : 0);
        game.explosion(at, { radius: 9, power: 1.1, byPlayer: true });
        game.scene.remove(r.mesh);
        this.rockets.splice(i, 1);
        continue;
      }
      r.pos.addScaledVector(dir, step);
      r.mesh.position.copy(r.pos);
      r.mesh.lookAt(_t.copy(r.pos).add(dir));
      r.trail -= dt;
      if (r.trail <= 0) {
        r.trail = 0.016;
        game.effects.smoke(r.pos, false, 0.45);
        game.effects.fire(r.pos, 0.35);
      }
    }
  }
}
