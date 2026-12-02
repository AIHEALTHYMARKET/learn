/* ═════════ 貪吃蛇競技場（住宅區）═════════
   ・3D 場館：一整條盤成 S 形的巨蛇，蛇頭張著嘴就是入口（紅色舌頭是地毯）。走到蛇嘴前按「開始遊戲」。
   ・遊戲：同場 10 隻蛇（你＋9 隻電腦），2D 俯視、鏡頭跟著你。全部在本機模擬，不需要連線、不寫資料庫。
       - 吃食物變長；撞到別隻蛇（身體或頭）就輸；撞牆也輸。自己的身體不會害死自己。死掉的蛇會掉出食物。
       - 地雷：任何蛇頭踩過 → 3 秒後爆炸；爆炸範圍內「蛇頭」才會死（身體不會）；爆炸 5 秒後地雷重新出現。
       - 水（藍）加速、泥地（褐）減速。
       - 外圍煙霾（紫）會一直縮小：待在煙霾裡蛇會一節一節掉，太短就死。
       - 最後留下的一隻獲勝，獲勝得 coin（每天上限 300）。
   ・操作：在畫面上滑動轉向、方向鍵／WASD、或右下角方向鈕。
   ctx: { root, solids, uiRoot, proxy, addMarker, label, getPos, note, award, uid }   award(n, 說明)＝發 coin */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { Bld, MODEL } from "./world.js";
import { CIN } from "./cinema.js";
import { COURT } from "./court.js";

/* 位置：放在所有場館的最東邊（用其他場館的位置算出來，不會疊到） */
const EAST = Math.max(CIN.cx + (CIN.w || 200) / 2, COURT.cx + (COURT.L || 120) / 2 + 20, 1700);
export const SNK = { cx: Math.round(EAST + 440), cz: 250, w: 340, d: 210 };
export const SNK_STAND = { x: SNK.cx - 225, y: SNK.cz + 70 };       // 蛇嘴前站的位置
const HX = -124, HZ = 70;                                             // 蛇頭（相對場館中心）

/* ───────── 遊戲參數 ───────── */
const MW = 48, MH = 48, N = 10, SPS = 6, LEN0 = 4, BLAST2 = 5.9;      // 地圖大小、蛇數、每秒步數、起始長度、爆炸半徑²
const ZH0 = 34, ZHMIN = 3, ZDELAY = 12, ZSHRINK = 95, TMAX = 170;     // 煙霾：起始半徑、最小半徑、幾秒後開始縮、縮多久；比賽最長秒數
const FOODN = 30, MINES = 16, WIN_COIN = 80, DAY_CAP = 300;           // 食物數量、地雷數、獲勝 coin、每天 coin 上限
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const PAL = ["#35e08a", "#ff6b6b", "#ffd24a", "#5aa9ff", "#c77dff", "#ff9f43", "#ff7ab8", "#4ad6e0", "#a3d63a", "#e8e8f0"];
const NAMES = ["小青", "毒牙", "翠翠", "黑曼巴", "花花", "眼鏡王", "蟒哥", "竹葉青", "阿蛇", "白條", "赤尾"];
const FOODS = ["🍎", "🍊", "🍇", "🍓", "🍒", "🍖"];
const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lit = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = c => Math.round(c + (255 - c) * k); return "#" + [f(n >> 16 & 255), f(n >> 8 & 255), f(n & 255)].map(x => x.toString(16).padStart(2, "0")).join(""); };
const dstr = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

let cssDone = false;
function injectCss() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement("style"); s.id = "snCss";
  s.textContent = `.sn-ov{position:absolute;inset:0;z-index:8;display:flex;flex-direction:column;background:#101a14;color:#fff;border-radius:14px;overflow:hidden;user-select:none;-webkit-user-select:none}
.sn-top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:#0008;font-size:13px;font-weight:800}
.sn-top button{width:32px;height:32px;border-radius:50%;border:0;background:#ffffff26;color:#fff;font-size:18px;line-height:1;padding:0}
.sn-alive{font-size:12px;color:#ffe08a;min-width:70px;text-align:right}
.sn-stage{position:relative;flex:1;min-height:0;overflow:hidden}
.sn-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none}
.sn-pad{position:absolute;right:8px;bottom:8px;display:grid;grid-template-columns:repeat(3,40px);grid-template-rows:repeat(2,40px);gap:4px;opacity:.6}
.sn-pad button{border:1px solid #ffffff66;background:#000a;color:#fff;border-radius:10px;font-size:16px;padding:0;touch-action:manipulation}
.sn-pad .u{grid-column:2;grid-row:1}.sn-pad .l{grid-column:1;grid-row:2}.sn-pad .d{grid-column:2;grid-row:2}.sn-pad .r{grid-column:3;grid-row:2}
.sn-foot{padding:6px 12px;font-size:12px;background:#0008;color:#cfeedd;text-align:center;min-height:28px}
.sn-panel{position:absolute;inset:0;z-index:3;background:#0b100ee8;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:20px;text-align:center}
.sn-panel h3{margin:0;font-size:22px}
.sn-panel p{margin:0;font-size:13px;line-height:1.75;color:#d6e8dc;max-width:310px}
.sn-big{font-size:46px;line-height:1}
.sn-btns{display:flex;flex-direction:column;gap:8px;width:100%;max-width:260px;margin-top:4px}
.sn-btn{border:0;border-radius:12px;padding:12px 14px;font-weight:800;font-size:14px;background:linear-gradient(135deg,#7dff6a,#2fb84a);color:#06300f}
.sn-btn.alt{background:#ffffff1f;color:#fff;border:1px solid #ffffff44}
.sn-small{font-size:11px!important;color:#9db5a6!important}`;
  document.head.appendChild(s);
}

