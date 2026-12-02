/* ═════════ 水果合成遊戲庭（住宅區）═════════
   ・3D 遊戲庭：走進去出現「開始玩」，進入後開啟 2D 物理小遊戲（兩顆相同水果合成更大的水果，8 種）
   ・合成最大的 🍉 西瓜＝勝利；水果超出頂端虛線太久＝失敗
   ・次數、廣告、獎勵都由 game.js 透過 ctx.api 處理：
       api = { uid, info(), start(), watchAd(), reward(score, won), ask(msg) }
   ・info() 回傳 { left, free, played, adOk, adMsg, unlimited }：
       unlimited＝true 代表今天已完成每日學習任務，無限玩（畫面顯示「今日無限」，不顯示 999）
   ・【新】走進遊戲庭時，town.js 會切成「室內畫面」：草地、街道、別人的家、其他場館全部隱藏，屋頂也隱藏，
     只剩地板、遊戲機與三面牆；朝向鏡頭的那面牆會自動壓低（像娃娃屋）。回傳的 venue 給 town.js 使用。 */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { Bld, MAT } from "./world.js";
import { esc } from "./helpers.js";

export const FRUITS = [
  { n: "櫻桃", e: "🍒", r: 14, c: "#e63950" },
  { n: "草莓", e: "🍓", r: 19, c: "#ff5d73" },
  { n: "葡萄", e: "🍇", r: 25, c: "#9b5de5" },
  { n: "橘子", e: "🍊", r: 31, c: "#ff9f1c" },
  { n: "蘋果", e: "🍎", r: 39, c: "#e63946" },
  { n: "水蜜桃", e: "🍑", r: 48, c: "#ffb4a2" },
  { n: "鳳梨", e: "🍍", r: 58, c: "#f6c445" },
  { n: "西瓜", e: "🍉", r: 70, c: "#3aa655" }
];
const W = 300, H = 460, LINE = 100, GRAV = 1500, WIN_LV = FRUITS.length - 1;
const PTS = [1, 3, 6, 10, 15, 21, 28, 36];
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
export const HALL = { cx: 360, cz: 610, w: 120, d: 90 };   // 住宅區西南側（離湖、廣場都有一段距離）
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rollLv = () => { const r = Math.random() * 100; return r < 35 ? 0 : r < 65 ? 1 : r < 87 ? 2 : 3; };
// 次數文字：無限玩時顯示「今日無限」，否則顯示剩幾次
const leftTxt = i => i.unlimited ? "今日無限" : `今日剩 ${i.left} 次`;

/* ───────── 水果形狀與剛體物理 ─────────
   每種水果由幾個「碰撞圓」組成（單位尺寸），啟動時用取樣算出面積、質心與轉動慣量，
   再依目標面積縮放：最大的西瓜＝整個框的 4/9 面積，最小的櫻桃等效半徑 22，中間依等比排列。 */
const BOX_A = W * H, A_MAX = BOX_A * 4 / 9, A_MIN = Math.PI * 22 * 22, QA = Math.pow(A_MAX / A_MIN, 1 / (FRUITS.length - 1));
const SHAPES = [
  [[-0.52, 0.3, 0.5], [0.55, 0.42, 0.46]],                                            // 櫻桃（雙顆）
  [[0, -0.2, 0.75], [0, 0.35, 0.55], [0, 0.8, 0.32]],                                  // 草莓（上寬下尖）
  [[-0.45, -0.35, 0.47], [0.45, -0.35, 0.47], [0, 0.15, 0.5], [0, 0.72, 0.33]],        // 葡萄串
  [[0, 0, 1]],                                                                         // 橘子
  [[-0.33, -0.1, 0.7], [0.33, -0.1, 0.7], [0, 0.22, 0.75]],                            // 蘋果
  [[-0.12, 0.05, 0.92], [0.12, 0.05, 0.92]],                                           // 水蜜桃
  [[0, -0.3, 0.62], [0, 0.2, 0.68], [0, 0.7, 0.6], [0, -0.98, 0.34]],                  // 鳳梨（長形）
  [[-0.105, 0, 1], [0.105, 0, 1]]                                                      // 西瓜（橢圓）
];
const SH = SHAPES.map((cl, i) => {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  cl.forEach(([x, y, r]) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); });
  const st = 0.02, cell = st * st, pts = []; let A = 0, Sx = 0, Sy = 0;
  for (let y = y0 + st / 2; y < y1; y += st) for (let x = x0 + st / 2; x < x1; x += st) {
    if (cl.some(([cx, cy, r]) => (x - cx) * (x - cx) + (y - cy) * (y - cy) < r * r)) { A += cell; Sx += x * cell; Sy += y * cell; pts.push(x, y); }
  }
  const cx = Sx / A, cy = Sy / A; let I = 0;
  for (let k = 0; k < pts.length; k += 2) I += cell * ((pts[k] - cx) * (pts[k] - cx) + (pts[k + 1] - cy) * (pts[k + 1] - cy));
  const tgt = A_MAX * Math.pow(QA, i - (FRUITS.length - 1)), k = Math.sqrt(tgt / A);
  const loc = cl.map(([x, y, r]) => [(x - cx) * k, (y - cy) * k, r * k]);
  return { cl: loc, k, cx, cy, m: tgt, I: I * Math.pow(k, 4), rb: Math.max(...loc.map(([x, y, r]) => Math.hypot(x, y) + r)), eq: Math.sqrt(tgt / Math.PI) };
});
FRUITS.forEach((f, i) => { f.r = Math.round(SH[i].eq); });

