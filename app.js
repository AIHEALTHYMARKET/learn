import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, collection, getDocs, query, where, orderBy, serverTimestamp, writeBatch } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { esc, secs, fmtTime, parseYoutube, parseMp3Source, audioSrc, driveIdOf, driveSources, safeCover } from "./helpers.js";
import * as game from "./game.js";
import * as sess from "./sessions.js";

/* ───────────── 設定 ───────────── */
// 管理員 Gmail。必須與 firestore.rules 裡的 isAdmin() Email 完全相同。
const ADMIN_EMAIL = "diabolo.weien@gmail.com";
// 播放時最少每隔幾毫秒才寫入一次進度（避免超出 Firebase Spark 免費寫入額度）。
const SAVE_EVERY_MS = 20000;
// 每日任務：筆記必須「超過」這個字數（不含空白）才算任務完成
const NOTE_MIN = 50;
const noteLen = s => Array.from(String(s ?? "").replace(/\s/g, "")).length;
// 完成判定：實際「連續播放過」的秒數，必須涵蓋整個檔案。
// 容許少量誤差（秒），避免因為最後一個 timeupdate 沒剛好落在結尾而永遠無法完成。
// 想要完全嚴格就改成 0。
const COMPLETE_TOLERANCE_SEC = 2;

/* ───────────── 直式影片顯示（不需要改 styles.css） ─────────────
   直式影片（9:16）放在橫式（16:9）的播放框裡會變得很小或被裁掉。
   這裡注入一段 CSS：當播放器是「直式模式」時，播放框改成 9:16、置中，高度依螢幕自動縮放，
   讓整支影片完整顯示；全螢幕時也會自動填滿。 */
(function injectVerticalCss() {
  if (document.getElementById("vertVideoCss")) return;
  const st = document.createElement("style");
  st.id = "vertVideoCss";
  st.textContent = `
.modal-card{max-height:94vh;overflow-y:auto;-webkit-overflow-scrolling:touch}
.media-frame.yt.vert{aspect-ratio:auto!important;height:auto!important;max-height:none!important;padding:0!important;background:transparent!important}
.yt-box.vert{width:100%;height:auto}
.yt-box.vert .yt-stage{position:relative!important;height:min(70vh,680px)!important;width:auto!important;max-width:100%;aspect-ratio:9/16;margin:0 auto;padding:0!important;background:#000;overflow:hidden}
.yt-box.vert .yt-stage iframe,.yt-box.vert .yt-stage #youtubePlayer{position:absolute!important;top:0;left:0;right:0;bottom:0;width:100%!important;height:100%!important;border:0}
.yt-box.vert .yt-shield{position:absolute!important;top:0;left:0;right:0;bottom:0}
.yt-box.vert:fullscreen{display:flex;flex-direction:column;background:#000;width:100vw;height:100vh}
.yt-box.vert:fullscreen .yt-stage{height:auto!important;flex:1 1 auto;min-height:0;max-height:none;align-self:center}
.yt-box.vert:-webkit-full-screen{display:flex;flex-direction:column;background:#000;width:100vw;height:100vh}
.yt-box.vert:-webkit-full-screen .yt-stage{height:auto!important;flex:1 1 auto;min-height:0;max-height:none;align-self:center}
.yt-orient{font-size:11px;white-space:nowrap;width:auto!important;padding-left:8px!important;padding-right:8px!important}
`;
  document.head.appendChild(st);
})();
// 偏好：h＝橫式、v＝直式；其他＝自動
const ORIENT_KEY = id => "ytOrient." + id;
const getOrientPref = id => { try { const v = localStorage.getItem(ORIENT_KEY(id)); return v === "h" || v === "v" ? v : ""; } catch (_) { return ""; } };
const setOrientPref = (id, v) => { try { localStorage.setItem(ORIENT_KEY(id), v); } catch (_) { /* 忽略 */ } };
// 用 YouTube 縮圖判斷是否為直式：直式影片的縮圖左右兩側會是黑邊。失敗（跨網域、逾時）就回傳 null。
function detectVertical(videoId) {
  return new Promise(resolve => {
    let settled = false;
    const done = v => { if (!settled) { settled = true; resolve(v); } };
    const timer = setTimeout(() => done(null), 4000);
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const w = img.naturalWidth, h = img.naturalHeight;
          if (!w || !h) { clearTimeout(timer); done(null); return; }
          const c = document.createElement("canvas"); c.width = w; c.height = h;
          const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
          const sideW = Math.max(2, Math.floor(w * 0.12)), cx = Math.floor(w * 0.35), cw = Math.floor(w * 0.3);
          const mean = (x, wid) => {
            const d = g.getImageData(x, Math.floor(h * 0.1), wid, Math.floor(h * 0.8)).data; let s = 0, n = 0;
            for (let i = 0; i < d.length; i += 16) { s += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; n++; }
            return n ? s / n : 0;
          };
          const left = mean(0, sideW), right = mean(w - sideW, sideW), center = mean(cx, cw);
          clearTimeout(timer);
          done(left < 14 && right < 14 && center > 22);
        } catch (_) { clearTimeout(timer); done(null); }
      };
      img.onerror = () => { clearTimeout(timer); done(null); };
      img.src = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
    } catch (_) { clearTimeout(timer); done(null); }
  });
}

/* ───────────── Dropbox 音檔連結 ─────────────
   Dropbox 的分享連結（…?dl=0）是網頁，不能直接給 <audio> 播放。
   這裡把它轉成直連網址：網域換成 dl.dropboxusercontent.com，並改成 raw=1。
   舊的 Drive 課程與 audio/檔名.mp3 完全不受影響。 */
const DROPBOX_RE = /^\s*https?:\/\/([a-z0-9-]+\.)?(dropbox\.com|dropboxusercontent\.com)\//i;
const isDropbox = s => typeof s === "string" && DROPBOX_RE.test(s);
function dropboxDirect(raw) {
  try {
    const u = new URL(String(raw).trim());
    u.hostname = "dl.dropboxusercontent.com";
    u.searchParams.delete("dl");
    u.searchParams.set("raw", "1");
    return u.toString();
  } catch (_) { return ""; }
}
// 新增／編輯課程時：Dropbox 連結直接轉成直連網址；其他來源照舊交給 parseMp3Source
const mp3Id = raw => isDropbox(raw) ? dropboxDirect(raw) : parseMp3Source(raw);
// 播放時：Dropbox 一律再轉一次（舊資料存的若是分享連結也能播）；其他照舊用 audioSrc
const mp3Src = id => isDropbox(id) ? dropboxDirect(id) : audioSrc(id);

/* ───────────── 閱讀：任何可嵌入的連結 ─────────────
   接受：一般 https 網址，或整段 <iframe> 嵌入碼；常見網站會自動轉成嵌入網址。
   FlipHTML5 與其他網址原樣使用，所以舊書不受影響。 */
function parseEmbed(raw) {
  let s = String(raw || "").trim();
  if (!s) return "";
  const m = s.match(/<iframe[^>]*\ssrc\s*=\s*["']([^"']+)["']/i);
  if (m) s = m[1].trim();
  if (s.startsWith("//")) s = "https:" + s;
  s = s.replace(/&amp;/g, "&");
  let u;
  try { u = new URL(s); } catch (_) { return ""; }
  if (u.protocol !== "https:") return "";
  const h = u.hostname.replace(/^www\./, "");
  let id;
  // YouTube
  if (h === "youtu.be") { id = u.pathname.slice(1).split("/")[0]; return id ? `https://www.youtube.com/embed/${id}` : ""; }
  if (h === "youtube.com" || h === "m.youtube.com") {
    if (u.pathname === "/watch" && (id = u.searchParams.get("v"))) return `https://www.youtube.com/embed/${id}`;
    if (u.pathname === "/playlist" && (id = u.searchParams.get("list"))) return `https://www.youtube.com/embed/videoseries?list=${id}`;
    if ((id = u.pathname.match(/^\/shorts\/([^/]+)/)?.[1])) return `https://www.youtube.com/embed/${id}`;
  }
  // Vimeo
  if (h === "vimeo.com" && (id = u.pathname.match(/^\/(\d+)/)?.[1])) return `https://player.vimeo.com/video/${id}`;
  // Google Drive 檔案（PDF、影片等）
  if (h === "drive.google.com" && (id = u.pathname.match(/\/file\/d\/([^/]+)/)?.[1])) return `https://drive.google.com/file/d/${id}/preview`;
  // Google 文件／簡報／試算表
  if (h === "docs.google.com") {
    const d = u.pathname.match(/^(\/(?:document|presentation|spreadsheets)\/d\/[^/]+)\/(?:edit|view|pub)?/);
    if (d && !/\/(preview|embed)/.test(u.pathname)) return `https://docs.google.com${d[1]}/preview`;
  }
  return u.toString();
}

const $ = id => document.getElementById(id);
const configMissing = !firebaseConfig || Object.values(firebaseConfig).some(v => !v || /YOUR_/.test(String(v)));
let auth = null, db = null;
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });
if (!configMissing) { const app = initializeApp(firebaseConfig); auth = getAuth(app); db = getFirestore(app); }

/* ───────────── 狀態 ───────────── */
let currentUser = null, isAdmin = false, profile = null;
let categories = [], lessons = [], progressMap = {}, notes = [], announcements = [], books = [], accessMap = {};
let siteAccess = { follow: false, sites: [] };
let currentCategory = null, currentView = "home";
let activeLesson = null, audioEl = null, ytPlayer = null, ytTimer = null, lastSaveAt = 0, lastSavedPos = -1;

/* ───────────── 小工具 ───────────── */
let toastTimer;
const toast = msg => { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 3200); };
const isAdminUser = u => !!u?.email && u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
const isApproved = () => isAdmin || profile?.status === "approved"; // 舊制整體會員資格：目前只用在「需審核的書本」
// 分類進入權限：有 requiresApproval 欄位就照欄位（視頻課程也能設為公開）；舊的視頻課程沒有欄位時預設需審核
const needsApproval = c => c.requiresApproval !== undefined ? !!c.requiresApproval : c.type === "nutrition";
const accessStatus = c => accessMap[c.id] || "";   // "" | "pending" | "approved"
const categoryAllowed = c => isAdmin || !needsApproval(c) || accessMap[c.id] === "approved";
const progressFor = id => progressMap[id] || { percent: 0, completed: false, position: 0 };
const catName = id => categories.find(c => c.id === id)?.name || "未分類";
// 排序：有 order 的依 order 由小到大；沒有 order 的（舊資料或新增的）排在後面，依新增時間
const sortKey = x => typeof x.order === "number" ? x.order : 1e12 + secs(x.createdAt);
const byOrder = (x, y) => sortKey(x) - sortKey(y);
const byCreated = (x, y) => secs(x.createdAt) - secs(y.createdAt);
const nowStamp = () => ({ seconds: Math.floor(Date.now() / 1000) });
const run = async (fn, okMsg) => {
  try { await fn(); if (okMsg) toast(okMsg); return true; }
  catch (e) { console.error(e); toast("操作失敗：" + (e.code === "permission-denied" ? "沒有權限（請確認 Firestore Rules 已發布、且用管理員帳號登入）" : (e.message || e.code))); return false; }
};
// 提供給 game.js：資料來源（每次呼叫都取最新）、直接開啟某個學習單元、筆記字數規則
game.init({ db, toast, esc, run, NOTE_MIN, noteLen, goLesson, data: () => ({ lessons, progressMap, notes, categories }) });
// 上線紀錄（sessions.js）
sess.init({
  db, esc,
  // 目前所在位置：分頁、分類、正在開啟的課程（用來累計停留時間）
  getPlace: () => ({
    view: currentView,
    cat: activeLesson ? activeLesson.categoryId : ((currentView === "mp3" || currentView === "nutrition") && currentCategory ? currentCategory.id : ""),
    lesson: activeLesson?.id || ""
  }),
  // 後台把 v:／c:／l: 代碼轉成看得懂的名稱
  labelOf: key => {
    const i = key.indexOf(":"), k = key.slice(0, i), id = key.slice(i + 1);
    if (k === "v") return VIEW_TITLES[id] || id;
    if (k === "c") return categories.find(c => c.id === id)?.name || "（已刪除的分類）";
    if (k === "l") { const l = lessons.find(x => x.id === id); return l ? `${l.title}（${catName(l.categoryId)}）` : "（已刪除的課程）"; }
    return "其他";
  }
});

/* ───────────── 登入 ───────────── */
const ua = navigator.userAgent || "";
const inAppBrowser = /FBAN|FBAV|Instagram|Line\/|MicroMessenger|WhatsApp|Messenger|Snapchat|TikTok|; wv\)/i.test(ua);
function authErrorText(e) {
  switch (e?.code) {
    case "auth/unauthorized-domain": return "此網站網域尚未加入 Firebase 的「已授權網域」。請到 Firebase → Authentication → Settings → Authorized domains 加入你的 GitHub Pages 網域。";
    case "auth/popup-blocked": return "瀏覽器擋住了登入視窗，請允許彈出視窗後再試一次。";
    case "auth/network-request-failed": return "網路連線失敗，請檢查網路後再試。";
    case "auth/operation-not-allowed": return "尚未在 Firebase 啟用 Google 登入方式。";
    case "auth/internal-error": case "auth/invalid-api-key": return "Firebase 設定可能有誤，請重新檢查 firebase-config.js。";
    default: return (e?.message || "登入失敗") + (e?.code ? `（${e.code}）` : "");
  }
}
if (configMissing) {
  $("loginError").textContent = "尚未完成設定：請先把 Firebase 網頁應用程式設定貼進 firebase-config.js（見 SETUP_GUIDE）。";
  $("loginBtn").disabled = true;
} else if (inAppBrowser) {
  $("loginError").textContent = "偵測到你可能正在 LINE／Facebook／WhatsApp 等 App 內建瀏覽器開啟，Google 會擋住這裡的登入。請點右上角選單，選「用 Chrome／Safari 開啟」。";
}
$("loginBtn").addEventListener("click", async () => {
  if (configMissing) return;
  $("loginError").textContent = "";
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") {
      try { await signInWithRedirect(auth, provider); return; } catch (e2) { e = e2; }
    }
    $("loginError").textContent = authErrorText(e);
  }
});
const doLogout = async () => { await sess.stop().catch(() => {}); await game.flush().catch(() => {}); signOut(auth); };
$("logoutBtn").addEventListener("click", doLogout);
$("logoutTop").addEventListener("click", doLogout);
if (auth) getRedirectResult(auth).catch(e => { $("loginError").textContent = authErrorText(e); });

