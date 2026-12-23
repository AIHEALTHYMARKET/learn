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
  return MT.H * Math.pow(k, 1.35) + noise(x * 4, z * 4) * 9 * Math.sin(Math.PI * k);
}
/* 只有步道和山頂平台可以走 */
export const mountainBlocked = (x, z) => { const r = Math.hypot(x - MT.x, z - MT.z); return r < MT.R - 8 && r > MT.TOP && trailDist(x, z) > MT.W; };

export function buildMountain() {
  const g = new THREE.Group(), D = MT.R * 2;
  const geo = new THREE.PlaneGeometry(D, D, 150, 150); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, col = [], c = new THREE.Color(), rock = new THREE.Color("#85807a");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + MT.x, z = p.getZ(i) + MT.z, y = mountainElev(x, z), h = y / MT.H, n = noise(x * 6, z * 6);
    p.setY(i, onMountain(x, z) ? y + 0.3 : -1);
    c.set("#557a3e").lerp(rock, THREE.MathUtils.smoothstep(h + n * 0.15, 0.4, 0.7));
    if (h + n * 0.08 > 0.87) c.set("#eef1f4");
    if (trailDist(x, z) < MT.W - 4 || Math.hypot(x - MT.x, z - MT.z) < MT.TOP) c.set("#a98d63");
    c.multiplyScalar(1 + n * 0.1); col.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
  const land = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })); land.receiveShadow = true; g.add(land);
  const pines = [], rocks = [];
  for (let i = 0; i < 6000 && pines.length < 650; i++) {
    const a = rnd() * 6.28, r = MT.TOP + 20 + Math.sqrt(rnd()) * (MT.R - MT.TOP), x = MT.x + Math.cos(a) * r, z = MT.z + Math.sin(a) * r, y = mountainElev(x, z);
    if (trailDist(x, z) < MT.W + 9) continue;
    if (y < MT.H * 0.55) pines.push({ x, y, z, s: 0.7 + rnd() * 0.7 }); else if (rocks.length < 150) rocks.push({ x, y, z, s: 0.5 + rnd() });
  }
  const pine = new THREE.ConeGeometry(8, 26, 7); pine.translate(0, 13, 0);
  g.add(scatter(pine, pines, "#2f5b38"), scatter(new THREE.DodecahedronGeometry(7, 0), rocks, "#8d8a84"));
  const box = (w, h, d, color, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color })); m.position.set(MT.x + x, y, MT.z + z); m.castShadow = true; g.add(m); };
  const H = MT.H;
  box(2, 44, 2, "#d9d9d9", 0, H + 22, 0); box(20, 12, 1, "#d9433b", 11, H + 37, 0);
  box(26, 3, 9, "#8a5a32", -24, H + 7, 8); box(26, 12, 2, "#8a5a32", -24, H + 13, 3);
  for (let k = 0; k < 14; k++) { const a = -Math.PI * 0.95 + k * 0.2; box(3, 12, 3, "#6e4b2c", Math.cos(a) * 52, H + 5, Math.sin(a) * 52); }
  const s = trailStart(); [-24, 24].forEach(dx => box(5, 40, 5, "#6e4b2c", dx, 20, s.y - MT.z)); box(58, 10, 4, "#8a5a32", 0, 40, s.y - MT.z);
  /* 遠山 */
  for (let i = -3; i <= 3; i++) { const h = 260 + rnd() * 160, m = new THREE.Mesh(new THREE.ConeGeometry(h * 1.3, h, 9), new THREE.MeshLambertMaterial({ color: "#6f879a", flatShading: true })); m.position.set(MT.x + i * 330, h / 2 - 8, MT.z - MT.R - 420 - rnd() * 150); g.add(m); }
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
