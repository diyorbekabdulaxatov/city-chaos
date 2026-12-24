// Turns an animated character into a 6-body physics ragdoll (torso, head, arms, legs).
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GROUPS } from './physics.js';

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _a = new THREE.Vector3();

export class Ragdoll {
  // char: object from createCharacter(); vel: initial linear velocity
  constructor(game, char, vel, spin = 1) {
    this.game = game;
    this.age = 0;
    this.parts = [];
    this.joints = [];
    char.root.updateMatrixWorld(true);
    const world = game.world;
    const defs = [
      { mesh: char.torso, he: [0.25, 0.31, 0.14], dens: 450 },
      { mesh: char.head, he: [0.13, 0.145, 0.135], dens: 450 },
      { mesh: char.armL.mesh, he: [0.065, 0.3, 0.07], dens: 450 },
      { mesh: char.armR.mesh, he: [0.065, 0.3, 0.07], dens: 450 },
      { mesh: char.legL.mesh, he: [0.095, 0.46, 0.105], dens: 450 },
      { mesh: char.legR.mesh, he: [0.095, 0.46, 0.105], dens: 450 },
    ];
    for (const d of defs) {
      d.mesh.matrixWorld.decompose(_p, _q, _s);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(_p.x, _p.y, _p.z).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
          .setLinvel(vel.x + (Math.random() - 0.5) * spin, vel.y + Math.random() * spin, vel.z + (Math.random() - 0.5) * spin)
          .setAngularDamping(0.8).setLinearDamping(0.15).setCcdEnabled(true),
      );
      // the leg mesh is centred, extend down to include the shoe
      const col = world.createCollider(
        RAPIER.ColliderDesc.cuboid(...d.he).setDensity(d.dens).setFriction(0.9).setRestitution(0.1).setCollisionGroups(GROUPS.debris),
        body,
      );
      const vis = d.mesh.clone(true);
      vis.position.set(0, 0, 0);
      vis.rotation.set(0, 0, 0);
      vis.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      const holder = new THREE.Group();
      holder.add(vis);
      game.scene.add(holder);
      game.owners.set(col.handle, { kind: 'ragdoll', obj: this, body });
      this.parts.push({ body, col, holder, pos: _p.clone(), quat: _q.clone() });
    }
    const [torso, head, armL, armR, legL, legR] = this.parts;
    const anchor = (obj, local) => obj.localToWorld(_a.copy(local)).clone();
    const hips = char.hips;
    this.join(torso, head, anchor(hips, new THREE.Vector3(0, 0.64, 0)));
    this.join(torso, armL, char.armL.pivot.getWorldPosition(new THREE.Vector3()));
    this.join(torso, armR, char.armR.pivot.getWorldPosition(new THREE.Vector3()));
    this.join(torso, legL, char.legL.pivot.getWorldPosition(new THREE.Vector3()));
    this.join(torso, legR, char.legR.pivot.getWorldPosition(new THREE.Vector3()));
    this.torso = torso.body;
  }

  join(a, b, worldPt) {
    const local = (part) => {
      const inv = part.quat.clone().invert();
      return worldPt.clone().sub(part.pos).applyQuaternion(inv);
    };
    const la = local(a), lb = local(b);
    const j = this.game.world.createImpulseJoint(RAPIER.JointData.spherical({ x: la.x, y: la.y, z: la.z }, { x: lb.x, y: lb.y, z: lb.z }), a.body, b.body, true);
    this.joints.push(j);
  }

  impulse(v, mult = 1) {
    for (const p of this.parts) {
      const m = p.body.mass();
      p.body.applyImpulse({ x: v.x * m * mult, y: v.y * m * mult, z: v.z * m * mult }, true);
    }
  }

  get position() { return this.torso.translation(); }

  update(dt) {
    this.age += dt;
    for (const p of this.parts) {
      const t = p.body.translation();
      const r = p.body.rotation();
      p.holder.position.set(t.x, t.y, t.z);
      p.holder.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  dispose() {
    for (const p of this.parts) {
      this.game.owners.delete(p.col.handle);
      this.game.world.removeRigidBody(p.body);
      this.game.scene.remove(p.holder);
    }
    this.parts = [];
    this.removed = true;
  }
}