/* ───────────── 載入資料 ───────────── */
async function loadAll() {
  isAdmin = isAdminUser(currentUser);
  const uid = currentUser.uid;
  // 先讀自己的會員資料：被管理員暫停的帳號不再往下載入任何內容
  const p = await getDoc(doc(db, "users", uid));
  if (!isAdmin && p.exists() && p.data().suspended === true) { const err = new Error("suspended"); err.code = "suspended"; throw err; }
  const [c, pr, n, a, ac] = await Promise.all([
    getDocs(query(collection(db, "categories"), orderBy("createdAt", "asc"))),
    getDocs(collection(db, "users", uid, "progress")),
    getDocs(collection(db, "users", uid, "notes")),
    getDocs(query(collection(db, "announcements"), orderBy("createdAt", "desc"))),
    // 我的分類申請紀錄（Rules 只允許用 uid 條件查自己的）
    getDocs(query(collection(db, "categoryAccess"), where("uid", "==", uid))).catch(e => { console.warn("讀取分類申請失敗（Firestore Rules 可能尚未更新）", e.code); return null; })
  ]);
  accessMap = {}; ac?.forEach(d => { const x = d.data(); if (x.categoryId) accessMap[x.categoryId] = x.status; });
  if (p.exists()) profile = p.data();
  else {
    const base = { email: currentUser.email, name: currentUser.displayName || "", photoURL: currentUser.photoURL || "", status: "pending", createdAt: serverTimestamp() };
    await setDoc(doc(db, "users", uid), base);
    profile = { ...base, createdAt: nowStamp() };
  }
  categories = c.docs.map(d => ({ id: d.id, ...d.data() })).sort(byOrder);
  // 管理員一次讀全部；其他人只查詢「有權進入的分類」，這樣才符合 Firestore Rules。
  let snaps;
  if (isAdmin) snaps = [await getDocs(query(collection(db, "lessons"), orderBy("createdAt", "asc")))];
  else snaps = await Promise.all(
    categories.filter(cat => categoryAllowed(cat))
      .map(cat => getDocs(query(collection(db, "lessons"), where("categoryId", "==", cat.id))).catch(e => { console.warn("讀取分類課程失敗", cat.id, e.code); return null; }))
  );
  lessons = snaps.filter(Boolean).flatMap(s => s.docs.map(d => ({ id: d.id, ...d.data() })));
  lessons.sort(byOrder); // 依管理員設定的順序排列（未設定的依新增時間）
  // 書本：未核准會員只能查「不需審核」的書（才符合 Rules）。失敗（例如 Rules 尚未更新）不影響其他功能。
  try {
    const bs = isApproved()
      ? await getDocs(query(collection(db, "books"), orderBy("createdAt", "asc")))
      : await getDocs(query(collection(db, "books"), where("requiresApproval", "==", false)));
    books = bs.docs.map(d => ({ id: d.id, ...d.data() })).sort((x, y) => secs(x.createdAt) - secs(y.createdAt));
  } catch (e) { console.warn("讀取書本失敗（Firestore Rules 可能尚未更新）", e.code); books = []; }
  progressMap = {}; pr.forEach(d => progressMap[d.id] = d.data());
  notes = n.docs.map(d => ({ id: d.id, ...d.data() }));
  announcements = a.docs.map(d => ({ id: d.id, ...d.data() }));
  // 遊戲資料：失敗（例如 Rules 尚未更新）不影響其他功能
    await game.load(currentUser, isAdmin).catch(e => console.warn("遊戲載入失敗", e.code || e.message));
  await mergeCinemaWatch().catch(e => console.warn("電影院進度帶入失敗", e.code || e.message));
  await loadSiteAccess().catch(e => console.warn("網站入口權限讀取失敗（Firestore Rules 可能尚未更新）", e.code || e.message));
}

function renderShell(reset) {
  $("loginScreen").classList.add("hidden"); $("appShell").classList.remove("hidden");
  $("userName").textContent = currentUser.displayName || "學習者"; $("userEmail").textContent = currentUser.email;
  $("userAvatar").textContent = (currentUser.displayName || "U").slice(0, 1).toUpperCase();
  $("welcomeName").textContent = " · " + (currentUser.displayName || "學習者");
  $("adminNavWrap").classList.toggle("hidden", !isAdmin);
  const pendingN = categories.filter(c => accessMap[c.id] === "pending").length;
  $("approvalBanner").classList.toggle("hidden", !pendingN);
  if (pendingN) $("approvalBanner").textContent = `你有 ${pendingN} 個分類的進入申請正在等待管理員審核。核准後請按右上角 ↻ 重新整理，即可進入該分類。`;
  if (reset) { currentView = "home"; currentCategory = null; }
  setView(currentView, !reset);
}

// 讀取資料並重畫目前畫面（管理員新增／刪除後不會被踢回首頁）
async function reload(reset = false) { await loadAll(); renderShell(reset); }

const VIEW_TITLES = { home: "學習總覽", mp3: "MP3 聆聽學習", nutrition: "視頻課程", reading: "閱讀", game: "辦公室遊戲", notes: "我的筆記", sites: "網站入口", admin: "管理員後台" };
function setView(name, keep = false) {
  if (name === "admin" && !isAdmin) name = "home";
  currentView = name;
  document.querySelectorAll(".view").forEach(v => v.classList.add("hidden"));
  $("view-" + name)?.classList.remove("hidden");
  document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === name));
  if (name === "home") renderHome();
  else if (name === "mp3" || name === "nutrition") {
    const box = $(name === "mp3" ? "mp3Lessons" : "nutritionLessons");
    const stillOpen = keep && currentCategory && !box.classList.contains("hidden") && categories.some(c => c.id === currentCategory.id);
    if (stillOpen) openCategory(currentCategory.id); else renderCategories(name);
  }
  else if (name === "reading") renderBooks();
  else if (name === "game") game.render();
  else if (name === "notes") renderNotes();
  else if (name === "sites") renderSites();
  else if (name === "admin") loadAdmin();
  if (!keep) window.scrollTo({ top: 0 });
}

$("refreshBtn").addEventListener("click", async () => { try { await reload(false); toast("資料已更新"); } catch (e) { console.error(e); if (e.code === "suspended") { forceSuspendedLogout(); return; } toast("更新失敗：" + (e.code || e.message)); } });
document.querySelectorAll(".nav-item").forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));
document.querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", () => setView(b.dataset.goto)));
// 首頁「今日任務」卡：找任務官小喵（切到遊戲，走到住宅區的任務官旁邊）
$("dailyGoNpc")?.addEventListener("click", () => { setView("game"); if (typeof game.goPlace === "function") game.goPlace("npc"); });

function loadErrorText(e) {
  if (e?.code === "permission-denied") return "已登入，但沒有權限讀取資料：通常是 Firestore Rules 尚未發布，或規則內的管理員 Email 與你登入的帳號不同。";
  if (e?.code === "unavailable" || e?.code === "failed-precondition") return "已登入，但連不上 Firestore：請確認已在 Firebase 建立 Firestore Database，且網路正常。";
  return "已登入，但讀取資料失敗：" + (e?.code || e?.message || "未知錯誤");
}
/* ───────────── 帳號停權 ─────────────
   管理員在後台「會員停權」把 users/{uid}.suspended 設為 true：下次登入或重新整理就會被登出；
   已登入的人每 5 分鐘（或切回這個分頁時）會自動檢查一次。Firestore Rules 也會同步擋住內容讀取。 */
const SUSPENDED_MSG = "你的帳號已被管理員暫停使用，如有疑問請聯絡管理員。";
let susTimer = null;
async function forceSuspendedLogout() {
  clearInterval(susTimer); susTimer = null;
  await sess.stop().catch(() => {});
  try { await signOut(auth); } catch (_) {}
  $("loginError").textContent = SUSPENDED_MSG; toast(SUSPENDED_MSG);
}
async function kickIfSuspended() {
  if (!currentUser || isAdmin || !db) return;
  try {
    const p = await getDoc(doc(db, "users", currentUser.uid));
    if (p.exists() && p.data().suspended === true) await forceSuspendedLogout();
  } catch (e) { if (e?.code === "permission-denied") console.warn("停權檢查失敗", e.code); }
}
function startSuspendWatch() { clearInterval(susTimer); susTimer = setInterval(kickIfSuspended, 5 * 60 * 1000); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) kickIfSuspended(); });
function resetState() {
  clearInterval(susTimer); susTimer = null;
  game.reset();
  sess.stop();
  closeModal(true); closeReader();
  currentUser = null; isAdmin = false; profile = null; categories = []; lessons = []; progressMap = {}; notes = []; announcements = []; books = []; accessMap = {}; siteAccess = { follow: false, sites: [] }; currentCategory = null; currentView = "home";
  $("appShell").classList.add("hidden"); $("loginScreen").classList.remove("hidden");
}
if (auth) onAuthStateChanged(auth, async user => {
  if (!user) { resetState(); return; }
  currentUser = user;
  try { await reload(true); $("loginError").textContent = ""; sess.start(user); startSuspendWatch(); }
  catch (e) {
    console.error(e);
    if (e.code === "suspended") { await forceSuspendedLogout(); return; }
    $("appShell").classList.add("hidden"); $("loginScreen").classList.remove("hidden");
    $("loginError").textContent = loadErrorText(e);
    toast("讀取資料失敗");
  }
});

