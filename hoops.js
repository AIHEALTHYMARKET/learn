/* ═════════ 投籃機（住宅區街邊的兩台街機）═════════
   ・兩台投籃機並排放在住宅區「第一戶與第二戶之間」的馬路邊（位置由 town.js 計算後以 ctx.mach 傳進來）。
   ・走到機台前按「開始玩」→ 全螢幕 2D 投籃遊戲。
   ・【正面視角】畫面是站在球的後方、正面看向籃框（有透視：球飛越遠越小、籃框是橢圓形）。
   ・操作：手指「按住球」，往籃框的方向滑，放開就投籃：
       滑動的角度＝球飛的方向、滑動的長度＝力道（越長越大力）。滑動時會顯示力道圈與一小段預測軌跡。
   ・計分：空心進球 2 分；碰到籃框／籃板之後才進 1 分。
   ・三關（每關 45 秒）：
       第 1 關：籃框固定不動
       第 2 關：籃框左右平移
       第 3 關：籃框上下左右斜移
   ・單人挑戰：本關要拿到 NEED 分才能過下一關（過關會倒數 4 秒進下一關），沒達標或打完第 3 關就結算；
       總分 ÷ 2（無條件捨去）＝獲得的 coin（每天上限見 game.js 的 HP_DAY_CAP）。
   ・PK：兩位在線學員各按一次「找學員 PK」就會配對（先按的人等待、後按的人加入），三關都要玩完（不論分數），
       總分高的獲勝、獲得 coin（HP_PK_COIN，平手各拿一半，中途離開視為認輸）。
       兩邊用同一個開賽時間，籃框的移動完全同步；各自在本機投籃，分數透過 Firestore hoopPk/m1 即時同步。
   api（game.js 提供）：{ uid, name, db, now(), ask(msg), info()→{cap,left,pkCoin}, reward(kind, total, id)→實際發的 coin }
        kind：solo／pk／pktie；PK 的 id 用開賽時間（避免重複領）
   ctx：{ api, root, solids, uiRoot, mach:[{x,z,yaw,sx,sy}], proxy, addMarker, label, getPos } */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { Bld, MATG } from "./world.js";
import { esc } from "./helpers.js";

/* ───────── 遊戲參數（想調難度就改這裡）─────────
   世界座標（單位自訂）：x＝左右、y＝高度（地板 0）、z＝往籃框的距離（球在 z=0，籃框在 z=ZH）
   畫面：300×460，用簡單透視投影成 2D
   【v2 簡化版】球變大、籃框變大、籃框拉近、籃框降低、出手仰角加大（球從上方落下才容易進）
   參考：基準關卡（籃框 y=130）剛好進球的滑動長度約 94px（力道約 63%），±7px 內都有機會進 */
const W = 300, H = 460, GRAV = 900, BR = 14;                                           // 畫面大小、重力、球半徑（原 11）
const FOC = 400, CX0 = 150, HOR = 44, CAMY = 360, ZH = 190, ZW = 250;                  // 透視：焦距、畫面中線、地平線、鏡頭高度、籃框距離（原 300）、後牆距離
const LV_N = 3, LV_SEC = 45, GAP_SEC = 3, CD_SEC = 4, NEED = 30;                       // 關數、每關秒數、PK 關與關之間的空檔、開賽倒數、過關分數（原 45）
const TH = 1.15, KP = 6, PMAX = 150, PMIN = 18, KDIR = 1.45, GRABR = 60;               // 出手仰角（原 0.87，加大才會由上往下進框）、力道＝滑動長度×KP、最大滑動長度、最小滑動長度、左右修正、點球的範圍
const RW = 38, RR = 4, BDW = 62, BDZ = RW + 8, BD_TOP = 60, BD_BOT = 14, NETH = 34;    // 籃框半徑（原 23）、框緣粗細、籃板半寬／距離／上下緣、球網長度
const BALL0 = { x: 0, y: BR, z: 0 };                                                   // 球的起點（世界座標）
const LV_NAME = ["籃框固定不動", "籃框左右移動", "籃框上下左右斜移"];
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* 世界座標 → 畫面座標（s＝縮放，越遠越小） */
const proj = (x, y, z) => { const s = FOC / (FOC + z); return { x: CX0 + x * s, y: HOR - (y - CAMY) * s, s }; };
const BS = proj(BALL0.x, BALL0.y, BALL0.z);                                            // 球起點在畫面上的位置
/* 第 lv 關（0‥2）、這一關已過 lt 秒時，籃框中心的位置：x＝左右、y＝高度（z 固定是 ZH） */
export const hoopAt = (lv, lt) => lv === 0 ? { x: 0, y: 130 }
  : lv === 1 ? { x: 80 * Math.sin(lt * 1.0), y: 130 }
  : { x: 80 * Math.sin(lt * 1.1), y: 130 + 22 * Math.sin(lt * 0.8 + 1) };

