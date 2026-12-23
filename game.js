import { createPickle } from "./pickle.js";
import { SPECIES, SP_NEED, OIL_COIN, pickSpecies, createFight } from "./fishing.js";
import { doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, collection, getDocs, query, where, serverTimestamp, increment, onSnapshot, writeBatch, getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { createWorld, drawChar, drawPlant, drawCarPreview, PLANTS, PLANT_BY, SLOTS, PLOT_COUNT, CARS, CAR_BY } from "./world.js";
import { HOUSE } from "./houses.js";
import { createTown } from "./town.js";
import { weatherLabel } from "./weather.js";
import { parseCinemaLink } from "./cinema.js";
import { parseMusicLink, musicTitleOf, MUSIC_ZONES, MUSIC_ZONE_KEYS } from "./music.js";

/* ═════════ 設定（可自行調整）═════════ */
// 獎銜：順序即等級（0＝新夥伴）。【新】共 16 級，一個獎銜對應一級房子（與 houses.js 的 HOUSE 一一對應）
export const RANKS = ["新夥伴", "3%", "6%", "9%", "12%", "15%銅章", "18%", "銀章", "金章", "白金", "創辦人白金", "藍寶石", "翡翠", "鑽石💎", "創辦人鑽石", "執行鑽石EDC"];
// 一個獎銜一級房子（獎銜索引＝房子等級）
const sceneOf = r => Math.max(0, Math.min(HOUSE.length - 1, r | 0));
// 每級房子的特色說明（外觀與規格由 houses.js 決定）
const PERKS = [
  "迷你木屋・1 個車位・花圃 6 格",
  "木板屋・1 個車位・花圃 6 格",
  "單層小屋・紅瓦屋頂＋煙囪・花圃 8 格",
  "兩層樓小屋・花圃 8 格",
  "單層小洋房・游泳池・第 2 個車位・花圃 10 格",
  "雙層小洋房・游泳池＋噴泉・花圃 10 格",
  "全玻璃雙層洋房・泳池＋噴泉・花圃 12 格",
  "雙層花園莊園・泳池・噴泉・中式涼亭・花圃 12 格",
  "莊園＋兒童遊樂區・泳池・噴泉・中式涼亭・花圃 14 格",
  "中式大宮廷四合院・黃金雕像・寶石中庭・花圃 14 格",
  "白金宮廷・更大更高・中庭一層寶塔・花圃 16 格",
  "藍寶石宮廷・三層樓・中庭二層寶塔・花圃 16 格",
  "翡翠宮廷・三層樓・中庭三層寶塔・花圃 18 格",
  "鑽石水晶宮・三層樓・水晶藍白屋頂・花圃 18 格",
  "創辦人皇宮・四層樓・中庭四層寶塔・花圃 18 格",
  "至尊皇宮・四層樓・黃金屋頂・中庭五層寶塔・花圃 18 格"
];
const THEMES = [
  { wall: "#9aa5b4", floor: "#8e6e4c", floor2: "#9c7a56", accent: "#e8c15a", desk: "#a8b0bd", deskD: "#8b94a3" },
  { wall: "#a8997f", floor: "#8e6e4c", floor2: "#9c7a56", accent: "#d9b25a", desk: "#b0875a", deskD: "#8f6a42" },
  { wall: "#e8dcc4", floor: "#9c7a56", floor2: "#8e6e4c", accent: "#c9a45e", desk: "#b98a5a", deskD: "#8f6a42" },
  { wall: "#d9c7a8", floor: "#9c7a56", floor2: "#8e6e4c", accent: "#c9a45e", desk: "#b98a5a", deskD: "#8f6a42" },
  { wall: "#dfe7f1", floor: "#7a8aa3", floor2: "#6e7d95", accent: "#5aa0e0", desk: "#c79a68", deskD: "#9c7448" },
  { wall: "#c9b79a", floor: "#6b4a35", floor2: "#5f4230", accent: "#d9a441", desk: "#7a4e32", deskD: "#5a3822" },
  { wall: "#7f93b3", floor: "#2f3b55", floor2: "#2a354d", accent: "#7fd3ff", desk: "#3a4560", deskD: "#2a3348" },
  { wall: "#cfe8e0", floor: "#7cae8f", floor2: "#6fa083", accent: "#f2d06b", desk: "#d8b98a", deskD: "#b3935f" },
  { wall: "#d6ebd8", floor: "#6fa083", floor2: "#639378", accent: "#f2d06b", desk: "#d8b98a", deskD: "#b3935f" },
  { wall: "#e9d5a0", floor: "#7a1f2f", floor2: "#6c1a29", accent: "#f6d365", desk: "#5c2a1e", deskD: "#3f1c13" },
  { wall: "#f1e6c2", floor: "#8a2a3a", floor2: "#7a2432", accent: "#f0c850", desk: "#5c2a1e", deskD: "#3f1c13" },
  { wall: "#cfdcf5", floor: "#1f3a7a", floor2: "#1a3270", accent: "#6fa0ff", desk: "#2a4a8a", deskD: "#1c3466" },
  { wall: "#cdeede", floor: "#1f6b52", floor2: "#1a5f48", accent: "#5fe0b0", desk: "#2a7a60", deskD: "#1d5a47" },
  { wall: "#eef6ff", floor: "#4a5f86", floor2: "#425579", accent: "#9fe0ff", desk: "#8aa0c8", deskD: "#6b80a8" },
  { wall: "#f7f3e4", floor: "#6c1a29", floor2: "#5f1624", accent: "#f6d365", desk: "#5c2a1e", deskD: "#3f1c13" },
  { wall: "#fff3c8", floor: "#5a1020", floor2: "#4e0d1b", accent: "#ffd24a", desk: "#4a1f14", deskD: "#33140c" }
];
const SCENES = HOUSE.map((h, i) => ({ name: h.name, perks: PERKS[i] || "", ...THEMES[Math.min(i, THEMES.length - 1)] }));

// 花園：水桶最多 50 滴，每 3 小時補滿（即每 3.6 分鐘 1 滴）
const WATER_MAX = 50, DROP_MS = 3 * 3600 * 1000 / WATER_MAX;
// 房子外觀裝潢（共 6 級，每級＝看一次廣告）
const DECOS = ["花箱", "遮陽棚", "串燈", "花拱門", "圓圓樹籬", "旗幟"], DECO_MAX = DECOS.length;
// 每日任務：每天從「任務池」輪流挑幾個學習單元、筆記要超過幾個字、每天的 coin 目標
const DAILY_N = 2, NOTE_MIN = 50, DAILY_GOAL = 100;
// 投籃機：每天最多賺幾 coin（單人＋PK 合計）、PK 獲勝獎勵（平手各拿一半）
const HP_DAY_CAP = 300, HP_PK_COIN = 60;
// 投籃機／匹克球：每種模式玩 SP_FREE 次後，要看一次指定廣告才能再玩 SP_FREE 次
const SP_FREE = 3;
const SP_MODES = { hoopSolo: "投籃機單人", hoopPk: "投籃機 PK", pickNpc: "匹克球 NPC 對打", pickPk: "匹克球 PK" };
// 湖畔釣魚：每釣幾條魚要看一次廣告、寶箱機率（1/CHEST_ODDS，不顯示給學員）、寶箱 coin 範圍
const FISH_ADN = 10, CHEST_ODDS = 21, CHEST_MIN = 300, CHEST_MAX = 1000;

/* ═════════ 裝扮資料（Q 版貓咪：品種＝外型與花紋，毛色＝顏色）═════════ */
const S = (id, name, color, price, minRank = 0) => ({ id, slot: "skin", name, color, price, minRank });   // 毛色（沿用舊的 skin_ 編號，舊購買紀錄不會丟）
const B = (id, name, breed, price, minRank = 0) => ({ id, slot: "breed", name, breed, price, minRank });   // 品種
const H = (id, name, style, color, price, minRank = 0) => ({ id, slot: "hair", name, style, color, price, minRank });
const O = (id, name, kind, color, color2, price, minRank = 0) => ({ id, slot: "outfit", name, kind, color, color2, price, minRank });
const A = (id, name, kind, price, minRank = 0) => ({ id, slot: "accessory", name, kind, price, minRank });
const W = (id, name) => ({ id, slot: "wings", name, price: 0, minRank: 99, quest: true });   // 翅膀：只能靠跟進任務解鎖
export const ITEMS = [
  S("skin_1", "奶油米", "#f3dcb4", 0), S("skin_2", "橘色", "#f5a04a", 0), S("skin_3", "灰藍", "#a9b5c6", 0), S("skin_4", "巧克力", "#8a6a5a", 0), S("skin_5", "雪白", "#fbf6ee", 0),
  S("skin_m", "薄荷綠", "#9fe3c0", 150), S("skin_l", "薰衣草紫", "#c9b6f0", 150), S("skin_p", "蜜桃粉", "#ffb7c8", 150), S("skin_s", "天空藍", "#8fd0ff", 150), S("skin_g", "黃金色", "#e6c35c", 600, 13),
  B("breed_tabby", "虎斑貓", "tabby", 0), B("breed_lihua", "狸花貓", "lihua", 60), B("breed_british", "英國短毛貓", "british", 100), B("breed_calico", "三花貓", "calico", 120),
  B("breed_siamese", "暹羅貓", "siamese", 150), B("breed_fold", "蘇格蘭摺耳貓", "fold", 150), B("breed_ragdoll", "布偶貓", "ragdoll", 200), B("breed_persian", "波斯貓", "persian", 250, 2),
  B("breed_bengal", "孟加拉豹貓", "bengal", 300, 3), B("breed_maine", "緬因貓", "maine", 350, 5), B("breed_sphynx", "無毛貓", "sphynx", 400, 9),
  H("hair_sb", "黑短髮", "short", "#1f1a17", 0), H("hair_st", "咖啡短髮", "short", "#6b4426", 40), H("hair_bb", "黑鮑伯", "bob", "#1f1a17", 80), H("hair_lb", "黑長髮", "long", "#1f1a17", 100),
  H("hair_lt", "栗色長髮", "long", "#7a4a2a", 100), H("hair_yb", "金色刺蝟頭", "spiky", "#e8c15a", 120), H("hair_cr", "紅捲髮", "curly", "#b5442c", 150), H("hair_bp", "粉色丸子頭", "bun", "#f08ab0", 160),
  H("hair_mb", "藍色莫霍克", "mohawk", "#3aa0ff", 200), H("hair_bs", "銀色鮑伯", "bob", "#c8d0dc", 250), H("hair_lg", "金色長髮", "long", "#f0d27a", 300, 3),
  O("outfit_tee", "白T恤", "tee", "#f4f4f4", "#ddd", 0), O("outfit_hd", "灰色帽T", "hoodie", "#7d8798", "#5f6978", 80), O("outfit_sh", "藍襯衫", "shirt", "#6fa8e0", "#fff", 100),
  O("outfit_su", "海軍藍西裝", "suit", "#1e2c4a", "#c23b3b", 200), O("outfit_dr", "粉色洋裝", "dress", "#f2a3c0", "#fff", 150), O("outfit_hb", "珊瑚韓風上衣", "hanbok", "#f08a7a", "#3b5fae", 180),
  O("outfit_lc", "白袍", "lab", "#fafafa", "#6fa8e0", 220), O("outfit_bl", "酒紅西裝外套", "suit", "#7a1f3a", "#f4f4f4", 300),
  O("outfit_sv", "銀牌西裝", "suit", "#aeb6c4", "#2b3345", 350, 7), O("outfit_bs", "寶石藍禮服", "dress", "#2a5fd0", "#f6d365", 500, 11), O("outfit_dm", "鑽石白禮服", "suit", "#f2f8ff", "#7fd3ff", 700, 13), O("outfit_cr", "皇冠金袍", "robe", "#f0c24a", "#a3162f", 1200, 15),
  A("acc_gl", "圓框眼鏡", "glasses", 60), A("acc_hp", "耳機", "phones", 120), A("acc_cap", "紅色棒球帽", "cap", 90), A("acc_bow", "蝴蝶結", "bow", 70), A("acc_bd", "金色徽章", "badge", 100),
  A("acc_halo", "鑽石光環", "halo", 400, 13), A("acc_crn", "皇冠", "crown", 800, 15),
  W("wing_glow", "發光的翅膀")
];
const byId = Object.fromEntries(ITEMS.map(i => [i.id, i]));
// L.skin＝品種（含 breed）、L.fur＝毛色（含 color）、L.wings＝翅膀
const look = e => ({ skin: byId[e.breed] || byId.breed_tabby, fur: byId[e.skin] || byId.skin_1, hair: byId[e.hair] || null, outfit: byId[e.outfit] || byId.outfit_tee, acc: byId[e.accessory] || null, wings: byId[e.wings] || null });

/* ═════════ 狀態 ═════════ */
let db, toast, esc, run;
let user = null, admin = false, state = null, rank = 0, rewards = [], myReqs = [];
let adCat = null, adLessons = [], doneMap = {};   // 裝潢廣告：指定分類、其課程、我已學完的課程
let frCat = null, frLessons = [];   // 水果遊戲庭：指定廣告分類與其課程
let fsCat = null, fsLessons = [];   // 湖畔釣魚：指定廣告分類與其課程
let spCat = null, spLessons = [], spPend = "";   // 投籃機／匹克球：指定廣告分類與其課程、正在為哪個模式看廣告
let dqPool = [], progDone = {}, noteLen = {}, dqLoaded = false;   // 每日任務：任務池（我讀得到的）、我已學完的單元、各單元筆記字數
let cinShows = [], cinSig = "", clockOff = 0;   // 皇家電影院：場次（內容沒變就不換陣列）、與伺服器時間的差（毫秒）
let cinWatch = {};   // 【新】我在電影院的觀看紀錄 { 場次ID: { watched, dur } }
let musicTracks = [], musicSig = "";   // 場館音樂：所有場館的曲目（內容沒變就不換陣列）
let cats = [], access = {};           // 場景用：學習分類與我的分類權限
let world = null, worldCanvas = null, waterT = 0, noteT = 0;
let tab = "style", slotTab = "breed", saveT = null, dirty = false, pend = { coins: 0, earn: 0 };
let lastTick = 0, acc = 0;
const $ = id => document.getElementById(id);
const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => dstr(new Date());
const secs = t => (t && typeof t.seconds === "number" ? t.seconds : 0);
const sortKey = x => typeof x.order === "number" ? x.order : 1e12 + secs(x.createdAt);
const gameOpen = () => { const v = $("view-game"); return !!v && !v.classList.contains("hidden"); };
const defaults = () => ({
  coins: 0, totalEarned: 0, streak: 0, lastLogin: "", rankClaimed: 0,
  owned: ITEMS.filter(i => i.price === 0 && !i.minRank).map(i => i.id).concat(CARS.filter(c => c.price === 0 && !c.minRank).map(c => c.id)),
  equipped: { breed: "breed_tabby", skin: "skin_1", hair: "hair_sb", outfit: "outfit_tee", accessory: "", wings: "", cars: ["car_bike"] },
  lessonAwarded: {}, noteAwarded: {}, day: { d: "", lessons: 0, notes: 0, listenCoins: 0 },
  water: WATER_MAX, waterAt: 0, garden: {}, deco: 0, decoUsed: {}, fishCnt: 0, fishSp: { anchovy: 0, sardine: 0, mackerel: 0 }, fishOil: 0
});
export function init(o) { ({ db, toast, esc, run } = o); }
export function reset() { stopPresence(); resMap.clear(); onMap.clear(); zone = "town"; clearInterval(waterT);
; world?.destroy(); world = null; worldCanvas = null; user = null; admin = false; state = null; rank = 0; rewards = []; myReqs = []; cats = []; access = {}; adCat = null; adLessons = []; doneMap = {}; frCat = null; frLessons = []; fsCat = null; fsLessons = []; spCat = null; spLessons = []; spPend = ""; dqPool = []; progDone = {}; noteLen = {}; dqLoaded = false; cinShows = []; cinSig = ""; cinWatch = {}; musicTracks = []; musicSig = ""; pend = { coins: 0, earn: 0 }; dirty = false; fqStop(); fqData = null; fqState = "init"; const st = document.querySelector("#view-game .game-stage"); if (st) st.innerHTML = ""; }
const ensureDay = () => { if (state.day?.d !== today()) { state.day = { d: today(), lessons: 0, notes: 0, listenCoins: 0 }; dirty = true; } };

// 遊戲畫面內的提示訊息（不在遊戲畫面時，退回使用全站提示）
function note(msg) {
  const el = $("gToast");
  if (!el || !gameOpen()) { toast(msg); return; }
  el.textContent = msg; el.classList.add("show"); clearTimeout(noteT); noteT = setTimeout(() => el.classList.remove("show"), 2800);
}
// 遊戲畫面內的確認視窗（取代瀏覽器的 confirm）
function ask(msg) {
  return new Promise(res => {
    const d = $("gDlg");
    if (!d || !gameOpen()) { res(confirm(msg)); return; }
    d.innerHTML = `<div class="g-dlg-card"><p>${esc(msg).replace(/\n/g, "<br>")}</p><div class="g-dlg-act"><button type="button" class="btn btn-ghost btn-small" data-n>取消</button><button type="button" class="btn btn-primary btn-small" data-y>確定</button></div></div>`;
    d.classList.remove("hidden");
    const done = v => { d.classList.add("hidden"); d.innerHTML = ""; res(v); };
    d.querySelector("[data-y]").onclick = () => done(true); d.querySelector("[data-n]").onclick = () => done(false);
  });
}

// 分類是否可進入（規則與 app.js 相同：有 requiresApproval 欄位就照欄位；舊的視頻課程沒有欄位時預設需審核）
const needsApproval = c => c.requiresApproval !== undefined ? !!c.requiresApproval : c.type === "nutrition";
const allowed = c => admin || !needsApproval(c) || access[c.id] === "approved";

// 車位：依房子規格（houses.js 的 cars）：單層小洋房（12%）起有 2 個車位
const carCap = () => (HOUSE[sceneOf(rank)] || HOUSE[0]).cars || 1;
const parkedIds = () => state ? (state.equipped.cars || []).filter(id => CAR_BY[id] && state.owned.includes(id)).slice(0, carCap()) : [];

/* ═════════ 讀取／存檔 ═════════ */
export async function load(u, isAdm) {
    await flush();
  // 若上次存檔失敗（仍有未寫入的變更），保留記憶體中的進度，不被雲端舊資料覆蓋
  const keep = dirty && state && user && user.uid === u.uid ? state : null;
  user = u; admin = isAdm;
  const [s, r, rw, rq, cs, ac] = await Promise.all([
    getDoc(doc(db, "users", u.uid, "game", "state")),
    getDoc(doc(db, "memberRanks", u.uid)).catch(() => null),
    getDocs(collection(db, "gameRewards")).catch(() => null),
    getDocs(query(collection(db, "rewardRequests"), where("uid", "==", u.uid))).catch(() => null),
    getDocs(collection(db, "categories")).catch(() => null),
    getDocs(query(collection(db, "categoryAccess"), where("uid", "==", u.uid))).catch(() => null)
  ]);
  const d = defaults(), sv = s.exists() ? s.data() : {};
  const garden = {}; Object.entries(sv.garden || {}).forEach(([k, v]) => { if (v && PLANT_BY[v.p]) garden[k] = { p: v.p, w: Math.max(0, v.w | 0) }; });
  state = {
    ...d, ...sv, equipped: { ...d.equipped, ...(sv.equipped || {}) }, owned: [...new Set([...d.owned, ...(sv.owned || [])])],
    lessonAwarded: sv.lessonAwarded || {}, noteAwarded: sv.noteAwarded || {}, day: sv.day || d.day,
    garden, deco: Math.max(0, Math.min(DECO_MAX, sv.deco | 0)), decoUsed: sv.decoUsed || {}, water: typeof sv.water === "number" ? sv.water : WATER_MAX, waterAt: typeof sv.waterAt === "number" ? sv.waterAt : Date.now(),
    fishCnt: Math.max(0, sv.fishCnt | 0),
    fishSp: { anchovy: Math.max(0, sv.fishSp?.anchovy | 0), sardine: Math.max(0, sv.fishSp?.sardine | 0), mackerel: Math.max(0, sv.fishSp?.mackerel | 0) },
    fishOil: Math.max(0, sv.fishOil | 0)
  };
  state.equipped.cars = Array.isArray(state.equipped.cars) ? state.equipped.cars.filter(id => CAR_BY[id]) : ["car_bike"];
    if (keep) state = keep;
  rank = Math.max(0, Math.min(RANKS.length - 1, (r?.exists() ? r.data().rank : 0) | 0));
  rewards = rw ? rw.docs.map(x => ({ id: x.id, ...x.data() })).filter(x => x.active !== false).sort((a, b) => (a.cost || 0) - (b.cost || 0)) : [];
  myReqs = rq ? rq.docs.map(x => ({ id: x.id, ...x.data() })).sort((a, b) => secs(b.requestedAt) - secs(a.requestedAt)) : [];
  cats = cs ? cs.docs.map(x => ({ id: x.id, ...x.data() })).filter(x => x.type === "mp3" || x.type === "nutrition").sort((a, b) => sortKey(a) - sortKey(b)) : [];
  access = {}; ac?.forEach(x => { const v = x.data(); if (v.categoryId) access[v.categoryId] = v.status; });
  await loadAds();
  await loadFruityAds();
  await loadFishAds();
  await loadSportAds();
  await loadDaily();
  await loadFollow();
  syncClock(); await loadCinema(); await loadCinemaWatch(); await loadMusic();
  ensureDay(); pickDaily(); checkDaily(false); dailyLogin(); rankBonus(); fqClaim();
  if (dirty) schedule();
  paintHud(); if (gameOpen()) paintPanel();
  world?.refresh();
}
const schedule = () => { clearTimeout(saveT); saveT = setTimeout(flush, 1500); };
export async function flush() {
  clearTimeout(saveT);
  if (!state || !dirty || !user) return;
  const { coins, totalEarned, ...rest } = state, p = pend;
  pend = { coins: 0, earn: 0 }; dirty = false;
  try { await setDoc(doc(db, "users", user.uid, "game", "state"), { ...rest, coins: increment(p.coins), totalEarned: increment(p.earn), updatedAt: serverTimestamp() }, { merge: true }); }
  catch (e) { console.error("遊戲存檔失敗", e); pend.coins += p.coins; pend.earn += p.earn; dirty = true; toast("⚠ 遊戲存檔失敗：" + (e.code || e.message)); }
}

/* ═════════ 跟進網站任務（併入「每日任務」；自動同步，學員不用另外登入）═════════
   ・只有管理員在後台「跟進網站學員名單」加入 Email 的學員才看得到（followMembers/{小寫Email}）。
   ・跟進網站會把今日數據寫到它自己專案的 questSync/{小寫Email}；遊戲用「第二個 Firebase App（不登入）」即時監聽這一份，
     所以學員不需要連結或登入，也沒辦法靠「不連結」逃避任務。今天沒開過跟進網站＝沒有數據＝任務未完成。 */
const FOLLOW_CFG = { apiKey: "AIzaSyAj2yhiiVg07faOhPVNYIrnzmXobrm8_xo", authDomain: "follow-2041f.firebaseapp.com", projectId: "follow-2041f", appId: "1:577807614922:web:a067e166e19baae7ae0533", messagingSenderId: "577807614922" };
const FQ_COIN = 500;
let fDb = null, fqUnsub = null, fqKey = "", fqData = null, fqState = "init";   // init / off(不在名單) / sync(同步中) / none(今天還沒有數據) / ok
const fqVisible = () => ["sync", "none", "ok"].includes(fqState);              // 在名單內（才顯示任何跟進相關提示）
const emailKey = e => String(e || "").trim().toLowerCase();
const fqDb = () => fDb || (fDb = getFirestore(initializeApp(FOLLOW_CFG, "follow")));
function fqStop() { try { fqUnsub?.(); } catch (_) { /* 忽略 */ } fqUnsub = null; fqKey = ""; }
async function fqEnrolled() {
  if (!user?.email) return false;
  try { return (await getDoc(doc(db, "followMembers", emailKey(user.email)))).exists(); }
  catch (e) { console.warn("讀取跟進名單失敗（Rules 可能尚未更新）", e.code || e.message); return false; }
}
async function loadFollow() {
  if (!(await fqEnrolled())) { fqStop(); fqData = null; fqState = "off"; return; }   // 不在名單：完全不顯示、也不連跟進專案
  const k = emailKey(user.email);
  if (fqUnsub && fqKey === k) return;                                                 // 已在監聽
  fqStop(); fqKey = k; fqData = null; fqState = "sync";
  try {
    fqUnsub = onSnapshot(doc(fqDb(), "questSync", k), snap => {
      fqData = snap.exists() ? snap.data() : null; fqState = fqData ? "ok" : "none";
      fqClaim(); if (gameOpen() && (tab === "daily" || tab === "task" || tab === "style")) paintPanel();
    }, e => { fqData = null; fqState = "none"; console.warn("跟進任務同步失敗（跟進專案 Rules 可能尚未更新）", e.code || e.message); });
  } catch (e) { fqState = "none"; console.warn("跟進任務同步失敗", e.code || e.message); }
}
function fqTasks() {
  if (fqState !== "ok" || !fqData) return null;
  const live = fqData.d === today(), base = live ? (fqData.base | 0) : 0, over = live ? (fqData.over | 0) : 0, tgt = base <= 5 ? 0 : Math.floor(base / 2);
  return [
    { id: "over", title: base <= 5 ? "逾期事項全部歸零" : `逾期事項減半（降到 ${tgt} 項以下）`, sub: live ? `今日起始 ${base} 項 → 目前 ${over} 項` : "今天還沒開啟跟進網站", done: live && over <= tgt, free: live && base === 0 },
    { id: "fu", title: "跟進 5 位顧客", sub: `今天 ${live ? fqData.fu | 0 : 0} / 5 位`, done: live && (fqData.fu | 0) >= 5 },
    { id: "opp", title: "邀約 1 位 Opp", sub: `今天 ${live ? fqData.opp | 0 : 0} / 1 位`, done: live && (fqData.opp | 0) >= 1 }
  ];
}
function fqClaim() {
  const T = fqTasks(); if (!state || !T) return;
  const t = today(); if (!state.fq || state.fq.d !== t) { state.fq = { d: t, done: {} }; dirty = true; }
  T.forEach(k => {
    if (!k.done || state.fq.done[k.id]) return;
    state.fq.done[k.id] = true; dirty = true; schedule();
    if (!k.free) award(FQ_COIN, `跟進任務：${k.title}`);
  });
  if (T.every(k => k.done) && !state.owned.includes("wing_glow")) {
    state.owned.push("wing_glow"); state.equipped.wings = "wing_glow"; dirty = true; schedule();
    setTimeout(() => note("✨ 全部跟進任務完成！獲得「發光的翅膀」"), 2900); world?.refresh();
  }
}
async function refreshFollow() { if (!state) return; await loadFollow(); fqClaim(); if (gameOpen() && (tab === "daily" || tab === "task" || tab === "style")) paintPanel(); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshFollow(); });
setInterval(() => { if (state && !document.hidden && fqState === "ok") fqClaim(); }, 60000);   // 跨日或久放後補檢查