/* ───────────── 首頁／分類／課程列表 ───────────── */
function lessonStats() {
  const vis = lessons.filter(l => categoryAllowed(categories.find(c => c.id === l.categoryId) || {}));
  const vals = vis.map(l => progressFor(l.id)), total = vis.length;
  const completed = vals.filter(v => v.completed).length, started = vals.filter(v => v.percent > 0 && !v.completed).length;
  const percent = total ? Math.round(vals.reduce((s, v) => s + (v.completed ? 100 : (v.percent || 0)), 0) / total) : 0;
  return { total, completed, started, percent };
}
// 直接開啟某個學習單元（給首頁任務卡、任務官 NPC 使用）：切到該專區 → 開分類 → 開單元
function goLesson(id) {
  const l = lessons.find(x => x.id === id), c = l && categories.find(x => x.id === l.categoryId);
  if (!l || !c) { toast("找不到這個學習單元"); return false; }
  setView(c.type);
  if (!categoryAllowed(c)) { openCategory(c.id); return false; }   // 需審核的分類：走申請流程
  openCategory(c.id); openLesson(id); return true;
}
// 首頁「今日任務」卡：資料由 game.daily() 提供（沒有就隱藏）
function renderDaily() {
  const card = $("dailyCard"); if (!card) return;
  let d = null; try { d = typeof game.daily === "function" ? game.daily() : null; } catch (_) { d = null; }
  if (!d) { card.classList.add("hidden"); return; }
  card.classList.remove("hidden");
  const tasks = d.tasks || [], done = tasks.filter(t => t.done).length;
  $("dailyBadge").textContent = tasks.length ? `${done}/${tasks.length} 完成` : "今日無學習任務";
  const none = d.reason === "none" ? "管理員還沒有設定今天的學習任務。" : d.reason === "off" ? "尚未取得任務分類的進入權限。" : "指定的學習單元你都完成了，今天沒有新任務 🎉";
  $("dailyList").innerHTML = tasks.length ? tasks.map(t => `<div class="lesson-row"><div class="lesson-thumb">${t.done ? "✓" : "📋"}</div><div class="lesson-row-main"><b>${esc(t.title)}</b><small>${esc(t.cat)}${t.done ? " · 已完成" : ` · 學完並寫超過 ${NOTE_MIN} 字筆記`}</small></div>${t.done ? "" : `<button class="mini-btn" data-dtask="${esc(t.id)}">前往</button>`}</div>`).join("") : `<div class='empty-state'>${none}</div>`;
  $("dailyList").querySelectorAll("[data-dtask]").forEach(b => b.onclick = () => goLesson(b.dataset.dtask));
  const coin = d.goal > 0 ? `🏡 賺 coin 擴建家園：今天已賺 ${d.earned} / ${d.goal} coin${d.earned >= d.goal ? " ✅" : ""}` : "";
  $("dailyFoot").textContent = [coin, d.allDone ? "🎮 學習任務全部完成：今天所有遊戲無限玩！" : ""].filter(Boolean).join("　");
}
/* ───────────── 首頁公告輪播（每 5 秒換下一則；有照片就顯示照片，點照片可進站內分頁或站外連結） ───────────── */
const ANN_EVERY_MS = 5000;
let annTimer = null, annIdx = 0;
(function injectAnnCss() {
  if (document.getElementById("annCss")) return;
  const st = document.createElement("style"); st.id = "annCss";
  st.textContent = `
.ann-carousel{position:relative;margin:0 0 17px;border-radius:20px;overflow:hidden;aspect-ratio:16/7;min-height:170px;background:#172235;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.14);touch-action:pan-y}
.ann-slide{position:absolute;inset:0;opacity:0;pointer-events:none;transition:opacity .6s ease;display:flex;align-items:flex-end;background:linear-gradient(135deg,#172235,#33507a)}
.ann-slide.on{opacity:1;pointer-events:auto}
.ann-slide.link{cursor:pointer}
.ann-slide img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ann-shade{position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.68),rgba(0,0,0,0) 62%)}
.ann-text{position:relative;padding:18px 22px 34px;max-width:100%}
.ann-text b{display:block;font-size:clamp(17px,3.4vw,26px);line-height:1.3;text-shadow:0 1px 6px rgba(0,0,0,.45)}
.ann-text small{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-top:6px;font-size:clamp(12px,2.2vw,15px);opacity:.92;text-shadow:0 1px 4px rgba(0,0,0,.45);white-space:pre-line}
.ann-chip{position:absolute;top:12px;left:14px;z-index:3;font-size:12px;font-weight:700;padding:4px 10px;border-radius:99px;background:rgba(0,0,0,.45);backdrop-filter:blur(4px)}
.ann-go{position:absolute;top:12px;right:14px;z-index:3;font-size:12px;padding:4px 10px;border-radius:99px;background:rgba(201,164,94,.92);color:#172235;font-weight:700;pointer-events:none}
.ann-dots{position:absolute;left:0;right:0;bottom:10px;z-index:3;display:flex;justify-content:center;gap:7px}
.ann-dots button{width:8px;height:8px;border-radius:99px;border:0;padding:0;background:rgba(255,255,255,.5);cursor:pointer;transition:width .25s}
.ann-dots button.on{width:22px;background:#fff}
.ann-arrow{position:absolute;top:50%;transform:translateY(-50%);z-index:3;width:34px;height:34px;border-radius:50%;border:0;background:rgba(0,0,0,.4);color:#fff;font-size:18px;cursor:pointer;display:none}
.ann-arrow.l{left:10px}.ann-arrow.r{right:10px}
@media(hover:hover){.ann-carousel:hover .ann-arrow{display:block}}
@media(max-width:600px){.ann-carousel{aspect-ratio:16/9;border-radius:16px}.ann-text{padding:14px 16px 30px}}`;
  document.head.appendChild(st);
})();
function annOpen(a) {
  if (a.linkType === "view" && VIEW_TITLES[a.linkView]) { setView(a.linkView); return; }
  if (a.linkType === "url" && /^https:\/\/[^\s]+$/i.test(a.linkUrl || "")) window.open(a.linkUrl, "_blank", "noopener,noreferrer");
}
function annShow(i) {
  const box = $("annCarousel"), slides = box.querySelectorAll(".ann-slide"), dots = box.querySelectorAll(".ann-dots button");
  if (!slides.length) return;
  annIdx = (i + slides.length) % slides.length;
  slides.forEach((s, k) => s.classList.toggle("on", k === annIdx));
  dots.forEach((d, k) => d.classList.toggle("on", k === annIdx));
}
function annStart() {
  clearInterval(annTimer); annTimer = null;
  const box = $("annCarousel"); if (!box || box.querySelectorAll(".ann-slide").length < 2) return;
  annTimer = setInterval(() => { if (currentView === "home" && !document.hidden) annShow(annIdx + 1); }, ANN_EVERY_MS);
}
function renderAnnCarousel() {
  const box = $("annCarousel"); if (!box) return;
  clearInterval(annTimer); annTimer = null;
  const list = announcements.filter(a => a.title || a.image);
  if (!list.length) { box.classList.add("hidden"); box.innerHTML = ""; return; }
  box.classList.remove("hidden");
  const slide = (a, k) => {
    const link = (a.linkType === "view" && VIEW_TITLES[a.linkView]) || (a.linkType === "url" && /^https:\/\/[^\s]+$/i.test(a.linkUrl || ""));
    return `<div class="ann-slide${link ? " link" : ""}${k === 0 ? " on" : ""}" data-i="${k}">${a.image ? `<img src="${esc(a.image)}" alt="${esc(a.title || "公告")}">` : ""}<div class="ann-shade"></div>${link ? '<span class="ann-go">查看 →</span>' : ""}<div class="ann-text"><b>${esc(a.title)}</b>${a.body ? `<small>${esc(a.body)}</small>` : ""}</div></div>`;
  };
  box.innerHTML = `<span class="ann-chip">📢 最新公告</span>${list.map(slide).join("")}`
    + (list.length > 1 ? `<button type="button" class="ann-arrow l" aria-label="上一則">‹</button><button type="button" class="ann-arrow r" aria-label="下一則">›</button><div class="ann-dots">${list.map((_, k) => `<button type="button" aria-label="第 ${k + 1} 則"${k === 0 ? ' class="on"' : ""}></button>`).join("")}</div>` : "");
  annIdx = 0;
  box.querySelectorAll(".ann-slide").forEach((el, k) => el.onclick = () => annOpen(list[k]));
  box.querySelectorAll(".ann-dots button").forEach((d, k) => d.onclick = ev => { ev.stopPropagation(); annShow(k); annStart(); });
  box.querySelector(".ann-arrow.l")?.addEventListener("click", ev => { ev.stopPropagation(); annShow(annIdx - 1); annStart(); });
  box.querySelector(".ann-arrow.r")?.addEventListener("click", ev => { ev.stopPropagation(); annShow(annIdx + 1); annStart(); });
  // 手機左右滑動切換
  let x0 = null;
  box.ontouchstart = ev => { x0 = ev.touches[0].clientX; };
  box.ontouchend = ev => { if (x0 === null) return; const dx = ev.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) { annShow(annIdx + (dx < 0 ? 1 : -1)); annStart(); } };
  annStart();
}
function renderHome() {
  const s = lessonStats();
  $("overallPercent").textContent = s.percent + "%"; $("overallBar").style.width = s.percent + "%";
  $("overallText").textContent = s.total ? `已完成 ${s.completed} / ${s.total} 個學習內容` : "尚未開始學習";
  $("completedCount").textContent = s.completed; $("inProgressCount").textContent = s.started; $("notesCount").textContent = notes.length;
  const cont = lessons.filter(l => progressFor(l.id).percent > 0 && !progressFor(l.id).completed)
    .sort((a, b) => secs(progressFor(b.id).updatedAt) - secs(progressFor(a.id).updatedAt)).slice(0, 4);
  $("continueList").innerHTML = cont.length ? cont.map(l => `<div class="lesson-row"><div class="lesson-thumb">${l.type === "mp3" ? "♫" : "✧"}</div><div class="lesson-row-main"><b>${esc(l.title)}</b><small>${esc(catName(l.categoryId))}</small></div><div class="mini-progress"><small>${progressFor(l.id).percent || 0}%</small><div class="progress-track"><i style="width:${progressFor(l.id).percent || 0}%"></i></div></div><button class="mini-btn" data-open="${esc(l.id)}">繼續</button></div>`).join("") : "<div class='empty-state'>目前還沒有學習紀錄。</div>";
  renderAnnCarousel();
  $("continueList").querySelectorAll("[data-open]").forEach(b => b.onclick = () => openLesson(b.dataset.open));
  renderDaily();
}
function categoryCardHtml(list, quiet) {
  return list.map(c => {
    const ok = categoryAllowed(c), st = accessStatus(c);
    const count = ok ? `${lessons.filter(l => l.categoryId === c.id).length} 個單元` : "🔒 需申請進入";
    const tag = ok ? (needsApproval(c) ? "審核專區 ✓" : "開放學習") : (st === "pending" ? "審核中…" : "申請進入");
    return `<article class="category-card${ok ? "" : " locked"}" data-category="${esc(c.id)}"><div class="category-icon">${c.type === "mp3" ? "♫" : "✧"}</div><h3>${esc(c.name)}</h3><p>${esc(c.description || "依照主題循序學習，累積知識與實戰能力。")}</p><div class="category-meta"><span>${count}</span><span>${tag}　→</span></div></article>`;
  }).join("")
    || (quiet ? "" : "<div class='empty-state'>目前沒有可瀏覽的分類。</div>");
}
function bindCategoryCards() { document.querySelectorAll("[data-category]").forEach(el => el.onclick = () => openCategory(el.dataset.category)); }
function renderCategories(type) {
  currentCategory = null;
  const list = categories.filter(c => c.type === type);
  const target = $(type === "mp3" ? "mp3Categories" : "nutritionCategories");
  target.classList.remove("hidden"); $(type === "mp3" ? "mp3Lessons" : "nutritionLessons").classList.add("hidden");
  target.innerHTML = categoryCardHtml(list); bindCategoryCards();
}
// 第一次進入需審核的分類：送出申請，等管理員核准
async function requestAccess(c) {
  if (accessMap[c.id] === "pending") { toast(`你已送出「${c.name}」的申請，請等候管理員審核`); return; }
  if (!confirm(`「${c.name}」需要管理員核准才能進入。\n要送出進入申請嗎？`)) return;
  const ok = await run(async () => {
    await setDoc(doc(db, "categoryAccess", c.id + "_" + currentUser.uid), {
      categoryId: c.id, uid: currentUser.uid, email: currentUser.email, name: currentUser.displayName || "",
      status: "pending", requestedAt: serverTimestamp()
    });
    accessMap[c.id] = "pending";
  }, "申請已送出，管理員核准後即可進入");
  if (ok) renderShell(false);
}
function openCategory(id) {
  const c = categories.find(x => x.id === id); if (!c) return;
  if (!categoryAllowed(c)) { requestAccess(c); return; }
  currentCategory = c;
  const type = c.type, cats = $(type === "mp3" ? "mp3Categories" : "nutritionCategories"), box = $(type === "mp3" ? "mp3Lessons" : "nutritionLessons");
  cats.classList.add("hidden"); box.classList.remove("hidden");
  const list = lessons.filter(l => l.categoryId === id);
  const avg = list.length ? Math.round(list.reduce((s, l) => s + (progressFor(l.id).completed ? 100 : progressFor(l.id).percent || 0), 0) / list.length) : 0;
  box.innerHTML = `<div class="category-detail-head"><button class="back-btn" data-back>← 返回分類</button><div><p class="eyebrow">CATEGORY PROGRESS</p><h2>${esc(c.name)}　<span style="font-size:13px;color:#b18b4b">${avg}%</span></h2></div></div><div class="progress-track"><i style="width:${avg}%"></i></div><div class="lesson-cards">${list.map(l => { const p = progressFor(l.id); return `<article class="lesson-card"><div class="lesson-card-footer"><span class="status-pill ${p.completed ? "done" : p.percent ? "started" : ""}">${p.completed ? "✓ 已完成" : p.percent ? "學習中 " + p.percent + "%" : "尚未開始"}</span><span class="muted" style="font-size:10px">${l.type === "mp3" ? "♫ MP3" : "▶ VIDEO"}</span></div><h3>${esc(l.title)}</h3><p>${esc(l.description || "開始學習並記錄你的重點。")}</p><div class="lesson-card-footer"><small class="muted">${p.completed ? "已完成" : p.percent ? `已學習 ${p.percent}%` : "準備開始"}</small><button class="btn btn-primary btn-small" data-open="${esc(l.id)}">${p.percent && !p.completed ? "繼續學習" : "開始學習"}</button></div></article>`; }).join("") || "<div class='empty-state'>此分類尚未新增課程。</div>"}</div>`;
  box.querySelector("[data-back]").onclick = () => renderCategories(type);
  box.querySelectorAll("[data-open]").forEach(b => b.onclick = () => openLesson(b.dataset.open));
}

/* ───────────── 實際觀看涵蓋範圍（防止拖到最後就完成） ─────────────
   原理：只在「正在連續播放」時，把「上一次位置 → 這一次位置」這一段記為「已看過」。
   - 拖動進度條（位置突然大幅跳動）→ 那一跳不算
   - 倍速播放 → 媒體位置照樣前進，所以照常計入
   - 看過的區間合併成 [起,迄] 清單，存成字串 "0.0-120.5,300.0-410.2" 寫進 progress 文件的 watched 欄位
   - 完成 ＝ 已看過的總秒數 ≥ 總長度 − COMPLETE_TOLERANCE_SEC
   - sess ＝「這一次開啟視窗」實際連續看過的區間（不存雲端）：廣告（水果遊戲庭、釣魚）用它判斷有沒有真的看完，
     這樣重看已完成的課程也能算廣告看完。 */
let cov = null; // { id, dur, ranges:[[a,b],...], sess:[[a,b],...], lastPos, lastAt, dirty }
function parseRanges(s) {
  if (typeof s !== "string" || !s) return [];
  const out = [];
  s.split(",").forEach(part => {
    const [a, b] = part.split("-").map(Number);
    if (isFinite(a) && isFinite(b) && b > a && a >= 0) out.push([a, b]);
  });
  return mergeRanges(out);
}
function mergeRanges(list) {
  const arr = list.slice().sort((x, y) => x[0] - y[0]), out = [];
  for (const r of arr) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1] + 0.05) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}
