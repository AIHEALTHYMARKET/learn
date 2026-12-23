/* 場景美化：寫實草地、草叢野花、可登頂的山 */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const noise = (x, z) => Math.sin(x * 0.011 + Math.sin(z * 0.017) * 2) * 0.5 + Math.sin(z * 0.029 - x * 0.007) * 0.3 + Math.sin((x + z) * 0.067) * 0.2;

let grass = null;
export function grassCanvas() {
  if (grass) return grass;
  const S = 512, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d"); g.fillStyle = "#62874a"; g.fillRect(0, 0, S, S);
  const wrap = (x, y, r, f) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) if (x + dx > -r && x + dx < S + r && y + dy > -r && y + dy < S + r) f(x + dx, y + dy); };
  for (let i = 0; i < 260; i++) {
    const r = 14 + rnd() * 50, col = ["122,150,76", "76,112,52", "140,138,82", "90,130,62"][i % 4];
    wrap(rnd() * S, rnd() * S, r, (x, y) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${col},.35)`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); });
  }
  for (let i = 0; i < 14000; i++) {
    const a = (rnd() - 0.5) * 1.6, len = 3 + rnd() * 6;
    g.strokeStyle = `hsla(${72 + rnd() * 40},${28 + rnd() * 24}%,${24 + rnd() * 30}%,.75)`;
    wrap(rnd() * S, rnd() * S, 10, (x, y) => { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a) * len, y - Math.cos(a) * len); g.stroke(); });
  }
  return (grass = c);
}

/* 大地面：重複草地貼圖 + 大範圍色差，消除格子感 */
export function groundMesh(w, h, cx, cz) {
  const tex = new THREE.CanvasTexture(grassCanvas()); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.repeat.set(w / 220, h / 220); tex.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(w, h, Math.ceil(w / 60), Math.ceil(h / 60)); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = [];
  for (let i = 0; i < p.count; i++) { const n = noise(p.getX(i) + cx, p.getZ(i) + cz); col.push(1 + n * 0.16, 1 + n * 0.09, 1 - n * 0.08); }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, vertexColors: true })); m.position.set(cx, 0, cz); m.receiveShadow = true; return m;
}

const scatter = (geo, list, color) => {
  const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: "#ffffff", side: THREE.DoubleSide }), list.length), o = new THREE.Object3D(), c = new THREE.Color();
  list.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.y = rnd() * 6.28; o.scale.setScalar(q.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(color).offsetHSL((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.12)); });
  return m;
};

/* 草叢與野花；free(x,z) 回傳 true 才擺放 */
export function tufts(x0, z0, x1, z1, free) {
  const v = [];
  for (let k = 0; k < 4; k++) { const a = k * 1.7, x = Math.cos(a) * 1.6, z = Math.sin(a) * 1.6; v.push(x - 0.5, 0, z, x + 0.5, 0, z, x * 1.6, 3 + k % 2, z * 1.6); }
  const blade = new THREE.BufferGeometry(); blade.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  blade.setAttribute("normal", new THREE.Float32BufferAttribute(v.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const G = [], F = [], g = new THREE.Group();
  for (let i = 0; i < 40000 && G.length < 9000; i++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
    if (noise(x * 3, z * 3) < -0.1 || !free(x, z)) continue;
    G.push({ x, y: 0, z, s: 0.7 + rnd() * 0.8 });
    if (i % 23 === 0) F.push({ x: x + 3, y: 2, z, s: 0.6 + rnd() * 0.5 });
  }
  g.add(scatter(blade, G, "#6f9a46"), scatter(new THREE.IcosahedronGeometry(1.3, 0), F, "#efe6b0"));
  return g;
}

/* ───── 山 ───── */
export const MT = { x: 0, z: -99999, R: 440, H: 220, TOP: 55, W: 17 };
const TRAIL = [];
export function placeMountain(x, z) {
  MT.x = x; MT.z = z; TRAIL.length = 0;
  for (let i = 0; i <= 360; i++) { const t = i / 360, r = MT.R * (0.99 - 0.9 * t), a = Math.PI / 2 + t * Math.PI * 4; TRAIL.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
}
export const trailStart = () => ({ x: MT.x, y: MT.z + MT.R * 0.99 });
export const onMountain = (x, z) => Math.hypot(x - MT.x, z - MT.z) < MT.R;
const trailDist = (x, z) => { let d = 1e9; for (const p of TRAIL) d = Math.min(d, (p[0] - x) ** 2 + (p[1] - z) ** 2); return Math.sqrt(d); };
export function mountainElev(x, z) {
  const r = Math.hypot(x - MT.x, z - MT.z); if (r >= MT.R) return 0;
  const k = Math.min(1, (MT.R - r) / (MT.R - MT.TOP));
  const w = Math.sin(Math.PI * k), a = Math.atan2(z - MT.z, x - MT.x);
  return MT.H * Math.pow(k, 1.35) * (1 + 0.2 * w * Math.sin(a * 6 + r * 0.018)) + noise(x * 4, z * 4) * 10 * w;
}
const FALL = Math.PI * 0.28, pond = () => ({ x: MT.x + Math.cos(FALL) * (MT.R - 12), z: MT.z + Math.sin(FALL) * (MT.R - 12) });
/* 只有步道和山頂平台可以走 */
export const mountainBlocked = (x, z) => { const r = Math.hypot(x - MT.x, z - MT.z); const P = pond(); if (Math.hypot(x - P.x, z - P.z) < 44) return true; return r < MT.R - 8 && r > MT.TOP && trailDist(x, z) > MT.W; };

export function buildMountain() {
  const g = new THREE.Group(), D = MT.R * 2, H = MT.H, P = pond(), S = THREE.MathUtils.smoothstep;
  const geo = new THREE.PlaneGeometry(D, D, 160, 160); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = [], c = new THREE.Color(), rock = new THREE.Color("#8f877b"), dark = new THREE.Color("#665f58"), moss = new THREE.Color("#6f9145");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + MT.x, z = p.getZ(i) + MT.z, y = mountainElev(x, z), h = y / H, n = noise(x * 6, z * 6), r = Math.hypot(x - MT.x, z - MT.z);
    p.setY(i, onMountain(x, z) ? y + 0.3 : -1);
    const steep = Math.abs(mountainElev(x + 5, z) - y) + Math.abs(mountainElev(x, z + 5) - y);
    c.set("#5f8a45").lerp(moss, S(n, -0.3, 0.5));
    c.lerp(Math.sin(y * 0.16 + n * 3) > 0.2 ? rock : dark, Math.max(S(steep, 4, 8), S(h + n * 0.15, 0.55, 0.8)));
    if (h + n * 0.1 > 0.88) c.set("#dfe3dd");
    if (r < MT.TOP) c.set("#b9b0a0"); else if (trailDist(x, z) < MT.W - 4) c.set("#c2ab85");
    c.multiplyScalar(1 + n * 0.08); col.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
  const land = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })); land.receiveShadow = true; g.add(land);

  const wa = (x, z) => Math.abs(Math.atan2(z - MT.z, x - MT.x) - FALL) * Math.hypot(x - MT.x, z - MT.z);
  const pines = [], tops = [], trunks = [], leafy = [], sakura = [], rocks = [], edge = [];
  for (let i = 0; i < 9000 && trunks.length < 620; i++) {
    const a = rnd() * 6.28, r = MT.TOP + 18 + Math.sqrt(rnd()) * (MT.R - MT.TOP - 24), x = MT.x + Math.cos(a) * r, z = MT.z + Math.sin(a) * r, y = mountainElev(x, z), s = 0.6 + rnd() * 0.6;
    if (trailDist(x, z) < MT.W + 10 || wa(x, z) < 26 || Math.hypot(x - P.x, z - P.z) < 52) continue;
    if (y > H * 0.62 || i % 9 === 0) { if (rocks.length < 230) rocks.push({ x, y: y + 2, z, s: s * 1.2 }); if (i % 3) continue; }
    trunks.push({ x, y, z, s });
    if (noise(x * 2, z * 2) > 0.25) sakura.push({ x, y: y + 17 * s, z, s });
    else if (i % 3 === 0) leafy.push({ x, y: y + 17 * s, z, s });
    else { pines.push({ x, y: y + 6 * s, z, s }); tops.push({ x, y: y + 18 * s, z, s: s * 0.72 }); }
  }
  TRAIL.forEach((q, i) => { const n = TRAIL[i + 1]; if (!n || i % 2) return; const dx = n[0] - q[0], dz = n[1] - q[1], l = Math.hypot(dx, dz) || 1;
    for (const k of [-MT.W, MT.W]) { const x = q[0] - dz / l * k, z = q[1] + dx / l * k; edge.push({ x, y: mountainElev(x, z) + 2, z, s: 0.8 + rnd() * 0.5 }); } });
  const cone = () => new THREE.ConeGeometry(11, 22, 8).translate(0, 11, 0), ball = new THREE.IcosahedronGeometry(12, 1), stone = new THREE.DodecahedronGeometry(8, 0).scale(1, 1.3, 1);
  g.add(scatter(new THREE.CylinderGeometry(1.6, 2.4, 20, 6).translate(0, 8, 0), trunks, "#6b4a33"), scatter(cone(), pines, "#2f6043"), scatter(cone(), tops, "#417a4d"),
    scatter(ball, leafy, "#5f9448"), scatter(ball, sakura, "#f2b3c6"), scatter(stone, rocks, "#8b847a"), scatter(new THREE.DodecahedronGeometry(3, 0), edge, "#a59d90"));

  const mesh = (geom, color, x, y, z, extra) => { const m = new THREE.Mesh(geom, new THREE.MeshLambertMaterial({ color, ...extra })); m.position.set(x, y, z); g.add(m); return m; };
  const box = (w, h, d, color, x, y, z) => { mesh(new THREE.BoxGeometry(w, h, d), color, MT.x + x, y, MT.z + z).castShadow = true; };
  /* 瀑布、水花、水池、荷葉 */
  const water = (w, lift, color, opacity) => {
    const v = [], idx = [], nx = -Math.sin(FALL), nz = Math.cos(FALL);
    for (let i = 0; i <= 60; i++) { const r = MT.TOP + 25 + (MT.R - MT.TOP - 37) * i / 60, ww = w * (0.6 + i / 100) + Math.sin(i * 1.7) * 2;
      for (const k of [-ww, ww]) { const x = MT.x + Math.cos(FALL) * r + nx * k, z = MT.z + Math.sin(FALL) * r + nz * k; v.push(x, mountainElev(x, z) + lift, z); }
      if (i < 60) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } }
    const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); q.setIndex(idx); q.computeVertexNormals();
    mesh(q, color, 0, 0, 0, { transparent: true, opacity, side: THREE.DoubleSide, emissive: "#1d4a60" });
  };
  water(13, 2, "#6fc3e0", 0.85); water(4, 2.8, "#f2fbff", 0.8);
  mesh(new THREE.CylinderGeometry(42, 42, 2, 32), "#4fa9c9", P.x, 1, P.z, { emissive: "#123a48" });
  for (let i = 0; i < 26; i++) { const a = i / 26 * 6.28; mesh(new THREE.DodecahedronGeometry(6 + rnd() * 4, 0), "#989186", P.x + Math.cos(a) * 45, 3, P.z + Math.sin(a) * 45); }
  for (let i = 0; i < 7; i++) mesh(new THREE.CircleGeometry(5, 10).rotateX(-Math.PI / 2), "#4f8a3c", P.x + (rnd() - 0.5) * 52, 2.3, P.z + (rnd() - 0.5) * 52);
  /* 步道跨過瀑布的木橋 */
  TRAIL.forEach((q, i) => { if (wa(q[0], q[1]) < 26) mesh(new THREE.BoxGeometry(28, 2, 8), "#9a6a3e", q[0], mountainElev(q[0], q[1]) + 4, q[1]).lookAt(MT.x, mountainElev(q[0], q[1]) + 4, MT.z); });
  /* 山頂涼亭 */
  for (const dx of [-20, 20]) for (const dz of [-42, -8]) box(4, 30, 4, "#b5382f", dx, H + 15, dz);
  const roof = (r, h, y) => { const m = mesh(new THREE.ConeGeometry(r, h, 4), "#3f6b68", MT.x, y, MT.z - 25); m.rotation.y = Math.PI / 4; };
  roof(42, 16, H + 37); roof(24, 14, H + 49); mesh(new THREE.SphereGeometry(3.5, 8, 8), "#e0b64a", MT.x, H + 58, MT.z - 25);
  for (let k = 0; k < 14; k++) { const a = -Math.PI * 0.95 + k * 0.2; box(3, 12, 3, "#b5382f", Math.cos(a) * 52, H + 5, Math.sin(a) * 52); }
  /* 登山口牌樓 */
  const sz = MT.R * 0.99; [-26, 26].forEach(dx => box(6, 44, 6, "#b5382f", dx, 22, sz)); box(70, 6, 10, "#3f6b68", 0, 47, sz); box(56, 7, 4, "#b5382f", 0, 37, sz);
  /* 雲霧 */
  for (let i = 0; i < 16; i++) { const a = Math.PI + rnd() * Math.PI, r = MT.R * (0.35 + rnd() * 0.5), x = MT.x + Math.cos(a) * r, z = MT.z + Math.sin(a) * r, y = mountainElev(x, z) + 25;
    for (let j = 0; j < 4; j++) mesh(new THREE.SphereGeometry(16 + rnd() * 12, 10, 8), "#ffffff", x + j * 18, y + rnd() * 6, z + rnd() * 10, { transparent: true, opacity: 0.35, depthWrite: false }).scale.y = 0.45; }
  /* 後方遠山：只放在北面偏內陸側，不碰到海 */
  for (let i = -1; i <= 3; i++) { const h = 220 + rnd() * 120, x = MT.x + i * 250, z = MT.z - MT.R - 330 - rnd() * 120;
    mesh(new THREE.ConeGeometry(h, h, 11), "#7895a0", x, h / 2 - 8, z, { flatShading: true }); mesh(new THREE.ConeGeometry(h * 0.27, h * 0.27, 11), "#eef3f4", x, h * 0.866 - 7, z, { flatShading: true }); }
  return g;
}

/* 點擊地面：沿視線找到第一個碰到地形的點 */
export function groundHit(ray, out) {
  for (let t = 0; t < 4000; t += 4) { ray.at(t, out); if (out.y <= mountainElev(out.x, out.z)) return out; }
  return null;
}
/* 抬高鏡頭，避免山擋住角色 */
export function liftCam(cam, x, y, z) {
  const c = cam.position; let need = c.y;
  for (let u = 0.2; u <= 1; u += 0.1) { const h = mountainElev(x + (c.x - x) * u, z + (c.z - z) * u) + 8; need = Math.max(need, y + (h - y) / u); }
  c.y = need;
}
