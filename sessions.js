/* ───────────── 上線紀錄（sessions.js） ─────────────
   每位學員登入後，每 2 分鐘寫入一次「心跳」到 loginSessions 集合：
     { uid, email, name, start（開始毫秒）, last（最後一次心跳毫秒） }
   上線長度 ＝ last − start（誤差約 ±2 分鐘）。
   另外每筆紀錄含 t：這次上線在各「分頁 v:／分類 c:／課程 l:」累計停留的秒數，
   例如 { "v:mp3": 320, "c:abc123": 300, "l:xyz789": 210 }，後台用它分析學員實際學了什麼。
   只在「視窗在前景」且「30 分鐘內有操作」時才計時（睡眠、切到別的 App 不算）。
   紀錄只有管理員能刪除，學員無法修改或刪除，所以過去的紀錄會一直保留。
   超過 15 分鐘沒有心跳（睡眠、關機、離線）→ 下次回來算新的一次上線。 */
import { doc, setDoc, updateDoc, collection, getDocs, query, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const BEAT_MS = 120000;        // 心跳間隔（越短越準，但越耗免費寫入額度）
const GAP_MS = 15 * 60000;     // 超過這段時間沒心跳 → 視為新的一次上線
const ONLINE_MS = 5 * 60000;   // 最後心跳在這段時間內 → 顯示「線上」
const MAX_ROWS = 1000;         // 後台一次讀取最近幾筆紀錄
const SHOW_ROWS = 300;         // 明細最多顯示幾筆
const TICK_MS = 5000;          // 停留時間每幾毫秒取樣一次
const IDLE_MS = 30 * 60000;    // 超過這段時間完全沒有操作 → 不再計入停留
const MAX_KEYS = 45;           // 單次上線最多記幾個地點（超過併入「其他」；Rules 上限 60）

let db = null, esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let user = null, cur = null, timer = null, busy = false, wired = false;
let rows = [], filterUid = "";
let getPlace = () => ({}), labelOf = k => k;
let acc = {}, tickTimer = null, lastTick = Date.now(), lastInput = Date.now();

export function init(o) { db = o.db; if (o.esc) esc = o.esc; if (o.getPlace) getPlace = o.getPlace; if (o.labelOf) labelOf = o.labelOf; }

// ── 停留時間累計 ──
const keyId = x => String(x || "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40);
function addKey(k, sec) {
  if (!(k in acc) && Object.keys(acc).length >= MAX_KEYS) k = "x:other";
  acc[k] = (acc[k] || 0) + sec;
}
function tick() {
  const now = Date.now(), dt = Math.min(now - lastTick, 15000); lastTick = now;
  if (!user || document.hidden || now - lastInput > IDLE_MS) return;
  let p = {}; try { p = getPlace() || {}; } catch (_) { /* 忽略 */ }
  const sec = dt / 1000;
  if (p.view) addKey("v:" + keyId(p.view), sec);
  if (p.cat) addKey("c:" + keyId(p.cat), sec);
  if (p.lesson) addKey("l:" + keyId(p.lesson), sec);
}
const snapshotT = () => Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, Math.round(v)]));

async function beat() {
  if (!db || !user || busy) return;
  busy = true;
  const now = Date.now();
  try {
    if (cur && now - cur.last > GAP_MS) acc = {}; // 上一次上線已結束，新的一次從 0 開始累計
    const t = snapshotT();
    if (!cur || now - cur.last > GAP_MS) {
      const id = now.toString(36) + Math.random().toString(36).slice(2, 8);
      await setDoc(doc(db, "loginSessions", id), { uid: user.uid, email: user.email || "", name: user.displayName || "", start: now, last: now, t });
      cur = { id, start: now, last: now };
    } else {
      await updateDoc(doc(db, "loginSessions", cur.id), { last: now, t });
      cur.last = now;
    }
  } catch (e) { console.warn("上線紀錄寫入失敗（Firestore Rules 可能尚未更新）", e.code || e.message); }
  finally { busy = false; }
}