const serializeRanges = ranges => ranges.map(r => r[0].toFixed(1) + "-" + r[1].toFixed(1)).join(",");
const coveredSec = ranges => ranges.reduce((s, r) => s + (r[1] - r[0]), 0);
function startCoverage(lesson) {
  const p = progressFor(lesson.id);
  cov = { id: lesson.id, dur: Number(p.dur) > 0 ? Number(p.dur) : 0, ranges: parseRanges(p.watched), sess: [], lastPos: null, lastAt: 0, dirty: false };
}
// 第一個沒看過的位置（秒）。找不到就回傳 null
function firstGap() {
  if (!cov || !cov.dur) return null;
  let t = 0;
  for (const [a, b] of cov.ranges) { if (a > t + 0.5) return t; t = Math.max(t, b); }
  return t < cov.dur - COMPLETE_TOLERANCE_SEC ? t : null;
}
function mediaPlaying() {
  try {
    if (!activeLesson) return false;
    if (activeLesson.type === "mp3") return !!audioEl && !audioEl.paused && !audioEl.seeking && !audioEl.ended;
    return !!ytPlayer && typeof ytPlayer.getPlayerState === "function" && ytPlayer.getPlayerState() === 1;
  } catch (_) { return false; }
}
function mediaRate() {
  try {
    if (activeLesson?.type === "mp3") return audioEl?.playbackRate || 1;
    return (ytPlayer && typeof ytPlayer.getPlaybackRate === "function" && ytPlayer.getPlaybackRate()) || 1;
  } catch (_) { return 1; }
}
// 每次 timeupdate／計時器呼叫：把「連續播放」的這一小段記為已看
function trackTick() {
  if (!cov || !activeLesson || cov.id !== activeLesson.id) return;
  const m = currentMedia(); if (!m || !isFinite(m.dur) || m.dur <= 0 || !isFinite(m.pos)) return;
  cov.dur = m.dur;
  if (!mediaPlaying()) { cov.lastPos = null; return; }
  const now = Date.now(), pos = Math.min(Math.max(m.pos, 0), m.dur);
  if (cov.lastPos !== null) {
    const delta = pos - cov.lastPos, elapsed = (now - cov.lastAt) / 1000;
    // 合理的前進量 ≈ 經過的真實時間 × 播放速度（再放寬 1.5 倍＋1 秒給網路／計時器抖動）。
    // 超過就是拖動進度條（或跳段），這一跳不算。
    if (delta > 0 && delta <= elapsed * mediaRate() * 1.5 + 1) {
      cov.ranges = mergeRanges([...cov.ranges, [cov.lastPos, pos]]);
      cov.sess = mergeRanges([...cov.sess, [cov.lastPos, pos]]);
      cov.dirty = true;
    }
  }
  cov.lastPos = pos; cov.lastAt = now;
}
// 播放自然結束：把最後一小段補進去（結束事件前最後一次 timeupdate 通常差一點點）
function endCoverage() {
  if (!cov || !cov.dur) return;
  if (cov.lastPos !== null && cov.dur - cov.lastPos <= 3 && cov.dur - cov.lastPos > 0) {
    cov.ranges = mergeRanges([...cov.ranges, [cov.lastPos, cov.dur]]);
    cov.sess = mergeRanges([...cov.sess, [cov.lastPos, cov.dur]]);
    cov.dirty = true;
  }
  cov.lastPos = null;
}
// 播放結束後若沒有達標：告訴學員還漏了多少、最早漏在哪
function notifyIncomplete(id) {
  if (!cov || !activeLesson || activeLesson.id !== id || progressFor(id).completed || !cov.dur) return;
  const missing = Math.max(0, Math.ceil((1 - coveredSec(cov.ranges) / cov.dur) * 100));
  const g = firstGap();
  toast(`還有約 ${missing}% 沒有完整看完${g !== null ? `（最早漏在 ${fmtTime(g)}）` : ""}，補看後才會算完成`);
}
// 這一次開啟視窗，真的連續看完整個檔案（重看已完成的課程也算）→ 通知遊戲（廣告：水果遊戲庭、釣魚、投籃機／匹克球用）
function notifyEnd(id) {
  if (cov && cov.id === id && cov.dur && coveredSec(cov.sess || []) >= cov.dur - COMPLETE_TOLERANCE_SEC) game.onLessonEnd(id);
}

/* ───────────── 學習內容視窗（MP3／YouTube） ───────────── */
function openLesson(id) {
  const l = lessons.find(x => x.id === id), c = categories.find(x => x.id === l?.categoryId);
  if (!l || !c || !categoryAllowed(c)) { toast("你沒有權限進入此內容"); return; }
  if (activeLesson) closeModal(true);
  activeLesson = l; lastSaveAt = Date.now(); lastSavedPos = -1;
  startCoverage(l);
  const p = progressFor(id), isMp3 = l.type === "mp3";
  const dailyHint = l.dailyTask ? `<p class="form-hint" id="dailyHint" style="margin:8px 0 0">📋 這是每日任務單元：學完後，筆記要寫<b>超過 ${NOTE_MIN} 字</b>（不含空白）並按「儲存筆記」，才算任務完成。<b id="dailyCount" style="margin-left:6px"></b></p>` : "";
  $("modalContent").innerHTML = `<p class="eyebrow">${isMp3 ? "AUDIO LEARNING" : "VIDEO COURSE"} · ${esc(c.name)}</p><h2>${esc(l.title)}</h2><p class="muted" style="font-size:12px">${esc(l.description || "")}</p><div class="media-frame ${isMp3 ? "audio" : "yt"}" id="mediaFrame">${isMp3 ? `<audio id="audioPlayer" controls preload="metadata" playsinline src="${esc(mp3Src(l.mediaId))}"></audio>` : ytBoxHtml()}</div><p id="mediaError" class="error-text hidden"></p><div class="panel-heading"><div><b style="font-size:12px">本單元進度</b><div class="progress-track lesson-progress-track"><i id="lessonProgressBar" style="width:${p.completed ? 100 : (p.percent || 0)}%"></i></div><small class="muted" style="font-size:11px">進度依「實際連續播放過的時間」計算，拖動進度條跳過的部分不會算（倍速可以）。</small></div><span id="lessonProgressText" class="status-pill ${p.completed ? "done" : ""}">${p.completed ? "✓ 已完成" : (p.percent || 0) + "%"}</span></div><div class="note-editor"><label>我的學習筆記<textarea id="lessonNote" rows="5" maxlength="20000" placeholder="記錄重點、案例、未來分享時可以使用的說法..."></textarea></label>${dailyHint}<div class="note-actions"><small class="muted">筆記只會儲存在你的帳號內。</small><button id="saveNote" class="btn btn-primary btn-small">儲存筆記</button></div></div>`;
  $("lessonModal").classList.remove("hidden"); document.body.classList.add("modal-open");
  $("lessonNote").value = notes.find(n => n.lessonId === id)?.content || "";
  $("saveNote").onclick = () => saveNote(id);
  if (l.dailyTask) {
    const ta = $("lessonNote"), cnt = $("dailyCount");
    const upd = () => { const n = noteLen(ta.value); cnt.textContent = n > NOTE_MIN ? `✅ 目前 ${n} 字，達標！` : `目前 ${n} / ${NOTE_MIN} 字`; cnt.style.color = n > NOTE_MIN ? "#16835f" : "#b18b4b"; };
    ta.addEventListener("input", upd); upd();
  }
  if (isMp3) setupAudio(p); else setupYoutube(l, p);
}
// 自製 YouTube 播放介面：隱藏 YouTube 標題列／標誌，並用透明遮罩擋住點擊與右鍵
// 多了一顆「直式／橫式」切換鈕：直式影片會改用 9:16 的播放框，完整顯示整支影片
const ytBoxHtml = () => `<div class="yt-box" id="ytBox"><div class="yt-stage"><div id="youtubePlayer"></div><div class="yt-shield idle" id="ytShield"><span class="yt-bigplay">▶</span></div></div><div class="yt-controls"><button type="button" id="ytPlay" class="yt-btn" aria-label="播放／暫停">▶</button><span id="ytTime" class="yt-time">0:00 / 0:00</span><input id="ytSeek" class="yt-seek" type="range" min="0" max="1000" value="0" aria-label="播放位置"><select id="ytRate" class="yt-rate" aria-label="播放速度"><option value="0.75">0.75x</option><option value="1" selected>1x</option><option value="1.25">1.25x</option><option value="1.5">1.5x</option><option value="2">2x</option></select><button type="button" id="ytOrient" class="yt-btn yt-orient" aria-label="切換直式／橫式畫面" title="切換直式／橫式畫面">▯ 直式</button><button type="button" id="ytFull" class="yt-btn" aria-label="全螢幕">⛶</button></div></div>`;
function showMediaError(msg) { const e = $("mediaError"); if (e) { e.textContent = msg; e.classList.remove("hidden"); } toast(msg); }

// 目前播放位置與總長度（MP3 或 YouTube）
function currentMedia() {
  if (!activeLesson) return null;
  if (activeLesson.type === "mp3") return audioEl ? { pos: audioEl.currentTime, dur: audioEl.duration } : null;
  if (ytPlayer && typeof ytPlayer.getCurrentTime === "function" && typeof ytPlayer.getDuration === "function") return { pos: ytPlayer.getCurrentTime(), dur: ytPlayer.getDuration() };
  return null;
}
// 儲存目前進度。force=true 會略過節流（暫停、關閉視窗、切到背景時使用）。
// 進度百分比＝「實際看過的秒數 ÷ 總長度」；全部看完才會變成「已完成」。
async function snapshotProgress(force = false) {
  const lesson = activeLesson; if (!lesson || !cov || cov.id !== lesson.id) return;
  trackTick();
  const prior = progressFor(lesson.id);
  if (prior.completed) { paintLessonProgress(); return; }
  if (!cov.dur || !isFinite(cov.dur)) return;
  const seen = coveredSec(cov.ranges);
  if (seen >= cov.dur - COMPLETE_TOLERANCE_SEC) { completeLesson(lesson.id); return; } // 每一段都看過了
  const pct = Math.min(99, Math.floor(seen / cov.dur * 100));
  updateProgressUI(pct);
  const m = currentMedia(), pos = m && isFinite(m.pos) ? m.pos : (prior.position || 0);
  const now = Date.now();
  if (!force && now - lastSaveAt < SAVE_EVERY_MS) return;
  if (!force && !cov.dirty && Math.abs(pos - lastSavedPos) < 1) return;
  lastSaveAt = now; lastSavedPos = pos; cov.dirty = false;
  await saveProgress(lesson.id, { position: Math.floor(pos), percent: pct, completed: false, watched: serializeRanges(cov.ranges), dur: Math.floor(cov.dur) });
}
async function saveProgress(id, patch) {
  const prior = progressFor(id);
  const data = { ...prior, ...patch };
  delete data.updatedAt;
  progressMap[id] = { ...data, updatedAt: nowStamp() }; // 先更新本機畫面，再寫入雲端
  if (patch.completed && !prior.completed) { paintLessonProgress(); toast("恭喜完成本單元！"); game.onLessonComplete(id); }
  try { await setDoc(doc(db, "users", currentUser.uid, "progress", id), { ...data, updatedAt: serverTimestamp() }, { merge: true }); }
  catch (e) { console.error("進度儲存失敗", e); }
}
// 只有在「實際看過的範圍涵蓋整個檔案」時才會被呼叫（snapshotProgress 內判斷）
async function mergeCinemaWatch() {
  const W = typeof game.cinemaWatches === "function" ? game.cinemaWatches() : {};
  for (const l of lessons) {
    if (!l.showId || l.type !== "nutrition") continue;
    const w = W[l.showId]; if (!w || !w.watched || !(w.dur > 0)) continue;
    const p = progressFor(l.id); if (p.completed) continue;
    const mine = parseRanges(p.watched), merged = mergeRanges([...mine, ...parseRanges(w.watched)]);
    const have = coveredSec(mine), now = coveredSec(merged);
    if (now - have < 1) continue;
    const dur = Number(p.dur) > 0 ? Number(p.dur) : w.dur, done = now >= dur - COMPLETE_TOLERANCE_SEC;
    await saveProgress(l.id, { percent: done ? 100 : Math.min(99, Math.floor(now / dur * 100)), completed: done, position: done ? 0 : Math.floor(p.position || 0), watched: serializeRanges(merged), dur: Math.floor(dur) });
  }
}
function completeLesson(id) {
  if (!id) return;
  const patch = { position: 0, percent: 100, completed: true };
  if (cov && cov.id === id) { patch.watched = serializeRanges(cov.ranges); if (cov.dur > 0) patch.dur = Math.floor(cov.dur); }
  saveProgress(id, patch); game.onLessonEnd(id);
}
function updateProgressUI(percent) {
  if (!activeLesson) return; const b = $("lessonProgressBar"), t = $("lessonProgressText"); if (!b || !t) return;
  if (progressFor(activeLesson.id).completed) { paintLessonProgress(); return; }
  b.style.width = percent + "%"; t.textContent = percent + "%";
}
function paintLessonProgress() {
  if (!activeLesson) return; const b = $("lessonProgressBar"), t = $("lessonProgressText"); if (!b || !t) return;
  const p = progressFor(activeLesson.id), pct = p.completed ? 100 : (p.percent || 0);
  b.style.width = pct + "%"; t.textContent = p.completed ? "✓ 已完成" : pct + "%"; t.classList.toggle("done", !!p.completed);
}

function setupAudio(p) {
  const audio = $("audioPlayer"); audioEl = audio;
  const resumePos = !p.completed && p.position > 3 ? p.position : 0;
  let tries = 0, done = !resumePos;
  // 手機（尤其 iOS Safari）常在 loadedmetadata 時忽略 currentTime，所以在 canplay／playing 再試，最多 4 次。
  const tryResume = () => {
    if (done || !isFinite(audio.duration) || audio.duration <= 0) return;
    if (resumePos >= audio.duration - 3) { done = true; return; }
    try { audio.currentTime = resumePos; } catch (_) { /* 忽略 */ }
    const ok = Math.abs(audio.currentTime - resumePos) < 2;
    if (ok || ++tries >= 4) { done = true; if (ok) toast("已接續到 " + fmtTime(resumePos)); }
  };
  ["loadedmetadata", "canplay", "playing"].forEach(ev => audio.addEventListener(ev, tryResume));
  // 一旦發生拖動／跳轉，就重新計算連續播放的起點（跳過的那一段不算）
  audio.addEventListener("seeking", () => { if (cov) cov.lastPos = null; });
  audio.addEventListener("play", () => { if (cov) cov.lastPos = null; });
  audio.addEventListener("timeupdate", () => {
    game.listenTick();
    if (!isFinite(audio.duration) || audio.duration <= 0) return;
    if (!done && audio.currentTime < resumePos - 2) return; // 續播位置尚未套用前，不要把 0 秒寫回去
    snapshotProgress(false);
  });
  audio.addEventListener("pause", () => { if (!audio.ended) snapshotProgress(true); });
  audio.addEventListener("ended", () => {
    const id = activeLesson?.id; if (!id) return;
    endCoverage();
    snapshotProgress(true);       // 看滿才會在這裡變成「已完成」
    notifyIncomplete(id);         // 沒看滿就提示漏了哪裡
    notifyEnd(id);                // 這次真的連續看完 → 通知遊戲（廣告）
  });
  // Drive 檔案播放失敗時：依序換備援網址 → 仍失敗就改用 Drive 內建播放器（可聽，但無法記錄進度）
  // Dropbox 連結沒有備援網址，失敗時直接顯示錯誤說明
  let srcIdx = 0;
  audio.addEventListener("error", () => {
    if (isDropbox(activeLesson?.mediaId)) {
      showMediaError("Dropbox 音檔無法播放：請確認分享連結的權限是「任何擁有連結的人」，且連結指向的是 MP3 檔案本身。");
      return;
    }
    const id = driveIdOf(activeLesson?.mediaId);
    if (id) {
      const list = driveSources(id);
      if (srcIdx < list.length - 1) { srcIdx++; audio.src = list[srcIdx]; audio.load(); return; }
      const er = audio.error;
      showDrivePreview(id, `診斷：錯誤碼 ${er ? er.code : "?"}、網路狀態 ${audio.networkState}、已試 ${list.length} 個網址`); return;
    }
    showMediaError("音檔無法播放：請確認網址可直接開啟播放（https 直連 mp3）。");
  });
}
function showDrivePreview(id, diag = "") {
  const lessonId = activeLesson?.id; if (!lessonId) return;
  audioEl = null;
  $("mediaFrame").classList.remove("audio");
  $("mediaFrame").innerHTML = `<iframe src="https://drive.google.com/file/d/${encodeURIComponent(id)}/preview" allow="autoplay" style="width:100%;height:100%;border:0"></iframe>`;
  const e = $("mediaError");
  // 內建播放器無法得知實際觀看範圍，所以不再提供「標記為已完成」（否則等於繞過觀看紀錄）
  e.innerHTML = `已改用 Google Drive 內建播放器。此模式無法記錄學習進度，也無法完成單元；請聯絡管理員改用 Dropbox／直連網址。<br><small>${esc(diag)}</small>`;
  e.classList.remove("hidden");
}

