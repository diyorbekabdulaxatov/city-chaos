// GPU point-sprite particles, tracers, flash lights and scorch decals.
import * as THREE from 'three';
import { particleTexture, scorchTexture } from './textures.js';

class ParticleSystem {
  constructor(scene, max, blending, tex) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 4);
    this.c1 = new Float32Array(max * 4);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('pcolor', this.aCol);
    g.setAttribute('size', this.aSize);
    g.setDrawRange(0, 0);
    this.uniforms = { map: { value: tex }, uScale: { value: 500 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        attribute float size; attribute vec4 pcolor; varying vec4 vColor; uniform float uScale;
        // fade sprites that get very close to the camera and cap their size
        void main(){ vColor = pcolor; vec4 mv = modelViewMatrix * vec4(position,1.0);
          vColor.a *= smoothstep(1.0, 5.0, -mv.z);
          gl_PointSize = min(size * uScale / max(-mv.z, 0.1), 420.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        uniform sampler2D map; varying vec4 vColor;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vColor.rgb, vColor.a * t.a);
          if (gl_FragColor.a < 0.01) discard;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = blending === THREE.AdditiveBlending ? 3 : 2;
    scene.add(this.points);
  }

  spawn(p, v, life, s0, s1, c0, c1, drag = 0, grav = 0) {
    if (this.count >= this.max) return;
    const i = this.count++;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.life[i] = 0;
    this.maxLife[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.c0.set(c0, i * 4); this.c1.set(c1, i * 4);
    this.drag[i] = drag; this.grav[i] = grav;
  }

  kill(i) {
    const j = --this.count;
    if (i === j) return;
    const copy = (arr, n) => { for (let k = 0; k < n; k++) arr[i * n + k] = arr[j * n + k]; };
    copy(this.pos, 3); copy(this.vel, 3); copy(this.c0, 4); copy(this.c1, 4);
    this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j];
    this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j];
    this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j];
  }

  update(dt) {
    for (let i = 0; i < this.count; i++) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) { this.kill(i); i--; continue; }
      const t = this.life[i] / this.maxLife[i];
      const d = Math.max(0, 1 - this.drag[i] * dt);
      const i3 = i * 3;
      this.vel[i3] *= d; this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.grav[i] * dt; this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const i4 = i * 4;
      for (let k = 0; k < 4; k++) this.col[i4 + k] = this.c0[i4 + k] + (this.c1[i4 + k] - this.c0[i4 + k]) * t;
    }
    this.points.geometry.setDrawRange(0, this.count);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = true;
  }
}

const V = new THREE.Vector3();
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;

export class Effects {
  constructor(game) {
    this.game = game;
    const tex = particleTexture();
    this.add = new ParticleSystem(game.scene, 4000, THREE.AdditiveBlending, tex);
    this.alpha = new ParticleSystem(game.scene, 5000, THREE.NormalBlending, tex);

    // flash lights
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight('#ffb25a', 0, 40, 1.6);
      l.userData.t = 0;
      game.scene.add(l);
      this.lights.push(l);
    }
    // tracers
    this.tracers = [];
    const tg = new THREE.CylinderGeometry(0.025, 0.025, 1, 4, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
    const tm = new THREE.MeshBasicMaterial({ color: '#ffe7a0', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(tg, tm);
      m.visible = false;
      m.userData.t = 0;
      game.scene.add(m);
      this.tracers.push(m);
    }
    this.tracerIdx = 0;
    // scorch decals
    this.decals = [];
    const dm = new THREE.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const dg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(dg, dm.clone());
      m.visible = false;
      m.userData.t = 0;
      game.scene.add(m);
      this.decals.push(m);
    }
    this.decalIdx = 0;
  }

  setScale(height, fovDeg) {
    const s = height / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
    this.add.uniforms.uScale.value = s;
    this.alpha.uniforms.uScale.value = s;
  }

  flash(pos, intensity = 60, color = '#ffb25a', dur = 0.25) {
    const l = this.lights.reduce((a, b) => (a.intensity < b.intensity ? a : b));
    l.position.copy(pos);
    l.color.set(color);
    l.intensity = intensity;
    l.userData.peak = intensity;
    l.userData.dur = dur;
    l.userData.t = 0;
  }

  tracer(from, to) {
    const m = this.tracers[this.tracerIdx++ % this.tracers.length];
    m.position.copy(from);
    m.lookAt(to);
    m.scale.set(1, 1, from.distanceTo(to));
    m.visible = true;
    m.userData.t = 0.05;
  }

  decal(pos, size) {
    const m = this.decals[this.decalIdx++ % this.decals.length];
    m.position.set(pos.x, pos.y + 0.03, pos.z);
    m.rotation.y = Math.random() * 6.28;
    m.scale.set(size, 1, size);
    m.material.opacity = 1;
    m.visible = true;
    m.userData.t = 25;
  }

