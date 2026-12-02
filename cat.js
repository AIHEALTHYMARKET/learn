/* ═════════ Q 版繪圖工具（取代像素風）═════════
   ・rect / disc：圓角、鮮豔、帶淺色描邊的色塊，舊的像素物件不用改就會變圓潤
   ・drawChar：Q 版貓咪角色（品種＝外型與花紋，毛色＝顏色）                        */

export const shade = (hex, f) => { const n = parseInt(String(hex).slice(1), 16), c = k => Math.max(0, Math.min(255, Math.round(((n >> k) & 255) * f))); return `rgb(${c(16)},${c(8)},${c(0)})`; };

// 把顏色調得更鮮豔（提高飽和度、稍微提亮），結果快取起來
const VC = new Map(), DC = new Map();
export function vivid(c) {
  if (typeof c !== "string" || c[0] !== "#" || c.length !== 7) return c;
  let v = VC.get(c); if (v) return v;
  const n = parseInt(c.slice(1), 16), r = (n >> 16 & 255) / 255, gg = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), d = mx - mn; let h = 0, s = 0, l = (mx + mn) / 2;
  if (d) { s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (gg - b) / d + (gg < b ? 6 : 0) : mx === gg ? (b - r) / d + 2 : (r - gg) / d + 4; h /= 6; }
  s = Math.min(1, s * 1.22 + 0.03); l = Math.min(0.93, l * 0.95 + 0.07);
  const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  let R, G, B;
  if (!s) R = G = B = l; else { const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; R = f(p, q, h + 1 / 3); G = f(p, q, h); B = f(p, q, h - 1 / 3); }
  v = "#" + [R, G, B].map(x => Math.round(x * 255).toString(16).padStart(2, "0")).join(""); VC.set(c, v); return v;
}
const edge = c => { if (c.length !== 7) return null; let d = DC.get(c); if (!d) { d = shade(c, 0.72); DC.set(c, d); } return d; };
const rr = (g, x, y, w, h, r) => { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

export function rect(g, c, x, y, w, h) {
  if (w <= 0 || h <= 0) return;
  c = vivid(c); g.fillStyle = c; g.beginPath(); rr(g, x, y, w, h, Math.min(w, h, 8) * 0.32); g.fill();
  const e = w >= 4 && h >= 4 ? edge(c) : null; if (e) { g.lineWidth = 0.5; g.strokeStyle = e; g.stroke(); }
}
export function disc(g, c, cx, cy, r) {
  c = vivid(c); g.beginPath(); g.arc(cx, cy, r, 0, 6.2832); g.fillStyle = c; g.fill();
  const e = r >= 4 ? edge(c) : null; if (e) { g.lineWidth = 0.6; g.strokeStyle = e; g.stroke(); }
}

const OUT = "#6b4040";
const ell = (g, x, y, rx, ry, f, s, lw = 0.7) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 6.2832); if (f) { g.fillStyle = f; g.fill(); } if (s) { g.lineWidth = lw; g.strokeStyle = s; g.stroke(); } };
const rrc = (g, x, y, w, h, r, f, s, lw = 0.7) => { g.beginPath(); rr(g, x, y, w, h, r); if (f) { g.fillStyle = f; g.fill(); } if (s) { g.lineWidth = lw; g.strokeStyle = s; g.stroke(); } };
const tri = (g, pts, f, s, lw = 0.8) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fillStyle = f; g.fill(); if (s) { g.lineWidth = lw; g.strokeStyle = s; g.stroke(); } };

// 貓咪品種：pat＝花紋；eye＝眼珠色；rx/ry＝臉型；其餘為特徵
export const BREEDS = {
  tabby: { pat: "stripe", eye: "#3a2a30" },
  lihua: { pat: "stripe", strong: 1, eye: "#7ad35c" },
  british: { pat: "none", eye: "#ffb42e", rx: 11.7, ry: 9.8 },
  calico: { pat: "calico", eye: "#3a2a30" },
  siamese: { pat: "points", eye: "#52aaff" },
  fold: { pat: "none", fold: 1, eye: "#ffb42e" },
  ragdoll: { pat: "soft", eye: "#6bb8ff" },
  persian: { pat: "none", eye: "#ff9a3d", rx: 11.7, ry: 8.8, fluffy: 1, flat: 1 },
  bengal: { pat: "spots", eye: "#7ad35c" },
  maine: { pat: "stripe", eye: "#8bd03d", tuft: 1, fluffy: 1, ruff: 1, rx: 11.4 },
  sphynx: { pat: "bald", eye: "#4cd1c0", bigEar: 1 }
};