let cssDone = false;
function injectCss() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement("style"); s.id = "hpCss";
  s.textContent = `.hp-ov{position:absolute;inset:0;z-index:8;display:flex;flex-direction:column;background:linear-gradient(180deg,#14214a,#0a1130);color:#fff;border-radius:14px;overflow:hidden;user-select:none;-webkit-user-select:none}
.hp-top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:#0006;font-size:13px;font-weight:800}
.hp-top button{width:32px;height:32px;border-radius:50%;border:0;background:#ffffff26;color:#fff;font-size:18px;line-height:1;padding:0}
.hp-mode{font-size:11px;color:#ffe08a;max-width:46%;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hp-hud{display:flex;justify-content:space-between;align-items:center;padding:4px 12px;font-size:12px;font-weight:700;color:#cfd8f2}
.hp-hud.hidden,.hp-opp.hidden{display:none}
.hp-hud b{color:#ffd24a;font-size:16px;font-variant-numeric:tabular-nums}
.hp-hud b.ok{color:#7be37b}
.hp-time b{font-size:20px;color:#fff}
.hp-opp{margin:0 12px 2px;padding:3px 10px;border-radius:10px;background:#ffffff14;font-size:12px;font-weight:800;text-align:center;color:#ffe08a}
.hp-stage{flex:1;min-height:0;display:grid;place-items:center;padding:2px 6px;overflow:hidden}
.hp-stage canvas{display:block;border-radius:14px;touch-action:none;cursor:grab}
.hp-tip{margin:0;padding:4px 10px 8px;text-align:center;font-size:11px;color:#9db0cf}
.hp-panel{position:absolute;inset:0;z-index:2;background:#0b0f1fec;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:20px;text-align:center;overflow:auto}
.hp-panel.hidden{display:none}
.hp-panel h3{margin:0;font-size:22px}
.hp-panel p{margin:0;font-size:13px;line-height:1.7;color:#cfd8f2;max-width:310px}
.hp-big{font-size:46px;line-height:1}
.hp-lvs{display:flex;flex-direction:column;gap:2px;font-size:12px;color:#ffe08a;font-weight:700}
.hp-btns{display:flex;flex-direction:column;gap:8px;width:100%;max-width:260px;margin-top:4px}
.hp-btn{border:0;border-radius:12px;padding:12px 14px;font-weight:800;font-size:14px;background:linear-gradient(135deg,#ffe03a,#f0a800);color:#3a2600}
.hp-btn.alt{background:#ffffff1f;color:#fff;border:1px solid #ffffff44}
.hp-btn:disabled{opacity:.45}
.hp-small{font-size:11px!important;color:#9aa6bb!important}
.hp-rows{display:flex;flex-direction:column;gap:4px;width:100%;max-width:260px}
.hp-row{display:flex;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:9px;background:#ffffff12;font-size:12px}
.hp-row.ok{background:#2fa36b44}
.hp-row b{color:#ffd24a}`;
  document.head.appendChild(s);
}

