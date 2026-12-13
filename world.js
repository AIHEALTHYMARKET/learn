/* ═════════════ 家園大地圖（真 3D 版：three.js）═════════
   自己的家：房子＋庭院＋花園＋停車位（不再有會議室，公共會議室在「住宅區」）。
   ・房子：共 16 級（每個獎銜一級），外觀與規格由 houses.js 的 HOUSE 決定；走進去時整個畫面會切換成室內視角。
   ・庭院配置（依房子規格自動排）：前院左＝泳池／噴泉／躺椅，前院右＝中式涼亭／兒童遊樂區／黃金雕像；停車位在房子右側（太大的房子改放前院右下）。
   ・開車：靠近停車位上的車，按「上車開走」就能開著車在戶外跑；按「下車」把車停在原地。
   ・操作：點地面走路／開車；單指拖曳＝旋轉與俯仰；雙指或滾輪＝縮放。
   ・【已移除霧氣】FOG 的距離固定在非常遠，遠方永遠看得清楚。 */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { shade, vivid, BREEDS } from "./cat.js";
import { createWeatherFx } from "./weather.js";
import { HOUSE, pavilionFn, playgroundFn, roofMeshes } from "./houses.js";

export const WW = 640, WH = 760, GY = 200;      // GY：花園整體往南移的距離
const R_BODY = 5, DOOR_X = 320, HY = 160;
export const HW = HOUSE.map(h => h.hw), HH = HOUSE.map(h => h.hh);
export const PLOT_COUNT = HOUSE.map(h => h.plots);
export const PLOT_POS = Array.from({ length: 18 }, (_, i) => ({ x: 56 + (i % 6) * 52, y: 400 + GY + Math.floor(i / 6) * 46 }));
export const ROOF = HOUSE.map(h => h.roof);     // 舊程式相容用（屋頂樣式現在由 houses.js 負責）
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const C = c => new THREE.Color(vivid(c));

/* ───────── 3D 積木：把很多小立體合併成一個 Mesh（頂點著色，效能好）───────── */
const UB = new THREE.BoxGeometry(1, 1, 1), US = new THREE.SphereGeometry(1, 14, 10), UC = new THREE.CylinderGeometry(1, 1, 1, 16), UK = new THREE.ConeGeometry(1, 1, 16), UK4 = new THREE.ConeGeometry(1, 1, 4), UH = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
export const MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
export const MATG = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false });
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n3 = new THREE.Matrix3(), _v = new THREE.Vector3(), DM = new THREE.Matrix4();
export class Bld {
  constructor(cen) { this.v = []; this.n = []; this.c = []; this.i = []; this.o = 0; this.cen = cen || [0, 0, 0]; }
  geo(g, col, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); _n3.getNormalMatrix(_m);
    const P = g.attributes.position, N = g.attributes.normal, cl = C(col);
    for (let k = 0; k < P.count; k++) {
      _v.fromBufferAttribute(P, k).applyMatrix4(_m); this.v.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(N, k).applyMatrix3(_n3).normalize(); this.n.push(_v.x, _v.y, _v.z);
      this.c.push(cl.r, cl.g, cl.b);
    }
    const ix = g.index; if (ix) for (let k = 0; k < ix.count; k++) this.i.push(ix.getX(k) + this.o); else for (let k = 0; k < P.count; k++) this.i.push(k + this.o);
    this.o += P.count; return this;
  }
  box(c, w, h, d, x = 0, y = 0, z = 0, rx, ry, rz) { return this.geo(UB, c, x, y + h / 2, z, w, h, d, rx, ry, rz); }       // y＝底部
  ell(c, a, b, d, x = 0, y = 0, z = 0, rx, ry, rz) { return this.geo(US, c, x, y, z, a, b, d, rx, ry, rz); }               // y＝中心
  ball(c, r, x = 0, y = 0, z = 0) { return this.geo(US, c, x, y, z, r, r, r); }
  cyl(c, r, h, x = 0, y = 0, z = 0, rx, ry, rz) { return this.geo(UC, c, x, y + h / 2, z, r, h, r, rx, ry, rz); }
  cone(c, r, h, x = 0, y = 0, z = 0, rx, ry, rz) { return this.geo(UK, c, x, y + h / 2, z, r, h, r, rx, ry, rz); }
  pyr(c, r, h, x = 0, y = 0, z = 0) { return this.geo(UK4, c, x, y + h / 2, z, r, h, r, 0, Math.PI / 4, 0); }
  dome(c, r, x = 0, y = 0, z = 0, sy = 1) { return this.geo(UH, c, x, y, z, r, r * sy, r); }
  tcyl(c, rb, rt, h, x = 0, y = 0, z = 0) { return this.geo(new THREE.CylinderGeometry(rt, rb, 1, 16), c, x, y + h / 2, z, 1, h, 1); }
  tor(c, R, t, x = 0, y = 0, z = 0, rx, ry, rz, arc) { return this.geo(new THREE.TorusGeometry(R, t, 6, arc ? 12 : 20, arc || Math.PI * 2), c, x, y, z, 1, 1, 1, rx, ry, rz); }
  tri(c, A, B, D) {
    let nx = (B[1] - A[1]) * (D[2] - A[2]) - (B[2] - A[2]) * (D[1] - A[1]), ny = (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]), nz = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]);
    const mx = (A[0] + B[0] + D[0]) / 3 - this.cen[0], my = (A[1] + B[1] + D[1]) / 3 - this.cen[1], mz = (A[2] + B[2] + D[2]) / 3 - this.cen[2];
    if (nx * mx + ny * my + nz * mz < 0) { [B, D] = [D, B]; nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1, cl = C(c);
    for (const p of [A, B, D]) { this.v.push(p[0], p[1], p[2]); this.n.push(nx / l, ny / l, nz / l); this.c.push(cl.r, cl.g, cl.b); this.i.push(this.o++); }
    return this;
  }
  quad(c, A, B, D, E) { return this.tri(c, A, B, D).tri(c, A, D, E); }
  mesh(mat = MAT, shadow = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.v, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i);
    const m = new THREE.Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = true; return m;
  }
}
const mesh3 = fn => { const b = new Bld(); fn(b); return b.mesh(); };
// 模型工廠：fn(b＝實心積木, gl＝玻璃積木, g＝群組, T＝主題顏色, ob＝物件)；g.userData.upd(t) 可做動畫
const mk3 = fn => (T, ob) => { const g = new THREE.Group(), b = new Bld(), gl = new Bld(); fn(b, gl, g, T || {}, ob || {}); if (b.i.length) g.add(b.mesh()); if (gl.i.length) g.add(gl.mesh(MATG, false)); return g; };
// 會動的螢幕（小畫布貼圖）
function screenPlane(w, h, draw, fps = 3) {
  const cv = document.createElement("canvas"); cv.width = 128; cv.height = Math.max(8, Math.round(128 * h / w));
  const cx = cv.getContext("2d"), tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx })); let lf = -1;
  m.userData.tick = t => { const f = Math.floor(t * fps / 1000); if (f === lf) return; lf = f; draw(cx, cv.width, cv.height, f); tx.needsUpdate = true; };
  m.userData.tick(0); return m;
}

/* ───────── 植物（花與樹）───────── */
const FL = (id, name, need, coin, minRank, c1, c2, big) => ({ id, name, kind: "flower", need, coin, minRank, c1, c2, big: !!big });
const TR = (id, name, need, coin, minRank, c1, c2) => ({ id, name, kind: "tree", need, coin, minRank, c1, c2 });
// need＝要澆幾滴水才成熟；coin＝收成可得；minRank＝需達成的獎銜（RANKS 的索引）。需要越多水的植物，收成越多。
export const PLANTS = [
  FL("daisy", "雛菊", 5, 6, 0, "#ffffff", "#f6d365"),
  FL("tulip", "鬱金香", 12, 16, 0, "#e8456b", "#f6a5b8"),
  FL("sunflower", "向日葵", 18, 26, 0, "#f6c22e", "#6b3f1a", true),
  FL("rose", "玫瑰", 25, 38, 1, "#d6203a", "#7a0f1f"),
  FL("lavender", "薰衣草", 35, 55, 2, "#9a6fe0", "#d7c3ff"),
  FL("lotus", "蓮花", 50, 85, 3, "#f58fb7", "#f6d365"),
  FL("orchid", "蝴蝶蘭", 70, 125, 5, "#c05ad8", "#fff1a8"),
  TR("pine", "小松樹", 60, 95, 0, "#2e8b57", "#1f6b42"),
  TR("cherry", "櫻花樹", 100, 175, 2, "#f7a8c4", "#ffffff"),
  TR("maple", "楓樹", 130, 235, 3, "#e8531e", "#f6b21e"),
  TR("apple", "蘋果樹", 160, 300, 5, "#4caf50", "#e0302a"),
  TR("ginkgo", "銀杏樹", 220, 430, 7, "#f2c230", "#e8a317"),
  TR("gold", "黃金樹", 320, 700, 9, "#f6d365", "#fff3b0")
];
export const PLANT_BY = Object.fromEntries(PLANTS.map(p => [p.id, p]));
// 只要種下去，至少是「幼苗」階段（1）
export const stageOf = (slot, P) => { const f = slot.w / P.need; return f >= 1 ? 4 : f >= 0.66 ? 3 : f >= 0.33 ? 2 : 1; };
const plantH = (P, s) => (P.kind === "tree" ? [8, 18, 28, 38, 46] : [8, 14, 20, 24, 30])[s];
export function plantMesh(P, s) {
  const b = new Bld(), tag = () => { b.box("#a77c4a", 0.9, 7, 0.9, 7.5, 1.5, 2); b.box(P.c1, 3.6, 3.2, 0.9, 7.5, 6, 2); };
  b.cyl("#5a3e26", 7.5, 1.6, 0, 0, 0); b.cyl("#7a5a36", 5.8, 1.3, 0, 1.6, 0);
  if (P.kind === "tree") {
    if (s === 1) { b.cyl("#6b4426", 1, 8, 0, 2, 0); b.ell("#5fd16a", 3.2, 1.3, 2.2, 0, 11.5, 0); b.ell("#4caf50", 3.4, 1.2, 2.2, -2.8, 8.4, 0, 0, 0, 0.45); b.ell("#4caf50", 3.4, 1.2, 2.2, 2.8, 8.4, 0, 0, 0, -0.45); b.ball("#9be08a", 1.5, 0, 13, 0); tag(); }
    else {
      const th = [0, 8, 14, 22, 28][s], tr = [0, 1, 1.7, 2.2, 2.6][s], cr = [0, 0, 6, 9, 12.5][s], cy = 2 + th + cr * 0.55;
      b.tcyl("#6b4426", tr * 1.3, tr, th, 0, 2, 0); b.ball(shade(P.c1, 0.84), cr, 0.8, cy - 0.8, 0.5); b.ball(P.c1, cr * 0.92, -0.8, cy + 0.6, -0.4);
      if (s >= 3) b.ball(shade(P.c1, 1.1), cr * 0.6, cr * 0.45, cy + cr * 0.35, cr * 0.25);
      if (s === 4) [[0.9, 0.2, 0.4], [-0.7, 0.4, 0.7], [0.1, -0.2, 0.95], [0.6, 0.7, 0.3], [-0.95, 0, 0.2], [0.5, -0.5, -0.7]].forEach(([dx, dy, dz]) => b.ball(P.c2, 1.4, dx * cr, cy + dy * cr, dz * cr));
    }
  } else {
    const sh = [0, 6, 12, 17, 22][s], y = 1.5 + sh;
    b.cyl("#3f9a49", 0.9, sh, 0, 1.5, 0); b.ell("#4caf50", 3.2, 0.8, 1.7, -3, 1.5 + sh * 0.4, 0, 0, 0, 0.5); b.ell("#4caf50", 3.2, 0.8, 1.7, 3, 1.5 + sh * 0.55, 0, 0, 0, -0.5);
    if (s === 1) { b.ell("#79c46b", 2.6, 1, 1.4, -2.4, y + 1, 0, 0, 0, 0.6); b.ell("#79c46b", 2.6, 1, 1.4, 2.4, y + 1, 0, 0, 0, -0.6); tag(); }
    else if (s === 2) b.ball("#79c46b", 2.2, 0, y + 1.2, 0);
    else if (s === 3) { b.ball(P.c1, 2.6, 0, y + 1.6, 0); b.ell("#4caf50", 3, 1, 3, 0, y - 0.4, 0); }
    else {
      const n = P.big ? 12 : 6, r = P.big ? 5 : 3.4;
      for (let k = 0; k < n; k++) { const a = k * Math.PI * 2 / n; b.ell(P.c1, P.big ? 2.8 : 2.3, 1, P.big ? 2.8 : 2.3, Math.cos(a) * r, y + 1.5, Math.sin(a) * r, 0, -a, 0.15); }
      b.ell(P.c2, P.big ? 4.2 : 2.4, 1.6, P.big ? 4.2 : 2.4, 0, y + 2, 0);
    }
  }
  return b.mesh();
}

/* ───────── 車子（可用 coin 購買，也可以開）───────── */
export const CARS = [
  { id: "car_bike", name: "腳踏車", price: 0, minRank: 0 },
  { id: "car_scooter", name: "小綿羊機車", price: 150, minRank: 0 },
  { id: "car_hatch", name: "都會小車", price: 400, minRank: 0 },
  { id: "car_sedan", name: "家用房車", price: 800, minRank: 1 },
  { id: "car_pickup", name: "皮卡貨卡", price: 1000, minRank: 1 },
  { id: "car_van", name: "旅行廂型車", price: 1200, minRank: 1 },
  { id: "car_jeep", name: "越野吉普", price: 1500, minRank: 2 },
  { id: "car_suv", name: "黑色休旅車", price: 2000, minRank: 2 },
  { id: "car_conv", name: "敞篷跑車", price: 2800, minRank: 3 },
  { id: "car_retro", name: "復古老爺車", price: 3200, minRank: 3 },
  { id: "car_sport", name: "紅色跑車", price: 4200, minRank: 4 },
  { id: "car_ev", name: "未來電動車", price: 5200, minRank: 5 },
  { id: "car_monster", name: "怪獸卡車", price: 6500, minRank: 6 },
  { id: "car_limo", name: "白色加長禮車", price: 8000, minRank: 6 },
  { id: "car_super", name: "黃金超跑", price: 12000, minRank: 9 },
  { id: "car_heli", name: "皇家直升機", price: 20000, minRank: 11 }
];
export const CAR_BY = Object.fromEntries(CARS.map(c => [c.id, c]));
// 各車的最高速度（v）與轉向靈敏度（t）
const DRV = { def: { v: 112, t: 3 }, car_bike: { v: 60, t: 2.8 }, car_scooter: { v: 88, t: 3.2 }, car_monster: { v: 92, t: 2.3 }, car_limo: { v: 98, t: 2.2 }, car_van: { v: 100, t: 2.6 }, car_sport: { v: 140, t: 3.3 }, car_ev: { v: 130, t: 3.3 }, car_super: { v: 152, t: 3.4 }, car_heli: { v: 130, t: 2.8 } };

/* ───────── 3D 物品模型表：MODEL[id] = { w, h, mk } ───────── */
export const MODEL = {}, def = (id, w, h, fn) => { MODEL[id] = { w, h, mk: mk3(fn) }; };
const BOOKS = ["#c33", "#3a6fd0", "#e8c15a", "#3a9e4d", "#8a4fc3"];
const WHL = "#15181f";
const wheel = (b, x, y, z, r, sign) => { b.geo(UC, WHL, x, y, z, r, 3.6, r, Math.PI / 2, 0, 0); b.geo(UC, "#aab3bf", x, y, z + sign * 1.9, r * 0.55, 0.6, r * 0.55, Math.PI / 2, 0, 0); };

