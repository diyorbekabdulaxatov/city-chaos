// Raycast-vehicle cars: procedural mesh, Rapier physics, damage, fire, explosion.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildCarMesh, buildWheel, glassMat } from './carmesh.js';
import { GROUPS } from './physics.js';
import { WATER_Y } from './city.js';

export const CAR_TYPES = {
  sedan: { bw: 0.95, bh: 0.3, bl: 2.2, cab: [0.84, 0.3, 1.15, -0.15], r: 0.37, mass: 1250, engine: 2600, top: 46, kind: 'sedan', colors: ['#c0392b', '#2471a3', '#f4f6f7', '#1c2833', '#7f8c8d', '#196f3d', '#b9770e', '#6c3483', '#d5d8dc'] },
  sports: { bw: 1.0, bh: 0.26, bl: 2.25, cab: [0.8, 0.24, 0.95, -0.35], r: 0.36, mass: 1150, engine: 3600, top: 60, kind: 'sports', colors: ['#e74c3c', '#f1c40f', '#2e86c1', '#ff7f0e', '#111111', '#27ae60'] },
  taxi: { bw: 0.95, bh: 0.3, bl: 2.2, cab: [0.84, 0.3, 1.15, -0.15], r: 0.37, mass: 1250, engine: 2600, top: 46, kind: 'sedan', colors: ['#f5c518'], sign: true },
  van: { bw: 1.02, bh: 0.62, bl: 2.45, cab: null, r: 0.4, mass: 1900, engine: 3000, top: 38, kind: 'van', colors: ['#ecf0f1', '#5d6d7e', '#1f618d', '#a04000'] },
};

const burntMat = new THREE.MeshStandardMaterial({ color: '#1a1715', roughness: 1, metalness: 0.2 });
glassMat.side = THREE.DoubleSide;