/* ───────── Q 版貓咪角色（腳底座標 fy；可走路、翻面、坐下）───────── */
export function drawChar(g, cx, fy, L, t, walk = false, face = 1, sit = false) {
  const B = BREEDS[L.skin.breed] || BREEDS.tabby, bald = B.pat === "bald";
  const fur = vivid(L.fur.color), body = bald ? "#ffbdb2" : fur, lt = shade(body, 1.1), dkc = shade(body, 0.62);
  const pt = B.pat === "points" ? "#7b5742" : B.pat === "soft" ? "#a8958a" : null;
  const ph = walk ? Math.sin(t / 110) : 0, bob = sit ? 0 : walk ? -Math.abs(ph) * 1.3 : Math.sin(t / 500) * 0.45;
  const o = L.outfit, hc = L.hair ? vivid(L.hair.color) : null, st = L.hair?.style, acc = L.acc?.kind;
  const c1 = vivid(o.color), c2 = vivid(o.color2), c1d = shade(c1, 0.7);
  const rx = B.rx || 11, ry = B.ry || 9.3;
  g.save(); g.translate(cx, 0); if (face < 0) g.scale(-1, 1);
  g.lineJoin = "round"; g.lineCap = "round";
  ell(g, 0, fy - 0.5, 9.5, 2.2, "rgba(60,40,80,.2)");
  const by = fy, hy = by - 19 + bob + (sit ? 2 : 0), ty = by - 14 + bob * 0.5 + (sit ? 1.5 : 0);

  // 尾巴
  const tw = Math.sin(t / 240) * (walk ? 3.5 : 2.2);
  g.beginPath(); g.moveTo(5, by - 6); g.bezierCurveTo(13, by - 5, 14 + tw, by - 14, 10 + tw, by - 19);
  g.lineWidth = 4.8; g.strokeStyle = OUT; g.stroke(); g.lineWidth = 3.4; g.strokeStyle = body; g.stroke();
  if (pt || B.pat === "stripe") { g.beginPath(); g.moveTo(11.4 + tw * 0.85, by - 16.6); g.lineTo(10 + tw, by - 19); g.lineWidth = 3.4; g.strokeStyle = pt || dkc; g.stroke(); }

  // 長髮、鮑伯（頭後方）
  if (st === "long") rrc(g, -11.5, hy - 3, 23, 23, 9, hc, OUT);
  if (st === "bob") rrc(g, -11.5, hy - 4, 23, 14, 7, hc, OUT);

  // 腳
  const leg = (x, up) => ell(g, x, by - 2.4 - up, 3, 2.6, pt || body, OUT);
  if (sit) { ell(g, -3.8, by - 2, 3.6, 2.3, pt || body, OUT); ell(g, 3.8, by - 2, 3.6, 2.3, pt || body, OUT); }
  else { leg(-3.4, walk && ph > 0 ? 1.4 : 0); leg(3.4, walk && ph <= 0 ? 1.4 : 0); }

  // 身體＋衣服
  rrc(g, -6.2, ty, 12.4, 11.5, 5.5, body, OUT);
  if (o.kind === "dress" || o.kind === "hanbok") tri(g, [[-6, ty + 7], [6, ty + 7], [8.8, ty + 12.4], [-8.8, ty + 12.4]], o.kind === "hanbok" ? c2 : c1, c1d);
  rrc(g, -6.4, ty + 1.2, 12.8, 9.4, 5, c1, c1d);
  if (o.kind === "hoodie") { rrc(g, -4, ty + 7.4, 8, 3, 1.5, c2); ell(g, 0, ty + 1.6, 5, 2, c2, c1d); }
  if (o.kind === "shirt") { tri(g, [[-3.2, ty + 1.4], [0, ty + 4.8], [3.2, ty + 1.4]], "#fff", c1d); disc(g, "#ffffff", 0, ty + 7, 0.8); }
  if (o.kind === "suit") { tri(g, [[-3.2, ty + 1.4], [3.2, ty + 1.4], [0, ty + 9.5]], "#fff", c1d); rrc(g, -1, ty + 3.2, 2, 5.2, 0.9, c2); }
  if (o.kind === "dress") rrc(g, -6.4, ty + 6.4, 12.8, 1.8, 0.9, c2);
  if (o.kind === "hanbok") { tri(g, [[-1.8, ty + 3], [0, ty + 5.2], [1.8, ty + 3]], c2); rrc(g, -6.4, ty + 6.2, 12.8, 1.6, 0.8, "#fff"); }
  if (o.kind === "lab") { tri(g, [[-3.6, ty + 1.4], [0, ty + 5.5], [-1, ty + 1.4]], c2); tri(g, [[3.6, ty + 1.4], [0, ty + 5.5], [1, ty + 1.4]], c2); }
  if (o.kind === "robe") { rrc(g, -6.4, ty + 1.2, 3, 9.4, 1.5, c2); rrc(g, 3.4, ty + 1.2, 3, 9.4, 1.5, c2); }
  // 手
  const arm = (x, sw) => { ell(g, x, ty + 6 + sw, 2.1, 3.2, c1, c1d); ell(g, x * 1.03, ty + 8.8 + sw, 1.9, 1.8, pt || body, OUT); };
  const sw = sit ? Math.sin(t / 90) * 0.7 : walk ? ph * 1.6 : 0;
  arm(-7.2, sw); arm(7.2, -sw);
  if (acc === "badge") disc(g, "#ffd24a", -3.4, ty + 4.4, 1.7);
  if (B.ruff) ell(g, 0, hy + 9, 9.5, 3.6, lt, OUT);

  // 耳朵
  const eh = B.bigEar ? 15 : 12.2;
  for (const s of [-1, 1]) {
    const ec = pt || body;
    if (B.fold) { tri(g, [[s * 10.4, hy - 3.4], [s * 9.6, hy - 9.6], [s * 4.6, hy - 8.3]], ec, OUT); tri(g, [[s * 10.4, hy - 3.4], [s * 8.2, hy - 6.2], [s * 9.6, hy - 9.6]], shade(ec, 0.85), null); }
    else {
      tri(g, [[s * 10.6, hy - 2.6], [s * 3.2, hy - 8.6], [s * 8.8, hy - eh]], ec, OUT, 0.9);
      tri(g, [[s * 9, hy - 4.4], [s * 5.4, hy - 7.6], [s * 8.2, hy - eh + 3.2]], "#ff9eb5", null);
      if (B.tuft) { g.beginPath(); g.moveTo(s * 8.8, hy - eh); g.lineTo(s * 9.6, hy - eh - 3); g.moveTo(s * 8.8, hy - eh); g.lineTo(s * 7.2, hy - eh - 2.6); g.lineWidth = 0.9; g.strokeStyle = OUT; g.stroke(); }
    }
  }
  // 臉頰毛（波斯、緬因）
  if (B.fluffy) { ell(g, -9.6, hy + 4, 3.8, 3.3, body, OUT); ell(g, 9.6, hy + 4, 3.8, 3.3, body, OUT); }
  // 頭
  ell(g, 0, hy, rx, ry, body, OUT, 0.9);
  g.save(); g.beginPath(); g.ellipse(0, hy, rx, ry, 0, 0, 6.2832); g.clip();
  if (B.pat === "stripe") {
    const sc = B.strong ? dkc : shade(body, 0.7);
    g.strokeStyle = sc; g.lineWidth = B.strong ? 1.3 : 1; 
    for (const x of [-2.6, 0, 2.6]) { g.beginPath(); g.moveTo(x, hy - ry); g.lineTo(x * 0.9, hy - 5.4); g.stroke(); }
    for (const s of [-1, 1]) for (const dy of [0, 2.2]) { g.beginPath(); g.moveTo(s * rx, hy + 0.4 + dy); g.lineTo(s * 8, hy + 1 + dy); g.stroke(); }
  } else if (B.pat === "spots") {
    [[-6, -5, 1.4], [5.5, -6, 1.2], [-8, 0.5, 1.3], [8.3, 1.2, 1.4], [-3, -7.6, 1], [2.8, -7.4, 1.1], [7, -2.6, 1]].forEach(([x, y, r]) => ell(g, x, hy + y, r, r * 0.8, shade(body, 0.55)));
  } else if (B.pat === "calico") {
    ell(g, -6.4, hy - 4.6, 4.8, 4, "#ff9f43"); ell(g, 7, hy - 4, 4.2, 3.6, "#4a4658"); ell(g, 7.6, hy + 4.6, 2.6, 2, "#ff9f43");
  } else if (pt) {
    g.globalAlpha = B.pat === "points" ? 0.85 : 0.55; ell(g, 0, hy + 4.8, 7, 5.2, pt); ell(g, 0, hy - 8.8, 9, 3.6, pt); g.globalAlpha = 1;
  } else if (bald) {
    g.strokeStyle = "#e9948a"; g.lineWidth = 0.6;
    for (const x of [-3, 0, 3]) { g.beginPath(); g.moveTo(x - 1.4, hy - 6); g.quadraticCurveTo(x, hy - 7, x + 1.4, hy - 6); g.stroke(); }
  }
  g.restore();
  if (!pt && !bald) ell(g, 0, hy + 4.6, 4.8, 3.3, "rgba(255,255,255,.5)");

  // 臉：大眼睛、鼻子、嘴、鬍鬚、腮紅
  const ey = hy + (B.flat ? 0.2 : 0.8), ex = B.flat ? 4 : 4.4;
  for (const s of [-1, 1]) {
    if (t % 3300 < 130) { g.beginPath(); g.moveTo(s * ex - 2.4, ey + 0.6); g.quadraticCurveTo(s * ex, ey + 2.6, s * ex + 2.4, ey + 0.6); g.lineWidth = 0.9; g.strokeStyle = "#2b2233"; g.stroke(); continue; }
    ell(g, s * ex, ey, 2.7, 3.2, "#2b2233");
    ell(g, s * ex, ey + 0.3, 2.3, 2.8, B.eye);
    ell(g, s * ex, ey + 0.4, 1.2, 2.2, "#1b1424");
    ell(g, s * ex - 0.8, ey - 1.1, 1, 1, "#fff"); ell(g, s * ex + 0.9, ey + 1.2, 0.5, 0.5, "#fff");
  }
  const ny = hy + (B.flat ? 3.2 : 3.8);
  tri(g, [[-1.3, ny], [1.3, ny], [0, ny + 1.5]], "#ff6f8d", OUT, 0.4);
  g.beginPath(); g.moveTo(0, ny + 1.5); g.lineTo(0, ny + 2.4); g.moveTo(0, ny + 2.4); g.quadraticCurveTo(-1.5, ny + 4, -3, ny + 2.6); g.moveTo(0, ny + 2.4); g.quadraticCurveTo(1.5, ny + 4, 3, ny + 2.6);
  g.lineWidth = 0.6; g.strokeStyle = OUT; g.stroke();
  if (!bald) {
    g.lineWidth = 0.45; g.strokeStyle = "rgba(90,60,60,.6)"; g.beginPath();
    for (const s of [-1, 1]) { g.moveTo(s * 7, ny + 0.4); g.lineTo(s * 13, ny - 1); g.moveTo(s * 7, ny + 1.6); g.lineTo(s * 13, ny + 2.2); }
    g.stroke();
  }
  ell(g, -7.4, hy + 4.6, 2, 1.2, "rgba(255,110,150,.45)"); ell(g, 7.4, hy + 4.6, 2, 1.2, "rgba(255,110,150,.45)");

  // 髮型（貓咪也能換髮型）
  if (hc) {
    if (st === "short") { ell(g, 0, hy - 9, 4.6, 2.7, hc, OUT); ell(g, -3.6, hy - 8.2, 2.5, 1.9, hc, OUT); }
    else if (st === "bob" || st === "long") rrc(g, -8.8, hy - 9.4, 17.6, 4.6, 2.3, hc, OUT);
    else if (st === "spiky") { tri(g, [[-4.6, hy - 8.4], [-3.4, hy - 14.5], [-1, hy - 8.8]], hc, OUT); tri(g, [[-1.6, hy - 9], [0, hy - 15.5], [1.6, hy - 9]], hc, OUT); tri(g, [[1, hy - 8.8], [3.4, hy - 14.5], [4.6, hy - 8.4]], hc, OUT); }
    else if (st === "curly") { ell(g, -4, hy - 9.6, 3.2, 3, hc, OUT); ell(g, 4, hy - 9.6, 3.2, 3, hc, OUT); ell(g, 0, hy - 10.8, 3.6, 3.3, hc, OUT); }
    else if (st === "bun") { ell(g, 0, hy - 13, 3.6, 3.4, hc, OUT); ell(g, 0, hy - 9, 4.6, 2.5, hc, OUT); }
    else if (st === "mohawk") { tri(g, [[-1.8, hy - 8.6], [-0.2, hy - 15.5], [1.8, hy - 8.6]], hc, OUT); tri(g, [[-4.2, hy - 8.4], [-3, hy - 12.4], [-1.6, hy - 8.8]], hc, OUT); }
  }

  // 配飾
  if (acc === "glasses") { ell(g, -ex, ey, 3.7, 3.9, null, "#3a3a55", 0.9); ell(g, ex, ey, 3.7, 3.9, null, "#3a3a55", 0.9); g.beginPath(); g.moveTo(-ex + 3.6, ey); g.lineTo(ex - 3.6, ey); g.lineWidth = 0.8; g.stroke(); }
  if (acc === "phones") { g.beginPath(); g.arc(0, hy - 1, 11.8, Math.PI * 1.04, Math.PI * 1.96); g.lineWidth = 1.7; g.strokeStyle = "#3a3a55"; g.stroke(); rrc(g, -13.4, hy - 3, 3.2, 6.4, 1.5, "#ff5a7a", OUT); rrc(g, 10.2, hy - 3, 3.2, 6.4, 1.5, "#ff5a7a", OUT); }
  if (acc === "cap") { g.beginPath(); g.ellipse(0, hy - 4.8, 10.4, 6.8, 0, Math.PI, 0); g.closePath(); g.fillStyle = "#ff4d6d"; g.fill(); g.lineWidth = 0.8; g.strokeStyle = OUT; g.stroke(); rrc(g, -2, hy - 5.4, 13.5, 2.8, 1.4, "#d63354", OUT); disc(g, "#ffd24a", 0, hy - 11.2, 1.3); }
  if (acc === "bow") { tri(g, [[6.4, hy - 9], [11.2, hy - 12.6], [11.2, hy - 5.6]], "#ff6fb1", OUT, 0.6); tri(g, [[6.4, hy - 9], [1.6, hy - 12.6], [1.6, hy - 5.6]], "#ff6fb1", OUT, 0.6); disc(g, "#ff3d94", 6.4, hy - 9, 1.5); }
  if (acc === "halo") { g.globalAlpha = 0.35; ell(g, 0, hy - 15.6, 6.8, 1.8, null, "#8ef0ff", 3.4); g.globalAlpha = 1; ell(g, 0, hy - 15.6, 6.8, 1.8, null, "#7fe6ff", 1.3); }
  if (acc === "crown") {
    g.beginPath(); [[-6.2, hy - 8.4], [-6.8, hy - 14.6], [-3.2, hy - 11.4], [0, hy - 16], [3.2, hy - 11.4], [6.8, hy - 14.6], [6.2, hy - 8.4]].forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.closePath(); g.fillStyle = "#ffd24a"; g.fill(); g.lineWidth = 0.8; g.strokeStyle = "#c98a1a"; g.stroke();
    disc(g, "#ff4d6d", 0, hy - 11.2, 1.2); disc(g, "#4db8ff", -3.6, hy - 10, 0.9); disc(g, "#4db8ff", 3.6, hy - 10, 0.9);
  }
  g.restore();
}