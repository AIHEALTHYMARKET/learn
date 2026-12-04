/* ───────────── 上線紀錄（sessions.js） ─────────────
   每位學員登入後，每 2 分鐘寫入一次「心跳」到 loginSessions 集合：
     { uid, email, name, start（開始毫秒）, last（最後一次心跳毫秒） }
   上線長度 ＝ last − start（誤差約 ±2 分鐘）。
   紀錄只有管理員能刪除，學員無法修改或刪除，所以過去的紀錄會一直保留。
   超過 15 分鐘沒有心跳（睡眠、關機、離線）→ 下次回來算新的一次上線。 */
import { doc, setDoc, updateDoc, collection, getDocs, query, orderBy, limit } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const BEAT_MS = 120000;        // 心跳間隔（越短越準，但越耗免費寫入額度）
const GAP_MS = 15 * 60000;     // 超過這段時間沒心跳 → 視為新的一次上線
const ONLINE_MS = 5 * 60000;   // 最後心跳在這段時間內 → 顯示「線上」
const MAX_ROWS = 1000;         // 後台一次讀取最近幾筆紀錄
const SHOW_ROWS = 300;         // 明細最多顯示幾筆

let db = null, esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let user = null, cur = null, timer = null, busy = false, wired = false;
let rows = [], filterUid = "";

export function init(o) { db = o.db; if (o.esc) esc = o.esc; }

async function beat() {
  if (!db || !user || busy) return;
  busy = true;
  const now = Date.now();
  try {
    if (!cur || now - cur.last > GAP_MS) {
      const id = now.toString(36) + Math.random().toString(36).slice(2, 8);
      await setDoc(doc(db, "loginSessions", id), { uid: user.uid, email: user.email || "", name: user.displayName || "", start: now, last: now });
      cur = { id, start: now, last: now };
    } else {
      await updateDoc(doc(db, "loginSessions", cur.id), { last: now });
      cur.last = now;
    }
  } catch (e) { console.warn("上線紀錄寫入失敗（Firestore Rules 可能尚未更新）", e.code || e.message); }
  finally { busy = false; }
}

export function start(u) {
  if (!u) return;
  if (user && user.uid === u.uid && timer) return;
  user = u; cur = null;
  if (!wired) {
    wired = true;
    document.addEventListener("visibilitychange", () => { beat(); });
    window.addEventListener("pagehide", () => { beat(); });
  }
  clearInterval(timer);
  beat();
  timer = setInterval(() => { if (!document.hidden) beat(); }, BEAT_MS);
}

// 登出前呼叫：先補寫最後一次，再停止
export async function stop() {
  clearInterval(timer); timer = null;
  if (user) { try { await beat(); } catch (_) { /* 忽略 */ } }
  user = null; cur = null;
}

/* ───────────── 管理員後台：上線紀錄 ───────────── */
const fmtDur = ms => {
  const m = Math.round(ms / 60000);
  if (m < 1) return "不到 1 分鐘";
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} 小時${r ? " " + r + " 分" : ""}` : `${m} 分鐘`;
};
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
    if (!u) { u = { uid: r.uid, name: r.name, email: r.email, count: 0, total: 0, today: 0, lastAt: 0 }; byUser.set(r.uid, u); }
    const len = Math.max(0, r.last - r.start);
    u.count++; u.total += len;
    if (r.last > today0) u.today += r.last - Math.max(r.start, today0);
    if (r.last > u.lastAt) u.lastAt = r.last;
    if (r.name) u.name = r.name;
  });
  const users = [...byUser.values()].sort((a, b) => (Number(now - b.lastAt < ONLINE_MS) - Number(now - a.lastAt < ONLINE_MS)) || b.lastAt - a.lastAt);
  const onlineN = users.filter(u => now - u.lastAt < ONLINE_MS).length;

  const summary = users.map(u => {
    const on = now - u.lastAt < ONLINE_MS;
    return `<div class="member-row"><div><b>${esc(u.name || "未提供名稱")}　<span style="font-size:11px;color:${on ? "#16835f" : "#98a1af"}">${on ? "● 線上" : "離線"}</span></b><small>${esc(u.email || "")}</small><small>登入 ${u.count} 次 · 累計 ${esc(fmtDur(u.total))} · 今日 ${esc(fmtDur(u.today))} · 最近上線 ${esc(fmtAt(u.lastAt))}</small></div><button class="mini-btn" data-sessfilter="${esc(u.uid)}">看明細</button></div>`;
  }).join("") || "<div class='empty-state'>目前還沒有上線紀錄。</div>";

  const list = (filterUid ? rows.filter(r => r.uid === filterUid) : rows).slice(0, SHOW_ROWS);
  const detail = list.map(r => {
    const len = r.last - r.start, on = now - r.last < ONLINE_MS;
    return `<div class="member-row"><div><b>${esc(r.name || r.email || "會員")}${on ? "　<span style='font-size:11px;color:#16835f'>● 線上</span>" : ""}</b><small>${esc(fmtFull(r.start))} → ${on ? "進行中" : esc(fmtAt(r.last))}</small></div><span class="status-pill">${esc(fmtDur(len))}</span></div>`;
  }).join("") || "<div class='empty-state'>沒有紀錄。</div>";

  box.innerHTML = `<div class="panel"><div class="panel-heading"><h3>學員上線總覽</h3><span class="new-badge">${onlineN} 人線上</span></div><p class="form-hint" style="margin:-6px 0 8px">每 2 分鐘記錄一次，長度誤差約 ±2 分鐘；超過 15 分鐘沒有活動就算離線。紀錄永久保留，學員無法刪除。目前顯示最近 ${MAX_ROWS} 筆內的統計。</p>${summary}</div>`
    + `<div class="panel"><div class="panel-heading"><h3>上線明細${filterUid ? "（單一學員）" : "（全部）"}</h3>${filterUid ? '<button class="text-btn" id="sessAll">顯示全部 →</button>' : '<button class="text-btn" id="sessReload">重新整理</button>'}</div>${detail}</div>`;
  box.querySelectorAll("[data-sessfilter]").forEach(b => b.onclick = () => { filterUid = b.dataset.sessfilter; paint(); });
  const all = document.getElementById("sessAll"); if (all) all.onclick = () => { filterUid = ""; paint(); };
  const rl = document.getElementById("sessReload"); if (rl) rl.onclick = () => renderAdmin();
}