export function start(u) {
  if (!u) return;
  if (user && user.uid === u.uid && timer) return;
  user = u; cur = null; acc = {}; lastTick = Date.now(); lastInput = Date.now();
  if (!wired) {
    wired = true;
    ["pointerdown", "keydown", "touchstart", "scroll", "wheel"].forEach(ev => document.addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", () => { beat(); });
    window.addEventListener("pagehide", () => { beat(); });
  }
  clearInterval(timer); clearInterval(tickTimer);
  tickTimer = setInterval(tick, TICK_MS);
  beat();
  timer = setInterval(() => { if (!document.hidden) beat(); }, BEAT_MS);
}

// 登出前呼叫：先補寫最後一次，再停止
export async function stop() {
  clearInterval(timer); timer = null; clearInterval(tickTimer); tickTimer = null;
  if (user) { try { await beat(); } catch (_) { /* 忽略 */ } }
  user = null; cur = null; acc = {};
}

/* ───────────── 管理員後台：上線紀錄 ───────────── */
const fmtDur = ms => {
  const m = Math.round(ms / 60000);
  if (m < 1) return "不到 1 分鐘";
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} 小時${r ? " " + r + " 分" : ""}` : `${m} 分鐘`;
};
const fmtSec = s => s < 60 ? `${Math.round(s)} 秒` : fmtDur(s * 1000);
const sumT = list => { const o = {}; list.forEach(r => { for (const [k, v] of Object.entries(r.t || {})) if (typeof v === "number") o[k] = (o[k] || 0) + v; }); return o; };
const topOf = (sum, prefix, n) => Object.entries(sum).filter(([k]) => k.startsWith(prefix)).sort((a, b) => b[1] - a[1]).slice(0, n);
const bars = (title, items) => !items.length ? "" : `<h4 style="margin:14px 0 4px">${esc(title)}</h4>` + items.map(([k, v]) => `<div style="margin:7px 0"><div style="display:flex;justify-content:space-between;gap:8px;font-size:13px"><span>${esc(labelOf(k))}</span><b>${esc(fmtSec(v))}</b></div><div style="height:6px;border-radius:99px;background:rgba(128,128,128,.2)"><div style="height:6px;border-radius:99px;background:#c9a45e;width:${Math.max(3, Math.round(v / items[0][1] * 100))}%"></div></div></div>`).join("");
const fmtAt = t => new Date(t).toLocaleString("zh-TW", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const fmtFull = t => new Date(t).toLocaleString("zh-TW", { hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

export async function renderAdmin() {
  const box = document.getElementById("sessionsBody"); if (!box) return;
  box.innerHTML = "<div class='empty-state'>載入中…</div>";
  try {
    const snap = await getDocs(query(collection(db, "loginSessions"), orderBy("start", "desc"), limit(MAX_ROWS)));
    rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => typeof r.start === "number" && typeof r.last === "number");
  } catch (e) {
    console.error(e);
    box.innerHTML = "<div class='empty-state'>讀取失敗：" + esc(e.code || e.message) + "（請確認 Firestore Rules 已發布最新版）</div>";
    return;
  }
  paint();
}

function paint() {
  const box = document.getElementById("sessionsBody"); if (!box) return;
  const now = Date.now(), d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const today0 = d0.getTime();
  const byUser = new Map();
  rows.forEach(r => {
    let u = byUser.get(r.uid);
    if (!u) { u = { uid: r.uid, name: r.name, email: r.email, count: 0, total: 0, today: 0, lastAt: 0, rows: [] }; byUser.set(r.uid, u); }
    const len = Math.max(0, r.last - r.start);
    u.count++; u.total += len;
    if (r.last > today0) u.today += r.last - Math.max(r.start, today0);
    if (r.last > u.lastAt) u.lastAt = r.last;
    if (r.name) u.name = r.name;
    u.rows.push(r);
  });
  const users = [...byUser.values()].sort((a, b) => (Number(now - b.lastAt < ONLINE_MS) - Number(now - a.lastAt < ONLINE_MS)) || b.lastAt - a.lastAt);
  const onlineN = users.filter(u => now - u.lastAt < ONLINE_MS).length;

  const summary = users.map(u => {
    const on = now - u.lastAt < ONLINE_MS;
    return `<div class="member-row"><div><b>${esc(u.name || "未提供名稱")}　<span style="font-size:11px;color:${on ? "#16835f" : "#98a1af"}">${on ? "● 線上" : "離線"}</span></b><small>${esc(u.email || "")}</small><small>登入 ${u.count} 次 · 累計 ${esc(fmtDur(u.total))} · 今日 ${esc(fmtDur(u.today))} · 最近上線 ${esc(fmtAt(u.lastAt))}</small>${(() => { const top = topOf(sumT(u.rows), "c:", 2); return top.length ? `<small>最常停留：${top.map(([k, v]) => esc(labelOf(k)) + " " + esc(fmtSec(v))).join("、")}</small>` : ""; })()}</div><button class="mini-btn" data-sessfilter="${esc(u.uid)}">看明細</button></div>`;
  }).join("") || "<div class='empty-state'>目前還沒有上線紀錄。</div>";

  const list = (filterUid ? rows.filter(r => r.uid === filterUid) : rows).slice(0, SHOW_ROWS);
  const detail = list.map(r => {
    const len = r.last - r.start, on = now - r.last < ONLINE_MS;
    return `<div class="member-row"><div><b>${esc(r.name || r.email || "會員")}${on ? "　<span style='font-size:11px;color:#16835f'>● 線上</span>" : ""}</b><small>${esc(fmtFull(r.start))} → ${on ? "進行中" : esc(fmtAt(r.last))}</small>${(() => { const c = topOf(r.t || {}, "c:", 2), l = topOf(r.t || {}, "l:", 1); const parts = [...c, ...l].map(([k, v]) => esc(labelOf(k)) + " " + esc(fmtSec(v))); return parts.length ? `<small>停留：${parts.join("、")}</small>` : ""; })()}</div><span class="status-pill">${esc(fmtDur(len))}</span></div>`;
  }).join("") || "<div class='empty-state'>沒有紀錄。</div>";

  const scope = filterUid ? rows.filter(r => r.uid === filterUid) : rows, sum = sumT(scope);
  const who = filterUid ? (byUser.get(filterUid)?.name || byUser.get(filterUid)?.email || "此學員") : "全部學員";
  const dist = `<div class="panel"><div class="panel-heading"><h3>學習分佈（${esc(who)}）</h3></div><p class="form-hint" style="margin:-6px 0 4px">只計算畫面在前景、且 30 分鐘內有操作的時間；看影片或聽音檔若完全沒有點擊，最多計入 30 分鐘。細節只從新版開始累積，舊紀錄沒有這項資料。</p>`
    + (Object.keys(sum).length ? bars("各分頁停留", topOf(sum, "v:", 8)) + bars("各分類停留", topOf(sum, "c:", 8)) + bars("停留最久的課程", topOf(sum, "l:", 10)) : "<div class='empty-state'>還沒有停留細節。學員更新到新版後再使用，就會開始累積。</div>")
    + `</div>`;
  box.innerHTML = `<div class="panel"><div class="panel-heading"><h3>學員上線總覽</h3><span class="new-badge">${onlineN} 人線上</span></div><p class="form-hint" style="margin:-6px 0 8px">每 2 分鐘記錄一次，長度誤差約 ±2 分鐘；超過 15 分鐘沒有活動就算離線。紀錄永久保留，學員無法刪除。目前顯示最近 ${MAX_ROWS} 筆內的統計。</p>${summary}</div>`
    + dist
    + `<div class="panel"><div class="panel-heading"><h3>上線明細${filterUid ? "（單一學員）" : "（全部）"}</h3>${filterUid ? '<button class="text-btn" id="sessAll">顯示全部 →</button>' : '<button class="text-btn" id="sessReload">重新整理</button>'}</div>${detail}</div>`;
  box.querySelectorAll("[data-sessfilter]").forEach(b => b.onclick = () => { filterUid = b.dataset.sessfilter; paint(); });
  const all = document.getElementById("sessAll"); if (all) all.onclick = () => { filterUid = ""; paint(); };
  const rl = document.getElementById("sessReload"); if (rl) rl.onclick = () => renderAdmin();
}