/* ═════════ 賺 coin ═════════ */
function award(n, why) {
  if (!state || n <= 0) return;
  ensureDay(); state.day.earned = (state.day.earned | 0) + n;      // 今天賺到的 coin（每日任務的 coin 目標用）
  state.coins += n; state.totalEarned += n; pend.coins += n; pend.earn += n; dirty = true; schedule();
  note(`+${n} coin　${why}`); popup(n); paintHud();
}
function dailyLogin() {
  const d = today(); if (state.lastLogin === d) return;
  state.streak = state.lastLogin === dstr(new Date(Date.now() - 864e5)) ? (state.streak || 0) + 1 : 1;
  state.lastLogin = d; dirty = true;
  award(10 + Math.min(state.streak - 1, 6) * 5, `每日登入（連續 ${state.streak} 天）`);
}
function rankBonus() {
  if (rank <= (state.rankClaimed || 0)) return;
  let sum = 0; for (let r = (state.rankClaimed || 0) + 1; r <= rank; r++) sum += 100 * r;
  state.rankClaimed = rank; dirty = true;
  award(sum, `晉升「${RANKS[rank]}」！房子升級為「${SCENES[sceneOf(rank)].name}」`);
}
export function onLessonComplete(id) {
  if (!state || !id) return;
  progDone[id] = true; checkDaily(true);
  decoCheck(id);
  if (state.lessonAwarded[id]) return;
  state.lessonAwarded[id] = true; ensureDay(); state.day.lessons++; dirty = true;
  award(50, "完成學習單元");
}
export function onNote(id, content) {
  if (!state || !id) return;
  const txt = String(content || "").trim();
  noteLen[id] = Array.from(txt.replace(/\s/g, "")).length;                              // 每日任務：記下這個單元的筆記字數
  if (!state.noteAwarded[id] && txt.length >= 10) {
    state.noteAwarded[id] = true; ensureDay(); state.day.notes++; dirty = true;
    award(5, "寫下學習筆記");
  }
  checkDaily(true); if (gameOpen() && tab === "daily") paintPanel();
}
function pickleReward(kind) {
  if (!state) return 0; ensureDay();
  const n = Math.min(kind === "pvp" ? 30 : 15, 100 - (state.day.pkCoins | 0));
  if (n <= 0) return 0;
  state.day.pkCoins = (state.day.pkCoins | 0) + n; dirty = true; award(n, "匹克球獲勝"); return n;
}

// 每播放 60 秒 +1 coin，每天最多 30
export function listenTick() {
  if (!state) return;
  const now = Date.now(), dt = lastTick ? (now - lastTick) / 1000 : 0; lastTick = now;
  if (dt <= 0 || dt > 2) return;
  acc += dt;
  if (acc < 60) return;
  ensureDay();
  const n = Math.min(Math.floor(acc / 60), 30 - state.day.listenCoins); acc = acc % 60;
  if (n <= 0) return;
  state.day.listenCoins += n; dirty = true;
  award(n, "專心收聽");
}

/* ═════════ 皇家電影院：場次存在 Firestore cinemaShows，時間用「伺服器校正過的時間」，大家同步 ═════════
   ・場次：{ title, src("yt:影片ID" 或 https 直連網址), start(毫秒), dur(分鐘，0＝不指定) }
   ・提供給 town.js → cinema.js：{ shows(), now(), reload(), watched(), saveWatch() }
   ・校正時間：讀取自己網站回應標頭的 Date，算出本機時鐘與伺服器的差，避免每個人手機時間不同造成不同步。
   ・【新】觀看紀錄：users/{uid}/cinemaWatch/{場次ID} = { watched:"起-迄,...", dur }，由 cinema.js 在學員坐著看 YouTube 時寫入；
     管理員把場次「加入課程分類」後，app.js 會用 cinemaWatches() 把這些區間併進課程進度。 */