/* —— 房子裡 —— */
def("pc", 40, 42, (b, gl, g, T) => {
  b.box(T.desk, 40, 3, 24, 0, 19, 0); for (const x of [-17, 17]) for (const z of [-8, 8]) b.box(T.deskD, 3, 19, 3, x, 0, z); b.box(T.deskD, 12, 12, 20, 10, 7, 0);
  b.box("#555d6e", 5, 4, 3, 0, 22, -5); b.box("#2a2f3c", 21, 15, 2.5, 0, 26, -5); b.box("#e8ecf2", 13, 1, 4, 0, 22, 5); b.box("#c9d0da", 3, 1, 4, 10, 22, 5);
  const s = screenPlane(18, 12, (x, w, h, f) => { x.fillStyle = "#111826"; x.fillRect(0, 0, w, h); ["#7fe3a8", "#7fb8ff", "#ffd86b"].forEach((c, i) => { x.fillStyle = c; x.fillRect(8, 8 + i * 22, 20 + ((i * 37 + f * 23) % 80), 10); }); }, 2);
  s.position.set(0, 33.5, -3.7); g.add(s); g.userData.upd = t => s.userData.tick(t);
});
def("notebook", 22, 24, (b, gl, g, T) => {
  b.box(T.desk, 22, 2.5, 16, 0, 12, 0); for (const x of [-8, 8]) for (const z of [-5, 5]) b.box(T.deskD, 2.5, 12, 2.5, x, 0, z);
  b.box("#c9a45e", 14, 1.4, 10, 0, 14.5, 0); b.box("#fff", 6, 0.8, 9, -3.2, 15.9, 0, 0, 0, 0.06); b.box("#fff", 6, 0.8, 9, 3.2, 15.9, 0, 0, 0, -0.06); b.cyl("#ffd24a", 0.6, 7, 8, 15, 4, Math.PI / 2, 0.6, 0);
});
def("shelf", 24, 42, b => {
  b.box("#5a3a22", 24, 42, 1.2, 0, 0, -3.4); for (const x of [-11.3, 11.3]) b.box("#5a3a22", 1.4, 42, 8, x, 0, 0); for (let r = 0; r < 5; r++) b.box("#6b4426", 24, 1.4, 8, 0, r * 10, 0);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 5; i++) b.box(BOOKS[(r * 2 + i) % 5], 3, 7 + (i % 2), 5, -8 + i * 4, r * 10 + 1.4, 0.5);
});
def("kitchen", 36, 34, (b, gl, g) => {
  b.box("#e8edf2", 12, 34, 13, -12, 0, 0); b.box("#8a96a6", 1, 9, 1, -5.5, 19, 6.8); b.box("#8a96a6", 1, 6, 1, -5.5, 5, 6.8); b.box("#c5ccd6", 11, 0.6, 0.6, -12, 13, 6.6);
  b.box("#c9a56a", 24, 15, 13, 6, 0, 0); b.box("#9c7a48", 25, 2, 14, 6, 15, 0); b.box("#6b4a2a", 20, 0.5, 0.5, 6, 7, 6.6);
  b.cyl("#444b58", 3.2, 0.8, 0, 17, -1); b.cyl("#444b58", 3.2, 0.8, 11, 17, -1); b.cyl("#b0b8c4", 3.4, 5, 11, 17, -1); b.cyl("#8a96a6", 3.6, 0.8, 11, 22, -1); b.ball("#8a96a6", 0.8, 11, 23.2, -1);
  const f = new THREE.Mesh(new THREE.ConeGeometry(1.3, 3, 6), new THREE.MeshBasicMaterial({ color: "#ffb347" })); f.position.set(0, 19, -1); g.add(f);
  g.userData.upd = t => { f.scale.set(1, 0.7 + 0.5 * Math.abs(Math.sin(t / 120)), 1); };
});
def("sofa", 36, 20, b => {
  b.box("#a15f80", 36, 8, 16, 0, 2, 0); b.box("#8b4f6b", 36, 12, 5, 0, 8, -6); for (const x of [-15.5, 15.5]) b.box("#6b3a52", 5, 13, 16, x, 2, 0);
  b.box("#b8708f", 12, 3, 12, -6.5, 10, 1.5); b.box("#b8708f", 12, 3, 12, 6.5, 10, 1.5); for (const x of [-15, 15]) for (const z of [-6, 6]) b.cyl("#3a2616", 1.2, 2, x, 0, z);
});
def("tv", 28, 28, (b, gl, g) => {
  b.box("#3a4560", 28, 9, 10, 0, 0, 0); b.box("#555d6e", 4, 3, 4, 0, 9, 0); b.box("#2a2f3c", 26, 16, 2.5, 0, 11, 0);
  const s = screenPlane(22, 12, (x, w, h, f) => { x.fillStyle = "#0f1624"; x.fillRect(0, 0, w, h); x.fillStyle = ["#7fb8ff", "#e8c15a", "#7fe3a8"][f % 3]; x.fillRect(10 + (f * 17) % 60, 12, 40, 30); x.fillStyle = "#fff"; x.fillRect(10, h - 10, 60, 4); }, 2);
  s.position.set(0, 19, 1.4); g.add(s); g.userData.upd = t => s.userData.tick(t);
});
def("piano", 36, 28, b => {
  b.box("#16181f", 36, 5, 18, 0, 12, 0); b.box("#0b0c10", 30, 0.6, 12, 0, 17, -1); b.box("#16181f", 34, 1, 12, 0, 18, -4, -0.55, 0, 0);
  for (const [x, z] of [[-15, -6], [15, -6], [0, 6]]) b.cyl("#16181f", 1.4, 12, x, 0, z); b.box("#f4f4f4", 30, 1.6, 5, 0, 14.5, 9); for (let i = 0; i < 7; i++) b.box("#16181f", 1.2, 1.2, 3, -12.6 + i * 4.2, 16, 8.2);
  b.box("#3a2616", 14, 3, 6, 0, 5, 16); for (const x of [-5, 5]) b.box("#3a2616", 1.4, 5, 1.4, x, 0, 16);
});
def("aquarium", 30, 26, (b, gl, g) => {
  b.box("#3a2616", 30, 8, 14, 0, 0, 0); gl.box("#4fb3e0", 28, 15, 12, 0, 8, 0); b.box("#e8d9a8", 28, 2, 12, 0, 8, 0); b.cone("#3a9e4d", 1.6, 8, -8, 10, 2); b.cone("#3a9e4d", 1.3, 6, 7, 10, -2); b.box("#555d6e", 30, 1.2, 14, 0, 23, 0);
  const f = mesh3(k => { k.ell("#ff9f43", 2.4, 1.5, 1, 0, 0, 0); k.cone("#ff9f43", 1.5, 2.6, -2.2, -1.3, 0, 0, 0, Math.PI / 2); k.ball("#fff", 0.45, 1.4, 0.4, 0.8); }); g.add(f);
  g.userData.upd = t => { f.position.set(Math.sin(t / 900) * 10, 15 + Math.sin(t / 500) * 1.6, 0); f.rotation.y = Math.cos(t / 900) > 0 ? 0 : Math.PI; };
});
/* —— 前院 —— */
def("mailbox", 10, 22, b => { b.box("#6b4a2a", 2, 12, 2, 0, 0, 0); b.box("#c0392b", 10, 6, 7, 0, 12, 0); b.cyl("#c0392b", 3.5, 10, 0, 18, 0, 0, 0, Math.PI / 2); b.box("#fff", 0.8, 5, 2, 5.4, 14, 0); });
def("lamp", 8, 38, b => { b.cyl("#2b3345", 3, 2, 0, 0, 0); b.cyl("#2b3345", 0.9, 28, 0, 2, 0); b.ball("#ffe58a", 3.6, 0, 31, 0); b.cone("#2b3345", 4.6, 3, 0, 33, 0); });
def("tree", 28, 44, b => { b.tcyl("#6b4426", 3.2, 2, 26, 0, 0, 0); b.ell("#2f8a42", 11, 10, 11, 0, 28, 0); b.ball("#3a9e4d", 8, -5, 33, 3); b.ball("#3fae4a", 7, 5, 31, -3); b.ball("#2f8a42", 6, 0, 38, 0); });
def("palm", 24, 52, (b, gl, g) => {
  b.cyl("#a77c4a", 2.2, 40, 0, 0, 0, 0, 0, 0.07); b.ball("#6b4426", 1.6, 2, 38, 1.6); b.ball("#6b4426", 1.6, 3.6, 38, -1);
  const lv = mesh3(k => { for (let i = 0; i < 7; i++) { const a = i * Math.PI * 2 / 7; k.geo(UB, "#2f9e4f", Math.cos(a) * 8, -1.5, Math.sin(a) * 8, 17, 1, 5.5, 0, -a, -0.45); } k.ell("#2f9e4f", 3, 2, 3, 0, 1, 0); });
  lv.position.set(2.8, 41, 0); g.add(lv); g.userData.upd = t => { lv.rotation.z = Math.sin(t / 700) * 0.05; lv.rotation.x = Math.cos(t / 900) * 0.05; };
});
def("statue", 16, 40, b => { b.box("#c8d0dc", 14, 8, 14, 0, 0, 0); b.cyl("#f6d365", 4, 16, 0, 8, 0); b.ell("#f6d365", 6, 2.2, 3, 0, 22, 0); b.ball("#f6d365", 4.2, 0, 28.5, 0); b.cone("#e8a317", 3.8, 4, 0, 31.5, 0); });
def("deckchair", 22, 14, b => { b.box("#3a9ad9", 12, 1.6, 9, -3, 4, 0); b.box("#f4f4f4", 12, 1.6, 9, 7, 6.5, 0, 0, 0, 0.7); for (const z of [-3.6, 3.6]) { b.box("#8a96a6", 1.6, 5, 1.6, -8, 0, z); b.box("#8a96a6", 1.6, 5, 1.6, 3, 0, z); } });
def("well", 18, 24, b => {
  b.tcyl("#8f98a6", 9, 8, 9, 0, 0, 0); b.cyl("#5fb8e8", 6.8, 0.5, 0, 8.6, 0); for (const x of [-8, 8]) b.box("#6b4426", 1.6, 16, 1.6, x, 0, 0);
  b.box("#a77c4a", 12, 1, 13, -4.5, 15.5, 0, 0, 0, 0.5); b.box("#a77c4a", 12, 1, 13, 4.5, 15.5, 0, 0, 0, -0.5); b.cyl("#c9b99a", 0.4, 8, 0, 8, 0); b.cyl("#8a5a3a", 2, 2.5, 0, 6, 0);
});
def("scarecrow", 20, 38, b => {
  b.box("#8a6a3a", 2, 30, 2, 0, 0, 0); b.box("#8a6a3a", 18, 2, 2, 0, 19, 0); b.box("#3b5fae", 8, 11, 5, 0, 12, 0); b.ball("#f1c9a5", 3.6, 0, 28, 0); b.cyl("#d9b44a", 5.5, 0.8, 0, 30.5, 0); b.cone("#d9b44a", 3, 4, 0, 31, 0);
  for (const x of [-9, 9]) b.box("#d9b44a", 2, 3, 2, x, 16, 0);
});
def("greenhouse", 50, 40, (b, gl) => {
  b.box("#8fb0b8", 50, 2, 30, 0, 0, 0); gl.box("#cfe9ef", 50, 16, 30, 0, 2, 0);
  for (const x of [-24.5, -12, 0, 12, 24.5]) { b.box("#8fb0b8", 1.2, 17, 1.2, x, 2, 14.7); b.box("#8fb0b8", 1.2, 17, 1.2, x, 2, -14.7); }
  gl.box("#cfe9ef", 27, 1, 30, -12.4, 22, 0, 0, 0, 0.5); gl.box("#cfe9ef", 27, 1, 30, 12.4, 22, 0, 0, 0, -0.5); b.box("#8fb0b8", 2, 1.4, 30, 0, 27.2, 0);
  b.box("#6b7686", 8, 19, 1, 0, 2, 15.4); b.box("#a77c4a", 40, 4, 8, 0, 2, -8);
  [[-14, "#e8523a"], [-4, "#f6c22e"], [8, "#ff6fa5"], [17, "#c77dff"]].forEach(([x, c]) => { b.cone("#3a9e4d", 3, 8, x, 6, -8); b.ball(c, 1.7, x, 14.6, -8); });
});
def("windmill", 26, 56, (b, gl, g) => {
  b.tcyl("#e8e0d0", 9, 6, 28, 0, 0, 0); b.cone("#b5331f", 8, 10, 0, 28, 0); b.box("#6b4426", 5, 9, 1, 0, 0, 8.6); b.cyl("#555", 1.4, 6, 0, 33, 6, Math.PI / 2);
  const bl = mesh3(k => { k.box("#c9a45e", 2, 38, 1, 0, -19, 0); k.box("#c9a45e", 38, 2, 1, -19, -1, 0); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; k.geo(UB, "#fff", 4.5 * Math.cos(a) - 12 * Math.sin(a), 4.5 * Math.sin(a) + 12 * Math.cos(a), 0.4, 7, 14, 0.6, 0, 0, a); } });
  bl.position.set(0, 34, 9.5); g.add(bl); g.userData.upd = t => { bl.rotation.z = -t / 600; };
});
/* —— 宮廷會議室（只出現在「住宅區」的公共會議室）—— */
def("pillar", 10, 46, b => { b.box("#f6d365", 10, 3, 10, 0, 0, 0); b.cyl("#a3162f", 4, 38, 0, 3, 0); b.cyl("#f6d365", 4.7, 1.2, 0, 20, 0); b.box("#f6d365", 10, 3, 10, 0, 41, 0); b.box("#c9a45e", 12, 2, 12, 0, 44, 0); });
def("screen", 80, 44, (b, gl, g) => {
  for (const x of [-36, 36]) b.box("#2b3345", 3, 8, 3, x, 0, 0); b.box("#2b3345", 80, 36, 2.4, 0, 8, 0);
  const s = screenPlane(76, 32, (x, w, h, f) => { x.fillStyle = "#f4f6fa"; x.fillRect(0, 0, w, h); for (let i = 0; i < 6; i++) { const hh = 8 + ((i * 11 + f * 7) % 36); x.fillStyle = ["#3a6fd0", "#e8c15a", "#3a9e4d"][i % 3]; x.fillRect(8 + i * 19, h - 4 - hh, 12, hh); } x.fillStyle = "#9aa3b0"; x.fillRect(6, 6, 50, 3); x.fillRect(6, 12, 34, 3); }, 2);
  s.position.set(0, 26, 1.4); g.add(s); g.userData.upd = t => s.userData.tick(t);
});
def("table", 100, 22, b => {
  b.box("#a9744c", 100, 3, 24, 0, 15, -7); b.box("#8a5a3a", 98, 2, 22, 0, 13, -7); b.box("#a3162f", 92, 0.6, 14, 0, 18, -7); b.box("#f6d365", 100, 0.8, 0.8, 0, 18, 5); b.box("#f6d365", 100, 0.8, 0.8, 0, 18, -19);
  for (const x of [-44, 44]) for (const z of [-14, 0]) b.cyl("#6b4426", 2.2, 13, x, 0, z);
  for (const x of [-30, 0, 30]) { b.box("#e8ecf2", 9, 0.6, 6, x, 18.6, -3); b.box("#2b3345", 9, 6, 0.6, x, 19, -6.2, -0.35, 0, 0); b.box("#fff", 6, 0.2, 8, x + 6, 18.7, -11); }
});
def("chair", 14, 22, b => { b.box("#a3162f", 12, 2.5, 12, 0, 8, 0); b.box("#f6d365", 12.4, 0.5, 12.4, 0, 10.5, 0); b.box("#7a1f2f", 12, 11, 2, 0, 10.5, -5); for (const x of [-5, 5]) for (const z of [-5, 5]) b.box("#3a2616", 1.8, 8, 1.8, x, 0, z); });
def("lantern", 10, 28, b => { b.cyl("#3a2616", 0.9, 20, 0, 0, 0); b.cyl("#f6d365", 3.2, 1, 0, 19.5, 0); b.ell("#d6402a", 4.3, 5, 4.3, 0, 23, 0); b.cyl("#f6d365", 3, 1, 0, 27, 0); b.cyl("#f6d365", 0.5, 4, 0, 15, 0); });
/* —— 噴泉 —— */
const fountainFn = n => (b, gl, g) => {
  const R = 10 + n * 6; b.cyl("#8f98a6", R, 5, 0, 0, 0); b.cyl("#c8d0dc", R + 1, 1.5, 0, 5, 0); b.cyl("#5fb8e8", R - 1.5, 0.6, 0, 5.3, 0);
  let y = 6; for (let i = 1; i <= n; i++) { const r = R * (1 - i * 0.3); b.cyl("#c8d0dc", 2.4, 7, 0, y, 0); y += 7; b.tcyl("#8f98a6", r, r * 0.6, 3.5, 0, y, 0); b.cyl("#5fb8e8", r * 0.8, 0.6, 0, y + 3.5, 0); y += 4; }
  if (n >= 3) b.ball("#f6d365", 3, 0, y + 3, 0);
  const ds = []; for (let k = 0; k < 8; k++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.9, 6, 5), new THREE.MeshBasicMaterial({ color: "#cdeefc" })); g.add(d); ds.push(d); }
  g.userData.upd = t => ds.forEach((d, k) => { const p = ((t / 110) + k * 1.8) % 14, a = k * 1.3; d.position.set(Math.cos(a) * p * 0.55, y + 7 - (p - 7) * (p - 7) * 0.14 + (n < 3 ? 0 : 3), Math.sin(a) * p * 0.55); });
};
for (const n of [1, 2, 3]) def("fountain" + n, 20 + n * 12, 14 + n * 9, fountainFn(n));
/* —— 中式涼亭、兒童遊樂區（模型在 houses.js）—— */
def("pavilion", 56, 72, pavilionFn);
def("playground", 84, 40, playgroundFn);
/* —— 房子外觀裝潢 —— */
def("planter", 28, 18, b => {
  b.box("#c0703a", 26, 7, 10, 0, 0, 0); b.box("#e0914f", 27, 1.2, 11, 0, 6.8, 0); b.box("#3fae4a", 24, 2, 8, 0, 7.8, 0);
  [["#ff6fa5", -10], ["#ffd24a", -5], ["#ff8a5c", 0], ["#c77dff", 5], ["#ff6fa5", 10]].forEach(([c, x], i) => { b.cyl("#3fae4a", 0.5, 4, x, 9.8, 0); b.ball(c, 2.3, x, 14.4 + (i % 2), 0); b.ball("#fff3b0", 0.9, x, 15, 1.6); });
});
def("awning", 46, 28, b => {
  for (const x of [-21, 21]) b.box("#8a5a3a", 2, 22, 2, x, 0, 6);
  for (let i = 0; i < 6; i++) { b.box(i % 2 ? "#ffffff" : "#ff5a7a", 7.6, 1.2, 14, -19 + i * 7.6, 25, 1, 0.4, 0, 0); b.ball(i % 2 ? "#ffffff" : "#ff5a7a", 3.6, -19 + i * 7.6, 20.5, 7.5); }
});
def("arch", 52, 46, b => {
  for (const x of [-24, 24]) b.box("#8a5a3a", 4, 30, 4, x, 0, 0);
  for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10, x = -Math.cos(a) * 23, y = 30 + Math.sin(a) * 13; b.ball("#3fae4a", 3.3, x, y, 0); if (i % 2 === 0) b.ball(["#ff6fa5", "#ffd24a", "#c77dff"][(i / 2) % 3], 2, x, y + 1.8, 1.4); }
  for (const y of [8, 16, 24]) for (const x of [-24, 24]) { b.ball("#3fae4a", 2.7, x, y, 0); b.ball(x < 0 ? "#ff6fa5" : "#ffd24a", 1.5, x, y + 1, 1.8); }
});
def("hedge", 22, 20, b => { b.box("#6b4a2a", 8, 4, 6, 0, 0, 0); b.ball("#2f9e4f", 6, -5, 8, 0); b.ball("#3fbf5f", 6, 5, 8, 0); b.ball("#3fbf5f", 7, 0, 11, 0); [[-5, 11, "#ff6fa5"], [3, 15, "#ffd24a"], [6, 10, "#ff6fa5"], [0, 10, "#fff"]].forEach(([x, y, c]) => b.ball(c, 1.4, x, y, 5.2)); });
def("flagpole", 18, 58, (b, gl, g) => {
  b.cyl("#a8801f", 4, 2, 0, 0, 0); b.cyl("#c8d0dc", 0.9, 50, 0, 2, 0); b.ball("#ffd24a", 2.2, 0, 53, 0);
  const fl = mesh3(k => { k.box("#e8456b", 12, 7, 0.5, 6, 0, 0); k.ball("#ffd24a", 1.6, 7, 3.5, 0.4); }); fl.position.set(0.9, 44, 0); g.add(fl); g.userData.upd = t => { fl.rotation.y = Math.sin(t / 250) * 0.3; };
});
const bulbsModel = (w, wh) => ({
  w, h: wh + 6, mk: mk3((b) => {
    const n = Math.max(6, Math.round(w / 9)), cl = ["#ff5a7a", "#ffd24a", "#5fd3ff", "#7be37b"];
    for (let i = 0; i <= n; i++) { const x = -w / 2 + 2 + i * (w - 4) / n, y = wh - 5 - Math.sin(Math.PI * ((i % 4) / 4)) * 3; b.ball(cl[i % 4], 1.9, x, y, 1); }
    b.box("#333", w - 2, 0.4, 0.4, 0, wh - 3, 0.6);
  })
});
/* —— 車子（車頭朝 +x）—— */
const CAR_SPEC = {
  car_hatch: { len: 34, wid: 17, wr: 3.5, bh: 6, ch: 5.5, cl: 17, cx: -2, col: "#3a7bd5", gl: "#bfe6fb" },
  car_sedan: { len: 42, wid: 18, wr: 3.6, bh: 6, ch: 5.5, cl: 22, cx: -3, col: "#aeb6c4", gl: "#bfe6fb" },
  car_pickup: { len: 46, wid: 19, wr: 4, bh: 7, ch: 6, cl: 14, cx: 7, col: "#c0562b", gl: "#bfe6fb", bed: 1 },
  car_van: { len: 48, wid: 20, wr: 3.6, bh: 9, ch: 8, cl: 38, cx: -2, col: "#2d8f6f", gl: "#bfe6fb" },
  car_jeep: { len: 40, wid: 18, wr: 4.2, bh: 7, ch: 6, cl: 20, cx: 0, col: "#4f7a3a", gl: "#bfe6fb", jeep: 1 },
  car_suv: { len: 44, wid: 19, wr: 4, bh: 10, ch: 7, cl: 30, cx: -2, col: "#222b3a", gl: "#9fc6e0" },
  car_conv: { len: 42, wid: 18, wr: 3.4, bh: 6, ch: 0, cl: 0, cx: 0, col: "#1fb3a6", gl: "#bfe6fb", open: 1 },
  car_retro: { len: 42, wid: 18, wr: 4, bh: 7, ch: 6, cl: 16, cx: -2, col: "#2b6a4f", gl: "#d9ecf5", retro: 1 },
  car_sport: { len: 44, wid: 18, wr: 3.2, bh: 5, ch: 4.5, cl: 18, cx: -3, col: "#d6232a", gl: "#bfe6fb", wing: 1 },
  car_ev: { len: 46, wid: 18, wr: 3.4, bh: 5.5, ch: 5, cl: 24, cx: -2, col: "#e8f2ff", gl: "#2a3a58", glow: 1 },
  car_monster: { len: 44, wid: 22, wr: 9, bh: 8, ch: 6, cl: 14, cx: 4, col: "#e0902a", gl: "#bfe6fb", lift: 6 },
  car_limo: { len: 58, wid: 18, wr: 3.6, bh: 7, ch: 5.5, cl: 36, cx: -4, col: "#f4f4f6", gl: "#9fc6e0", stripe: 1 },
  car_super: { len: 46, wid: 19, wr: 3.2, bh: 4.6, ch: 4, cl: 16, cx: 3, col: "#e9b730", gl: "#1b2430", wing: 1 }
};
for (const [id, s] of Object.entries(CAR_SPEC)) {
  const y0 = s.wr * 0.7 + (s.lift || 0), L2 = s.len / 2, W2 = s.wid / 2;
  def(id, s.len, Math.round(y0 + s.bh + s.ch + 3), (b, gl) => {
    b.box(s.col, s.len, s.bh, s.wid, 0, y0, 0);
    if (!s.open) {
      gl.box(s.gl, s.cl, s.ch, s.wid * 0.9, s.cx, y0 + s.bh, 0); b.box(s.col, s.cl + 1, 1.4, s.wid * 0.94, s.cx, y0 + s.bh + s.ch, 0);
      if (!s.jeep) for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(s.col, 1.2, s.ch, 1.2, s.cx + sx * s.cl / 2, y0 + s.bh, sz * s.wid * 0.44);
    } else { b.box("#3a2616", 4, 5, s.wid * 0.7, -4, y0 + s.bh, 0); b.box("#3a2616", 4, 5, s.wid * 0.7, 6, y0 + s.bh, 0); gl.box(s.gl, 1, 5, s.wid * 0.8, 10, y0 + s.bh, 0, 0, 0, -0.4); }
    if (s.jeep) { for (const z of [-7, 7]) b.box("#222", 1.2, 9, 1.2, 0, y0 + s.bh, z); b.box("#222", 1.2, 1.2, 16, 0, y0 + s.bh + 9, 0); }
    if (s.bed) { for (const z of [-W2 + 0.6, W2 - 0.6]) b.box(s.col, 18, 3, 1.2, -14, y0 + s.bh, z); b.box(s.col, 1.2, 3, s.wid, -L2 + 0.6, y0 + s.bh, 0); }
    if (s.wing) { b.box(s.col, 3.5, 1, s.wid * 0.9, -L2 + 1, y0 + s.bh + 4.5, 0); for (const z of [-5, 5]) b.box("#222", 1, 4.5, 1, -L2 + 1, y0 + s.bh, z); }
    if (s.retro) for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.ell("#1f4d38", 6, 3.4, 3, sx * L2 * 0.6, y0 + 1.5, sz * (W2 - 0.5));
    if (s.glow) for (const z of [-W2 - 0.2, W2 + 0.2]) b.box("#7fd3ff", s.len * 0.8, 0.9, 0.5, 0, y0 + 2.2, z);
    if (s.stripe) b.box("#f6d365", s.len + 0.2, 0.8, s.wid + 0.2, 0, y0 + s.bh * 0.55, 0);
    for (const z of [-W2 * 0.55, W2 * 0.55]) { b.box("#ffe58a", 1.2, 2.2, 3.4, L2, y0 + s.bh * 0.4, z); b.box("#d33", 1.2, 2.2, 3.4, -L2, y0 + s.bh * 0.4, z); }
    for (const x of [L2 * 0.62, -L2 * 0.62]) { wheel(b, x, s.wr, W2 - 1, s.wr, 1); wheel(b, x, s.wr, -(W2 - 1), s.wr, -1); }
  });
}
def("car_bike", 26, 14, b => {
  for (const x of [-8, 8]) b.tor("#222", 4.4, 0.7, x, 5, 0); b.box("#e44", 14, 0.9, 0.9, 0, 7, 0, 0, 0, 0.1); b.box("#e44", 0.9, 8, 0.9, -2, 4, 0, 0, 0, 0.1); b.box("#e44", 0.9, 7, 0.9, 8, 4, 0, 0, 0, -0.25);
  b.box("#222", 1, 1, 7, 9.5, 10.5, 0); b.box("#222", 5, 1, 2.4, -3, 10.2, 0);
});
def("car_scooter", 22, 18, b => {
  for (const x of [-7, 7]) { b.geo(UC, WHL, x, 3.5, 0, 3.5, 3, 3.5, Math.PI / 2, 0, 0); b.geo(UC, "#aab3bf", x, 3.5, 1.6, 1.8, 0.6, 1.8, Math.PI / 2, 0, 0); }
  b.box("#e8456b", 14, 3, 6, 0, 5, 0); b.box("#e8456b", 4, 8, 5, 7.5, 5, 0, 0, 0, -0.25); b.box("#222", 1, 1, 8, 9, 13.2, 0); b.box("#222", 8, 2, 5, -3, 8, 0); b.ball("#ffe58a", 1.3, 10.5, 11, 0); b.box("#d33", 1.2, 2, 3, -7.5, 6, 0);
});
def("car_heli", 50, 30, (b, gl, g) => {
  b.ell("#c33", 12, 7, 6, 0, 13, 0); b.box("#f6d365", 24, 0.8, 11.6, 0, 12.5, 0); gl.ell("#9fc6e0", 6.5, 5, 5, 8, 14.5, 0); b.box("#c33", 22, 2.6, 2.6, -18, 12, 0); b.box("#e44", 2, 9, 1, -28, 12, 0); b.cyl("#555", 0.8, 5, 0, 19, 0);
  for (const z of [-5, 5]) { b.box("#333", 24, 1, 1, 0, 1, z); for (const x of [-6, 7]) b.box("#333", 1, 7, 1, x, 1, z); }
  const rt = mesh3(k => { k.box("#2a2f3c", 42, 0.6, 2.4, 0, 0, 0); k.box("#2a2f3c", 2.4, 0.6, 42, 0, 0, 0); }); rt.position.set(0, 24, 0); g.add(rt); g.userData.upd = t => { rt.rotation.y = t / 45; };
});
// 貓咪開車時的座位：sx＝座位離車中心的前後位置，top＝座位高度，k＝貓咪縮小比例
const RIDE = { car_bike: { sx: -2, top: 10.6, k: 0.5 }, car_scooter: { sx: -3, top: 10, k: 0.46 }, car_heli: { sx: 5, top: 13, k: 0.4 } };
for (const [id, s] of Object.entries(CAR_SPEC)) { const y0 = s.wr * 0.7 + (s.lift || 0); RIDE[id] = s.open ? { sx: 3, top: y0 + s.bh + 4, k: 0.55 } : { sx: s.cx + s.cl * 0.2, top: y0 + 3.2, k: s.jeep ? 0.36 : s.bh >= 9 ? 0.32 : 0.3 }; }

