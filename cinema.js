/* ═════════ 皇家電影院（住宅區）═════════
   ・宮殿外觀：金頂角塔、紅色屋頂＋金色圓頂、柱廊、紅地毯台階、門楣上的跑馬燈招牌（顯示現正放映）。
   ・20 個座位（5 排 × 4 位，集中在正中央、無走道），地板由前往後微微升高。
   ・銀幕＝電影院的寬度：左右一路撐到兩側牆邊（邊緣有金框），16:9。為了放得下這麼大的銀幕，
     電影院整體加高（HW）。想要矮一點：把 HW 調小，銀幕會依高度自動等比縮小（仍是 16:9、置中）。
   ・走進電影院時，town.js 會切成「室內畫面」：草地、街道、別人的家全部隱藏，外牆、屋頂、柱廊、天花板也隱藏，
     只剩舞台、銀幕、座位與四面內牆；朝向鏡頭的那面牆會自動壓低（像娃娃屋），看得到整個廳。
   ・坐上座位後切換成「第一人稱視角」：天花板與全高內牆出現，播放時周圍場景自動調暗。
     坐下後一樣可以縮放（雙指／滾輪）：放大＝畫面更大（鏡頭拉近）；縮小＝鏡頭往後拉遠，看到更多。
   ・場次由管理員在後台設定（連結＋開始時間）。時間一到，坐在座位上的人畫面會「自動開始播放」，
     中途才入座的人會自動跳到目前的進度（大家看到的畫面同步）。
   ・影片來源：YouTube 連結，或 https 開頭的 .mp4／.webm 直連網址。
   ・【新】觀看紀錄：學員坐在座位上看 YouTube 場次時，只記錄「連續播放過的區間」（拖動／被校正跳過的不算），
     透過 api.saveWatch 存到 Firestore；管理員把場次「加入課程分類」後，app.js 會把這些區間帶進課程進度。
   ctx: { api, root, solids, uiRoot, canvas, tagsEl, proxy, addMarker, label, getPos, sitting, walkTo, flash, view, note }
   api: { shows()→[{id,title,src,start(ms),dur(分鐘,可無)}], now()→校正後的現在時間(ms), reload(),
          watched(showId)→已看區間字串 "a-b,c-d"（可無）, saveWatch(showId, 區間字串, 總秒數)（可無） }
   camera(cam, zoom)：zoom＝town.js 目前的縮放倍率（0.5～6）。
   回傳的 venue：給 town.js 的「場館室內模式」使用（範圍、牆、開關）。 */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { Bld, MAT, MODEL } from "./world.js";
import { shade } from "./cat.js";
import { parseYoutube } from "./helpers.js";

export const CIN = { cx: 1760, cz: 75, w: 200, d: 130 };
const CX = CIN.cx, CZ = CIN.cz, X0 = CX - CIN.w / 2, X1 = CX + CIN.w / 2, Z0 = CZ - CIN.d / 2, Z1 = CZ + CIN.d / 2;   // x 1660‥1860、z 10‥140
export const CIN_STAND = { x: CX, y: Z1 + 16 };                 // 大門前站的位置
export const CIN_IN = { x: CX, y: Z1 - 20 };                    // 走進大廳
const WALL = 6, HW = 118, FH = HW + 4, BAND = 58, DOOR = 18, STAIR = 12, FLR = 0.04;   // HW＝牆高（要放下全寬 16:9 的銀幕）
const IW = CIN.w - 2 * WALL, ZS = Z0 + WALL + 1;                // IW＝室內寬、ZS＝銀幕所在的 z
const SCH = Math.min(IW * 9 / 16, HW - 12), SC = { w: SCH * 16 / 9, h: SCH, y0: 4 };   // 銀幕：寬＝室內寬（16:9），離地高度 4
const ROWS = [56, 70, 84, 98, 112], COLS = [-30, -10, 10, 30];   // 5 排 × 4 位，集中在正中央
const SLOPE0 = 40, SLOPE = 0.08, ZL = ROWS[ROWS.length - 1], YMAX = (ZL - SLOPE0) * SLOPE;
const EYE = 14.5, BASE_FOV = 35, MAX_FOV = 110;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Noto Sans TC",sans-serif';

/* 電影院裡的地面高度（town.js 的 elev 會呼叫它：走上緩坡、走上門口台階） */
export function cinemaElev(x, z) {
  if (z < Z0 || z > Z1 + STAIR) return 0;
  if (z <= Z1) return x > X0 && x < X1 ? clamp((z - SLOPE0) * SLOPE, 0, YMAX) : 0;
  return Math.abs(x - CX) <= 16 ? YMAX * (1 - (z - Z1) / STAIR) : 0;
}

/* 管理員貼上的連結 → { type, src }；不支援的回傳 null */
export function parseCinemaLink(v) {
  v = String(v || "").trim(); if (!v) return null;
  if (/^https:\/\/\S+\.(mp4|webm|m4v|mov)(\?\S*)?$/i.test(v)) return { type: "file", url: v, src: v };
  const y = parseYoutube(v); if (y) return { type: "yt", yt: y, src: "yt:" + y };
  return null;
}
/* 螢幕四個角（左上、右上、右下、左下，單位：像素）→ CSS matrix3d，讓一個 W×H 的元素貼合 */
export function quadMatrix(W, H, p) {
  const [x0, y0] = p[0], [x1, y1] = p[1], [x2, y2] = p[2], [x3, y3] = p[3];
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = Math.abs(det) < 1e-12 ? 0 : (dx3 * dy2 - dx2 * dy3) / det, h = Math.abs(det) < 1e-12 ? 0 : (dx1 * dy3 - dx3 * dy1) / det;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return `matrix3d(${a / W},${d / W},0,${g / W},${b / H},${e / H},0,${h / H},0,0,1,0,${x0},${y0},0,1)`;
}