const worldCl = o => { const c = Math.cos(o.a), s = Math.sin(o.a); o.cs = o.sh.cl.map(q => ({ x: o.x + q[0] * c - q[1] * s, y: o.y + q[0] * s + q[1] * c, r: q[2] })); };
const mkBody = (l, x, y, now, a = 0) => { const sh = SH[l], o = { l, sh, x, y, a, vx: 0, vy: 0, w: 0, m: sh.m, I: sh.I, born: now, age: 0, dead: false, cs: [] }; worldCl(o); return o; };
const impulse = (A, B, jx, jy, rax, ray, rbx, rby) => {
  A.vx -= jx / A.m; A.vy -= jy / A.m; A.w -= (rax * jy - ray * jx) / A.I;
  if (B) { B.vx += jx / B.m; B.vy += jy / B.m; B.w += (rbx * jy - rby * jx) / B.I; }
};
// 接觸：法線 n 由 A 指向 B（B 為 null＝靜止的牆／地板）
function contact(A, B, px, py, nx, ny, depth, first) {
  const ia = 1 / A.m, ib = B ? 1 / B.m : 0, is = ia + ib, cor = Math.max(0, depth - 0.3) * 0.7;
  const rax = px - A.x, ray = py - A.y, rbx = B ? px - B.x : 0, rby = B ? py - B.y : 0;
  A.x -= nx * cor * ia / is; A.y -= ny * cor * ia / is; if (B) { B.x += nx * cor * ib / is; B.y += ny * cor * ib / is; }
  const rel = () => [(B ? B.vx - B.w * rby : 0) - (A.vx - A.w * ray), (B ? B.vy + B.w * rbx : 0) - (A.vy + A.w * rax)];
  let [rvx, rvy] = rel(); const vn = rvx * nx + rvy * ny; if (vn >= 0) return;
  const cAn = rax * ny - ray * nx, cBn = B ? rbx * ny - rby * nx : 0, kn = ia + ib + cAn * cAn / A.I + (B ? cBn * cBn / B.I : 0);
  const e = first && vn < -200 ? 0.1 : 0, jn = -(1 + e) * vn / kn;
  impulse(A, B, nx * jn, ny * jn, rax, ray, rbx, rby);
  [rvx, rvy] = rel(); const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty;
  const cAt = rax * ty - ray * tx, cBt = B ? rbx * ty - rby * tx : 0, kt = ia + ib + cAt * cAt / A.I + (B ? cBt * cBt / B.I : 0);
  const jt = clamp(-vt / kt, -0.5 * jn, 0.5 * jn); impulse(A, B, tx * jt, ty * jt, rax, ray, rbx, rby);
}
// 推進物理；同級水果碰到就呼叫 onMerge(a, c) 取得合成後的新水果。回傳新的水果陣列
function stepBodies(B, dt, onMerge) {
  const SUB = 4, ITER = 5, h = dt / SUB;
  for (let s = 0; s < SUB; s++) {
    for (const o of B) {
      o.vy += GRAV * h; o.x += o.vx * h; o.y += o.vy * h; o.a += o.w * h; o.vx *= 0.9995; o.vy *= 0.9995; o.w *= 0.998;
      const sp = Math.hypot(o.vx, o.vy); if (sp > 1100) { o.vx *= 1100 / sp; o.vy *= 1100 / sp; }
      o.w = clamp(o.w, -18, 18);
    }
    const merges = [];
    for (let it = 0; it < ITER; it++) {
      const first = it === 0;
      for (const o of B) {
        if (o.dead) continue; worldCl(o);
        for (let i = 0; i < o.sh.cl.length; i++) {
          let c = o.cs[i];
          if (c.y + c.r > H) { contact(o, null, c.x, H, 0, 1, c.y + c.r - H, first); worldCl(o); c = o.cs[i]; }
          if (c.x - c.r < 0) { contact(o, null, 0, c.y, -1, 0, c.r - c.x, first); worldCl(o); c = o.cs[i]; }
          if (c.x + c.r > W) { contact(o, null, W, c.y, 1, 0, c.x + c.r - W, first); worldCl(o); }
        }
      }
      for (let i = 0; i < B.length; i++) {
        const a = B[i]; if (a.dead) continue;
        for (let j = i + 1; j < B.length; j++) {
          const c = B[j]; if (c.dead || a.dead) continue;
          if (Math.hypot(c.x - a.x, c.y - a.y) > a.sh.rb + c.sh.rb) continue;
          let touched = false;
          for (let p = 0; p < a.cs.length && !a.dead; p++) for (let q = 0; q < c.cs.length; q++) {
            const ca = a.cs[p], cc = c.cs[q], dx = cc.x - ca.x, dy = cc.y - ca.y, rs = ca.r + cc.r;
            if (dx * dx + dy * dy >= rs * rs) continue;
            if (a.l === c.l && a.l < WIN_LV) { a.dead = c.dead = true; merges.push([a, c]); break; }
            const d = Math.sqrt(dx * dx + dy * dy) || 0.01, nx = dx / d, ny = dy / d;
            contact(a, c, ca.x + nx * (ca.r - (rs - d) / 2), ca.y + ny * (ca.r - (rs - d) / 2), nx, ny, rs - d, first); touched = true;
            worldCl(a); worldCl(c);
          }
        }
      }
    }
    if (merges.length) { const news = merges.map(([a, c]) => onMerge(a, c)); B = B.filter(o => !o.dead).concat(news); }
  }
  return B;
}