/* ───────── 開車：自動繞路＋卡住脫困（家園與住宅區共用）─────────
   blk(x, y)＝車子在這個位置會不會撞到東西。 */
const RC = 9;   // 尋路格子大小
// 回傳 0＝空曠、1＝貼著障礙物、2＝撞到
const carCell = (x, y, blk) => blk(x, y) ? 2 : blk(x + 6, y) || blk(x - 6, y) || blk(x, y + 6) || blk(x, y - 6) ? 1 : 0;
const carClear = (ax, ay, bx, by, blk) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 4); for (let i = 1; i <= n; i++) if (carCell(ax + (bx - ax) * i / n, ay + (by - ay) * i / n, blk)) return false; return true; };
export function carRoute(sx, sy, tx, ty, blk) {
  const memo = new Map(), key = (i, j) => (i + 50000) * 100000 + j + 50000;
  const state = (i, j) => { const k = key(i, j); let v = memo.get(k); if (v === undefined) memo.set(k, v = carCell(i * RC, j * RC, blk)); return v; };
  let si = Math.round(sx / RC), sj = Math.round(sy / RC);
  // 起點卡在障礙物裡：先找最近的空位開出去
  if (state(si, sj) === 2) {
    let found = null, fd = Infinity;
    for (let r = 1; r <= 14 && !found; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
      const d = Math.hypot(di, dj);
      if (Math.max(Math.abs(di), Math.abs(dj)) === r && d < fd && state(si + di, sj + dj) !== 2) { fd = d; found = [si + di, sj + dj]; }
    }
    if (found) [si, sj] = found;
  }
  const h = (i, j) => Math.hypot(i * RC - tx, j * RC - ty) / RC;
  const heap = [], push = n => { let c = heap.push(n) - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p].f <= n.f) break; heap[c] = heap[p]; c = p; } heap[c] = n; };
  const pop = () => { const top = heap[0], n = heap.pop(); if (heap.length) { let c = 0; for (;;) { let m = c * 2 + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1].f < heap[m].f) m++; if (heap[m].f >= n.f) break; heap[c] = heap[m]; c = m; } heap[c] = n; } return top; };
  const start = { i: si, j: sj, g: 0, f: h(si, sj), p: null }, cost = new Map([[key(si, sj), 0]]);
  let best = start, bh = h(si, sj);
  push(start);
  for (let count = 0; heap.length && count < 30000; count++) {
    const n = pop();
    if (n.g > cost.get(key(n.i, n.j))) continue;
    const d = h(n.i, n.j);
    if (d < bh) { bh = d; best = n; }
    if (d < 0.75) break;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const i = n.i + di, j = n.j + dj, s = state(i, j);
      if (s === 2 || (di && dj && (state(i, n.j) === 2 || state(n.i, j) === 2))) continue;
      const g = n.g + Math.hypot(di, dj) * (s ? 2.5 : 1), k = key(i, j);   // 盡量走路中間
      if (g < (cost.get(k) ?? Infinity)) { cost.set(k, g); push({ i, j, g, f: g + h(i, j), p: n }); }
    }
  }
  const pts = []; for (let n = best; n; n = n.p) pts.push({ x: n.i * RC, y: n.j * RC });
  pts.reverse();
  if (carCell(tx, ty, blk) !== 2 && bh < 1.5) pts.push({ x: tx, y: ty });
  // 能直線通過的點合併起來
  const out = [pts[0]]; let a = 0;
  while (a < pts.length - 1) { let b = pts.length - 1; while (b > a + 1 && !carClear(pts[a].x, pts[a].y, pts[b].x, pts[b].y, blk)) b--; out.push(pts[b]); a = b; }
  return out;
}
// 每一格更新車子的方向、速度與位置（D＝駕駛狀態，sp＝車速與轉向）
export function driveCar(D, dt, sp, heli, blk) {
  const maxV = sp.v, plan = () => { D.path = heli ? [D.target] : carRoute(D.x, D.y, D.target.x, D.target.y, blk); D.best = Infinity; D.stuck = 0; };
  const stop = () => { D.target = D.routed = D.path = D.wp = null; };
  if (D.target !== D.routed) { D.routed = D.target; D.tries = 0; D.back = 0; D.path = D.wp = null; if (D.target) plan(); }
  // 倒車脫困
  if (D.target && D.back > 0) {
    D.back -= dt; D.v = 0; D.h += D.turn * dt;
    const bx = D.x - Math.sin(D.h) * 45 * dt, by = D.y - Math.cos(D.h) * 45 * dt;
    if (!blk(bx, by)) { D.x = bx; D.y = by; }
    if (D.back <= 0) plan();
    return;
  }
  let want = 0;
  if (D.target) {
    const P = D.path;
    while (P.length > 1 && (Math.hypot(P[0].x - D.x, P[0].y - D.y) < 8 || carClear(D.x, D.y, P[1].x, P[1].y, blk))) { P.shift(); D.best = Infinity; }
    const p = D.wp = P[0], last = P.length === 1, dx = p.x - D.x, dy = p.y - D.y, dist = Math.hypot(dx, dy);
    if (last && dist < 6) stop();
    else {
      let da = Math.atan2(dx, dy) - D.h; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      const ad = Math.abs(da), rate = ad > 0.5 ? sp.t : sp.t * (0.35 + 0.65 * Math.min(1, D.v / maxV));
      D.h += Math.sign(da) * Math.min(ad, rate * dt);
      want = ad > 1.2 ? 0 : ad > 0.5 ? maxV * 0.22 : maxV;            // 大轉彎先原地轉向，才不會撞牆角
      if (dist < 40) want = Math.min(want, Math.max(25, dist * (last ? 1.6 : 2.6)));
      // 太久沒有靠近下一個點＝卡住了
      if (!heli && ad <= 1.2) { if (dist < D.best - 2) { D.best = dist; D.stuck = 0; } else D.stuck += dt; }
    }
  }
  if (heli) { const up = D.target || D.v > 8; D.lift += ((up ? 22 : 0) - D.lift) * Math.min(1, dt * 3); if (D.lift < 10) want = 0; }
  D.v += Math.max(-320 * dt, Math.min(160 * dt, want - D.v));
  if (D.v > 0.5) {
    const nx = D.x + Math.sin(D.h) * D.v * dt, ny = D.y + Math.cos(D.h) * D.v * dt;
    if (!blk(nx, ny) || (!heli && D.target && blk(D.x, D.y))) { D.x = nx; D.y = ny; }   // 已經卡在裡面時允許開出來
    else if (!blk(nx, D.y)) { D.x = nx; D.v *= 0.7; }
    else if (!blk(D.x, ny)) { D.y = ny; D.v *= 0.7; }
    else { D.v = 0; D.stuck += 1; }
  }
  if (D.target && !heli && D.stuck > 0.9) {
    if (++D.tries > 4) stop();                                          // 真的到不了就停車
    else { D.back = 0.45; D.turn = D.tries % 2 ? 1.6 : -1.6; D.stuck = 0; }
  }
}