let cssDone = false;
function injectCss() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement("style"); s.id = "cinCss";
  s.textContent = `.cin-screen{position:absolute;left:0;top:0;width:640px;height:360px;background:#000;transform-origin:0 0;overflow:hidden;pointer-events:none;display:none}
.cin-screen iframe,.cin-screen video{width:640px;height:360px;border:0;display:block;background:#000;object-fit:contain}
.cin-dim{position:absolute;inset:0;background:#000;opacity:0;transition:opacity .6s;pointer-events:none}
.cin-btn{position:absolute;left:50%;transform:translateX(-50%);bottom:110px;z-index:6;border:0;border-radius:20px;padding:9px 16px;font-weight:800;font-size:13px;background:linear-gradient(135deg,#ffe03a,#f0a800);color:#3a2600;box-shadow:0 4px 14px #0008}
.cin-list{position:absolute;inset:0;z-index:8;background:#0b0f1ff2;color:#fff;display:flex;flex-direction:column;padding:14px;gap:8px;border-radius:14px}
.cin-list h3{margin:0;font-size:16px;display:flex;justify-content:space-between;align-items:center}
.cin-list h3 button{border:0;background:#ffffff26;color:#fff;width:30px;height:30px;border-radius:50%;font-size:18px;padding:0}
.cin-rows{overflow:auto;display:grid;gap:8px;-webkit-overflow-scrolling:touch}
.cin-row{background:#ffffff12;border:1px solid #ffffff22;border-radius:10px;padding:9px 11px;font-size:13px;line-height:1.5}
.cin-row b{display:block;font-size:14px}.cin-row small{color:#cfc8ea}.cin-row.on{border-color:#ffd24a;background:#ffd24a1f}`;
  document.head.appendChild(s);
}