  muzzle(pos, dir) {
    for (let i = 0; i < 4; i++) {
      V.copy(dir).multiplyScalar(4 + Math.random() * 6).add({ x: rnd(1), y: rnd(1), z: rnd(1) });
      this.add.spawn(pos, V, 0.06, 0.35, 0.05, [1, 0.8, 0.4, 1], [1, 0.4, 0.1, 0]);
    }
    this.flash(pos, 6, '#ffcf7a', 0.06);
  }

  sparks(pos, normal, n = 8) {
    for (let i = 0; i < n; i++) {
      V.set(rnd(), rnd(), rnd()).normalize().add(normal || { x: 0, y: 1, z: 0 }).normalize().multiplyScalar(4 + Math.random() * 8);
      this.add.spawn(pos, V, 0.25 + Math.random() * 0.25, 0.12, 0.02, [1, 0.85, 0.5, 1], [1, 0.4, 0.1, 0], 1.5, 18);
    }
    V.set(0, 0.6, 0);
    this.alpha.spawn(pos, V, 0.6, 0.3, 1.2, [0.6, 0.58, 0.55, 0.5], [0.6, 0.58, 0.55, 0]);
  }

  blood(pos, dir) {
    for (let i = 0; i < 8; i++) {
      V.copy(dir).multiplyScalar(2 + Math.random() * 3).add({ x: rnd(1.5), y: Math.random() * 2, z: rnd(1.5) });
      this.alpha.spawn(pos, V, 0.5, 0.18, 0.08, [0.55, 0.02, 0.02, 0.95], [0.35, 0.0, 0.0, 0], 1, 9);
    }
  }

  smoke(pos, dark = false, scale = 1) {
    V.set(rnd(0.4), 1.6 + Math.random() * 1.2, rnd(0.4));
    const c = dark ? [0.08, 0.08, 0.08, 0.6] : [0.55, 0.55, 0.56, 0.4];
    this.alpha.spawn(pos, V, 2.4 + Math.random(), 0.6 * scale, 3.4 * scale, c, [c[0] + 0.1, c[1] + 0.1, c[2] + 0.1, 0], 0.4, -0.3);
  }

  fire(pos, scale = 1) {
    V.set(rnd(0.5), 2 + Math.random() * 2, rnd(0.5));
    const p = { x: pos.x + rnd(0.5 * scale), y: pos.y, z: pos.z + rnd(0.5 * scale) };
    this.add.spawn(p, V, 0.5 + Math.random() * 0.4, 1.1 * scale, 0.2, [1, 0.45, 0.1, 0.6], [0.8, 0.12, 0.02, 0], 0.5, -1);
  }

  dust(pos, n = 2) {
    for (let i = 0; i < n; i++) {
      V.set(rnd(1), Math.random() * 0.8, rnd(1));
      this.alpha.spawn(pos, V, 1.2, 0.4, 1.8, [0.72, 0.68, 0.6, 0.35], [0.72, 0.68, 0.6, 0], 1.2);
    }
  }

  explosion(pos, scale = 1) {
    for (let i = 0; i < 40; i++) {
      V.set(rnd(), rnd() * 0.6 + 0.4, rnd()).normalize().multiplyScalar((5 + Math.random() * 9) * scale);
      this.add.spawn(pos, V, 0.55 + Math.random() * 0.5, 2.6 * scale, 0.6 * scale, [1, 0.5, 0.15, 0.55], [0.7, 0.1, 0.02, 0], 3.2, -2);
    }
    for (let i = 0; i < 30; i++) {
      V.set(rnd(), Math.random(), rnd()).normalize().multiplyScalar((3 + Math.random() * 5) * scale);
      this.alpha.spawn(pos, V, 2.5 + Math.random() * 2, 1.8 * scale, 5 * scale, [0.14, 0.13, 0.12, 0.6], [0.4, 0.39, 0.38, 0], 1.4, -1.2);
    }
    for (let i = 0; i < 40; i++) {
      V.set(rnd(), Math.random() * 1.2, rnd()).normalize().multiplyScalar(12 + Math.random() * 18);
      this.add.spawn(pos, V, 0.6 + Math.random() * 0.8, 0.22, 0.05, [1, 0.9, 0.5, 1], [1, 0.4, 0.1, 0], 0.6, 20);
    }
    this.flash({ x: pos.x, y: pos.y + 1.5, z: pos.z }, 400 * scale, '#ffa040', 0.6);
  }

  update(dt) {
    this.add.update(dt);
    this.alpha.update(dt);
    for (const l of this.lights) {
      if (l.intensity <= 0) continue;
      l.userData.t += dt;
      const k = 1 - l.userData.t / l.userData.dur;
      l.intensity = k > 0 ? l.userData.peak * k * k : 0;
    }
    for (const m of this.tracers) {
      if (!m.visible) continue;
      m.userData.t -= dt;
      if (m.userData.t <= 0) m.visible = false;
    }
    for (const m of this.decals) {
      if (!m.visible) continue;
      m.userData.t -= dt;
      if (m.userData.t < 5) m.material.opacity = Math.max(0, m.userData.t / 5);
      if (m.userData.t <= 0) m.visible = false;
    }
  }
}