function labelPlane(text, w, h, pw, ph, bg, fg) {
  const cv = document.createElement("canvas"); cv.width = pw; cv.height = ph; const x = cv.getContext("2d");
  x.fillStyle = bg; x.fillRect(0, 0, pw, ph); x.fillStyle = fg; x.font = `bold ${Math.round(ph * 0.55)}px ${EMOJI_FONT}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, pw / 2, ph / 2 + 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
}

/* 街機外觀（本地座標：+z 是正面，也就是玩家站的那一側） */
function machineMesh(leds) {
  const g = new THREE.Group(), b = new Bld(), gl = new Bld();
  b.box("#16264f", 28, 4, 24, 0, 0, 0);                                   // 底座
  b.box("#1f4fb8", 26, 22, 22, 0, 4, 0);                                  // 下櫃
  b.box("#ffd24a", 26.4, 2, 22.4, 0, 20, 0);                              // 金邊
  b.box("#e9edf5", 22, 3, 8, 0, 26, 8);                                   // 球盤
  [-6, 0, 6].forEach(x => b.ball("#ff8a2a", 2.6, x, 31, 8.5));            // 球盤上的球
  b.box("#1a2f6b", 26, 52, 3, 0, 26, -10.5);                              // 後牆
  for (const s of [-1, 1]) { b.box("#2a5ad0", 2.5, 52, 22, s * 12.8, 26, 0); b.box("#ffd24a", 2.7, 1.6, 22.4, s * 12.8, 40, 0); }   // 側板
  b.box("#ffffff", 16, 11, 1.2, 0, 52, -8.5); b.box("#e8452c", 7, 5, 1.3, 0, 54.5, -8.4);     // 籃板
  b.tor("#ff6a00", 4.8, 0.7, 0, 51, -3.5, Math.PI / 2);                    // 籃框
  gl.tcyl("#ffffff", 2.6, 4.6, 8, 0, 43, -3.5);                            // 球網
  b.box("#d6246e", 28, 7, 8, 0, 78, -7);                                  // 招牌座
  g.add(b.mesh()); g.add(gl.mesh(MATG, false));
  const sign = labelPlane("🏀 投籃機", 25, 6, 256, 64, "#d6246e", "#fff3b0"); sign.position.set(0, 81.5, -2.9); g.add(sign);
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffe58a" })); m.position.set(s * 12, 87, -3); g.add(m); leds.push(m); }
  return g;
}

export function createHoops(ctx) {
  injectCss();
  const api = ctx.api || null; if (!api) return null;
  const db = api.db, pkRef = doc(db, "hoopPk", "m1");

  /* ───────── 3D：兩台機台 ───────── */
  const cg = new THREE.Group(); ctx.root.add(cg);
  const obs = [], leds = [];
  ctx.mach.forEach((m, i) => {
    const mg = machineMesh(leds); mg.scale.setScalar(0.55); mg.position.set(m.x, 0, m.z); mg.rotation.y = m.yaw; cg.add(mg);
    ctx.solids.push([m.x - 9, m.z - 9, m.x + 9, m.z + 9]);
    const ob = { hoop: i + 1, idx: i, sx: m.sx, sy: m.sy, fx: m.x, fz: m.z, r: 24 };
    obs.push(ob);
    ctx.proxy(ob, 20, 52, 20, m.x, 26, m.z); ctx.addMarker(ob, 54); ctx.label("🏀 投籃機", m.x, 60, m.z);
  });

  /* ───────── 介面 ───────── */
  const ov = document.createElement("div"); ov.className = "hp-ov hidden";
  ov.innerHTML = `<div class="hp-top"><button type="button" class="hp-x" aria-label="離開">×</button><b>🏀 投籃機</b><span class="hp-mode"></span></div>
<div class="hp-hud hidden"><div>第 <b class="hp-lv">1</b> 關</div><div>本關 <b class="hp-lp">0</b><span class="hp-need">/${NEED}</span></div><div>總分 <b class="hp-sc">0</b></div><div class="hp-time"><b>45</b>秒</div></div>
<div class="hp-opp hidden"></div>
<div class="hp-stage"><canvas></canvas></div>
<p class="hp-tip">手指按住球，朝籃框方向滑再放開：滑的角度＝球飛的方向，滑越長力道越大</p>
<div class="hp-panel hidden"></div>`;
  ctx.uiRoot.appendChild(ov);
  const q = s => ov.querySelector(s), cv = q("canvas"), g = cv.getContext("2d"), panel = q(".hp-panel");
  const E = { lv: q(".hp-lv"), lp: q(".hp-lp"), need: q(".hp-need"), sc: q(".hp-sc"), time: q(".hp-time b"), hud: q(".hp-hud"), opp: q(".hp-opp"), mode: q(".hp-mode") };
  const setT = (el, t) => { if (el._t !== t) { el._t = t; el.textContent = t; } };

  /* ───────── 狀態 ───────── */
  let isOpen = false, raf = 0, last = 0, sizeKey = "";
  let gm = null;                                    // 進行中的一場：{ kind, idx, lvStart, start, role, opp, total, lp, swish, bank, res, over, fin }
  let ball = null, aim = null, fx = [], scoreT = -1e9;
  let pkData = null, pkUnsub = null, pkWaiting = false, pkBusy = false, pushAt = 0, pushedScore = -1, waitBeat = 0, waitSince = 0;

  /* ───────── PK：Firestore 同步 ───────── */
  const waitingFor = () => (pkData && pkData.ph === "wait" && pkData.p1 !== api.uid && !pkData.p2 && api.now() - (pkData.t || 0) < 20000) ? pkData : null;
  function subPk() {
    if (pkUnsub) return;
    try { pkUnsub = onSnapshot(pkRef, s => { pkData = s.exists() ? s.data() : null; onPk(); }, e => { pkUnsub = null; console.warn("投籃機 PK 同步失敗（Firestore Rules 可能尚未更新）", e.code || e.message); }); }
    catch (e) { console.warn(e); }
  }
  function unsubPk() { if (pkUnsub) { pkUnsub(); pkUnsub = null; } pkData = null; }
  function onPk() {
    if (pkWaiting && pkData && pkData.p1 === api.uid && pkData.ph === "play" && pkData.start > 0) beginPk(1, pkData.start, pkData.n2 || "對手");
    else if (pkWaiting && !pkData && Date.now() - waitSince > 2500) { pkWaiting = false; showMenu(); ctx.note && ctx.note("PK 挑戰已取消"); }
  }
    async function pkEnter() {
    if (api.gate && api.gate.blocked("hoopPk")) { closeGame(); api.gate.ad("hoopPk"); return; }   // PK 玩滿 3 次：先看廣告
    if (pkBusy) return; pkBusy = true; subPk();
      try {
      for (let k = 0; k < 3; k++) {
        const s = await getDoc(pkRef), d = s.exists() ? s.data() : null, t = api.now();
        const fresh = !!d && ((d.ph === "wait" && t - d.t < 20000) || (d.ph === "play" && t - d.t < 150000));
        if (d && fresh && d.ph === "wait" && d.p1 !== api.uid && !d.p2) {                         // 有人在等 → 加入
          const start = t + CD_SEC * 1000 + 500;
          await updateDoc(pkRef, { p2: api.uid, n2: api.name, ph: "play", start, s2: 0, f2: 0, t });
          beginPk(2, start, d.n1 || "對手"); return;
        }
        if (d && fresh && d.ph === "wait" && d.p1 === api.uid) { showWait(); return; }          // 是自己建立的，繼續等
        if (d && fresh && d.ph === "play") { showBusy(); return; }                              // 別人正在比
        if (d) { try { await deleteDoc(pkRef); } catch (_) { /* 忽略 */ } }                       // 過期或已結束 → 清掉
        try { await setDoc(pkRef, { p1: api.uid, n1: api.name, p2: "", n2: "", ph: "wait", start: 0, s1: 0, s2: 0, f1: 0, f2: 0, t }); showWait(); return; }
        catch (_) { /* 被別人搶先建立，重來一次 */ }
      }
      ctx.note && ctx.note("PK 配對失敗，請稍後再試");
    } catch (e) { console.warn("投籃機 PK 失敗", e.code || e.message); ctx.note && ctx.note("PK 無法使用（Firestore Rules 可能尚未更新）"); }
    finally { pkBusy = false; }
  }
  async function cancelWait() { pkWaiting = false; try { await deleteDoc(pkRef); } catch (_) { /* 忽略 */ } }
  function pushPk() {
    if (!gm || gm.kind !== "pk") return; const t = api.now(); pushAt = t; pushedScore = gm.total;
    updateDoc(pkRef, { ["s" + gm.role]: gm.total, t }).catch(e => console.warn("PK 分數同步失敗", e.code || e.message));
  }
  const oppOf = () => gm.role === 1 ? 2 : 1;
  function pkTick(nowMs, P) {
    if (P.ph !== "fin" && P.idx != null && P.idx !== gm.idx) { gm.idx = P.idx; gm.lp = 0; }      // 換關了
    const opp = oppOf();
    if (pkData && (pkData["f" + opp] | 0) === 2 && !gm.over) { resolvePk(true); return; }          // 對手離開 → 我贏
    if (!gm.fin) {
      if (P.ph === "fin") { gm.fin = true; updateDoc(pkRef, { ["s" + gm.role]: gm.total, ["f" + gm.role]: 1, t: api.now() }).catch(e => console.warn(e.code || e.message)); }
      else if ((gm.total !== pushedScore && nowMs - pushAt > 1000) || nowMs - pushAt > 8000) pushPk();
    } else if (!gm.over && pkData) {
      const endAt = gm.start + (LV_N * LV_SEC + (LV_N - 1) * GAP_SEC) * 1000;
      if ((pkData["f" + opp] | 0) >= 1 || nowMs > endAt + 12000) resolvePk(false);
    }
  }
  function resolvePk(forfeit) {
    if (!gm || gm.over) return; gm.over = true;
    const opp = oppOf(), os = pkData ? (pkData["s" + opp] | 0) : 0, mine = gm.total;
    const kind = forfeit || mine > os ? "pk" : mine === os ? "pktie" : "pklose";
    const coins = kind === "pklose" ? 0 : api.reward(kind, mine, gm.start);
    if (pkData && (pkData["f" + opp] | 0) >= 1) updateDoc(pkRef, { ph: "end", t: api.now() }).catch(() => {});
    showEnd({ pk: true, kind, forfeit, mine, os, coins });
  }
  function forfeitPk() { return updateDoc(pkRef, { ["f" + gm.role]: 2, ["s" + gm.role]: gm.total, t: api.now() }).catch(() => {}); }
    function beginPk(role, start, oppName) {
    if (api.gate) api.gate.use("hoopPk");
    pkWaiting = false; gm = { kind: "pk", role, start, opp: String(oppName || "對手").slice(0, 12), idx: 0, lp: 0, total: 0, swish: 0, bank: 0, res: [], over: false, fin: false };
    pushedScore = -1; pushAt = api.now(); fx = []; aim = null; ball = newBall(api.now(), false);
    panel.classList.add("hidden"); panel.innerHTML = "";
  }

  /* ───────── 時間軸：現在是倒數、第幾關的第幾秒、還是結束 ───────── */
  function phase(nowMs) {
    if (!gm) return { ph: "none" };
    if (gm.over) return { ph: "over", idx: gm.idx };
    if (gm.kind === "pk") {
      const t = nowMs - gm.start;
      if (t < 0) return { ph: "cd", idx: 0, left: -t / 1000 };
      const per = (LV_SEC + GAP_SEC) * 1000, idx = Math.floor(t / per), w = t - idx * per;
      if (idx >= LV_N || (idx === LV_N - 1 && w >= LV_SEC * 1000)) return { ph: "fin", idx: LV_N - 1 };
      if (w < LV_SEC * 1000) return { ph: "play", idx, lt: w / 1000 };
      return { ph: "cd", idx: idx + 1, left: (per - w) / 1000 };
    }
    const t = nowMs - gm.lvStart;
    if (t < 0) return { ph: "cd", idx: gm.idx, left: -t / 1000 };
    if (t < LV_SEC * 1000) return { ph: "play", idx: gm.idx, lt: t / 1000 };
    return { ph: "lvend", idx: gm.idx };
  }
  function soloLevelEnd(nowMs) {
    const pass = gm.lp >= NEED; gm.res.push({ idx: gm.idx, lp: gm.lp, pass });
    if (pass && gm.idx < LV_N - 1) { gm.idx++; gm.lp = 0; gm.lvStart = nowMs + CD_SEC * 1000; fx = []; ball = newBall(nowMs, false); }
    else finishSolo(pass && gm.idx === LV_N - 1, false);
  }
  function finishSolo(cleared, pushCur) {
    if (!gm || gm.over) return;
    if (pushCur) gm.res.push({ idx: gm.idx, lp: gm.lp, pass: false });
    gm.over = true; aim = null;
    const coins = api.reward("solo", gm.total, 0);
    showEnd({ pk: false, cleared, coins });
  }

  /* ───────── 投籃物理（3D：x 左右、y 高度、z 往籃框） ───────── */
  const newBall = (now, ready) => ({ x: BALL0.x, y: BALL0.y, z: BALL0.z, vx: 0, vy: 0, vz: 0, py: BALL0.y, fly: false, rot: 0, touched: false, scored: false, t0: 0, floorT: 0, ready: !!ready, readyAt: now + 450 });
  function addScore(pts, touched, h, now) {
    gm.total += pts; gm.lp += pts; if (touched) gm.bank++; else gm.swish++; scoreT = now;
    const p = proj(h.x, h.y + 56, ZH);
    fx.push({ x: p.x, y: p.y, t0: now, txt: touched ? "+1" : "+2 空心！", col: touched ? "#ffffff" : "#ffd24a" });
  }
  function step(h, dt, now) {
    const b = ball;
    b.vy -= GRAV * dt; b.py = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rot += b.vz * dt / BR * 0.6;
    // 籃框（圓環）：找環上離球最近的點，當成一個小圓去碰撞
    const dxh = b.x - h.x, dzh = b.z - ZH, r = Math.hypot(dxh, dzh) || 0.001;
    const cx = h.x + dxh / r * RW, cz = ZH + dzh / r * RW;
    const nx = b.x - cx, ny = b.y - h.y, nz = b.z - cz, d = Math.hypot(nx, ny, nz), md = BR + RR;
    if (d < md && d > 0.001) {
      const ux = nx / d, uy = ny / d, uz = nz / d; b.x = cx + ux * md; b.y = h.y + uy * md; b.z = cz + uz * md;
      const vn = b.vx * ux + b.vy * uy + b.vz * uz;
      if (vn < 0) { b.vx -= 1.55 * vn * ux; b.vy -= 1.55 * vn * uy; b.vz -= 1.55 * vn * uz; b.vx *= 0.97; b.vz *= 0.97; }
      b.touched = true;
    }
    const bz = ZH + BDZ;                                                                        // 籃板（在籃框後面）
    if (b.vz > 0 && b.z + BR > bz && b.z - BR < bz + 4 && Math.abs(b.x - h.x) < BDW && b.y > h.y - BD_BOT && b.y < h.y + BD_TOP) { b.z = bz - BR; b.vz = -b.vz * 0.55; b.vy *= 0.94; b.touched = true; }
    if (b.vz > 0 && b.z + BR > ZW) { b.z = ZW - BR; b.vz = -b.vz * 0.4; }                       // 後牆
    if (b.y < BR && b.vy < 0) { b.y = BR; b.vy *= -0.5; b.vx *= 0.82; b.vz *= 0.82; if (!b.floorT) b.floorT = now; }
    if (!b.scored && b.py >= h.y && b.y < h.y && b.vy < 0 && Math.hypot(b.x - h.x, b.z - ZH) < RW) {   // 由上往下穿過籃框＝進球
      b.scored = true; addScore(b.touched ? 1 : 2, b.touched, h, now); b.vx *= 0.3; b.vz *= 0.3; b.vy *= 0.65;
    }
  }
  /* 滑動 → 出手速度：滑動角度決定左右方向、滑動長度決定力道（仰角固定）；沒有往上滑或太短就不出手 */
  function launchOf(a) {
    const dx = a.x - a.x0, up = a.y0 - a.y;
    if (up < 6) return null;
    const len = Math.hypot(dx, up); if (len < PMIN) return null;
    const L = Math.min(len, PMAX), s = L * KP, vz = s * Math.cos(TH), ratio = clamp(dx / up, -1.2, 1.2);
    return { vx: vz * ratio * KDIR, vy: s * Math.sin(TH), vz, fr: L / PMAX };
  }
  function fire() {
    if (!aim || !gm) return; const a = aim; aim = null;
    const l = launchOf(a); if (!l) return;
    ball.vx = l.vx; ball.vy = l.vy; ball.vz = l.vz; ball.fly = true; ball.t0 = api.now(); ball.ready = false;
  }
  const canShoot = P => !!(gm && !gm.over && P.ph === "play" && ball && ball.ready && !ball.fly);
  const pt = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; };
  cv.addEventListener("pointerdown", e => {
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 忽略 */ }
    if (!canShoot(phase(api.now()))) return;
    const p = pt(e);
    if (Math.hypot(p.x - BS.x, p.y - BS.y) < GRABR) aim = { x0: BS.x, y0: BS.y, x: p.x, y: p.y };   // 要「點著球」才開始瞄準
  });
  cv.addEventListener("pointermove", e => { if (aim) { const p = pt(e); aim.x = p.x; aim.y = p.y; } });
  cv.addEventListener("pointerup", e => { if (aim) { const p = pt(e); aim.x = p.x; aim.y = p.y; fire(); } });
  cv.addEventListener("pointercancel", () => { aim = null; });

  /* ───────── 畫面 ───────── */
  function fit() {
    const st = q(".hp-stage"), aw = st.clientWidth - 12, ah = st.clientHeight - 4; if (aw < 50 || ah < 50) return;
    const s = Math.min(aw / W, ah / H), dp = Math.min(window.devicePixelRatio || 1, 2), key = s.toFixed(3) + "|" + dp; if (key === sizeKey) return; sizeKey = key;
    cv.style.width = Math.round(W * s) + "px"; cv.style.height = Math.round(H * s) + "px"; cv.width = Math.round(W * s * dp); cv.height = Math.round(H * s * dp);
  }
  function drawBall(x, y, r, rot, alpha) {
    g.save(); g.globalAlpha = alpha; g.translate(x, y); g.scale(r / BR, r / BR); g.rotate(rot);
    g.beginPath(); g.arc(0, 0, BR, 0, 6.2832); g.clip();
    const gr = g.createRadialGradient(-3, -4, 1, 0, 0, BR); gr.addColorStop(0, "#ffb15a"); gr.addColorStop(1, "#d9631a"); g.fillStyle = gr; g.fillRect(-BR, -BR, BR * 2, BR * 2);
    g.strokeStyle = "#6b2d0a"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-BR, 0); g.lineTo(BR, 0); g.moveTo(0, -BR); g.lineTo(0, BR); g.stroke();
    g.beginPath(); g.arc(-BR * 1.05, 0, BR * 0.85, -1.1, 1.1); g.stroke(); g.beginPath(); g.arc(BR * 1.05, 0, BR * 0.85, Math.PI - 1.1, Math.PI + 1.1); g.stroke();
    g.restore();
  }
  function drawBallAt(b, alpha) { const p = proj(b.x, b.y, b.z); drawBall(p.x, p.y, BR * p.s, b.rot, alpha); }
  // 籃框的一段圓弧（a0～a1，0～π 是後半圈、π～2π 是前半圈）
  function rimArc(hx, hy, a0, a1) {
    g.beginPath();
    for (let i = 0; i <= 18; i++) { const a = a0 + (a1 - a0) * i / 18, p = proj(hx + RW * Math.cos(a), hy, ZH + RW * Math.sin(a)); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }
    g.stroke();
  }
  function drawBoard(h) {
    const bz = ZH + BDZ, a = proj(h.x - BDW, h.y + BD_TOP, bz), c = proj(h.x + BDW, h.y - BD_BOT, bz);
    g.fillStyle = "#e9eef7"; g.fillRect(a.x, a.y, c.x - a.x, c.y - a.y);
    g.strokeStyle = "#9fb0c8"; g.lineWidth = 1.5; g.strokeRect(a.x, a.y, c.x - a.x, c.y - a.y);
    const a2 = proj(h.x - 22, h.y + 34, bz), c2 = proj(h.x + 22, h.y + 4, bz);
    g.strokeStyle = "#c63b2b"; g.lineWidth = 2; g.strokeRect(a2.x, a2.y, c2.x - a2.x, c2.y - a2.y);
    const r0 = proj(h.x, h.y, ZH + RW), r1 = proj(h.x, h.y, bz);
    g.strokeStyle = "#ff6a00"; g.lineWidth = 3; g.beginPath(); g.moveTo(r0.x, r0.y); g.lineTo(r1.x, r1.y); g.stroke();
  }
  function drawNet(h, now) {
    const sway = Math.sin(now / 45) * 5 * Math.max(0, 1 - (now - scoreT) / 700), N = 12, top = [], bot = [];
    for (let i = 0; i <= N; i++) {
      const a = 6.2832 * i / N;
      top.push(proj(h.x + RW * Math.cos(a), h.y, ZH + RW * Math.sin(a)));
      bot.push(proj(h.x + RW * 0.55 * Math.cos(a) + sway, h.y - NETH, ZH + RW * 0.55 * Math.sin(a)));
    }
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1; g.beginPath();
    for (let i = 0; i < N; i++) { g.moveTo(top[i].x, top[i].y); g.lineTo(bot[i + 1].x, bot[i + 1].y); g.moveTo(top[i + 1].x, top[i + 1].y); g.lineTo(bot[i].x, bot[i].y); }
    bot.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke();
  }
  function drawCourt() {
    const yW = proj(0, 0, ZW).y;
    const wg = g.createLinearGradient(0, 0, 0, yW); wg.addColorStop(0, "#1a2a64"); wg.addColorStop(1, "#2c4290"); g.fillStyle = wg; g.fillRect(0, 0, W, yW);   // 後牆
    g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= W; x += 30) { g.moveTo(x, 0); g.lineTo(x, yW); } g.stroke();
    const fg = g.createLinearGradient(0, yW, 0, H); fg.addColorStop(0, "#9a6431"); fg.addColorStop(1, "#6e421d"); g.fillStyle = fg; g.fillRect(0, yW, W, H - yW);   // 地板
    g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 1; g.beginPath();
    for (let x = -600; x <= 600; x += 60) { const a = proj(x, 0, -54), c = proj(x, 0, ZW); g.moveTo(a.x, a.y); g.lineTo(c.x, c.y); }
    for (let z = 0; z < ZW; z += 45) { const a = proj(-600, 0, z), c = proj(600, 0, z); g.moveTo(a.x, a.y); g.lineTo(c.x, c.y); }
    g.stroke();
    const l = [proj(-90, 0, 90), proj(90, 0, 90), proj(90, 0, ZW), proj(-90, 0, ZW)];                  // 籃下的油漆區
    g.fillStyle = "rgba(200,70,50,.28)"; g.beginPath(); l.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath(); g.fill();
    g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = "rgba(255,255,255,.22)"; g.beginPath(); g.ellipse(BS.x, proj(0, 0, 0).y, 24, 6, 0, 0, 6.2832); g.fill();   // 球的站位
    g.fillStyle = "#cfd6e4"; g.fillRect(0, yW - 2, W, 3);
  }
  function draw(P, now, h) {
    fit(); if (!cv.width) return;
    g.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    drawCourt();
    const b = ball || { x: BALL0.x, y: BALL0.y, z: BALL0.z, rot: 0, ready: true, fly: false };
    const sh = proj(b.x, 0, b.z), shr = BR * sh.s * (1 - Math.min(0.6, b.y / 420));
    g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(sh.x, sh.y, shr * 1.1, shr * 0.35, 0, 0, 6.2832); g.fill();   // 球的影子
    const ha = proj(0, 0, ZH).s, behind = b.z > ZH - RW * 0.6, ba = b.ready || b.fly ? 1 : 0.35;
    drawBoard(h);
    g.strokeStyle = "#ff8a2a"; g.lineCap = "round"; g.lineWidth = 6.5 * ha; rimArc(h.x, h.y, 0, Math.PI);          // 籃框後半圈
    if (behind) drawBallAt(b, ba);
    drawNet(h, now);
    g.strokeStyle = "#ff8a2a"; g.lineCap = "round"; g.lineWidth = 6.5 * ha; rimArc(h.x, h.y, Math.PI, 6.2832);      // 籃框前半圈
    if (!behind) drawBallAt(b, ba);
    // 瞄準：力道圈、手指拉線、預測軌跡
    if (aim && ball && !ball.fly) {
      const dx = aim.x - aim.x0, dy = aim.y - aim.y0, len = Math.hypot(dx, dy);
      if (len > 0.5) {
        const l = launchOf(aim), k = Math.min(len, PMAX) / len, fr = Math.min(len, PMAX) / PMAX, ok = !!l;
        g.strokeStyle = ok ? `hsl(${120 - 120 * fr},90%,60%)` : "rgba(255,255,255,.3)"; g.lineWidth = 3; g.beginPath(); g.arc(BS.x, BS.y, BR + 7, -Math.PI / 2, -Math.PI / 2 + 6.2832 * fr); g.stroke();
        g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 2; g.beginPath(); g.moveTo(BS.x, BS.y); g.lineTo(BS.x + dx * k, BS.y + dy * k); g.stroke();
        g.fillStyle = "rgba(255,255,255,.4)"; g.beginPath(); g.arc(BS.x + dx * k, BS.y + dy * k, 6, 0, 6.2832); g.fill();
        if (ok) {
          g.fillStyle = "#ffffff";
          for (let t = 0.04; t < 1.3; t += 0.04) {
            const wx = l.vx * t, wy = BALL0.y + l.vy * t - 0.5 * GRAV * t * t, wz = l.vz * t; if (wy < 0 || wz > ZW) break;
            const p = proj(wx, wy, wz); g.globalAlpha = Math.max(0.1, 1 - t / 1.4); g.beginPath(); g.arc(p.x, p.y, Math.max(1.4, 3 * p.s), 0, 6.2832); g.fill();
          }
          g.globalAlpha = 1;
        }
        g.fillStyle = "#ffe08a"; g.font = `800 12px ${EMOJI_FONT}`; g.textAlign = "left"; g.fillText(Math.round(fr * 100) + "%", BS.x + 24, BS.y + 26);
      }
    }
    fx = fx.filter(e => now - e.t0 < 900);
    for (const e of fx) { const u = (now - e.t0) / 900; g.globalAlpha = 1 - u; g.fillStyle = e.col; g.strokeStyle = "#000a"; g.lineWidth = 3; g.font = `900 20px ${EMOJI_FONT}`; g.textAlign = "center"; g.strokeText(e.txt, e.x, e.y - u * 30); g.fillText(e.txt, e.x, e.y - u * 30); g.globalAlpha = 1; }
    // 倒數／換關／結束的字
    let big = "", sub = "", cnt = "";
    if (P.ph === "cd") { big = `第 ${P.idx + 1} 關`; sub = LV_NAME[P.idx] + (gm && gm.kind === "solo" && P.idx > 0 ? "（上一關通過！）" : ""); cnt = String(Math.max(1, Math.ceil(P.left))); }
    else if (P.ph === "fin" || (gm && gm.fin && !gm.over)) { big = "時間到！"; sub = "等待結算…"; }
    if (big) {
      g.fillStyle = "rgba(5,10,30,.55)"; g.fillRect(0, 150, W, 130);
      g.textAlign = "center"; g.fillStyle = "#fff"; g.font = `900 30px ${EMOJI_FONT}`; g.fillText(big, W / 2, 190); g.fillStyle = "#ffe08a"; g.font = `800 14px ${EMOJI_FONT}`; g.fillText(sub, W / 2, 214);
      if (cnt) { g.fillStyle = "#ffd24a"; g.font = `900 40px ${EMOJI_FONT}`; g.fillText(cnt, W / 2, 262); }
    }
  }
  function hud(P) {
    const on = !!gm && !gm.over; E.hud.classList.toggle("hidden", !on); E.opp.classList.toggle("hidden", !(on && gm.kind === "pk"));
    setT(E.mode, !gm ? "" : gm.kind === "pk" ? "⚔️ PK" : "單人挑戰");
    if (!on) return;
    setT(E.lv, String(Math.min(LV_N, (P.idx != null ? P.idx : gm.idx) + 1)));
    setT(E.lp, String(gm.lp)); E.lp.classList.toggle("ok", gm.kind === "solo" && gm.lp >= NEED);
    E.need.style.display = gm.kind === "solo" ? "" : "none";
    setT(E.sc, String(gm.total));
    setT(E.time, P.ph === "play" ? String(Math.max(0, Math.ceil(LV_SEC - P.lt))) : P.ph === "cd" ? "⏳" + Math.max(1, Math.ceil(P.left)) : "0");
    if (gm.kind === "pk") { const os = pkData ? (pkData["s" + oppOf()] | 0) : 0; setT(E.opp, `你 ${gm.total} 分　vs　${gm.opp} ${os} 分`); }
  }

  /* ───────── 主迴圈 ───────── */
  function loop(ts) {
    raf = requestAnimationFrame(loop);
    if (ov.classList.contains("hidden") || !ov.offsetParent) { last = 0; return; }
    const dt = last ? Math.min(0.033, (ts - last) / 1000) : 0.016; last = ts;
    const nowMs = api.now(); let P = phase(nowMs);
    if (pkWaiting && nowMs - waitBeat > 6000) { waitBeat = nowMs; updateDoc(pkRef, { t: nowMs }).catch(() => {}); }
    if (gm && !gm.over) {
      if (gm.kind === "solo" && P.ph === "lvend") { soloLevelEnd(nowMs); P = phase(nowMs); }
      else if (gm.kind === "pk") { pkTick(nowMs, P); P = phase(nowMs); }
    }
    const hp = hoopAt(P.idx != null ? P.idx : 0, P.ph === "play" ? P.lt : 0);
    if (gm && !gm.over && ball) {
      if (P.ph !== "play") { if (ball.fly) ball = newBall(nowMs, false); ball.ready = false; ball.readyAt = nowMs + 200; aim = null; }
      else {
        if (!ball.fly && !ball.ready && nowMs >= ball.readyAt) ball.ready = true;
        if (ball.fly) {
          const n = Math.max(1, Math.round(dt * 240));
          for (let i = 0; i < n && ball.fly; i++) step(hp, dt / n, nowMs);
          if (Math.abs(ball.x) > 700 || ball.z < -120 || nowMs - ball.t0 > 4500 || (ball.floorT && nowMs - ball.floorT > 900)) ball = newBall(nowMs, false);
        }
      }
    }
    draw(P, nowMs, hp); hud(P);
  }

  /* ───────── 面板：選單、等待、結算 ───────── */
  const show = html => { panel.innerHTML = html; panel.classList.remove("hidden"); };
    function showMenu() {
    gm = null; pkWaiting = false; aim = null; ball = null;
    const i = api.info(), w = waitingFor();
    const lim = n => !i.adOn ? "" : n <= 0 ? "" : n >= 999 ? "" : `（剩 ${n} 次）`;
    const soloTxt = i.adOn && i.solo <= 0 ? "📺 看廣告後再玩單人" : "🏀 單人挑戰" + lim(i.solo);
    const pkTxt = i.adOn && i.pk <= 0 ? "📺 看廣告後再玩 PK" : (w ? "⚔️ 加入 " + esc(w.n1) + " 的 PK" : "⚔️ 找學員 PK") + lim(i.pk);
    show(`<div class="hp-big">🏀</div><h3>投籃機</h3>
<p>手指<b>按住球</b>，朝籃框的方向滑再放開就投籃：<b>滑的角度＝球飛的方向，滑越長力道越大</b>。<br>空心進球 <b>2 分</b>；碰到籃框／籃板才進 <b>1 分</b>。</p>
<div class="hp-lvs"><span>① ${LV_NAME[0]}</span><span>② ${LV_NAME[1]}</span><span>③ ${LV_NAME[2]}</span></div>
<div class="hp-btns"><button type="button" class="hp-btn" data-solo>${soloTxt}</button><button type="button" class="hp-btn" data-pk>${pkTxt}</button><button type="button" class="hp-btn alt" data-x>離開</button></div>
<p class="hp-small">單人：每關 ${LV_SEC} 秒，本關拿到 ${NEED} 分才能過關，總分 ÷ 2 ＝ coin。<br>PK：三關都要玩，總分高的獲勝，贏的人得 ${i.pkCoin} coin。<br>單人、PK 各玩滿 3 次要看一次廣告才能繼續。<br>今天投籃機還能賺 ${i.left} / ${i.cap} coin。</p>`);
    panel.querySelector("[data-solo]").onclick = startSolo;
    panel.querySelector("[data-pk]").onclick = pkEnter;
    panel.querySelector("[data-x]").onclick = closeGame;
  }
  function startSolo() {
    if (api.gate && api.gate.blocked("hoopSolo")) { closeGame(); api.gate.ad("hoopSolo"); return; }   // 單人玩滿 3 次：先看廣告
    if (api.gate) api.gate.use("hoopSolo");
    const n = api.now(); gm = { kind: "solo", idx: 0, lvStart: n + CD_SEC * 1000, total: 0, lp: 0, swish: 0, bank: 0, res: [], over: false, fin: false };
    ball = newBall(n, false); fx = []; aim = null; panel.classList.add("hidden"); panel.innerHTML = "";
  }

  function showWait() {
    pkWaiting = true; waitBeat = api.now(); waitSince = Date.now(); subPk();
    show(`<div class="hp-big">⚔️</div><h3>等待對手…</h3><p>PK 挑戰已建立！<br>另一位學員走到投籃機、按「找學員 PK」就會自動開始。</p><div class="hp-btns"><button type="button" class="hp-btn alt" data-cancel>取消等待</button></div>`);
    panel.querySelector("[data-cancel]").onclick = async () => { await cancelWait(); showMenu(); };
  }
  function showBusy() {
    show(`<div class="hp-big">⏳</div><h3>PK 進行中</h3><p>現在有兩位學員正在 PK，請稍後再來，或先玩單人挑戰。</p><div class="hp-btns"><button type="button" class="hp-btn" data-back>返回</button></div>`);
    panel.querySelector("[data-back]").onclick = showMenu;
  }
  function showEnd(o) {
    const rows = (gm.res || []).map(r => `<div class="hp-row${r.pass ? " ok" : ""}"><span>第 ${r.idx + 1} 關</span><b>${r.lp} 分</b><i>${r.pass ? "✔ 通過" : "✘ 未達 " + NEED}</i></div>`).join("");
    let head, body;
    if (o.pk) {
      head = o.kind === "pk" ? `<div class="hp-big">🏆</div><h3>${o.forfeit ? "對手離開，你獲勝！" : "你贏了！"}</h3>` : o.kind === "pktie" ? `<div class="hp-big">🤝</div><h3>平手</h3>` : `<div class="hp-big">💪</div><h3>這場輸了，再接再厲！</h3>`;
      body = `<p>你 <b style="color:#ffd24a;font-size:22px">${o.mine}</b> 分　vs　${esc(gm.opp)} <b style="color:#ffd24a;font-size:22px">${o.os}</b> 分${o.coins ? `<br>獲得 ${o.coins} coin` : o.kind === "pklose" ? "" : "<br>（今天投籃機的 coin 已達上限）"}</p>`;
    } else {
      head = o.cleared ? `<div class="hp-big">🏆</div><h3>三關全部通過！</h3>` : `<div class="hp-big">🏀</div><h3>挑戰結束</h3>`;
      body = `<div class="hp-rows">${rows}</div><p>總分 <b style="color:#ffd24a;font-size:22px">${gm.total}</b>（空心 ${gm.swish} 球・碰框 ${gm.bank} 球）<br>${o.coins ? `總分 ÷ 2 ＝ 獲得 ${o.coins} coin` : "今天投籃機的 coin 已達上限，或這局沒有得分"}</p>`;
    }
    show(`${head}${body}<div class="hp-btns"><button type="button" class="hp-btn" data-again>再玩一次</button><button type="button" class="hp-btn alt" data-x>離開</button></div>`);
    panel.querySelector("[data-again]").onclick = showMenu;
    panel.querySelector("[data-x]").onclick = closeGame;
  }

  /* ───────── 開啟／關閉 ───────── */
  q(".hp-x").onclick = async () => {
    if (gm && !gm.over) {
      if (gm.kind === "pk") { if (!(await api.ask("離開視為認輸，確定要離開嗎？"))) return; await forfeitPk(); gm.over = true; closeGame(); }
      else { if (!(await api.ask("離開會結束這一局，已得的分數會結算成 coin，確定嗎？"))) return; finishSolo(false, true); }
    } else if (pkWaiting) { await cancelWait(); closeGame(); }
    else closeGame();
  };
  function openGame() {
    if (isOpen) return; isOpen = true; subPk(); ov.classList.remove("hidden"); sizeKey = ""; showMenu(); fit(); last = 0; if (!raf) raf = requestAnimationFrame(loop);
  }
  function closeGame() {
    isOpen = false; pkWaiting = false; gm = null; ball = null; aim = null; ov.classList.add("hidden"); panel.innerHTML = ""; cancelAnimationFrame(raf); raf = 0;
  }

  return {
    obs,
    update(t, now) {
      const on = Math.floor(t / 350) % 2; leds.forEach((m, k) => m.material.color.set((k + on) % 2 ? "#ffe58a" : "#ff5d73"));
      const p = ctx.getPos(); let d = 1e9; for (const m of ctx.mach) d = Math.min(d, Math.hypot(p.x - m.x, p.y - m.z));
      if (d < 320 || isOpen) subPk(); else if (pkUnsub && !pkWaiting) unsubPk();
    },
    info(b) {
      const w = waitingFor();
      return { name: `🏀 投籃機${w ? `・⚔️ ${w.n1} 正在等 PK` : ""}`, acts: [{ label: "🏀 開始玩", fn: openGame }] };
    },
    playing: () => isOpen,
    destroy() {
      if (pkWaiting) cancelWait();
      closeGame(); unsubPk(); ov.remove(); ctx.root.remove(cg);
      cg.traverse(x => { x.geometry?.dispose?.(); const m = x.material; if (m && m.map) m.map.dispose?.(); m?.dispose?.(); });
    }
  };
}