function signTex(text, sub) {
  const cv = document.createElement("canvas"); cv.width = 384; cv.height = 128; const x = cv.getContext("2d");
  x.fillStyle = "#14301c"; x.fillRect(0, 0, 384, 128); x.strokeStyle = "#ffd24a"; x.lineWidth = 7; x.strokeRect(5, 5, 374, 118);
  x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#7dff6a"; x.font = `bold 46px ${EMOJI}`; x.fillText(text, 192, 50);
  x.fillStyle = "#ffe08a"; x.font = `bold 24px ${EMOJI}`; x.fillText(sub, 192, 98);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createSnake(ctx) {
  injectCss();
  const g = new THREE.Group(); g.position.set(SNK.cx, 0, SNK.cz); ctx.root.add(g);
  const W = (x, z) => [SNK.cx + x, SNK.cz + z];

  /* ───────── 3D 蛇形建築 ───────── */
  const b = new Bld();
  b.box("#e8d9b0", SNK.w + 70, 0.5, SNK.d + 70, 0, 0, 0);                            // 沙地底盤
  const path = [];
  const addRow = (z, x0, x1) => { const n = Math.round(Math.abs(x1 - x0) / 20); for (let i = path.length ? 1 : 0; i <= n; i++) path.push([x0 + (x1 - x0) * i / n, z]); };
  const addArc = (cx, cz, a0, a1) => { for (let i = 1; i <= 6; i++) { const a = a0 + (a1 - a0) * i / 6; path.push([cx + 35 * Math.cos(a), cz + 35 * Math.sin(a)]); } };
  addRow(-70, 100, -100); addArc(-100, -35, -Math.PI / 2, -Math.PI * 1.5); addRow(0, -100, 100); addArc(100, 35, -Math.PI / 2, Math.PI / 2); addRow(70, 100, -100);
  path.forEach(([x, z], i) => {
    const t = i / (path.length - 1), r = 7 + 12 * Math.min(1, t / 0.4);
    b.ell(i % 2 ? "#38a84c" : "#46b95a", r, r * 0.95, r, x, r * 0.95, z);
    if (i % 3 === 1) b.ell("#f2d06b", r * 0.6, 2.2, r * 0.6, x, r * 1.85, z);
    if (i % 3 === 2) b.cone("#2a7f3a", 2.2, 5, x, r * 1.9, z);
    const [wx, wz] = W(x, z); ctx.solids.push([wx - r * 0.85, wz - r * 0.85, wx + r * 0.85, wz + r * 0.85]);
  });
  b.cone("#46b95a", 6.5, 22, 118, -4, -70, 0, 0, -Math.PI / 2);                      // 尾巴尖
  // 蛇頭（嘴巴朝西、面向住宅區）
  b.ell("#46b95a", 34, 30, 32, HX, 30, HZ); b.ell("#3fae52", 28, 12, 24, HX - 24, 34, HZ); b.ell("#2c8a3e", 26, 8, 21, HX - 22, 7, HZ); b.ball("#1a0710", 11, HX - 34, 17, HZ);
  for (const s of [-1, 1]) {
    b.cone("#ffffff", 2.6, 11, HX - 44, 20, HZ + s * 10, Math.PI, 0, 0);                                // 毒牙
    b.ball("#fff0a0", 9, HX - 8, 52, HZ + s * 20); b.ell("#111111", 2, 6, 2.5, HX - 16.5, 52, HZ + s * 20);   // 眼睛
    b.box("#2c8a3e", 6, 3, 14, HX - 10, 61, HZ + s * 20); b.ball("#1a5a28", 1.8, HX - 51, 42, HZ + s * 6);
  }
  for (let k = 0; k < 4; k++) b.cone("#2a7f3a", 3, 9, HX + 8 + k * 8, 56 - k * 3, HZ);
  for (const [x, z] of [[-205, 38], [-205, 102], [-235, 70]]) { b.ball("#e8453a", 9, x, 9, z); b.box("#5a3a1a", 1.2, 5, 1.2, x, 17, z); b.ell("#4fae56", 4, 1.2, 2, x + 3, 21, z); }
  g.add(b.mesh());
  // 舌頭（會一伸一縮）：紅色地毯
  const tb = new Bld(); tb.box("#e0364a", 40, 1.6, 5, -20, 0, 0); tb.box("#e0364a", 14, 1.6, 3.2, -46, 0, 5, 0, 0.5, 0); tb.box("#e0364a", 14, 1.6, 3.2, -46, 0, -5, 0, -0.5, 0);
  const tongue = tb.mesh(undefined, false); tongue.position.set(HX - 40, 14, HZ); g.add(tongue);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(64, 21.3), new THREE.MeshBasicMaterial({ map: signTex("🐍 貪吃蛇競技場", "10 蛇混戰・最後一隻拿 coin"), side: THREE.DoubleSide }));
  sign.position.set(HX - 6, 78, HZ); sign.rotation.y = -Math.PI / 2; g.add(sign);
  // 棕櫚樹
  [[-150, -110], [-60, -118], [60, -118], [150, -110], [160, 110], [60, 118], [-40, 120], [-170, 130]].forEach(([x, z]) => {
    const m = MODEL.palm.mk({}, {}); m.position.set(x, 0, z); g.add(m); const [wx, wz] = W(x, z); ctx.solids.push([wx - 4, wz - 4, wx + 4, wz + 4]);
  });
  const mouthX = SNK.cx + HX - 40, mouthZ = SNK.cz + HZ;
  const ob = { snk: 1, sx: SNK_STAND.x, sy: SNK_STAND.y, fx: mouthX, fz: mouthZ, r: 38 };
  ctx.proxy(ob, 80, 60, 80, SNK.cx + HX - 20, 30, mouthZ); ctx.addMarker(ob, 70); ctx.label("🐍 貪吃蛇競技場", SNK.cx + HX, 90, mouthZ);

  /* ───────── 遊戲介面 ───────── */
  const ov = document.createElement("div"); ov.className = "sn-ov hidden";
  ov.innerHTML = `<div class="sn-top"><button type="button" class="sn-x" aria-label="離開">×</button><b>🐍 貪吃蛇競技場</b><span class="sn-alive"></span></div>
<div class="sn-stage"><canvas></canvas><div class="sn-pad"><button type="button" class="u" data-d="0">▲</button><button type="button" class="l" data-d="3">◀</button><button type="button" class="d" data-d="2">▼</button><button type="button" class="r" data-d="1">▶</button></div></div>
<div class="sn-foot"></div><div class="sn-panel hidden"></div>`;
  ctx.uiRoot.appendChild(ov);
  const q = s => ov.querySelector(s), stage = q(".sn-stage"), cv = q("canvas"), g2 = cv.getContext("2d"), panel = q(".sn-panel"), footEl = q(".sn-foot"), aliveEl = q(".sn-alive");

  let G = null, phase = "idle", raf = 0, last = 0, endShown = false, spectate = false, textT = 0;
  const cam = { x: 24, y: 24, init: false };
  let mm = null;

  /* ───────── 模擬 ───────── */
  const inZone = (x, y) => Math.abs(x - G.zone.cx) <= G.zone.h && Math.abs(y - G.zone.cy) <= G.zone.h;
  function rebuildOcc() { G.occ.fill(-1); for (const s of G.snakes) if (s.alive) for (const p of s.segs) if (p.x >= 0 && p.y >= 0 && p.x < MW && p.y < MH) G.occ[p.y * MW + p.x] = s.id; }
  function newMatch() {
    const terrain = new Uint8Array(MW * MH);
    const blob = (val, n, rmin, rmax) => {
      for (let k = 0; k < n; k++) {
        const cx = 3 + Math.random() * (MW - 6), cy = 3 + Math.random() * (MH - 6), r = rmin + Math.random() * (rmax - rmin);
        for (let y = Math.max(0, Math.floor(cy - r - 1)); y <= Math.min(MH - 1, Math.ceil(cy + r + 1)); y++) for (let x = Math.max(0, Math.floor(cx - r - 1)); x <= Math.min(MW - 1, Math.ceil(cx + r + 1)); x++) if (Math.hypot(x - cx, y - cy) - Math.random() * 0.9 <= r) terrain[y * MW + x] = val;
      }
    };
    blob(1, 8, 2, 4.2); blob(2, 8, 2, 4.2);                                             // 1＝水、2＝泥地
    G = { time: 0, cd: 3, over: false, overAt: 0, winner: null, reward: 0, alive: N, snakes: [], food: new Map(), terrain, mines: [], fx: [], occ: new Int16Array(MW * MH), foodT: 0, spec: null, me: null,
      zone: { cx: 23.5 + Math.random() * 10 - 5, cy: 23.5 + Math.random() * 10 - 5, h: ZH0 } };
    const names = NAMES.slice().sort(() => Math.random() - 0.5), a0 = Math.random() * Math.PI * 2, meI = Math.floor(Math.random() * N), heads = [];
    for (let i = 0; i < N; i++) {
      const a = a0 + i * Math.PI * 2 / N, r = 15 + Math.random() * 4, x = Math.round(23.5 + Math.cos(a) * r), y = Math.round(23.5 + Math.sin(a) * r), dx = 23.5 - x, dy = 23.5 - y;
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0), dv = DIRS[dir], segs = [];
      for (let k = 0; k < LEN0; k++) segs.push({ x: x - dv[0] * k, y: y - dv[1] * k });
      const human = i === meI, col = human ? PAL[0] : PAL[1 + (i - (i > meI ? 1 : 0)) % 9];
      const s = { id: i, name: human ? "你" : names[i % names.length], human, colH: col, colB: lit(col, 0.0), colB2: lit(col, 0.28), segs, prev: segs.map(p => ({ x: p.x, y: p.y })), dir, queue: [], p: 0, grow: 0, alive: true, score: 0, rank: 0, why: "", diedAt: 0, skill: { rand: 2 + Math.random() * 6, food: 0.6 + Math.random() * 0.9 } };
      G.snakes.push(s); heads.push([x, y]); if (human) G.me = s;
    }
    for (const [hx, hy] of heads) for (let y = hy - 3; y <= hy + 3; y++) for (let x = hx - 3; x <= hx + 3; x++) if (x >= 0 && y >= 0 && x < MW && y < MH) terrain[y * MW + x] = 0;
    for (let tries = 0; G.mines.length < MINES && tries < 500; tries++) {
      const x = 2 + Math.floor(Math.random() * (MW - 4)), y = 2 + Math.floor(Math.random() * (MH - 4));
      if (heads.some(h => Math.hypot(h[0] - x, h[1] - y) < 6) || G.mines.some(m => Math.hypot(m.x - x, m.y - y) < 5)) continue;
      G.mines.push({ x, y, s: 0, t: 0 });                                               // s：0＝待命、1＝倒數中、2＝爆炸後等待重生
    }
    rebuildOcc(); topUpFood();
    // 小地圖的地形底圖（整場不變）
    mm = document.createElement("canvas"); mm.width = MW * 2; mm.height = MH * 2; const mx = mm.getContext("2d");
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const t = terrain[y * MW + x]; mx.fillStyle = t === 1 ? "#3a9fd8" : t === 2 ? "#7a5a3a" : "#4f9f4a"; mx.fillRect(x * 2, y * 2, 2, 2); }
  }
  function topUpFood() {
    rebuildOcc();
    for (let tries = 0; G.food.size < FOODN && tries < 60; tries++) {
      const x = Math.floor(Math.random() * MW), y = Math.floor(Math.random() * MH), k = y * MW + x;
      if (G.occ[k] !== -1 || G.food.has(k) || !inZone(x, y) || G.mines.some(m => m.x === x && m.y === y)) continue;
      G.food.set(k, { t: Math.floor(Math.random() * 5) });
    }
  }
  function kill(s, why) {
    if (!s.alive) return; s.alive = false; G.alive--; s.rank = G.alive + 1; s.why = why; s.diedAt = performance.now();
    for (let i = 1; i < s.segs.length; i += 2) { const p = s.segs[i], k = p.y * MW + p.x; if (p.x >= 0 && p.y >= 0 && p.x < MW && p.y < MH && !G.food.has(k)) G.food.set(k, { t: 5 }); }
    G.fx.push({ k: "pop", x: s.segs[0].x, y: s.segs[0].y, t: G.time, c: s.colH });
  }
  function aiPick(s) {
    const h = s.segs[0], zc = G.zone; rebuildOcc();
    let best = s.dir, bs = -1e9, fx = -1, fy = -1, fd = 1e9;
    G.food.forEach((v, k) => { const x = k % MW, y = (k / MW) | 0, d = Math.abs(x - h.x) + Math.abs(y - h.y); if (d < fd) { fd = d; fx = x; fy = y; } });
    const dz0 = Math.max(Math.abs(h.x - zc.cx), Math.abs(h.y - zc.cy));
    for (const turn of [0, 1, 3]) {
      const d = (s.dir + turn) % 4, nx = h.x + DIRS[d][0], ny = h.y + DIRS[d][1]; let sc = turn === 0 ? 1.2 : 0;
      if (nx < 0 || ny < 0 || nx >= MW || ny >= MH) continue;
      const oc = G.occ[ny * MW + nx]; if (oc !== -1 && oc !== s.id) continue;
      if (oc === s.id) sc -= 25;
      for (const o of G.snakes) if (o !== s && o.alive) { const oh = o.segs[0]; if (Math.abs(oh.x - nx) + Math.abs(oh.y - ny) === 1) sc -= o.segs.length >= s.segs.length ? 30 : 8; }
      if (fd < 1e9) sc += (fd - (Math.abs(fx - nx) + Math.abs(fy - ny))) * 2 * s.skill.food;
      if (G.food.has(ny * MW + nx)) sc += 6;
      const tr = G.terrain[ny * MW + nx]; if (tr === 2) sc -= 5; if (tr === 1) sc += 2.5;
      for (const m of G.mines) {
        const dd = (m.x - nx) ** 2 + (m.y - ny) ** 2, d0 = (m.x - h.x) ** 2 + (m.y - h.y) ** 2;
        if (m.s === 0 && dd === 0) sc -= 60;
        if (m.s === 0 && dd <= BLAST2) sc -= 3;
        if (m.s === 1) { if (dd <= BLAST2 + 2) sc -= 40 + (3 - m.t) * 10; if (d0 <= BLAST2 + 2) sc += (dd - d0) * 3; }
      }
      const dz = Math.max(Math.abs(nx - zc.cx), Math.abs(ny - zc.cy));
      if (dz > zc.h - 1) sc -= 40; else if (dz > zc.h - 3) sc -= 8;
      if (dz0 > zc.h - 3) sc += (dz0 - dz) * 6;
      let free = 0; for (const dd2 of DIRS) { const ax = nx + dd2[0], ay = ny + dd2[1]; if (ax >= 0 && ay >= 0 && ax < MW && ay < MH && G.occ[ay * MW + ax] === -1) free++; }
      sc += free * 1.6; if (free === 0) sc -= 80;
      sc += (Math.random() - 0.5) * s.skill.rand;
      if (sc > bs) { bs = sc; best = d; }
    }
    return best;
  }
  function stepSnake(s) {
    if (s.human) { if (s.queue.length) s.dir = s.queue.shift(); } else s.dir = aiPick(s);
    const h = s.segs[0], dv = DIRS[s.dir], nx = h.x + dv[0], ny = h.y + dv[1];
    s.prev = s.segs.map(p => ({ x: p.x, y: p.y }));
    if (nx < 0 || ny < 0 || nx >= MW || ny >= MH) { kill(s, "撞到牆壁"); return; }
    rebuildOcc();
    const oc = G.occ[ny * MW + nx];
    if (oc !== -1 && oc !== s.id) { kill(s, "撞到「" + G.snakes[oc].name + "」"); return; }
    s.segs.unshift({ x: nx, y: ny });
    if (s.grow > 0) s.grow--; else s.segs.pop();
    const fi = ny * MW + nx; if (G.food.has(fi)) { G.food.delete(fi); s.grow++; s.score++; }
    for (const m of G.mines) if (m.s === 0 && m.x === nx && m.y === ny) { m.s = 1; m.t = 3; }
    if (!inZone(nx, ny)) { if (s.segs.length > 3) s.segs.pop(); else kill(s, "被煙霾嗆死"); }
  }
  function explode(m) {
    m.s = 2; m.t = 5; G.fx.push({ k: "boom", x: m.x, y: m.y, t: G.time });
    for (const s of G.snakes) if (s.alive) { const h = s.segs[0]; if ((h.x - m.x) ** 2 + (h.y - m.y) ** 2 <= BLAST2) kill(s, "被地雷炸死"); }
  }
  function giveReward() {
    const key = "unfinished.snake." + (ctx.uid || ""), d = dstr(); let rec = null;
    try { rec = JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { rec = null; }
    if (!rec || rec.d !== d) rec = { d, c: 0 };
    const n = Math.max(0, Math.min(WIN_COIN, DAY_CAP - rec.c));
    if (n > 0 && ctx.award) { ctx.award(n, "貪吃蛇競技場稱王！"); rec.c += n; try { localStorage.setItem(key, JSON.stringify(rec)); } catch (_) { /* 忽略 */ } }
    return n;
  }
  function checkEnd() {
    if (G.over) return;
    const al = G.snakes.filter(s => s.alive);
    if (al.length > 1 && G.time <= TMAX) return;
    G.over = true; G.overAt = performance.now();
    G.winner = al.length === 1 ? al[0] : al.length > 1 ? al.reduce((a, c) => c.segs.length > a.segs.length ? c : a) : null;
    if (G.winner && G.winner.human) G.reward = giveReward();
  }
  function simulate(dt) {
    if (G.cd > 0) { G.cd -= dt; return; }
    if (G.over) { G.time += dt; return; }
    G.time += dt;
    const t = G.time; G.zone.h = t < ZDELAY ? ZH0 : Math.max(ZHMIN, ZH0 - (ZH0 - ZHMIN) * Math.min(1, (t - ZDELAY) / ZSHRINK));
    for (const s of G.snakes) {
      if (!s.alive) continue;
      const h = s.segs[0], tr = G.terrain[h.y * MW + h.x], mult = tr === 1 ? 1.8 : tr === 2 ? 0.5 : 1;
      s.p += dt * SPS * mult; let guard = 0;
      while (s.p >= 1 && s.alive && guard++ < 3) { s.p -= 1; stepSnake(s); }
    }
    for (const m of G.mines) {
      if (m.s === 1) { m.t -= dt; if (m.t <= 0) explode(m); }
      else if (m.s === 2) { m.t -= dt; if (m.t <= 0) { m.s = 0; G.fx.push({ k: "respawn", x: m.x, y: m.y, t: G.time }); } }
    }
    G.foodT -= dt; if (G.foodT <= 0) { G.foodT = 0.4; topUpFood(); }
    G.fx = G.fx.filter(f => G.time - f.t < 0.8);
    checkEnd();
  }

  /* ───────── 畫面 ───────── */
  const segPos = (s, i) => { const bb = s.segs[i], a = s.prev[Math.min(i, s.prev.length - 1)] || bb, f = Math.min(1, s.p); return { x: a.x + (bb.x - a.x) * f, y: a.y + (bb.y - a.y) * f }; };
  function followTarget() {
    if (G.me.alive) return G.me;
    if (G.spec && G.spec.alive) return G.spec;
    const al = G.snakes.filter(s => s.alive); G.spec = al.length ? al.reduce((a, c) => c.segs.length > a.segs.length ? c : a) : null; return G.spec;
  }
  function draw(now) {
    const W = stage.clientWidth, H = stage.clientHeight; if (W < 10 || H < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g2.setTransform(dpr, 0, 0, dpr, 0, 0);
    g2.fillStyle = "#1b1426"; g2.fillRect(0, 0, W, H);
    if (!G) return;
    const cell = Math.max(16, Math.min(40, W / 15)), tgt = followTarget();
    let tx = 24, ty = 24; if (tgt) { const p = segPos(tgt, 0); tx = p.x + 0.5; ty = p.y + 0.5; }
    if (!cam.init) { cam.x = tx; cam.y = ty; cam.init = true; } else { cam.x += (tx - cam.x) * 0.2; cam.y += (ty - cam.y) * 0.2; }
    const sx = x => (x - cam.x) * cell + W / 2, sy = y => (y - cam.y) * cell + H / 2;
    const x0 = Math.max(0, Math.floor(cam.x - W / 2 / cell) - 1), x1 = Math.min(MW - 1, Math.ceil(cam.x + W / 2 / cell) + 1), y0 = Math.max(0, Math.floor(cam.y - H / 2 / cell) - 1), y1 = Math.min(MH - 1, Math.ceil(cam.y + H / 2 / cell) + 1);
    const T = G.time;
    // 地形
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const tr = G.terrain[y * MW + x], px = sx(x), py = sy(y);
      g2.fillStyle = tr === 1 ? "#3a9fd8" : tr === 2 ? "#7a5a3a" : ((x + y) & 1 ? "#62bd5c" : "#69c763"); g2.fillRect(px, py, cell + 0.6, cell + 0.6);
      if (tr === 1) { const w = Math.sin(now / 400 + x * 1.3 + y * 0.7) * 3; g2.strokeStyle = "rgba(255,255,255,.38)"; g2.lineWidth = 1.5; g2.beginPath(); g2.moveTo(px + cell * 0.2, py + cell * 0.5 + w); g2.quadraticCurveTo(px + cell * 0.5, py + cell * 0.3 + w, px + cell * 0.8, py + cell * 0.5 + w); g2.stroke(); }
      else if (tr === 2) { const hh = (x * 73 + y * 151) % 7; g2.fillStyle = "#5c4128"; g2.fillRect(px + cell * (0.15 + hh * 0.08), py + cell * 0.3, 3, 3); g2.fillRect(px + cell * (0.7 - hh * 0.05), py + cell * 0.65, 4, 3); }
    }
    g2.strokeStyle = "#f5c542"; g2.lineWidth = 3; g2.strokeRect(sx(0), sy(0), MW * cell, MH * cell);
    // 食物
    g2.textAlign = "center"; g2.textBaseline = "middle"; g2.font = `${Math.round(cell * 0.72)}px ${EMOJI}`;
    G.food.forEach((v, k) => { const x = k % MW, y = (k / MW) | 0; if (x < x0 || x > x1 || y < y0 || y > y1) return; g2.fillText(FOODS[v.t], sx(x + 0.5), sy(y + 0.5) + Math.sin(now / 300 + k) * 1.5); });
    // 地雷
    for (const m of G.mines) {
      if (m.x < x0 - 3 || m.x > x1 + 3 || m.y < y0 - 3 || m.y > y1 + 3) continue;
      const cx = sx(m.x + 0.5), cy = sy(m.y + 0.5);
      if (m.s === 0) { g2.fillStyle = "#2a2430"; g2.beginPath(); g2.arc(cx, cy, cell * 0.36, 0, 6.2832); g2.fill(); g2.fillStyle = "#ff4d4d"; g2.beginPath(); g2.arc(cx, cy, cell * 0.12, 0, 6.2832); g2.fill(); }
      else if (m.s === 1) {
        const fl = 0.5 + 0.5 * Math.sin(now / 80);
        g2.fillStyle = `rgba(255,60,40,${0.14 + 0.1 * fl})`; g2.beginPath(); g2.arc(cx, cy, Math.sqrt(BLAST2) * cell, 0, 6.2832); g2.fill();
        g2.strokeStyle = "rgba(255,90,60,.8)"; g2.lineWidth = 2; g2.stroke();
        g2.fillStyle = fl > 0.5 ? "#ff5a3c" : "#ffd24a"; g2.beginPath(); g2.arc(cx, cy, cell * 0.38, 0, 6.2832); g2.fill();
        g2.fillStyle = "#fff"; g2.font = `bold ${Math.round(cell * 0.5)}px sans-serif`; g2.fillText(String(Math.ceil(m.t)), cx, cy + 1); g2.font = `${Math.round(cell * 0.72)}px ${EMOJI}`;
      }
    }
    // 蛇
    const list = G.snakes.filter(s => s.alive).sort((a, b) => (a.human ? 1 : 0) - (b.human ? 1 : 0));
    for (const s of list) {
      for (let i = s.segs.length - 1; i >= 0; i--) {
        const p = segPos(s, i), cx = sx(p.x + 0.5), cy = sy(p.y + 0.5); if (cx < -cell || cx > W + cell || cy < -cell || cy > H + cell) continue;
        const rr = cell * (i === 0 ? 0.52 : Math.max(0.34, 0.45 - i * 0.003));
        g2.fillStyle = i === 0 ? s.colH : (i % 2 ? s.colB : s.colB2); g2.beginPath(); g2.arc(cx, cy, rr, 0, 6.2832); g2.fill();
        if (i === 0) {
          const dv = DIRS[s.dir], px = -dv[1], py = dv[0];
          for (const e of [-1, 1]) {
            const ex = cx + dv[0] * cell * 0.18 + px * e * cell * 0.22, ey = cy + dv[1] * cell * 0.18 + py * e * cell * 0.22;
            g2.fillStyle = "#fff"; g2.beginPath(); g2.arc(ex, ey, cell * 0.14, 0, 6.2832); g2.fill();
            g2.fillStyle = "#111"; g2.beginPath(); g2.arc(ex + dv[0] * cell * 0.06, ey + dv[1] * cell * 0.06, cell * 0.07, 0, 6.2832); g2.fill();
          }
          if (s.human) { g2.strokeStyle = "#fff"; g2.lineWidth = 2; g2.beginPath(); g2.arc(cx, cy, cell * 0.64, 0, 6.2832); g2.stroke(); }
          g2.font = `bold ${Math.max(10, Math.round(cell * 0.4))}px sans-serif`; g2.lineWidth = 3; g2.strokeStyle = "rgba(0,0,0,.65)"; g2.fillStyle = "#fff";
          g2.strokeText(s.name, cx, cy - cell * 0.82); g2.fillText(s.name, cx, cy - cell * 0.82);
          g2.font = `${Math.round(cell * 0.72)}px ${EMOJI}`;
        }
      }
    }
    // 特效
    for (const f of G.fx) {
      const age = T - f.t, cx = sx(f.x + 0.5), cy = sy(f.y + 0.5);
      if (f.k === "boom") { const u = age / 0.5; if (u < 1) { g2.fillStyle = `rgba(255,170,40,${0.7 * (1 - u)})`; g2.beginPath(); g2.arc(cx, cy, Math.sqrt(BLAST2) * cell * (0.4 + 0.7 * u), 0, 6.2832); g2.fill(); g2.fillStyle = `rgba(255,255,200,${0.8 * (1 - u)})`; g2.beginPath(); g2.arc(cx, cy, cell * 0.8 * (1 - u), 0, 6.2832); g2.fill(); } }
      else if (f.k === "pop") { g2.strokeStyle = f.c; g2.globalAlpha = Math.max(0, 1 - age / 0.6); g2.lineWidth = 3; g2.beginPath(); g2.arc(cx, cy, cell * (0.5 + age * 2.5), 0, 6.2832); g2.stroke(); g2.globalAlpha = 1; }
      else if (f.k === "respawn") { g2.strokeStyle = `rgba(255,255,255,${Math.max(0, 1 - age / 0.6)})`; g2.lineWidth = 2; g2.beginPath(); g2.arc(cx, cy, cell * (0.3 + age), 0, 6.2832); g2.stroke(); }
    }
    // 煙霾（安全區外）
    const z = G.zone;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (Math.abs(x - z.cx) <= z.h && Math.abs(y - z.cy) <= z.h) continue;
      g2.fillStyle = `rgba(110,88,132,${0.52 + 0.1 * Math.sin(now / 500 + x * 0.7 + y * 0.9)})`; g2.fillRect(sx(x), sy(y), cell + 0.6, cell + 0.6);
    }
    g2.setLineDash([8, 6]); g2.strokeStyle = "#ffe08a"; g2.lineWidth = 3; g2.strokeRect(sx(z.cx - z.h), sy(z.cy - z.h), (2 * z.h + 1) * cell, (2 * z.h + 1) * cell); g2.setLineDash([]);
    // 小地圖
    const ms = 92, mx0 = W - ms - 8, my0 = 8, k = ms / MW;
    g2.globalAlpha = 0.9; g2.drawImage(mm, mx0, my0, ms, ms); g2.globalAlpha = 1;
    g2.fillStyle = "rgba(110,88,132,.55)";
    const zx0 = clamp(z.cx - z.h, 0, MW), zx1 = clamp(z.cx + z.h + 1, 0, MW), zy0 = clamp(z.cy - z.h, 0, MH), zy1 = clamp(z.cy + z.h + 1, 0, MH);
    g2.fillRect(mx0, my0, ms, zy0 * k); g2.fillRect(mx0, my0 + zy1 * k, ms, (MH - zy1) * k); g2.fillRect(mx0, my0 + zy0 * k, zx0 * k, (zy1 - zy0) * k); g2.fillRect(mx0 + zx1 * k, my0 + zy0 * k, (MW - zx1) * k, (zy1 - zy0) * k);
    g2.strokeStyle = "#ffe08a"; g2.lineWidth = 1; g2.strokeRect(mx0 + zx0 * k, my0 + zy0 * k, (zx1 - zx0) * k, (zy1 - zy0) * k);
    for (const m of G.mines) if (m.s !== 2) { g2.fillStyle = m.s === 1 && Math.sin(now / 80) > 0 ? "#ffd24a" : "#ff4d4d"; g2.fillRect(mx0 + m.x * k, my0 + m.y * k, 2, 2); }
    for (const s of G.snakes) if (s.alive) { const h = s.segs[0]; g2.fillStyle = s.colH; g2.beginPath(); g2.arc(mx0 + (h.x + 0.5) * k, my0 + (h.y + 0.5) * k, s.human ? 3 : 2, 0, 6.2832); g2.fill(); if (s.human) { g2.strokeStyle = "#fff"; g2.lineWidth = 1; g2.stroke(); } }
    g2.strokeStyle = "#ffffff88"; g2.lineWidth = 1; g2.strokeRect(mx0, my0, ms, ms);
    // 警告、倒數、觀戰
    g2.textAlign = "center"; g2.textBaseline = "middle";
    if (G.me.alive) {
      const h = G.me.segs[0]; let danger = !inZone(h.x, h.y);
      for (const m of G.mines) if (m.s === 1 && (h.x - m.x) ** 2 + (h.y - m.y) ** 2 <= BLAST2 + 3) danger = true;
      if (danger) { const gr = g2.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7); gr.addColorStop(0, "rgba(255,40,40,0)"); gr.addColorStop(1, `rgba(255,40,40,${0.35 + 0.2 * Math.sin(now / 120)})`); g2.fillStyle = gr; g2.fillRect(0, 0, W, H); }
      if (!inZone(h.x, h.y)) { g2.fillStyle = "#fff"; g2.font = "bold 16px sans-serif"; g2.lineWidth = 4; g2.strokeStyle = "rgba(0,0,0,.7)"; g2.strokeText("⚠ 煙霾中！快回安全區", W / 2, H * 0.2); g2.fillText("⚠ 煙霾中！快回安全區", W / 2, H * 0.2); }
    } else if (!G.over) { g2.fillStyle = "#fff"; g2.font = "bold 15px sans-serif"; g2.lineWidth = 4; g2.strokeStyle = "rgba(0,0,0,.7)"; g2.strokeText("👀 觀戰中", W / 2, H * 0.2); g2.fillText("👀 觀戰中", W / 2, H * 0.2); }
    if (G.cd > 0) {
      g2.fillStyle = "rgba(0,0,0,.35)"; g2.fillRect(0, 0, W, H); g2.fillStyle = "#fff"; g2.font = "900 84px sans-serif"; g2.fillText(String(Math.ceil(G.cd)), W / 2, H * 0.42);
      g2.font = "bold 15px sans-serif"; g2.fillText("滑動螢幕／方向鍵／右下方向鈕轉向", W / 2, H * 0.42 + 70);
    }
    if (now - textT > 150) {
      textT = now; const al = G.alive, me = G.me, len = me.segs.length;
      aliveEl.textContent = `存活 ${al}/${N}`;
      const zinfo = G.time < ZDELAY ? `煙霾 ${Math.max(0, Math.ceil(ZDELAY - G.time))} 秒後開始縮小` : `安全區 ${Math.max(1, Math.round(2 * z.h + 1))}×${Math.max(1, Math.round(2 * z.h + 1))}`;
      footEl.textContent = me.alive ? `長度 ${len}　吃到 ${me.score}　${zinfo}` : (G.over ? "比賽結束" : `你已淘汰（第 ${me.rank} 名）・觀戰中`);
    }
  }

  /* ───────── 面板 ───────── */
  function showMenu() {
    panel.innerHTML = `<div class="sn-big">🐍</div><h3>貪吃蛇競技場</h3>
<p>同場 10 隻蛇，<b>最後活下來的一隻</b>獲勝，可得 <b>${WIN_COIN} coin</b>（每天最多 ${DAY_CAP}）。</p>
<p>🍎 吃食物變長　💥 撞到別隻蛇就輸（自己的身體不會）<br>💣 踩到地雷 3 秒後爆炸，爆炸範圍內的<b>蛇頭</b>會死，5 秒後地雷重生<br>🌊 水加速　🟫 泥地減速<br>☁️ 外圍煙霾越縮越小，待在裡面會一節一節掉</p>
<div class="sn-btns"><button type="button" class="sn-btn" data-go>開始遊戲</button><button type="button" class="sn-btn alt" data-x>離開</button></div>
<p class="sn-small">滑動螢幕、方向鍵或右下角按鈕控制方向</p>`;
    panel.classList.remove("hidden"); panel.querySelector("[data-go]").onclick = startMatch; panel.querySelector("[data-x]").onclick = close;
  }
  function showEnd() {
    endShown = true; const me = G.me, win = G.winner && G.winner.human;
    let head, body;
    if (win) { head = `<div class="sn-big">🏆</div><h3>你是最後的蛇王！</h3>`; body = `<p>${G.reward ? `獲得 <b style="color:#ffd24a;font-size:22px">${G.reward}</b> coin` : "今天的蛇王獎勵已達上限了"}<br>長度 ${me.segs.length}・吃了 ${me.score} 個食物</p>`; }
    else if (!me.alive) { head = `<div class="sn-big">💥</div><h3>你被淘汰了</h3>`; body = `<p>原因：${me.why}<br>名次：第 <b style="color:#ffd24a;font-size:22px">${me.rank}</b> 名 / ${N}・吃了 ${me.score} 個食物${G.over && G.winner ? `<br>本場蛇王：${G.winner.name}` : ""}</p>`; }
    else { head = `<div class="sn-big">⏱</div><h3>時間到</h3>`; body = `<p>本場沒有分出唯一勝者${G.winner ? `（最長的是 ${G.winner.name}）` : ""}。</p>`; }
    const specBtn = !me.alive && !G.over ? `<button type="button" class="sn-btn alt" data-spec>👀 觀戰到結束</button>` : "";
    panel.innerHTML = `${head}${body}<div class="sn-btns"><button type="button" class="sn-btn" data-go>再來一場</button>${specBtn}<button type="button" class="sn-btn alt" data-x>離開</button></div>`;
    panel.classList.remove("hidden"); panel.querySelector("[data-go]").onclick = startMatch; panel.querySelector("[data-x]").onclick = close;
    const sp = panel.querySelector("[data-spec]"); if (sp) sp.onclick = () => { spectate = true; endShown = false; panel.classList.add("hidden"); };
  }
  function startMatch() { newMatch(); phase = "play"; spectate = false; endShown = false; cam.init = false; panel.classList.add("hidden"); }

  /* ───────── 操作 ───────── */
  function pushDir(d) {
    if (!G || phase !== "play" || G.over || !G.me.alive) return;
    const lastD = G.me.queue.length ? G.me.queue[G.me.queue.length - 1] : G.me.dir;
    if (d === lastD || d === (lastD + 2) % 4) return;
    if (G.me.queue.length < 2) G.me.queue.push(d);
  }
  let sw = null;
  cv.addEventListener("pointerdown", e => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 忽略 */ } sw = { x: e.clientX, y: e.clientY }; });
  cv.addEventListener("pointermove", e => {
    if (!sw) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (Math.hypot(dx, dy) < 22) return;
    pushDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0)); sw = { x: e.clientX, y: e.clientY };
  });
  const swEnd = () => { sw = null; }; cv.addEventListener("pointerup", swEnd); cv.addEventListener("pointercancel", swEnd);
  ov.querySelectorAll(".sn-pad button").forEach(bt => bt.addEventListener("pointerdown", e => { e.preventDefault(); pushDir(Number(bt.dataset.d)); }));
  const keyMap = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
  const onKey = e => { const d = keyMap[e.code]; if (d === undefined) return; e.preventDefault(); pushDir(d); };
  q(".sn-x").addEventListener("click", close);

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (ov.classList.contains("hidden") || !ov.offsetParent) { last = 0; return; }
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
    if (phase === "play" && G) {
      simulate(dt);
      if (!endShown) {
        if (G.over) { if (performance.now() - G.overAt > 900) showEnd(); }
        else if (!G.me.alive && !spectate && performance.now() - G.me.diedAt > 900) showEnd();
      }
    }
    draw(now);
  }
  function open() {
    ov.classList.remove("hidden"); phase = "idle"; G = null; endShown = false; spectate = false;
    document.addEventListener("keydown", onKey); showMenu(); last = 0; if (!raf) raf = requestAnimationFrame(loop);
  }
  function close() {
    document.removeEventListener("keydown", onKey); ov.classList.add("hidden"); phase = "idle"; G = null; panel.innerHTML = "";
    cancelAnimationFrame(raf); raf = 0;
  }

  return {
    ob,
    update(t) { tongue.scale.x = 0.85 + 0.25 * Math.abs(Math.sin(t / 400)); },
    info(bb) { if (bb !== ob) return null; return { name: "🐍 貪吃蛇競技場・10 蛇混戰", acts: [{ label: "🐍 開始遊戲", fn: open }] }; },
    destroy() {
      close(); ov.remove(); ctx.root.remove(g);
      g.traverse(x => { x.geometry?.dispose?.(); const m = x.material; if (m && m.map) m.map.dispose?.(); });
    }
  };
}
