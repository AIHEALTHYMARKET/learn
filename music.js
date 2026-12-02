/* ═════════ 場館音樂（住宅區）═════════
   ・管理員在後台「遊戲管理 → 場館音樂」替每個場館貼音樂連結（YouTube 或 https 音檔），存在 Firestore townMusic。
   ・學員走進哪個場館，就播放那個場館的清單，並「自動循環」：一首接一首，整份清單播完再從頭開始。
     場館沒有設定音樂時，沿用「住宅區（全區預設）」的音樂；走到有自己音樂的場館，舊歌淡出、新歌淡入。
   ・場館：town 住宅區全區預設／plaza 中央廣場與公共會議室／lake 湖畔／court 匹克球場／fruity 水果遊戲庭／cinema 皇家電影院。
   ・在電影院座位上看電影（第一人稱）時背景音樂自動暫停；切到別的分頁、離開遊戲畫面也會暫停。
   ・左下角的 🔊 按鈕（#gMusic）可以開關（記在這台裝置）；瀏覽器擋住自動播放時會變成黃色「🎵 點一下播放音樂」，
     點按鈕、或在畫面上任何地方點一下就會開始播。
   用法：const m = createMusic({ api: { tracks(), reload() }, btn: 按鈕元素 });
         每幀 m.update(場館代碼, 是否要安靜)；離開遊戲畫面 m.suspend()／回來 m.resume()；結束 m.destroy() */
import { parseYoutube } from "./helpers.js";

export const MUSIC_ZONES = [
  ["town", "🏘 住宅區（全區預設）"],
  ["plaza", "🏛 中央廣場・公共會議室"],
  ["lake", "🎣 湖畔"],
  ["court", "🏓 匹克球場"],
  ["fruity", "🍉 水果合成遊戲庭"],
  ["cinema", "🎬 皇家電影院"]
];
export const MUSIC_ZONE_KEYS = MUSIC_ZONES.map(z => z[0]);

const AUDIO_RE = /^https:\/\/\S+\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)(\?\S*)?$/i;
/* 管理員貼上的連結 → { type, src }；不支援的回傳 null（src 就是存進 Firestore 的字串） */
export function parseMusicLink(v) {
  v = String(v || "").trim(); if (!v) return null;
  if (AUDIO_RE.test(v)) return { type: "file", url: v, src: v };
  const y = parseYoutube(v); if (y) return { type: "yt", yt: y, src: "yt:" + y };
  return null;
}
/* 沒填曲名時的預設名稱 */
export function musicTitleOf(src) {
  src = String(src || "");
  if (src.startsWith("yt:")) return "YouTube 音樂 " + src.slice(3);
  try { const n = decodeURIComponent(new URL(src).pathname.split("/").pop() || "").replace(/\.[a-z0-9]+$/i, ""); return n.slice(0, 60) || "音樂"; } catch (_) { return "音樂"; }
}