/* ───────── 水果外觀（向量繪製，沒有圓外框；座標為單位尺寸）───────── */
const circ = (g, x, y, r, f) => { g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fillStyle = f; g.fill(); };
const rgrad = (g, x, y, r, c0, c1, c2) => { const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r * 1.05); gr.addColorStop(0, c0); gr.addColorStop(0.5, c1); gr.addColorStop(1, c2); return gr; };
const shine = (g, x, y, r) => { g.beginPath(); g.ellipse(x - r * 0.4, y - r * 0.45, r * 0.22, r * 0.12, -0.7, 0, 6.2832); g.fillStyle = "rgba(255,255,255,.5)"; g.fill(); };
const leaf = (g, x, y, len, ang, col = "#3fae4a") => { g.save(); g.translate(x, y); g.rotate(ang); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -len * 0.3, len, 0); g.quadraticCurveTo(len * 0.5, len * 0.3, 0, 0); g.fillStyle = col; g.fill(); g.restore(); };
const stemLn = (g, x0, y0, x1, y1, w, c) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = w; g.lineCap = "round"; g.strokeStyle = c; g.stroke(); };
const DRAW = [
  g => { // 櫻桃
    g.lineCap = "round"; g.lineWidth = 0.07; g.strokeStyle = "#4a7a2a"; g.beginPath(); g.moveTo(-0.5, -0.15); g.quadraticCurveTo(-0.2, -0.8, 0.1, -1.05); g.moveTo(0.55, -0.02); g.quadraticCurveTo(0.45, -0.7, 0.1, -1.05); g.stroke();
    leaf(g, 0.1, -1.05, 0.5, -0.4);
    for (const [x, y, r] of [[-0.52, 0.3, 0.5], [0.55, 0.42, 0.46]]) { circ(g, x, y, r, rgrad(g, x, y, r, "#ff9aa6", "#e63950", "#9c1230")); shine(g, x, y, r); }
  },
  g => { // 草莓
    const f = g.createLinearGradient(0, -0.9, 0, 1.1); f.addColorStop(0, "#ff6b7f"); f.addColorStop(1, "#d41f3b"); g.fillStyle = f;
    for (const [x, y, r] of [[0, -0.2, 0.75], [0, 0.35, 0.55], [0, 0.8, 0.32]]) { g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); }
    g.beginPath(); g.moveTo(-0.75, -0.2); g.lineTo(0.75, -0.2); g.lineTo(0.55, 0.35); g.lineTo(-0.55, 0.35); g.fill();
    g.beginPath(); g.moveTo(-0.55, 0.35); g.lineTo(0.55, 0.35); g.lineTo(0.32, 0.8); g.lineTo(-0.32, 0.8); g.fill();
    g.fillStyle = "#ffe27a"; for (const [x, y] of [[-0.4, -0.35], [0.4, -0.35], [0, -0.1], [-0.25, 0.25], [0.25, 0.25], [0, 0.55], [-0.5, 0], [0.5, 0]]) { g.beginPath(); g.ellipse(x, y, 0.05, 0.08, 0, 0, 6.2832); g.fill(); }
    leaf(g, 0, -0.85, 0.5, Math.PI - 0.4); leaf(g, 0, -0.85, 0.5, 0.4); leaf(g, 0, -0.85, 0.45, -Math.PI / 2); shine(g, -0.1, -0.3, 0.8);
  },
  g => { // 葡萄
    stemLn(g, 0, -0.85, 0.05, -1.2, 0.08, "#6b4a2a"); leaf(g, 0.03, -1.05, 0.55, -0.5);
    for (const [x, y, r] of [[0, 0.72, 0.33], [0, 0.15, 0.5], [-0.45, -0.35, 0.47], [0.45, -0.35, 0.47]]) { circ(g, x, y, r, rgrad(g, x, y, r, "#cfa5ff", "#8e44d6", "#4b1a8a")); shine(g, x, y, r); }
  },
  g => { // 橘子
    circ(g, 0, 0, 1, rgrad(g, 0, 0, 1, "#ffcf7a", "#ff9f1c", "#d9690a"));
    g.fillStyle = "rgba(255,255,255,.16)"; for (const [x, y] of [[-0.4, 0.2], [0.3, -0.3], [0.5, 0.35], [-0.1, 0.6], [-0.55, -0.35], [0.1, 0.05]]) { g.beginPath(); g.arc(x, y, 0.05, 0, 6.2832); g.fill(); }
    leaf(g, 0.02, -0.96, 0.5, -0.35); circ(g, 0, -0.96, 0.08, "#3a7d2a"); shine(g, 0, 0, 1);
  },
  g => { // 蘋果
    const f = g.createRadialGradient(-0.3, -0.4, 0.1, 0, 0.1, 1.2); f.addColorStop(0, "#ff8c8c"); f.addColorStop(0.5, "#e63946"); f.addColorStop(1, "#9a1424"); g.fillStyle = f;
    for (const [x, y, r] of [[-0.33, -0.1, 0.7], [0.33, -0.1, 0.7], [0, 0.22, 0.75]]) { g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); }
    g.beginPath(); g.ellipse(0, -0.55, 0.22, 0.1, 0, 0, 6.2832); g.fillStyle = "rgba(110,10,20,.5)"; g.fill();
    stemLn(g, 0, -0.55, 0.06, -0.98, 0.07, "#6b4a2a"); leaf(g, 0.06, -0.85, 0.5, -0.5); shine(g, -0.1, -0.1, 0.9);
  },
  g => { // 水蜜桃
    const f = g.createRadialGradient(-0.35, -0.4, 0.1, 0, 0.05, 1.15); f.addColorStop(0, "#ffe6d6"); f.addColorStop(0.5, "#ffb4a2"); f.addColorStop(1, "#ee7d70"); g.fillStyle = f;
    g.beginPath(); g.ellipse(0, 0.05, 1.04, 0.93, 0, 0, 6.2832); g.fill();
    g.beginPath(); g.moveTo(0, -0.85); g.quadraticCurveTo(-0.3, 0.05, 0, 0.9); g.lineWidth = 0.05; g.strokeStyle = "rgba(200,90,80,.45)"; g.stroke();
    leaf(g, 0.05, -0.85, 0.55, -0.3); shine(g, 0, 0, 1);
  },
  g => { // 鳳梨
    const f = g.createLinearGradient(-0.7, -0.9, 0.7, 1.3); f.addColorStop(0, "#ffd95a"); f.addColorStop(1, "#f09a20");
    g.save(); g.beginPath(); g.ellipse(0, 0.2, 0.68, 1.12, 0, 0, 6.2832); g.fillStyle = f; g.fill(); g.clip();
    g.lineWidth = 0.04; g.strokeStyle = "rgba(140,80,10,.45)"; g.beginPath();
    for (let i = -8; i <= 8; i++) { g.moveTo(-1, 0.2 + i * 0.34 - 1); g.lineTo(1, 0.2 + i * 0.34 + 1); g.moveTo(-1, 0.2 + i * 0.34 + 1); g.lineTo(1, 0.2 + i * 0.34 - 1); }
    g.stroke(); g.restore();
    [[-2.3, 0.65, "#2f8f45"], [-0.85, 0.65, "#2f8f45"], [-1.95, 0.8, "#3fae4a"], [-1.2, 0.8, "#3fae4a"], [-1.57, 0.95, "#4fc15a"]].forEach(([a, l, c]) => leaf(g, 0, -0.85, l, a, c));
    shine(g, 0, 0.2, 1);
  },
  g => { // 西瓜（整顆）
    g.beginPath(); g.ellipse(0, 0, 1.105, 1, 0, 0, 6.2832); const f = g.createRadialGradient(-0.4, -0.45, 0.1, 0, 0, 1.3); f.addColorStop(0, "#5ccf6e"); f.addColorStop(0.55, "#2f9e44"); f.addColorStop(1, "#1b6b30"); g.fillStyle = f; g.fill();
    g.save(); g.clip(); g.lineCap = "round"; g.lineWidth = 0.13; g.strokeStyle = "rgba(20,90,35,.55)";
    for (let k = -0.8; k <= 0.81; k += 0.4) { g.beginPath(); g.moveTo(k * 1.1, -1.05); g.quadraticCurveTo(k * 1.1 * 1.6, 0, k * 1.1, 1.05); g.stroke(); }
    g.restore(); stemLn(g, 0, -0.97, 0.05, -1.2, 0.09, "#6b4a2a"); shine(g, 0, 0, 1.1);
  }
];

