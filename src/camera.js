// Third-person camera: orbit on foot, chase cam in cars, wall collision and shake.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GROUPS } from './physics.js';

const _t = new THREE.Vector3();
const _d = new THREE.Vector3();
const _f = new THREE.Vector3();

export class CameraRig {
  constructor(game) {
    this.game = game;
    this.cam = game.camera;
    this.yaw = Math.PI;
    this.pitch = 0.25;
    this.dist = 4.6;
    this.shake = 0;
    this.lastMouse = 0;
    this.target = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.fov = 70;
    this.first = true;
  }

  get forward() { return _f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  addShake(a) { this.shake = Math.min(1.5, this.shake + a); }

  update(dt) {
    const { game } = this;
    const input = game.input;
    const sens = 0.0024;
    if (input.mouse.dx || input.mouse.dy) this.lastMouse = game.time;
    this.yaw -= input.mouse.dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.mouse.dy * sens, -0.9, 1.25);

    const player = game.player;
    let dist = 4.6, height = 1.55, fovT = 70, lerp = 30;
    if (player.state === 'car' && player.car) {
      const car = player.car;
      const p = car.position;
      const sp = Math.abs(car.speed());
      _t.set(p.x, p.y + 1.6, p.z);
      dist = 7.5 + Math.min(sp, 40) * 0.06;
      fovT = 70 + Math.min(sp, 50) * 0.28;
      // auto-align behind the car after the mouse goes idle
      if (game.time - this.lastMouse > 1.2 && sp > 3) {
        const f = car.forward(_d);
        const carYaw = Math.atan2(f.x, f.z) + (car.speed() < -2 ? Math.PI : 0);
        let diff = carYaw - this.yaw;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        this.yaw += diff * Math.min(1, dt * 3.5);
        this.pitch += (0.22 - this.pitch) * Math.min(1, dt * 2);
      }
      lerp = 12;
    } else if (player.state === 'dead' && player.ragdoll && !player.ragdoll.removed) {
      const p = player.ragdoll.position;
      _t.set(p.x, p.y + 0.8, p.z);
      dist = 6;
      lerp = 6;
    } else {
      const p = player.position;
      _t.set(p.x, p.y + height, p.z);
      // over-the-shoulder offset
      const right = _d.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
      _t.addScaledVector(right, player.aiming ? 0.75 : 0.45);
      dist = player.aiming ? 3.0 : 4.6;
      fovT = player.aiming ? 62 : 70;
    }
    if (this.first) { this.target.copy(_t); this.first = false; }
    this.target.lerp(_t, 1 - Math.exp(-lerp * dt));
    this.dist += (dist - this.dist) * Math.min(1, dt * 5);

    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    _d.set(-Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp);
    // collision against static geometry
    let d = this.dist;
    const hit = game.world.castRay(new RAPIER.Ray(this.target, _d), d + 0.3, true, undefined, GROUPS.qStatic);
    if (hit) d = Math.max(0.6, hit.timeOfImpact - 0.3);
    this.pos.copy(this.target).addScaledVector(_d, d);
    if (this.pos.y < 0.3) this.pos.y = 0.3;

    if (this.shake > 0) {
      const s = this.shake * 0.35;
      this.pos.x += (Math.random() - 0.5) * s;
      this.pos.y += (Math.random() - 0.5) * s;
      this.pos.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.2);
    }
    this.cam.position.copy(this.pos);
    this.cam.lookAt(this.target);
    this.fov += (fovT - this.fov) * Math.min(1, dt * 4);
    if (Math.abs(this.cam.fov - this.fov) > 0.01) {
      this.cam.fov = this.fov;
      this.cam.updateProjectionMatrix();
      game.effects.setScale(game.renderer.domElement.clientHeight, this.fov);
    }
  }
}