function setupYoutube(l, p) {
  const videoId = parseYoutube(l.mediaId);
  if (!videoId) { showMediaError("這個課程的 YouTube 連結無法辨識，請管理員重新新增。"); return; }
  const start = !p.completed && p.position > 3 ? Math.floor(p.position) : 0;
  const box = $("ytBox"), shield = $("ytShield"), playBtn = $("ytPlay"), seek = $("ytSeek"), timeEl = $("ytTime"), rate = $("ytRate"), full = $("ytFull"), orientBtn = $("ytOrient");
  let state = -1, tries = 0, dragging = false, everPlayed = false;
  const stopTicker = () => { if (ytTimer) { clearInterval(ytTimer); ytTimer = null; } };
  const setShield = cls => { shield.className = "yt-shield " + cls; };

  // ── 直式／橫式：管理員指定 > 學員自己切換過的偏好 > 自動偵測 > 預設橫式 ──
  let isVert = false;
  const applyOrient = v => {
    isVert = !!v;
    box.classList.toggle("vert", isVert);
    $("mediaFrame")?.classList.toggle("vert", isVert);
    if (orientBtn) orientBtn.textContent = isVert ? "▭ 橫式" : "▯ 直式";
  };
  const adminOrient = l.orient === "v" || l.orient === "h" ? l.orient : "";
  const userOrient = getOrientPref(l.id);
  const explicit = userOrient || adminOrient;
  applyOrient(explicit === "v");
  if (!explicit) {
    detectVertical(videoId).then(v => { if (v && activeLesson?.id === l.id && !getOrientPref(l.id)) applyOrient(true); });
  }
  orientBtn?.addEventListener("click", () => { const next = !isVert; applyOrient(next); setOrientPref(l.id, next ? "v" : "h"); });

  const paintTime = () => {
    const m = currentMedia(); if (!m || !isFinite(m.dur) || m.dur <= 0) return;
    if (!dragging) seek.value = Math.round(m.pos / m.dur * 1000);
    timeEl.textContent = fmtTime(m.pos) + " / " + fmtTime(m.dur);
  };
  const tick = () => { paintTime(); snapshotProgress(false); game.listenTick(); };
  const toggle = () => {
    if (!ytPlayer || typeof ytPlayer.getPlayerState !== "function") return;
    const s = ytPlayer.getPlayerState();
    if (s === 1) { ytPlayer.pauseVideo(); return; }
    if (s === 0) { if (cov) cov.lastPos = null; ytPlayer.seekTo(0, true); }
    ytPlayer.playVideo();
    // 少數手機瀏覽器不允許由外層按鈕啟動：2.5 秒沒開始播就暫時讓使用者直接點影片本身
    if (!everPlayed) setTimeout(() => { if (activeLesson?.id === l.id && !everPlayed) { shield.classList.add("passthrough"); toast("請直接點影片中央的播放鍵開始播放"); } }, 2500);
  };
  shield.addEventListener("click", toggle);
  playBtn.addEventListener("click", toggle);
  box.addEventListener("contextmenu", e => e.preventDefault());
  seek.addEventListener("input", () => { dragging = true; const m = currentMedia(); if (m && m.dur > 0) timeEl.textContent = fmtTime(m.dur * seek.value / 1000) + " / " + fmtTime(m.dur); });
  seek.addEventListener("change", () => {
    const m = currentMedia(); dragging = false;
    if (m && m.dur > 0) {
      if (cov) cov.lastPos = null; // 拖動：跳過的區間不算，從新位置重新開始計算
      ytPlayer.seekTo(m.dur * seek.value / 1000, true);
      setTimeout(() => snapshotProgress(true), 700);
    }
  });
  rate.addEventListener("change", () => { try { ytPlayer.setPlaybackRate(parseFloat(rate.value)); } catch (_) { /* 忽略 */ } });
  if (!(box.requestFullscreen || box.webkitRequestFullscreen)) full.style.display = "none"; // iPhone Safari 不支援網頁元素全螢幕
  full.addEventListener("click", () => {
    if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (box.requestFullscreen || box.webkitRequestFullscreen).call(box);
  });
  const wait = () => {
    if (!activeLesson || activeLesson.id !== l.id) return; // 視窗已關閉
    if (window.YT && window.YT.Player) {
      ytPlayer = new YT.Player("youtubePlayer", {
        videoId,
        playerVars: { playsinline: 1, rel: 0, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, start, origin: location.origin },
        events: {
          onReady: () => paintTime(),
          onStateChange: e => {
            state = e.data;
            if (e.data === 1) { everPlayed = true; if (cov) cov.lastPos = null; stopTicker(); ytTimer = setInterval(tick, 500); setShield("playing"); playBtn.textContent = "❚❚"; paintTime(); }
            else if (e.data === 2) { stopTicker(); paintTime(); snapshotProgress(true); setShield("paused"); playBtn.textContent = "▶"; }
            else if (e.data === 0) {
              stopTicker(); endCoverage();
              snapshotProgress(true);       // 看滿才會在這裡變成「已完成」
              notifyIncomplete(l.id);       // 沒看滿就提示漏了哪裡
              notifyEnd(l.id);              // 這次真的連續看完 → 通知遊戲（廣告）
              setShield("ended"); playBtn.textContent = "↻";
            }
            else if (cov) cov.lastPos = null; // 緩衝、載入中等狀態：中斷連續計算
          },
          onError: e => showMediaError([101, 150, 153].includes(e.data) ? "這支影片不允許嵌入播放，請管理員改用允許嵌入的影片。" : [100].includes(e.data) ? "找不到這支影片（可能已刪除或設為私人）。" : "影片無法播放（代碼 " + e.data + "）。")
        }
      });
    } else if (++tries > 40) showMediaError("影片播放器載入失敗：請檢查網路，或關閉會阻擋播放器的廣告攔截器後重新整理。");
    else setTimeout(wait, 300);
  };
  wait();
}

function closeModal(silent) {
  if (document.fullscreenElement && document.exitFullscreen) { try { document.exitFullscreen(); } catch (_) { /* 忽略 */ } }
  if (activeLesson) snapshotProgress(true); // 同步取得目前位置後再關閉播放器，避免遺失最後幾秒
  const had = activeLesson; activeLesson = null; cov = null;
  if (ytTimer) { clearInterval(ytTimer); ytTimer = null; }
  try { audioEl?.pause(); } catch (_) { /* 忽略 */ }
  try { ytPlayer?.destroy?.(); } catch (_) { /* 忽略 */ }
  audioEl = null; ytPlayer = null;
  $("modalContent").innerHTML = ""; $("lessonModal").classList.add("hidden"); document.body.classList.remove("modal-open");
  if (had && !silent) {
    if ((currentView === "mp3" || currentView === "nutrition") && currentCategory) openCategory(currentCategory.id);
    else if (currentView === "home") renderHome();
  }
}
document.querySelectorAll("[data-close]").forEach(x => x.addEventListener("click", () => closeModal()));
document.addEventListener("keydown", e => { if (e.key !== "Escape") return; if (readerOpen) closeReader(); else if (activeLesson) closeModal(); });
// 手機切到背景、鎖屏、關閉分頁時，盡量把最後進度存起來
document.addEventListener("visibilitychange", () => { if (document.hidden) { snapshotProgress(true); game.flush(); } });
window.addEventListener("pagehide", () => { snapshotProgress(true); game.flush(); });

/* ───────────── 閱讀（任何可嵌入的連結） ───────────── */
let readerOpen = false;
function renderBooks() {
  let html = books.map(b => { const cv = safeCover(b.cover); return `<article class="book-card" data-book="${esc(b.id)}"><div class="book-cover">${cv ? `<img src="${esc(cv)}" alt="${esc(b.title)}" loading="lazy">` : `<div class="book-cover-ph">◫</div>`}${b.requiresApproval ? '<span class="book-lock">審核專區</span>' : ""}</div><h3>${esc(b.title)}</h3><p>${esc(b.description || "")}</p></article>`; }).join("");
  if (!html) html = "<div class='empty-state' style='grid-column:1/-1'>目前還沒有書本。</div>";
  if (!isApproved()) html += "<div class='empty-state' style='grid-column:1/-1'>🔒 部分書本需要管理員核准後才會顯示。核准後請按右上角 ↻ 重新整理。</div>";
  $("bookGrid").innerHTML = html;
  $("bookGrid").querySelectorAll("[data-book]").forEach(el => el.onclick = () => openBook(el.dataset.book));
}
function openBook(id) {
  const b = books.find(x => x.id === id); if (!b) return;
  if (b.requiresApproval && !isApproved()) { toast("此書需要管理員審核通過"); return; }
  const url = parseEmbed(b.link); if (!url) { toast("這本書的連結無法使用，請管理員重新編輯"); return; }
  $("readerTitle").textContent = b.title;
  $("readerBody").innerHTML = `<iframe src="${esc(url)}" title="${esc(b.title)}" allowfullscreen allow="fullscreen"></iframe>`;
  $("readerModal").classList.remove("hidden"); document.body.classList.add("modal-open"); readerOpen = true;
}
function closeReader() {
  $("readerBody").innerHTML = ""; $("readerModal").classList.add("hidden"); readerOpen = false;
  if (!activeLesson) document.body.classList.remove("modal-open");
}
$("readerClose").addEventListener("click", closeReader);

