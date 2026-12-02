/* ═════════ 房子等級資料與外觀（world.js 自己的家／庭院、town.js 住宅區共用）═════════
   ・HOUSE[i]：第 i 級房子（i＝獎銜索引，一個獎銜一級房子），共 16 級。
       0 迷你木屋（新夥伴）→ 1 木板屋（3%）→ 2 單層小屋（6%）→ 3 兩層樓小屋（9%）→ 4 單層小洋房＋泳池（12%）
       → 5 雙層小洋房＋泳池＋噴泉（15%銅章）→ 6 全玻璃雙層洋房＋泳池＋噴泉（18%）→ 7 雙層花園莊園＋泳池＋噴泉＋中式涼亭（銀章）
       → 8 ＋兒童遊樂區（金章）→ 9 中式大宮廷四合院（白金）→ 10～15 擴建宮廷（更大更高，寶塔層數增加）
   ・roofMeshes()：產生屋頂（含四合院的翼樓屋頂、角樓、中庭水池／寶塔）。Bld 由呼叫端傳入，避免與 world.js 互相 import。
   ・houseExterior()：住宅區（town.js）用的整棟房子外觀。
   ・pavilionFn／playgroundFn：中式涼亭、兒童遊樂區的 3D 模型（world.js 用 def() 註冊）。 */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { shade, vivid } from "./cat.js";

export const FLH = 32;                 // 每一層樓的高度
const GOLD = "#f6d365";
const court = (h, col, pagoda) => ({ style: "court", h, col, pagoda, wing: 54 });
const RAW = [
  { name: "迷你木屋", hw: 110, hh: 84, fl: 1, roof: { style: "gable", h: 12, col: "#7a5a3a" }, plots: 6, cars: 1 },
  { name: "木板屋", hw: 130, hh: 96, fl: 1, roof: { style: "gable", h: 16, col: "#7a4a2a" }, plots: 6, cars: 1 },
  { name: "單層小屋", hw: 160, hh: 108, fl: 1, roof: { style: "hip", h: 24, col: "#b5432e", chim: 1 }, plots: 8, cars: 1 },
  { name: "兩層樓小屋", hw: 170, hh: 112, fl: 2, roof: { style: "gable", h: 26, col: "#9a3a2a", chim: 1 }, plots: 8, cars: 1 },
  { name: "單層小洋房", hw: 220, hh: 128, fl: 1, roof: { style: "hip", h: 30, col: "#5b6f8c", chim: 1 }, pool: 1, plots: 10, cars: 2 },
  { name: "雙層小洋房", hw: 230, hh: 134, fl: 2, roof: { style: "hip", h: 32, col: "#b5532f", chim: 2 }, pool: 1, fountain: 1, plots: 10, cars: 2 },
  { name: "全玻璃雙層洋房", hw: 250, hh: 140, fl: 2, roof: { style: "flat", h: 4, col: "#e8ecf2" }, glass: 1, pool: 2, fountain: 2, plots: 12, cars: 2 },
  { name: "雙層花園莊園", hw: 270, hh: 150, fl: 2, roof: { style: "hip", h: 34, col: "#3f8f7a", tower: 1, chim: 1 }, pool: 2, fountain: 3, pavilion: 1, plots: 12, cars: 2 },
  { name: "莊園・兒童遊樂區", hw: 280, hh: 156, fl: 2, roof: { style: "hip", h: 34, col: "#3f8f7a", tower: 1, chim: 1 }, pool: 2, fountain: 3, pavilion: 1, play: 1, plots: 14, cars: 2 },
  { name: "中式大宮廷四合院", hw: 300, hh: 170, fl: 2, roof: court(34, "#e3b23c", 0), pool: 2, fountain: 3, pavilion: 1, play: 1, statue: 1, plots: 14, cars: 2 },
  { name: "白金宮廷", hw: 312, hh: 172, fl: 2, roof: court(38, "#f0c850", 1), pool: 2, fountain: 3, pavilion: 1, play: 1, statue: 1, plots: 16, cars: 2 },
  { name: "藍寶石宮廷", hw: 324, hh: 176, fl: 3, roof: court(42, "#2f66d8", 2), pool: 2, fountain: 3, pavilion: 1, play: 1, statue: 1, plots: 16, cars: 2 },
  { name: "翡翠宮廷", hw: 336, hh: 180, fl: 3, roof: court(44, "#1fa573", 3), pool: 2, fountain: 3, pavilion: 1, play: 1, statue: 1, plots: 18, cars: 2 },
  { name: "鑽石水晶宮", hw: 348, hh: 184, fl: 3, roof: court(46, "#cfe8ff", 3), pool: 2, fountain: 3, pavilion: 1, play: 1, statue: 1, plots: 18, cars: 2 },
  { name: "創辦人皇宮", hw: 360, hh: 188, fl: 4, roof: court(48, "#f5f1e0", 4), pool: 2, fountain: 3, pavilion: 1, play: 1, statue: 1, plots: 18, cars: 2 },
  { name: "至尊皇宮", hw: 372, hh: 192, fl: 4, roof: court(54, "#f6d365", 5), pool: 2, fountain: 3, pavilion: 1, play: 1, statue: 1, plots: 18, cars: 2 }
];
// eh＝屋簷高度（樓層數 × 每層高度）、top＝整棟最高點（名牌、點擊區用）
export const HOUSE = RAW.map((r, i) => {
  const eh = r.fl * FLH + 2, rf = r.roof;
  let top = eh + rf.h;
  if (rf.style === "flat") top += 22; else if (rf.tower) top += 56; else if (rf.style === "court") top = eh + Math.max(rf.h, 26 + (i - 9) * 3 + 14) + 10;
  return { pool: 0, fountain: 0, pavilion: 0, play: 0, statue: 0, glass: 0, ...r, eh, top };
});

