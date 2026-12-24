// Procedural car bodies: extruded side profiles with wheel arches, a painted
// greenhouse with glass panels (so the pillars read), lights, bumpers, mirrors.
import * as THREE from 'three';

export const glassMat = new THREE.MeshStandardMaterial({ color: '#1e3242', roughness: 0.05, metalness: 0.85, envMapIntensity: 2.2 });
export const tireMat = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.92 });
export const rimMat = new THREE.MeshStandardMaterial({ color: '#c3c7cc', roughness: 0.25, metalness: 0.95 });
export const darkMat = new THREE.MeshStandardMaterial({ color: '#18181a', roughness: 0.55 });
export const chromeMat = new THREE.MeshStandardMaterial({ color: '#dfe3e8', roughness: 0.12, metalness: 1 });
export const headMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff4d6', emissiveIntensity: 2.2 });
export const tailMat = new THREE.MeshStandardMaterial({ color: '#7a0b0b', emissive: '#ff1a1a', emissiveIntensity: 1.6 });
export const signMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffe680', emissiveIntensity: 0.8 });

// Side profiles in (z, y) relative to the chassis centre.
function profiles(T) {
  const { bl, bh } = T;
  const wz = bl - 0.62, R = T.r + 0.02;
  const base = (s) => {
    s.moveTo(-bl, -bh + 0.14);
    s.lineTo(-bl + 0.08, -bh);
    s.lineTo(-wz - R, -bh);
    s.absarc(-wz, -bh - 0.05, R, Math.PI, 0, true);
    s.lineTo(wz - R, -bh);
    s.absarc(wz, -bh - 0.05, R, Math.PI, 0, true);
    s.lineTo(bl - 0.08, -bh);
    s.lineTo(bl, -bh + 0.14);
  };
  if (T.kind === 'van') {
    const body = new THREE.Shape();
    base(body);
    body.lineTo(bl, -0.05);
    body.quadraticCurveTo(bl - 0.05, 0.12, bl - 0.45, 0.16);
    body.lineTo(bl - 1.05, bh - 0.06);
    body.quadraticCurveTo(bl - 1.15, bh, bl - 1.3, bh);
    body.lineTo(-bl + 0.1, bh);
    body.quadraticCurveTo(-bl, bh, -bl, bh - 0.1);
    body.closePath();
    return {
      body,
      windshield: [[bl - 0.5, 0.2], [bl - 1.02, bh - 0.08]],
      side: [[bl - 0.55, 0.22], [bl - 1.05, bh - 0.12], [-0.2, bh - 0.12], [-0.2, 0.22]],
      cab: null,
    };
  }
  const [cw, ch, cl, co] = T.cab;
  const body = new THREE.Shape();
  base(body);
  body.lineTo(bl, bh * 0.25);
  body.quadraticCurveTo(bl, bh - 0.06, bl - 0.3, bh - 0.04);
  body.lineTo(co + cl, bh);
  body.lineTo(co - cl, bh);
  body.lineTo(-bl + 0.25, bh - 0.03);
  body.quadraticCurveTo(-bl, bh - 0.03, -bl, bh * 0.3);
  body.closePath();
  const top = bh + ch * 2;
  const fb = co + cl, rb = co - cl;            // base front / rear
  const ft = co + cl * 0.38, rt = co - cl * (T.kind === 'sports' ? 0.35 : 0.62); // top front / rear
  const cab = new THREE.Shape();
  cab.moveTo(rb, bh);
  cab.lineTo(fb, bh);
  cab.lineTo(ft, top - 0.03);
  cab.quadraticCurveTo(ft - 0.06, top, ft - 0.18, top);
  cab.lineTo(rt + 0.18, top);
  cab.quadraticCurveTo(rt + 0.06, top, rt, top - 0.03);
  cab.closePath();
  return { body, cab, cabPts: { fb, rb, ft, rt, top, base: bh }, cw };
}

function extrudeX(shape, width, bevel = 0.06) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 10 });
  g.rotateY(-Math.PI / 2);
  g.translate((width - bevel * 2) / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}

function quad(a, b, c, d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  g.computeVertexNormals();
  return g;
}