/* ───────── Q 版 3D 貓咪（圓臉、立體嘴套、大眼睛、永遠微笑）───────── */
const CS = new THREE.SphereGeometry(1, 96, 72), CS2 = new THREE.SphereGeometry(1, 36, 26);   // 高細緻球：花紋直接畫在毛皮上
function paint(b, fn, x, y, z, sx, sy, sz, geo = CS) {
  const P = geo.attributes.position, N = geo.attributes.normal;
  for (let k = 0; k < P.count; k++) {
    const u = P.getX(k), v = P.getY(k), w = P.getZ(k), cl = C(fn(u * sx, v * sy, w * sz));
    b.v.push(x + u * sx, y + v * sy, z + w * sz);
    const nx = N.getX(k) / sx, ny = N.getY(k) / sy, nz = N.getZ(k) / sz, l = Math.hypot(nx, ny, nz) || 1;
    b.n.push(nx / l, ny / l, nz / l); b.c.push(cl.r, cl.g, cl.b);
  }
  const ix = geo.index; for (let k = 0; k < ix.count; k++) b.i.push(ix.getX(k) + b.o); b.o += P.count;
}
const hex2 = c => { if (c[0] === "#") { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; } return c.match(/\d+/g).map(Number); };
const mixC = (a, b, k) => { const A = hex2(a), B = hex2(b); return "#" + A.map((v, i) => Math.round(v * (1 - k) + B[i] * k).toString(16).padStart(2, "0")).join(""); };
// 點到折線的距離（畫虎斑紋用）
const segD = (x, y, pts) => { let d = 99; for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1); d = Math.min(d, Math.hypot(x - ax - dx * t, y - ay - dy * t)); } return d; };

export function buildCat(L) {
  const id = BREEDS[L.skin.breed] ? L.skin.breed : "tabby", Bk = BREEDS[id], pat = Bk.pat, bald = pat === "bald", calico = pat === "calico";
  const fur = vivid(L.fur?.color || L.skin.color || "#f3dcb4");
  const body = bald ? "#f6bfae" : calico ? mixC(fur, "#ffffff", 0.82) : fur;
  const soft = mixC(body, "#ffffff", 0.78), pt = pat === "points" ? "#6f4e3e" : pat === "soft" ? "#a28b80" : null;
  const sc = mixC(body, "#2a1a14", Bk.strong ? 0.55 : 0.36);      // 花紋深色
  const paw = pt || (calico || bald ? body : soft), ORG = "#f59b3c", BLK = "#4a4450", LINE = pat === "points" ? "#f3ddd2" : "#6b3a3a";
  const o = L.outfit, c1 = vivid(o.color), c2 = vivid(o.color2), hc = L.hair ? vivid(L.hair.color) : null, st = L.hair?.style, acc = L.acc?.kind;
  const root = new THREE.Group(), rig = new THREE.Group(); root.add(rig); root.scale.setScalar(0.92);
  const part = (parent, x, y, z, fn) => { const gr = new THREE.Group(); gr.position.set(x, y, z); gr.add(mesh3(fn)); parent.add(gr); return gr; };
  const hx = (Bk.rx || 11.8) * 0.91, hy = (Bk.ry || 10) * 0.9, hz = 8.6;
  // 頭部表面在 (x, y) 的最前方深度，五官都貼著這個面放
  const front = (x, y) => hz * Math.sqrt(Math.max(0.05, 1 - (x / hx) ** 2 - (y / hy) ** 2));

  /* 身體＋衣服 */
  part(rig, 0, 0, 0, b => {
    b.ell(c1, 6.6, 6.2, 5.6, 0, 11, 0); b.ell(body, 3.6, 2.6, 3.2, 0, 16, 2);
    if (o.kind === "hoodie") { b.tor(c2, 4.4, 1.5, 0, 15.8, 0.5, Math.PI / 2); b.ell(c2, 3.8, 1.4, 0.8, 0, 7.8, 5.2); }
    if (o.kind === "shirt") { b.box("#fff", 2.4, 2.4, 0.8, -2, 13, 4.6, 0, 0, 0.7); b.box("#fff", 2.4, 2.4, 0.8, 2, 13, 4.6, 0, 0, -0.7); for (const y of [8, 11]) b.ball("#fff", 0.5, 0, y, 5.7); }
    if (o.kind === "suit") { b.box("#fff", 4.4, 8, 0.8, 0, 8, 5.3); b.box(c2, 1.6, 6, 0.8, 0, 8, 5.7); b.box(shade(c1, 0.8), 1.8, 6, 1, -3.2, 9, 5.2, 0, 0, 0.2); b.box(shade(c1, 0.8), 1.8, 6, 1, 3.2, 9, 5.2, 0, 0, -0.2); }
    if (o.kind === "dress") { b.cone(c1, 8.4, 8, 0, 3.8, 0); b.tor(c2, 7.4, 0.7, 0, 5.2, 0, Math.PI / 2); b.tor(c2, 4, 0.7, 0, 15.5, 0, Math.PI / 2); }
    if (o.kind === "hanbok") { b.cone(c1, 8.6, 8.4, 0, 3.6, 0); b.box(c2, 1.6, 7, 0, 7, 5.6, 0, 0); b.box("#fff", 8, 1, 0.8, 0, 11.6, 5.4); }
    if (o.kind === "lab") { b.cone(c1, 7.6, 7, 0, 4, 0); b.box(c2, 2, 5, 0.8, -2.8, 10, 5.2, 0, 0, 0.5); b.box(c2, 2, 5, 0.8, 2.8, 10, 5.2, 0, 0, -0.5); }
    if (o.kind === "robe") { b.box(c2, 3, 11, 1, -4.2, 5, 5); b.box(c2, 3, 11, 1, 4.2, 5, 5); b.cone(c1, 8, 6, 0, 4, 0); }
    if (acc === "badge") b.ball("#ffd24a", 1.3, -3.4, 11.6, 5.6);
    // 胸前蓬蓬毛（長毛貓）
    if (Bk.ruff) for (const [x, y, r] of [[-4.6, 13.2, 2.4], [-2.4, 12.2, 2.6], [0, 11.6, 2.8], [2.4, 12.2, 2.6], [4.6, 13.2, 2.4]]) b.ell(soft, r, r * 1.15, 1.8, x, y, 5);
  });

  /* 手腳：圓圓的肉掌＋趾縫 */
  const toes = (b, x, y, z) => { for (const d of [-0.8, 0.8]) b.box(LINE, 0.22, 1.3, 0.3, x + d, y - 0.9, z); };
  const mkLeg = x => part(rig, x, 6.5, 0, b => { b.cyl(o.kind === "dress" ? body : pt || body, 2.7, 5.5, 0, -5.5, 0); b.ell(paw, 3, 2.2, 3.5, 0, -5, 0.9); toes(b, 0, -5, 4.2); });
  const legL = mkLeg(-3.3), legR = mkLeg(3.3);
  const mkArm = x => part(rig, x, 15, 0, b => { const s = Math.sign(x); b.ell(c1, 2.3, 4, 2.3, s * 0.5, -3, 0); b.ell(paw, 2.3, 2.1, 2.4, s * 0.7, -6.6, 0.5); toes(b, s * 0.7, -6.6, 2.75); });
  const armL = mkArm(-6.6), armR = mkArm(6.6);

  /* 尾巴：彎彎翹起，長毛貓蓬蓬的 */
  const thick = Bk.fluffy ? 3.1 : bald || Bk.slim ? 1.3 : 2.1;
  const tail = part(rig, 0, 7, -5, b => {
    for (let i = 0; i <= 16; i++) {
      const k = i / 16, y = 11 * k, z = -4.6 * Math.sin(k * 2.5), x = 2.2 * k * k;
      const ring = (pat === "stripe" || pat === "spots" || calico) && i % 4 >= 2;
      const col = calico ? (i > 11 ? BLK : ring ? body : ORG) : pt ? pt : i >= 15 && pat === "stripe" ? sc : ring ? sc : body;
      b.ball(col, thick * (Bk.fluffy ? 0.75 + 0.45 * Math.sin(k * 2.6) : 1 - k * 0.2), x, y, z);
    }
  });

  // 發光的翅膀（跟進任務獎勵）：背後兩片會拍動的羽翼
  let wingL = null, wingR = null;
  if (L.wings) {
    const wm = new THREE.MeshBasicMaterial({ vertexColors: true });
    const mkW = s => {
      const gr = new THREE.Group(); gr.position.set(s * 3, 14, -4.8);
      const b = new Bld();
      b.ell("#fff3b0", 6.5, 10.5, 0.5, s * 9, 4, -0.4, 0, 0, -s * 0.5);
      for (let i = 0; i < 3; i++) b.ell("#ffffff", 2.3, 8 - i * 1.4, 0.7, s * (6 + i * 3.4), 3 - i * 2.4, 0, 0, 0, -s * (0.55 + i * 0.28));
      gr.add(b.mesh(wm, false)); rig.add(gr); return gr;
    };
    wingL = mkW(-1); wingR = mkW(1);
  }

  /* 毛皮花紋：依頭上的位置決定顏色（x 右、y 上、z 前） */
  const skin = (x, y, z) => {
    const f = z > 0, ax = Math.abs(x);
    if (pat === "stripe" || pat === "spots") {
      // d＝離花紋邊緣的距離（負值在花紋內），邊緣用漸層才不會鋸齒
      let d = 9;
      if (f) d = segD(x, y, [[-3.8, 4.2], [-2.7, 7], [0, 4.9], [2.7, 7], [3.8, 4.2]]) - 0.55;   // 額頭 M 字紋
      if (y > 6) d = Math.min(d, ax - 0.55);
      if (pat === "stripe") {
        if (ax > 6.8) d = Math.min(d, Math.abs(y + 0.6 + (ax - 7) * 0.15) - 0.55, Math.abs(y + 3.4 - (ax - 7) * 0.2) - 0.55);
        if (!f) d = Math.min(d, (0.6 - Math.sin(y * 1.1)) * 1.2);
      } else for (const [px, py, r] of [[6.8, 4.8, 1.3], [8.9, 1, 1.2], [8.4, -3, 1.1], [4.8, 7.2, 0.9]]) d = Math.min(d, Math.hypot(ax - px, y - py) - r);
      const k = clamp(0.5 - d / 0.8, 0, 1);
      return k > 0 ? mixC(body, sc, k) : body;
    }
    if (calico) {
      const a = Math.min(-2 - (x + Math.sin(y * 0.45) * 0.9), y + 2.5), k = Math.min(x - Math.sin(y * 0.5) * 0.9 - 3, y + 0.5);
      if (a > -0.5) return mixC(body, ORG, clamp(a + 0.5, 0, 1));
      if (k > -0.5) return mixC(body, BLK, clamp(k + 0.5, 0, 1));
    }
    if (pat === "points" && f) {
      const d = Math.hypot(x / 7.4, (y + 2.4) / 6.2);
      if (d < 1.15) return mixC(pt, body, clamp((d - 0.55) / 0.6, 0, 1));
    }
    if (pat === "soft") { const k = f ? clamp((6.5 - y) * 0.55 - ax + 0.5, 0, 1) : 0; return mixC(y > -6 ? pt : body, "#fffaf4", k); }
    if (bald && f && ax < 3.4 && (Math.abs(y - 5.6 - 0.1 * (9 - x * x) * 0.3) < 0.22 || (ax < 2.6 && Math.abs(y - 7) < 0.22))) return "#d9948a";
    return body;
  };

  const head = new THREE.Group(); head.position.set(0, 19.8, 0.5); rig.add(head);
  head.add(mesh3(b => {
    paint(b, skin, 0, 0, 0, hx, hy, hz);
    // 鼓鼓的臉頰
    for (const s of [-1, 1]) paint(b, (x, y, z) => skin(x + s * 5.4, y - 3, z + 1.4), s * 5.4, -3, 1.4, hx * 0.47, 4.4, 5.5, CS2);
    // 長毛貓的臉頰毛
    if (Bk.fluffy) for (const s of [-1, 1]) for (const [dy, len, a] of [[-1.6, 4.2, 1.75], [-3.8, 5, 2.05], [-5.8, 3.8, 2.4]]) b.cone(pat === "soft" ? soft : body, 2, len, s * (hx - 1), dy - len / 2, 0.8, 0, 0, -s * a);

    /* 耳朵：扁扁的三角耳、圓耳尖、粉紅耳內、耳毛 */
    for (const s of [-1, 1]) {
      const ec = calico ? (s < 0 ? ORG : BLK) : pt || body, pink = bald ? "#f4929f" : "#ffabba";
      if (Bk.fold) {   // 折耳：往前蓋下來的小耳朵
        b.ell(ec, 3.9, 2.3, 2.9, s * 6.4, hy - 1.1, 1.8, 0.55, 0, -s * 0.55);
        b.ell(mixC(ec, "#2a1a14", 0.22), 2.9, 0.5, 2, s * 6.6, hy - 1.9, 3.6, 0.55, 0, -s * 0.55);
        continue;
      }
      const eh = Bk.bigEar ? 11.6 : Bk.smallEar ? 6.8 : 8.6, er = Bk.bigEar ? 4.9 : Bk.smallEar ? 3.8 : 4.4, lean = s * (Bk.smallEar ? 0.5 : 0.36);
      const dx = Math.sin(lean), dy = Math.cos(lean), bx = s * 6.2, by = hy - 2.6;
      b.geo(UK, ec, bx + dx * eh / 2, by + dy * eh / 2, -0.2, er, eh, er * 0.55, 0, 0, -lean);
      b.geo(UK, pink, bx + dx * eh * 0.4, by + dy * eh * 0.4, 1.2, er * 0.64, eh * 0.66, er * 0.3, 0, 0, -lean);
      if (!bald) for (const [k, h] of [[-0.6, 2.2], [0.6, 2.7]]) b.cone(mixC(pink, soft, 0.6), 0.55, h, s * 5.8 + k * s, hy - 2, 2.3, 0, 0, -lean - s * k * 0.25);
      if (Bk.tuft) for (const k of [-0.22, 0.22]) b.cone("#3a2a24", 0.45, 3.4, bx + dx * (eh - 0.8), by + dy * (eh - 0.8), -0.2, 0, 0, -lean + k);
    }

    /* 立體嘴套＋下巴 */
    const mz = pat === "points" ? pt : bald ? "#fbd2c6" : soft;
    for (const s of [-1, 1]) b.ell(mz, 2.8, 2.3, 2.3, s * 2, -3.9, 6.7);
    b.ell(mz, 2.6, 1.7, 1.9, 0, -6.2, 5.9);
    // 粉鼻子
    b.ell("#ff7f98", 1.35, 0.9, 0.8, 0, -2.5, 9);
    b.ell("#ffc2cd", 0.45, 0.25, 0.2, -0.45, -2.15, 9.75);
    // 張開的小嘴＋舌頭
    b.ell("#8c2f47", 1.5, 1.35, 0.8, 0, -5.8, 7.6);
    b.ell("#ff8fa3", 1.05, 0.75, 0.6, 0, -6.35, 8.05);
    // ω 微笑線（兩段往下彎的弧，嘴角上翹）
    b.box(LINE, 0.3, 1.2, 0.3, 0, -4.4, 8.9);
    for (const s of [-1, 1]) b.tor(LINE, 1.55, 0.24, s * 1.55, -3.8, 9.05, 0, s * 0.12, Math.PI * 1.08, Math.PI * 0.9);
    // 鬍鬚點與鬍鬚
    if (!bald) for (const s of [-1, 1]) {
      for (const [x, y] of [[2.9, -3.5], [3.6, -4.4]]) b.ball(LINE, 0.24, s * x, y, 8.6);
      for (const k of [-1, 0, 1]) b.box("#fbf4ec", 8, 0.18, 0.18, s * 8.4, -4.2 + k * 1.3, 7.3 - Math.abs(k) * 0.2, 0, s * 0.3, s * k * 0.16);
    }
    // 腮紅
    for (const s of [-1, 1]) b.ell("#ff8aa8", 1.6, 0.85, 0.45, s * 7.1, -1.9, front(7.1, -1.9) + 0.15, 0, s * 0.65, 0);

    /* 髮型 */
    if (hc) {
      if (st === "short") { b.ell(hc, hx * 0.56, 2.3, 4.8, 0, hy * 0.9, 1); b.ell(hc, 2.6, 2, 2.4, -3.4, hy * 0.86, 3.6); }
      else if (st === "bob" || st === "long") { b.ell(hc, hx * 1.08, hy * 0.95, 4.8, 0, 0.5, -3.2); b.ell(hc, hx * 0.7, 2.6, 5.6, 0, hy * 0.9, 1); if (st === "long") b.ell(hc, hx * 0.98, 9, 3.6, 0, -9, -4.8); }
      else if (st === "spiky") [-4, -1.5, 1.5, 4].forEach(x => b.cone(hc, 2, 7, x, hy * 0.86, 1.4, 0.15, 0, -x * 0.1));
      else if (st === "curly") [[-4, 0], [4, 0], [0, 1.2], [-2, 2.4], [2.4, 2.2]].forEach(([x, y]) => b.ball(hc, 3.2, x, hy * 0.86 + y, 1.4));
      else if (st === "bun") { b.ell(hc, hx * 0.54, 2.3, 4.8, 0, hy * 0.9, 1); b.ball(hc, 3.6, 0, hy + 3.4, -0.5); }
      else if (st === "mohawk") for (let i = 0; i < 4; i++) b.cone(hc, 1.4, 6 - i * 0.6, 0, hy * 0.84 + (i === 3 ? -1 : 0), 4 - i * 2.2, 0.25 * (i - 1.5), 0, 0);
    }
    /* 配飾 */
    if (acc === "glasses") { for (const s of [-1, 1]) b.tor("#3a3a55", 3.5, 0.36, s * 4.6, 1, front(4.6, 1) + 2, 0, s * 0.2, 0); b.box("#3a3a55", 2.4, 0.36, 0.36, 0, 1.3, hz + 1.4); }
    if (acc === "phones") { b.tor("#3a3a55", hx + 0.8, 0.9, 0, 0.5, 0.5, 0, 0, 0, Math.PI); for (const s of [-1, 1]) b.ell("#ff5a7a", 2, 3, 3, s * (hx + 0.6), 0, 0.5); }
    if (acc === "cap") { b.dome("#ff4d6d", hx * 0.92, 0, hy * 0.52, 0.2, 0.8); b.box("#d63354", hx * 0.86, 0.9, 6, 0, hy * 0.54, 7, 0.12, 0, 0); b.ball("#ffd24a", 1.2, 0, hy * 0.52 + hx * 0.92 * 0.8, 0.2); }
    if (acc === "bow") { b.cone("#ff6fb1", 3, 5, 3.6, hy * 0.86, 3, 0, 0, -1.2); b.cone("#ff6fb1", 3, 5, 7, hy * 0.86 + 2.4, 3, 0, 0, 1.9); b.ball("#ff3d94", 1.5, 5.3, hy * 0.86 + 1.4, 3.4); }
    if (acc === "halo") b.tor("#7fe6ff", 6.4, 0.7, 0, hy + 7, 0, Math.PI / 2);
    if (acc === "crown") { b.cyl("#ffd24a", 5.4, 2, 0, hy * 0.86, 0.4); for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; b.cone("#ffd24a", 1.4, 4.4, Math.cos(a) * 4.6, hy * 0.86 + 2, Math.sin(a) * 4.6 + 0.4); } b.ball("#ff4d6d", 1, 0, hy * 0.86 + 1.4, 5.8); }
  }));

  /* 水汪汪大眼睛（眨眼時變成 ^ ^ 笑眼） */
  const ex = 4.6, ey = 0.7, ez = front(ex, ey) - 0.35, eyeLine = pat === "points" ? "#2b1c1c" : "#2b2233";
  const eyes = [-1, 1].map(s => {
    const g = part(head, s * ex, ey, ez, b => {
      b.ell("#2b2233", 2.65, 2.95, 1.2, 0, 0, 0);
      b.ell(Bk.eye, 2.3, 2.6, 1.15, 0, -0.1, 0.35);
      b.ell("#1b1424", 1.6, 2.1, 0.9, 0, 0, 0.85);
      b.ball("#fff", 0.82, -0.75, 0.95, 1.55); b.ball("#fff", 0.4, 0.8, -1, 1.65);
      b.box("#2b2233", 2, 0.45, 0.5, s * 2.4, 1.6, 0.4, 0, 0, s * 0.55);   // 眼尾
    });
    g.rotation.y = s * 0.24; return g;
  });
  const lids = [-1, 1].map(s => { const g = part(head, s * ex, ey - 0.6, ez + 1.1, b => b.tor(eyeLine, 2.3, 0.45, 0, 0, 0, 0, 0, Math.PI * 0.1, Math.PI * 0.8)); g.rotation.y = s * 0.24; g.visible = false; return g; });

  return {
    root, key: [L.skin.id, L.fur?.id, L.hair?.id, L.outfit.id, L.acc?.id, L.wings?.id].join("|"),
    update(t, walk, sit) {
      const s = Math.sin(t / 110), leg = sit ? -Math.PI / 2.1 : walk ? s * 0.9 : 0;
      legL.rotation.x = leg; legR.rotation.x = sit ? leg : -leg; armL.rotation.x = walk ? -s * 0.8 : sit ? Math.sin(t / 90) * 0.12 : 0; armR.rotation.x = walk ? s * 0.8 : sit ? -Math.sin(t / 90) * 0.12 : 0;
      tail.rotation.y = Math.sin(t / 240) * (walk ? 0.5 : 0.3); tail.rotation.x = sit ? -0.5 : 0;
      if (wingL) { const f = 0.35 + Math.sin(t / 150) * 0.3; wingL.rotation.y = -f; wingR.rotation.y = f; }
      rig.position.y = sit ? 4.6 : walk ? Math.abs(s) * 1.1 : Math.sin(t / 500) * 0.3; head.rotation.z = walk ? s * 0.05 : Math.sin(t / 900) * 0.04;
      const blink = t % 3300 < 160; eyes.forEach(e => { e.visible = !blink; }); lids.forEach(e => { e.visible = blink; });
    }
  };
}