// 四合院的一座翼樓（歇山頂）：w＝{xa,za,xb,zb,ax(長邊是否沿 x)}
function hipWing(b, w, eh, h, col) {
  const A = [w.xa, eh, w.za], B = [w.xb, eh, w.za], C = [w.xb, eh, w.zb], D = [w.xa, eh, w.zb], yR = eh + h, xm = (w.xa + w.xb) / 2, zm = (w.za + w.zb) / 2;
  if (w.ax) {
    const ins = (w.zb - w.za) / 2 * 0.9, R0 = [w.xa + ins, yR, zm], R1 = [w.xb - ins, yR, zm];
    b.quad(shade(col, 0.8), A, B, R1, R0); b.quad(shade(col, 1.12), D, C, R1, R0); b.tri(shade(col, 0.92), A, D, R0); b.tri(shade(col, 0.96), B, C, R1);
    b.box(GOLD, Math.max(2, R1[0] - R0[0]), 2.2, 2.2, xm, yR - 1, zm);
    for (const zz of [w.za, w.zb]) b.box(GOLD, w.xb - w.xa, 1.6, 1.6, xm, eh - 0.8, zz);
  } else {
    const ins = (w.xb - w.xa) / 2 * 0.9, R0 = [xm, yR, w.za + ins], R1 = [xm, yR, w.zb - ins];
    b.quad(shade(col, 0.8), A, D, R1, R0); b.quad(shade(col, 1.12), B, C, R1, R0); b.tri(shade(col, 0.92), A, B, R0); b.tri(shade(col, 0.96), D, C, R1);
    b.box(GOLD, 2.2, 2.2, Math.max(2, R1[2] - R0[2]), xm, yR - 1, zm);
    for (const xx of [w.xa, w.xb]) b.box(GOLD, 1.6, 1.6, w.zb - w.za, xx, eh - 0.8, zm);
  }
}