const cache = new Map();
function geos(T) {
  if (cache.has(T)) return cache.get(T);
  const pr = profiles(T);
  const out = { body: extrudeX(pr.body, T.bw * 2, 0.08), glass: [] };
  const shrink = (pts, k) => {
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    return pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
  };
  if (pr.cab) {
    const { fb, rb, ft, rt, top, base } = pr.cabPts;
    const cw = pr.cw;
    out.cab = extrudeX(pr.cab, cw * 2, 0.05);
    // side windows (slightly outside the cabin sides)
    const side = shrink([[rb + 0.08, base + 0.06], [fb - 0.1, base + 0.06], [ft - 0.04, top - 0.07], [rt + 0.06, top - 0.07]], 0.9);
    for (const sx of [cw + 0.006, -cw - 0.006]) {
      const pts = side.map(([z, y]) => [sx, y, z]);
      out.glass.push(sx > 0 ? quad(pts[0], pts[1], pts[2], pts[3]) : quad(pts[3], pts[2], pts[1], pts[0]));
    }
    // B-pillar split
    const mid = (rb + fb) / 2 - 0.1;
    out.pillar = new THREE.BoxGeometry(cw * 2 + 0.03, top - base - 0.12, 0.09).translate(0, (top + base) / 2, mid);
    // windshield and rear window: planes on the sloped faces, inset from the edges
    const off = 0.012;
    const ws = (zb, zt, sgn) => {
      const nz = sgn * (top - base), ny = sgn * 0 + Math.abs(zb - zt);
      const l = Math.hypot(nz, ny); const o = [0, (ny / l) * off, (nz / l) * off];
      const w = cw - 0.1;
      const zb2 = zb + (zt - zb) * 0.06, zt2 = zt - (zt - zb) * 0.06;
      const yb = base + 0.06, yt = top - 0.06;
      const P = (x, y, z) => [x + o[0], y + o[1], z + o[2]];
      return sgn > 0
        ? quad(P(w, yb, zb2), P(-w, yb, zb2), P(-w * 0.92, yt, zt2), P(w * 0.92, yt, zt2))
        : quad(P(-w, yb, zb2), P(w, yb, zb2), P(w * 0.92, yt, zt2), P(-w * 0.92, yt, zt2));
    };
    out.glass.push(ws(fb, ft, 1));
    out.glass.push(ws(rb, rt, -1));
  } else {
    // van: windshield and side band
    const [[zb, yb], [zt, yt]] = pr.windshield;
    const w = T.bw - 0.12;
    out.glass.push(quad([w, yb, zb + 0.012], [-w, yb, zb + 0.012], [-w, yt, zt + 0.012], [w, yt, zt + 0.012]));
    const side = pr.side;
    for (const sx of [T.bw + 0.006, -T.bw - 0.006]) {
      const pts = side.map(([z, y]) => [sx, y, z]);
      out.glass.push(sx > 0 ? quad(pts[0], pts[1], pts[2], pts[3]) : quad(pts[3], pts[2], pts[1], pts[0]));
    }
  }
  cache.set(T, out);
  return out;
}

// Small parts are shared between cars: traffic spawns and despawns all the time,
// so per-car geometries would pile up on the GPU. Never modify or dispose them.
const partCache = new Map();
function shared(key, make) {
  if (!partCache.has(key)) partCache.set(key, make());
  return partCache.get(key);
}
const boxGeo = (w, h, d) => shared(`box ${w} ${h} ${d}`, () => new THREE.BoxGeometry(w, h, d));
const cylGeo = (r, len, seg) => shared(`cyl ${r} ${len} ${seg}`, () => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2));

export function buildCarMesh(T, paint) {
  const g = new THREE.Group();
  const parts = [];
  const add = (geo, m, x = 0, y = 0, z = 0, shadow = true) => {
    const me = new THREE.Mesh(geo, m);
    me.position.set(x, y, z);
    me.castShadow = shadow;
    me.receiveShadow = true;
    g.add(me);
    parts.push(me);
    return me;
  };
  const G = geos(T);
  add(G.body, paint);
  if (G.cab) { add(G.cab, paint); add(G.pillar, darkMat, 0, 0, 0, false); }
  for (const gl of G.glass) add(gl, glassMat, 0, 0, 0, false);
  const { bw, bh, bl } = T;
  // bumpers, grille, mirrors, lights
  add(boxGeo(bw * 2 - 0.06, 0.16, 0.14), darkMat, 0, -bh + 0.12, bl - 0.02);
  add(boxGeo(bw * 2 - 0.06, 0.16, 0.14), darkMat, 0, -bh + 0.12, -bl + 0.02);
  add(boxGeo(bw * 0.9, 0.12, 0.04), chromeMat, 0, bh * 0.05, bl + 0.005, false);
  const heads = [
    add(boxGeo(0.34, 0.1, 0.06), headMat, bw - 0.3, bh * 0.25, bl - 0.02, false),
    add(boxGeo(0.34, 0.1, 0.06), headMat, -bw + 0.3, bh * 0.25, bl - 0.02, false),
    add(boxGeo(0.36, 0.1, 0.06), tailMat, bw - 0.28, bh * 0.3, -bl + 0.02, false),
    add(boxGeo(0.36, 0.1, 0.06), tailMat, -bw + 0.28, bh * 0.3, -bl + 0.02, false),
  ];
  if (T.cab) {
    const [cw, , cl, co] = T.cab;
    add(boxGeo(0.18, 0.1, 0.12), paint, cw + 0.12, bh + 0.12, co + cl - 0.05, false);
    add(boxGeo(0.18, 0.1, 0.12), paint, -cw - 0.12, bh + 0.12, co + cl - 0.05, false);
    if (T.sign) add(boxGeo(0.55, 0.16, 0.24), signMat, 0, bh + T.cab[1] * 2 + 0.06, co - 0.1);
  }
  return { group: g, parts, heads };
}

export function buildWheel(r) {
  const spin = new THREE.Group();
  const tire = new THREE.Mesh(cylGeo(r, 0.27, 20), tireMat);
  tire.castShadow = true;
  const rim = new THREE.Mesh(cylGeo(r * 0.64, 0.285, 14), rimMat);
  spin.add(tire, rim);
  for (let k = 0; k < 5; k++) {
    const sp = new THREE.Mesh(boxGeo(0.295, r * 1.15, 0.06), darkMat);
    sp.rotation.x = (k / 5) * Math.PI;
    spin.add(sp);
  }
  return spin;
}