const pad2 = n => String(n).padStart(2, "0");
const fmtDT = ms => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fmtCD = sec => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`; };

export function createCinema(ctx) {
  const api = ctx.api; if (!api) return null;
  injectCss();
  const g = new THREE.Group(); ctx.root.add(g);
  const WALLC = "#efe0b4", GOLD = "#f6d365", RED = "#b3202f";

  /* ── 場次：正規化、現在放映的是哪一場 ── */
  let lastArr = null, norm = []; const ended = {}, learned = {};
  function list() {
    const arr = api.shows();
    if (arr !== lastArr) {
      lastArr = arr;
      norm = (arr || []).map(s => {
        const src = String(s.src || ""), start = Number(s.start); if (!s.id || !(start > 0)) return null;
        const p = src.startsWith("yt:") ? { type: "yt", yt: src.slice(3) } : /^https:\/\//.test(src) ? { type: "file", url: src } : null; if (!p) return null;
        return { id: String(s.id), title: String(s.title || "未命名影片").slice(0, 60), ...p, start, end: Number(s.dur) > 0 ? start + Number(s.dur) * 60000 : null };
      }).filter(Boolean).sort((a, b) => a.start - b.start);
    }
    return norm;
  }
  const endOf = s => s.end != null ? s.end : (learned[s.id] != null ? learned[s.id] : s.start + 6 * 3600e3);
  function current(now) {
    let cur = null; for (const s of list()) if (s.start <= now) cur = s;
    return cur && !ended[cur.id] && now < endOf(cur) ? cur : null;
  }
  const upcoming = now => list().find(s => s.start > now) || null;
  const lineOf = now => { const c = current(now), n = upcoming(now); return c ? `放映中《${c.title}》` : n ? `下一場 ${fmtDT(n.start)}《${n.title}》` : "目前沒有場次"; };

  /* ── 外觀（會淡出）：牆、屋頂、角塔、圓頂 ── */
  const shellMat = MAT.clone(); shellMat.transparent = true;
  const sb = new Bld([CX, HW / 2, CZ]);
  sb.box(WALLC, CIN.w, HW, WALL, CX, 0, Z0 + WALL / 2);
  sb.box(WALLC, WALL, HW, CIN.d, X0 + WALL / 2, 0, CZ); sb.box(WALLC, WALL, HW, CIN.d, X1 - WALL / 2, 0, CZ);
  const wing = CIN.w / 2 - DOOR;
  sb.box(WALLC, wing, FH, WALL, X0 + wing / 2, 0, Z1 - WALL / 2); sb.box(WALLC, wing, FH, WALL, X1 - wing / 2, 0, Z1 - WALL / 2);
  sb.box(WALLC, DOOR * 2, FH - 36, WALL, CX, 36, Z1 - WALL / 2);
  sb.box(GOLD, CIN.w + 4, 3, WALL + 4, CX, FH, Z1 - WALL / 2); sb.box(GOLD, WALL + 3, 3, CIN.d + 3, X0 + WALL / 2, HW, CZ); sb.box(GOLD, WALL + 3, 3, CIN.d + 3, X1 - WALL / 2, HW, CZ); sb.box(GOLD, CIN.w + 3, 3, WALL + 3, CX, HW, Z0 + WALL / 2);
  // 腰線（牆很高，中間加一圈金色腰帶）
  sb.box(GOLD, CIN.w + 3, 3, WALL + 3, CX, BAND, Z1 - WALL / 2 + 0.2); sb.box(GOLD, WALL + 3, 3, CIN.d + 3, X0 + WALL / 2, BAND, CZ); sb.box(GOLD, WALL + 3, 3, CIN.d + 3, X1 - WALL / 2, BAND, CZ); sb.box(GOLD, CIN.w + 3, 3, WALL + 3, CX, BAND, Z0 + WALL / 2);
  sb.box("#a3162f", CIN.w + 1, 4, WALL + 1.4, CX, 6, Z1 - WALL / 2 + 0.2);                 // 紅色腰帶
  for (const y0 of [14, 74]) for (const sg of [-1, 1]) for (const k of [0, 1]) { const x = CX + sg * (CIN.w / 2 - 24 - k * 32); sb.box(GOLD, 17, 28, 0.8, x, y0, Z1 + 0.2); sb.box("#33417a", 14, 25, 1, x, y0 + 1.5, Z1 + 0.5); sb.cone("#33417a", 7, 8, x, y0 + 26.5, Z1 + 0.5, Math.PI / 2, 0, 0); }   // 前牆兩排拱窗
  for (const sg of [-1, 1]) sb.cyl(GOLD, 3.4, 40, CX + sg * (DOOR + 3), 0, Z1 + 1.5);                    // 大門金柱
  sb.tor(GOLD, DOOR + 1, 2.4, CX, 36, Z1 + 0.6, 0, 0, 0, Math.PI);                                       // 門上金拱
  sb.box("#2a1020", 50, 13, 1.4, CX, 40, Z1 + 0.2);                                                       // 招牌底
  const TW = HW + 22;                                                                                    // 角塔高度
  for (const [x, z] of [[X0, Z0], [X1, Z0], [X0, Z1], [X1, Z1]]) {                                       // 四座角塔
    sb.tcyl(WALLC, 10, 9, TW, x, 0, z); sb.cyl(GOLD, 10.8, 3, x, TW - 24, z); sb.cyl("#a3162f", 10.4, 6, x, TW - 18, z); sb.cyl(GOLD, 10.8, 2, x, TW - 12, z);
    sb.cone("#c8a02a", 12, 24, x, TW, z); sb.ball(GOLD, 2.6, x, TW + 26, z); sb.cyl(GOLD, 0.6, 8, x, TW + 24, z);
    for (const y of [24, 74]) for (const a of [0, Math.PI / 2, Math.PI, 1.5 * Math.PI]) sb.box("#33417a", 3.2, 9, 1, x + Math.sin(a) * 9.4, y, z + Math.cos(a) * 9.4, 0, a, 0);
  }
  { // 屋頂（四坡）＋金色屋脊＋中央圓頂
    const ov = 6, x0 = X0 - ov, x1 = X1 + ov, z0 = Z0 - ov, z1 = Z1 + ov, yR = HW + 28, ins = 60, A = [x0, HW, z0], B = [x1, HW, z0], Cc = [x1, HW, z1], D = [x0, HW, z1], R0 = [x0 + ins, yR, CZ], R1 = [x1 - ins, yR, CZ];
    sb.quad(shade(RED, 0.78), A, B, R1, R0); sb.quad(shade(RED, 1.12), D, Cc, R1, R0); sb.tri(shade(RED, 0.9), A, D, R0); sb.tri(shade(RED, 0.95), B, Cc, R1);
    sb.box(GOLD, x1 - x0 - 2 * ins + 4, 2.4, 2.4, CX, yR - 1, CZ);
    for (const zz of [z0, z1]) sb.box(GOLD, x1 - x0 + 1, 1.8, 1.8, CX, HW - 0.8, zz);
    sb.cyl(WALLC, 22, 10, CX, yR - 3, CZ); sb.cyl(GOLD, 23, 2, CX, yR + 6, CZ); sb.dome(GOLD, 22, CX, yR + 8, CZ, 1.1); sb.cyl(GOLD, 0.8, 14, CX, yR + 8 + 22, CZ); sb.ball("#d33", 2.6, CX, yR + 8 + 37, CZ);
  }
  const shell = sb.mesh(shellMat, true); g.add(shell);
  const marqTex = (() => { const cv = document.createElement("canvas"); cv.width = 512; cv.height = 128; const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.userData = { cv, cx: cv.getContext("2d") }; return t; })();
  const marq = new THREE.Mesh(new THREE.PlaneGeometry(46, 11.5), new THREE.MeshBasicMaterial({ map: marqTex, transparent: true })); marq.position.set(CX, 40.6, Z1 + 0.95); g.add(marq);

  /* ── 柱廊（室外時顯示；室內畫面時隱藏） ── */
  const pg = new THREE.Group(); g.add(pg);
  for (const dx of [-88, -62, -36, 36, 62, 88]) { const m = MODEL.pillar.mk({}, {}); m.position.set(CX + dx, 0, Z1 + 9); pg.add(m); ctx.solids.push([CX + dx - 4, Z1 + 5, CX + dx + 4, Z1 + 13]); }
  { const bb = new Bld(); for (const sg of [-1, 1]) bb.box(GOLD, 62, 3, 3, CX + sg * 62, 46, Z1 + 9); pg.add(bb.mesh()); }

  /* ── 室內：地板（舞台、緩坡、大廳）、座椅、銀幕、金框、大廳櫃台 ── */
  const flo = new Bld([CX, -1e5, CZ]), ib = new Bld(), seatB = new Bld();
  const xa = X0 + WALL, xb = X1 - WALL, yl = YMAX + FLR;
  flo.quad("#5b3a22", [xa, FLR, Z0 + WALL], [xb, FLR, Z0 + WALL], [xb, FLR, SLOPE0], [xa, FLR, SLOPE0]);                                         // 舞台
  flo.quad("#7a1020", [xa, FLR, SLOPE0], [xb, FLR, SLOPE0], [xb, yl, ZL], [xa, yl, ZL]);                                                         // 紅地毯緩坡（座位集中，不再畫中間走道）
  flo.quad("#d8cba0", [xa, yl, ZL], [xb, yl, ZL], [xb, yl, Z1 - WALL], [xa, yl, Z1 - WALL]);                                                     // 大廳
  flo.quad("#a3162f", [CX - 16, yl + 0.05, ZL], [CX + 16, yl + 0.05, ZL], [CX + 16, yl + 0.05, Z1 + 0.2], [CX - 16, yl + 0.05, Z1 + 0.2]);       // 進門紅毯
  flo.quad("#a3162f", [CX - 16, yl + 0.05, Z1], [CX + 16, yl + 0.05, Z1], [CX + 16, FLR + 0.02, Z1 + STAIR], [CX - 16, FLR + 0.02, Z1 + STAIR]); // 台階紅毯（斜坡）
  flo.quad("#d8d2c4", [CX - 70, 0.12, Z1], [CX + 70, 0.12, Z1], [CX + 70, 0.12, Z1 + 16], [CX - 70, 0.12, Z1 + 16]);                           // 門前石板
  ib.box("#f6d365", CIN.w - 2 * WALL, 1.4, 1.6, CX, 0.1, SLOPE0 - 0.8);                                                                         // 舞台邊金條
  ROWS.forEach(z => COLS.forEach(dx => {                                                                                                         // 座椅（面向北邊銀幕）
    const x = CX + dx, y = cinemaElev(x, z);
    seatB.box("#3a0a12", 13, 2, 8, x, y, z + 1); seatB.box("#b01830", 15, 3, 12, x, y + 2, z); seatB.box("#7a1020", 15, 10, 3, x, y + 4, z + 4.5);
    seatB.box(GOLD, 1.6, 6, 12, x - 8.3, y + 2, z); seatB.box(GOLD, 1.6, 6, 12, x + 8.3, y + 2, z); seatB.box(GOLD, 8, 1.4, 0.8, x, y + 12.6, z + 6.1);
  }));
  // 銀幕金框：貼在最邊（左右緊貼兩側牆）
  ib.box("#0c0c10", SC.w + 4, SC.h + 4, 1.6, CX, SC.y0 - 2, ZS - 0.9);
  ib.box(GOLD, SC.w + 4, 2, 2.2, CX, SC.y0 + SC.h + 2, ZS - 0.7); ib.box(GOLD, SC.w + 4, 2, 2.2, CX, SC.y0 - 4, ZS - 0.7);
  for (const sg of [-1, 1]) ib.box(GOLD, 2, SC.h + 8, 2.2, CX + sg * (SC.w / 2 + 1), SC.y0 - 4, ZS - 0.7);
  ib.box("#8e1228", IW, 3, 3.4, CX, HW - 6, ZS + 0.4);                                                                                            // 銀幕上方布幔
  const CC = { x: X0 + 46, z: Z1 - 13 };                                                                                                          // 大廳櫃台（後排座椅後面）
  ib.box("#4a2a14", 48, 5, 10, CC.x, yl, CC.z); ib.box("#a3162f", 50, 1.4, 12, CC.x, yl + 5, CC.z);
  ib.cyl("#cfd6e0", 5, 14, CC.x - 14, yl + 6.4, CC.z); ib.ball("#ffe58a", 5.6, CC.x - 14, yl + 22, CC.z);                                         // 爆米花機
  for (const z of [40, 70, 100]) for (const x of [X0 + WALL + 5, X1 - WALL - 5]) { const m = MODEL.pillar.mk({}, {}); m.position.set(x, 0, z); m.scale.setScalar(0.62); g.add(m); }
  const inner = new THREE.Group(); inner.add(flo.mesh(MAT, false), ib.mesh(), seatB.mesh()); g.add(inner);
  // 銀幕（畫布：待機畫面／倒數）
  const scCv = document.createElement("canvas"); scCv.width = 640; scCv.height = 360; const scX = scCv.getContext("2d");
  const scTex = new THREE.CanvasTexture(scCv); scTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SC.w, SC.h), new THREE.MeshBasicMaterial({ map: scTex })); screen.position.set(CX, SC.y0 + SC.h / 2, ZS); g.add(screen);

  /* ── 內襯：四面內牆（室內畫面／第一人稱時顯示，室內畫面時朝鏡頭那面會壓低）＋天花板（只有第一人稱才顯示） ── */
  const iw = IW, idp = CIN.d - 2 * WALL;
  const lw = new THREE.Group(); lw.visible = false; g.add(lw);
  const wallDefs = [];
  const mkWall = (nx, nz, fn) => {
    const b = new Bld(); fn(b); const gr = new THREE.Group(); gr.add(b.mesh(MAT, false)); lw.add(gr);
    wallDefs.push({ nx, nz, low: lo => { gr.scale.y = lo ? 4 / HW : 1; } });
  };
  mkWall(-1, 0, b => {                                                                                  // 西牆
    const x = X0 + WALL + 1.2; b.box("#5a0f1a", 1, HW, idp, X0 + WALL + 0.5, 0, CZ);
    for (const y of [6, 30, 60, 100]) b.box(GOLD, 0.8, 2, idp, x, y, CZ);
    for (const y of [22, 74]) for (const z of [40, 62, 84, 106, 126]) { b.box(GOLD, 2, 5, 3, x, y, z); b.ball("#fff0b8", 2.2, x + 2, y + 6, z); }
  });
  mkWall(1, 0, b => {                                                                                   // 東牆
    const x = X1 - WALL - 1.2; b.box("#5a0f1a", 1, HW, idp, X1 - WALL - 0.5, 0, CZ);
    for (const y of [6, 30, 60, 100]) b.box(GOLD, 0.8, 2, idp, x, y, CZ);
    for (const y of [22, 74]) for (const z of [40, 62, 84, 106, 126]) { b.box(GOLD, 2, 5, 3, x, y, z); b.ball("#fff0b8", 2.2, x - 2, y + 6, z); }
  });
  mkWall(0, -1, b => { b.box("#4a0b16", iw, HW, 1, CX, 0, Z0 + WALL + 0.5); });                          // 北牆（銀幕後）
  mkWall(0, 1, b => {                                                                                    // 南牆（大門留缺口）
    const wa = iw / 2 - DOOR;
    b.box("#4a0b16", wa, HW, 1, X0 + WALL + wa / 2, 0, Z1 - WALL - 0.5); b.box("#4a0b16", wa, HW, 1, X1 - WALL - wa / 2, 0, Z1 - WALL - 0.5);
    b.box("#4a0b16", DOOR * 2, HW - 36, 1, CX, 36, Z1 - WALL - 0.5);
  });
  const cb = new Bld();
  cb.box("#14182e", iw, 1.6, idp, CX, HW - 1.6, CZ);
  for (const z of [50, 90]) { cb.cyl(GOLD, 0.5, 8, CX, HW - 9.6, z); cb.ball("#fff0b8", 3.2, CX, HW - 12, z); cb.tor(GOLD, 6, 0.7, CX, HW - 10.5, z, Math.PI / 2); }
  for (let k = 0; k < 40; k++) cb.ball("#cfe0ff", 0.5, X0 + WALL + 6 + ((k * 53) % (iw - 12)), HW - 2.2, Z0 + WALL + 6 + ((k * 37) % (idp - 12)));
  const ceil = cb.mesh(MAT, false); ceil.visible = false; g.add(ceil);

  /* ── 互動物件：大門（場次表）、20 個座位 ── */
  const ob = { cin: 1, sx: CIN_STAND.x, sy: CIN_STAND.y, fx: CX, fz: Z1 + 6, r: 34 };
  ctx.proxy(ob, 80, 44, 14, CX, 22, Z1 + 4); ctx.addMarker(ob, 66); ctx.label("🎬 皇家電影院", CX, 104, Z1);
  const seats = [];
  ROWS.forEach((z, r) => COLS.forEach((dx, c) => {
    const x = CX + dx, y = cinemaElev(x, z), s = { seat: 100 + r * COLS.length + c + 1, cin: 1, row: r + 1, col: c + 1, sx: x, sy: z, fx: x, fz: z, y, r: 12 };
    seats.push(s); ctx.proxy(s, 18, 16, 14, x, y + 8, z); ctx.addMarker(s, 20);
  }));
  // 牆、角塔、舞台、櫃台的碰撞（大門留 36 寬的缺口）
  ctx.solids.push([X0, Z0, X1, Z0 + WALL], [X0, Z0, X0 + WALL, Z1], [X1 - WALL, Z0, X1, Z1], [X0, Z1 - WALL, CX - DOOR, Z1], [CX + DOOR, Z1 - WALL, X1, Z1], [CX - 52, Z0, CX + 52, SLOPE0], [CC.x - 26, CC.z - 6, CC.x + 26, CC.z + 6]);
  for (const [x, z] of [[X0, Z0], [X1, Z0], [X0, Z1], [X1, Z1]]) ctx.solids.push([x - 10, z - 10, x + 10, z + 10]);

  /* ── 銀幕畫面、跑馬燈 ── */
  let paintT = 0;
  function paintScreen(now) {
    const c = current(now), n = upcoming(now), x = scX;
    const bg = x.createLinearGradient(0, 0, 0, 360); bg.addColorStop(0, "#1a0a22"); bg.addColorStop(1, "#05030a"); x.fillStyle = bg; x.fillRect(0, 0, 640, 360);
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#f6d365"; x.font = `bold 34px ${EMOJI}`; x.fillText("👑 皇家電影院", 320, 56);
    x.fillStyle = "#fff"; x.font = `bold 30px ${EMOJI}`;
    if (c) { x.fillText(`放映中《${c.title}`.slice(0, 22) + "》", 320, 160); x.fillStyle = "#ffd24a"; x.font = `bold 24px ${EMOJI}`; x.fillText("坐到座位上，就能觀看", 320, 230); }
    else if (n) { x.fillText(`《${n.title}》`.slice(0, 22), 320, 150); x.fillStyle = "#ffd24a"; x.font = `bold 52px ${EMOJI}`; const left = (n.start - now) / 1000; x.fillText(left > 86400 ? fmtDT(n.start) : fmtCD(left), 320, 230); x.fillStyle = "#cfc8ea"; x.font = `22px ${EMOJI}`; x.fillText(left > 86400 ? "開演時間" : "距離開演", 320, 288); }
    else { x.fillText("目前沒有場次", 320, 180); x.fillStyle = "#cfc8ea"; x.font = `22px ${EMOJI}`; x.fillText("請等待管理員安排放映", 320, 240); }
    scTex.needsUpdate = true;
  }
  let marqT = 0;
  function paintMarquee(now, t) {
    const x = marqTex.userData.cx; x.fillStyle = "#2a1020"; x.fillRect(0, 0, 512, 128); x.strokeStyle = "#f6d365"; x.lineWidth = 6; x.strokeRect(4, 4, 504, 120);
    for (let i = 0; i < 20; i++) { x.fillStyle = (i + Math.floor(t / 400)) % 2 ? "#ffe58a" : "#a07a1a"; x.beginPath(); x.arc(14 + i * 25.5, 10, 3.6, 0, 6.2832); x.arc(14 + i * 25.5, 118, 3.6, 0, 6.2832); x.fill(); }
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#f6d365"; x.font = `bold 40px ${EMOJI}`; x.fillText("ROYAL CINEMA", 256, 40);
    const c = current(now), n = upcoming(now); x.fillStyle = "#fff"; x.font = `bold 26px ${EMOJI}`;
    x.fillText((c ? `NOW 《${c.title}》` : n ? `${fmtDT(n.start)} 《${n.title}》` : "COMING SOON").slice(0, 24), 256, 92);
    marqTex.needsUpdate = true;
  }

  /* ── 場次表視窗 ── */
  const panel = document.createElement("div"); panel.className = "cin-list hidden"; ctx.uiRoot.appendChild(panel);
  function openList() {
    const now = api.now(), c = current(now), L = list().filter(s => endOf(s) > now - 3600e3).slice(0, 30);
    panel.innerHTML = ""; const h = document.createElement("h3"), t = document.createElement("span"), x = document.createElement("button");
    t.textContent = "🎬 皇家電影院・場次表"; x.textContent = "×"; x.type = "button"; x.onclick = () => panel.classList.add("hidden"); h.append(t, x); panel.appendChild(h);
    const rows = document.createElement("div"); rows.className = "cin-rows"; panel.appendChild(rows);
    if (!L.length) { const e = document.createElement("div"); e.className = "cin-row"; e.textContent = "目前沒有場次，請等待管理員安排。"; rows.appendChild(e); }
    L.forEach(s => { const r = document.createElement("div"), b = document.createElement("b"), sm = document.createElement("small"); r.className = "cin-row" + (c && c.id === s.id ? " on" : ""); b.textContent = `《${s.title}》`; sm.textContent = `${fmtDT(s.start)}　${c && c.id === s.id ? "▶ 放映中・坐到座位上即可觀看" : s.start > now ? "即將放映" : "已結束"}`; r.append(b, sm); rows.appendChild(r); });
    const tip = document.createElement("small"); tip.style.color = "#9aa6bb"; tip.textContent = "時間一到，坐在座位上的畫面會自動開始播放，不需要按播放鍵。坐下後可用雙指／滾輪縮放畫面。"; panel.appendChild(tip);
    panel.classList.remove("hidden");
  }

  /* ── 放映：YouTube／mp4 播放器，貼合銀幕位置（只在坐下時） ── */
  // DOM 順序：3D 畫布 → 調暗層 → 影片（影片永遠在調暗層之上，不會被壓暗）
  const scr = document.createElement("div"); scr.className = "cin-screen";
  const dim = document.createElement("div"); dim.className = "cin-dim";
  ctx.canvas.after(scr); ctx.canvas.after(dim);
  const hb = document.createElement("button"); hb.type = "button"; hb.className = "cin-btn hidden"; ctx.uiRoot.appendChild(hb);
  let pl = null, lastSeat = null, sitT = 0, fpOn = false, seatOb = null, reloadT = 0, btnMode = "", venueOn = false, wasFp = false;

  /* ── 觀看紀錄（只記連續播放過的區間，給「加入課程分類」帶入進度用；只追蹤 YouTube） ── */
  let wc = null;   // { id, ranges, lastPos, lastAt, dirty, saved, dur }
  const mergeR = list => { const a = list.slice().sort((x, y) => x[0] - y[0]), o = []; for (const r of a) { const l = o[o.length - 1]; if (l && r[0] <= l[1] + 0.05) l[1] = Math.max(l[1], r[1]); else o.push([r[0], r[1]]); } return o; };
  const parseR = s => mergeR(String(s || "").split(",").map(p => p.split("-").map(Number)).filter(r => isFinite(r[0]) && isFinite(r[1]) && r[1] > r[0] && r[0] >= 0));
  const rangesStr = r => r.map(x => x[0].toFixed(1) + "-" + x[1].toFixed(1)).join(",");
  function flushWatch() {
    if (!wc || !wc.dirty || !api.saveWatch) return;
    wc.dirty = false; wc.saved = Date.now();
    try { api.saveWatch(wc.id, rangesStr(wc.ranges), wc.dur); } catch (_) { /* 忽略 */ }
  }
  function trackWatch(ms) {
    if (!pl || !pl.p || !pl.playing || !api.saveWatch) { if (wc) wc.lastPos = null; return; }
    if (wc && wc.lastAt && ms - wc.lastAt < 500 && wc.id === pl.id) return;
    let dur = 0, pos = 0, rate = 1;
    try { dur = pl.p.getDuration(); pos = pl.p.getCurrentTime(); rate = pl.p.getPlaybackRate ? pl.p.getPlaybackRate() : 1; } catch (_) { return; }
    if (!(dur > 0) || !isFinite(pos)) return;
    if (!wc || wc.id !== pl.id) { flushWatch(); wc = { id: pl.id, ranges: parseR(api.watched && api.watched(pl.id)), lastPos: null, lastAt: 0, dirty: false, saved: ms, dur }; }
    wc.dur = dur;
    if (wc.lastPos !== null) {
      const d = pos - wc.lastPos, el = (ms - wc.lastAt) / 1000;
      if (d > 0 && d <= el * rate * 1.5 + 1) { wc.ranges = mergeR([...wc.ranges, [wc.lastPos, pos]]); wc.dirty = true; }   // 超過合理前進量＝跳段，不算
    }
    wc.lastPos = pos; wc.lastAt = ms;
    if (wc.dirty && ms - wc.saved > 30000) flushWatch();
  }
  function endWatch() {   // 播放自然結束：補上最後一小段
    if (wc && wc.lastPos !== null && wc.dur - wc.lastPos > 0 && wc.dur - wc.lastPos <= 3) { wc.ranges = mergeR([...wc.ranges, [wc.lastPos, wc.dur]]); wc.dirty = true; }
    if (wc) wc.lastPos = null; flushWatch();
  }

  const expected = (sh, now) => Math.max(0, (now - sh.start) / 1000);
  function stopPlayer() {
    flushWatch();
    if (!pl) return; pl.dead = true;
    try { if (pl.p && pl.p.destroy) pl.p.destroy(); } catch (_) { /* 忽略 */ }
    try { if (pl.v) { pl.v.pause(); pl.v.removeAttribute("src"); pl.v.load(); } } catch (_) { /* 忽略 */ }
    scr.innerHTML = ""; scr.style.display = "none"; pl = null; hb.classList.add("hidden"); btnMode = "";
    if (wc) wc.lastPos = null;
  }
  const whenYT = fn => { if (window.YT && window.YT.Player) fn(); else setTimeout(() => whenYT(fn), 400); };
  function startPlayer(sh) {
    stopPlayer(); const host = document.createElement("div"); scr.appendChild(host);
    const me = pl = { id: sh.id, sh, host, ready: false, playing: false, muted: false, helped: false, t0: Date.now(), sync: Date.now(), dead: false };
    if (sh.type === "yt") whenYT(() => {
      if (me.dead || pl !== me) return;
      me.p = new YT.Player(host, {
        width: 640, height: 360, videoId: sh.yt,
        playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, modestbranding: 1, playsinline: 1, rel: 0, iv_load_policy: 3, start: Math.floor(expected(sh, api.now())), origin: location.origin },
        events: {
          onReady: e => { me.ready = true; try { e.target.seekTo(expected(sh, api.now()), true); e.target.playVideo(); } catch (_) { /* 忽略 */ } },
          onStateChange: e => { me.playing = e.data === 1; if (e.data === 0) { ended[sh.id] = true; endWatch(); } }
        }
      });
    });
    else {
      const v = me.v = document.createElement("video"); v.playsInline = true; v.preload = "auto"; v.src = sh.url; scr.replaceChildren(v);
      v.addEventListener("loadedmetadata", () => { me.ready = true; if (v.duration > 0 && sh.end == null) learned[sh.id] = sh.start + v.duration * 1000; try { v.currentTime = Math.min(expected(sh, api.now()), Math.max(0, v.duration - 0.5)); } catch (_) { /* 忽略 */ } v.play().catch(() => { v.muted = true; me.muted = true; v.play().catch(() => {}); }); });
      v.addEventListener("playing", () => { me.playing = true; }); v.addEventListener("pause", () => { me.playing = false; }); v.addEventListener("ended", () => { ended[sh.id] = true; });
    }
    scr.style.display = "block";
  }
  hb.onclick = () => {
    if (!pl) return; const sh = pl.sh;
    if (wc) wc.lastPos = null;   // 手動重新同步＝跳段，不算
    try {
      if (pl.p) { if (btnMode === "sound") { pl.p.unMute(); pl.p.setVolume(100); pl.muted = false; } else { pl.p.seekTo(expected(sh, api.now()), true); pl.p.playVideo(); } }
      else if (pl.v) { pl.v.muted = false; pl.muted = false; if (btnMode !== "sound") pl.v.currentTime = Math.min(expected(sh, api.now()), pl.v.duration || 1e9); pl.v.play().catch(() => {}); }
    } catch (_) { /* 忽略 */ }
    hb.classList.add("hidden");
  };
  function tendPlayer(now) {   // 校正進度、自動靜音重試、提示按鈕
    if (!pl || !pl.ready) return; const sh = pl.sh, ms = Date.now();
    try {
      if (pl.p && pl.p.getDuration) { const d = pl.p.getDuration(); if (d > 0 && sh.end == null && learned[sh.id] == null) learned[sh.id] = sh.start + d * 1000; }
      if (!pl.playing && !pl.helped && ms - pl.t0 > 2600) { pl.helped = true; if (pl.p) { pl.p.mute(); pl.p.playVideo(); } else if (pl.v) { pl.v.muted = true; pl.v.play().catch(() => {}); } pl.muted = true; }
      if (pl.playing && ms - pl.sync > 5000) {
        pl.sync = ms; const cur = pl.p ? pl.p.getCurrentTime() : pl.v.currentTime, exp = expected(sh, now);
        if (Math.abs(cur - exp) > 4) { if (wc) wc.lastPos = null; if (pl.p) pl.p.seekTo(exp, true); else pl.v.currentTime = exp; }
      }
    } catch (_) { /* 忽略 */ }
    trackWatch(ms);
    const mode = !pl.playing && ms - pl.t0 > 5200 ? "start" : pl.muted && pl.playing ? "sound" : "";
    if (mode !== btnMode) { btnMode = mode; hb.classList.toggle("hidden", !mode); hb.textContent = mode === "start" ? "▶ 點一下開始放映" : "🔊 點一下開啟聲音"; }
  }

  /* ── 每幀 ── */
  // 走進場館（在牆內）→ 外殼完全隱藏；在外面 → 完全顯示
  const shellTarget = () => { if (fpOn) return 0; const p = ctx.getPos(); return p.x > X0 + 2 && p.x < X1 - 2 && p.y > Z0 + 2 && p.y < Z1 + 3 ? 0 : 1; };
  function update(t, _now) {
    const now = api.now(), ms = Date.now(), s = ctx.sitting(), sit = s && s.cin ? s : null;
    if (sit !== lastSeat) { lastSeat = sit; sitT = ms; ctx.flash(); }
    seatOb = sit; fpOn = !!sit && ms - sitT > 260;
    ctx.tagsEl.style.visibility = fpOn ? "hidden" : "";            // 看電影時隱藏名牌、泡泡
    const tg = shellTarget(); shellMat.opacity += (tg - shellMat.opacity) * 0.18;
    shell.visible = !fpOn && !venueOn && shellMat.opacity > 0.02; shell.castShadow = shellMat.opacity > 0.6; marq.visible = shell.visible;
    pg.visible = !venueOn && !fpOn;                                // 室內畫面時，柱廊也隱藏
    lw.visible = fpOn || venueOn; ceil.visible = fpOn;             // 內牆：室內畫面／第一人稱；天花板：只有第一人稱
    if (fpOn !== wasFp) { wasFp = fpOn; if (fpOn) wallDefs.forEach(w => w.low(false)); }   // 第一人稱時四面牆回到全高
    const p = ctx.getPos(), dist = Math.hypot(p.x - CX, p.y - CZ);
    if (dist < 420) {
      if (ms - paintT > 700) { paintT = ms; paintScreen(now); }
      if (ms - marqT > 1200) { marqT = ms; paintMarquee(now, t); }
      if (ms - reloadT > 90000) { reloadT = ms; try { api.reload && api.reload(); } catch (_) { /* 忽略 */ } }
    }
    const cur = fpOn ? current(now) : null;
    if (!cur) { if (pl) stopPlayer(); } else { if (!pl || pl.id !== cur.id) startPlayer(cur); tendPlayer(now); }
    dim.style.opacity = fpOn && pl ? "0.72" : "0";                 // 播放時把周圍場景調暗
  }
  // 第一人稱鏡頭＋把播放器貼到銀幕上。回傳 true＝已接管鏡頭
  // zoom（town.js 的縮放，0.5～6）：>1 鏡頭拉近、畫面更大（視角變窄）；<1 鏡頭往後拉遠（最多退到最後一排後方）
  const V = new THREE.Vector3(), corners = [[-0.5, 1], [0.5, 1], [0.5, 0], [-0.5, 0]];
  function camera(cam, zoom) {
    if (!fpOn || !seatOb) {
      if (cam.fov !== BASE_FOV) { cam.fov = BASE_FOV; cam.updateProjectionMatrix(); }
      scr.style.visibility = "hidden"; return false;
    }
    const zc = clamp(zoom || 1, 0.5, 6), back = zc < 1 ? (1 / zc - 1) * 60 : 0;
    const eyeY = seatOb.y + EYE + (zc < 1 ? (1 / zc - 1) * 4 : 0), ez = Math.min(seatOb.fz - 1.5 + back, Z1 - WALL - 3);
    cam.position.set(seatOb.fx, eyeY, ez);
    cam.lookAt(CX, eyeY + (SC.y0 + SC.h * 0.5 - eyeY) * 0.7, ZS);   // 看向銀幕偏下，椅背只剩畫面下緣一小條
    cam.updateMatrixWorld();
    let need = 0; const asp = cam.aspect || 0.6;
    for (const [u, v] of corners) { V.set(CX + u * SC.w, SC.y0 + v * SC.h, ZS).applyMatrix4(cam.matrixWorldInverse); const dz = Math.max(1, -V.z); need = Math.max(need, Math.abs(V.x) / dz / asp); }  // 只看左右
    const fov0 = clamp(2 * Math.atan(need * 0.97) * 180 / Math.PI, 30, MAX_FOV);   // 剛好左右撐滿（前排太近時最多 110°，兩側會被裁掉，可縮小拉遠）
    const fov = zc > 1 ? clamp(2 * Math.atan(Math.tan(fov0 * Math.PI / 360) / zc) * 180 / Math.PI, 6, MAX_FOV) : fov0;
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    if (pl) {
      const { w, h } = ctx.view(), pts = [];
      for (const [u, v] of corners) { V.set(CX + u * SC.w, SC.y0 + v * SC.h, ZS).project(cam); pts.push([(V.x * 0.5 + 0.5) * w, (-V.y * 0.5 + 0.5) * h]); }
      scr.style.transform = quadMatrix(640, 360, pts); scr.style.visibility = "visible";
    } else scr.style.visibility = "hidden";
    return true;
  }

  /* 給 town.js「場館室內模式」用：範圍（半寬 hw、半深 hd）、取景大小（w、d、h）、四面可壓低的牆、開關 */
  const venue = {
    id: "cinema", cx: CX, cz: CZ, hw: CIN.w / 2, hd: CIN.d / 2, w: CIN.w, d: CIN.d, h: HW, group: ctx.root, walls: wallDefs,
    set: on => { venueOn = on; if (!on) wallDefs.forEach(w => w.low(false)); }
  };

  return {
    ob, seats, update, camera, fp: () => fpOn, venue,
    info(b) {
      if (b !== ob) return null;
      const now = api.now();
      return { name: `🎬 皇家電影院・${lineOf(now)}`, acts: [{ label: "📅 場次表", fn: openList }, { label: "🚪 走進電影院", fn: () => ctx.walkTo(CIN_IN.x, CIN_IN.y) }] };
    },
    destroy() {
      stopPlayer(); ctx.tagsEl.style.visibility = ""; scr.remove(); dim.remove(); hb.remove(); panel.remove(); ctx.root.remove(g);
      g.traverse(x => { x.geometry?.dispose?.(); const m = x.material; if (m && m !== MAT) { m.map?.dispose?.(); m.dispose?.(); } });
    }
  };
}