/* ───────── 預覽（造型商店、花圃選單、車庫的小圖：用 3D 離屏渲染後貼到 2D 畫布）───────── */
let PV = null;
function pv() {
  if (PV) return PV;
  const cv = document.createElement("canvas"), r = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setClearColor(0x000000, 0);
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight("#ffffff", "#9aa8b8", 1.15)); const dl = new THREE.DirectionalLight("#fff4e0", 1.2); dl.position.set(40, 80, 60); sc.add(dl);
  PV = { r, sc, cam: new THREE.PerspectiveCamera(30, 1, 1, 1000), cv }; return PV;
}
function shot(obj, w, h, d, ty, yaw = 0.5, el = 0.3) {
  const { r, sc, cam, cv } = pv(); r.setPixelRatio(1); r.setSize(Math.round(w * 3), Math.round(h * 3), false); cam.aspect = w / h; cam.updateProjectionMatrix();
  cam.position.set(Math.sin(yaw) * Math.cos(el) * d, ty + Math.sin(el) * d, Math.cos(yaw) * Math.cos(el) * d); cam.lookAt(0, ty, 0);
  sc.add(obj); r.render(sc, cam); sc.remove(obj); return cv;
}
const free3 = o3 => o3.traverse(x => { x.geometry?.dispose?.(); });
const catCache = new Map();

export function drawChar(g, cx, fy, L, t = 0, walk = false, face = 1, sit = false) {
  try {
    const l2 = L.fur ? L : { ...L, fur: { color: L.skin.color } }, key = [l2.skin.id, l2.fur?.id, l2.hair?.id, l2.outfit.id, l2.acc?.id].join("|");
    let rig = catCache.get(key); if (!rig) { if (catCache.size > 60) catCache.clear(); rig = buildCat({ ...l2, wings: null }); catCache.set(key, rig); }   // 預覽的翅膀用 2D 畫，不放進 3D 快取
    rig.update(t, walk, sit); rig.root.rotation.y = 0.45;
    if (L.wings) drawWings(g, cx, fy);                                                                   // 翅膀在貓咪背後
    g.drawImage(shot(rig.root, 40, 44, 78, 15, 0, 0.22), cx - 20, fy - 41, 40, 44);
  } catch (e) { /* 裝置不支援 WebGL 時不畫預覽 */ }
}
function drawWings(g, x, y) {
  const t = Date.now() / 380, flap = Math.sin(t) * 1.4;
  g.save();
  for (const s of [-1, 1]) {
    const cx = x + s * (8 + flap * 0.4), cy = y - 18;
    g.shadowColor = "#fff2a8"; g.shadowBlur = 10 + Math.sin(t * 1.3) * 3;   // 發光
    g.fillStyle = "rgba(255,244,190,.35)";
    g.beginPath(); g.ellipse(cx + s * 3, cy - 2, 9, 13, s * -0.5, 0, Math.PI * 2); g.fill();
    g.shadowBlur = 6; g.fillStyle = "#ffffff";
    for (let i = 0; i < 3; i++) {            // 三片羽毛
      g.beginPath(); g.ellipse(cx + s * (2 + i * 2.6), cy - 6 + i * 4 + flap * 0.3, 3.2, 8 - i * 1.2, s * (-0.7 + i * 0.25), 0, Math.PI * 2); g.fill();
    }
  }
  g.restore();
}
export function drawPlant(g, P, s) { try { const m = plantMesh(P, s); g.drawImage(shot(m, 32, 46, 105, 22, 0.4, 0.25), 0, 0, 32, 46); free3(m); } catch (e) { /* 忽略 */ } }
export function drawCarPreview(g, id, cw, ch) { try { const m = MODEL[id].mk({}, {}); g.drawImage(shot(m, cw, ch, 96, 6, 0.6, 0.3), 0, 0, cw, ch); free3(m); } catch (e) { /* 忽略 */ } }

// 管理員可指定「學習分類」放在地圖上的哪個位置（投影幕在住宅區的公共會議室）
export const SLOTS = [
  { key: "pc", label: "房子・電腦桌", fit: "mp3", minTier: 0 },
  { key: "kitchen", label: "房子・廚房", fit: "nutrition", minTier: 0 },
  { key: "screen", label: "公共會議室・投影幕（住宅區）", fit: "mp3", minTier: 0 },
  { key: "greenhouse", label: "花園・玻璃溫室", fit: "nutrition", minTier: 0 },
  { key: "windmill", label: "花園・風車", fit: "nutrition", minTier: 0 },
  { key: "tv", label: "房子・客廳電視", fit: "mp3", minTier: 3 }
];

/* ───────── 地圖邏輯（牆、物品、尋路、室內判斷、開車碰撞）─────────
   light＝true：只產生物件／圍籬／花圃位置（住宅區用），不建尋路格子 */