async function syncClock() {
  try {
    const t0 = Date.now(), r = await fetch(location.href.split("#")[0], { method: "HEAD", cache: "no-store" }), t1 = Date.now();
    const sv = Date.parse(r.headers.get("date") || "");
    if (sv) { const off = sv + (t1 - t0) / 2 - t1; clockOff = Math.abs(off) < 12 * 3600e3 ? off : 0; }
  } catch (_) { /* 取不到就用本機時間 */ }
}
async function loadCinema() {
  try {
    const s = await getDocs(collection(db, "cinemaShows"));
    const arr = s.docs.map(d => { const v = d.data(); return { id: d.id, title: String(v.title || ""), src: String(v.src || ""), start: Number(v.start), dur: Number(v.dur) || 0 }; })
      .filter(x => x.src && x.start > 0).sort((a, b) => a.start - b.start).slice(-200);
    const sig = JSON.stringify(arr); if (sig !== cinSig) { cinSig = sig; cinShows = arr; }
  } catch (e) { console.warn("讀取電影院場次失敗（Firestore Rules 可能尚未更新）", e.code || e.message); }
}
async function loadCinemaWatch() {
  cinWatch = {}; if (!user) return;
  try {
    const s = await getDocs(collection(db, "users", user.uid, "cinemaWatch"));
    s.forEach(d => { const v = d.data(); cinWatch[d.id] = { watched: String(v.watched || ""), dur: Number(v.dur) || 0 }; });
  } catch (e) { console.warn("讀取電影院觀看紀錄失敗（Firestore Rules 可能尚未更新）", e.code || e.message); }
}
function saveCinemaWatch(id, watched, dur) {
  if (!user || !id) return;
  cinWatch[id] = { watched, dur };
  setDoc(doc(db, "users", user.uid, "cinemaWatch", id), { watched, dur, updatedAt: serverTimestamp() }).catch(e => console.warn("電影院觀看紀錄儲存失敗", e.code || e.message));
}
export const cinemaWatches = () => cinWatch;   // app.js 用：把電影院進度帶進課程
const cinemaApi = { shows: () => cinShows, now: () => Date.now() + clockOff, reload: loadCinema, watched: id => cinWatch[id]?.watched || "", saveWatch: saveCinemaWatch };

/* ═════════ 場館音樂：曲目存在 Firestore townMusic（zone＝場館），由 town.js → music.js 自動循環播放 ═════════
   ・曲目：{ zone, title, src("yt:影片ID" 或 https 音檔網址), t(加入時間，決定順序) }
   ・提供給 town.js：{ tracks(), reload() }；內容沒變就不換陣列，音樂模組不會重複換歌。 */
async function loadMusic() {
  try {
    const s = await getDocs(collection(db, "townMusic"));
    const arr = s.docs.map(d => { const v = d.data(); return { id: d.id, zone: String(v.zone || ""), title: String(v.title || ""), src: String(v.src || ""), t: Number(v.t) || 0 }; })
      .filter(x => x.src && MUSIC_ZONE_KEYS.includes(x.zone)).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)).slice(-200);
    const sig = JSON.stringify(arr); if (sig !== musicSig) { musicSig = sig; musicTracks = arr; }
  } catch (e) { console.warn("讀取場館音樂失敗（Firestore Rules 可能尚未更新）", e.code || e.message); }
}
const musicApi = { tracks: () => musicTracks, reload: loadMusic };

/* ═════════ 每日任務（社區任務官 NPC 與「每日任務」選單共用）═════════
   ・後台勾選「任務池」（lessons.dailyTask＝true；categories.dailyCount＝該分類任務池數量，讓學員知道有沒有設定）。
   ・每天自動輪流挑 DAILY_N 個給學員；已 100% 完成的單元不會挑到；挑出的 id 存在 state.day.dq，當天不再變。
   ・單元「學完 ＋ 筆記超過 NOTE_MIN 字」才算完成；全部完成 → state.day.dqAll＝true → 當天遊戲無限玩。
   ・舊筆記字數夠也算（讀取時會讀取所有筆記）。
   ・跟進網站任務（名單內學員）也列在每日任務裡，每項 500 coin；「遊戲無限玩」仍只看學習任務。 */
const noteOk = id => (noteLen[id] | 0) > NOTE_MIN;
const taskDone = id => !!progDone[id] && noteOk(id);
const catName = id => cats.find(c => c.id === id)?.name || "未分類";
async function loadDaily() {
  dqPool = []; dqLoaded = false;
  if (!user) return;
  try {
    const [pr, nt] = await Promise.all([
      getDocs(collection(db, "users", user.uid, "progress")).catch(() => null),
      getDocs(collection(db, "users", user.uid, "notes")).catch(() => null)
    ]);
    progDone = {}; pr?.forEach(d => { const v = d.data(); if (v.completed || (v.percent | 0) >= 100) progDone[d.id] = true; });
    noteLen = {}; nt?.forEach(d => { const v = d.data(), id = v.lessonId || d.id, n = Array.from(String(v.content || "").replace(/\s/g, "")).length; noteLen[id] = Math.max(noteLen[id] | 0, n); });
    const ok = cats.filter(c => allowed(c) && (admin || (c.dailyCount | 0) > 0));
    const snaps = await Promise.all(ok.map(c => getDocs(query(collection(db, "lessons"), where("categoryId", "==", c.id), where("dailyTask", "==", true))).catch(e => { console.warn("讀取任務池失敗", c.id, e.code); return null; })));
    snaps.forEach(s => s && s.docs.forEach(d => dqPool.push({ id: d.id, ...d.data() })));
    const ci = id => cats.findIndex(c => c.id === id);
    dqPool.sort((a, b) => (ci(a.categoryId) - ci(b.categoryId)) || (sortKey(a) - sortKey(b)));
    dqLoaded = true;
  } catch (e) { console.warn("讀取每日任務失敗", e.code || e.message); }
}
// 今天的任務：從任務池（排除已 100% 完成的單元）依日期輪流挑 DAILY_N 個
function pickDaily() {
  if (!state || !dqLoaded) return; ensureDay();
  const dd = state.day; if (Array.isArray(dd.dq) && dd.dq.length) return;
  const cand = dqPool.filter(l => !progDone[l.id]); if (!cand.length) return;
  const dn = Math.floor(Date.parse(today() + "T00:00:00Z") / 864e5), n = Math.min(DAILY_N, cand.length), st = (dn * DAILY_N) % cand.length;
  dd.dq = Array.from({ length: n }, (_, i) => cand[(st + i) % cand.length].id); dirty = true; schedule();
}
// 全部完成？→ 解鎖今天各項遊戲無限玩
function checkDaily(announce) {
  if (!state) return; ensureDay(); const dd = state.day; if (dd.dqAll) return;
  const ids = (dd.dq || []).filter(id => dqPool.some(l => l.id === id)); if (!ids.length) return;
  if (ids.every(taskDone)) { dd.dqAll = true; dirty = true; schedule(); if (announce) note("🎉 今日學習任務完成！今天每項遊戲都能無限玩"); }
}
// 給 NPC 與選單用的今日狀態（fq＝跟進網站任務；state 不是 ok 時 NPC 不會顯示任何跟進內容）
export function daily() {
  const name = user?.displayName || "學員";
  if (!state) return { name, tasks: [], allDone: false, reason: "off", earned: 0, goal: DAILY_GOAL, decoLv: 0, decoMax: DECO_MAX, decoNext: "", nextRank: "", fq: { state: "init", wings: false, tasks: [] } };
  ensureDay(); if (!(state.day.dq || []).length) pickDaily();
  const dd = state.day;
  const tasks = (dd.dq || []).map(id => dqPool.find(l => l.id === id)).filter(Boolean).map(l => ({ id: l.id, title: l.title, cat: catName(l.categoryId), done: taskDone(l.id) }));
  const reason = tasks.length ? "" : !cats.some(c => (c.dailyCount | 0) > 0) ? "none" : dqPool.length ? "done" : "off";
  const lv = state.deco | 0;
  return { name, tasks, allDone: tasks.length > 0 && (!!dd.dqAll || tasks.every(t => t.done)), reason, earned: dd.earned | 0, goal: DAILY_GOAL, decoLv: lv, decoMax: DECO_MAX, decoNext: DECOS[lv] || "", nextRank: RANKS[rank + 1] || "",
    fq: { state: fqState, wings: !!state.owned.includes("wing_glow"), tasks: (fqTasks() || []).map(k => ({ id: k.id, title: k.title, sub: k.sub, done: k.done })) } };
}
// 從 NPC 直接前往某個任務單元：切到該專區、點開分類、點開單元（沿用裝潢廣告的做法）
function goTask(id) {
  const l = dqPool.find(x => x.id === id), c = l && cats.find(x => x.id === l.categoryId); if (!c) return;
  openCat(c.id);
  if (allowed(c)) document.querySelector(`#view-${c.type} [data-open="${CSS.escape(l.id)}"]`)?.click();
}
function paintDaily() {
  const d = daily(), pct = Math.min(100, Math.round(d.earned / Math.max(1, d.goal) * 100));
  const row = (ok, t, s, btn = "") => `<div class="g-task${ok ? " ok" : ""}"><span>${ok ? "✓" : "○"}</span><div><b>${t}</b><small>${s}</small></div>${btn}</div>`;
  const tasks = d.tasks.length ? d.tasks.map(t => row(t.done, `《${esc(t.title)}》`, `${esc(t.cat)}｜單元 ${progDone[t.id] ? "✓ 已學完" : "○ 尚未學完"}｜筆記 ${noteOk(t.id) ? "✓" : "○"} ${noteLen[t.id] | 0} 字（需超過 ${NOTE_MIN} 字）`, t.done ? "" : `<button class="btn btn-primary btn-small" data-gotask="${esc(t.id)}" style="margin-left:auto;flex-shrink:0">前往</button>`)).join("")
    : `<div class="empty-state">${d.reason === "none" ? "管理員還沒有設定每日學習任務。" : d.reason === "off" ? "任務在需要審核的分類裡，取得進入權限後才看得到。" : "指定的學習單元你都已學完，今天沒有新任務，太厲害了！"}</div>`;
  // 跟進網站任務（只有名單內的學員看得到）
  let fqHtml = "";
  if (fqVisible()) {
    const T = fqTasks(), got = state.fq?.d === today() ? state.fq.done || {} : {}, wing = state.owned.includes("wing_glow");
    fqHtml = `<p class="eyebrow" style="margin:14px 0 6px">📞 跟進網站任務（每項 ${FQ_COIN} coin・無上限）</p><div class="g-tasks">`
      + (T ? T.map(k => row(k.done, esc(k.title), `${esc(k.sub)}｜${k.free ? "今天沒有逾期，免做" : got[k.id] ? "已領 " + FQ_COIN + " coin" : "+" + FQ_COIN + " coin"}`)).join("")
        : `<div class="empty-state">${fqState === "sync" ? "同步中…" : "跟進網站今天還沒有你的資料。到跟進網站處理事項後會自動同步，不需要另外登入。"}</div>`)
      + row(wing, "✨ 發光的翅膀", wing ? "已解鎖，到「造型商店 → 翅膀」穿戴" : "同一天完成全部三項跟進任務就永久解鎖") + `</div>`;
  }
  $("gBody").innerHTML = `<p class="form-hint">每天一次：完成「學習任務」${fqVisible() ? "、「跟進網站任務」" : ""}＋「賺 coin 擴建屋子」。學習任務要學完單元，並在該單元寫下超過 ${NOTE_MIN} 字的筆記才算完成。</p>
  <p class="eyebrow" style="margin:6px 0">📚 今日學習任務</p><div class="g-tasks">${tasks}</div>
  <div class="g-task${d.allDone ? " ok" : ""}"><span>${d.allDone ? "🎮" : "🔒"}</span><div><b>任務獎勵：每項遊戲今天無限玩</b><small>${d.allDone ? "已解鎖！遊戲庭、匹克球、投籃機今天沒有次數限制" : "完成全部學習任務就解鎖"}</small></div></div>
  ${fqHtml}
  <p class="eyebrow" style="margin:14px 0 6px">🏡 今日賺 coin・擴建屋子</p>
  <div class="g-tasks">${row(d.earned >= d.goal, `今天已賺 ${d.earned} / ${d.goal} coin`, `<span class="progress-track" style="display:block;margin-top:6px"><i style="width:${pct}%"></i></span>`)}
  ${row(d.decoLv >= d.decoMax, `房子外觀裝潢 ${d.decoLv}/${d.decoMax}`, d.decoLv >= d.decoMax ? "已全部完成" : `下一個：${esc(d.decoNext)}（到「房子裝潢」看廣告升級）`)}
  ${row(false, "賺 coin 的方法", "收成花園、湖邊釣魚賣魚、玩遊戲庭、打匹克球、完成學習單元")}</div>`;
  $("gBody").querySelectorAll("[data-gotask]").forEach(b => b.onclick = () => goTask(b.dataset.gotask));
}

/* ═════════ 花園：水桶、種植、澆水、收成 ═════════ */
const curWater = () => state ? Math.min(WATER_MAX, (state.water ?? WATER_MAX) + Math.max(0, Date.now() - (state.waterAt || Date.now())) / DROP_MS) : 0;
const fmtWait = ms => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} 小時 ${m % 60} 分` : `${m} 分鐘`; };
const gardenSnapshot = () => ({ plots: Array.from({ length: 18 }, (_, i) => state?.garden[i] || null), water: curWater() });
function paintWater() {
  const wxEl = $("gWx"); if (wxEl) { const t = weatherLabel(); if (wxEl.textContent !== t) wxEl.textContent = t; }
  const el = $("gWater"); if (!el || !state) return;
  const cur = curWater(), full = cur >= WATER_MAX - 0.001;
  el.textContent = `💧 ${Math.floor(cur)}/${WATER_MAX}${full ? "" : "・滿桶約 " + fmtWait((WATER_MAX - cur) * DROP_MS)}`;
}
function waterPlot(i, amount) {
  const slot = state.garden[i]; if (!slot) return;
  const P = PLANT_BY[slot.p], cur = curWater(), have = Math.floor(cur), n = Math.min(amount, P.need - slot.w, have);
  if (P.need - slot.w <= 0) return;
  if (n <= 0) { note(`水桶空了，約 ${fmtWait((1 - (cur - Math.floor(cur))) * DROP_MS)} 後有下一滴水`); return; }
  state.water = cur - n; state.waterAt = Date.now(); slot.w += n; dirty = true; schedule();
  note(slot.w >= P.need ? `澆了 ${n} 滴，${P.name}成熟了！` : `澆了 ${n} 滴（${slot.w}/${P.need}）`);
  paintWater(); world?.refresh();
}
function harvest(i) {
  const slot = state.garden[i], P = slot && PLANT_BY[slot.p]; if (!P || slot.w < P.need) return;
  state.garden[i] = null; dirty = true; schedule();
  award(P.coin, `收成${P.name}`); world?.refresh();
}
function plantAt(i, id) {
  const P = PLANT_BY[id]; if (!P || state.garden[i] || i >= PLOT_COUNT[sceneOf(rank)]) return;
  if (P.minRank > rank) { note(`需要達成「${RANKS[P.minRank]}」獎銜才能種${P.name}`); return; }
  state.garden[i] = { p: id, w: 0 }; dirty = true; schedule(); closeSheet();
  note(`已種下${P.name}幼苗，需要澆 ${P.need} 滴水`); world?.refresh();
}
function closeSheet() { const sh = $("gSheet"); if (sh) { sh.classList.add("hidden"); sh.innerHTML = ""; } }
function openSheet(i) {
  const sh = $("gSheet"); if (!sh) return;
  const list = PLANTS.slice().sort((a, b) => a.kind.localeCompare(b.kind) * -1 || a.need - b.need);
  sh.innerHTML = `<div class="g-sheet-head"><b>花圃 ${i + 1}・選擇要種的植物</b><button type="button" data-x aria-label="關閉">×</button></div><div class="g-sheet-list">${list.map(P => {
    const lock = P.minRank > rank;
    return `<button type="button" class="g-plant${lock ? " locked" : ""}" data-p="${P.id}" ${lock ? "disabled" : ""}><canvas width="96" height="138" data-pv="${P.id}"></canvas><b>${esc(P.name)}</b><small>${lock ? "需「" + esc(RANKS[P.minRank]) + "」" : `💧 ${P.need} 滴 → ${P.coin} coin`}</small></button>`;
  }).join("")}</div>`;
  sh.classList.remove("hidden");
  sh.querySelector("[data-x]").onclick = closeSheet;
  sh.querySelectorAll("canvas[data-pv]").forEach(cv => { const g = cv.getContext("2d"); g.scale(3, 3); drawPlant(g, PLANT_BY[cv.dataset.pv], 4, 0); });
  sh.querySelectorAll("[data-p]").forEach(b => b.onclick = () => plantAt(i, b.dataset.p));
}

/* ═════════ 畫面（所有操作都在遊戲畫面內）═════════ */
const rect = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
function paintHud() {
  if (!state || !$("gCoins")) return;
  $("gCoins").textContent = state.coins.toLocaleString();
  const nxt = RANKS[rank + 1];
  if ($("gRank")) $("gRank").textContent = RANKS[rank];
  if ($("gStreak")) $("gStreak").textContent = state.streak ? `連續 ${state.streak} 天` : "";
  if ($("gRankBar")) $("gRankBar").style.width = Math.round(rank / (RANKS.length - 1) * 100) + "%";
  if ($("gNext")) $("gNext").textContent = `房子：${SCENES[sceneOf(rank)].name}｜` + (nxt ? `下一個獎銜：${nxt}` : "已達最高獎銜");
}
function popup(n) {
  const st = $("gView"); if (!st || !gameOpen()) return;
  const s = document.createElement("span"); s.className = "coin-pop"; s.textContent = "+" + n; st.appendChild(s); setTimeout(() => s.remove(), 1400);
}
// 直式舞台：HUD、旋轉鈕、選單、互動提示、確認視窗、提示訊息、轉場淡入淡出，全部放在畫面容器內
// 左上角 HUD 只顯示：coin 金額＋所在位置（獎銜、連續天數、天氣、水桶都隱藏；元素保留但不顯示，程式其他地方才不會出錯）
function ensureStage() {
  const st = document.querySelector("#view-game .game-stage"); if (!st || $("gView")) return;
  st.innerHTML = `<div class="g-view" id="gView">