let cssDone = false;
function injectCss() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement("style"); s.id = "frCss";
  s.textContent = `.fr-ov{position:absolute;inset:0;z-index:8;display:flex;flex-direction:column;background:linear-gradient(180deg,#2a1b4d,#16213e);color:#fff;border-radius:14px;overflow:hidden;user-select:none;-webkit-user-select:none}
.fr-top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:#0006;font-size:13px;font-weight:800}
.fr-top button{width:32px;height:32px;border-radius:50%;border:0;background:#ffffff26;color:#fff;font-size:18px;line-height:1;padding:0}
.fr-left{font-size:11px;color:#ffe08a}
.fr-hud{display:flex;justify-content:space-between;align-items:center;padding:4px 12px;font-size:12px;font-weight:700;color:#d9d2f2}
.fr-hud b{color:#ffd24a;font-size:16px;font-variant-numeric:tabular-nums}
.fr-nx span{font-size:22px;vertical-align:middle}
.fr-stage{flex:1;min-height:0;display:grid;place-items:center;padding:2px 6px;overflow:hidden}
.fr-stage canvas{display:block;border-radius:14px;touch-action:none;cursor:pointer}
.fr-chain{display:flex;justify-content:center;align-items:center;gap:2px;padding:5px 4px 8px;font-size:15px}
.fr-chain i,.fr-row i{font-style:normal;color:#ffffff66;font-size:10px}
.fr-panel{position:absolute;inset:0;z-index:2;background:#0b0f1fe8;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:20px;text-align:center}
.fr-panel h3{margin:0;font-size:22px}
.fr-panel p{margin:0;font-size:13px;line-height:1.7;color:#cfc8ea;max-width:300px}
.fr-big{font-size:46px;line-height:1}
.fr-row{display:flex;gap:2px;align-items:center;justify-content:center;font-size:21px}
.fr-btns{display:flex;flex-direction:column;gap:8px;width:100%;max-width:260px;margin-top:4px}
.fr-btn{border:0;border-radius:12px;padding:12px 14px;font-weight:800;font-size:14px;background:linear-gradient(135deg,#ffe03a,#f0a800);color:#3a2600}
.fr-btn.alt{background:#ffffff1f;color:#fff;border:1px solid #ffffff44}
.fr-btn:disabled{opacity:.45}
.fr-panel .fr-small{font-size:11px;color:#9aa6bb}
.fr-panel .fr-unl{display:inline-block;font-size:12px;font-weight:800;color:#3a2600;background:linear-gradient(135deg,#ffe03a,#f0a800);border-radius:20px;padding:4px 12px}`;
  document.head.appendChild(s);
}