/* 屋頂：回傳 mesh 陣列。mats＝{ solid, glass }（材質由呼叫端決定）；cx、cz＝房子中心；hw、hh＝房子寬深；eh＝屋簷高度 */
export function roofMeshes(Bld, mats, tier, T, cx, cz, hw, hh, eh) {
  const S = HOUSE[tier], rf = S.roof, col = vivid(rf.col), isCourt = rf.style === "court", ov = isCourt ? 8 : 5 + Math.min(tier, 8);
  const x0 = cx - hw / 2 - ov, x1 = cx + hw / 2 + ov, z0 = cz - hh / 2 - ov, z1 = cz + hh / 2 + ov, out = [];
  const push = (bld, mat) => { if (!bld.i.length) return; const m = bld.mesh(mat, false); m.castShadow = false; out.push(m); };
  if (rf.style === "flat") {
    const b = new Bld([cx, eh, cz]), gl = new Bld([cx, eh, cz]);
    b.box(col, x1 - x0, 4, z1 - z0, cx, eh, cz); b.box(shade(col, 0.8), x1 - x0 + 1, 3, z1 - z0 + 1, cx, eh - 3, cz);
    gl.box("#8fd8f5", x1 - x0 - 60, 18, z1 - z0 - 52, cx, eh + 4, cz); b.box("#dfe6ee", x1 - x0 - 54, 3, z1 - z0 - 46, cx, eh + 22, cz); b.box("#fff", x1 - x0 - 20, 1.2, z1 - z0 - 20, cx, eh + 4, cz);
    push(b, mats.solid); push(gl, mats.glass);
  } else if (!isCourt) {
    const b = new Bld([cx, eh - 4, cz]), ins = rf.style === "gable" ? 0 : Math.min((z1 - z0) * 0.42, 70), yR = eh + rf.h;
    const A = [x0, eh, z0], B = [x1, eh, z0], Cc = [x1, eh, z1], D = [x0, eh, z1], R0 = [x0 + ins, yR, cz], R1 = [x1 - ins, yR, cz];
    b.quad(shade(col, 0.78), A, B, R1, R0); b.quad(shade(col, 1.12), D, Cc, R1, R0); b.tri(shade(col, 0.9), A, D, R0); b.tri(shade(col, 0.95), B, Cc, R1);
    b.box(shade(col, 1.35), x1 - x0 - 2 * ins + 2, 1.8, 1.8, cx, yR - 0.8, cz);
    for (const zz of [z0, z1]) b.box(shade(col, 1.3), x1 - x0 + 1, 1.6, 1.6, cx, eh - 0.8, zz);
    if (rf.chim >= 1) b.box("#8a5a4a", 9, rf.h + 12, 9, cx - hw / 2 + hw * 0.7, eh, cz - 9);
    if (rf.chim >= 2) b.box("#8a5a4a", 9, rf.h + 12, 9, cx - hw / 2 + hw * 0.28, eh, cz + 9);
    if (rf.tower) { b.box(vivid(T.wall), 34, rf.h + 22, 34, cx, eh, cz); b.pyr("#2f7a68", 24, 34, cx, eh + rf.h + 22, cz); b.cyl(GOLD, 0.8, 8, cx, eh + rf.h + 56, cz); }
    push(b, mats.solid);
  } else {
    /* 中式大宮廷四合院：四座翼樓圍成中庭（中庭是空的，從上方看得到水池／寶塔）；越高級越大越高、寶塔層數越多 */
    const th = ov + rf.wing + (tier - 9) * 2, wl = vivid(T.wall), tw = 26 + (tier - 9) * 3;
    const wings = [
      { xa: x0, za: z0, xb: x1, zb: z0 + th, ax: true }, { xa: x0, za: z1 - th, xb: x1, zb: z1, ax: true },
      { xa: x0, za: z0 + th, xb: x0 + th, zb: z1 - th, ax: false }, { xa: x1 - th, za: z0 + th, xb: x1, zb: z1 - th, ax: false }
    ];
    for (const w of wings) { const b = new Bld([(w.xa + w.xb) / 2, eh - 4, (w.za + w.zb) / 2]); hipWing(b, w, eh, rf.h, col); push(b, mats.solid); }
    const d = new Bld([cx, eh, cz]);
    // 四個角樓＋飛簷尖角
    for (const [x, z] of [[x0 + 14, z0 + 14], [x1 - 14, z0 + 14], [x0 + 14, z1 - 14], [x1 - 14, z1 - 14]]) {
      d.cyl(shade(wl, 1.05), 7, tw + 12, x, eh - 12, z); d.pyr(GOLD, 11, 24, x, eh + tw, z); d.ball("#d33", 2, x, eh + tw + 25, z);
    }
    // 中庭的內牆（撐住翼樓屋頂）
    const hx0 = x0 + th, hx1 = x1 - th, hz0 = z0 + th, hz1 = z1 - th;
    d.box(wl, hx1 - hx0, eh, 3, cx, 0, hz0 - 1.5); d.box(wl, hx1 - hx0, eh, 3, cx, 0, hz1 + 1.5);
    d.box(wl, 3, eh, hz1 - hz0 + 6, hx0 - 1.5, 0, cz); d.box(wl, 3, eh, hz1 - hz0 + 6, hx1 + 1.5, 0, cz);
    // 中庭：石台＋水池或寶塔
    const pr = Math.min(26, (hz1 - hz0) / 2 - 5), n = rf.pagoda | 0;
    d.cyl("#e9e4d6", pr + 3, 2.2, cx, 0, cz);
    if (!n) {
      d.cyl("#4fb3e0", pr, 2.5, cx, 0, cz);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) d.ball("#d6402a", 2.6, cx + dx * (pr - 2), 8, cz + dz * (pr - 2));
    } else {
      let y = 2.2;
      for (let k = 0; k < n; k++) {
        const side = ((pr - 3) - k * 2.6) * 1.5;
        d.box(shade(wl, 1.1), side, 11, side, cx, y, cz); d.pyr(col, side * 0.95, 8, cx, y + 11, cz); d.box(GOLD, side + 1, 1.2, side + 1, cx, y + 10.4, cz);
        y += 16;
      }
      d.cyl(GOLD, 0.9, 10, cx, y + 3, cz); d.ball(GOLD, 2, cx, y + 14, cz);
    }
    push(d, mats.solid);
  }
  return out;
}