export function buildMap(tierIn, carsIn = [], decoIn = 0, light = false) {
  const tier = clamp(tierIn | 0, 0, HOUSE.length - 1), deco = clamp(decoIn | 0, 0, 6), S = HOUSE[tier];
  const hw = HW[tier], hh = HH[tier], hx = Math.round(DOOR_X - hw / 2), hy = HY, wallH = S.eh;
  const walls = [], solids = [], objs = [];
  function seg(x0, y0, x1, y1, fence) {
    const horiz = x1 - x0 >= y1 - y0, len = horiz ? x1 - x0 : y1 - y0, n = Math.max(1, Math.ceil(len / 30));
    for (let i = 0; i < n; i++) {
      const a = len * i / n, b = len * (i + 1) / n;
      const s = horiz ? { x0: x0 + a, x1: x0 + b, y0, y1 } : { x0, x1, y0: y0 + a, y1: y0 + b };
      s.fence = !!fence; s.h = fence ? 9 : wallH; s.horiz = horiz; s.win = !fence && i % 2 === 1;
      s.cx = (s.x0 + s.x1) / 2; s.cy = (s.y0 + s.y1) / 2; walls.push(s);
    }
  }
  const hwall = (y, xa, xb, gaps, fence) => { let a = xa; for (const [g0, g1] of gaps) { if (g0 > a) seg(a, y - 3, g0, y + 3, fence); a = g1; } if (a < xb) seg(a, y - 3, xb, y + 3, fence); };
  const vwall = (x, ya, yb, gaps, fence) => { let a = ya; for (const [g0, g1] of gaps) { if (g0 > a) seg(x - 3, a, x + 3, g0, fence); a = g1; } if (a < yb) seg(x - 3, a, x + 3, yb, fence); };
  hwall(hy, hx, hx + hw, []); hwall(hy + hh, hx, hx + hw, [[DOOR_X - 18, DOOR_X + 18]]); vwall(hx, hy, hy + hh, []); vwall(hx + hw, hy, hy + hh, []);
  vwall(10, 350 + GY, 548 + GY, [], true); vwall(630, 350 + GY, 548 + GY, [], true); hwall(350 + GY, 10, 630, [[296, 344]], true); hwall(548 + GY, 10, 630, [], true);

  const placeOf = (x, y) => (x > hx && x < hx + hw && y > hy && y < hy + hh) ? "house" : null;
  const add = (id, label, x, fy, fp, ex = {}) => {
    const a = ex.art || MODEL[id], ob = { id, label, key: id, fx: x, fy, w: a.w, h: a.h, art: a, fw: fp[0], fh: fp[1], sx: x, sy: fy + 16, ...ex };
    ob.place = placeOf(x, fy); objs.push(ob);
    if (fp[0] > 0) { const rc = [x - fp[0] / 2, fy - fp[1], x + fp[0] / 2, fy + 2]; solids.push(rc); ob.solid = rc; }
    return ob;
  };
  const rnd = Math.round, Y = hy + hh, fy0 = Y + 20;
  // ── 房子裡 ──
  add("pc", "電腦桌", hx + 30, hy + 34, [36, 8], { slot: 1, fit: "mp3", inside: 1, sx: hx + 30, sy: hy + 50 });
  add("notebook", "我的筆記", hx + hw / 2, hy + 28, [18, 8], { link: "notes", inside: 1, sx: hx + hw / 2, sy: hy + 44 });
  add("shelf", "閱讀書櫃", hx + hw - 28, hy + 36, [22, 8], { link: "reading", inside: 1, sx: hx + hw - 28, sy: hy + 52 });
  add("kitchen", "廚房", hx + 22, hy + hh - 18, [30, 10], { slot: 1, fit: "nutrition", inside: 1, sx: hx + 50, sy: hy + hh - 20 });
  let rug = null;
  if (tier >= 2) { add("sofa", "沙發", hx + hw - 40, hy + hh - 16, [34, 10], { decor: 1, inside: 1 }); rug = { x0: rnd(hx + hw / 2 - 46), y0: rnd(hy + hh * 0.5), x1: rnd(hx + hw / 2 + 46), y1: rnd(hy + hh * 0.5 + 44) }; }
  if (tier >= 3) add("tv", "客廳電視", hx + hw - 40, rnd(hy + hh * 0.52), [26, 6], { slot: 1, fit: "mp3", inside: 1, sy: rnd(hy + hh * 0.52) + 14, sx: hx + hw - 40 });
  if (tier >= 4) add("piano", "鋼琴", hx + 70, rnd(hy + hh * 0.55), [34, 8], { decor: 1, inside: 1 });
  if (tier >= 5) add("aquarium", "水族箱", hx + 130, rnd(hy + hh * 0.5), [28, 6], { decor: 1, inside: 1 });
  // ── 前院 ──
  add("mailbox", "信箱", 372, fy0 + 4, [8, 6], { mail: 1, sx: 372, sy: fy0 + 16 });
  if (tier >= 2) { add("lamp", "路燈", 292, fy0, [4, 4], { decor: 1 }); add("lamp", "路燈", 348, fy0, [4, 4], { decor: 1 }); }
  if (S.fountain === 1) add("fountain1", "噴泉", 238, fy0 + 22, [28, 12], { decor: 1 });
  if (S.fountain === 2) add("fountain2", "噴泉", 238, fy0 + 22, [40, 16], { decor: 1 });
  if (S.fountain >= 3) add("fountain3", "噴泉", 238, fy0 + 24, [52, 20], { decor: 1 });
  // 泳池（前院左側）
  let pool = null;
  if (S.pool) {
    pool = S.pool >= 2 ? { x0: 30, y0: Y + 40, x1: 160, y1: Y + 110 } : { x0: 44, y0: Y + 44, x1: 144, y1: Y + 102 };
    solids.push([pool.x0 - 2, pool.y0 - 2, pool.x1 + 2, pool.y1 + 2]);
    add("palm", "棕櫚樹", 176, pool.y0 + 10, [8, 6], { decor: 1 }); add("palm", "棕櫚樹", 22, pool.y0 - 8, [8, 6], { decor: 1 }); add("palm", "棕櫚樹", 22, pool.y1 + 16, [8, 6], { decor: 1 });
  }
  if (pool && S.fountain >= 1) { add("deckchair", "躺椅", 60, pool.y1 + 22, [18, 8], { decor: 1 }); add("deckchair", "躺椅", 100, pool.y1 + 22, [18, 8], { decor: 1 }); }
  if (S.statue) { add("statue", "黃金雕像", 190, Y + 32, [12, 8], { decor: 1 }); add("statue", "黃金雕像", 450, Y + 32, [12, 8], { decor: 1 }); }
  // 中式涼亭、兒童遊樂區（前院右側；模型以中心為原點，所以碰撞區自己登記）
  const extra = [];
  if (S.pavilion) { add("pavilion", "中式涼亭", 430, Y + 78, [0, 0], { decor: 1 }); solids.push([402, Y + 52, 458, Y + 104]); }
  if (S.play) { add("playground", "兒童遊樂區", 542, Y + 76, [0, 0], { decor: 1 }); solids.push([501, Y + 54, 583, Y + 98]); }
  // 停車位：房子右側放得下就放那裡，太大的房子改放前院右下
  const px0 = Math.max(476, hx + hw + 10), sideOk = px0 + 118 <= 630;
  const pad = sideOk ? { x0: px0, y0: 204, x1: px0 + 118, y1: 306, a: 44, b: 86 } : { x0: 488, y0: Y + 106, x1: 606, y1: Y + 190, a: 24, b: 62 };
  const SPOTS = [{ x: Math.round((pad.x0 + pad.x1) / 2), y: pad.y0 + pad.a }, { x: Math.round((pad.x0 + pad.x1) / 2), y: pad.y0 + pad.b }];
  // 房子外觀裝潢
  const fyw = Y;
  if (deco >= 1) { add("planter", "花箱", hx + 24, fyw + 9, [0, 0], { decor: 1 }); add("planter", "花箱", hx + hw - 24, fyw + 9, [0, 0], { decor: 1 }); }
  if (deco >= 2) add("awning", "遮陽棚", DOOR_X, fyw + 5, [0, 0], { decor: 1 });
  if (deco >= 3) add("lights", "串燈", hx + hw / 2, fyw + 4, [0, 0], { decor: 1, art: bulbsModel(hw - 10, wallH) });
  if (deco >= 4) add("arch", "花拱門", DOOR_X, fyw + 16, [0, 0], { decor: 1 });
  if (deco >= 5) { add("hedge", "樹籬", hx + 8, fyw + 12, [0, 0], { decor: 1 }); add("hedge", "樹籬", hx + hw - 8, fyw + 12, [0, 0], { decor: 1 }); }
  if (deco >= 6) { add("flagpole", "旗幟", hx + hw + 18, fyw + 10, [0, 0], { decor: 1 }); add("flagpole", "旗幟", hx - 18, fyw + 10, [0, 0], { decor: 1 }); }
  // 樹：避開房子、停車位、泳池、涼亭、遊樂區、通往大門的小徑與其他物件
  const keepOut = [[hx - 16, hy - 16, hx + hw + 16, Y + 16], [pad.x0 - 14, pad.y0 - 14, pad.x1 + 14, pad.y1 + 14], [286, Y, 354, 560]];
  [[60, 70], [230, 60], [380, 76], [616, 196], [616, 312], [30, 346], [90, 450], [140, 505], [560, 450], [400, 480], [220, 490], [610, 520]].forEach(([x, y]) => {
    const hit = r => x > r[0] - 16 && x < r[2] + 16 && y > r[1] - 16 && y < r[3] + 16;
    if (solids.some(hit) || keepOut.some(r => x > r[0] && x < r[2] && y > r[1] && y < r[3])) return;
    add("tree", "樹", x, y, [8, 6], { decor: 1 });
  });
  const cap = S.cars || 1;
  (carsIn || []).filter(id => MODEL[id] && CAR_BY[id]).slice(0, cap).forEach((id, i) => { const a = MODEL[id], p = SPOTS[i]; add(id, CAR_BY[id].name, p.x, p.y, [a.w, 12], { garage: 1, sx: p.x, sy: p.y + 14 }); });
  add("well", "水井", 30, 372 + GY, [14, 8], { decor: 1 }); add("scarecrow", "稻草人", 440, 375 + GY, [8, 6], { decor: 1 });
  add("greenhouse", "玻璃溫室", 540, 456 + GY, [46, 12], { slot: 1, fit: "nutrition", sx: 540, sy: 474 + GY });
  add("windmill", "風車", 592, 392 + GY, [10, 6], { slot: 1, fit: "nutrition", sx: 592, sy: 408 + GY });
  const plots = PLOT_POS.map((p, i) => ({ plot: 1, i, fx: p.x, fy: p.y, sx: p.x, sy: p.y, w: 34, h: 24, unlocked: i < PLOT_COUNT[tier] }));

  const blocked = (x, y) => {
    if (x < 8 || x > WW - 8 || y < 8 || y > WH - 8) return true;
    for (const w of walls) if (x > w.x0 - R_BODY && x < w.x1 + R_BODY && y > w.y0 - R_BODY && y < w.y1 + R_BODY) return true;
    for (const s of solids) if (x > s[0] - R_BODY && x < s[2] + R_BODY && y > s[1] - R_BODY && y < s[3] + R_BODY) return true;
    return false;
  };
  const CS = 6, GW = Math.ceil(WW / CS), GH = Math.ceil(WH / CS), grid = new Uint8Array(light ? 1 : GW * GH);
  const fillGrid = () => { for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) grid[j * GW + i] = blocked(i * CS + CS / 2, j * CS + CS / 2) ? 1 : 0; };
  if (!light) fillGrid();
  // 車開走／停到新位置時，更新它占的空間
  const releaseCar = ob => { if (ob.solid) { ob.solid[0] = ob.solid[1] = ob.solid[2] = ob.solid[3] = 0; fillGrid(); } };
  const placeCar = (ob, x, y) => { ob.fx = x; ob.fy = y; if (ob.solid) { ob.solid[0] = x - 14; ob.solid[1] = y - 14; ob.solid[2] = x + 14; ob.solid[3] = y + 14; fillGrid(); } };
  const los = (a, b) => { const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 3); for (let i = 1; i < n; i++) if (blocked(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)) return false; return true; };
  function findPath(sx, sy, tx, ty) {
    const ci = v => Math.max(0, Math.min(GW - 1, Math.floor(v / CS))), cj = v => Math.max(0, Math.min(GH - 1, Math.floor(v / CS)));
    const s = cj(sy) * GW + ci(sx), prev = new Int32Array(GW * GH).fill(-2), q = [s]; prev[s] = -1;
    const ok = (i, j) => i >= 0 && j >= 0 && i < GW && j < GH && !grid[j * GW + i];
    let best = s, bd = Infinity;
    for (let h = 0; h < q.length; h++) {
      const k = q[h], i = k % GW, j = (k / GW) | 0, cx = i * CS + CS / 2, cy = j * CS + CS / 2, d = Math.hypot(cx - tx, cy - ty);
      if (d < bd - 0.01) { bd = d; best = k; }
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj, nk = nj * GW + ni;
        if (!ok(ni, nj) || prev[nk] !== -2) continue;
        if (di && dj && !(ok(i + di, j) && ok(i, j + dj))) continue;
        prev[nk] = k; q.push(nk);
      }
    }
    const pts = []; for (let k = best; k !== -1; k = prev[k]) pts.push({ x: (k % GW) * CS + CS / 2, y: ((k / GW) | 0) * CS + CS / 2 });
    pts.reverse(); pts[0] = { x: sx, y: sy };
    if (!blocked(tx, ty) && ci(tx) === (best % GW) && cj(ty) === ((best / GW) | 0)) pts.push({ x: tx, y: ty });
    const out = []; let a = pts[0], i = 0;
    while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !los(a, pts[j])) j--; out.push(pts[j]); a = pts[j]; i = j; }
    return out;
  }
  // 開車：不能開進房子；直升機可以飛越障礙物
  const indoor = (x, y) => x > hx - 8 && x < hx + hw + 8 && y > hy - 8 && y < hy + hh + 8;
  const carBlocked = (x, y, fly) => indoor(x, y) || x < 14 || x > WW - 14 || y < 14 || y > WH - 14 || (!fly && (blocked(x, y) || blocked(x + 9, y) || blocked(x - 9, y) || blocked(x, y + 9) || blocked(x, y - 9)));
  // 角色目前是否在房子裡（cur＝目前所在，用來做進出的緩衝，避免在門口來回閃）
  const placeAt = (x, y, cur) => { const mh = cur === "house" ? -3 : 6; return (x > hx + mh && x < hx + hw - mh && y > hy + mh && y < hy + hh - mh) ? "house" : null; };
  const inter = objs.filter(b => b.slot || b.link || b.mail || b.garage).concat(plots.filter(p => p.unlocked));
  const areaAt = (x, y) => {
    if (x > hx && x < hx + hw && y > hy && y < hy + hh) return "房子";
    if (pool && x > pool.x0 - 10 && x < pool.x1 + 10 && y > pool.y0 - 10 && y < pool.y1 + 30) return "泳池";
    if (y > 350 + GY) return "花園";
    if (x >= pad.x0 - 6 && x <= pad.x1 + 6 && y >= pad.y0 - 6 && y <= pad.y1 + 6) return "停車位";
    return "庭院";
  };
  return {
    tier, hx, hy, hw, hh, walls, solids, objs, plots, inter, pool, rug, pad, wallH, blocked, findPath, areaAt, placeAt, carBlocked, indoor, releaseCar, placeCar,
    spawn: { x: DOOR_X, y: hy + hh + 16 },
    spots: { house: { x: DOOR_X, y: hy + hh - 26 }, garden: { x: 320, y: 372 + GY } },
    carSpots: { house: { x: DOOR_X, y: hy + hh + 36 }, garden: { x: 320, y: 350 + GY - 28 } }
  };
}

/* 地面貼圖（草地、小徑、停車位、房子地板、地毯…畫在一張大畫布上，再貼到 3D 地板） */
function paintGround(M, T) {
  const cv = document.createElement("canvas"); cv.width = WW * 2; cv.height = WH * 2;
  const gc = cv.getContext("2d"); gc.scale(2, 2);
  const F = (col, x, y, w, h) => { gc.fillStyle = vivid(col); gc.fillRect(x, y, w, h); };
  for (let ty = 0; ty < WH; ty += 32) for (let tx = 0; tx < WW; tx += 32) F(((tx + ty) / 32) % 2 ? "#66b354" : "#6dbb5a", tx, ty, 32, 32);
  for (let ty = 350 + GY; ty < WH; ty += 32) for (let tx = 0; tx < WW; tx += 32) F(((tx + ty) / 32) % 2 ? "#5ca24b" : "#62aa51", tx, ty, 32, 32);
  const { hx, hy, hw, hh, pad } = M;
  F("#cbbd9a", 308, hy + hh, 24, 380 + GY - (hy + hh)); for (let y = hy + hh; y < 380 + GY; y += 8) F("#b5a784", 308, y, 24, 1);
  F("#9aa0aa", pad.x0, pad.y0, pad.x1 - pad.x0, pad.y1 - pad.y0); F("#8a909a", pad.x0, pad.y0, pad.x1 - pad.x0, 2);
  [pad.y0 + 8, Math.round(pad.y0 + (pad.a + pad.b) / 2), pad.y1 - 6].forEach(y => F("#e8ecf2", pad.x0 + 8, y, pad.x1 - pad.x0 - 16, 1));
  F(T.floor, hx, hy, hw, hh);
  for (let ty = 0; ty < hh; ty += 16) for (let tx = 0; tx < hw; tx += 16) if (((tx + ty) / 16) % 2) F(T.floor2, hx + tx, hy + ty, Math.min(16, hw - tx), Math.min(16, hh - ty));
  F(T.accent, DOOR_X - 18, hy + hh - 2, 36, 4);
  if (M.rug) { const r = M.rug; F("#8e1a2a", r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); F(T.accent, r.x0, r.y0, r.x1 - r.x0, 2); F(T.accent, r.x0, r.y1 - 2, r.x1 - r.x0, 2); F("#a3162f", r.x0 + 6, r.y0 + 6, r.x1 - r.x0 - 12, r.y1 - r.y0 - 12); }
  return cv;
}
// 室內地板：從大地面貼圖裁出一塊（進入房子時，只顯示這一塊）
function floorMesh(tex, x0, z0, x1, z1) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, 0.05, z0, x1, 0.05, z0, x1, 0.05, z1, x0, 0.05, z1], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([x0 / WW, 1 - z0 / WH, x1 / WW, 1 - z0 / WH, x1 / WW, 1 - z1 / WH, x0 / WW, 1 - z1 / WH], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex })); m.receiveShadow = true; m.visible = false; return m;
}