<canvas id="gCanvas" width="432" height="720"></canvas>
<div id="gTags" class="g-tags"></div>
<div class="g-hud"><span class="coin-pill"><i class="coin-dot"></i><b id="gCoins">0</b></span><span class="rank-pill" id="gRank" style="display:none!important">—</span><span class="streak-pill" id="gStreak" style="display:none!important"></span><div id="gWhere" class="g-where"></div><div id="gWx" class="g-water" style="display:none!important"></div><div id="gWater" class="g-water" style="display:none!important"></div></div>
<div class="g-rot"><button type="button" data-rot="-1" aria-label="向左轉">⟲</button><button type="button" id="gCompass" aria-label="回到預設視角"><i>▲</i></button><button type="button" data-rot="1" aria-label="向右轉">⟳</button></div>
<button type="button" class="g-menubtn" id="gMenuBtn">☰ 選單</button>
<button type="button" class="g-music hidden" id="gMusic" aria-label="音樂">🔊</button>
<div id="gPrompt" class="g-prompt hidden"></div>
<div class="g-goto"><button type="button" data-go="town">🏘 住宅區</button><button type="button" data-go="npc">📋 任務官</button><button type="button" data-go="house">🏠 我的家</button><button type="button" data-go="garden">🌷 花園</button><button type="button" data-go="meeting">🏛 會議室</button><button type="button" data-go="lake">🎣 湖畔</button><button type="button" data-go="court">🏓 球場</button><button type="button" data-go="cinema">🎬 電影院</button><button type="button" data-go="fruity">🍉 遊戲庭</button><button type="button" data-go="snake">🐍 貪吃蛇</button><button type="button" data-go="hoops">🏀 投籃機</button><button type="button" data-go="mountain">⛰ 登山</button><button type="button" data-go="car">🚗 我的車</button></div>
<div id="gSheet" class="g-sheet hidden"></div>
<div id="gMenu" class="g-menu hidden"><div class="g-menu-head"><b>🏡 我的家園</b><button type="button" id="gMenuX" aria-label="關閉選單">×</button></div><div class="g-menu-body"><div id="gPanel"></div><div class="game-rank"><div class="bar"><i id="gRankBar"></i></div><span id="gNext"></span></div></div></div>
<div id="gDlg" class="g-dlg hidden"></div>
<div id="gToast" class="g-toast"></div>
<div id="gFade" class="g-fade"></div>
</div><p class="g-hint">點地面走路・點發亮的物品互動・拖曳旋轉視角・雙指縮放・走進房子／會議室會切換成室內畫面</p>`;
  $("gMenuBtn").onclick = () => openMenu();
  $("gMenuX").onclick = closeMenu;
}
// NPC 的「跟進任務」按鈕會傳 "follow"：跟進任務已併入每日任務，所以直接開「每日任務」分頁
const openMenu = t => { if (t) tab = t === "follow" ? "daily" : t; closeSheet(); const m = $("gMenu"); if (!m) return; m.classList.remove("hidden"); paintPanel(); };
const closeMenu = () => $("gMenu")?.classList.add("hidden");
// 點物品上的「進入學習」：切到該專區並點開分類（沿用 app.js 原本的申請／進入流程）
function openCat(id) {
  const c = cats.find(x => x.id === id); if (!c) return;
  closeMenu();
  document.querySelector(`.nav-item[data-view="${c.type}"]`)?.click();
  const card = [...document.querySelectorAll(`#view-${c.type} [data-category]`)].find(el => el.dataset.category === id);
  card?.click();
}
const openView = v => { closeMenu(); document.querySelector(`.nav-item[data-view="${v}"]`)?.click(); };
// 點停車位上的車：在遊戲畫面內打開「車庫」
const openGarage = () => openMenu("car");
const openHome = () => {
  const sh = $("gSheet"); if (!sh) return;
  sh.innerHTML = `<div class="g-sheet-head"><b>🏠 我的家・學習分類</b><button type="button" data-x aria-label="關閉">×</button></div><div class="g-sheet-list">${cats.map(c => `<button type="button" class="g-plant" data-c="${esc(c.id)}"><b>${esc(c.name)}</b><small>${allowed(c) ? (c.type === "nutrition" ? "視頻課程" : "MP3 聆聽學習") : "🔒 需申請進入"}</small></button>`).join("") || "<div class='empty-state'>尚未建立分類。</div>"}</div>`;
  sh.classList.remove("hidden");
  sh.querySelector("[data-x]").onclick = closeSheet;
  sh.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { closeSheet(); openCat(b.dataset.c); });
};

function startLoop() {
  const c = $("gCanvas"); if (!c || !state) return;
  if (!world || worldCanvas !== c) {
    world?.destroy(); worldCanvas = c;
    const base = { canvas: c, rootEl: $("gView"), tagsEl: $("gTags"), whereEl: $("gWhere"), promptEl: $("gPrompt"), fadeEl: $("gFade"), esc,
      theme: () => { const lv = sceneOf(rank); return { ...SCENES[lv], lv, tier: lv, rank }; },
      look: () => look(state.equipped), deco: () => state.deco | 0, cats: () => cats, allowed, openCat, openView };
    if (zone === "town") {
          fishLoad(); selfHouse(); startPresence();
    world = createTown({ ...base, db, admin, scenes: SCENES, uid: user.uid, myName: user.displayName || "我", houses: houseList, houseVer: () => houseVer + ":" + sceneOf(rank) + ":" + (state.deco | 0) + ":" + parkedIds().join(","), others: othersNow, report, spawn: spawnAt,
      garden: gardenSnapshot, plant: openSheet, waterPlot, harvest, openGarage, openHome, openMenu: t => openMenu(t),
      note, fishFight, fishAbort, fishFighting, fishCount: () => basket.length, fishValue, sellFish, openFish, award, fishBlocked, fishAd,
      fruity: { uid: user.uid, info: fruityInfo, start: fruityStart, watchAd: fruityWatchAd, reward: fruityReward, ask },
      npc: { daily, goTask, openMenu: t => openMenu(t), goPlace: k => go(k) },
      cinema: cinemaApi,
      hoops: { uid: user.uid, name: (user.displayName || "學員").slice(0, 12), db, now: () => Date.now() + clockOff, ask, info: hoopInfo, reward: hoopReward, gate: sportGate },
      music: musicApi,
      pickle: createPickle({ db, uid: user.uid, name: (user.displayName || "學員").slice(0, 12), note, reward: pickleReward, gate: sportGate }) });
    spawnAt = "";
    } else {
      stopPresence();
      world = createWorld({ ...base, cars: parkedIds, garden: gardenSnapshot, plant: openSheet, waterPlot, harvest, openGarage });
      if (spawnAt) { const s = spawnAt; spawnAt = ""; setTimeout(() => world?.goto(s), 400); }
    }
    $("gView").querySelectorAll("[data-go]").forEach(b => b.onclick = () => { closeSheet(); closeMenu(); go(b.dataset.go); });
  }
  clearInterval(waterT); waterT = setInterval(paintWater, 1000); paintWater();
  world.refresh(); world.start();
}
/* ═════════ 釣魚：魚簍（存在本機瀏覽器，賣出時才領 coin）═════════
   ・每釣 FISH_ADN（10）條魚，必須看一個「指定廣告」（後台指定的分類裡的課程，學完才算）才能繼續釣。
   ・同一個廣告課程一天只能用一次；指定分類裡的廣告今天都用完（或沒有設定／沒有課程）→ 不再限制，可以一直釣。
   ・每次釣到東西有 1/CHEST_ODDS 的機率是寶箱（不顯示機率給學員），開出 CHEST_MIN～CHEST_MAX coin；寶箱不算在 10 條魚裡。 */
const FISH = [{ name: "小鯽魚", col: "#ff8a5c", value: 3, w: 45 }, { name: "金鱸魚", col: "#e0a84a", value: 6, w: 28 }, { name: "藍鰭魚", col: "#6fa8a0", value: 10, w: 16 }, { name: "彩虹鱒", col: "#e58aa8", value: 16, w: 8 }, { name: "黃金鯉", col: "#ffd24a", value: 40, w: 3 }];
let basket = [];
const fishKey = () => "unfinished.fish." + (user?.uid || "");
const fishLoad = () => { try { const a = JSON.parse(localStorage.getItem(fishKey()) || "[]"); basket = Array.isArray(a) ? a.filter(f => f && typeof f.value === "number").slice(0, 500) : []; } catch (_) { basket = []; } };
const fishSave = () => { try { localStorage.setItem(fishKey(), JSON.stringify(basket)); } catch (_) { /* 忽略 */ } };
const fishValue = () => basket.reduce((a, f) => a + f.value, 0);
// 今天還能用的釣魚廣告數（分類還沒取得進入權限時算 1：要先申請進入才能看廣告）
function fishAdsLeft() {
  if (!state || !fsCat) return 0;
  if (!allowed(fsCat)) return 1;
  ensureDay(); const used = state.day.fsAdIds || [];
  return fsLessons.filter(l => !used.includes(l.id)).length;
}
// 目前是否被擋住：已釣滿 FISH_ADN 條、而且還有廣告可以看
const fishBlocked = () => !!state && (state.fishCnt | 0) >= FISH_ADN && fishAdsLeft() > 0;
async function loadFishAds() {
  fsCat = cats.find(c => c.fishAds) || null; fsLessons = [];
  if (!fsCat || !user || !allowed(fsCat)) return;
  try {
    const ls = await getDocs(query(collection(db, "lessons"), where("categoryId", "==", fsCat.id)));
    fsLessons = ls.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => sortKey(a) - sortKey(b));
  } catch (e) { console.warn("讀取釣魚廣告失敗", e.code || e.message); }
}
// 看廣告：完整學習指定分類裡一個今天還沒用過的課程
async function fishAd() {
  if (!fishBlocked()) return;
  if (!allowed(fsCat)) { openCat(fsCat.id); return; }   // 需審核的分類：沿用申請流程
  const used = state.day.fsAdIds || [], l = fsLessons.find(x => !used.includes(x.id)); if (!l) return;
  if (!await ask(`每釣 ${FISH_ADN} 條魚要看一次廣告才能繼續釣魚。\n看廣告＝完整學習《${l.title}》，學完（播放到結束）就能再釣 ${FISH_ADN} 條。\n現在開始？`)) return;
  openCat(fsCat.id);
  document.querySelector(`#view-${fsCat.type} [data-open="${CSS.escape(l.id)}"]`)?.click();
}
// 廣告看完（由 onLessonEnd 呼叫）：只有在「正被擋住」時才會用掉這個課程並重新計算
function fishAdEnd(id) {
  if (!state || !fsCat || !fsLessons.some(l => l.id === id)) return;
  ensureDay(); const d = state.day; d.fsAdIds = d.fsAdIds || [];
  if (d.fsAdIds.includes(id) || (state.fishCnt | 0) < FISH_ADN) return;
  d.fsAdIds.push(id); state.fishCnt = 0; dirty = true; schedule();
  toast(`📺 廣告看完了！可以再釣 ${FISH_ADN} 條魚`);
  if (gameOpen() && tab === "fish") paintPanel();
}
let fight = null;
const fishFighting = () => !!fight;
function fishAbort() { if (fight) { fight.abort(); fight = null; } }
// 魚上鉤後進入拉力條搏鬥；結果用 cb 回傳給 town.js
function fishFight(cb) {
  if (fishBlocked()) { fishAd(); cb(null); return; }
  const sp = pickSpecies();
  fight = createFight({ root: $("gView"), species: sp, onEnd: res => {
    fight = null;
    if (res.quit) { cb({ quit: true }); return; }
    if (!res.ok) { note(res.why === "snap" ? "💥 拉太用力，線斷了！" : res.why === "loose" ? "🐟 拉太輕，魚脫鉤了…" : "🐟 魚游走了…"); cb({ ok: false }); return; }
    cb({ ok: true, fish: landFish(sp) });
  } });
}
function landFish(sp) {
  // 寶箱：1/CHEST_ODDS（不顯示給學員）
  if (Math.random() < 1 / CHEST_ODDS) {
    const n = CHEST_MIN + Math.floor(Math.random() * (CHEST_MAX - CHEST_MIN + 1));
    award(n, "🎁 釣到寶箱！");
    return { name: "寶箱", col: "#ffd24a", chest: true, value: n };
  }
  if (sp.sp) { state.fishSp[sp.sp] = (state.fishSp[sp.sp] | 0) + 1; note(`釣到 ${sp.name}！（${state.fishSp[sp.sp]}/${SP_NEED}）`); }
  else { basket.push({ name: sp.name, col: sp.col, value: sp.value }); fishSave(); note(`釣到 ${sp.name}！魚簍 ${basket.length} 條`); }
  state.fishCnt = (state.fishCnt | 0) + 1; dirty = true; schedule();
  if (gameOpen() && tab === "fish") paintPanel();
  return sp;
}
function exchangeOil() {
  const sps = SPECIES.filter(s => s.sp);
  if (!sps.every(s => (state.fishSp[s.sp] | 0) >= SP_NEED)) { note(`鳀鱼、沙丁鱼、鲭鱼各要 ${SP_NEED} 只`); return; }
  sps.forEach(s => { state.fishSp[s.sp] -= SP_NEED; });
  state.fishOil = (state.fishOil | 0) + 1; dirty = true; schedule();
  note("🧴 兌換成功！獲得 1 瓶紐崔萊魚油"); paintPanel();
}
async function redeemOil() {
  if (!(state.fishOil | 0)) { note("你還沒有魚油"); return; }
  if (!await ask(`把 1 瓶紐崔萊魚油兌換成 ${OIL_COIN} coin？`)) return;
  if (!(state.fishOil | 0)) return;
  state.fishOil--; dirty = true; schedule(); award(OIL_COIN, "兌換紐崔萊魚油"); paintPanel();
}
function sellFish() { if (!basket.length) { note("魚簍是空的"); return; } const v = fishValue(), n = basket.length; basket = []; fishSave(); award(v, `賣出 ${n} 條魚`); if (tab === "fish") paintPanel(); }
const openFish = () => openMenu("fish");
function paintFish() {
  const by = {}; basket.forEach(f => { (by[f.name] ||= { f, n: 0 }).n++; });
  const lim = fsCat && fishAdsLeft() > 0 ? `<p class="form-hint">每釣 ${FISH_ADN} 條魚要看一次廣告才能繼續（目前 ${Math.min(state.fishCnt | 0, FISH_ADN)}/${FISH_ADN} 條）。</p>` : "";
  const sps = SPECIES.filter(s => s.sp), can = sps.every(s => (state.fishSp[s.sp] | 0) >= SP_NEED), oil = state.fishOil | 0;
  $("gBody").innerHTML = `<p class="form-hint">魚上鉤後要連點控制拉力：太用力線會斷，太輕魚會脫鉤。小魚可賣 coin；鳀鱼、沙丁鱼、鲭鱼（越來越難釣）各湊 ${SP_NEED} 只可兌換 1 瓶紐崔萊魚油，1 瓶魚油可換 ${OIL_COIN} coin。</p>${lim}
  ${Object.values(by).map(({ f, n }) => `<div class="member-row"><div><b>${esc(f.name)} × ${n}</b><small>每條 ${f.value} coin</small></div></div>`).join("") || "<div class='empty-state'>魚簍沒有小魚。</div>"}
  <button class="btn btn-primary" data-sell ${basket.length ? "" : "disabled"} style="margin:8px 0 14px">全部賣出 +${fishValue()} coin</button>
  <p class="eyebrow" style="margin:6px 0">🧴 紐崔萊魚油收集</p>
  ${sps.map(s => `<div class="member-row"><div><b>${esc(s.name)}　${Math.min(state.fishSp[s.sp] | 0, 99)} / ${SP_NEED}</b></div></div>`).join("")}
  <button class="btn btn-primary" data-oil ${can ? "" : "disabled"} style="margin-top:8px">用各 ${SP_NEED} 只兌換 1 瓶魚油</button>
  <div class="member-row" style="margin-top:10px"><div><b>魚油 × ${oil}</b><small>每瓶可換 ${OIL_COIN} coin</small></div></div>
  <button class="btn btn-primary" data-oilcoin ${oil ? "" : "disabled"}>魚油兌換 ${OIL_COIN} coin</button>`;
  $("gBody").querySelector("[data-sell]")?.addEventListener("click", sellFish);
  $("gBody").querySelector("[data-oil]")?.addEventListener("click", exchangeOil);
  $("gBody").querySelector("[data-oilcoin]")?.addEventListener("click", redeemOil);
}