/* ───────────── 筆記 ───────────── */
let savingNote = false;
async function saveNote(lessonId) {
  if (savingNote) return;
  const content = $("lessonNote").value.trim(), old = notes.find(n => n.lessonId === lessonId), btn = $("saveNote");
  if (!content && !old) { toast("請先輸入筆記內容"); return; }
  savingNote = true; btn.disabled = true;
  try {
    if (!content && old) { // 清空內容 = 刪除這則筆記
      if (!confirm("筆記內容是空的，要刪除這則筆記嗎？")) return;
      await deleteDoc(doc(db, "users", currentUser.uid, "notes", old.id));
      notes = notes.filter(n => n.id !== old.id); toast("筆記已刪除");
    } else if (old) {
      await updateDoc(doc(db, "users", currentUser.uid, "notes", old.id), { content, updatedAt: serverTimestamp() });
      old.content = content; old.updatedAt = nowStamp(); toast("筆記已儲存");
    } else {
      // 用課程 ID 當筆記 ID：連點兩次也只會有一則，不會重複
      const data = { lessonId, title: activeLesson.title, categoryName: catName(activeLesson.categoryId), content };
      await setDoc(doc(db, "users", currentUser.uid, "notes", lessonId), { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      notes.push({ id: lessonId, ...data, createdAt: nowStamp(), updatedAt: nowStamp() }); toast("筆記已儲存");
    }
    $("notesCount").textContent = notes.length;
    game.onNote(lessonId, content); // 不論是新增／修改／刪除都通知（game.js 會重新判斷每日任務是否達成）
  } catch (e) { console.error(e); toast("筆記儲存失敗：" + (e.code || e.message)); }
  finally { savingNote = false; if (btn.isConnected) btn.disabled = false; }
}
function renderNotes() {
  $("allNotes").innerHTML = notes.length ? notes.slice().sort((a, b) => secs(b.updatedAt) - secs(a.updatedAt)).map(n => `<article class="note-card"><h3>${esc(n.title || "學習筆記")}</h3><small>${esc(n.categoryName || "")} · ${secs(n.updatedAt) ? new Date(secs(n.updatedAt) * 1000).toLocaleDateString() : ""}</small><p>${esc(n.content)}</p></article>`).join("")
    : "<div class='empty-state'>尚未建立筆記。進入任一學習單元即可記錄重點。</div>";
}

/* ───────────── 管理員後台 ───────────── */
function refreshCategoryOptions() {
  const type = $("lessonType").value, list = categories.filter(c => c.type === type);
  $("lessonCategory").innerHTML = list.length ? list.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("") : `<option value="">（請先在左邊新增此專區的分類）</option>`;
}
// 影片方向選單（新增／編輯課程共用）：自動＝系統偵測；也可手動指定直式或橫式
const orientSelectHtml = (cls, val) => `<label>影片方向<select class="${cls}"><option value="auto"${val !== "v" && val !== "h" ? " selected" : ""}>自動偵測（建議）</option><option value="h"${val === "h" ? " selected" : ""}>橫式 16:9</option><option value="v"${val === "v" ? " selected" : ""}>直式 9:16</option></select></label>`;
// 在「新增學習內容」表單裡加上方向選單（只有視頻課程會顯示）
if ($("lessonDaily") && !$("lessonOrient")) {
  $("lessonDaily").closest("label")?.insertAdjacentHTML("beforebegin", `<label id="lessonOrientWrap" class="hidden">影片方向<select id="lessonOrient"><option value="auto" selected>自動偵測（建議）</option><option value="h">橫式 16:9</option><option value="v">直式 9:16</option></select></label>`);
}
function applyLessonTypeUI() {
  const nut = $("lessonType").value === "nutrition";
  $("mediaLabelText").textContent = nut ? "YouTube 影片連結" : "MP3 來源（Dropbox 分享連結，或 https 直連網址，或倉庫內路徑；也相容舊的 Google Drive 連結）";
  $("lessonMedia").placeholder = nut ? "貼上 YouTube 網址或 11 碼影片 ID" : "例如 Dropbox 分享連結，或 audio/lesson1.mp3";
  $("mediaHint").textContent = nut ? "使用可嵌入播放的 YouTube 影片。私人影片無法播放。直式影片（Shorts）請把「影片方向」選為直式，或維持自動偵測。" : "在 Dropbox 對 MP3 按「分享 → 建立連結」（權限選「任何擁有連結的人」），把整段連結貼上即可，系統會自動轉成可直接播放的網址。也可把 MP3 放進 GitHub 倉庫的 audio 資料夾，填 audio/檔名.mp3。";
  $("lessonOrientWrap")?.classList.toggle("hidden", !nut);
  refreshCategoryOptions();
}
$("lessonType").onchange = applyLessonTypeUI;
// 視頻課程新增分類時預設勾選「需審核」，但可以自己取消勾選（設為公開）
$("categoryType").onchange = () => { $("categoryApproval").checked = $("categoryType").value === "nutrition"; };
$("categoryForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("categoryName").value.trim(); if (!name) { toast("請輸入分類名稱"); return; }
  const form = e.target;
  await run(async () => {
    await addDoc(collection(db, "categories"), { type: $("categoryType").value, name, description: $("categoryDesc").value.trim(), requiresApproval: $("categoryApproval").checked, createdAt: serverTimestamp() });
    form.reset(); await reload(false);
  }, "分類已新增");
};
$("lessonForm").onsubmit = async e => {
  e.preventDefault();
  const type = $("lessonType").value, categoryId = $("lessonCategory").value, title = $("lessonTitle").value.trim(), raw = $("lessonMedia").value;
  if (!categoryId) { toast("請先新增分類"); return; }
  if (!title) { toast("請輸入內容標題"); return; }
  const mediaId = type === "mp3" ? mp3Id(raw) : parseYoutube(raw);
  if (!mediaId) { toast(type === "mp3" ? "無法辨識 MP3 來源：請貼 Dropbox 分享連結，或 https 開頭的 MP3 網址，或 audio/檔名.mp3" : "無法辨識 YouTube 連結：請貼完整影片網址或 11 碼影片 ID"); return; }
  const form = e.target;
  const data = { type, categoryId, title, description: $("lessonDesc").value.trim(), mediaId, dailyTask: !!$("lessonDaily")?.checked, createdAt: serverTimestamp() };
  if (type === "nutrition") { const o = $("lessonOrient")?.value; if (o === "v" || o === "h") data.orient = o; }
  await run(async () => {
    await addDoc(collection(db, "lessons"), data);
    form.reset(); applyLessonTypeUI(); await reload(false);
  }, "學習內容已新增");
};
const moveBtns = (kind, id, i, n) => `<button class="mini-btn" data-move="${kind}:${esc(id)}:-1" ${i === 0 ? "disabled" : ""} title="上移" aria-label="上移">↑</button><button class="mini-btn" data-move="${kind}:${esc(id)}:1" ${i === n - 1 ? "disabled" : ""} title="下移" aria-label="下移">↓</button>`;
const adminLessonRow = (l, i, n) => `<div class="admin-item" style="padding-left:25px"><div><b>${esc(l.title)}</b><small>${l.type === "mp3" ? "MP3" : "YouTube" + (l.orient === "v" ? " · 直式" : l.orient === "h" ? " · 橫式" : "")}${l.dailyTask ? " · 📋 每日任務" : ""}</small></div><div class="admin-actions">${i == null ? "" : moveBtns("lesson", l.id, i, n)}<button class="mini-btn" data-daily="${esc(l.id)}">${l.dailyTask ? "取消每日任務" : "設為每日任務"}</button><button class="mini-btn" data-editlesson="${esc(l.id)}">編輯</button><button class="mini-btn danger" data-dellesson="${esc(l.id)}">刪除內容</button></div></div>`;
// 把同一專區的分類（或同一分類內的課程）依目前順序重新編號，交換位置後一次寫入
async function moveItem(kind, id, dir) {
  const item = (kind === "category" ? categories : lessons).find(x => x.id === id); if (!item) return;
  const group = (kind === "category" ? categories.filter(c => c.type === item.type) : lessons.filter(l => l.categoryId === item.categoryId)).slice().sort(byOrder);
  const i = group.findIndex(x => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= group.length) return;
  [group[i], group[j]] = [group[j], group[i]];
  await run(async () => {
    const batch = writeBatch(db);
    group.forEach((x, idx) => { if (x.order !== idx) batch.update(doc(db, kind === "category" ? "categories" : "lessons", x.id), { order: idx }); });
    await batch.commit();
    await reload(false);
  });
}
async function loadAdmin() {
  if (!isAdmin) return;
  refreshCategoryOptions();
  renderBrandAdmin();
  const orphans = lessons.filter(l => !categories.some(c => c.id === l.categoryId));
  const TYPE_LABEL = { mp3: "MP3 聆聽學習", nutrition: "視頻課程" };
  const dailyN = lessons.filter(l => l.dailyTask).length;
  if ($("dailyAdminCount")) $("dailyAdminCount").textContent = `目前共 ${dailyN} 個單元設為每日任務`;
  $("adminContentList").innerHTML = ["mp3", "nutrition"].map(type => {
    const cats = categories.filter(c => c.type === type); if (!cats.length) return "";
    return `<p class="eyebrow" style="margin:18px 0 6px">${TYPE_LABEL[type]}</p>` + cats.map((c, ci) => {
      const ls = lessons.filter(l => l.categoryId === c.id), ap = needsApproval(c);
      return `<div class="admin-item"><div><b>${esc(c.name)}</b><small>${TYPE_LABEL[type]} · ${ls.length} 個單元 · ${ap ? "需審核" : "公開"}</small></div><div class="admin-actions">${moveBtns("category", c.id, ci, cats.length)}<button class="mini-btn" data-togglecat="${esc(c.id)}">${ap ? "設為公開" : "設為審核"}</button><button class="mini-btn danger" data-delcat="${esc(c.id)}">刪除</button></div></div>${ls.map((l, li) => adminLessonRow(l, li, ls.length)).join("")}`;
    }).join("");
  }).join("") + (orphans.length ? `<div class="admin-item"><div><b>未分類內容（分類已被刪除）</b><small>這些內容學員看不到，可在此刪除</small></div></div>${orphans.map(l => adminLessonRow(l)).join("")}` : "")
    || "<div class='empty-state'>尚未建立分類。</div>";
  const box = $("adminContentList");
  box.querySelectorAll("[data-move]").forEach(b => b.onclick = () => { const [kind, id, dir] = b.dataset.move.split(":"); moveItem(kind, id, Number(dir)); });
  // 每日任務：把單元設為／取消「每日任務候選」（學員每天由這些單元中，挑出尚未 100% 完成的）
  box.querySelectorAll("[data-daily]").forEach(b => b.onclick = () => run(async () => {
    const l = lessons.find(x => x.id === b.dataset.daily); if (!l) return;
    await updateDoc(doc(db, "lessons", l.id), { dailyTask: !l.dailyTask }); await reload(false);
  }, "已更新每日任務設定"));
  // 分類公開／審核切換（MP3 與視頻課程都可以）
  box.querySelectorAll("[data-togglecat]").forEach(b => b.onclick = () => run(async () => {
    const c = categories.find(x => x.id === b.dataset.togglecat); if (!c) return;
    await updateDoc(doc(db, "categories", c.id), { requiresApproval: !needsApproval(c) }); await reload(false);
  }, "已更新分類權限"));
  box.querySelectorAll("[data-delcat]").forEach(b => b.onclick = async () => {
    const id = b.dataset.delcat, n = lessons.filter(l => l.categoryId === id).length;
    if (!confirm(`刪除此分類${n ? `，以及分類內的 ${n} 個學習內容` : ""}？此動作無法復原。`)) return;
    await run(async () => {
      const snap = await getDocs(query(collection(db, "lessons"), where("categoryId", "==", id)));
      const acc = await getDocs(query(collection(db, "categoryAccess"), where("categoryId", "==", id))); // 一併清掉這個分類的申請紀錄
      const refs = [...snap.docs, ...acc.docs].map(d => d.ref);
      for (let i = 0; i < refs.length; i += 400) { const batch = writeBatch(db); refs.slice(i, i + 400).forEach(r => batch.delete(r)); await batch.commit(); }
      await deleteDoc(doc(db, "categories", id)); await reload(false);
    }, "分類已刪除");
  });
  box.querySelectorAll("[data-dellesson]").forEach(b => b.onclick = async () => {
    if (!confirm("確定刪除此學習內容？")) return;
    await run(async () => { await deleteDoc(doc(db, "lessons", b.dataset.dellesson)); await reload(false); }, "學習內容已刪除");
  });

  box.querySelectorAll("[data-editlesson]").forEach(btn => btn.onclick = () => {
    const id = btn.dataset.editlesson; if (box.querySelector(`[data-editform="${id}"]`)) return;
    const l = lessons.find(x => x.id === id); if (!l) return;
    const cur = l.type === "mp3" ? (!isDropbox(l.mediaId) && driveIdOf(l.mediaId) ? `https://drive.google.com/file/d/${l.mediaId}/view` : l.mediaId) : `https://youtu.be/${l.mediaId}`;
    const row = btn.closest(".admin-item");
    row.insertAdjacentHTML("afterend", `<form class="form-stack edit-form" data-editform="${esc(id)}"><label>內容標題<input class="ef-title" required value="${esc(l.title)}"></label><label>內容說明<input class="ef-desc" value="${esc(l.description || "")}"></label><label>${l.type === "mp3" ? "MP3 來源連結（Dropbox 分享連結即可）" : "YouTube 連結"}<input class="ef-media" required value="${esc(cur)}"></label>${l.type === "nutrition" ? orientSelectHtml("ef-orient", l.orient) : ""}<div class="edit-actions"><button class="btn btn-primary btn-small">儲存</button><button type="button" class="btn btn-ghost btn-small ef-cancel">取消</button></div></form>`);
    const form = row.nextElementSibling;
    form.querySelector(".ef-cancel").onclick = () => form.remove();
    form.onsubmit = async e => {
      e.preventDefault();
      const title = form.querySelector(".ef-title").value.trim(), raw = form.querySelector(".ef-media").value;
      const mediaId = l.type === "mp3" ? mp3Id(raw) : parseYoutube(raw);
      if (!title) { toast("請輸入標題"); return; }
      if (!mediaId) { toast(l.type === "mp3" ? "無法辨識 MP3 來源" : "無法辨識 YouTube 連結"); return; }
      const patch = { title, description: form.querySelector(".ef-desc").value.trim(), mediaId };
      const oSel = form.querySelector(".ef-orient");
      if (oSel) patch.orient = oSel.value === "v" || oSel.value === "h" ? oSel.value : "auto";
      await run(async () => { await updateDoc(doc(db, "lessons", id), patch); await reload(false); }, "已更新");
    };
  });

  // 書本
  $("adminBookList").innerHTML = books.map(b => { const cv = safeCover(b.cover); return `<div class="admin-item"><div class="admin-book"><div class="admin-thumb">${cv ? `<img src="${esc(cv)}" alt="">` : "◫"}</div><div><b>${esc(b.title)}</b><small>${b.requiresApproval ? "需審核" : "開放"}</small></div></div><div class="admin-actions"><button class="mini-btn" data-editbook="${esc(b.id)}">編輯</button><button class="mini-btn danger" data-delbook="${esc(b.id)}">刪除</button></div></div>`; }).join("") || "<div class='empty-state'>尚未新增書本。</div>";
  const bbox = $("adminBookList");
  bbox.querySelectorAll("[data-delbook]").forEach(btn => btn.onclick = async () => {
    if (!confirm("確定刪除這本書？")) return;
    await run(async () => { await deleteDoc(doc(db, "books", btn.dataset.delbook)); await reload(false); }, "書本已刪除");
  });
  bbox.querySelectorAll("[data-editbook]").forEach(btn => btn.onclick = () => {
    const id = btn.dataset.editbook; if (bbox.querySelector(`[data-editform="${id}"]`)) return;
    const b = books.find(x => x.id === id); if (!b) return;
    const row = btn.closest(".admin-item");
    row.insertAdjacentHTML("afterend", `<form class="form-stack edit-form" data-editform="${esc(id)}"><label>書名<input class="ef-title" required value="${esc(b.title)}"></label><label>簡介<input class="ef-desc" value="${esc(b.description || "")}"></label><label>嵌入連結（https 網址或 iframe 嵌入碼）<input class="ef-link" required value="${esc(b.link)}"></label><label>更換封面（不選則維持原封面）<input class="ef-file" type="file" accept="image/*"></label><label class="check-row"><input class="ef-appr" type="checkbox" ${b.requiresApproval ? "checked" : ""}> 需要審核會員才能閱讀</label><div class="edit-actions"><button class="btn btn-primary btn-small">儲存</button><button type="button" class="btn btn-ghost btn-small ef-cancel">取消</button></div></form>`);
    const form = row.nextElementSibling;
    form.querySelector(".ef-cancel").onclick = () => form.remove();
    form.onsubmit = async e => {
      e.preventDefault();
      const title = form.querySelector(".ef-title").value.trim(), link = parseEmbed(form.querySelector(".ef-link").value);
      if (!title) { toast("請輸入書名"); return; }
      if (!link) { toast("無法辨識連結：請貼 https 開頭的網址，或完整的 <iframe> 嵌入碼"); return; }
      await run(async () => {
        const f = form.querySelector(".ef-file").files[0];
        const cover = f ? await fileToCover(f) : (b.cover || "");
        await updateDoc(doc(db, "books", id), { title, description: form.querySelector(".ef-desc").value.trim(), link, cover, requiresApproval: form.querySelector(".ef-appr").checked });
        await reload(false);
      }, "書本已更新");
    };
  });

  // 公告
  $("announcementAdminList").innerHTML = announcements.map(a => `<div class="admin-item">${a.image ? `<img src="${esc(a.image)}" alt="" style="width:72px;height:32px;object-fit:cover;border-radius:6px;margin-right:10px;flex:none">` : ""}<div style="flex:1;min-width:0"><b>${esc(a.title)}</b><small>${esc(a.body)}${a.linkType === "view" ? "（連結：站內分頁）" : a.linkType === "url" ? "（連結：站外網址）" : ""}</small></div><button class="mini-btn danger" data-delannounce="${esc(a.id)}">刪除</button></div>`).join("");
  $("announcementAdminList").querySelectorAll("[data-delannounce]").forEach(b => b.onclick = async () => {
    if (!confirm("確定刪除這則公告？")) return;
    await run(async () => { await deleteDoc(doc(db, "announcements", b.dataset.delannounce)); await reload(false); }, "公告已刪除");
  });

  // 分類進入申請
  try {
    const snap = await getDocs(collection(db, "categoryAccess"));
    const catOf = r => categories.find(c => c.id === r.categoryId);
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(catOf);
    const pend = rows.filter(r => r.status !== "approved").sort((x, y) => secs(x.requestedAt) - secs(y.requestedAt));
    const appr = rows.filter(r => r.status === "approved").sort((x, y) => catOf(x).name.localeCompare(catOf(y).name) || String(x.name || x.email).localeCompare(String(y.name || y.email)));
    const when = t => secs(t) ? new Date(secs(t) * 1000).toLocaleString("zh-TW", { hour12: false }) : "";
    $("accessPendingCount").textContent = pend.length + " 待處理";
    $("accessPending").innerHTML = pend.length ? pend.map(r => `<div class="member-row"><div><b>${esc(r.name || "未提供名稱")}　→　${esc(catOf(r).name)}</b><small>${esc(r.email || "")} · 申請於 ${esc(when(r.requestedAt))}</small></div><div class="admin-actions"><button class="btn btn-primary btn-small" data-grant="${esc(r.id)}">核准</button><button class="mini-btn danger" data-deny="${esc(r.id)}">拒絕</button></div></div>`).join("") : "<div class='empty-state'>目前沒有待審核的申請。</div>";
    $("accessApproved").innerHTML = appr.map(r => `<div class="member-row"><div><b>${esc(r.name || "會員")}　→　${esc(catOf(r).name)}</b><small>${esc(r.email || "")}</small></div><button class="mini-btn danger" data-revokeaccess="${esc(r.id)}">撤銷</button></div>`).join("") || "<div class='empty-state'>尚無已核准的分類權限。</div>";
    $("accessPending").querySelectorAll("[data-grant]").forEach(b => b.onclick = () => run(async () => { await updateDoc(doc(db, "categoryAccess", b.dataset.grant), { status: "approved", approvedAt: serverTimestamp() }); await loadAdmin(); }, "已核准進入該分類"));
    $("accessPending").querySelectorAll("[data-deny]").forEach(b => b.onclick = async () => {
      if (!confirm("拒絕這項申請？對方之後可以重新申請。")) return;
      await run(async () => { await deleteDoc(doc(db, "categoryAccess", b.dataset.deny)); await loadAdmin(); }, "已拒絕申請");
    });
    $("accessApproved").querySelectorAll("[data-revokeaccess]").forEach(b => b.onclick = async () => {
      if (!confirm("撤銷此會員進入該分類的權限？對方之後需重新申請。")) return;
      await run(async () => { await deleteDoc(doc(db, "categoryAccess", b.dataset.revokeaccess)); await loadAdmin(); }, "已撤銷分類權限");
    });
  } catch (e) { console.error(e); $("accessPending").innerHTML = "<div class='empty-state'>讀取申請失敗：" + esc(e.code || e.message) + "（請確認 Firestore Rules 已發布最新版）</div>"; }

  // 舊制會員審核（目前只用於「需審核的書本」）
  try {
    const users = await getDocs(collection(db, "users")); const pending = [], approved = [];
    users.forEach(d => { const u = { id: d.id, ...d.data() }; if (u.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()) return; (u.status === "approved" ? approved : pending).push(u); });
    const byName = (a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email));
    pending.sort(byName); approved.sort(byName);
    $("pendingCount").textContent = pending.length + " 待處理";
    $("pendingMembers").innerHTML = pending.length ? pending.map(u => `<div class="member-row"><div><b>${esc(u.name || "未提供名稱")}</b><small>${esc(u.email || "")}</small></div><button class="btn btn-primary btn-small" data-approve="${esc(u.id)}">核准會員</button></div>`).join("") : "<div class='empty-state'>目前沒有待審核會員。</div>";
    $("approvedMembers").innerHTML = approved.map(u => `<div class="member-row"><div><b>${esc(u.name || "會員")}</b><small>${esc(u.email || "")}</small></div><button class="mini-btn danger" data-revoke="${esc(u.id)}">撤銷</button></div>`).join("") || "<div class='empty-state'>尚無已核准會員。</div>";
    $("pendingMembers").querySelectorAll("[data-approve]").forEach(b => b.onclick = () => run(async () => { await updateDoc(doc(db, "users", b.dataset.approve), { status: "approved", approvedAt: serverTimestamp() }); await loadAdmin(); }, "會員已核准"));
    $("approvedMembers").querySelectorAll("[data-revoke]").forEach(b => b.onclick = async () => {
      if (!confirm("撤銷此會員的審核資格？")) return;
      await run(async () => { await updateDoc(doc(db, "users", b.dataset.revoke), { status: "pending" }); await loadAdmin(); }, "已撤銷會員資格");
    });
  } catch (e) { console.error(e); $("pendingMembers").innerHTML = "<div class='empty-state'>讀取會員失敗：" + esc(e.code || e.message) + "</div>"; }
}

/* ───────────── 網站入口（串連所有網站） ─────────────
   gate：public＝所有登入者；follow＝跟進學員名單（followMembers）內的人；access＝管理員在「網站權限」輸入的 Email（siteAccess）。
   管理員固定看得到全部。注意：這裡只控制「按鈕是否出現」，各網站本身仍要保留自己的登入／權限檢查。 */
const SITES = [
  { id: "unfinished", group: "活動報名", icon: "🎫", name: "Unfinished 活動報名", desc: "Unfinished 主辦的活動報名頁面。", url: "https://aihealthymarket.github.io/special-event-forYOU/unfinished.html", gate: "public" },
  { id: "bs", group: "活動報名", icon: "🎟️", name: "Bs 活動報名", desc: "Bs 主辦的活動報名頁面。", url: "https://aihealthymarket.github.io/special-event-forYOU/index.html", gate: "public" },
  { id: "gym", group: "學員工具", icon: "💪", name: "健身打卡", desc: "每日健身打卡與紀錄。", url: "https://gainmusle.netlify.app", gate: "public" },
  { id: "follow", group: "學員工具", icon: "🤝", name: "跟進網站", desc: "跟進學員專屬網站。", url: "https://aihealthymarket.github.io/follow", gate: "follow" },
  { id: "recog", group: "管理工具", icon: "🏅", name: "表揚登記", desc: "表揚登記網站（僅限授權帳號）。", url: "https://aihealthymarket.github.io/bsrecog/index.html", gate: "access" },
  { id: "intro", group: "管理工具", icon: "🎤", name: "說明會管理後台", desc: "說明會管理與發展者後台（僅限授權帳號）。", url: "https://aihealthymarket.github.io/intro?dev", gate: "access" }
];
(function injectSiteCss() {
  if (document.getElementById("siteCardCss")) return;
  const st = document.createElement("style"); st.id = "siteCardCss";
  st.textContent = `
.site-group{margin:0 0 22px}
.site-group h3{margin:0 0 10px;font-size:15px;opacity:.75}
.site-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
a.site-card{display:flex;gap:14px;align-items:center;text-decoration:none;color:inherit;padding:16px;margin:0;border-radius:16px;transition:transform .15s,box-shadow .15s}
a.site-card:hover{transform:translateY(-2px)}
.site-card .si{font-size:28px;line-height:1;flex:none}
.site-card b{display:block;font-size:16px}
.site-card small{display:block;opacity:.7;margin-top:3px}
.site-card .go{margin-left:auto;opacity:.6;flex:none}
.site-lock{display:inline-block;font-size:11px;padding:1px 7px;border-radius:99px;border:1px solid currentColor;opacity:.7;margin-left:6px;vertical-align:middle}`;
  document.head.appendChild(st);
})();
async function loadSiteAccess() {
  siteAccess = { follow: false, sites: [] };
  if (isAdmin) { siteAccess = { follow: true, sites: SITES.filter(s => s.gate === "access").map(s => s.id) }; return; }
  const em = String(currentUser?.email || "").toLowerCase();
  if (!em) return;
  const [f, s] = await Promise.all([
    getDoc(doc(db, "followMembers", em)).catch(() => null),
    getDoc(doc(db, "siteAccess", em)).catch(() => null)
  ]);
  siteAccess.follow = !!f?.exists();
  const arr = s?.exists() ? s.data().sites : null;
  siteAccess.sites = Array.isArray(arr) ? arr.filter(x => typeof x === "string") : [];
}
const canSeeSite = s => s.gate === "public" || isAdmin || (s.gate === "follow" ? siteAccess.follow : siteAccess.sites.includes(s.id));
function renderSites() {
  const box = $("siteGrid"); if (!box) return;
  const visible = SITES.filter(canSeeSite), groups = [...new Set(visible.map(s => s.group))];
  box.innerHTML = groups.map(g => `<div class="site-group"><h3>${esc(g)}</h3><div class="site-list">${
    visible.filter(s => s.group === g).map(s => `<a class="panel site-card" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"><span class="si">${s.icon}</span><span><b>${esc(s.name)}${s.gate !== "public" ? '<span class="site-lock">專屬</span>' : ""}</b><small>${esc(s.desc)}</small></span><span class="go">↗</span></a>`).join("")
  }</div></div>`).join("") || '<div class="empty-state">目前沒有可前往的網站。</div>';
}
// 管理員後台：專屬網站入口名單（siteAccess）
const SA_LABEL = { recog: "🏅 表揚登記", intro: "🎤 說明會後台" };
async function renderSiteAccessAdmin() {
  const box = $("siteAccessList"); if (!box) return;
  box.innerHTML = '<div class="empty-state">載入中…</div>';
  try {
    const snap = await getDocs(collection(db, "siteAccess"));
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((x, y) => String(x.email || x.id).localeCompare(String(y.email || y.id)));
    box.innerHTML = rows.length ? rows.map(r => `<div class="lesson-row" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid rgba(128,128,128,.2)"><div><b>${esc(r.email || r.id)}</b><br><small>${(r.sites || []).map(s => esc(SA_LABEL[s] || s)).join("、") || "（未勾選）"}</small></div><div style="display:flex;gap:6px"><button type="button" class="btn btn-ghost btn-small" data-sa-edit="${esc(r.id)}">編輯</button><button type="button" class="btn btn-ghost btn-small" data-sa-del="${esc(r.id)}">移除</button></div></div>`).join("") : '<div class="empty-state">名單是空的。</div>';
    box.querySelectorAll("[data-sa-edit]").forEach(b => b.onclick = () => {
      const r = rows.find(x => x.id === b.dataset.saEdit); if (!r) return;
      $("saEmail").value = r.email || r.id; $("saRecog").checked = (r.sites || []).includes("recog"); $("saIntro").checked = (r.sites || []).includes("intro");
      $("saEmail").scrollIntoView({ block: "center", behavior: "smooth" });
    });
    box.querySelectorAll("[data-sa-del]").forEach(b => b.onclick = async () => {
      if (!confirm("移除這個 Email 的專屬入口？")) return;
      await run(async () => { await deleteDoc(doc(db, "siteAccess", b.dataset.saDel)); await renderSiteAccessAdmin(); }, "已移除");
    });
  } catch (e) { console.error(e); box.innerHTML = "<div class='empty-state'>讀取失敗：" + esc(e.code || e.message) + "（請確認 Firestore Rules 已發布）</div>"; }
}
$("siteAccessForm")?.addEventListener("submit", async ev => {
  ev.preventDefault();
  const email = $("saEmail").value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast("請輸入正確的 Email"); return; }
  const sites = []; if ($("saRecog").checked) sites.push("recog"); if ($("saIntro").checked) sites.push("intro");
  if (!sites.length) { toast("請至少勾選一個網站"); return; }
  await run(async () => {
    await setDoc(doc(db, "siteAccess", email), { email, sites, addedAt: Date.now() });
    $("siteAccessForm").reset(); await renderSiteAccessAdmin();
  }, "已儲存");
});
$("saReload")?.addEventListener("click", () => renderSiteAccessAdmin());