// soft contact shadow under each car
const blobTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)');
  gr.addColorStop(0.6, 'rgba(0,0,0,0.45)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

export class Vehicle {
  constructor(game, { x, z, yaw = 0, type = 'sedan', color }) {
    this.game = game;
    this.type = type;
    const T = (this.spec = CAR_TYPES[type]);
    this.hp = 100;
    this.destroyed = false;
    this.driver = 'none'; // none | player | ai
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = false;
    this.burnTimer = 0;
    this.smokeT = 0;
    this.sinkT = 0;
    this.lastPlayerHit = -100;
    this.skid = 0;

    // --- mesh ---
    this.paint = new THREE.MeshPhysicalMaterial({ color: color || T.colors[Math.floor(Math.random() * T.colors.length)], roughness: 0.28, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.06 });
    const built = buildCarMesh(T, this.paint);
    const g = (this.mesh = built.group);
    this.parts = built.parts;
    this.heads = built.heads;
    this.wheelPos = [
      [T.bw - 0.12, -T.bh + 0.08, T.bl - 0.62],
      [-T.bw + 0.12, -T.bh + 0.08, T.bl - 0.62],
      [T.bw - 0.12, -T.bh + 0.08, -T.bl + 0.62],
      [-T.bw + 0.12, -T.bh + 0.08, -T.bl + 0.62],
    ];
    this.wheelMeshes = [];
    for (let i = 0; i < 4; i++) {
      const steerG = new THREE.Group();
      const spin = buildWheel(T.r);
      steerG.add(spin);
      g.add(steerG);
      this.wheelMeshes.push({ steerG, spin });
    }
    this.blob = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -3 }));
    this.blob.scale.set(T.bw * 2 + 0.9, 1, T.bl * 2 + 0.8);
    this.blob.renderOrder = 1;
    game.scene.add(this.blob);
    game.scene.add(g);

    // --- physics ---
    const world = game.world;
    const rest = 0.32;
    const y = T.r + rest + T.bh - 0.08 + 0.05;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q).setLinearDamping(0.05).setAngularDamping(0.5).setCcdEnabled(true),
    );
    const hy = T.bh;
    const ix = (T.mass / 12) * ((2 * hy) ** 2 + (2 * T.bl) ** 2);
    const iy = (T.mass / 12) * ((2 * T.bw) ** 2 + (2 * T.bl) ** 2) * 1.1;
    const iz = (T.mass / 12) * ((2 * T.bw) ** 2 + (2 * hy) ** 2);
    const cd = RAPIER.ColliderDesc.cuboid(T.bw, T.bh, T.bl)
      .setMassProperties(T.mass, { x: 0, y: -0.25, z: 0 }, { x: ix, y: iy, z: iz }, { w: 1, x: 0, y: 0, z: 0 })
      .setCollisionGroups(GROUPS.car)
      .setFriction(0.4)
      .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(9000);
    this.collider = world.createCollider(cd, this.body);
    game.owners.set(this.collider.handle, { kind: 'car', obj: this });
    if (T.cab) {
      const [cw, ch, cl, co] = T.cab;
      const c2 = world.createCollider(RAPIER.ColliderDesc.cuboid(cw, ch, cl).setTranslation(0, T.bh + ch - 0.04, co).setDensity(0).setCollisionGroups(GROUPS.car).setFriction(0.4), this.body);
      game.owners.set(c2.handle, { kind: 'car', obj: this });
      this.collider2 = c2;
    }

    const vc = (this.vc = world.createVehicleController(this.body));
    vc.indexUpAxis = 1;
    vc.setIndexForwardAxis = 2;
    for (let i = 0; i < 4; i++) {
      const p = this.wheelPos[i];
      vc.addWheel({ x: p[0], y: p[1], z: p[2] }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, rest, T.r);
      vc.setWheelSuspensionStiffness(i, 32);
      vc.setWheelSuspensionCompression(i, 2.6);
      vc.setWheelSuspensionRelaxation(i, 3.4);
      vc.setWheelMaxSuspensionTravel(i, 0.3);
      vc.setWheelMaxSuspensionForce(i, 200000);
      vc.setWheelFrictionSlip(i, i < 2 ? 2.6 : 2.3);
      vc.setWheelSideFrictionStiffness(i, 1.0);
    }
  }

  get position() { return this.body.translation(); }
  get rotation() { return this.body.rotation(); }

  forward(out = new THREE.Vector3()) {
    const r = this.body.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    return out.set(0, 0, 1).applyQuaternion(_q);
  }

  up(out = new THREE.Vector3()) {
    const r = this.body.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    return out.set(0, 1, 0).applyQuaternion(_q);
  }

  speed() {
    const v = this.body.linvel();
    this.forward(_v);
    return v.x * _v.x + v.y * _v.y + v.z * _v.z;
  }

  // throttle -1..1, steer -1..1 (positive = right), handbrake bool
  control(throttle, steerIn, handbrake, dt) {
    if (this.destroyed) { throttle = 0; steerIn = 0; handbrake = true; }
    const T = this.spec;
    const vc = this.vc;
    const sp = this.speed();
    const abs = Math.abs(sp);
    let engine = 0, brake = 0;
    if (throttle > 0) {
      if (sp < -1) brake = 45 * throttle;
      else if (sp < T.top) engine = T.engine * throttle * (1 - Math.max(0, sp / T.top) * 0.55);
    } else if (throttle < 0) {
      if (sp > 1) brake = 50 * -throttle;
      else if (sp > -13) engine = T.engine * 0.6 * throttle;
    } else {
      brake = abs < 1.5 ? 6 : 1.2;
    }
    this.throttle = throttle;
    const maxSteer = 0.58 * (1 - Math.min(abs / 55, 0.68));
    const target = -steerIn * maxSteer;
    this.steer += (target - this.steer) * Math.min(1, dt * (Math.abs(target) > Math.abs(this.steer) ? 6 : 10));
    for (let i = 0; i < 4; i++) {
      vc.setWheelSteering(i, i < 2 ? this.steer : 0);
      vc.setWheelEngineForce(i, engine * (i < 2 ? 0.35 : 0.65));
      vc.setWheelBrake(i, brake);
    }
    if (handbrake) {
      vc.setWheelBrake(2, 70); vc.setWheelBrake(3, 70);
      vc.setWheelFrictionSlip(2, 1.0); vc.setWheelFrictionSlip(3, 1.0);
    } else {
      vc.setWheelFrictionSlip(2, 2.3); vc.setWheelFrictionSlip(3, 2.3);
    }
    this.handbrake = handbrake;
    // downforce for stability at speed
    if (this.wheelsOnGround() >= 3) {
      this.body.applyImpulse({ x: 0, y: -abs * abs * 0.9 * dt, z: 0 }, true);
    }
  }

  wheelsOnGround() {
    let n = 0;
    for (let i = 0; i < 4; i++) if (this.vc.wheelIsInContact(i)) n++;
    return n;
  }

  fixedUpdate(dt) {
    this.vc.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, GROUPS.qWheels);
    // side slip for skid sound / smoke
    const v = this.body.linvel();
    const r = this.body.rotation();
    _q.set(r.x, r.y, r.z, r.w);
    _v2.set(1, 0, 0).applyQuaternion(_q);
    const side = Math.abs(v.x * _v2.x + v.z * _v2.z);
    this.skid = this.wheelsOnGround() >= 2 ? Math.max(0, side - 3) / 8 : 0;
  }

  damage(amount, byPlayer = false) {
    if (this.destroyed) return;
    this.hp -= amount;
    if (byPlayer) this.lastPlayerHit = this.game.time;
    if (this.hp <= 0) this.explode(byPlayer || this.game.time - this.lastPlayerHit < 5);
  }

  explode(byPlayer) {
    if (this.destroyed) return;
    this.destroyed = true;
    this.hp = 0;
    this.burnTimer = 14;
    const p = this.position;
    const pos = new THREE.Vector3(p.x, p.y + 0.5, p.z);
    for (const m of this.parts) if (m.material === this.paint || m.material === glassMat) m.material = burntMat;
    for (const h of this.heads) h.visible = false;
    this.body.applyImpulse({ x: (Math.random() - 0.5) * 3000, y: this.spec.mass * 7, z: (Math.random() - 0.5) * 3000 }, true);
    this.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * 5000, y: 0, z: (Math.random() - 0.5) * 7000 }, true);
    this.game.explosion(pos, { radius: 9, power: 1, byPlayer, source: this });
    this.game.onCarDestroyed(this, byPlayer);
  }

  update(dt) {
    const p = this.body.translation();
    const r = this.body.rotation();
    this.mesh.position.set(p.x, p.y, p.z);
    this.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    const vc = this.vc;
    for (let i = 0; i < 4; i++) {
      const w = this.wheelMeshes[i];
      const base = this.wheelPos[i];
      const len = vc.wheelSuspensionLength(i) ?? 0.3;
      w.steerG.position.set(base[0], base[1] - len, base[2]);
      w.steerG.rotation.y = vc.wheelSteering(i) || 0;
      w.spin.rotation.x = vc.wheelRotation(i) || 0;
    }
    // contact shadow follows the car on the ground below it
    if (this.game.near(p, 110)) {
      const hit = this.game.world.castRay(new RAPIER.Ray({ x: p.x, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 }), 6, true, undefined, GROUPS.qStatic);
      if (hit) {
        const h = hit.timeOfImpact;
        this.blob.visible = true;
        this.blob.position.set(p.x, p.y - h + 0.03, p.z);
        this.blob.rotation.y = Math.atan2(this.forward(_v).x, _v.z);
        this.blob.material.opacity = Math.max(0, 0.8 - (h - 0.6) * 0.35);
      } else this.blob.visible = false;
    } else this.blob.visible = false;
    // damage smoke / fire
    const fx = this.game.effects;
    this.smokeT -= dt;
    if (this.smokeT <= 0 && this.game.near(p, 160)) {
      const hood = this.forward(_v).multiplyScalar(this.spec.bl - 0.4).add(p);
      hood.y += 0.4;
      if (this.destroyed) {
        if (this.burnTimer > 0) { fx.fire(hood, 1.4); fx.fire(_v2.set(p.x, p.y + 0.6, p.z), 1.2); }
        fx.smoke(hood, true, 1.3);
        this.smokeT = 0.08;
      } else if (this.hp < 25) {
        fx.smoke(hood, true, 0.9); fx.fire(hood, 0.6);
        this.smokeT = 0.07;
      } else if (this.hp < 50) {
        fx.smoke(hood, false, 0.8);
        this.smokeT = 0.15;
      } else this.smokeT = 0.3;
    }
    if (this.destroyed) this.burnTimer -= dt;
    if (!this.destroyed && this.hp < 25) this.damage(dt * 2.5);
    // tyre smoke
    if (this.skid > 0.4 && this.game.near(p, 100) && Math.random() < this.skid) {
      for (const i of [2, 3]) {
        const c = vc.wheelContactPoint(i);
        if (c) fx.dust(c, 1);
      }
    }
    // sinking
    if (p.y < WATER_Y - 0.3) {
      this.sinkT += dt;
      if (this.sinkT > 2.5 && !this.destroyed) { this.destroyed = true; this.hp = 0; this.game.onCarSunk(this); }
    }
  }

  setLights(on) { for (const h of this.heads) h.visible = on && !this.destroyed; }

  resetUpright() {
    const p = this.position;
    const f = this.forward(_v);
    const yaw = Math.atan2(f.x, f.z);
    this.body.setTranslation({ x: p.x, y: p.y + 1.5, z: p.z }, true);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.body.setRotation(q, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  dispose() {
    const game = this.game;
    game.owners.delete(this.collider.handle);
    if (this.collider2) game.owners.delete(this.collider2.handle);
    game.world.removeVehicleController(this.vc);
    game.world.removeRigidBody(this.body);
    game.scene.remove(this.mesh);
    game.scene.remove(this.blob);
    this.paint.dispose();
    this.blob.material.dispose();
    this.removed = true;
  }
}
