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
const line = (g, x1, y1, qx, qy, x2, y2, s, lw) => { g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(qx, qy, x2, y2); g.lineWidth = lw; g.strokeStyle = s; g.stroke(); };
// 顏色混合：a 往 b 靠近 k（0~1），回傳 #rrggbb
const mix = (a, b, k) => { const A = parseInt(a.slice(1), 16), Z = parseInt(b.slice(1), 16); return "#" + [16, 8, 0].map(s => Math.round(((A >> s) & 255) * (1 - k) + ((Z >> s) & 255) * k).toString(16).padStart(2, "0")).join(""); };

// 貓咪品種：pat＝花紋；eye＝眼珠色；rx/ry＝臉型；其餘為特徵
export const BREEDS = {
  tabby:   { pat: "stripe", eye: "#e0a02c" },
  lihua:   { pat: "stripe", strong: 1, eye: "#9ccf45" },
  british: { pat: "none", eye: "#f59a1c", rx: 12.6, ry: 10.2, chubby: 1, smallEar: 1 },
  calico:  { pat: "calico", eye: "#a8c23c" },
  siamese: { pat: "points", eye: "#3f9cf5", rx: 11.2, bigEar: 1, slim: 1 },
  fold:    { pat: "none", fold: 1, eye: "#e8962a", rx: 12.2, ry: 10.2, chubby: 1 },
  ragdoll: { pat: "soft", eye: "#4aa8ff", fluffy: 1, ruff: 1 },
  persian: { pat: "none", eye: "#f08a2c", rx: 12, ry: 9.8, fluffy: 1, ruff: 1, flat: 1, smallEar: 1 },
  bengal:  { pat: "spots", eye: "#8fcf4a" },
  maine:   { pat: "stripe", eye: "#b5c93a", tuft: 1, fluffy: 1, ruff: 1, bigEar: 1, rx: 11.8 },
  sphynx:  { pat: "bald", eye: "#48c4c0", bigEar: 1, rx: 11, slim: 1 }
};

/* 頭形：上圓、臉頰鼓鼓的；長毛貓的臉頰是一撮一撮的毛 */
const headPath = (g, hy, rx, ry, B) => {
  const k = B.chubby ? 1.1 : B.slim ? 0.93 : 1.04;
  g.beginPath(); g.moveTo(0, hy - ry);
  for (const s of [1, -1]) {
    // 右半邊由上往下畫，左半邊由下往上畫，路徑才會接得起來
    if (s === 1) {
      g.bezierCurveTo(rx * 0.62, hy - ry, rx, hy - ry * 0.6, rx, hy + 0.6);
      if (B.fluffy) {
        g.quadraticCurveTo(rx + 0.6, hy + 3, rx + 2.6, hy + 4.6); g.quadraticCurveTo(rx + 0.6, hy + 4.8, rx - 0.2, hy + 5);
        g.quadraticCurveTo(rx, hy + 6.4, rx + 0.8, hy + 7.8); g.quadraticCurveTo(rx * 0.55, hy + ry + 0.4, 0, hy + ry);
      } else g.bezierCurveTo(rx * k, hy + ry * 0.72, rx * 0.6, hy + ry, 0, hy + ry);
    } else {
      if (B.fluffy) {
        g.quadraticCurveTo(-rx * 0.55, hy + ry + 0.4, -rx - 0.8, hy + 7.8); g.quadraticCurveTo(-rx, hy + 6.4, -rx + 0.2, hy + 5);
        g.quadraticCurveTo(-rx - 0.6, hy + 4.8, -rx - 2.6, hy + 4.6); g.quadraticCurveTo(-rx - 0.6, hy + 3, -rx, hy + 0.6);
      } else g.bezierCurveTo(-rx * 0.6, hy + ry, -rx * k, hy + ry * 0.72, -rx, hy + 0.6);
      g.bezierCurveTo(-rx, hy - ry * 0.6, -rx * 0.62, hy - ry, 0, hy - ry);
    }
  }
  g.closePath();
};