/* 住宅區（town.js）用的整棟房子外觀：座標原點在房子中心地面 */
export function houseExterior(Bld, mats, tier, T) {
  const S = HOUSE[tier], hw = S.hw, hh = S.hh, eh = S.eh, fl = S.fl, rf = S.roof, isCourt = rf.style === "court", wl = vivid(T.wall), fh = eh / fl, wt = 6;
  const g = new THREE.Group(), b = new Bld([0, eh / 2, 0]), gl = new Bld([0, eh / 2, 0]);
  if (!isCourt) { b.box(wl, hw, eh, hh, 0, 0, 0); b.box(shade(wl, 0.82), hw + 1, 2.2, hh + 1, 0, eh - 2.2, 0); }
  else {
    b.box(wl, hw, eh, wt, 0, 0, -hh / 2 + wt / 2); b.box(wl, hw, eh, wt, 0, 0, hh / 2 - wt / 2);
    b.box(wl, wt, eh, hh - 2 * wt, -hw / 2 + wt / 2, 0, 0); b.box(wl, wt, eh, hh - 2 * wt, hw / 2 - wt / 2, 0, 0);
    b.box("#d8d2c4", hw - 2 * wt, 0.9, hh - 2 * wt, 0, 0, 0);
  }
  for (let f = 1; f < fl; f++) {              // 樓層分隔線
    const y = f * fh - 0.8, c = shade(wl, 0.8);
    if (!isCourt) b.box(c, hw + 1.4, 1.6, hh + 1.4, 0, y, 0);
    else { b.box(c, hw + 1.4, 1.6, wt + 1.4, 0, y, -hh / 2 + wt / 2); b.box(c, hw + 1.4, 1.6, wt + 1.4, 0, y, hh / 2 - wt / 2); b.box(c, wt + 1.4, 1.6, hh, -hw / 2 + wt / 2, y, 0); b.box(c, wt + 1.4, 1.6, hh, hw / 2 - wt / 2, y, 0); }
  }
  const nw = Math.max(2, Math.round(hw / 46));
  if (S.glass) {                              // 全玻璃：整面玻璃帷幕＋細框
    for (const s of [-1, 1]) {
      gl.box("#bfe6fb", hw - 8, eh - 6, 1.2, 0, 3, s * (hh / 2 + 0.5)); gl.box("#bfe6fb", 1.2, eh - 6, hh - 8, s * (hw / 2 + 0.5), 3, 0);
      for (let i = 0; i <= nw; i++) b.box("#e8ecf2", 1.8, eh, 1.6, -hw / 2 + 4 + i * (hw - 8) / nw, 0, s * (hh / 2 + 0.5));
    }
    for (let f = 1; f < fl; f++) b.box("#e8ecf2", hw + 1.6, 1.8, hh + 1.6, 0, f * fh - 0.9, 0);
  } else {
    for (let f = 0; f < fl; f++) for (let i = 0; i < nw; i++) {
      const x = -hw / 2 + (i + 0.5) * hw / nw; if (f === 0 && Math.abs(x) < 26) continue;
      for (const s of [-1, 1]) { b.box("#fff", 17, fh * 0.42, 0.9, x, f * fh + fh * 0.28, s * (hh / 2 + 0.3)); b.box("#bfe6fb", 13, fh * 0.34, 1.1, x, f * fh + fh * 0.32, s * (hh / 2 + 0.4)); }
    }
  }
  const dh = Math.min(fh * 0.66, 42);
  b.box(isCourt ? "#a3162f" : "#8a5a3a", 30, dh, 1.6, 0, 0, hh / 2 + 0.4); b.box(T.accent || "#e8c15a", 34, 2.4, 1.8, 0, dh, hh / 2 + 0.4); b.box("#cbbd9a", 38, 0.8, 12, 0, 0, hh / 2 + 6);
  g.add(b.mesh(mats.solid, true)); if (gl.i.length) g.add(gl.mesh(mats.glass, false));
  roofMeshes(Bld, mats, tier, T, 0, 0, hw, hh, eh).forEach(m => g.add(m));
  return { g, eh, top: S.top, hw, hh };
}