/* ═════════ 住宅區：區域切換、在線玩家同步 ═════════ */
const PUSH_GAP = 1500, SEEN_MS = 35000;
let zone = "town", spawnAt = "", houseVer = 0, joinedAt = 0, presUnsub = null, presReady = Promise.resolve(), meRep = null, lastPush = 0, pushT = null;
const resMap = new Map(), onMap = new Map();
const lookKey = e => [e.breed, e.skin, e.hair, e.outfit, e.accessory, e.wings].join("|");
function selfHouse() {
  if (!user) return; const old = resMap.get(user.uid);
  resMap.set(user.uid, { uid: user.uid, name: user.displayName || "我", tier: sceneOf(rank), deco: state?.deco | 0, cars: parkedIds(), joined: old?.joined || joinedAt || (joinedAt = Date.now()) });
}
function ingest(id, d, live) {
  if (!d || typeof d.x !== "number") return;
  const me = id === user?.uid, prev = resMap.get(id);
  const cars = me ? parkedIds() : (Array.isArray(d.cars) ? d.cars.filter(c => CAR_BY[c]).slice(0, 2) : []);
  const nh = me ? { uid: id, name: user.displayName || "我", tier: sceneOf(rank), deco: state?.deco | 0, cars, joined: d.joined || prev?.joined || 0 }
    : { uid: id, name: d.name || "住戶", tier: sceneOf(d.tier | 0), deco: d.deco | 0, cars, joined: d.joined || 0 };
  if (!prev || prev.tier !== nh.tier || prev.deco !== nh.deco || prev.name !== nh.name || prev.joined !== nh.joined || (prev.cars || []).join() !== cars.join()) houseVer++;
  resMap.set(id, nh);
  if (me) return;
  const lk = d.look || {};
  onMap.set(id, { uid: id, name: nh.name, look: look(lk), key: lookKey(lk), x: d.x, y: d.y, tx: typeof d.tx === "number" ? d.tx : d.x, ty: typeof d.ty === "number" ? d.ty : d.y, yaw: d.yaw || 0, mode: d.mode || "idle", seat: d.seat | 0, cs: d.cs && typeof d.cs === "object" ? d.cs : null, t: d.t || 0, seen: live || Date.now() - (d.t || 0) < SEEN_MS ? Date.now() : 0 });
}
const houseList = () => { selfHouse(); return [...resMap.values()].sort((a, b) => (a.joined - b.joined) || (a.uid < b.uid ? -1 : 1)); };
const othersNow = () => { const now = Date.now(), a = []; onMap.forEach(p => { if (now - p.seen < SEEN_MS && p.mode !== "away") a.push(p); }); return a; };
function startPresence() {
  stopPresence();
  presReady = (async () => {
    try { const all = await getDocs(collection(db, "presence")); all.forEach(d => ingest(d.id, d.data(), false)); }
    catch (e) { console.warn("住宅區名單讀取失敗（Firestore Rules 可能尚未更新）", e.code || e.message); }
    selfHouse(); joinedAt = resMap.get(user.uid)?.joined || Date.now(); selfHouse(); houseVer++;
  })();
  try {
    let first = true;
    presUnsub = onSnapshot(query(collection(db, "presence"), where("t", ">", Date.now() - 60000)),
      snap => { snap.docChanges().forEach(c => { if (c.type !== "removed") ingest(c.doc.id, c.doc.data(), !first); }); first = false; },
      e => console.warn("在線玩家同步失敗", e.code || e.message));
  } catch (e) { console.warn(e); }
}
function stopPresence() { presUnsub?.(); presUnsub = null; clearTimeout(pushT); }
function report(s) { meRep = s; clearTimeout(pushT); pushT = setTimeout(pushPresence, Math.max(0, PUSH_GAP - (Date.now() - lastPush))); }
async function pushPresence() {
  if (!state || !user || !meRep) return;
  await presReady; lastPush = Date.now();
  const e = state.equipped, s = meRep, r1 = v => Math.round(v * 10) / 10;
  try {
    await setDoc(doc(db, "presence", user.uid), {
      name: (user.displayName || "住戶").slice(0, 40), tier: sceneOf(rank), deco: state.deco | 0, cars: parkedIds(), cs: s.cs && typeof s.cs === "object" ? s.cs : {},
      look: { breed: e.breed || "", skin: e.skin || "", hair: e.hair || "", outfit: e.outfit || "", accessory: e.accessory || "", wings: e.wings || "" },
      x: r1(s.x), y: r1(s.y), tx: r1(s.tx), ty: r1(s.ty), yaw: r1(s.yaw || 0), mode: s.mode, seat: s.seat | 0, t: Date.now(), joined: joinedAt || Date.now()
    });
  } catch (err) { console.warn("位置同步失敗（Firestore Rules 可能尚未更新）", err.code || err.message); }
}
function goAway() { if (!user || !meRep) return; meRep = { ...meRep, mode: "away" }; clearTimeout(pushT); pushPresence(); }
document.addEventListener("visibilitychange", () => { if (zone !== "town") return; if (document.hidden) goAway(); else world?.beat?.(); });
function setZone(z, spawn) {
  if (z === zone && world) { if (spawn) world.goto(spawn); return; }
  const fade = $("gFade"); fade?.classList.add("on");
  setTimeout(() => {
    if (zone === "town") { goAway(); stopPresence(); }
    zone = z; spawnAt = spawn || "";
    const old = $("gCanvas");
    if (old) { const nc = document.createElement("canvas"); nc.id = "gCanvas"; nc.width = 432; nc.height = 720; old.replaceWith(nc); }
    world?.destroy(); world = null; worldCanvas = null; closeSheet(); closeMenu();
    startLoop(); fade?.classList.remove("on");
  }, 260);
}
function go(k) {
  // 自己的家、花園、車庫已合併進住宅區，所有地點都在 town 世界裡
  const spot = k === "town" ? "house" : k;
  if (zone !== "town") { setZone("town", spot); return; }
  world.goto(spot);
}

export const goPlace = k => { if (state) setTimeout(() => { if (world) go(k); }, 80); };
export function render() {
  const st = document.querySelector("#view-game .game-stage"); if (!st) return;
  if (!state) { st.innerHTML = "<div class='empty-state' style='color:#b8c3d2'>遊戲資料尚未載入。請確認 Firestore Rules 已更新後，按右上角 ↻ 重新整理。</div>"; return; }
  ensureStage(); paintHud(); paintPanel(); startLoop();
}
function paintPanel() {
  const root = $("gPanel"); if (!root || !state) return;
  const tabs = [["daily", "每日任務"], ["style", "造型商店"], ["deco", "房子裝潢"], ["car", "車庫"], ["reward", "獎勵兌換"], ["fish", "魚簍"], ["task", "任務與獎銜"]];
  root.innerHTML = `<div class="g-tabs">${tabs.map(([k, n]) => `<button class="g-tab${tab === k ? " active" : ""}" data-gtab="${k}">${n}</button>`).join("")}</div><div id="gBody"></div>`;
  root.querySelectorAll("[data-gtab]").forEach(b => b.onclick = () => { tab = b.dataset.gtab; paintPanel(); });
  if (tab === "daily") paintDaily(); else if (tab === "style") paintStyle(); else if (tab === "deco") paintDeco(); else if (tab === "car") paintCars(); else if (tab === "reward") paintRewards(); else if (tab === "fish") paintFish(); else paintTasks();
}
/* ═════════ 房子外觀裝潢：看廣告＝學習指定分類內一個「沒學過、沒用過」的檔案 ═════════ */
async function loadAds() {
  adCat = cats.find(c => c.decoAds) || null; adLessons = []; doneMap = {};
  if (!adCat || !user) return;
  try {
    const [ls, pr] = await Promise.all([
      getDocs(query(collection(db, "lessons"), where("categoryId", "==", adCat.id))),
      getDocs(collection(db, "users", user.uid, "progress"))
    ]);
    adLessons = ls.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => sortKey(a) - sortKey(b));
    pr.forEach(d => { if (d.data().completed) doneMap[d.id] = true; });
  } catch (e) { console.warn("讀取裝潢廣告失敗", e.code || e.message); }
}
// 還能拿來當廣告的檔案：沒用來換過裝潢、也還沒學完過
const adAvail = () => adLessons.filter(l => !state.decoUsed[l.id] && !doneMap[l.id]);
function decoCheck(id) {
  if (!adLessons.some(l => l.id === id) || state.decoUsed[id] || state.deco >= DECO_MAX) return;
  state.decoUsed[id] = true; state.deco++; doneMap[id] = true; dirty = true; schedule();
  toast(`🏡 房子外觀升級：${DECOS[state.deco - 1]}！`);
  world?.refresh(); if (gameOpen()) paintPanel();
}
async function watchAd() {
  if (!adCat) return;
  if (!allowed(adCat)) { openCat(adCat.id); return; }   // 需審核的分類：沿用申請流程
  const l = adAvail()[0]; if (!l) return;
  if (!await ask(`看廣告＝完整學習《${l.title}》。\n學完（播放到結束）即可升級「${DECOS[state.deco]}」，這個檔案之後不會再出現。\n現在開始？`)) return;
  openCat(adCat.id);
  document.querySelector(`#view-${adCat.type} [data-open="${CSS.escape(l.id)}"]`)?.click();
}
function paintDeco() {
  const lv = state.deco | 0, left = adCat ? adAvail().length : 0, ok = adCat && allowed(adCat);
  let msg, btn = "";
  if (!adCat) msg = "管理員尚未指定「裝潢廣告分類」。";
  else if (lv >= DECO_MAX) msg = "房子外觀裝潢已全部完成！";
  else if (!ok) { msg = `「${esc(adCat.name)}」需要先取得進入權限，才能看廣告。`; btn = "申請進入分類"; }
  else if (!left) msg = "目前沒有新的廣告檔案（你都學過了），請等管理員新增。";
  else { msg = `目前還有 ${left} 個新檔案可以當廣告。`; btn = `看廣告升級：${esc(DECOS[lv])}`; }
  $("gBody").innerHTML = `<p class="form-hint">看一次「廣告」＝完整學習${adCat ? "「" + esc(adCat.name) + "」" : "指定分類"}裡一個你還沒學過的檔案。每個檔案只能換一次裝潢，不會重複學同一個。</p>
  <div class="g-ladder">${DECOS.map((n, i) => `<div class="g-rung${i === lv ? " now" : i < lv ? " past" : ""}"><span>${i < lv ? "★" : "☆"}</span><b>${esc(n)}</b><small>${i < lv ? "已裝潢" : i === lv ? "下一個" : "第 " + (i + 1) + " 次廣告"}</small></div>`).join("")}</div>
  <p class="form-hint" style="margin-top:12px">${msg}</p>${btn ? `<button class="btn btn-primary" data-ad>${btn}</button>` : ""}`;
  $("gBody").querySelector("[data-ad]")?.addEventListener("click", watchAd);
}