/* ───────────── 管理員：會員停權 ───────────── */
let susUsers = [];
async function renderSuspendAdmin() {
  const box = $("susList"); if (!box) return;
  box.innerHTML = '<div class="empty-state">載入中…</div>';
  try {
    const snap = await getDocs(collection(db, "users"));
    susUsers = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(u => String(u.email || "").toLowerCase() !== ADMIN_EMAIL.toLowerCase());
    paintSuspend();
  } catch (e) { console.error(e); box.innerHTML = "<div class='empty-state'>讀取會員失敗：" + esc(e.code || e.message) + "</div>"; }
}
function paintSuspend() {
  const box = $("susList"), q = ($("susSearch").value || "").trim().toLowerCase();
  $("susCount").textContent = susUsers.filter(u => u.suspended === true).length + " 人已停權";
  const list = susUsers
    .filter(u => !q || String(u.email || "").toLowerCase().includes(q) || String(u.name || "").toLowerCase().includes(q))
    .sort((x, y) => (y.suspended === true) - (x.suspended === true) || String(x.email || "").localeCompare(String(y.email || "")));
  box.innerHTML = list.length ? list.map(u => `<div class="lesson-row" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:9px 0;border-bottom:1px solid rgba(128,128,128,.2)"><div style="min-width:0"><b>${esc(u.name || "（未填姓名）")}</b>${u.suspended === true ? ' <span class="new-badge" style="background:#c0392b;color:#fff">已停權</span>' : ""}<br><small>${esc(u.email || u.id)}</small></div><button type="button" class="btn ${u.suspended === true ? "btn-primary" : "btn-ghost"} btn-small" data-sus="${esc(u.id)}" data-to="${u.suspended === true ? "0" : "1"}">${u.suspended === true ? "恢復" : "暫停"}</button></div>`).join("") : '<div class="empty-state">找不到符合的會員。</div>';
  box.querySelectorAll("[data-sus]").forEach(b => b.onclick = async () => {
    const u = susUsers.find(x => x.id === b.dataset.sus); if (!u) return;
    const on = b.dataset.to === "1";
    if (!confirm(on ? `確定暫停「${u.name || u.email}」？對方將無法使用學習平台。` : `確定恢復「${u.name || u.email}」的使用資格？`)) return;
    const ok = await run(async () => {
      await updateDoc(doc(db, "users", u.id), on ? { suspended: true, suspendedAt: Date.now() } : { suspended: false });
      u.suspended = on;
    }, on ? "已暫停此會員" : "已恢復此會員");
    if (ok) paintSuspend();
  });
}
$("susSearch")?.addEventListener("input", () => paintSuspend());
$("susReload")?.addEventListener("click", () => renderSuspendAdmin());

