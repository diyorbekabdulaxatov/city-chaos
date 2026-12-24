// The player: on-foot character controller, entering / driving cars, death and respawn.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createCharacter, animateCharacter } from './character.js';
import { Ragdoll } from './ragdoll.js';
import { GROUPS } from './physics.js';
import { WATER_Y } from './city.js';

const HALF_H = 0.5, RADIUS = 0.35, CENTER = HALF_H + RADIUS;
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

export class Player {
  constructor(game, spawn) {
    this.game = game;
    this.state = 'foot';
    this.hp = 100;
    this.money = 0;
    this.velY = 0;
    this.hVel = new THREE.Vector3();
    this.grounded = false;
    this.yaw = 0;
    this.aiming = false;
    this.car = null;
    this.deadT = 0;
    this.spawnPoint = spawn;
    this.swimT = 0;

    this.char = createCharacter({ skin: '#e0ac85', shirt: '#1f2a36', pants: '#3b4a5a', hair: '#1b1b1b', shoes: '#a33' });
    game.scene.add(this.char.root);

    const world = game.world;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y + CENTER, spawn.z));
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF_H, RADIUS).setCollisionGroups(GROUPS.player), this.body);
    game.owners.set(this.collider.handle, { kind: 'player', obj: this });
    const cc = (this.cc = world.createCharacterController(0.03));
    cc.enableAutostep(0.45, 0.15, false);
    cc.enableSnapToGround(0.35);
    cc.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(52));
    cc.setApplyImpulsesToDynamicBodies(true);
    cc.setCharacterMass(80);
  }

  get position() {
    const t = this.body.translation();
    return _w.set(t.x, t.y - CENTER, t.z);
  }

  get alive() { return this.state !== 'dead'; }

  fixedUpdate(dt) {
    const { input, rig } = this.game;
    if (this.state === 'car') {
      const car = this.car;
      const thr = input.axis('KeyS', 'KeyW') || input.axis('ArrowDown', 'ArrowUp');
      const st = input.axis('KeyA', 'KeyD') || input.axis('ArrowLeft', 'ArrowRight');
      car.control(thr, st, input.down('Space'), dt);
      const p = car.position;
      this.body.setNextKinematicTranslation({ x: p.x, y: p.y + 2.5, z: p.z });
      return;
    }
    if (this.state !== 'foot') return;

    // desired horizontal velocity relative to camera
    const f = rig.forward;
    const fwd = input.axis('KeyS', 'KeyW');
    const strafe = input.axis('KeyA', 'KeyD');
    const move = _v.set(0, 0, 0);
    move.addScaledVector(f, fwd);
    move.add({ x: -f.z * strafe, y: 0, z: f.x * strafe });
    const len = move.length();
    const run = input.down('ShiftLeft') && !this.aiming;
    const speed = this.aiming ? 3.0 : run ? 7.2 : 3.6;
    if (len > 0) move.multiplyScalar(speed / len);
    const accel = this.grounded ? 14 : 3;
    this.hVel.x += (move.x - this.hVel.x) * Math.min(1, accel * dt);
    this.hVel.z += (move.z - this.hVel.z) * Math.min(1, accel * dt);

    if (this.grounded) {
      this.velY = -1;
      if (input.down('Space') && this.jumpCooldown <= 0) { this.velY = 6.2; this.jumpCooldown = 0.4; this.grounded = false; }
    } else {
      this.velY -= 20 * dt;
    }
    this.jumpCooldown = (this.jumpCooldown || 0) - dt;

    const desired = { x: this.hVel.x * dt, y: this.velY * dt, z: this.hVel.z * dt };
    this.cc.computeColliderMovement(this.collider, desired, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, GROUPS.qPlayerMove);
    const m = this.cc.computedMovement();
    const t = this.body.translation();
    this.body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    const wasGrounded = this.grounded;
    this.grounded = this.cc.computedGrounded();
    if (this.grounded && !wasGrounded && this.velY < -14) this.damage((-this.velY - 14) * 6);
    if (!this.grounded && m.y > desired.y * 0.5 && this.velY > 0) this.velY = Math.min(this.velY, m.y / dt);
  }

  update(dt) {
    const { game } = this;
    const { input } = game;
    if (this.state === 'dead') {
      this.deadT -= dt;
      if (this.deadT <= 0) this.respawn();
      return;
    }
    this.aiming = this.state === 'foot' && (input.mouse.right || game.weapons.recentlyFired);

    if (input.hit('KeyF')) {
      if (this.state === 'car') this.exitCar();
      else this.tryEnterCar();
    }

    if (this.state === 'foot') {
      const p = this.position;
      const c = this.char;
      c.root.position.copy(p);
      const hs = Math.hypot(this.hVel.x, this.hVel.z);
      let targetYaw = this.yaw;
      if (this.aiming) targetYaw = game.rig.yaw;
      else if (hs > 0.5) targetYaw = Math.atan2(this.hVel.x, this.hVel.z);
      let diff = Math.atan2(Math.sin(targetYaw - this.yaw), Math.cos(targetYaw - this.yaw));
      this.yaw += diff * Math.min(1, dt * (this.aiming ? 25 : 12));
      c.root.rotation.y = this.yaw;
      c.gun.visible = game.weapons.current.id !== 'fist';
      animateCharacter(c, dt, hs, { aiming: this.aiming && c.gun.visible, aimPitch: -game.rig.pitch * 0.8 + 0.1, airborne: !this.grounded && this.velY > 0 });
      // hint near cars
      const car = this.nearestCar(3.8);
      game.hud.hint(car ? (car.driver === 'ai' ? 'F - mashinani tortib olish' : 'F - mashinaga o\'tirish') : '');
      // drowning
      if (p.y < WATER_Y - 0.6) {
        this.swimT += dt;
        if (this.swimT > 1.5) { this.swimT = 0; this.kill(new THREE.Vector3(0, 0, 0), 'Cho\'kdingiz'); }
      } else this.swimT = 0;
    } else if (this.state === 'car') {
      const car = this.car;
      game.hud.hint(car.destroyed ? 'F - mashinadan tushish' : '');
      if (input.hit('KeyR')) {
        const up = car.up(_v);
        if (up.y < 0.5 || Math.abs(car.speed()) < 2) car.resetUpright();
      }
      if (input.hit('KeyH')) game.audio.horn(car.position);
      if (car.removed) { this.state = 'foot'; this.car = null; }
    }
  }

  nearestCar(maxDist) {
    const p = this.position;
    let best = null, bd = maxDist;
    for (const c of this.game.vehicles) {
      if (c.removed) continue;
      const q = c.position;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd && Math.abs(q.y - p.y) < 3) { bd = d; best = c; }
    }
    return best;
  }

  tryEnterCar() {
    const car = this.nearestCar(3.8);
    if (!car || car.destroyed) return;
    if (car.driver === 'ai') {
      const p = car.position;
      const side = car.forward(_v).cross(new THREE.Vector3(0, 1, 0)).multiplyScalar(-1.6);
      this.game.peds.spawnFleeing({ x: p.x + side.x, z: p.z + side.z });
      this.game.traffic.release(car);
    }
    car.driver = 'player';
    this.car = car;
    this.state = 'car';
    this.char.root.visible = false;
    this.collider.setEnabled(false);
    this.game.hud.hint('');
  }

  exitCar() {
    const car = this.car;
    if (!car) return;
    const sp = Math.abs(car.speed());
    if (sp > 12 && !car.destroyed) return; // too fast to bail out
    const p = car.position;
    const f = car.forward(_v);
    // left door: car local +X
    const left = new THREE.Vector3(f.z, 0, -f.x);
    const out = new THREE.Vector3(p.x, p.y, p.z).addScaledVector(left, 1.9);
    this.body.setTranslation({ x: out.x, y: Math.max(p.y, 0.3) + CENTER, z: out.z }, true);
    this.body.setNextKinematicTranslation({ x: out.x, y: Math.max(p.y, 0.3) + CENTER, z: out.z });
    this.collider.setEnabled(true);
    this.char.root.visible = true;
    this.yaw = Math.atan2(f.x, f.z);
    this.hVel.set(0, 0, 0);
    car.driver = 'none';
    car.control(0, 0, true, 1 / 60);
    this.car = null;
    this.state = 'foot';
  }

  damage(amount) {
    if (this.state === 'dead') return;
    this.hp -= amount;
    this.game.hud.flashDamage();
    if (this.hp <= 0) this.kill(new THREE.Vector3(0, 2, 0));
  }

  kill(vel, msg = 'O\'LDINGIZ') {
    if (this.state === 'dead') return;
    const game = this.game;
    if (this.state === 'car') {
      const p = this.car.position;
      this.car.driver = 'none';
      this.char.root.position.set(p.x, p.y + 1.2, p.z);
      this.car = null;
    }
    this.hp = 0;
    this.char.root.visible = true;
    this.char.root.updateMatrixWorld(true);
    this.ragdoll = new Ragdoll(game, this.char, vel, 2);
    game.ragdolls.push(this.ragdoll);
    this.char.root.visible = false;
    this.collider.setEnabled(false);
    this.state = 'dead';
    this.deadT = 4;
    game.hud.center(msg, `-$${Math.min(this.money, 100)}`, 3.5);
    this.money = Math.max(0, this.money - 100);
    game.events.fail('dead');
  }

  respawn() {
    const s = this.game.randomSpawn();
    this.body.setTranslation({ x: s.x, y: s.y + CENTER, z: s.z }, true);
    this.body.setNextKinematicTranslation({ x: s.x, y: s.y + CENTER, z: s.z });
    this.collider.setEnabled(true);
    this.char.root.visible = true;
    this.hp = 100;
    this.velY = 0;
    this.hVel.set(0, 0, 0);
    this.state = 'foot';
    this.ragdoll = null;
  }
}