/* ═════════ 水果遊戲庭：每天 3 次免費，之後看廣告（指定分類的課程）才能再玩；完成每日學習任務＝今天無限玩 ═════════ */
const FR_FREE = 3;
async function loadFruityAds() {
  frCat = cats.find(c => c.fruityAds) || null; frLessons = [];
  if (!frCat || !user || !allowed(frCat)) return;
  try {
    const ls = await getDocs(query(collection(db, "lessons"), where("categoryId", "==", frCat.id)));
    frLessons = ls.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => sortKey(a) - sortKey(b));
  } catch (e) { console.warn("讀取遊戲廣告失敗", e.code || e.message); }
}
function fruityInfo() {
  if (!state) return { left: 0, free: FR_FREE, played: 0, ads: 0, adOk: false, adMsg: "資料尚未載入", unlimited: false };
  ensureDay(); const d = state.day, played = d.fyPlays | 0, ads = d.fyAds | 0, used = d.fyAdIds || [], unlimited = !!d.dqAll;
  let adOk = false, adMsg = "";
  if (!frCat) adMsg = "管理員尚未設定遊戲廣告分類";
  else if (!allowed(frCat)) { adOk = true; adMsg = `需先申請進入「${frCat.name}」才能看廣告`; }
  else if (frLessons.some(l => !used.includes(l.id))) adOk = true;
  else adMsg = "今天的廣告都看完了，明天再來吧";
  // 每日學習任務全部完成 → 今天無限玩（left 給很大的數字，不需要看廣告）
  return { left: unlimited ? 999 : Math.max(0, FR_FREE + ads - played), free: FR_FREE, played, ads, adOk, adMsg, unlimited };
}
function fruityStart() {
  const i = fruityInfo(); if (i.left <= 0) return false;
  state.day.fyPlays = i.played + 1; dirty = true; schedule(); return true;
}
async function fruityWatchAd() {
  const i = fruityInfo(); if (!frCat || !i.adOk) { note(i.adMsg || "目前沒有可看的廣告"); return false; }
  if (!allowed(frCat)) { openCat(frCat.id); return true; }
  const used = state.day.fyAdIds || [], l = frLessons.find(x => !used.includes(x.id)); if (!l) return false;
  if (!await ask(`看廣告＝完整學習《${l.title}》。\n學完（播放到結束）就能再玩一次水果遊戲。\n現在開始？`)) return false;
  openCat(frCat.id);
  document.querySelector(`#view-${frCat.type} [data-open="${CSS.escape(l.id)}"]`)?.click();
  return true;
}
// 由 app.js 在課程「播放到結束」時呼叫（不論之前有沒有學完過）：水果遊戲庭廣告、釣魚廣告、投籃機／匹克球廣告都在這裡處理
export function onLessonEnd(id) {
  if (!state || !id) return;
  fishAdEnd(id);
  sportAdEnd(id);
  if (!frCat || !frLessons.some(l => l.id === id)) return;
  ensureDay(); const d = state.day; d.fyAdIds = d.fyAdIds || [];
  if (d.fyAdIds.includes(id)) return;
  d.fyAdIds.push(id); d.fyAds = (d.fyAds | 0) + 1; dirty = true; schedule();
  toast("📺 廣告看完了！水果遊戲庭多 1 次機會");
}
// 獎勵：獲勝 +50、輸了依分數最多 +20，每天最多 150 coin（不想發就把數字改成 0）
function fruityReward(score, won) {
  ensureDay(); const d = state.day;
  let n = won ? 50 : Math.min(20, Math.floor(score / 200));
  n = Math.min(n, 150 - (d.fyCoins | 0)); if (n <= 0) return 0;
  d.fyCoins = (d.fyCoins | 0) + n; dirty = true; award(n, won ? "合成大西瓜！" : "水果遊戲獎勵"); return n;
}
/* ═════════ 投籃機：單人總分 ÷ 2 ＝ coin；PK 勝 HP_PK_COIN、平手各一半；每天合計上限 HP_DAY_CAP ═════════ */
function hoopInfo() {
  if (!state) return { cap: HP_DAY_CAP, left: 0, pkCoin: HP_PK_COIN, solo: 0, pk: 0, adOn: false };
  ensureDay();
  return { cap: HP_DAY_CAP, left: Math.max(0, HP_DAY_CAP - (state.day.hpCoins | 0)), pkCoin: HP_PK_COIN,
    solo: sportLeft("hoopSolo"), pk: sportLeft("hoopPk"), adOn: !!spCat && sportAdsLeft() > 0 && !state.day.dqAll };
}
function hoopReward(kind, total, id) {
  if (!state) return 0; ensureDay(); const d = state.day;
  if (kind !== "solo") {                                   // PK 用開賽時間當編號，同一場只領一次
    d.hpIds = d.hpIds || []; const key = String(id);
    if (d.hpIds.includes(key)) return 0;
    d.hpIds.push(key); dirty = true; schedule();
  }
  let n = kind === "solo" ? Math.floor(total / 2) : kind === "pk" ? HP_PK_COIN : Math.floor(HP_PK_COIN / 2);
  n = Math.min(n, HP_DAY_CAP - (d.hpCoins | 0)); if (n <= 0) return 0;
  d.hpCoins = (d.hpCoins | 0) + n; dirty = true;
  award(n, kind === "solo" ? "投籃機挑戰" : kind === "pk" ? "投籃機 PK 獲勝" : "投籃機 PK 平手");
  return n;
}

/* ═════════ 投籃機／匹克球：每種模式玩 3 次要看一次指定廣告（指定分類的課程，學完才算）═════════
   ・4 種模式各自計數：hoopSolo、hoopPk、pickNpc、pickPk。
   ・看完廣告：只重置「正在要求看廣告的那個模式」；同一個課程一天只能用一次。
   ・指定分類沒設定、或今天的課程都用完 → 不限制。完成每日學習任務 → 今天不限制。 */
async function loadSportAds() {
  spCat = cats.find(c => c.sportAds) || null; spLessons = [];
  if (!spCat || !user || !allowed(spCat)) return;
  try {
    const ls = await getDocs(query(collection(db, "lessons"), where("categoryId", "==", spCat.id)));
    spLessons = ls.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => sortKey(a) - sortKey(b));
  } catch (e) { console.warn("讀取投籃機／匹克球廣告失敗", e.code || e.message); }
}
function sportAdsLeft() {
  if (!state || !spCat) return 0;
  if (!allowed(spCat)) return 1;                       // 還沒取得進入權限：要先申請才能看廣告
  ensureDay(); const used = state.day.spAdIds || [];
  return spLessons.filter(l => !used.includes(l.id)).length;
}
const sportUsed = m => { if (!state) return 0; ensureDay(); return (state.day.spCnt || {})[m] | 0; };
function sportBlocked(m) {
  if (!state) return false; ensureDay();
  if (state.day.dqAll) return false;
  return sportUsed(m) >= SP_FREE && sportAdsLeft() > 0;
}
function sportLeft(m) {
  if (!state) return 0; ensureDay();
  if (state.day.dqAll) return 999;
  if (sportBlocked(m)) return 0;
  return sportUsed(m) < SP_FREE ? SP_FREE - sportUsed(m) : 999;
}
function sportUse(m) {
  if (!state) return; ensureDay();
  state.day.spCnt = state.day.spCnt || {}; state.day.spCnt[m] = (state.day.spCnt[m] | 0) + 1; dirty = true; schedule();
}
async function sportAd(m) {
  if (!spCat || !state || !sportBlocked(m)) return;
  if (!allowed(spCat)) { openCat(spCat.id); return; }   // 需審核的分類：沿用申請流程
  const used = state.day.spAdIds || [], l = spLessons.find(x => !used.includes(x.id)); if (!l) return;
  if (!await ask(`「${SP_MODES[m] || "這個遊戲"}」已經玩滿 ${SP_FREE} 次，要看一次廣告才能再玩。\n看廣告＝完整學習《${l.title}》，學完（播放到結束）就能再玩 ${SP_FREE} 次。\n現在開始？`)) return;
  spPend = m;
  openCat(spCat.id);
  document.querySelector(`#view-${spCat.type} [data-open="${CSS.escape(l.id)}"]`)?.click();
}
function sportAdEnd(id) {
  if (!state || !spCat || !spLessons.some(l => l.id === id)) return;
  ensureDay(); const d = state.day; d.spAdIds = d.spAdIds || [];
  if (d.spAdIds.includes(id)) return;
  const m = spPend && sportBlocked(spPend) ? spPend : Object.keys(SP_MODES).find(sportBlocked);
  if (!m) return;
  d.spAdIds.push(id); d.spCnt = d.spCnt || {}; d.spCnt[m] = 0; spPend = ""; dirty = true; schedule();
  toast(`📺 廣告看完了！「${SP_MODES[m]}」可以再玩 ${SP_FREE} 次`);
}
const sportGate = { blocked: sportBlocked, use: sportUse, left: sportLeft, ad: sportAd };

function paintStyle() {
  const wingOk = fqVisible() || state.owned.includes("wing_glow");   // 不在跟進網站名單、也沒有翅膀 → 不顯示「翅膀」分頁
  const slots = [["breed", "品種"], ["skin", "毛色"], ["hair", "髮型"], ["outfit", "服裝"], ["accessory", "配飾"], ...(wingOk ? [["wings", "翅膀"]] : [])];
  if (slotTab === "wings" && !wingOk) slotTab = "breed";
  const list = ITEMS.filter(i => i.slot === slotTab).sort((a, b) => (a.minRank || 0) - (b.minRank || 0) || a.price - b.price);
  $("gBody").innerHTML = `<div class="g-slots">${slots.map(([k, n]) => `<button class="g-slot${slotTab === k ? " active" : ""}" data-slot="${k}">${n}</button>`).join("")}</div><div class="g-grid">${list.map(it => {
    const own = state.owned.includes(it.id), on = state.equipped[it.slot] === it.id, locked = !own && (it.quest || it.minRank > rank);
    const sub = it.quest && !own ? "完成跟進任務解鎖" : on ? "穿戴中" : own ? "已擁有" : locked ? "需「" + RANKS[it.minRank] + "」" : it.price + " coin";
    return `<button class="g-item${on ? " on" : ""}${locked ? " locked" : ""}" data-item="${it.id}"><canvas data-prev="${it.id}" width="120" height="132"></canvas><b>${esc(it.name)}</b><small>${esc(sub)}</small></button>`;
  }).join("")}</div>`;
  $("gBody").querySelectorAll("[data-slot]").forEach(b => b.onclick = () => { slotTab = b.dataset.slot; paintStyle(); });
  $("gBody").querySelectorAll("canvas[data-prev]").forEach(cv => {
    const it = byId[cv.dataset.prev], g = cv.getContext("2d"); g.scale(3, 3);
    rect(g, "#dff3ff", 0, 0, 40, 44);
    const L = look({ ...state.equipped, [it.slot]: it.id });
    drawChar(g, 20, 41, L, 0);
  });
  $("gBody").querySelectorAll("[data-item]").forEach(b => b.onclick = () => pick(byId[b.dataset.item]));
}
async function pick(it) {
  const eq = state.equipped;
  if (state.owned.includes(it.id)) {
    if (eq[it.slot] === it.id) { if (it.slot === "hair" || it.slot === "accessory" || it.slot === "wings") eq[it.slot] = ""; }
    else eq[it.slot] = it.id;
    dirty = true; schedule(); paintStyle(); return;
  }
  if (it.quest) { note("完成全部跟進任務才能解鎖"); return; }
  if (it.minRank > rank) { note(`需要達成「${RANKS[it.minRank]}」獎銜才能購買`); return; }
  if (state.coins < it.price) { note(`coin 不足，還差 ${it.price - state.coins}`); return; }
  if (!await ask(`用 ${it.price} coin 購買「${it.name}」？`)) return;
  if (state.coins < it.price || state.owned.includes(it.id)) return;
  state.coins -= it.price; pend.coins -= it.price; state.owned.push(it.id); eq[it.slot] = it.id; dirty = true; schedule();
  paintHud(); paintStyle(); note("購買成功，已穿上！");
}

/* ═════════ 車庫：用 coin 買車，停進車位（在戶外可以上車開走）═════════ */
function paintCars() {
  const parked = parkedIds();
  $("gBody").innerHTML = `<p class="form-hint">車子會停在房子右邊的停車位（目前 ${parked.length}/${carCap()} 個車位；房子升到「${esc(HOUSE[4].name)}」（${esc(RANKS[4])}）會多一個車位）。點已擁有的車可停放／收起。走到停車位的車旁，按「上車開走」就能開著車在戶外跑；開車時點地面前往、按「下車」停在原地。</p><div class="g-grid">${CARS.map(c => {
    const own = state.owned.includes(c.id), on = parked.includes(c.id), locked = !own && c.minRank > rank;
    const sub = on ? "停放中" : own ? "已擁有" : locked ? "需「" + RANKS[c.minRank] + "」" : c.price + " coin";
    return `<button class="g-item${on ? " on" : ""}${locked ? " locked" : ""}" data-car="${c.id}"><canvas class="cv-car" data-cv="${c.id}" width="192" height="108"></canvas><b>${esc(c.name)}</b><small>${esc(sub)}</small></button>`;
  }).join("")}</div>`;
  $("gBody").querySelectorAll("canvas[data-cv]").forEach(cv => { const g = cv.getContext("2d"); g.scale(3, 3); drawCarPreview(g, cv.dataset.cv, 64, 36, 0); });
  $("gBody").querySelectorAll("[data-car]").forEach(b => b.onclick = () => pickCar(CAR_BY[b.dataset.car]));
}
async function pickCar(c) {
  if (!c) return;
  const cap = carCap(), eq = state.equipped; let list = parkedIds();
  if (!state.owned.includes(c.id)) {
    if (c.minRank > rank) { note(`需要達成「${RANKS[c.minRank]}」獎銜才能購買`); return; }
    if (state.coins < c.price) { note(`coin 不足，還差 ${c.price - state.coins}`); return; }
    if (!await ask(`用 ${c.price} coin 購買「${c.name}」？`)) return;
    if (state.coins < c.price || state.owned.includes(c.id)) return;
    state.coins -= c.price; pend.coins -= c.price; state.owned.push(c.id); paintHud(); note("購買成功，已停進車位！");
  } else if (list.includes(c.id)) {
    eq.cars = list.filter(x => x !== c.id); dirty = true; schedule(); world?.refresh(); paintCars(); note("已收起"); return;
  }
  list = list.concat(c.id); while (list.length > cap) list.shift();   // 車位滿了就換掉最早停的那台
  eq.cars = list; dirty = true; schedule(); world?.refresh(); paintCars();
}

const STATUS = { fulfilled: "已兌換", rejected: "已退回（coin 已退還）", pending: "處理中" };