/* ───────── 世界引擎（three.js）───────── */
export function createWorld(o) {
  const c = o.canvas, fade = o.fadeEl;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: c, antialias: true, powerPreference: "high-performance" }); }
  catch (e) { o.whereEl.textContent = "此裝置不支援 3D 畫面"; return { start() {}, stop() {}, destroy() {}, refresh() {}, goto() {} }; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const ac = new AbortController(), sig = { signal: ac.signal };
  const SKY = new THREE.Color("#a8dcff"), FOG = new THREE.Fog("#a8dcff", 1e5, 2e5), INT_BG = new THREE.Color("#1d2536");   // 霧的距離推到非常遠＝沒有霧
  const scene = new THREE.Scene(); scene.background = SKY; scene.fog = FOG;
  const cam = new THREE.PerspectiveCamera(35, 0.6, 4, 6000);
  const hemi = new THREE.HemisphereLight("#d8efff", "#7bbf62", 1.05); scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff1d6", 1.35); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 10, far: 700 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.5;
  scene.add(sun, sun.target);
  const wxFx = createWeatherFx({ scene, sun, hemi, sky: SKY, fog: FOG });   // 即時天氣：峇株巴轄
  const farGround = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: "#5cb85a" })); farGround.rotation.x = -Math.PI / 2; farGround.position.set(WW / 2, -0.6, WH / 2); farGround.receiveShadow = true; scene.add(farGround);
  const markGeo = new THREE.ConeGeometry(2.8, 6, 8).rotateX(Math.PI), markMat = new THREE.MeshBasicMaterial({ color: "#ffd24a" });
  const proxyMat = new THREE.MeshBasicMaterial({ color: "#000" });
  const T0 = Date.now(), SPEED = 70, ZMIN = 0.5, ZMAX = 2.6, PMIN = 0.2, PMAX = 1.3, P0 = 0.62;
  let M = null, mapKey = "", worldG = null, groundTex = null, poolTex = null;
  let groundMesh = null, wallIM = null, fenceIM = null, trimMesh = null, poolG = null, ifl = null, solidW = [], roofNodes = [];
  let pos = { x: DOOR_X, y: 320 }, path = [], raf = 0, last = 0, near = null, yaw = 0;
  let map = {}, unplaced = [], areaName = "", chips = [], markers = [], anims = [], pickables = [], plotNodes = [], drag = null, cw = 0, ch = 0;
  let ang = 0, angT = 0, Z = 1, Zt = 1, pit = P0, pitT = P0, rig = null, rigKey = "";
  let placeApplied = null, placeTarget = null, transT = 0, saved = null, cutSig = "", drv = null;
  const ptrs = new Map(); let pinch = null;
  const carsKey = () => (o.cars ? o.cars() : []).join(","), decoN = () => (o.deco ? o.deco() : 0) | 0, keyOf = T => T.tier + "|" + carsKey() + "|" + decoN();
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), gPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitV = new THREE.Vector3(), pv3 = new THREE.Vector3();

  function dispose(g) {
    g.traverse(x => {
      if (x.userData.keep) return;
      x.geometry?.dispose?.();
      const ms = Array.isArray(x.material) ? x.material : x.material ? [x.material] : [];
      ms.forEach(m => { if (m !== MAT && m !== MATG && m !== proxyMat) { m.map?.dispose?.(); m.dispose?.(); } });
    });
  }
  const roomInfo = () => ({ cx: M.hx + M.hw / 2, cz: M.hy + M.hh / 2, w: M.hw, d: M.hh, h: M.wallH });

  /* 依房子等級／車子／裝潢，重建整個 3D 世界 */
  function buildScene(T) {
    if (worldG) { scene.remove(worldG); dispose(worldG); }
    worldG = new THREE.Group(); scene.add(worldG);
    anims = []; chips = []; markers = []; pickables = []; plotNodes = []; cutSig = "";
    const hx = M.hx, hy = M.hy, hw = M.hw, hh = M.hh, eh = M.wallH, cx = hx + hw / 2, cz = hy + hh / 2, HS = HOUSE[M.tier];
    groundTex = new THREE.CanvasTexture(paintGround(M, T)); groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(WW, WH), new THREE.MeshLambertMaterial({ map: groundTex })); groundMesh.rotation.x = -Math.PI / 2; groundMesh.position.set(WW / 2, 0, WH / 2); groundMesh.receiveShadow = true; worldG.add(groundMesh);
    ifl = { house: floorMesh(groundTex, hx, hy, hx + hw, hy + hh) };
    worldG.add(ifl.house);
    // 牆與圍籬（InstancedMesh：一次畫完）；全玻璃洋房的牆是半透明玻璃
    solidW = M.walls.filter(w => !w.fence); const fenceW = M.walls.filter(w => w.fence);
    const inst = (list, color, glass) => {
      const mat = glass ? new THREE.MeshLambertMaterial({ color: C(color), transparent: true, opacity: 0.45, depthWrite: false }) : new THREE.MeshLambertMaterial({ color: C(color) });
      const im = new THREE.InstancedMesh(UB, mat, Math.max(1, list.length)); im.frustumCulled = false; im.castShadow = !glass; im.receiveShadow = true;
      list.forEach((w, i) => { DM.compose(_p.set(w.cx, w.h / 2, w.cy), _q.set(0, 0, 0, 1), _s.set(w.x1 - w.x0, w.h, w.y1 - w.y0)); im.setMatrixAt(i, DM); }); im.count = list.length; im.instanceMatrix.needsUpdate = true; worldG.add(im); return im;
    };
    wallIM = inst(solidW, HS.glass ? "#bfe6fb" : T.wall, !!HS.glass); fenceIM = inst(fenceW, "#b08a52");
    // 窗戶、門框、牆頂飾邊、樓層分隔線（只在戶外顯示）
    const dt = new Bld(); const wc = shade(vivid(T.wall), 0.82), fl = HS.fl, fh = eh / fl, dh = Math.min(fh * 0.7, 36);
    for (const w of solidW) {
      dt.box(wc, w.x1 - w.x0 + 0.6, 2.2, w.y1 - w.y0 + 0.6, w.cx, w.h - 2.2, w.cy);
      for (let f = 1; f < fl; f++) dt.box(wc, w.x1 - w.x0 + 0.8, 1.6, w.y1 - w.y0 + 0.8, w.cx, f * fh - 0.8, w.cy);
      if (!w.win || HS.glass) continue;
      for (let f = 0; f < fl; f++) {
        const wy = f * fh;
        if (w.horiz) { const ww = (w.x1 - w.x0) * 0.42; for (const zs of [w.y0 - 0.3, w.y1 + 0.3]) { dt.box("#ffffff", ww + 2, fh * 0.38, 0.5, w.cx, wy + fh * 0.36, zs); dt.box("#bfe6fb", ww, fh * 0.3, 0.7, w.cx, wy + fh * 0.4, zs); } }
        else { const ww = (w.y1 - w.y0) * 0.42; for (const xs of [w.x0 - 0.3, w.x1 + 0.3]) { dt.box("#ffffff", 0.5, fh * 0.38, ww + 2, xs, wy + fh * 0.36, w.cy); dt.box("#bfe6fb", 0.7, fh * 0.3, ww, xs, wy + fh * 0.4, w.cy); } }
      }
    }
    for (const s of [-1, 1]) dt.box("#8a5a3a", 3, dh, 7, DOOR_X + s * 19.5, 0, hy + hh);
    dt.box("#8a5a3a", 42, 3, 7.4, DOOR_X, dh, hy + hh);
    dt.box(vivid(T.wall), 38, Math.max(0.5, eh - dh - 3), 6, DOOR_X, dh + 3, hy + hh);      // 門上方的牆（多層樓的房子，門洞只開在一樓高度）
    dt.box("#cbbd9a", 38, 0.8, 12, DOOR_X, 0, hy + hh + 6);
    trimMesh = dt.mesh(); worldG.add(trimMesh);
    // 泳池
    poolG = null; poolTex = null;
    if (M.pool) {
      poolG = new THREE.Group(); worldG.add(poolG);
      const p = M.pool, pw = p.x1 - p.x0, ph = p.y1 - p.y0, pb = new Bld();
      pb.box("#e9e4d6", pw + 10, 2.6, 5, (p.x0 + p.x1) / 2, 0, p.y0 - 2.5); pb.box("#e9e4d6", pw + 10, 2.6, 5, (p.x0 + p.x1) / 2, 0, p.y1 + 2.5); pb.box("#e9e4d6", 5, 2.6, ph, p.x0 - 2.5, 0, (p.y0 + p.y1) / 2); pb.box("#e9e4d6", 5, 2.6, ph, p.x1 + 2.5, 0, (p.y0 + p.y1) / 2);
      poolG.add(pb.mesh());
      const wc2 = document.createElement("canvas"); wc2.width = wc2.height = 64; const wx = wc2.getContext("2d"); wx.fillStyle = "#3fb6e0"; wx.fillRect(0, 0, 64, 64); wx.strokeStyle = "#8fe0ff"; wx.lineWidth = 2;
      for (let k = 0; k < 4; k++) { wx.beginPath(); for (let x = 0; x <= 64; x += 4) wx.lineTo(x, 8 + k * 16 + Math.sin(x / 8 + k) * 3); wx.stroke(); }
      poolTex = new THREE.CanvasTexture(wc2); poolTex.wrapS = poolTex.wrapT = THREE.RepeatWrapping; poolTex.colorSpace = THREE.SRGBColorSpace; poolTex.repeat.set(pw / 30, ph / 30);
      const water = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshLambertMaterial({ map: poolTex })); water.rotation.x = -Math.PI / 2; water.position.set((p.x0 + p.x1) / 2, 1.5, (p.y0 + p.y1) / 2); water.receiveShadow = true; poolG.add(water);
    }
    // 物品
    for (const b of M.objs) {
      const g = b.art.mk(T, b); g.position.set(b.fx, 0, b.fy); g.userData.ob = b;
      if (g.userData.upd) anims.push(g.userData.upd);
      if (b.slot || b.link || b.mail || b.garage) {
        const px = new THREE.Mesh(new THREE.BoxGeometry(Math.max(14, b.w * 1.1), b.h + 4, Math.max(16, b.fh + 10)), proxyMat); px.position.y = (b.h + 4) / 2; px.visible = false; g.add(px); pickables.push(g);
      }
      worldG.add(g); b.node = g;
    }
    // 花圃
    for (const pl of M.plots) {
      const g = new THREE.Group(); g.position.set(pl.fx, 0, pl.fy); g.userData.ob = pl; pl.node = g; worldG.add(g);
      if (pl.unlocked) { const px = new THREE.Mesh(new THREE.BoxGeometry(36, 30, 30), proxyMat); px.position.y = 15; px.visible = false; g.add(px); pickables.push(g); }
      plotNodes.push({ pl, g, sig: "?" });
    }
    buildHouseRoof(T, cx, cz, eh);
    // 箭頭與名稱標籤
    M.objs.forEach(b => {
      let txt = null;
      if (b.slot || b.link || b.mail || b.garage) { const i = info(b); if (i) txt = (i.lock ? "🔒 " : "") + i.name; }
      if (txt) { const el = document.createElement("span"); el.className = "g-tag obj"; el.textContent = txt; o.tagsEl.appendChild(el); chips.push({ ob: b, el }); }
      if (b.slot || b.link || b.mail || b.garage) addMarker(b, markMat);
    });
    M.plots.forEach(pl => { if (pl.unlocked) addMarker(pl, markMat); });
    applyVis(placeApplied);
  }
  function addMarker(b, mat, s = 1) { const m = new THREE.Mesh(markGeo, mat); m.scale.setScalar(s); m.userData.keep = true; m.visible = false; worldG.add(m); markers.push({ b, m }); }
  // 屋頂：houses.js 的 roofMeshes（山形／歇山／平頂玻璃／四合院宮廷屋頂＋角樓＋中庭寶塔）
  function buildHouseRoof(T, cx, cz, eh) {
    const mat = MAT.clone(); mat.side = THREE.DoubleSide; const gm = MATG.clone(); gm.side = THREE.DoubleSide;
    const meshes = roofMeshes(Bld, { solid: mat, glass: gm }, M.tier, T, cx, cz, M.hw, M.hh, eh);
    roofNodes = meshes; meshes.forEach(m => worldG.add(m));
  }
  function syncPlots(G) {
    for (const pn of plotNodes) {
      const pl = pn.pl, s = pl.unlocked ? G.plots[pl.i] : null, Pl = s && PLANT_BY[s.p], sig = !pl.unlocked ? "L" : s ? s.p + ":" + s.w : "E";
      if (sig === pn.sig) continue; pn.sig = sig;
      for (let k = pn.g.children.length - 1; k >= 0; k--) { const chd = pn.g.children[k]; if (chd.geometry && chd.material === MAT) { pn.g.remove(chd); chd.geometry.dispose(); } }
      const sb = new Bld(); if (!pl.unlocked) { sb.box("#6f8a5e", 34, 2.5, 28, 0, 0, 0); } else { const wet = s ? Math.min(1, s.w / Pl.need) > 0.05 : false; sb.box("#4a3320", 36, 3, 30, 0, 0, 0); sb.box(wet ? "#5a3e26" : "#7a5a36", 32, 3.6, 26, 0, 0, 0); for (let k = 0; k < 4; k++) sb.box(wet ? "#4a3220" : "#6b4a2a", 28, 0.5, 1.6, 0, 3.4, -9 + k * 6); }
      pn.g.add(sb.mesh());
      if (Pl) { const pm = plantMesh(Pl, stageOf(s, Pl)); pm.position.y = 3; pn.g.add(pm); }
    }
  }

  /* ── 房子室內：切換整個畫面 ── */
  function applyVis(p) {
    const inn = !!p;
    groundMesh.visible = !inn; farGround.visible = !inn; trimMesh.visible = !inn; fenceIM.visible = !inn;
    if (poolG) poolG.visible = !inn;
    wallIM.visible = true;
    ifl.house.visible = inn;
    roofNodes.forEach(m => { m.visible = !inn; });
    for (const b of M.objs) if (b.node) b.node.visible = !inn || b.place === p;
    for (const pn of plotNodes) pn.g.visible = !inn;
    scene.background = inn ? INT_BG : SKY; scene.fog = inn ? null : FOG;
    cutSig = ""; if (!inn) setWallHeights(null);
  }
  // 房子室內：靠近鏡頭那一側的牆壓低，像「娃娃屋」一樣看得到裡面
  function setWallHeights(lows) {
    if (!wallIM) return;
    solidW.forEach((w, i) => { const h = lows && lows[i] ? 4 : w.h; DM.compose(_p.set(w.cx, h / 2, w.cy), _q.set(0, 0, 0, 1), _s.set(w.x1 - w.x0, h, w.y1 - w.y0)); wallIM.setMatrixAt(i, DM); });
    wallIM.instanceMatrix.needsUpdate = true;
  }
  function cutaway() {
    const R = roomInfo(), cdx = Math.sin(ang), cdz = Math.cos(ang); let sg = "";
    const lows = solidW.map(w => { const nx = w.horiz ? 0 : (w.cx < R.cx ? -1 : 1), nz = w.horiz ? (w.cy < R.cz ? -1 : 1) : 0, l = (nx * cdx + nz * cdz) > 0.25; sg += l ? "1" : "0"; return l; });
    if (sg === cutSig) return; cutSig = sg; setWallHeights(lows);
  }
  function applyPlace(p) {
    const was = placeApplied; placeApplied = p;
    if (p && !was) { saved = { pitT, Zt }; pitT = pit = Math.max(pitT, 0.9); Zt = Z = 1; ang = angT; }
    else if (!p && was && saved) { pitT = pit = saved.pitT; Zt = Z = saved.Zt; ang = angT; saved = null; }
    applyVis(p);
    const R = roomInfo(), rr = p ? Math.max(130, Math.hypot(R.w, R.d) / 2 * 1.15) : 130, sc = sun.shadow.camera;
    sc.left = sc.bottom = -rr; sc.right = sc.top = rr; sc.updateProjectionMatrix();
    near = null; prompt();
  }

  /* ── 開車 ── */
  function startDrive(ob) {
    if (drv || !ob.node) return;
    M.releaseCar(ob);
    drv = { ob, x: ob.fx, y: ob.fy, h: ob.heading ?? Math.PI / 2, v: 0, target: null, exit: false, lift: 0 };
    path = []; near = null; pos.x = drv.x; pos.y = drv.y; prompt();
  }
  function finishExit() {
    const D = drv, ob = D.ob; ob.heading = D.h; M.placeCar(ob, D.x, D.y); ob.node.position.set(D.x, 0, D.y); ob.node.rotation.y = D.h - Math.PI / 2;
    const rx = Math.cos(D.h), rz = -Math.sin(D.h), fx = Math.sin(D.h), fz = Math.cos(D.h);
    const cand = [[rx, rz], [-rx, -rz], [-fx, -fz], [fx, fz]].map(([a, b]) => ({ x: D.x + a * 24, y: D.y + b * 24 }));
    const spot = cand.find(p => !M.blocked(p.x, p.y) && !M.indoor(p.x, p.y)) || cand[0];
    pos.x = spot.x; pos.y = spot.y; ob.sx = spot.x; ob.sy = spot.y; yaw = D.h; drv = null; path = []; near = null; prompt();
  }
  function driveStep(dt, t) {
    const D = drv, id = D.ob.id, heli = id === "car_heli", sp = DRV[id] || DRV.def, maxV = sp.v;
    driveCar(D, dt, sp, heli, (x, y) => M.carBlocked(x, y, heli));
    pos.x = D.x; pos.y = D.y;
    const bump = D.v > 5 ? Math.sin(t / 55) * 0.3 * (D.v / maxV) : 0;
    D.ob.node.position.set(D.x, D.lift + bump, D.y); D.ob.node.rotation.y = D.h - Math.PI / 2;
    const exitNow = D.exit && D.v < 2 && D.lift < 1;
    if (exitNow) finishExit();
    return bump;
  }

  function rebuild() {
    const T = o.theme(), key = keyOf(T); if (M && key === mapKey) return;
    const first = !M; mapKey = key; drv = null; M = buildMap(T.tier, o.cars ? o.cars() : [], decoN());
    if (first || M.blocked(pos.x, pos.y)) pos = { x: M.spawn.x, y: M.spawn.y };
    path = []; near = null; o.tagsEl.innerHTML = "";
    buildScene(T);
  }
  function assign() {
    // 指定放在「公共會議室投影幕」的分類只在住宅區出現，這裡不重複放
    const cats = o.cats().filter(cat => cat.spot !== "screen"); map = {}; const used = new Set(), avail = M.objs.filter(b => b.slot);
    cats.forEach(cat => { if (cat.spot && avail.some(b => b.key === cat.spot) && !map[cat.spot]) { map[cat.spot] = cat; used.add(cat.id); } });
    const rest = cats.filter(cat => !used.has(cat.id)), free = () => avail.filter(b => !map[b.key]);
    rest.forEach(cat => { const s = free().find(x => x.fit === cat.type); if (s) { map[s.key] = cat; used.add(cat.id); } });
    rest.filter(cat => !used.has(cat.id)).forEach(cat => { const s = free()[0]; if (s) { map[s.key] = cat; used.add(cat.id); } });
    unplaced = cats.filter(cat => !used.has(cat.id));
  }
  const walkTo = (x, y) => { path = M.findPath(pos.x, pos.y, x, y); if (near) { near = null; prompt(); } };
  function plotInfo(b) {
    const slot = o.garden().plots[b.i];
    if (!slot) return { name: `花圃 ${b.i + 1}・空地`, acts: [{ label: "種植", fn: () => o.plant(b.i) }] };
    const Pl = PLANT_BY[slot.p];
    if (slot.w >= Pl.need) return { name: `${Pl.name}成熟了！`, acts: [{ label: `收成 +${Pl.coin} coin`, fn: () => o.harvest(b.i) }] };
    return { name: `${Pl.name}　💧 ${slot.w}/${Pl.need}`, acts: [{ label: "澆 5 滴", fn: () => o.waterPlot(b.i, 5) }, { label: "澆滿", fn: () => o.waterPlot(b.i, 999) }] };
  }
  function info(b) {
    if (b.plot) return plotInfo(b);
    if (b.garage) return { name: b.label, acts: [{ label: "上車開走", fn: () => startDrive(b) }, { label: "車庫", fn: () => o.openGarage && o.openGarage() }] };
    if (b.link) return { name: b.label, acts: [{ label: "打開", fn: () => o.openView(b.link) }] };
    if (b.mail) return unplaced.length ? { name: "信箱・其他分類", acts: unplaced.slice(0, 6).map(cat => ({ label: (o.allowed(cat) ? "" : "🔒 ") + cat.name, fn: () => o.openCat(cat.id) })) } : null;
    if (b.slot) { const cat = map[b.key]; if (!cat) return null; const lock = !o.allowed(cat); return { name: cat.name, lock, acts: [{ label: lock ? "申請進入" : "進入學習", fn: () => o.openCat(cat.id) }] }; }
    return null;
  }
  const driveInfo = () => ({ name: `駕駛中・${drv.ob.label}`, acts: [{ label: drv.ob.id === "car_heli" ? "降落並下車" : "下車", fn: () => { if (drv) { drv.exit = true; drv.target = null; } } }] });
  function tags() {
    o.tagsEl.innerHTML = ""; chips = [];
    M.objs.forEach(b => {
      let txt = null;
      if (b.slot || b.link || b.mail || b.garage) { const i = info(b); if (i) txt = (i.lock ? "🔒 " : "") + i.name; }
      if (!txt) return; const el = document.createElement("span"); el.className = "g-tag obj"; el.textContent = txt; o.tagsEl.appendChild(el); chips.push({ ob: b, el });
    });
  }
  function prompt() {
    const p = o.promptEl, i = drv ? driveInfo() : near && info(near);
    if (!i) { p.classList.add("hidden"); p.innerHTML = ""; return; }
    p.innerHTML = `<span>${i.lock ? "🔒 " : ""}${o.esc(i.name)}</span><div class="g-acts">${i.acts.map((a, k) => `<button type="button" class="btn btn-primary btn-small" data-k="${k}">${o.esc(a.label)}</button>`).join("")}</div>`;
    p.classList.remove("hidden"); p.querySelectorAll("button").forEach(b => b.onclick = () => i.acts[Number(b.dataset.k)].fn());
  }

  /* 操作：單指點一下＝走過去／互動／開車前往；單指拖曳＝左右旋轉、上下俯仰；雙指／滾輪＝縮放 */
  c.style.touchAction = "none";
  c.addEventListener("pointerdown", e => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { c.setPointerCapture(e.pointerId); } catch (_) { /* 忽略 */ }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: Zt }; drag = null; }
    else if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, a: angT, k: pitT, moved: false };
  }, sig);
  c.addEventListener("pointermove", e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size >= 2 && pinch) { const [a, b] = [...ptrs.values()]; Zt = clamp(pinch.z * (Math.hypot(a.x - b.x, a.y - b.y) || 1) / pinch.d, ZMIN, ZMAX); return; }
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (drag.moved) { angT = drag.a - dx * 0.012; pitT = clamp(drag.k + dy * 0.006, PMIN, PMAX); }
  }, sig);
  const release = e => { const had = ptrs.delete(e.pointerId), d = drag; if (ptrs.size < 2) pinch = null; if (ptrs.size === 0) { drag = null; if (d && !d.moved && had && e.type === "pointerup") tap(e); } };
  c.addEventListener("pointerup", release, sig); c.addEventListener("pointercancel", release, sig);
  c.addEventListener("wheel", e => { e.preventDefault(); Zt = clamp(Zt * Math.exp(-e.deltaY * 0.0012), ZMIN, ZMAX); }, { passive: false, signal: ac.signal });
  function activate(b) {
    if (near === b && !path.length) { const i = info(b); if (i) i.acts[0].fn(); return; }
    walkTo(b.sx, b.sy);
  }
  function tap(e) {
    const r = c.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam);
    if (drv) { if (!drv.exit && ray.ray.intersectPlane(gPlane, hitV)) drv.target = { x: hitV.x, y: hitV.z }; return; }
    const hits = ray.intersectObjects(pickables, true);
    for (const h of hits) {
      let n = h.object; while (n && !n.userData.ob) n = n.parent; const b = n && n.userData.ob; if (!b) continue;
      if (b.node && !b.node.visible) continue;
      if (b.place && b.place !== placeApplied) continue;                // 室內的東西要走進去才能互動
      if (b.plot && placeApplied) continue;
      if (!b.plot && !info(b)) continue;
      activate(b); return;
    }
    if (ray.ray.intersectPlane(gPlane, hitV)) {
      if (!placeApplied) { const pl = M.plots.find(p => p.unlocked && Math.abs(hitV.x - p.fx) <= 18 && Math.abs(hitV.z - p.fy) <= 16); if (pl) { activate(pl); return; } }
      walkTo(hitV.x, hitV.z);
    }
  }
  const root = o.rootEl || c.parentElement;
  root.querySelectorAll("[data-rot]").forEach(b => b.onclick = () => { angT += Number(b.dataset.rot) * Math.PI / 6; });
  const compass = root.querySelector("#gCompass");
  if (compass) compass.onclick = () => { angT = Math.round(angT / (2 * Math.PI)) * 2 * Math.PI; pitT = placeApplied ? 0.9 : P0; Zt = 1; };

  function frame(now) {
    if (!c.offsetParent) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
    if (now - last < 22) return;
    const dt = Math.min(0.06, (now - last) / 1000); last = now;
    const t = Date.now() - T0, T = o.theme();
    if (keyOf(T) !== mapKey) { rebuild(); assign(); tags(); prompt(); }
    const w = c.clientWidth, h = c.clientHeight; if (w && h && (w !== cw || h !== ch)) { cw = w; ch = h; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    ang += (angT - ang) * 0.25; Z += (Zt - Z) * 0.25; pit += (pitT - pit) * 0.25;
    let moving = false, bump = 0;
    if (drv) bump = driveStep(dt, t);
    else if (path.length) {
      const p = path[0], dx = p.x - pos.x, dy = p.y - pos.y, d = Math.hypot(dx, dy), step = SPEED * dt; moving = true;
      if (d > 0.01) yaw = Math.atan2(dx, dy);
      if (d <= step) { pos.x = p.x; pos.y = p.y; path.shift(); } else { pos.x += dx / d * step; pos.y += dy / d * step; }
    }
    // 房子：走進去／走出來時，淡出淡入切換整個畫面
    const want = drv ? null : M.placeAt(pos.x, pos.y, placeTarget);
    if (want !== placeTarget) {
      placeTarget = want; clearTimeout(transT); if (fade) fade.classList.add("on");
      transT = setTimeout(() => { applyPlace(placeTarget); if (fade) fade.classList.remove("on"); }, 240);
    }
    let n = null;
    if (!drv && !moving) { let bd = 14; for (const b of M.inter) { if ((b.place || null) !== placeApplied) continue; const d = Math.hypot(pos.x - b.sx, pos.y - b.sy); if (d < bd && (b.plot || info(b))) { bd = d; n = b; } } }
    if (n !== near) { near = n; prompt(); }
    const an = M.areaAt(pos.x, pos.y); if (an !== areaName) { areaName = an; o.whereEl.textContent = "📍 " + an; }
    // 貓咪（造型改變時重建）
    const L = o.look(), l2 = L.fur ? L : { ...L, fur: { color: L.skin.color } }, lk = [l2.skin.id, l2.fur?.id, l2.hair?.id, l2.outfit.id, l2.acc?.id, l2.wings?.id].join("|");
    if (lk !== rigKey) { if (rig) { scene.remove(rig.root); free3(rig.root); } rig = buildCat(l2); rigKey = lk; scene.add(rig.root); }
    if (drv) {
      const R = RIDE[drv.ob.id] || { sx: 0, top: 10, k: 0.45 }, fx = Math.sin(drv.h), fz = Math.cos(drv.h);
      rig.root.scale.setScalar(R.k); rig.root.position.set(drv.x + fx * R.sx, drv.lift + bump + R.top - 11.1 * R.k, drv.y + fz * R.sx); rig.root.rotation.y = drv.h; rig.update(t, false, true); yaw = drv.h;
    } else {
      rig.root.scale.setScalar(0.92); rig.update(t, moving, false); rig.root.position.set(pos.x, 0, pos.y);
      let dy = yaw - rig.root.rotation.y; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; rig.root.rotation.y += dy * 0.25;
    }
    syncPlots(o.garden()); anims.forEach(f => f(t)); if (poolTex) { poolTex.offset.x = (t / 4000) % 1; poolTex.offset.y = (t / 6000) % 1; }
    // 相機
    const cp = Math.cos(pit), sp = Math.sin(pit); let sunX = pos.x, sunZ = pos.y;
    if (placeApplied) {
      const R = roomInfo(), ca = Math.abs(Math.cos(ang)), sa = Math.abs(Math.sin(ang));
      const halfW = R.w / 2 * ca + R.d / 2 * sa + 8, halfD = R.w / 2 * sa + R.d / 2 * ca + 8, tanV = Math.tan(cam.fov * Math.PI / 360), tanH = tanV * cam.aspect;
      const halfV = halfD * sp + R.h * 0.6 * cp + 6, D = Math.max(halfW / tanH, halfV / tanV) * 1.22 / Z;
      const follow = clamp((Z - 1.2) / 1.2, 0, 1), tx = R.cx + (pos.x - R.cx) * follow, tz = R.cz + (pos.y - R.cz) * follow;
      cam.position.set(tx + Math.sin(ang) * cp * D, 6 + sp * D, tz + Math.cos(ang) * cp * D); cam.lookAt(tx, 6, tz);
      sunX = R.cx; sunZ = R.cz; cutaway();
    } else {
      const D = 300 / Z;
      cam.position.set(pos.x + Math.sin(ang) * cp * D, 14 + sp * D, pos.y + Math.cos(ang) * cp * D); cam.lookAt(pos.x - Math.sin(ang) * 24, 10, pos.y - Math.cos(ang) * 24);
    }
    sun.position.set(sunX + 90, 190, sunZ + 70); sun.target.position.set(sunX, 0, sunZ); sun.target.updateMatrixWorld();
    // 箭頭與標籤（只顯示目前所在場所的；開車時不顯示）
    const bn = Math.sin(t / 250) * 1.6; cam.updateMatrixWorld();
    for (const { b, m } of markers) {
      let show = false, top = b.h || 30;
      if (drv) show = false;
      else if (b.plot) { const s = o.garden().plots[b.i], Pl = s && PLANT_BY[s.p]; show = !placeApplied && !!(Pl && s.w >= Pl.need); if (Pl) top = plantH(Pl, 4) + 3; }
      else show = (b.place || null) === placeApplied && !!info(b);
      m.visible = show; if (show) m.position.set(b.fx, top + 8 + bn, b.fy);
    }
    for (const { ob, el } of chips) {
      pv3.set(ob.fx, ob.h + 16, ob.fy).project(cam);
      const vis = !drv && (ob.place || null) === placeApplied && pv3.z < 1 && Math.abs(pv3.x) < 1.05 && Math.abs(pv3.y) < 1.05;
      el.style.display = vis ? "" : "none"; if (!vis) continue; el.style.left = ((pv3.x * 0.5 + 0.5) * 100) + "%"; el.style.top = ((-pv3.y * 0.5 + 0.5) * 100) + "%";
    }
    if (compass) compass.firstElementChild.style.transform = `rotate(${ang}rad)`;
    wxFx.update(dt, cam, !!placeApplied);
    FOG.near = 1e5; FOG.far = 2e5;                    // 再保險一次：不管天氣怎麼變，霧都不縮短視野
    renderer.render(scene, cam);
  }

  rebuild(); assign(); tags(); prompt();
  return {
    start() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    destroy() { cancelAnimationFrame(raf); raf = 0; clearTimeout(transT); ac.abort(); wxFx.destroy(); if (worldG) dispose(worldG); renderer.dispose(); },
    refresh() { rebuild(); assign(); tags(); prompt(); },
    goto(name) {
      if (drv) { if (!drv.exit) { const s = M.carSpots[name]; if (s) drv.target = { x: s.x, y: s.y }; } return; }
      const s = M.spots[name]; if (s) walkTo(s.x, s.y);
    }
  };
}