$("reloadAdminContent").onclick = () => run(() => reload(false), "已重新整理");
document.querySelectorAll("[data-admin-tab]").forEach(b => b.onclick = () => {
  document.querySelectorAll("[data-admin-tab]").forEach(x => x.classList.toggle("active", x === b));
  document.querySelectorAll(".admin-pane").forEach(x => x.classList.add("hidden"));
  $("admin-" + b.dataset.adminTab).classList.remove("hidden");
  if (b.dataset.adminTab === "game") game.renderAdmin();
  if (b.dataset.adminTab === "sessions") sess.renderAdmin();
  if (b.dataset.adminTab === "siteaccess") renderSiteAccessAdmin();
  if (b.dataset.adminTab === "suspend") renderSuspendAdmin();
});
// 封面圖片：在瀏覽器內縮小成最長邊 420px 的 JPEG，直接存進 Firestore（免費、不需要 Firebase Storage）
function fileToCover(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, 420 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
      const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      let out = c.toDataURL("image/jpeg", 0.8); if (out.length > 300000) out = c.toDataURL("image/jpeg", 0.6);
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("無法讀取這張圖片")); };
    img.src = url;
  });
}
let bookCoverData = "";
$("bookCoverFile").addEventListener("change", async () => {
  const f = $("bookCoverFile").files[0], pv = $("bookCoverPreview"); bookCoverData = "";
  if (!f) { pv.classList.add("hidden"); return; }
  try { bookCoverData = await fileToCover(f); pv.src = bookCoverData; pv.classList.remove("hidden"); } catch (e) { toast(e.message); }
});
$("bookForm").onsubmit = async e => {
  e.preventDefault();
  const title = $("bookTitle").value.trim(), link = parseEmbed($("bookLink").value), url = $("bookCoverUrl").value.trim();
  if (!title) { toast("請輸入書名"); return; }
  if (!link) { toast("無法辨識連結：請貼 https 開頭的網址，或完整的 <iframe> 嵌入碼"); return; }
  if (url && !/^https:\/\//i.test(url)) { toast("封面網址必須是 https 開頭"); return; }
  const form = e.target;
  await run(async () => {
    await addDoc(collection(db, "books"), { title, description: $("bookDesc").value.trim(), link, cover: bookCoverData || url, requiresApproval: $("bookApproval").checked, createdAt: serverTimestamp() });
    form.reset(); bookCoverData = ""; $("bookCoverPreview").classList.add("hidden"); await reload(false);
  }, "書本已新增");
};
// 公告照片：縮成最寬 1200px 的 JPEG，存進 Firestore（單一文件需小於 1MB，所以會自動壓到約 600KB 以內）
function fileToBanner(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, 1200 / img.width), w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      let out = "";
      for (const q of [0.82, 0.7, 0.58, 0.45]) { out = c.toDataURL("image/jpeg", q); if (out.length <= 600000) break; }
      if (out.length > 800000) reject(new Error("這張圖片太大，請換小一點的圖片")); else resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("無法讀取這張圖片")); };
    img.src = url;
  });
}
let announceImageData = "";
$("announcementImageFile").addEventListener("change", async () => {
  const f = $("announcementImageFile").files[0], pv = $("announcementImagePreview"); announceImageData = "";
  if (!f) { pv.classList.add("hidden"); return; }
  try { announceImageData = await fileToBanner(f); pv.src = announceImageData; pv.classList.remove("hidden"); }
  catch (e) { toast(e.message); $("announcementImageFile").value = ""; pv.classList.add("hidden"); }
});
$("announcementLinkType").addEventListener("change", () => {
  const t = $("announcementLinkType").value;
  $("announcementViewWrap").classList.toggle("hidden", t !== "view");
  $("announcementUrlWrap").classList.toggle("hidden", t !== "url");
});
$("announcementForm").onsubmit = async e => {
  e.preventDefault(); const form = e.target;
  const linkType = $("announcementLinkType").value, data = { title: $("announcementTitle").value.trim(), body: $("announcementBody").value.trim(), createdAt: serverTimestamp() };
  if (announceImageData) data.image = announceImageData;
  if (linkType === "view") { data.linkType = "view"; data.linkView = $("announcementView").value; }
  else if (linkType === "url") {
    const u = $("announcementUrl").value.trim();
    if (!/^https:\/\/[^\s]+$/i.test(u)) { toast("站外連結必須是 https 開頭的完整網址"); return; }
    data.linkType = "url"; data.linkUrl = u;
  }
  await run(async () => {
    await addDoc(collection(db, "announcements"), data);
    form.reset(); announceImageData = ""; $("announcementImagePreview").classList.add("hidden");
    $("announcementViewWrap").classList.add("hidden"); $("announcementUrlWrap").classList.add("hidden");
    await reload(false);
  }, "公告已發布");
};
applyLessonTypeUI();

/* ───────────── 品牌 Logo ───────────── */
// Logo 存在 Firestore settings/branding（logo＝網站內顯示用、icon＝192px 圖示），任何人（含未登入）可讀，只有管理員可寫。
const BRAND_KEY = "unfinished.branding.v1";
const okImg = s => typeof s === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(s) && s.length < 700000;
const DEFAULT_FAVICON = $("favicon")?.getAttribute("href") || "";
let branding = null, pendingBrand = null;
function applyBranding(b) {
  branding = b && okImg(b.logo) && okImg(b.icon) ? { logo: b.logo, icon: b.icon } : null;
  document.querySelectorAll("[data-logo]").forEach(el => {
    if (branding) { el.classList.add("has-logo"); el.innerHTML = `<img src="${branding.logo}" alt="Unfinished">`; }
    else { el.classList.remove("has-logo"); el.textContent = el.dataset.logo; }
  });
  const fl = $("footLogo"); if (fl) { if (branding) fl.src = branding.logo; fl.classList.toggle("hidden", !branding); }
  const fav = $("favicon"); if (fav) { fav.setAttribute("href", branding ? branding.icon : DEFAULT_FAVICON); fav.setAttribute("type", branding ? "image/png" : "image/svg+xml"); }
  let touch = document.querySelector("link[rel='apple-touch-icon']");
  if (branding) { if (!touch) { touch = document.createElement("link"); touch.rel = "apple-touch-icon"; document.head.appendChild(touch); } touch.href = branding.icon; }
  else touch?.remove();
  if ($("admin-branding")) renderBrandAdmin();
}
function cacheBranding(b) { try { b ? localStorage.setItem(BRAND_KEY, JSON.stringify({ logo: b.logo, icon: b.icon })) : localStorage.removeItem(BRAND_KEY); } catch (_) { /* 忽略 */ } }
async function loadBranding() {
  if (!db) return;
  try { const s = await getDoc(doc(db, "settings", "branding")); const b = s.exists() ? s.data() : null; applyBranding(b); cacheBranding(branding); }
  catch (e) { console.warn("讀取 Logo 失敗（Firestore Rules 可能尚未更新）", e.code); }
}
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("無法讀取這張圖片")); };
    img.src = url;
  });
}
// 產生兩個尺寸：logo（最長邊 ≤512，保留透明）與 icon（192×192 置中、留白）
async function fileToBranding(file) {
  if (file.size > 8 * 1024 * 1024) throw new Error("圖片太大，請選擇小於 8 MB 的檔案");
  const img = await loadImage(file), w0 = img.naturalWidth || 512, h0 = img.naturalHeight || 512, isSvg = file.type === "image/svg+xml";
  let logo = "";
  for (const side of [512, 384, 256]) {
    const s = isSvg ? side / Math.max(w0, h0) : Math.min(1, side / Math.max(w0, h0));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w0 * s)); c.height = Math.max(1, Math.round(h0 * s));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    logo = c.toDataURL("image/png"); if (logo.length > 450000) logo = c.toDataURL("image/webp", 0.9);
    if (logo.length <= 450000) break;
  }
  if (logo.length > 600000) throw new Error("圖片過於複雜，請換一張較簡單或較小的圖");
  const ic = document.createElement("canvas"); ic.width = ic.height = 192;
  const s2 = Math.min((192 - 28) / w0, (192 - 28) / h0), iw = w0 * s2, ih = h0 * s2;
  ic.getContext("2d").drawImage(img, (192 - iw) / 2, (192 - ih) / 2, iw, ih);
  return { logo, icon: ic.toDataURL("image/png") };
}
function saveDataUrl(href, name) { const a = document.createElement("a"); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
async function downloadOg() {
  const src = (pendingBrand || branding)?.logo; if (!src) return;
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const c = document.createElement("canvas"); c.width = 1200; c.height = 630; const g = c.getContext("2d");
  const bg = g.createLinearGradient(0, 0, 1200, 630); bg.addColorStop(0, "#101827"); bg.addColorStop(1, "#1d2d47"); g.fillStyle = bg; g.fillRect(0, 0, 1200, 630);
  const s = Math.min(560 / img.width, 300 / img.height), w = img.width * s, h = img.height * s;
  g.drawImage(img, (1200 - w) / 2, 110 + (300 - h) / 2, w, h);
  g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "700 64px 'DM Sans','Noto Sans TC',sans-serif"; g.fillText("Unfinished", 600, 510);
  g.fillStyle = "#c9a45e"; g.font = "500 26px 'DM Sans','Noto Sans TC',sans-serif"; g.fillText("LEARNING HUB", 600, 560);
  c.toBlob(b => { const u = URL.createObjectURL(b); saveDataUrl(u, "og-image.png"); setTimeout(() => URL.revokeObjectURL(u), 3000); }, "image/png");
}
function renderBrandAdmin() {
  const cur = pendingBrand || branding, show = (id, src) => { const el = $(id); if (!el) return; if (src) el.src = src; el.classList.toggle("hidden", !src); };
  show("pvLogoLight", cur?.logo); show("pvLogoDark", cur?.logo); show("pvIcon", cur?.icon);
  $("pvNone").classList.toggle("hidden", !!cur);
  $("brandSave").disabled = !pendingBrand;
  ["dlFavicon", "dlOg", "dlLogo"].forEach(id => $(id).disabled = !cur);
}
$("brandFile").addEventListener("change", async () => {
  const f = $("brandFile").files[0]; pendingBrand = null;
  if (f) { try { pendingBrand = await fileToBranding(f); } catch (e) { toast(e.message || "無法處理這張圖片"); $("brandFile").value = ""; } }
  renderBrandAdmin();
});
$("brandForm").onsubmit = async e => {
  e.preventDefault(); if (!pendingBrand) return;
  const b = pendingBrand;
  const ok = await run(async () => {
    await setDoc(doc(db, "settings", "branding"), { logo: b.logo, icon: b.icon, updatedAt: serverTimestamp() });
    pendingBrand = null; $("brandFile").value = ""; applyBranding(b); cacheBranding(b);
  }, "Logo 已更新並套用到全站");
  if (ok) renderBrandAdmin();
};
$("brandReset").onclick = async () => {
  if (!branding && !pendingBrand) { toast("目前沒有自訂 Logo"); return; }
  if (!confirm("移除自訂 Logo，還原成預設的「U」圖示？")) return;
  await run(async () => { await deleteDoc(doc(db, "settings", "branding")); pendingBrand = null; $("brandFile").value = ""; applyBranding(null); cacheBranding(null); }, "已還原預設 Logo");
};
$("dlFavicon").onclick = () => { const c = pendingBrand || branding; if (c) saveDataUrl(c.icon, "favicon.png"); };
$("dlLogo").onclick = () => { const c = pendingBrand || branding; if (c) saveDataUrl(c.logo, "logo.png"); };
$("dlOg").onclick = () => downloadOg().catch(() => toast("產生縮圖失敗"));
try { applyBranding(JSON.parse(localStorage.getItem(BRAND_KEY) || "null")); } catch (_) { /* 忽略 */ }
loadBranding();