/* ═════════ 獎勵兌換：兌換即扣 coin、自動發放（單一批次寫入，同成同敗）═════════ */
function paintRewards() {
  $("gBody").innerHTML = `<p class="form-hint">兌換後立即扣除 coin 並自動發放，兌換紀錄可在下方查看。</p><div class="g-rewards">${rewards.map(r => {
    const lock = rank < (r.rankRequired || 0), short = state.coins < (r.cost || 0);
    return `<div class="g-reward"><div><b>${esc(r.title)}</b><small>${esc(r.description || "")}</small><small class="g-cost">${r.cost || 0} coin${r.rankRequired ? "｜需「" + esc(RANKS[r.rankRequired]) + "」" : ""}</small></div><button class="btn btn-primary btn-small" data-redeem="${esc(r.id)}" ${lock || short ? "disabled" : ""}>${lock ? "未達獎銜" : short ? "coin 不足" : "兌換"}</button></div>`;
  }).join("") || "<div class='empty-state'>管理員尚未上架任何獎勵。</div>"}</div>
  <p class="eyebrow" style="margin:18px 0 6px">我的兌換紀錄</p>${myReqs.map(r => `<div class="member-row"><div><b>${esc(r.title)}</b><small>${r.cost} coin · ${secs(r.requestedAt) ? new Date(secs(r.requestedAt) * 1000).toLocaleDateString() : ""}</small></div><span class="status-pill ${r.status === "fulfilled" ? "done" : r.status === "pending" ? "started" : ""}">${STATUS[r.status] || r.status}</span></div>`).join("") || "<div class='empty-state'>尚無兌換紀錄。</div>"}`;
  $("gBody").querySelectorAll("[data-redeem]").forEach(b => b.onclick = () => redeem(rewards.find(x => x.id === b.dataset.redeem)));
}
let redeeming = false;
async function redeem(r) {
  if (!r || redeeming || rank < (r.rankRequired || 0)) return;
  const cost = Math.max(0, Number(r.cost) | 0);
  if (!await ask(`用 ${cost} coin 兌換「${r.title}」？\n兌換後立即扣除 coin，並自動發放。`)) return;
  redeeming = true;
  try {
    await flush(); // 先把尚未存檔的 coin 寫進雲端，確保餘額是最新的
    const sv = await getDoc(doc(db, "users", user.uid, "game", "state")), have = sv.exists() ? sv.data().coins || 0 : 0;
    if (have < cost) { state.coins = have; paintHud(); note("coin 不足"); paintPanel(); return; }
    const ok = await run(async () => {
      const reqRef = doc(collection(db, "rewardRequests"));
      const req = { uid: user.uid, email: user.email, name: user.displayName || "", rewardId: r.id, title: r.title, cost, status: "fulfilled", requestedAt: serverTimestamp() };
      const batch = writeBatch(db); // 扣 coin 與建立兌換紀錄在同一個批次：不會只扣不發，也不會只發不扣
      batch.set(doc(db, "users", user.uid, "game", "state"), { coins: increment(-cost), updatedAt: serverTimestamp() }, { merge: true });
      batch.set(reqRef, req);
      await batch.commit();
      state.coins = have - cost;
      myReqs.unshift({ id: reqRef.id, ...req, requestedAt: { seconds: Math.floor(Date.now() / 1000) } });
    }, `兌換成功！「${r.title}」已自動發放`);
    if (ok) { paintHud(); paintPanel(); }
  } finally { redeeming = false; }
}
function paintTasks() {
  ensureDay();
  const d = state.day, cur = sceneOf(rank), row = (ok, t, s) => `<div class="g-task${ok ? " ok" : ""}"><span>${ok ? "✓" : "○"}</span><div><b>${t}</b><small>${s}</small></div></div>`;
  $("gBody").innerHTML = `<div class="g-tasks">
    ${row(!!d.dqAll, "每日學習任務", `到社區廣場找任務官小喵，學完指定單元並寫下超過 ${NOTE_MIN} 字筆記，今天每項遊戲無限玩（也可在「每日任務」分頁查看）`)}
    ${fqVisible() ? row(state.owned.includes("wing_glow"), "跟進網站任務", `已併入「每日任務」分頁：逾期減半／歸零、跟進 5 位顧客、邀約 1 位 Opp，每項 ${FQ_COIN} coin 無上限，同一天全完成解鎖發光翅膀`) : ""}
    ${row(state.lastLogin === today(), "每日登入", `+10～40 coin，連續天數越多越多（目前 ${state.streak || 0} 天）`)}
    ${row(d.lessons > 0, "完成學習單元", `每個單元首次完成 +50 coin（今天完成 ${d.lessons} 個）`)}
    ${row(d.notes > 0, "寫學習筆記", `每個單元首次寫 10 字以上筆記 +5 coin（今天 ${d.notes} 則）`)}
    ${row(d.listenCoins >= 30, "專心收聽", `每播放 60 秒 +1 coin，每天最多 30（今天 ${d.listenCoins}/30）`)}
    ${row(false, "照顧花園", `水桶最多 ${WATER_MAX} 滴、每 3 小時補滿；到花園種花種樹、澆水，成熟後收成賺 coin（水越多的植物賺越多）`)}
    ${row(false, "湖畔釣魚", `在湖邊釣魚、賣魚賺 coin；每釣 ${FISH_ADN} 條魚要看一次廣告才能繼續釣（指定廣告都用完時不受限制）`)}
    ${row(false, "開車兜風", "走到停車位的車旁按「上車開走」，點地面前往；按「下車」把車停在原地")}
    ${row((d.fyPlays | 0) > 0, "水果合成遊戲庭", `住宅區的遊戲庭，每天免費 ${FR_FREE} 次，合成大西瓜獲勝可得 coin（今天已玩 ${d.fyPlays | 0} 次）`)}
    ${row(false, "皇家電影院", "住宅區的電影院，依管理員安排的場次，坐到座位上時間一到就自動播放；在電影院實際看過的部分，會計入管理員加進課程分類的對應單元進度")}
    ${row(false, "貪吃蛇競技場", "住宅區最東邊的蛇形場館，10 蛇混戰，最後活下來的一隻得 80 coin（每天最多 300）")}
    ${row((d.hpCoins | 0) > 0, "投籃機", `住宅區馬路邊的兩台投籃機：單人每關 45 秒、要 45 分才過關，總分 ÷ 2 ＝ coin；也能找學員 PK，三關玩完總分高者得 ${HP_PK_COIN} coin（今天已賺 ${d.hpCoins | 0}/${HP_DAY_CAP}）。單人、PK 各玩 ${SP_FREE} 次後要看一次廣告才能再玩`)}
    ${row(false, "匹克球", `球場的 NPC 對打與學員 PK，各玩 ${SP_FREE} 次後要看一次廣告才能再玩（完成每日學習任務、或指定廣告都看完就不限制）`)}
    ${row(false, "場館音樂", "住宅區每個場館都有背景音樂（管理員在後台指定、自動循環播放）；畫面左下角的 🔊 可以開關，瀏覽器擋住自動播放時點一下即可")}
  </div>
  <p class="eyebrow" style="margin:18px 0 6px">房子升級一覽（每晉升一個獎銜升一級）</p><div class="g-ladder">${SCENES.map((s, i) => `<div class="g-rung${i === cur ? " now" : i < cur ? " past" : ""}"><span>${i <= cur ? "★" : "☆"}</span><div><b>${esc(s.name)}</b><small style="display:block;margin:3px 0 0">${esc(s.perks)}</small></div><small>${i ? "需「" + esc(RANKS[i]) + "」" : "初始"}</small></div>`).join("")}</div>
  <p class="eyebrow" style="margin:18px 0 6px">獎銜</p><div class="g-ladder">${RANKS.map((n, i) => `<div class="g-rung${i === rank ? " now" : i < rank ? " past" : ""}"><span>${i <= rank ? "★" : "☆"}</span><b>${esc(n)}</b><small>${i ? "晉升獎勵 " + 100 * i + " coin" : ""}</small></div>`).join("")}</div>
  <p class="form-hint">獎銜由管理員依實際達成狀況設定，設定後重新整理（↻）即會升級房子並發放晉升 coin。</p>`;
}

