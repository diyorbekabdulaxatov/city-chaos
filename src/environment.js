// Sky, sun, image-based lighting and the sea.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { waterNormalTexture, cloudTexture } from './textures.js';
import { WATER_Y } from './city.js';

export class Environment {
  constructor(game) {
    this.game = game;
    const { scene, renderer } = game;

    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 31), THREE.MathUtils.degToRad(222));

    // sky
    const sky = new Sky();
    sky.scale.setScalar(4000);
    const u = sky.material.uniforms;
    u.turbidity.value = 6;
    u.rayleigh.value = 1.6;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.82;
    u.sunPosition.value.copy(this.sunDir);
    scene.add(sky);
    this.sky = sky;

    // environment map from the sky for reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const skyScene = new THREE.Scene();
    const sky2 = new Sky();
    sky2.scale.setScalar(4000);
    Object.assign(sky2.material.uniforms.turbidity, { value: 6 });
    sky2.material.uniforms.rayleigh.value = 1.6;
    sky2.material.uniforms.mieCoefficient.value = 0.004;
    sky2.material.uniforms.mieDirectionalG.value = 0.82;
    sky2.material.uniforms.sunPosition.value.copy(this.sunDir);
    skyScene.add(sky2);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(3000, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#6b6a66' }));
    ground.position.y = -10;
    skyScene.add(ground);
    scene.environment = pmrem.fromScene(skyScene, 0.02).texture;
    scene.environmentIntensity = 0.55;

    scene.fog = new THREE.FogExp2('#c4d3dc', 0.0015);

    // cloud dome
    this.clouds = new THREE.Mesh(
      new THREE.SphereGeometry(2500, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: cloudTexture(), transparent: true, depthWrite: false, fog: false, side: THREE.BackSide }),
    );
    this.clouds.material.map.repeat.set(2, 1);
    this.clouds.renderOrder = -1;
    scene.add(this.clouds);

    // lights
    const hemi = new THREE.HemisphereLight('#c6dcff', '#7d6b55', 0.75);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#ffe4bf', 3.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const sc = sun.shadow.camera;
    sc.left = -95; sc.right = 95; sc.top = 95; sc.bottom = -95;
    sc.near = 10; sc.far = 600;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.5;
    sun.shadow.radius = 2;
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;

    // sea
    this.waterNormal = waterNormalTexture();
    this.waterNormal.repeat.set(180, 180);
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: '#1d5f7d', roughness: 0.08, metalness: 0.1,
        normalMap: this.waterNormal, normalScale: new THREE.Vector2(0.45, 0.45),
        transparent: true, opacity: 0.93, envMapIntensity: 1.3,
      }),
    );
    water.position.y = WATER_Y;
    water.receiveShadow = true;
    scene.add(water);
    this.water = water;
  }

  update(dt, focus) {
    // keep the shadow frustum around the player, snapped to texels to avoid swimming
    const s = this.shadowTexel || 190 / 4096;
    const fx = Math.round(focus.x / s) * s, fz = Math.round(focus.z / s) * s;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + this.sunDir.x * 260, this.sunDir.y * 260, fz + this.sunDir.z * 260);
    this.clouds.position.set(focus.x, 0, focus.z);
    this.clouds.rotation.y += dt * 0.002;
    this.waterNormal.offset.x += dt * 0.004;
    this.waterNormal.offset.y += dt * 0.0025;
  }
}