/* ───────── Q 版貓咪角色（腳底座標 fy；可走路、翻面、坐下）───────── */
export function drawChar(g, cx, fy, L, t, walk = false, face = 1, sit = false) {
  const key = BREEDS[L.skin.breed] ? L.skin.breed : "tabby";
  const B = BREEDS[key], bald = B.pat === "bald", calico = B.pat === "calico";
  const fur = vivid(L.fur.color);
  // 三花是白底；無毛貓固定粉膚色
  const body = bald ? "#f6c3b4" : calico ? mix(fur, "#ffffff", 0.82) : fur;
  const lt = mix(body, "#ffffff", 0.45), dkc = shade(body, 0.62), soft = mix(body, "#ffffff", 0.78);
  const pt = B.pat === "points" ? "#6f4e3e" : B.pat === "soft" ? "#a28b80" : null;
  const stripeC = shade(body, B.strong ? 0.55 : 0.72);
  const ph = walk ? Math.sin(t / 110) : 0, bob = sit ? 0 : walk ? -Math.abs(ph) * 1.3 : Math.sin(t / 500) * 0.45;
  const o = L.outfit, hc = L.hair ? vivid(L.hair.color) : null, st = L.hair?.style, acc = L.acc?.kind;
  const c1 = vivid(o.color), c2 = vivid(o.color2), c1d = shade(c1, 0.7);
  const rx = B.rx || 11.8, ry = B.ry || 10;
  g.save(); g.translate(cx, 0); if (face < 0) g.scale(-1, 1);
  g.lineJoin = "round"; g.lineCap = "round";
  ell(g, 0, fy - 0.5, 9.5, 2.2, "rgba(60,40,80,.2)");
  const by = fy, hy = by - 19.4 + bob + (sit ? 2 : 0), ty = by - 13.6 + bob * 0.5 + (sit ? 1.5 : 0);

  // 尾巴（長毛貓蓬蓬的）
  const tw = Math.sin(t / 240) * (walk ? 3.5 : 2.2);
  const tail = () => { g.beginPath(); g.moveTo(5, by - 5); g.bezierCurveTo(14, by - 3.5, 16.5 + tw, by - 12, 12 + tw, by - 18); };
  const thick = B.fluffy ? 6 : bald || B.slim ? 2.6 : 3.8;
  tail(); g.lineWidth = thick + 1.4; g.strokeStyle = OUT; g.stroke();
  tail(); g.lineWidth = thick; g.strokeStyle = calico ? "#ff9f43" : pt || body; g.stroke();
  if (B.pat === "stripe" || B.pat === "spots" || calico) {
    g.save(); g.lineCap = "butt"; g.setLineDash([2, 3]); g.lineDashOffset = -3; tail();
    g.lineWidth = thick - 0.3; g.strokeStyle = calico ? "#4a4450" : stripeC; g.stroke(); g.restore();
  }
  ell(g, 12 + tw, by - 18, thick / 2 - 0.1, thick / 2 - 0.1, calico ? "#4a4450" : pt || (B.pat === "stripe" ? stripeC : body));

  // 長髮、鮑伯（頭後方）
  if (st === "long") rrc(g, -12, hy - 3, 24, 23, 9, hc, OUT);
  if (st === "bob") rrc(g, -12, hy - 4, 24, 14.5, 7, hc, OUT);

  // 腳：圓圓的貓掌＋趾縫
  const paw = (x, y, w, h) => {
    ell(g, x, y, w, h, pt || (calico || bald ? body : soft), OUT);
    for (const d of [-1, 1]) line(g, x + d * w * 0.34, y + h * 0.15, x + d * w * 0.34, y + h * 0.5, x + d * w * 0.3, y + h * 0.82, pt ? "#e8d6cc" : OUT, 0.4);
  };
  if (sit) { paw(-3.8, by - 2.1, 3.6, 2.4); paw(3.8, by - 2.1, 3.6, 2.4); }
  else { paw(-3.4, by - 2.4 - (walk && ph > 0 ? 1.4 : 0), 3.1, 2.6); paw(3.4, by - 2.4 - (walk && ph <= 0 ? 1.4 : 0), 3.1, 2.6); }

  // 身體＋衣服
  rrc(g, -6.2, ty, 12.4, 11.3, 5.5, body, OUT);
  if (o.kind === "dress" || o.kind === "hanbok") tri(g, [[-6, ty + 7], [6, ty + 7], [8.8, ty + 12.2], [-8.8, ty + 12.2]], o.kind === "hanbok" ? c2 : c1, c1d);
  rrc(g, -6.4, ty + 1.2, 12.8, 9.2, 5, c1, c1d);
  if (o.kind === "hoodie") { rrc(g, -4, ty + 7.2, 8, 3, 1.5, c2); ell(g, 0, ty + 1.8, 5, 2, c2, c1d); }
  if (o.kind === "shirt") { tri(g, [[-3.2, ty + 1.4], [0, ty + 4.8], [3.2, ty + 1.4]], "#fff", c1d); disc(g, "#ffffff", 0, ty + 7, 0.8); }
  if (o.kind === "suit") { tri(g, [[-3.2, ty + 1.4], [3.2, ty + 1.4], [0, ty + 9.3]], "#fff", c1d); rrc(g, -1, ty + 3.2, 2, 5.2, 0.9, c2); }
  if (o.kind === "dress") rrc(g, -6.4, ty + 6.4, 12.8, 1.8, 0.9, c2);
  if (o.kind === "hanbok") { tri(g, [[-1.8, ty + 3], [0, ty + 5.2], [1.8, ty + 3]], c2); rrc(g, -6.4, ty + 6.2, 12.8, 1.6, 0.8, "#fff"); }
  if (o.kind === "lab") { tri(g, [[-3.6, ty + 1.4], [0, ty + 5.5], [-1, ty + 1.4]], c2); tri(g, [[3.6, ty + 1.4], [0, ty + 5.5], [1, ty + 1.4]], c2); }
  if (o.kind === "robe") { rrc(g, -6.4, ty + 1.2, 3, 9.2, 1.5, c2); rrc(g, 3.4, ty + 1.2, 3, 9.2, 1.5, c2); }
  // 手（袖子＋小肉掌）
  const arm = (x, sw) => { ell(g, x, ty + 5.8 + sw, 2.1, 3.1, c1, c1d); ell(g, x * 1.03, ty + 8.6 + sw, 2, 1.9, pt || (calico || bald ? body : soft), OUT); };
  const sw = sit ? Math.sin(t / 90) * 0.7 : walk ? ph * 1.6 : 0;
  arm(-7, sw); arm(7, -sw);
  if (acc === "badge") disc(g, "#ffd24a", -3.4, ty + 4.4, 1.7);

  // 胸前蓬蓬毛（長毛貓）
  if (B.ruff) {
    g.beginPath(); g.moveTo(-9, hy + 7);
    [[-8.6, 11.8], [-5.6, 11], [-3.6, 13.8], [-1.4, 11.8], [0, 14.6], [1.4, 11.8], [3.6, 13.8], [5.6, 11], [8.6, 11.8], [9, 7]].forEach(([x, y]) => g.lineTo(x, hy + y));
    g.closePath(); g.fillStyle = soft; g.fill(); g.lineWidth = 0.6; g.strokeStyle = OUT; g.stroke();
  }

  // 耳朵：圓潤的耳尖、粉紅耳內、耳毛
  for (const s of [-1, 1]) {
    const ec = calico ? (s < 0 ? "#ff9f43" : "#4a4450") : pt || body;
    g.beginPath();
    if (B.fold) {
      // 折耳：小小的耳朵往前蓋下來
      g.moveTo(s * 11, hy - 3.6); g.bezierCurveTo(s * 12.4, hy - 10.6, s * 7.4, hy - 12.2, s * 3.6, hy - 8.8); g.closePath();
      g.fillStyle = ec; g.fill(); g.lineWidth = 0.9; g.strokeStyle = OUT; g.stroke();
      line(g, s * 10.6, hy - 6.6, s * 8.6, hy - 9.6, s * 5.4, hy - 8.8, shade(ec, 0.68), 0.9);
      continue;
    }
    const tipX = s * (B.bigEar ? 11.4 : B.smallEar ? 10.6 : 9.8), tipY = hy - (B.bigEar ? 16.6 : B.smallEar ? 13.8 : 14.4);
    const inX = s * (B.smallEar ? 3.6 : 2.6);
    g.moveTo(s * (rx - 0.5), hy - 2);
    g.quadraticCurveTo(s * (rx + 0.6), hy - 9, tipX - s * 0.2, tipY + 0.8);
    g.quadraticCurveTo(tipX - s * 0.9, tipY - 0.5, tipX - s * 2, tipY + 0.5);
    g.quadraticCurveTo(s * 5, tipY + 3.2, inX, hy - 8);
    g.closePath(); g.fillStyle = ec; g.fill(); g.lineWidth = 0.9; g.strokeStyle = OUT; g.stroke();
    g.beginPath(); g.moveTo(s * (rx - 2.4), hy - 5); g.quadraticCurveTo(s * (rx - 1.4), hy - 9, tipX - s * 1.3, tipY + 2.6);
    g.quadraticCurveTo(s * 5.8, hy - 10, s * 4.8, hy - 7.6); g.closePath(); g.fillStyle = bald ? "#f79aa4" : "#ffb0bd"; g.fill();
    if (!bald) for (const d of [0, 1.5]) line(g, s * (5.2 + d), hy - 8.2, s * (6.2 + d), hy - 10, s * (7.8 + d * 0.8), hy - 10.8 + d * 0.5, soft, 0.5);
    if (B.tuft) for (const d of [-0.9, 0.5]) line(g, tipX - s * 0.6, tipY + 0.6, tipX + s * d * 0.3, tipY - 1.6, tipX + s * d * 1.6, tipY - 3, OUT, 0.8);
  }

  // 頭
  headPath(g, hy, rx, ry, B); g.fillStyle = body; g.fill();
  g.save(); headPath(g, hy, rx, ry, B); g.clip();
  if (B.pat === "stripe" || B.pat === "spots") {
    // 虎斑招牌：額頭的 M 字紋
    g.beginPath(); g.moveTo(-3.8, hy - 5); g.lineTo(-2.7, hy - 8.4); g.lineTo(0, hy - 5.8); g.lineTo(2.7, hy - 8.4); g.lineTo(3.8, hy - 5);
    g.lineWidth = B.strong ? 1.2 : 0.95; g.strokeStyle = stripeC; g.stroke();
    line(g, 0, hy - ry, 0, hy - 9, 0, hy - 7.6, stripeC, 1.1);
  }
  if (B.pat === "stripe") {
    for (const s of [-1, 1]) {
      line(g, s * 4.2, hy - ry, s * 4, hy - 8.8, s * 3.6, hy - 8, stripeC, 1);
      for (const dy of [1.6, 4]) line(g, s * (rx + 1), hy + dy, s * (rx - 1.6), hy + dy + 0.2, s * (rx - 3.6), hy + dy + 1.4, stripeC, B.strong ? 1.2 : 0.95);
    }
  } else if (B.pat === "spots") {
    // 豹貓：不規則的豹斑
    [[-8, -4, -0.5], [8.2, -3.8, 0.5], [-9.4, 2, 0.2], [9.5, 2.2, -0.2], [-5.6, -7.4, -0.7], [5.8, -7.2, 0.7]].forEach(([x, y, a]) => {
      g.beginPath(); g.ellipse(x, hy + y, 1.5, 0.95, a, 0, 6.2832); g.fillStyle = shade(body, 0.52); g.fill();
    });
  } else if (calico) {
    g.fillStyle = "#ff9f43"; g.beginPath(); g.moveTo(-1.5, hy - 12); g.bezierCurveTo(0, hy - 5, -5, hy - 1, -14, hy + 1); g.lineTo(-14, hy - 12); g.fill();
    g.fillStyle = "#4a4450"; g.beginPath(); g.moveTo(2.5, hy - 12); g.bezierCurveTo(1.5, hy - 6, 6, hy - 1.5, 14, hy - 0.5); g.lineTo(14, hy - 12); g.fill();
  } else if (B.pat === "points") {
    // 暹羅：臉中央的深色面罩
    g.globalAlpha = 0.45; ell(g, 0, hy + 2.8, 8.4, 6.8, pt); g.globalAlpha = 0.95; ell(g, 0, hy + 4.4, 5.6, 4.6, pt); g.globalAlpha = 1;
  } else if (B.pat === "soft") {
    // 布偶：兩側深色、中間白色八字臉
    g.globalAlpha = 0.75; ell(g, -7.6, hy - 1, 7, 7.4, pt); ell(g, 7.6, hy - 1, 7, 7.4, pt); g.globalAlpha = 1;
    g.fillStyle = "#fffaf4"; g.beginPath(); g.moveTo(0, hy - 9.6); g.quadraticCurveTo(1.6, hy - 1, 9, hy + 11); g.lineTo(-9, hy + 11); g.quadraticCurveTo(-1.6, hy - 1, 0, hy - 9.6); g.fill();
  } else if (bald) {
    for (const [y, w] of [[-7.4, 3.6], [-5.6, 2.8]]) line(g, -w, hy + y, 0, hy + y - 1.4, w, hy + y, "#d9948a", 0.5);
  } else {
    ell(g, -3, hy - 6.8, 4.6, 2.2, "rgba(255,255,255,.18)");
  }
  g.restore();
  headPath(g, hy, rx, ry, B); g.lineWidth = 0.9; g.strokeStyle = OUT; g.stroke();

  // 臉：水汪汪大眼、口鼻、微笑、鬍鬚、腮紅
  const ey = hy + (B.flat ? 0.6 : 0.5), ex = B.flat ? 5 : 4.9;
  const ny = hy + (B.flat ? 3 : 3.8);
  const dark = B.pat === "points";   // 深色口鼻要用淺色線條
  const mouthC = dark ? "#f3ddd2" : OUT;

  // 白色鼓鼓的嘴套
  if (!dark) {
    const mz = bald ? "#fbd5ca" : soft;
    ell(g, -2.3, ny + 2, 3.1, 2.6, mz); ell(g, 2.3, ny + 2, 3.1, 2.6, mz); ell(g, 0, ny + 3.6, 2.8, 2, mz);
  }

  const blink = t % 3300 < 130;
  for (const s of [-1, 1]) {
    const x = s * ex;
    if (blink) { line(g, x - 2.6, ey + 0.8, x, ey - 2, x + 2.6, ey + 0.8, dark ? "#2b1c1c" : "#2b2233", 1.1); continue; } // ^ ^ 笑眼
    ell(g, x, ey, 3, 3.2, "#2b2233");
    ell(g, x, ey + 0.25, 2.55, 2.75, B.eye);
    ell(g, x, ey + 1.5, 1.8, 1.1, "rgba(255,255,255,.3)");      // 眼底反光
    ell(g, x, ey + 0.1, 1.75, 2.3, "#1b1424");                  // 放大的圓瞳孔
    ell(g, x - 0.85, ey - 1.15, 1.05, 1.05, "#fff"); ell(g, x + 0.95, ey + 1.25, 0.5, 0.5, "#fff");
    line(g, x - s * 0.6, ey - 3.05, x + s * 2.4, ey - 3.1, x + s * 3.5, ey - 1.7, "#2b2233", 0.6); // 眼尾
    if (B.strong) line(g, x + s * 3, ey + 0.6, x + s * 4.6, ey + 1.4, x + s * 6, ey + 1, stripeC, 0.8); // 狸花眼線
  }

  // 張開的小嘴＋舌頭（一直笑咪咪）
  g.beginPath(); g.moveTo(-1.9, ny + 2.5); g.quadraticCurveTo(0, ny + 6.2, 1.9, ny + 2.5); g.quadraticCurveTo(0, ny + 2.1, -1.9, ny + 2.5); g.closePath();
  g.fillStyle = "#8c3048"; g.fill();
  ell(g, 0, ny + 3.6, 1, 0.65, "#ff8fa3");
  // ω 嘴型，嘴角往上翹
  g.beginPath(); g.moveTo(0, ny + 1.1); g.lineTo(0, ny + 2);
  g.moveTo(-3.3, ny + 1.7); g.quadraticCurveTo(-2.2, ny + 3.7, 0, ny + 2); g.quadraticCurveTo(2.2, ny + 3.7, 3.3, ny + 1.7);
  g.lineWidth = 0.6; g.strokeStyle = mouthC; g.stroke();
  // 倒三角的粉鼻子
  g.beginPath(); g.moveTo(-1.35, ny); g.quadraticCurveTo(0, ny - 0.7, 1.35, ny); g.quadraticCurveTo(0.7, ny + 1.3, 0, ny + 1.35); g.quadraticCurveTo(-0.7, ny + 1.3, -1.35, ny); g.closePath();
  g.fillStyle = dark ? "#c9707e" : "#ff7f98"; g.fill(); g.lineWidth = 0.35; g.strokeStyle = OUT; g.stroke();

  // 鬍鬚（彎彎的）和鬍鬚點
  if (!bald) {
    const wc = dark || B.pat === "soft" ? "rgba(90,60,60,.7)" : "rgba(95,65,65,.6)";
    for (const s of [-1, 1]) {
      line(g, s * 6.6, ny + 0.9, s * 10.5, ny - 0.8, s * (rx + 3), ny - 0.4, wc, 0.4);
      line(g, s * 6.6, ny + 2.3, s * 10.5, ny + 2, s * (rx + 2.6), ny + 3.4, wc, 0.4);
      for (const [dx, dy] of [[3.6, 1.2], [4.6, 2.3]]) ell(g, s * dx, ny + dy, 0.25, 0.25, mouthC);
    }
  }
  ell(g, -8, hy + 4.4, 2.1, 1.25, "rgba(255,105,145,.45)"); ell(g, 8, hy + 4.4, 2.1, 1.25, "rgba(255,105,145,.45)");

  // 髮型（貓咪也能換髮型）
  if (hc) {
    if (st === "short") { ell(g, 0, hy - 9.6, 4.6, 2.7, hc, OUT); ell(g, -3.6, hy - 8.8, 2.5, 1.9, hc, OUT); }
    else if (st === "bob" || st === "long") rrc(g, -8.8, hy - 10.4, 17.6, 4.6, 2.3, hc, OUT);
    else if (st === "spiky") { tri(g, [[-4.6, hy - 9], [-3.4, hy - 15.2], [-1, hy - 9.4]], hc, OUT); tri(g, [[-1.6, hy - 9.6], [0, hy - 16.2], [1.6, hy - 9.6]], hc, OUT); tri(g, [[1, hy - 9.4], [3.4, hy - 15.2], [4.6, hy - 9]], hc, OUT); }
    else if (st === "curly") { ell(g, -4, hy - 10.2, 3.2, 3, hc, OUT); ell(g, 4, hy - 10.2, 3.2, 3, hc, OUT); ell(g, 0, hy - 11.4, 3.6, 3.3, hc, OUT); }
    else if (st === "bun") { ell(g, 0, hy - 13.6, 3.6, 3.4, hc, OUT); ell(g, 0, hy - 9.6, 4.6, 2.5, hc, OUT); }
    else if (st === "mohawk") { tri(g, [[-1.8, hy - 9.2], [-0.2, hy - 16.2], [1.8, hy - 9.2]], hc, OUT); tri(g, [[-4.2, hy - 9], [-3, hy - 13], [-1.6, hy - 9.4]], hc, OUT); }
  }

  // 配飾
  if (acc === "glasses") { ell(g, -ex, ey, 3.9, 4, null, "#3a3a55", 0.8); ell(g, ex, ey, 3.9, 4, null, "#3a3a55", 0.8); line(g, -ex + 3.8, ey - 0.4, 0, ey - 1.4, ex - 3.8, ey - 0.4, "#3a3a55", 0.8); }
  if (acc === "phones") { g.beginPath(); g.arc(0, hy - 1, rx + 1, Math.PI * 1.04, Math.PI * 1.96); g.lineWidth = 1.7; g.strokeStyle = "#3a3a55"; g.stroke(); rrc(g, -rx - 2.4, hy - 3, 3.2, 6.4, 1.5, "#ff5a7a", OUT); rrc(g, rx - 0.8, hy - 3, 3.2, 6.4, 1.5, "#ff5a7a", OUT); }
  if (acc === "cap") { g.beginPath(); g.ellipse(0, hy - 5.6, 10.4, 6.8, 0, Math.PI, 0); g.closePath(); g.fillStyle = "#ff4d6d"; g.fill(); g.lineWidth = 0.8; g.strokeStyle = OUT; g.stroke(); rrc(g, -2, hy - 6.2, 13.5, 2.8, 1.4, "#d63354", OUT); disc(g, "#ffd24a", 0, hy - 12, 1.3); }
  if (acc === "bow") { tri(g, [[6.4, hy - 9.4], [11.2, hy - 13], [11.2, hy - 6]], "#ff6fb1", OUT, 0.6); tri(g, [[6.4, hy - 9.4], [1.6, hy - 13], [1.6, hy - 6]], "#ff6fb1", OUT, 0.6); disc(g, "#ff3d94", 6.4, hy - 9.4, 1.5); }
  if (acc === "halo") { g.globalAlpha = 0.35; ell(g, 0, hy - 17, 6.8, 1.8, null, "#8ef0ff", 3.4); g.globalAlpha = 1; ell(g, 0, hy - 17, 6.8, 1.8, null, "#7fe6ff", 1.3); }
  if (acc === "crown") {
    g.beginPath(); [[-6.2, hy - 9], [-6.8, hy - 15.2], [-3.2, hy - 12], [0, hy - 16.6], [3.2, hy - 12], [6.8, hy - 15.2], [6.2, hy - 9]].forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.closePath(); g.fillStyle = "#ffd24a"; g.fill(); g.lineWidth = 0.8; g.strokeStyle = "#c98a1a"; g.stroke();
    disc(g, "#ff4d6d", 0, hy - 11.8, 1.2); disc(g, "#4db8ff", -3.6, hy - 10.6, 0.9); disc(g, "#4db8ff", 3.6, hy - 10.6, 0.9);
  }
  g.restore();
}