/* ───────── 3D 模型（fn 簽名與 world.js 的 def() 相同：b＝實心積木、gl＝玻璃積木、g＝群組）───────── */
// 中式涼亭（約 56×52）
export function pavilionFn(b) {
  b.box("#d8d2c4", 56, 3, 52, 0, 0, 0); b.box("#bfb8a6", 50, 1.6, 46, 0, 3, 0);
  for (const x of [-20, 20]) for (const z of [-18, 18]) { b.cyl("#b3202f", 2.3, 30, x, 4.6, z); b.cyl(GOLD, 3, 1.6, x, 4.6, z); }
  for (const z of [-18, 18]) { b.box("#a3162f", 44, 2.4, 2.4, 0, 33, z); b.box("#a3162f", 44, 1.4, 1.4, 0, 14, z); }
  for (const x of [-20, 20]) { b.box("#a3162f", 2.4, 2.4, 40, x, 33, 0); b.box("#a3162f", 1.4, 1.4, 40, x, 14, 0); }
  b.pyr("#e3b23c", 36, 15, 0, 35.4, 0); b.pyr("#f0c850", 22, 13, 0, 49, 0); b.cyl(GOLD, 0.8, 8, 0, 61, 0); b.ball("#d6402a", 2.2, 0, 70, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.cone(GOLD, 2, 7, sx * 25, 35, sz * 25, sz * 0.7, 0, -sx * 0.7); b.ball("#d6402a", 2.4, sx * 20, 29, sz * 18); }
  b.cyl("#9aa3ad", 6, 7, 0, 4.6, 0); b.cyl("#8a949e", 7, 1.2, 0, 11.6, 0);
}
// 兒童遊樂區（約 84×44）：沙地、溜滑梯、會擺動的鞦韆、翹翹板
export function playgroundFn(b, gl, g) {
  b.box("#e8d9a8", 80, 1.2, 44, 0, 0, 0);
  b.box("#9c7a56", 82, 2, 2, 0, 0, 22); b.box("#9c7a56", 82, 2, 2, 0, 0, -22); b.box("#9c7a56", 2, 2, 44, 41, 0, 0); b.box("#9c7a56", 2, 2, 44, -41, 0, 0);
  // 溜滑梯
  b.box("#f6c22e", 12, 1.6, 12, 26, 16, -6); for (const [x, z] of [[21, -11], [31, -11], [21, -1], [31, -1]]) b.cyl("#4a8fe0", 1, 16, x, 0, z);
  b.box("#e8456b", 10, 1.4, 30, 26, 8, 13, 0.55, 0, 0); b.box("#e8456b", 1.2, 4, 30, 21.2, 8, 13, 0.55, 0, 0); b.box("#e8456b", 1.2, 4, 30, 30.8, 8, 13, 0.55, 0, 0);
  for (let k = 0; k < 4; k++) b.box("#c9a45e", 8, 1, 2, 26, 3 + k * 3.2, -13 - 0);
  // 鞦韆架
  b.box("#4a8fe0", 34, 2, 2, -18, 26, -8); for (const x of [-35, -1]) { b.box("#4a8fe0", 2, 28, 2, x, 0, -11); b.box("#4a8fe0", 2, 28, 2, x, 0, -5); }
  const sw = [-26, -10].map(x => {
    const s = new b.constructor(); s.box("#c9a45e", 1, 18, 1, -3, -18, 0); s.box("#c9a45e", 1, 18, 1, 3, -18, 0); s.box("#e8456b", 9, 1.6, 4, 0, -19, 0);
    const pv = new THREE.Group(); pv.position.set(x, 26, -8); pv.add(s.mesh()); g.add(pv); return pv;
  });
  g.userData.upd = t => sw.forEach((p, i) => { p.rotation.x = Math.sin(t / 500 + i * 1.7) * 0.5; });
  // 翹翹板
  b.cone("#4a8fe0", 3, 6, -12, 0, 14); b.box("#f6c22e", 30, 1.6, 5, -12, 5, 14, 0, 0, 0.18);
}
