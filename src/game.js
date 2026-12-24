// Game: owns renderer, physics world and all systems; runs the fixed-step loop.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { City, CURB } from './city.js';
import { Environment } from './environment.js';
import { Effects } from './effects.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { CameraRig } from './camera.js';
import { Player } from './player.js';
import { Vehicle } from './vehicle.js';
import { Traffic } from './traffic.js';
import { Peds } from './peds.js';
import { Weapons } from './weapons.js';
import { Hud } from './hud.js';
import { Events } from './events.js';
import { Perf, QUALITY } from './perf.js';
import { GROUPS } from './physics.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uSat: { value: 1.14 }, uContrast: { value: 1.06 }, uVig: { value: 0.28 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat, uContrast, uVig; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 col = c.rgb;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      col *= vec3(1.025, 1.0, 0.965);
      float d = length((vUv - 0.5) * vec2(1.15, 1.0));
      col *= 1.0 - uVig * smoothstep(0.35, 0.85, d);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a); }`,
};

const STEP = 1 / 60;
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

export class Game {
  constructor(container) {
    this.time = 0;
    this.paused = true;
    this.stats = { cars: 0 };
    this.owners = new Map();
    this.vehicles = [];
    this.ragdolls = [];

    const renderer = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.62;
    container.appendChild(renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.3, 2600);
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = STEP;
    this.eventQueue = new RAPIER.EventQueue(true);

    // post-processing: MSAA HDR target -> bloom -> tone mapping -> grading
    const pr = renderer.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(window.innerWidth * pr, window.innerHeight * pr, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.28, 0.45, 6.0);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new ShaderPass(GradeShader));

    this.input = new Input(renderer.domElement);
    this.audio = new Audio();
    this.env = new Environment(this);
    this.effects = new Effects(this);
    this.effects.setScale(window.innerHeight, 70);

    this.city = new City(this);
    this.city.generate();

    const spawn = this.randomSpawn(true);
    this.player = new Player(this, spawn);
    this.rig = new CameraRig(this);
    this.rig.yaw = 0;
    this.weapons = new Weapons(this);
    this.traffic = new Traffic(this);
    this.peds = new Peds(this);
    this.hud = new Hud(this);
    this.perf = new Perf(this);
    this.events = new Events(this);

    // parked cars
    const spots = this.city.parkingSpots.sort(() => Math.random() - 0.5).slice(0, 14);
    for (const s of spots) {
      const types = ['sedan', 'sedan', 'sports', 'van', 'taxi'];
      const c = new Vehicle(this, { x: s.x, z: s.z, yaw: s.yaw, type: types[Math.floor(Math.random() * types.length)] });
      c.parked = true;
      this.vehicles.push(c);
    }
    // a sports car next to the player to start with
    const sc = new Vehicle(this, { x: spawn.x + 6.5, z: spawn.z + 4, yaw: Math.PI / 2, type: 'sports', color: '#ff7f0e' });
    sc.parked = true;
    this.vehicles.push(sc);
    for (let i = 0; i < 14; i++) this.traffic.spawnOne(25, 220);
    for (let i = 0; i < 40; i++) this.peds.spawn(10, 160);

    window.addEventListener('resize', () => this.onResize());
    this.input.onLockChange = (locked) => {
      if (!locked && !this.paused) this.pause(true);
    };
    this.clock = new THREE.Clock();
    this.acc = 0;
    this.frameMs = 16;
    this.perfT = 0;
    this.setQuality(2);
    this.impactCd = new WeakMap(); // weak: must not keep despawned cars alive
  }

  // 2 = high, 1 = medium, 0 = low
  setQuality(q) {
    this.quality = q;
    this.perf.stats.reset(); // measure each level on its own
    const Q = [
      { shadow: 1024, area: 70, samples: 0, bloom: false, pr: 1 },
      { shadow: 2048, area: 85, samples: 2, bloom: true, pr: 1.25 },
      { shadow: 4096, area: 95, samples: 4, bloom: true, pr: 1.75 },
    ][q];
    const sun = this.env.sun;
    sun.shadow.mapSize.set(Q.shadow, Q.shadow);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -Q.area; sc.right = sc.top = Q.area;
    sc.updateProjectionMatrix();
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    this.env.shadowTexel = (Q.area * 2) / Q.shadow;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q.pr));
    this.composer.renderTarget1.samples = Q.samples;
    this.composer.renderTarget2.samples = Q.samples;
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.bloom.enabled = Q.bloom;
    this.onResize();
  }

  randomSpawn(first = false) {
    const c = this.city;
    // sidewalk near a road, preferably central
    const blocks = c.blocks.filter((b) => b.type !== 'industrial');
    const b = first ? blocks.reduce((a, x) => (Math.hypot(x.cx, x.cz) < Math.hypot(a.cx, a.cz) ? x : a)) : blocks[Math.floor(Math.random() * blocks.length)];
    return { x: b.cx, y: CURB + 0.05, z: b.z1 - 2.5 };
  }

  near(p, d) {
    const c = this.camera.position;
    return (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < d * d;
  }

  onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.effects.setScale(h, this.camera.fov);
  }

  pause(p) {
    this.paused = p;
    this.audio.setPaused(p);
    document.getElementById('start-screen').classList.toggle('hidden', !p);
    const btn = document.getElementById('start-btn');
    btn.textContent = this.started ? 'DAVOM ETISH' : 'BOSHLASH';
    if (!p) { this.clock.getDelta(); }
  }

  start() {
    this.audio.init();
    this.input.lock();
    this.started = true;
    this.hud.show();
    this.pause(false);
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    this.perf.begin();
    if (this.input.hit('F3') || this.input.hit('KeyP')) this.perf.toggle();
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (!this.paused) {
      this.time += dt;
      this.acc += dt;
      let n = 0;
      while (this.acc >= STEP && n < 4) {
        this.fixedUpdate(STEP);
        this.acc -= STEP;
        n++;
      }
      if (n === 4) this.acc = 0;
      this.update(dt);
    } else if (!this.started) {
      // title screen: slow fly-around over the city
      this.introT = (this.introT || 0) + dt * 0.04;
      const a = this.introT;
      this.camera.position.set(Math.sin(a) * 240, 95, Math.cos(a) * 240);
      this.camera.lookAt(0, 20, 0);
      this.env.update(dt, { x: 0, z: 0 });
    }
    this.composer.render(dt);
    this.perf.end();
    this.input.endFrame();
  }

  fixedUpdate(dt) {
    this.player.fixedUpdate(dt);
    this.traffic.fixedUpdate(dt);
    for (const v of this.vehicles) {
      if (v.removed) continue;
      if (v.driver === 'none') v.control(0, 0, true, dt);
      v.fixedUpdate(dt);
    }
    this.world.step(this.eventQueue);
    this.eventQueue.drainContactForceEvents((e) => this.onContactForce(e));
    this.checkRunOver();
  }

  onContactForce(e) {
    const a = this.owners.get(e.collider1()), b = this.owners.get(e.collider2());
    const f = e.totalForceMagnitude();
    const pc = this.player.car;
    for (const [me, other] of [[a, b], [b, a]]) {
      if (!me || me.kind !== 'car') continue;
      const car = me.obj;
      const otherCar = other && other.kind === 'car' ? other.obj : null;
      const byPlayer = car === pc || otherCar === pc;
      const dmg = Math.min(30, (f - 70000) / 14000);
      const last = this.impactCd.get(car) || 0;
      if (dmg > 0 && this.time - last > 0.2) {
        this.impactCd.set(car, this.time);
        car.damage(dmg, byPlayer && car !== pc);
        if (car === pc) this.rig.addShake(Math.min(0.6, dmg / 30));
        if (car.driver === 'ai' && byPlayer) this.traffic.scare(car);
      }
      if (f > 25000 && this.time - (car.sndT || 0) > 0.25) {
        car.sndT = this.time;
        this.audio.impact(car.position, Math.min(1.5, f / 150000));
        if (f > 90000) this.effects.sparks(car.position, null, 6);
      }
    }
  }

  // cars knocking people over
  checkRunOver() {
    const targets = [];
    for (const p of this.peds.list) if (p.alive) targets.push({ pos: p.pos, ped: p });
    if (this.player.state === 'foot') targets.push({ pos: this.player.position, player: true });
    for (const v of this.vehicles) {
      if (v.removed) continue;
      const vel = v.body.linvel();
      const sp = Math.hypot(vel.x, vel.y, vel.z);
      if (sp < 4) continue;
      const p = v.position;
      const r = v.rotation;
      _q.set(r.x, r.y, r.z, r.w).invert();
      const T = v.spec;
      for (const t of targets) {
        const dx = t.pos.x - p.x, dz = t.pos.z - p.z;
        if (dx * dx + dz * dz > 16) continue;
        _v.set(dx, t.pos.y + 0.9 - p.y, dz).applyQuaternion(_q);
        if (Math.abs(_v.x) < T.bw + 0.35 && Math.abs(_v.z) < T.bl + 0.45 && Math.abs(_v.y) < 1.6) {
          const kv = new THREE.Vector3(vel.x * 0.9, Math.max(vel.y, 0) + 2 + sp * 0.12, vel.z * 0.9);
          if (t.ped) { t.ped.die(kv); this.audio.impact(t.pos, 0.6); }
          else if (t.player && v !== this.player.car) {
            const dmg = sp * 6;
            if (dmg >= this.player.hp) this.player.kill(kv);
            else { this.player.damage(dmg); this.player.hVel.set(kv.x * 0.6, 0, kv.z * 0.6); this.player.velY = 4; this.player.grounded = false; }
            this.audio.impact(t.pos, 0.8);
          }
        }
      }
    }
  }

  explosion(pos, { radius = 9, power = 1, byPlayer = false, source = null } = {}) {
    this.effects.explosion(pos, power);
    this.audio.explosion(pos);
    const cd = this.camera.position.distanceTo(pos);
    this.rig.addShake(Math.max(0, 1.2 - cd / 60));
    const down = this.world.castRay(new RAPIER.Ray({ x: pos.x, y: pos.y + 0.5, z: pos.z }, { x: 0, y: -1, z: 0 }), 6, true, undefined, GROUPS.qStatic);
    if (down) this.effects.decal({ x: pos.x, y: pos.y + 0.5 - down.timeOfImpact, z: pos.z }, radius * 0.9);
    for (const v of this.vehicles) {
      if (v.removed) continue;
      const p = v.position;
      const d = Math.hypot(p.x - pos.x, p.y - pos.y, p.z - pos.z);
      if (d > radius * 1.3) continue;
      const k = Math.max(0, 1 - d / (radius * 1.3));
      _v.set(p.x - pos.x, p.y - pos.y + 2.2, p.z - pos.z).normalize().multiplyScalar(v.spec.mass * 11 * k * power);
      v.body.applyImpulseAtPoint(_v, { x: p.x + (Math.random() - 0.5), y: p.y - 0.3, z: p.z + (Math.random() - 0.5) }, true);
      if (v !== source) v.damage(140 * k * power, byPlayer);
      if (v.driver === 'ai') this.traffic.scare(v);
    }
    for (const ped of this.peds.list) {
      if (!ped.alive) continue;
      const d = ped.pos.distanceTo(pos);
      if (d < radius) {
        const k = 1 - d / radius;
        _v.copy(ped.pos).sub(pos).setY(0).normalize().multiplyScalar(14 * k).setY(6 + 8 * k);
        ped.die(_v.clone());
      }
    }
    for (const r of this.ragdolls) {
      if (r.removed) continue;
      const p = r.position;
      const d = Math.hypot(p.x - pos.x, p.y - pos.y, p.z - pos.z);
      if (d < radius) {
        const k = 1 - d / radius;
        r.impulse(new THREE.Vector3(p.x - pos.x, 3, p.z - pos.z).normalize().multiplyScalar(16 * k));
      }
    }
    const pl = this.player;
    if (pl.state === 'foot') {
      const pp = pl.position;
      const d = Math.hypot(pp.x - pos.x, pp.y + 1 - pos.y, pp.z - pos.z);
      if (d < radius) {
        const k = 1 - d / radius;
        const dmg = 130 * k * power;
        const kv = new THREE.Vector3(pp.x - pos.x, 0, pp.z - pos.z).normalize().multiplyScalar(14 * k).setY(6 + 6 * k);
        if (dmg >= pl.hp) pl.kill(kv); else pl.damage(dmg);
      }
    }
    this.peds.panic(new THREE.Vector3(pos.x, pos.y, pos.z), 45);
  }

  onCarDestroyed(car, byPlayer) {
    if (this.player.car === car) {
      const v = car.body.linvel();
      this.player.kill(new THREE.Vector3(v.x, v.y + 8, v.z));
    }
    if (byPlayer) {
      this.stats.cars++;
      this.player.money += 50;
    }
    this.events.onCarDestroyed(byPlayer);
  }

  onCarSunk(car) {
    if (this.player.car === car) this.player.kill(new THREE.Vector3(0, 0, 0), "CHO'KDINGIZ");
  }

  update(dt) {
    // adaptive quality: drop a level if frames stay slow
    this.frameMs += (dt * 1000 - this.frameMs) * 0.05;
    this.perfT += dt;
    if (document.hidden) this.perfT = 0;
    if (this.perfT > 4 && this.frameMs > 24 && this.quality > 0 && !this.manualQuality) {
      this.setQuality(this.quality - 1);
      this.perfT = 0;
      this.hud.center('', `Grafika sifati: ${QUALITY[this.quality]}`, 1.5);
    }
    if (this.input.hit('KeyG')) {
      this.manualQuality = true;
      this.setQuality((this.quality + 2) % 3);
      this.hud.center('', `Grafika sifati: ${QUALITY[this.quality]} (G)`, 1.5);
    }
    this.player.update(dt);
    this.weapons.update(dt);
    this.traffic.update(dt);
    this.peds.update(dt);
    for (const v of this.vehicles) if (!v.removed) v.update(dt);
    // ragdolls: keep a limited number, remove old ones
    for (const r of this.ragdolls) r.update(dt);
    const alive = this.ragdolls.filter((r) => !r.removed);
    const maxR = 14;
    alive.forEach((r, i) => {
      if (r === this.player.ragdoll && this.player.state === 'dead') return;
      if (r.age > 25 || i < alive.length - maxR) r.dispose();
    });
    this.ragdolls = this.ragdolls.filter((r) => !r.removed);
    this.events.update(dt);
    this.rig.update(dt);
    const focus = this.player.state === 'car' && this.player.car ? this.player.car.position : this.player.position;
    this.env.update(dt, focus);
    this.effects.update(dt);
    // audio
    const cp = this.camera.position;
    this.audio.listener = { x: cp.x, y: cp.y, z: cp.z };
    const car = this.player.state === 'car' ? this.player.car : null;
    if (car && !car.destroyed) {
      const sp = Math.abs(car.speed());
      const gear = sp / (car.spec.top / 5);
      const rpm = 0.2 + (gear % 1) * 0.6 + Math.min(1, sp / car.spec.top) * 0.3;
      this.audio.engine(true, Math.min(1, rpm), Math.abs(car.throttle), car.skid);
    } else this.audio.engine(false, 0, 0, 0);
    this.hud.update(dt);
  }
}