function labelPlane(text, w, h, pw, ph, bg, fg) {
  const cv = document.createElement("canvas"); cv.width = pw; cv.height = ph; const x = cv.getContext("2d");
  x.fillStyle = bg; x.fillRect(0, 0, pw, ph); x.fillStyle = fg; x.font = `bold ${Math.round(ph * 0.5)}px ${EMOJI_FONT}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, pw / 2, ph / 2 + 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
}

export function createFruity(ctx) {
  injectCss();
  const api = ctx.api || null;
  const { cx, cz, w, d } = HALL, x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, WH = 34;
  const cg = new THREE.Group(); ctx.root.add(cg);

  /* ───────── 3D 遊戲庭 ───────── */
  const b = new Bld(), rf = new Bld();
  b.box("#e8d9b0", w + 14, 1.2, d + 14, cx, 0, cz);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) b.box((i + j) % 2 ? "#ffe9b8" : "#ffd4e1", 20, 0.6, 22.5, x0 + 10 + i * 20, 1.2, z0 + 11.25 + j * 22.5);
  /* 三面牆做成獨立物件（室內畫面時，朝鏡頭那面會壓低）：後牆（北）、左牆（西）、右牆（東）；前面是開放的柱廊 */
  const wallDefs = [];
  const mkWall = (nx, nz, fn) => {
    const wb = new Bld(); fn(wb); const gr = new THREE.Group(); gr.position.y = 1.2; gr.add(wb.mesh()); cg.add(gr);
    wallDefs.push({ nx, nz, low: lo => { gr.scale.y = lo ? 4 / WH : 1; } });
  };
  mkWall(0, -1, wb => { wb.box("#ffc6d9", w, WH, 3, cx, 0, z0); for (let k = 0; k < 6; k++) wb.box("#ffffff", 8, WH - 8, 0.4, x0 + 10 + k * 20, 3.8, z0 + 1.8); });
  mkWall(-1, 0, wb => { wb.box("#ffc6d9", 3, WH, d, x0, 0, cz); });
  mkWall(1, 0, wb => { wb.box("#ffc6d9", 3, WH, d, x1, 0, cz); });
  for (const px of [x0, x1]) { b.cyl("#fff3c4", 3.2, WH + 2, px, 1.2, z1); b.ball("#ffd24a", 3.8, px, WH + 4, z1); }
  b.box("#6b3fa0", 74, 12, 2, cx, WH - 12, z1 + 1);
  for (const px of [x0 + 12, x1 - 12]) { b.box("#c0703a", 14, 6, 8, px, 1.2, z1 - 6); b.box("#3fae4a", 12, 2, 6, px, 7.2, z1 - 6); b.ball("#ff6fa5", 2.4, px - 3, 10.6, z1 - 6); b.ball("#ffd24a", 2.4, px + 3, 11, z1 - 6); }
  // 後牆展示架：8 種水果由小到大
  b.box("#8a5a2a", w - 14, 2, 8, cx, 15, z0 + 6);
  FRUITS.forEach((f, i) => { const r = 2 + i * 0.7; b.ball(f.c, r, x0 + 12 + i * ((w - 24) / 7), 16 + r, z0 + 6); });
  // 遊戲機
  b.box("#7b5cff", 30, 40, 16, cx, 1.2, z0 + 6); b.box("#2b2f3a", 26, 22, 1, cx, 16, z0 + 14.2); b.box("#ffd24a", 30, 5, 17, cx, 36.2, z0 + 6);
  for (const sx of [-8, 0, 8]) b.ball(["#ff5a7a", "#ffd24a", "#5fd3ff"][sx / 8 + 1], 1.6, cx + sx, 13, z0 + 15);
  // 懶骨頭
  b.ell("#ff8fb8", 7, 4, 7, x0 + 14, 5, cz + 12); b.ell("#8fd0ff", 7, 4, 7, x1 - 14, 5, cz + 12);
  // 屋頂（走進去會變透明；室內畫面時直接隱藏）
  rf.box("#ff7aa2", w + 16, 4, d + 16, cx, WH + 1.2, cz);
  for (let k = 0; k < 7; k++) rf.box("#ffffff", 8, 0.8, d + 16, x0 - 4 + k * 20, WH + 5.2, cz);
  FRUITS.forEach((f, i) => { const r = 3 + i * 1.25; rf.ball(f.c, r, x0 + 6 + i * ((w - 12) / 7), WH + 5.2 + r, z1 + 2); });
  rf.ball("#3aa655", 11, cx, WH + 16, cz - 12); rf.ball("#2e8b46", 4, cx - 5, WH + 24, cz - 12);
  const roofMat = MAT.clone(); roofMat.transparent = true; roofMat.side = THREE.DoubleSide;
  const solid = b.mesh(); solid.castShadow = true; cg.add(solid);
  const roof = rf.mesh(roofMat, false); roof.castShadow = false; cg.add(roof);
  const sign = labelPlane("🍉 水果合成遊戲庭", 70, 10.6, 512, 80, "#6b3fa0", "#ffe27a"); sign.position.set(cx, WH - 12 + 6, z1 + 2.2); cg.add(sign);
  // 遊戲機螢幕
  const sc = document.createElement("canvas"); sc.width = 128; sc.height = 92; const sx = sc.getContext("2d"), stx = new THREE.CanvasTexture(sc); stx.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(24, 17), new THREE.MeshBasicMaterial({ map: stx })); screen.position.set(cx, 26.5, z0 + 14.8); cg.add(screen);
  let lastF = -1, venueOn = false;
  const drawScreen = f => {
    sx.fillStyle = "#15122b"; sx.fillRect(0, 0, 128, 92); sx.textAlign = "center"; sx.textBaseline = "middle";
    sx.fillStyle = "#ffd24a"; sx.font = `bold 13px ${EMOJI_FONT}`; sx.fillText("FRUIT MERGE", 64, 12);
    FRUITS.forEach((fr, i) => { const on = i === f % FRUITS.length; sx.font = `${on ? 26 : 15}px ${EMOJI_FONT}`; sx.fillText(fr.e, 10 + i * 15.5, on ? 52 : 56); });
    sx.fillStyle = "#9aa6bb"; sx.font = `10px ${EMOJI_FONT}`; sx.fillText("PRESS START", 64, 82); stx.needsUpdate = true;
  };
  drawScreen(0);

  ctx.solids.push([x0 - 2, z0 - 2, x1 + 2, z0 + 3], [x0 - 2, z0 - 2, x0 + 3, z1], [x1 - 3, z0 - 2, x1 + 2, z1], [cx - 16, z0 + 4, cx + 16, z0 + 24]);
  const ob = { fruity: 1, sx: cx, sy: cz + 12, fx: cx, fz: z0 + 14, r: 34 };
  ctx.proxy(ob, 34, 46, 22, cx, 23, z0 + 14); ctx.addMarker(ob, 52); ctx.label("🍉 水果遊戲庭", cx, WH + 26, cz);

  /* ───────── 遊戲介面 ───────── */
  const ov = document.createElement("div"); ov.className = "fr-ov hidden";
  ov.innerHTML = `<div class="fr-top"><button type="button" class="fr-x" aria-label="離開">×</button><b>🍉 水果合成</b><span class="fr-left"></span></div>
<div class="fr-hud"><div>分數 <b class="fr-sc">0</b></div><div>最高 <b class="fr-best">0</b></div><div class="fr-nx">下一個 <span>–</span></div></div>
<div class="fr-stage"><canvas></canvas></div>
<div class="fr-chain">${FRUITS.map(f => `<span title="${f.n}">${f.e}</span>`).join("<i>›</i>")}</div>
<div class="fr-panel hidden"></div>`;
  ctx.uiRoot.appendChild(ov);
  const q = s => ov.querySelector(s), cv = q("canvas"), g = cv.getContext("2d"), panel = q(".fr-panel");

  let B = [], phase = "idle", cur = 0, nxt = 0, aimX = W / 2, cool = 0, score = 0, overT = 0, won = false, effects = [], best = 0, raf = 0, last = 0, endT = 0, sizeKey = "";
  const bestKey = () => "unfinished.fruity.best." + (api && api.uid || "");
  const loadBest = () => { try { best = Number(localStorage.getItem(bestKey())) || 0; } catch (_) { best = 0; } };
  const saveBest = () => { try { localStorage.setItem(bestKey(), String(best)); } catch (_) { /* 忽略 */ } };

  function fit() {
    const st = q(".fr-stage"), aw = st.clientWidth - 12, ah = st.clientHeight - 4; if (aw < 50 || ah < 50) return;
    const s = Math.min(aw / W, ah / H), dp = Math.min(window.devicePixelRatio || 1, 2), key = s.toFixed(3) + "|" + dp; if (key === sizeKey) return; sizeKey = key;
    cv.style.width = Math.round(W * s) + "px"; cv.style.height = Math.round(H * s) + "px"; cv.width = Math.round(W * s * dp); cv.height = Math.round(H * s * dp);
  }
  function updateHud() {
    q(".fr-sc").textContent = score; q(".fr-best").textContent = best;
    q(".fr-nx span").textContent = phase === "play" ? FRUITS[nxt].e : "–";
    const i = api ? api.info() : null; q(".fr-left").textContent = i ? leftTxt(i) : "";
  }

  /* 物理：依形狀的剛體（會旋轉、滾動）；同級相碰就合成 */
  function step(dt, now) {
    B = stepBodies(B, dt, (a, c) => {
      const nl = a.l + 1, nb = mkBody(nl, (a.x + c.x) / 2, (a.y + c.y) / 2, now, a.a);
      nb.vx = (a.vx + c.vx) * 0.25; nb.vy = (a.vy + c.vy) * 0.25; nb.w = (a.w + c.w) * 0.25; nb.age = Math.max(a.age, c.age);
      score += PTS[nl]; effects.push({ x: nb.x, y: nb.y, t0: now, txt: "+" + PTS[nl], col: FRUITS[nl].c });
      if (nl === WIN_LV) won = true; return nb;
    });
    updateHud();
  }
  function update(dt, now) {
    cool = Math.max(0, cool - dt); step(dt, now);
    let over = false; for (const o of B) { o.age += dt; if (o.age > 1 && o.cs.some(c => c.y - c.r < LINE)) over = true; }
    overT = over ? overT + dt : Math.max(0, overT - dt * 2);
    if (won) end(true, now); else if (overT > 1.8) end(false, now);
  }
  function end(w2, now) {
    if (phase !== "play") return; phase = "ending";
    if (w2) effects.push({ x: W / 2, y: H / 2, t0: now, txt: "🍉 大西瓜！", col: "#3aa655" });
    let coins = 0; try { coins = api ? api.reward(score, w2) | 0 : 0; } catch (_) { coins = 0; }
    if (score > best) { best = score; saveBest(); }
    updateHud(); clearTimeout(endT); endT = setTimeout(() => { phase = "end"; showPanel("end", { won: w2, coins }); updateHud(); }, w2 ? 1300 : 700);
  }
  function drop() {
    if (phase !== "play" || cool > 0) return;
    B.push(mkBody(cur, aimX, SH[cur].rb + 6, performance.now(), (Math.random() - 0.5) * 0.6)); cur = nxt; nxt = rollLv(); cool = 0.5; updateHud();
  }
  function startGame() {
    if (api && !api.start()) { showPanel(phase === "end" ? "end" : "menu", {}); return; }
    B = []; effects = []; score = 0; overT = 0; won = false; cur = rollLv(); nxt = rollLv(); cool = 0.3; aimX = W / 2; phase = "play";
    panel.classList.add("hidden"); panel.innerHTML = ""; updateHud();
  }

  function showPanel(kind, dd = {}) {
    const i = api ? api.info() : { left: 99, free: 3, played: 0, adOk: false, adMsg: "", unlimited: false };
    const chain = FRUITS.map(f => `<span>${f.e}</span>`).join("<i>›</i>");
    let head, body;
    if (kind === "menu") { head = `<div class="fr-big">🍉</div><h3>水果合成</h3>`; body = `<div class="fr-row">${chain}</div><p>兩顆相同的水果碰在一起，會合成更大的水果。合成出最大的 🍉 西瓜就獲勝；水果堆超過頂端虛線太久就輸了！</p>`; }
    else { head = dd.won ? `<div class="fr-big">🎉</div><h3>合成了大西瓜！</h3>` : `<div class="fr-big">💥</div><h3>水果堆太高了</h3>`; body = `<p>本局分數 <b style="color:#ffd24a;font-size:22px">${score}</b>${dd.coins ? `<br>獲得 ${dd.coins} coin` : ""}</p>`; }
    const unl = i.unlimited ? `<span class="fr-unl">🎮 今日任務已完成・無限玩</span>` : "";
    let btns;
    if (i.left > 0) btns = `<button type="button" class="fr-btn" data-go>${kind === "menu" ? "開始遊戲" : "再玩一次"}（${i.unlimited ? "今日無限" : `剩 ${i.left} 次`}）</button>`;
    else btns = `<p class="fr-small">今天的 ${i.free} 次免費機會用完了</p><button type="button" class="fr-btn" data-ad ${i.adOk ? "" : "disabled"}>📺 看廣告再玩一次</button>${i.adMsg ? `<p class="fr-small">${esc(i.adMsg)}</p>` : ""}<p class="fr-small">完成社區任務官的每日學習任務，今天就能無限玩！</p>`;
    panel.innerHTML = `${head}${body}${unl}<div class="fr-btns">${btns}<button type="button" class="fr-btn alt" data-x>離開</button></div><p class="fr-small">${i.unlimited ? `今日已玩 ${i.played} 次・明天恢復每天 ${i.free} 次免費` : `每天免費 ${i.free} 次・今日已玩 ${i.played} 次・看完指定課程可再玩`}</p>`;
    panel.classList.remove("hidden");
    panel.querySelector("[data-go]")?.addEventListener("click", startGame);
    panel.querySelector("[data-ad]")?.addEventListener("click", async () => { try { if (api && await api.watchAd()) close(); } catch (e) { console.warn(e); } });
    panel.querySelector("[data-x]").addEventListener("click", close);
  }

  /* ───────── 繪圖 ───────── */
  const rrect = (x, y, ww, hh, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + hh, r); g.arcTo(x + ww, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath(); };
  function fruitAt(l, x, y, ang, al, sc = 1) {
    const sh = SH[l]; g.save(); g.globalAlpha = al; g.translate(x, y); g.rotate(ang); g.scale(sh.k * sc, sh.k * sc); g.translate(-sh.cx, -sh.cy); DRAW[l](g); g.restore();
  }
  function draw(now) {
    fit(); if (!cv.width) return;
    g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); g.clearRect(0, 0, W, H);
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#fff6dc"); bg.addColorStop(1, "#ffe0a8"); g.fillStyle = bg; rrect(0, 0, W, H, 14); g.fill();
    g.save(); rrect(0, 0, W, H, 14); g.clip();
    g.fillStyle = "rgba(255,90,90,.07)"; g.fillRect(0, 0, W, LINE);
    g.setLineDash([8, 6]); g.lineWidth = 2; g.strokeStyle = overT > 0 ? `rgba(230,40,40,${0.55 + 0.45 * Math.sin(now / 90)})` : "rgba(220,80,80,.55)";
    g.beginPath(); g.moveTo(0, LINE); g.lineTo(W, LINE); g.stroke(); g.setLineDash([]);
    if (phase === "play") {
      const sy = SH[cur].rb + 6; g.setLineDash([3, 6]); g.lineWidth = 1.5; g.strokeStyle = "rgba(80,50,20,.25)"; g.beginPath(); g.moveTo(aimX, sy + SH[cur].rb); g.lineTo(aimX, H); g.stroke(); g.setLineDash([]);
      fruitAt(cur, aimX, sy, 0, cool > 0 ? 0.35 : 1);
    }
    for (const o of B) { const t = (now - o.born) / 200, s = t < 1 ? 0.7 + 0.3 * t + 0.22 * Math.sin(Math.PI * t) : 1; fruitAt(o.l, o.x, o.y, o.a, 1, s); }
    effects = effects.filter(e => now - e.t0 < 900);
    for (const e of effects) { const u = (now - e.t0) / 900; g.globalAlpha = 1 - u; g.lineWidth = 3; g.strokeStyle = e.col; g.beginPath(); g.arc(e.x, e.y, 16 + u * 44, 0, 6.2832); g.stroke(); g.font = `900 20px ${EMOJI_FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = e.col; g.strokeStyle = "#fff"; g.lineWidth = 3; g.strokeText(e.txt, e.x, e.y - u * 34); g.fillText(e.txt, e.x, e.y - u * 34); g.globalAlpha = 1; }
    g.restore(); g.lineWidth = 3; g.strokeStyle = "#c9954a"; rrect(1.5, 1.5, W - 3, H - 3, 14); g.stroke();
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (ov.classList.contains("hidden") || !ov.offsetParent) { last = 0; return; }
    const dt = last ? Math.min(0.033, (now - last) / 1000) : 0.016; last = now;
    if (phase === "play") update(dt, now);
    draw(now);
  }

  /* ───────── 操作：移動＝瞄準，放開／點一下＝丟下 ───────── */
  const aimFrom = e => { if (phase !== "play") return; const r = cv.getBoundingClientRect(), rr = SH[cur].rb; aimX = clamp((e.clientX - r.left) / r.width * W, rr + 2, W - rr - 2); };
  cv.addEventListener("pointerdown", e => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 忽略 */ } aimFrom(e); });
  cv.addEventListener("pointermove", aimFrom);
  cv.addEventListener("pointerup", e => { aimFrom(e); drop(); });
  q(".fr-x").addEventListener("click", () => {
    if (phase === "play" && api && api.ask) {
      const i = api.info();
      api.ask(i.unlimited ? "離開會結束這一局，確定要離開嗎？" : "離開會結束這一局（今日次數不會退還），確定要離開嗎？").then(ok => { if (ok) close(); });
    } else close();
  });

  function open() {
    clearTimeout(endT); ov.classList.remove("hidden"); phase = "idle"; B = []; effects = []; score = 0; overT = 0; won = false; sizeKey = "";
    loadBest(); updateHud(); showPanel("menu"); fit(); last = 0; if (!raf) raf = requestAnimationFrame(loop);
  }
  function close() { clearTimeout(endT); ov.classList.add("hidden"); phase = "idle"; cancelAnimationFrame(raf); raf = 0; panel.innerHTML = ""; }

  /* 給 town.js「場館室內模式」用：範圍（半寬 hw、半深 hd）、取景大小（w、d、h）、三面可壓低的牆、開關 */
  const venue = {
    id: "fruity", cx, cz, hw: w / 2, hd: d / 2, w: w + 14, d: d + 14, h: WH, group: ctx.root, walls: wallDefs,
    set: on => { venueOn = on; if (!on) wallDefs.forEach(wd => wd.low(false)); }
  };

  return {
    ob, venue,
    update(t, now) {
      const p = ctx.getPos(), inside = Math.abs(p.x - cx) < w / 2 + 4 && p.y > z0 - 4 && p.y < z1 + 4;
      roofMat.opacity += ((inside ? 0.12 : 0.96) - roofMat.opacity) * 0.15;
      roof.visible = !venueOn;                         // 室內畫面時屋頂直接隱藏
      const f = Math.floor(t / 700); if (f !== lastF) { lastF = f; drawScreen(f); }
    },
    info() {
      const i = api ? api.info() : null;
      return { name: `🍉 水果合成遊戲庭${i ? `・${leftTxt(i)}` : ""}`, acts: [{ label: "🍉 開始玩", fn: open }] };
    },
    destroy() {
      close(); ov.remove(); ctx.root.remove(cg);
      cg.traverse(x => { x.geometry?.dispose?.(); const m = x.material; if (m && m !== MAT) { m.map?.dispose?.(); m.dispose?.(); } });
    }
  };
}