/* ═════════ 管理員：場景配置、獎勵、兌換紀錄、學員獎銜（後台頁面，不屬於遊戲畫面）═════════ */
export async function renderAdmin() {
  const box = $("gameAdminBody"); if (!box || !admin) return;
  box.innerHTML = "<div class='empty-state'>載入中…</div>";
  try {
    const [us, rk, rw, rq, ll, cn, tm, fm] = await Promise.all([getDocs(collection(db, "users")), getDocs(collection(db, "memberRanks")), getDocs(collection(db, "gameRewards")), getDocs(collection(db, "rewardRequests")), getDocs(collection(db, "lessons")), getDocs(collection(db, "cinemaShows")).catch(() => null), getDocs(collection(db, "townMusic")).catch(() => null), getDocs(collection(db, "followMembers")).catch(() => null)]);
    const ranks = {}; rk.forEach(d => ranks[d.id] = d.data().rank | 0);
    const users = us.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email)));
    const rws = rw.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.cost || 0) - (b.cost || 0));
    const reqs = rq.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => secs(b.requestedAt) - secs(a.requestedAt));
    const allLessons = ll.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => sortKey(a) - sortKey(b));
    const shows = cn ? cn.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.start > 0).sort((a, b) => b.start - a.start) : [];
    const tracks = tm ? tm.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.src && MUSIC_ZONE_KEYS.includes(x.zone)).sort((a, b) => (a.t || 0) - (b.t || 0)) : [];
    const recent = reqs.slice(0, 50);
    const fmList = fm ? fm.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.id.localeCompare(b.id)) : [];
    const when = t => secs(t) ? new Date(secs(t) * 1000).toLocaleString("zh-TW", { hour12: false }) : "";
    const whenMs = ms => new Date(ms).toLocaleString("zh-TW", { hour12: false });
    const nowMs = Date.now() + clockOff;
    const rankOpts = sel => RANKS.map((n, i) => `<option value="${i}" ${i === sel ? "selected" : ""}>${esc(n)}</option>`).join("");
    const slotLabel = s => s.label + (s.minTier ? `（${SCENES[s.minTier]?.name || ""}起）` : "");
    const showState = s => { const end = s.dur > 0 ? s.start + s.dur * 60000 : null; return s.start > nowMs ? "⏳ 尚未開演" : end && nowMs >= end ? "✔ 已結束" : "▶ 放映中／最近一場"; };
    box.innerHTML = `
    <div class="panel"><h3>📞 跟進網站學員名單</h3><p class="form-hint">只有名單內的 Email 才看得到跟進任務（每日任務裡的跟進網站任務、任務官對話、造型商店翅膀分頁等相關提示）。名單內的學員會<b>自動同步</b>跟進網站的資料，不需要另外登入。Email 必須與學員登入遊戲與跟進網站的 Gmail 相同（不分大小寫）。可一次貼多個，用換行、逗號或空白分隔。</p>
      <form id="fmForm" class="form-stack"><label>新增 Email<textarea id="fmEmails" rows="3" placeholder="a@gmail.com&#10;b@gmail.com"></textarea></label><button class="btn btn-primary">加入名單</button></form>
      <p class="eyebrow" style="margin:16px 0 6px">名單（共 ${fmList.length} 位）</p>
      ${fmList.map(m => `<div class="admin-item"><div><b style="word-break:break-all">${esc(m.id)}</b></div><div class="admin-actions"><button class="mini-btn danger" data-fmdel="${esc(m.id)}">移除</button></div></div>`).join("") || "<div class='empty-state'>名單是空的，沒有任何學員看得到跟進任務。</div>"}</div>
    <div class="panel"><h3>🎵 場館音樂</h3><p class="form-hint">替每個場館貼上音樂連結，學員走進該場館就會自動播放，並<b>自動循環</b>（同一個場館貼多首，會依加入順序一首接一首，播完整份清單再從頭開始）。沒有設定音樂的場館，會沿用「住宅區（全區預設）」的音樂；走到有自己音樂的場館時會淡出、淡入換歌。支援：YouTube 連結（需允許嵌入），或 https 開頭的 .mp3／.m4a／.ogg／.wav 直連網址。學員畫面左下角的 🔊 可以自己開關。</p>
      <form id="musForm" class="form-stack"><label>播放地點<select id="msZone">${MUSIC_ZONES.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join("")}</select></label><label>曲名（選填）<input id="msTitle" maxlength="60" placeholder="例如：輕鬆午後"></label><label>音樂連結<input id="msLink" required placeholder="https://www.youtube.com/watch?v=... 或 https://.../song.mp3"></label><button class="btn btn-primary">新增音樂</button></form>
      ${MUSIC_ZONES.map(([k, n]) => { const L = tracks.filter(x => x.zone === k); return `<p class="eyebrow" style="margin:16px 0 6px">${esc(n)}　<span style="color:#98a1af">${L.length} 首</span></p>` + (L.map(s => `<div class="admin-item"><div><b>${esc(s.title || "未命名音樂")}</b><small style="word-break:break-all">${esc(String(s.src).replace(/^yt:/, "YouTube："))}</small></div><div class="admin-actions"><button class="mini-btn danger" data-msdel="${esc(s.id)}">刪除</button></div></div>`).join("") || `<div class='empty-state'>${k === "town" ? "尚未設定（整個住宅區沒有音樂）" : "尚未設定（沿用住宅區全區預設音樂）"}</div>`); }).join("")}</div>
    <div class="panel"><h3>🎬 皇家電影院場次</h3><p class="form-hint">貼上影片連結並設定開始播放時間。時間一到，坐在電影院座位上的學員畫面會<b>自動開始播放</b>，不需要按播放鍵；中途才入座的人會自動跳到目前進度。支援：YouTube 連結（需允許嵌入），或 https 開頭的 .mp4／.webm 直連網址。時間以你目前裝置的時區為準。<br>場次放映結束後，可按「加入課程分類」把這個 YouTube 場次加進指定的視頻課程分類，學員在電影院實際看過的部分會自動計入該課程的進度（mp4 直連無法加入，因為課程播放器只支援 YouTube）。</p>
      <form id="cinForm" class="form-stack"><label>片名<input id="cnTitle" required maxlength="60" placeholder="例如：成功分享會"></label><label>影片連結<input id="cnLink" required placeholder="https://www.youtube.com/watch?v=... 或 https://.../video.mp4"></label><label>開始播放時間<input id="cnStart" type="datetime-local" required></label><label>片長（分鐘，選填；mp4 可不填，YouTube 播完會自動結束）<input id="cnDur" type="number" min="0" max="1000" placeholder="例如 45"></label><button class="btn btn-primary">新增場次</button></form>
      <p class="eyebrow" style="margin:16px 0 6px">已安排的場次（共 ${shows.length} 場）</p>
      ${shows.map(s => {
        const added = allLessons.find(l => l.showId === s.id), end = s.dur > 0 ? s.start + s.dur * 60000 : null;
        const canAdd = !added && String(s.src).startsWith("yt:") && s.start <= nowMs && (!end || nowMs >= end);
        const cn2 = id => cats.find(c => c.id === id)?.name || "未分類";
        return `<div class="admin-item"><div><b>${esc(s.title)}</b><small>${esc(whenMs(s.start))}${s.dur > 0 ? `・${s.dur} 分鐘` : ""}｜${showState(s)}</small><small style="word-break:break-all">${esc(String(s.src).replace(/^yt:/, "YouTube："))}</small>${added ? `<small>📚 已加入課程：${esc(cn2(added.categoryId))}《${esc(added.title)}》</small>` : ""}</div><div class="admin-actions">${canAdd ? `<button class="mini-btn" data-cnadd="${esc(s.id)}">加入課程分類</button>` : ""}<button class="mini-btn danger" data-cndel="${esc(s.id)}">刪除</button></div></div>`;
      }).join("") || "<div class='empty-state'>目前沒有場次。</div>"}</div>
    <div class="panel"><h3>每日學習任務池</h3><p class="form-hint">勾選要放進「每日任務」的學習單元。系統每天自動輪流挑 ${DAILY_N} 個給每位學員，已 100% 完成的單元不會再給；學員要學完單元並在該單元寫下超過 ${NOTE_MIN} 字筆記才算完成，全部完成後當天各項遊戲無限玩。勾選後立即儲存。（每天出幾個：改 game.js 最上方的 DAILY_N）</p>${cats.map(c => { const ls = allLessons.filter(l => l.categoryId === c.id); return `<p class="eyebrow" style="margin:14px 0 4px">${esc(c.name)}　<span style="color:#98a1af">${ls.filter(l => l.dailyTask).length}/${ls.length}</span></p>` + (ls.map(l => `<label class="check-row" style="padding:7px 0;font-size:13px"><input type="checkbox" data-dq="${esc(l.id)}" data-cat="${esc(c.id)}" ${l.dailyTask ? "checked" : ""}> ${esc(l.title)}</label>`).join("") || "<div class='empty-state'>此分類還沒有單元。</div>"); }).join("") || "<div class='empty-state'>尚未建立分類。</div>"}</div>
    <div class="panel"><h3>場景配置</h3><p class="form-hint">指定每個學習分類要放在地圖上的哪個位置。選「自動」會依專區分配（視頻課程→廚房／溫室／風車，MP3→電腦桌／投影幕／客廳電視）。放不下的分類會出現在前院的「信箱」裡。</p>${cats.map(c => `<div class="member-row"><div><b>${esc(c.name)}</b><small>${c.type === "nutrition" ? "視頻課程" : "MP3 聆聽學習"}</small></div><select class="g-rank-sel g-spot-sel" data-spot="${esc(c.id)}"><option value="">自動</option>${SLOTS.map(s => `<option value="${esc(s.key)}" ${c.spot === s.key ? "selected" : ""}>${esc(slotLabel(s))}</option>`).join("")}</select></div>`).join("") || "<div class='empty-state'>尚未建立分類。</div>"}</div>
    <div class="panel"><h3>房子裝潢廣告分類</h3><p class="form-hint">學員「看廣告」升級房子外觀時，要學的就是這個分類裡的檔案（每人每個檔案只能用一次、學過的不會再出現）。建議選「開放」分類，避免學員要先申請；選好後立即儲存。</p><select class="g-rank-sel g-spot-sel" id="adCatSel"><option value="">（未設定）</option>${cats.map(c => `<option value="${esc(c.id)}" ${c.decoAds ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
    <div class="panel"><h3>水果遊戲庭廣告分類</h3><p class="form-hint">學員每天玩完 3 次免費機會後，要完整學完這個分類裡的一個課程（看廣告）才能再玩一次；同一個課程一天只算一次。建議選「開放」分類。選好後立即儲存。</p><select class="g-rank-sel g-spot-sel" id="frCatSel"><option value="">（未設定）</option>${cats.map(c => `<option value="${esc(c.id)}" ${c.fruityAds ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
    <div class="panel"><h3>湖畔釣魚廣告分類</h3><p class="form-hint">學員在湖畔每釣 ${FISH_ADN} 條魚，要完整學完這個分類裡的一個課程（看廣告）才能繼續釣；同一個課程一天只能用一次。今天這個分類裡的課程都用完了（或這裡沒設定、分類裡沒有課程）就不再限制。建議選「開放」分類。選好後立即儲存。</p><select class="g-rank-sel g-spot-sel" id="fsCatSel"><option value="">（未設定：不限制）</option>${cats.map(c => `<option value="${esc(c.id)}" ${c.fishAds ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
    <div class="panel"><h3>投籃機／匹克球廣告分類</h3><p class="form-hint">投籃機（單人、PK）與匹克球（NPC 對打、PK）這四種模式，每種玩滿 ${SP_FREE} 次後，要完整學完這個分類裡的一個課程（看廣告）才能再玩 ${SP_FREE} 次；同一個課程一天只能用一次。今天的課程都用完（或這裡沒設定）就不再限制。建議選「開放」分類。選好後立即儲存。</p><select class="g-rank-sel g-spot-sel" id="spCatSel"><option value="">（未設定：不限制）</option>${cats.map(c => `<option value="${esc(c.id)}" ${c.sportAds ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
    <div class="panel"><div class="panel-heading"><h3>兌換紀錄</h3><span class="new-badge">共 ${reqs.length} 筆</span></div><p class="form-hint">學員兌換後系統已自動扣除 coin 並標記為已兌換，這裡僅供你依紀錄實際寄送／提供獎勵。若需取消，可按「退回並退 coin」。</p>${recent.map(r => `<div class="member-row"><div><b>${esc(r.name || "學員")}　→　${esc(r.title)}</b><small>${esc(r.email || "")} · ${r.cost} coin · ${esc(when(r.requestedAt))}</small></div><div class="admin-actions"><span class="status-pill ${r.status === "fulfilled" ? "done" : ""}">${STATUS[r.status] || r.status}</span>${r.status === "fulfilled" ? `<button class="mini-btn danger" data-rej="${esc(r.id)}">退回並退 coin</button>` : ""}</div></div>`).join("") || "<div class='empty-state'>目前沒有兌換紀錄。</div>"}</div>
    <div class="admin-columns"><div class="panel"><h3>新增獎勵</h3><form id="rwForm" class="form-stack"><label>獎勵名稱<input id="rwTitle" required placeholder="例如：精美筆記本"></label><label>說明<input id="rwDesc" placeholder="選填"></label><label>所需 coin<input id="rwCost" type="number" min="0" required value="500"></label><label>需達成獎銜<select id="rwRank">${rankOpts(0)}</select></label><button class="btn btn-primary">新增獎勵</button></form></div>
    <div class="panel"><h3>獎勵清單</h3>${rws.map(r => `<div class="admin-item"><div><b>${esc(r.title)}</b><small>${r.cost} coin${r.rankRequired ? "｜需「" + esc(RANKS[r.rankRequired]) + "」" : ""}｜${r.active === false ? "已下架" : "上架中"}</small></div><div class="admin-actions"><button class="mini-btn" data-rwtoggle="${esc(r.id)}" data-on="${r.active === false ? 1 : 0}">${r.active === false ? "上架" : "下架"}</button><button class="mini-btn danger" data-rwdel="${esc(r.id)}">刪除</button></div></div>`).join("") || "<div class='empty-state'>尚未建立獎勵。</div>"}</div></div>
    <div class="panel"><h3>學員獎銜</h3><p class="form-hint">選擇後立即儲存。學員重新整理後，房子會升級並獲得晉升 coin（每個獎銜只發一次）。一個獎銜對應一級房子（共 16 級）。</p>${users.map(u => `<div class="member-row"><div><b>${esc(u.name || "未提供名稱")}</b><small>${esc(u.email || "")}</small></div><select class="g-rank-sel" data-rankuid="${esc(u.id)}" data-email="${esc(u.email || "")}" data-name="${esc(u.name || "")}">${rankOpts(ranks[u.id] | 0)}</select></div>`).join("") || "<div class='empty-state'>還沒有學員。</div>"}</div>`;
    const again = () => renderAdmin();
    // 跟進網站學員名單：新增／移除
    box.querySelector("#fmForm").onsubmit = async e => {
      e.preventDefault();
      const list = [...new Set($("fmEmails").value.split(/[\s,;，；]+/).map(emailKey).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)))];
      if (!list.length) { toast("沒有找到有效的 Email"); return; }
      await run(async () => { const b = writeBatch(db); list.forEach(m => b.set(doc(db, "followMembers", m), { email: m, addedAt: Date.now() })); await b.commit(); await again(); }, `已加入 ${list.length} 位學員`);
    };
    box.querySelectorAll("[data-fmdel]").forEach(b => b.onclick = async () => {
      if (!confirm("確定移除這位學員？（他之後在遊戲裡就看不到跟進任務）")) return;
      await run(async () => { await deleteDoc(doc(db, "followMembers", b.dataset.fmdel)); await again(); }, "已移除");
    });
    // 場館音樂：新增／刪除
    box.querySelector("#musForm").onsubmit = async e => {
      e.preventDefault();
      const zoneK = $("msZone").value, link = parseMusicLink($("msLink").value);
      if (!MUSIC_ZONE_KEYS.includes(zoneK)) { toast("請選擇播放地點"); return; }
      if (!link) { toast("無法辨識音樂連結：請貼 YouTube 網址，或 https 開頭的 .mp3／.m4a／.ogg／.wav 直連網址"); return; }
      const title = ($("msTitle").value.trim() || musicTitleOf(link.src)).slice(0, 60), f = e.target;
      await run(async () => { await addDoc(collection(db, "townMusic"), { zone: zoneK, title, src: link.src, t: Date.now() }); f.reset(); await loadMusic(); await again(); }, "音樂已新增");
    };
    box.querySelectorAll("[data-msdel]").forEach(b => b.onclick = async () => {
      if (!confirm("確定刪除這首音樂？")) return;
      await run(async () => { await deleteDoc(doc(db, "townMusic", b.dataset.msdel)); await loadMusic(); await again(); }, "音樂已刪除");
    });
    // 電影院場次：新增／刪除
    box.querySelector("#cinForm").onsubmit = async e => {
      e.preventDefault();
      const title = $("cnTitle").value.trim(), link = parseCinemaLink($("cnLink").value), start = new Date($("cnStart").value).getTime(), dur = Math.max(0, Math.min(1000, Number($("cnDur").value) || 0));
      if (!title) { toast("請輸入片名"); return; }
      if (!link) { toast("無法辨識影片連結：請貼 YouTube 網址，或 https 開頭的 .mp4／.webm 直連網址"); return; }
      if (!(start > 0)) { toast("請設定開始播放時間"); return; }
      const f = e.target;
      await run(async () => { await addDoc(collection(db, "cinemaShows"), { title, src: link.src, start, dur, createdAt: serverTimestamp() }); f.reset(); await loadCinema(); await again(); }, "場次已新增");
    };
    box.querySelectorAll("[data-cndel]").forEach(b => b.onclick = async () => {
      if (!confirm("確定刪除這個場次？")) return;
      await run(async () => { await deleteDoc(doc(db, "cinemaShows", b.dataset.cndel)); await loadCinema(); await again(); }, "場次已刪除");
    });
    // 電影院場次 → 加入視頻課程分類（學員在電影院的觀看進度，下次載入時由 app.js 自動帶入）
    box.querySelectorAll("[data-cnadd]").forEach(b => b.onclick = () => {
      const s = shows.find(x => x.id === b.dataset.cnadd); if (!s) return;
      const row = b.closest(".admin-item"); if (row.nextElementSibling?.matches("[data-addform]")) return;
      const nut = cats.filter(c => c.type === "nutrition");
      if (!nut.length) { toast("請先在後台建立「視頻課程」分類"); return; }
      row.insertAdjacentHTML("afterend", `<form class="form-stack edit-form" data-addform><label>加入到分類<select class="af-cat">${nut.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></label><label>課程標題<input class="af-title" required maxlength="60" value="${esc(s.title)}"></label><p class="form-hint">加入後，學員在電影院實際看過的部分會自動計入這個課程的進度（看滿即完成），沒看的部分可以在課程裡補看。</p><div class="edit-actions"><button class="btn btn-primary btn-small">加入</button><button type="button" class="btn btn-ghost btn-small af-cancel">取消</button></div></form>`);
      const form = row.nextElementSibling;
      form.querySelector(".af-cancel").onclick = () => form.remove();
      form.onsubmit = async e => {
        e.preventDefault();
        const categoryId = form.querySelector(".af-cat").value, title = form.querySelector(".af-title").value.trim();
        if (!categoryId || !title) { toast("請選擇分類並輸入標題"); return; }
        if (allLessons.some(l => l.showId === s.id)) { toast("這個場次已經加入過了"); return; }
        await run(async () => {
          await addDoc(collection(db, "lessons"), { type: "nutrition", categoryId, title, description: "電影院放映場次", mediaId: String(s.src).slice(3), showId: s.id, createdAt: serverTimestamp() });
          await again();
        }, "已加入課程分類");
      };
    });
    // 任務池：勾選＝lessons.dailyTask；同時把該分類的任務數寫到 categories.dailyCount，學員才知道有沒有設定
    box.querySelectorAll("[data-dq]").forEach(cb => cb.onchange = () => run(async () => {
      const lid = cb.dataset.dq, cid = cb.dataset.cat;
      await updateDoc(doc(db, "lessons", lid), { dailyTask: cb.checked });
      const l = allLessons.find(x => x.id === lid); if (l) l.dailyTask = cb.checked;
      const n = allLessons.filter(x => x.categoryId === cid && x.dailyTask).length;
      await updateDoc(doc(db, "categories", cid), { dailyCount: n });
      const c = cats.find(x => x.id === cid); if (c) c.dailyCount = n;
      await loadDaily(); pickDaily();
    }, "已更新任務池"));
    box.querySelectorAll("[data-spot]").forEach(s => s.onchange = () => run(async () => {
      await updateDoc(doc(db, "categories", s.dataset.spot), { spot: s.value });
      const c = cats.find(x => x.id === s.dataset.spot); if (c) c.spot = s.value;
      world?.refresh();
    }, "已更新場景配置"));
    box.querySelector("#adCatSel").onchange = e => run(async () => {
      const v = e.target.value, batch = writeBatch(db);
      cats.forEach(c => { if (!!c.decoAds !== (c.id === v)) batch.update(doc(db, "categories", c.id), { decoAds: c.id === v }); });
      await batch.commit(); cats.forEach(c => { c.decoAds = c.id === v; }); await loadAds(); world?.refresh();
    }, "已更新裝潢廣告分類");
    box.querySelector("#frCatSel").onchange = e => run(async () => {
      const v = e.target.value, batch = writeBatch(db);
      cats.forEach(c => { if (!!c.fruityAds !== (c.id === v)) batch.update(doc(db, "categories", c.id), { fruityAds: c.id === v }); });
      await batch.commit(); cats.forEach(c => { c.fruityAds = c.id === v; }); await loadFruityAds();
    }, "已更新遊戲庭廣告分類");
    box.querySelector("#fsCatSel").onchange = e => run(async () => {
      const v = e.target.value, batch = writeBatch(db);
      cats.forEach(c => { if (!!c.fishAds !== (c.id === v)) batch.update(doc(db, "categories", c.id), { fishAds: c.id === v }); });
      await batch.commit(); cats.forEach(c => { c.fishAds = c.id === v; }); await loadFishAds();
    }, "已更新釣魚廣告分類");
    box.querySelector("#spCatSel").onchange = e => run(async () => {
      const v = e.target.value, batch = writeBatch(db);
      cats.forEach(c => { if (!!c.sportAds !== (c.id === v)) batch.update(doc(db, "categories", c.id), { sportAds: c.id === v }); });
      await batch.commit(); cats.forEach(c => { c.sportAds = c.id === v; }); await loadSportAds();
    }, "已更新投籃機／匹克球廣告分類");
    box.querySelectorAll("[data-rej]").forEach(b => b.onclick = async () => {
      const r = reqs.find(x => x.id === b.dataset.rej); if (!r || r.status !== "fulfilled" || !confirm(`退回「${r.title}」並退還 ${r.cost} coin 給 ${r.name || r.email}？`)) return;
      await run(async () => {
        const batch = writeBatch(db); // 退 coin 與改狀態同成同敗，避免重複退款
        batch.set(doc(db, "users", r.uid, "game", "state"), { coins: increment(r.cost) }, { merge: true });
        batch.update(doc(db, "rewardRequests", r.id), { status: "rejected", rejectedAt: serverTimestamp() });
        await batch.commit(); await again();
      }, "已退回並退還 coin");
    });
    box.querySelector("#rwForm").onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      await run(async () => { await addDoc(collection(db, "gameRewards"), { title: $("rwTitle").value.trim(), description: $("rwDesc").value.trim(), cost: Math.max(0, Number($("rwCost").value) | 0), rankRequired: Number($("rwRank").value) | 0, active: true, createdAt: serverTimestamp() }); f.reset(); await again(); }, "獎勵已新增");
    };
    box.querySelectorAll("[data-rwtoggle]").forEach(b => b.onclick = () => run(async () => { await updateDoc(doc(db, "gameRewards", b.dataset.rwtoggle), { active: b.dataset.on === "1" }); await again(); }, "已更新"));
    box.querySelectorAll("[data-rwdel]").forEach(b => b.onclick = async () => { if (!confirm("確定刪除這個獎勵？")) return; await run(async () => { await deleteDoc(doc(db, "gameRewards", b.dataset.rwdel)); await again(); }, "獎勵已刪除"); });
    box.querySelectorAll("[data-rankuid]").forEach(s => s.onchange = () => run(() => setDoc(doc(db, "memberRanks", s.dataset.rankuid), { rank: Number(s.value) | 0, email: s.dataset.email, name: s.dataset.name, updatedAt: serverTimestamp() }), `已設定為「${RANKS[Number(s.value)]}」`));
  } catch (e) { console.error(e); box.innerHTML = "<div class='empty-state'>讀取失敗：" + esc(e.code || e.message) + "（請確認 Firestore Rules 已加入遊戲相關規則）</div>"; }
}