const OFF_KEY = "unfinished.music.off", MASTER = 0.5, FADE_MS = 1200, TICK = 60;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const asTrack = s => { const src = String(s.src || ""); return src.startsWith("yt:") ? { type: "yt", id: src.slice(3) } : /^https:\/\//.test(src) ? { type: "file", url: src } : null; };
const whenYT = fn => { if (window.YT && window.YT.Player) fn(); else setTimeout(() => whenYT(fn), 400); };

export function createMusic(o) {
  const api = o.api, btn = o.btn || null;
  if (!api) { if (btn) btn.classList.add("hidden"); return null; }

  let userOff = false; try { userOff = localStorage.getItem(OFF_KEY) === "1"; } catch (_) { /* 忽略 */ }
  let susp = false, silent = false, blocked = false, retryAt = 0, fails = 0, destroyed = false;
  let zoneNow = "", zoneCand = "", zoneSince = 0, lastSync = 0, btnState = "";
  const ix = {}, plist = [];                 // ix＝每個場館目前播到第幾首
  let cur = null, lastArr = null, byZone = {}, holder = null;

  /* 曲目：依場館分組（game.js 已依加入順序排好；陣列內容沒變時不會換參考） */
  function tracks(zone) {
    const arr = api.tracks();
    if (arr !== lastArr) { lastArr = arr; byZone = {}; for (const s of arr || []) { const t = asTrack(s); if (t) (byZone[s.zone] ||= []).push({ id: s.id, title: s.title, ...t }); } }
    return byZone[zone] || [];
  }
  const eff = () => tracks(zoneNow).length ? zoneNow : "town";      // 這個場館沒有自己的音樂 → 用全區預設
  const hasAny = () => (api.tracks() || []).length > 0;

  /* 播放器（看不見：YouTube 放在畫面外的小框裡） */
  const hostEl = () => {
    if (!holder) { holder = document.createElement("div"); holder.style.cssText = "position:fixed;left:-9999px;top:0;width:200px;height:200px;overflow:hidden;pointer-events:none"; document.body.appendChild(holder); }
    const d = document.createElement("div"); holder.appendChild(d); return d;
  };
  function kick(pl) {                                                // 嘗試開始／繼續播放
    try {
      if (pl.a) { const r = pl.a.play(); if (r && r.catch) r.catch(e => { if (e && e.name === "NotAllowedError") { blocked = true; paintBtn(); } else bad(pl); }); }
      else if (pl.p && pl.ready) { pl.p.playVideo(); }
    } catch (_) { /* 忽略 */ }
  }
  function make(tr, zone) {
    const pl = { tr, zone, vol: 0, goal: 1, playing: false, dead: false, ready: false, lastSet: -1 };
    if (tr.type === "file") {
      const a = pl.a = new Audio(); a.preload = "auto"; a.volume = 0; a.src = tr.url;
      a.addEventListener("playing", () => { pl.playing = true; blocked = false; fails = 0; paintBtn(); });
      a.addEventListener("ended", () => done(pl)); a.addEventListener("error", () => bad(pl));
      kick(pl);
    } else whenYT(() => {
      if (pl.dead) return;
      pl.el = hostEl();
      pl.p = new YT.Player(pl.el, {
        width: 200, height: 200, videoId: tr.id,
        playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, playsinline: 1, rel: 0, iv_load_policy: 3, origin: location.origin },
        events: {
          onReady: e => { pl.ready = true; try { e.target.setVolume(0); e.target.playVideo(); } catch (_) { /* 忽略 */ } setTimeout(() => { if (!pl.dead && !pl.playing) { blocked = true; paintBtn(); } }, 3500); },
          onStateChange: e => { if (e.data === 1) { pl.playing = true; blocked = false; fails = 0; paintBtn(); } else if (e.data === 0) done(pl); },
          onError: () => bad(pl)
        }
      });
    });
    return pl;
  }
  function kill(pl) {
    pl.dead = true;
    try { if (pl.a) { pl.a.pause(); pl.a.removeAttribute("src"); pl.a.load(); } } catch (_) { /* 忽略 */ }
    try { if (pl.p && pl.p.destroy) pl.p.destroy(); } catch (_) { /* 忽略 */ }
    try { if (pl.el) pl.el.remove(); } catch (_) { /* 忽略 */ }
    const i = plist.indexOf(pl); if (i >= 0) plist.splice(i, 1);
  }
  const retire = pl => { pl.goal = 0; };                              // 淡出，淡完由計時器收掉
  function next(pl) { const n = Math.max(1, tracks(pl.zone).length); ix[pl.zone] = ((ix[pl.zone] || 0) + 1) % n; kill(pl); if (cur === pl) cur = null; }
  const done = pl => { if (!pl.dead) next(pl); };                      // 播完 → 下一首（最後一首之後回到第一首＝循環）
  function bad(pl) {                                                   // 壞掉（不能嵌入、網址失效…）→ 跳過；全部都壞就 30 秒後再試
    if (pl.dead) return; fails++; const n = tracks(pl.zone).length;
    retryAt = Date.now() + (fails >= n ? 30000 : 800); next(pl);
  }

  /* 淡入淡出 */
  const timer = setInterval(() => {
    const step = TICK / FADE_MS;
    for (const pl of plist.slice()) {
      pl.vol += clamp(pl.goal - pl.vol, -step, step);
      if (pl.goal === 0 && pl.vol <= 0.01) { kill(pl); continue; }
      try {
        if (pl.a) pl.a.volume = clamp(pl.vol * MASTER, 0, 1);
        else if (pl.p && pl.ready && pl.p.setVolume) { const v = Math.round(pl.vol * MASTER * 100); if (v !== pl.lastSet) { pl.lastSet = v; pl.p.setVolume(v); } }
      } catch (_) { /* 忽略 */ }
    }
  }, TICK);

  /* 該播什麼：場館換了、曲目被刪了、被靜音了都在這裡處理 */
  function sync() {
    if (destroyed) return;
    const z = eff(), tl = tracks(z);
    const want = hasAny() && !userOff && !silent && !document.hidden && !susp && tl.length > 0;
    if (cur && (!want || cur.zone !== z || !tl.some(t => t.id === cur.tr.id))) { retire(cur); cur = null; }
    if (want && !cur && Date.now() >= retryAt) { ix[z] = (ix[z] || 0) % tl.length; cur = make(tl[ix[z]], z); plist.push(cur); }
    paintBtn();
  }
  function paintBtn() {
    if (!btn) return;
    const st = !hasAny() ? "hidden" : userOff ? "off" : blocked ? "tap" : "on";
    if (st === btnState) return; btnState = st;
    btn.classList.toggle("hidden", st === "hidden"); btn.classList.toggle("off", st === "off"); btn.classList.toggle("tap", st === "tap");
    btn.textContent = st === "tap" ? "🎵 點一下播放音樂" : st === "off" ? "🔇" : "🔊";
    btn.title = st === "off" ? "背景音樂：已關閉（點一下開啟）" : "背景音樂：開啟中（點一下關閉）";
  }
  const gesture = () => { if (blocked && cur && !cur.playing) kick(cur); };          // 第一次碰畫面就試著開始（瀏覽器要求要有使用者操作）
  if (btn) btn.onclick = () => {
    if (blocked && !userOff) { gesture(); return; }
    userOff = !userOff; try { localStorage.setItem(OFF_KEY, userOff ? "1" : "0"); } catch (_) { /* 忽略 */ }
    btnState = ""; sync(); if (!userOff && cur) kick(cur);
  };
  document.addEventListener("pointerdown", gesture, { passive: true });
  const onVis = () => sync(); document.addEventListener("visibilitychange", onVis);
  const reloadT = setInterval(() => { if (!susp && !document.hidden) { try { api.reload && api.reload(); } catch (_) { /* 忽略 */ } } }, 120000);
  sync();

  return {
    /* 每幀呼叫：場館代碼（沒有的就當 town）、是否要安靜（例如坐在電影院座位上看電影） */
    update(zone, sil) {
      const now = Date.now(), changed = !!sil !== silent; silent = !!sil;
      if (zone !== zoneCand) { zoneCand = zone; zoneSince = now; }
      if (!zoneNow || (zone !== zoneNow && now - zoneSince > 1000)) zoneNow = zone;      // 站穩 1 秒才換歌，開車飛馳時不會一直切
      if (changed || now - lastSync > 300) { lastSync = now; sync(); }
    },
    suspend() { susp = true; for (const pl of plist.slice()) kill(pl); cur = null; paintBtn(); },   // 離開遊戲畫面：立刻停
    resume() { susp = false; sync(); },
    destroy() {
      destroyed = true; clearInterval(timer); clearInterval(reloadT);
      document.removeEventListener("pointerdown", gesture); document.removeEventListener("visibilitychange", onVis);
      for (const pl of plist.slice()) kill(pl); cur = null; if (holder) holder.remove();
      if (btn) { btn.onclick = null; btn.classList.add("hidden"); }
    }
  };
}
