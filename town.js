/* ═════════ 住宅區（共用 3D 世界）═════════
   ・中央廣場：環形圓環＋公共會議室。
   ・【放射狀佈局】圓環的東南西北四個方向各接一條蜿蜒的街道（南路＝原本那條），住戶沿每條街兩側交錯排列，
     每條街的盡頭是圓形迴轉道。住戶依序輪流分配到四條街（南→東→西→北），所以離廣場的距離不會一直拉長。
     佈局由 layoutTown() 自動計算：會避開海灘、匹克球場、電影院、水果遊戲庭、貪吃蛇、任務官等場館，
     也不會讓兩戶的庭院互相重疊；某個方向被場館擋住時，那條街就在該處停止，剩下的住戶會繼續分配到其他方向。
   ・因為北邊的街會往地圖座標的負方向延伸，碰撞格子改用「世界邊界 WX0/WY0」當原點（不再從 0 開始）。
   ・每位學員的「整個庭院」都會顯示（房子、前庭、泳池、花園…），內容與該學員的獎銜、裝潢進度一致。
   ・【合併】自己的家園全部在這裡操作：自家庭院的花圃（種植／澆水／收成，作物依真實進度長大）、
     點房子可「進入房子」（室內：電腦桌、廚房、電視、筆記、書櫃）、開「學習分類／裝潢／車庫」、點自己的車上車開走或開車庫選單。
   ・場景配置（後台指定的學習分類）：室內的電腦桌／廚房／電視、庭院的溫室／風車、信箱，都能在住宅區互動。
   ・房子共 16 級（一個獎銜一級，外觀由 houses.js 的 houseExterior 產生）。
   ・停車開車：每位住戶的車庫車輛會停在自家門前的路邊。走到自己的車旁按「上車開走」，就能開著車在整個住宅區跑；
     按「下車」把車停在原地（離家近就自動回到車位）。其他在線玩家也看得到你開車、停車。
   ・深海海灘：城市西邊緣是沙灘和大海，有長木棧橋，沙灘岸邊與棧橋上都有釣魚點。
     釣魚：每釣 10 條魚要看一次廣告才能繼續（由 game.js 的 fishBlocked／fishAd 控制）；釣到寶箱時飛起來的是寶箱模型。
   ・匹克球場（court.js＋pickle.js）、水果合成遊戲庭（fruity.js）、社區任務官 NPC（npc.js）、皇家電影院（cinema.js）、
     貪吃蛇競技場（snake.js）、公共會議室視訊（meeting.js）、投籃機（hoops.js）、場館音樂（music.js）。
     （各場館位置完全不變；投籃機仍在「南路」第一戶與第二戶之間的路邊。）
   ・場館室內模式：走進公共會議室、電影院、水果遊戲庭、匹克球場時，整個畫面切成該場館的室內。
   ・靠近的住戶才會建立 3D 模型，走遠會釋放，住戶多也不卡。 */
import { groundMesh, tufts, MT, placeMountain, trailStart, onMountain, mountainElev, mountainBlocked, buildMountain, groundHit, liftCam } from "./scenery.js";
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { shade, vivid } from "./cat.js";
import { Bld, MAT, MATG, driveCar, buildCat, MODEL, GY, buildMap, plantMesh, stageOf, PLANTS, PLANT_BY, CAR_BY } from "./world.js";
import { HOUSE, houseExterior } from "./houses.js";
import { createCourt, COURT } from "./court.js";
import { createFruity, HALL } from "./fruity.js";
import { createNpc, NPC_STAND } from "./npc.js";
import { createCinema, cinemaElev, CIN, CIN_STAND } from "./cinema.js";
import { createSnake, SNK, SNK_STAND } from "./snake.js";
import { createWeatherFx } from "./weather.js";
import { createLamps } from "./lamps.js";
import { createMusic } from "./music.js";
import { createMeeting } from "./meeting.js";
import { createHoops } from "./hoops.js";
import { createChat } from "./chat.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = v => Math.round(v * 10) / 10;
/* 版面參數 */
const TW = 3000;                       // 地圖最小寬度（住戶多時會自動往外擴）
const K = 0.45;                        // 每戶庭院相對於「自己的家」的縮放
const Y0 = 140, Y1 = 760;              // 自己的家地圖中，庭院的北緣／南緣（南緣＝靠街道）
const ZMAX = (Y1 - Y0) * K;            // 庭院深度
const LOT_HALF = 320 * K;              // 庭院半寬
const PITCH = 390;                     // 兩戶沿街的間距
const ROAD_HW = 32, EDGE = 44;         // 路面半寬、含人行道半寬
const S_FIRST = 200;                   // 第一戶離廣場的路程
const SEG_LEN = S_FIRST + PITCH + LOT_HALF + 170;       // 每一段街道的長度（圓環到圓環）
const PLAZA = { x: 1180, y: 210 }, PK = 0.8, PC = { x: 541, y: 82 }, RING_IN = 105, RING_OUT = 165;
const CAT_S = 0.55, SPEED = 60, CS = 8, R_BODY = 4, BEAT = 10000;
const SHOW_R = 900, DROP_R = 1300;     // 住戶庭院建立／釋放的距離
const MAX_TIER = HOUSE.length - 1;     // 最高房子等級（15）

/* 深海海灘（城市西邊緣）：岸線在 x = SHORE，以西全是海；SAND_E 是沙灘東緣 */
const SHORE = 400, SAND_E = 620, BEACH_Z = 250, TRAIL_W = SAND_E + 80;
const LAKE = { x: SHORE, y: BEACH_Z, rx: 40, rz: 40 };          // 只是讓舊的 ltex 那行不出錯，已不代表湖
const PIER = { z: BEACH_Z, hw: 14, len: 280, h: 4, endhw: 36, endlen: 44 };   // 長木棧橋（盡頭是較寬的平台）
const STALL = { x: 545, y: 214 };                                // 魚販攤位
const pierElev = (x, z) => {
  if (x > SHORE + 10 || x < SHORE - PIER.len - 4) return 0;
  const hw = x < SHORE - PIER.len + PIER.endlen ? PIER.endhw : PIER.hw;
  if (Math.abs(z - PIER.z) > hw + 3) return 0;
  return PIER.h * clamp((SHORE + 10 - x) / 14, 0, 1);            // 岸邊緩坡走上棧橋
};
const elev = (x, z) => pierElev(x, z) + cinemaElev(x, z) + mountainElev(x, z);
const pierCell = (x, z) => x > SHORE - PIER.len - 6 && x < SHORE + 2 && Math.abs(z - PIER.z) < (x < SHORE - PIER.len + PIER.endlen ? PIER.endhw : PIER.hw);

// 各車的最高速度（v）與轉向靈敏度（t）
const DRV = { def: { v: 112, t: 3 }, car_bike: { v: 60, t: 2.8 }, car_scooter: { v: 88, t: 3.2 }, car_monster: { v: 92, t: 2.3 }, car_limo: { v: 98, t: 2.2 }, car_van: { v: 100, t: 2.6 }, car_sport: { v: 140, t: 3.3 }, car_ev: { v: 130, t: 3.3 }, car_super: { v: 152, t: 3.4 }, car_heli: { v: 130, t: 2.8 } };
// 貓咪開車時的座位：sx＝座位離車中心的前後位置，top＝座位高度，k＝貓咪縮小比例
const RIDE = {
  car_bike: { sx: -2, top: 10.6, k: 0.5 }, car_scooter: { sx: -3, top: 10, k: 0.46 }, car_heli: { sx: 5, top: 13, k: 0.4 },
  car_hatch: { sx: 1.4, top: 5.7, k: 0.3 }, car_sedan: { sx: 1.4, top: 5.7, k: 0.3 }, car_pickup: { sx: 9.8, top: 6, k: 0.3 }, car_van: { sx: 5.6, top: 5.7, k: 0.32 },
  car_jeep: { sx: 4, top: 6.1, k: 0.36 }, car_suv: { sx: 4, top: 6, k: 0.32 }, car_conv: { sx: 3, top: 12.4, k: 0.55 }, car_retro: { sx: 1.2, top: 6, k: 0.3 },
  car_sport: { sx: 0.6, top: 5.4, k: 0.3 }, car_ev: { sx: 2.8, top: 5.6, k: 0.3 }, car_monster: { sx: 6.8, top: 15.5, k: 0.3 }, car_limo: { sx: 3.2, top: 5.7, k: 0.3 }, car_super: { sx: 6.2, top: 5.4, k: 0.3 }
};

/* ───────── 街區佈局：圓環四個方向各一條蜿蜒的街道 ─────────
   base＝街道離開圓環的方向（0＝東、π/2＝南、π＝西、-π/2＝北），sg＝蜿蜒的左右方向。
   南路的走向與原本完全相同（投籃機就在南路上）。 */
const ARM_DEFS = [
  { name: "南", base: Math.PI / 2, sg: 1 },
  { name: "東", base: 0, sg: -1 },
  { name: "西", base: Math.PI, sg: -1 },
  { name: "北", base: -Math.PI / 2, sg: 1 }
];
// 南路的走向（投籃機沿用這條）
const heading = s => ARM_DEFS[0].base + ARM_DEFS[0].sg * 0.38 * Math.sin(s / 380);
const W = (lx, ly) => [PLAZA.x + (lx - PC.x) * PK, PLAZA.y + (ly - PC.y) * PK];
// 投籃機：南路第一戶與第二戶之間的路邊
const roadAt = s => { let x = PLAZA.x, y = PLAZA.y + RING_OUT - 6; for (let q = 0; q < s; q += 10) { const th = heading(q); x += Math.cos(th) * 10; y += Math.sin(th) * 10; } return { x, y }; };
const HOOP_MACH = [360, 430].map(s => {
  const P = roadAt(s), th = heading(s), dx = Math.cos(th), dz = Math.sin(th), nx = -dz, nz = dx;   // n＝指向路外
  return { x: P.x + nx * 38, z: P.y + nz * 38, yaw: Math.atan2(-nx, -nz), sx: P.x + nx * 20, sy: P.y + nz * 20 };
});
const free3 = r => r.traverse(x => { x.geometry?.dispose?.(); });
const hsh = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
// 所在位置（areaOf 的名稱）→ 場館音樂代碼；沒列到的都算 town＝全區預設
const ZONE_KEY = { "皇家電影院": "cinema", "水果遊戲庭": "fruity", "匹克球場": "court", "中央廣場": "plaza", "公共會議室": "plaza", "深海海灘": "lake" };
// 南邊圍籬的缺口（讓街道可以直接走進庭院）
const isGate = w => w.fence && w.horiz && w.cy > 700 && w.x1 > 292 && w.x0 < 348;

const RING_R0 = 700, RING_GAP = 400, RING_MAX = 60;
const nrmA = x => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };
// 一條街（主幹道或環狀街）：由起點一步步（每 10 單位）往前鋪，wantP(p) 給「想走的方向」，遇到障礙時由 layoutTown 的導航函式改道
function mkPath(x, y, wantP, extra) {
  const a = { ...extra, pts: [{ x, y, s: 0, th: 0, i: 0 }], reach: 0, maxK: -1, active: true, empty: 0, pref: 1, wantP, roadLen: 0 };
  a.steer = (arm, i) => arm.wantP(arm.pts[i]);
  a.onPt = null;
  a.ensure = len => {
    for (; ;) {
      const i = a.pts.length - 1, p = a.pts[i]; if (p.s >= len) break;
      if (p.h === undefined) p.h = a.steer(a, i);
      const nx = p.x + Math.cos(p.h) * 10, ny = p.y + Math.sin(p.h) * 10;
      const dphi = nrmA(Math.atan2(ny - PLAZA.y, nx - PLAZA.x) - Math.atan2(p.y - PLAZA.y, p.x - PLAZA.x));
      const q = { x: nx, y: ny, s: p.s + 10, th: p.th + (a.dir || 1) * dphi, i: i + 1 }; a.pts.push(q); if (a.onPt) a.onPt(q, a);
    }
  };
  a.head = s => {
    a.ensure(s + 40);
    const f = clamp(s / 10, 0, a.pts.length - 2.001), i = Math.floor(f), u = f - i, h0 = a.pts[i].h, h1 = a.pts[i + 1].h === undefined ? h0 : a.pts[i + 1].h;
    return h0 + nrmA(h1 - h0) * u;
  };
  a.at = s => { a.ensure(s + 20); const f = clamp(s / 10, 0, a.pts.length - 1.001), i = Math.floor(f), u = f - i, p = a.pts[i], q = a.pts[i + 1]; return { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u }; };
  a.thAt = s => { a.ensure(s + 20); return a.pts[clamp(Math.round(s / 10), 0, a.pts.length - 1)].th; };
  // 丟掉還沒使用的路段（超過 reach），之後依最新的場地狀況重新鋪
  a.rewind = () => { a.pts.forEach(p => { if (p.s > a.reach) p.dead = true; }); a.pts = a.pts.filter(p => p.s <= a.reach); a.pts[a.pts.length - 1].h = undefined; };
  a.h0 = wantP(a.pts[0]);
  return a;
}
// 主幹道（南／東／西／北）：離開圓環後沿原本蜿蜒的走向
function mkArm(def) {
  const a = mkPath(PLAZA.x + Math.cos(def.base) * (RING_OUT - 6), PLAZA.y + Math.sin(def.base) * (RING_OUT - 6), p => def.base + def.sg * 0.38 * Math.sin(p.s / 380), { ...def, spoke: true });
  a.h0 = def.base; return a;
}
// 環狀街：半徑 R、dir＝+1 逆時針／-1 順時針，從廣場正南方出發；偏離半徑時會慢慢拉回
function mkRing(R, dir, j) {
  const a = mkPath(PLAZA.x, PLAZA.y + R, p => { const dx = p.x - PLAZA.x, dz = p.y - PLAZA.y, r = Math.hypot(dx, dz), dl = clamp((r - R) / 120, -0.8, 0.8); return Math.atan2(dz, dx) + dir * (Math.PI / 2 + dl); }, { ring: true, R, dir, j, name: "環" + j + (dir > 0 ? "A" : "B") });
  a.pitch = Math.max(PITCH, Math.ceil(2 * (LOT_HALF + 8) * R / (R - ZMAX - EDGE - 3)));      // 內側庭院比較擠，環越小間距越大
  a.sOf = k => 235 + k * a.pitch;
  return a;
}
// 有向方塊（OBB）：cx,cz＝中心，(ux,uz)＝長軸方向，hx,hz＝半長半寬
const kbox = (cx, cz, hx, hz) => ({ cx, cz, ux: 1, uz: 0, hx, hz });
function obbHit(A, B) {
  const ds = [[A.ux, A.uz], [-A.uz, A.ux], [B.ux, B.uz], [-B.uz, B.ux]];
  for (const [ax, az] of ds) {
    const d = Math.abs((B.cx - A.cx) * ax + (B.cz - A.cz) * az);
    const ra = A.hx * Math.abs(A.ux * ax + A.uz * az) + A.hz * Math.abs(-A.uz * ax + A.ux * az);
    const rb = B.hx * Math.abs(B.ux * ax + B.uz * az) + B.hz * Math.abs(-B.uz * ax + B.ux * az);
    if (d > ra + rb) return false;
  }
  return true;
}
// 點到有向方塊的距離（在方塊裡面＝0）
function ptBoxDist(x, y, B) {
  const dx = x - B.cx, dz = y - B.cz, lx = dx * B.ux + dz * B.uz, lz = -dx * B.uz + dz * B.ux;
  return Math.hypot(Math.max(Math.abs(lx) - B.hx, 0), Math.max(Math.abs(lz) - B.hz, 0));
}
// 不能蓋房子、不能鋪路的區域：海＋沙灘、匹克球場、電影院、水果遊戲庭、貪吃蛇競技場、任務官
function keepBoxes() {
  const dm = (m, dw, dd) => [m.w ?? m.L ?? dw, m.d ?? m.W ?? dd];
  const [cw0, cd0] = dm(COURT, 170, 100), [iw, id] = dm(CIN, 260, 160), [fw, fd] = dm(HALL, 200, 150), [sw, sd] = dm(SNK, 220, 200);
  const X1 = SAND_E + 30;
  return [
    Object.assign(kbox((X1 - 8000) / 2, 0, (X1 + 8000) / 2, 8000), { beach: true }),   // 海＋沙灘（整條西邊緣）
    kbox(COURT.cx, COURT.cz, cw0 / 2 + 60, cd0 / 2 + 70),
    kbox(CIN.cx, CIN.cz + 20, iw / 2 + 40, id / 2 + 70),
    kbox(HALL.cx, HALL.cz + 15, fw / 2 + 50, fd / 2 + 65),
    kbox(SNK.cx, SNK.cz, sw / 2 + 70, sd / 2 + 70),
    kbox(NPC_STAND.x, NPC_STAND.y, 100, 100)
  ];
}

function mkLot(a, k, side) {
  const s = a.sOf(k), P = a.at(s), th = a.head(s), dx = Math.cos(th), dz = Math.sin(th), nx = -dz * side, nz = dx * side;
  const L = { arm: a, k, side, s, ax: P.x + nx * (EDGE + ZMAX), az: P.y + nz * (EDGE + ZMAX), phi: Math.atan2(-nx, -nz) };
  L.cs = Math.cos(L.phi); L.sn = Math.sin(L.phi);
  L.cx = L.ax + (ZMAX / 2) * L.sn; L.cz = L.az + (ZMAX / 2) * L.cs;
  L.box = { cx: L.cx, cz: L.cz, ux: L.cs, uz: -L.sn, hx: LOT_HALF + 8, hz: ZMAX / 2 + 4 };
  return L;
}

function layoutTown(n) {
  const KEEP = keepBoxes(), placed = [], lots = new Array(n).fill(null), spokes = ARM_DEFS.map(mkArm), arms = spokes.slice();
  const RATE = 0.09, LOOK = 40;
  const OFFS = []; for (let o = 0.15; o < 3.2; o += 0.15) OFFS.push(o);
  const stepTo = (h, t) => h + clamp(nrmA(t - h), -RATE, RATE);
  // 空間索引：道路點（格子 100）與庭院（格子 300），避免每次都掃全部
  const PG = new Map(), LG = new Map(), pk = (x, y, c) => Math.floor(x / c) * 100003 + Math.floor(y / c);
  const addPt = (q, a) => { q.arm = a; const k = pk(q.x, q.y, 100); let b = PG.get(k); if (!b) PG.set(k, b = []); b.push(q); };
  const addLot = L => { const k = pk(L.cx, L.cz, 300); let b = LG.get(k); if (!b) LG.set(k, b = []); b.push(L); };
  const mk = a => { a.onPt = addPt; addPt(a.pts[0], a); return a; };
  spokes.forEach(mk);
  const blockedPt = (a, x, y, s) => {
    for (const B of KEEP) if (!B.beach && ptBoxDist(x, y, B) < EDGE + 16) return true;
    const cx = Math.floor(x / 300), cy = Math.floor(y / 300);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const b = LG.get((cx + i) * 100003 + cy + j); if (b) for (const L of b) if (ptBoxDist(x, y, L.box) < (L.arm === a ? EDGE - 22 : EDGE + 14)) return true; }
    const gx = Math.floor(x / 100), gy = Math.floor(y / 100);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const b = PG.get((gx + i) * 100003 + gy + j); if (!b) continue;
      for (const q of b) {
        if (q.dead) continue; const dx = q.x - x, dz = q.y - y; if (dx * dx + dz * dz >= 10000) continue;
        const o = q.arm;
        if (o === a) { if (q.i < a.pts.length - 25) return true; }
        else if (a.ring && o.ring) { if (o.R !== a.R) return true; }
        else if (a.spoke && o.spoke) return true;
      }
    }
    if (s > 150 && Math.hypot(x - PLAZA.x, y - PLAZA.y) < RING_OUT + EDGE + 20 && a.spoke) return true;
    return false;
  };
  const simClear = (a, p, h0, tgt) => {
    let h = h0, x = p.x, y = p.y;
    for (let i = 1; i <= LOOK; i++) { h = stepTo(h, tgt); x += Math.cos(h) * 10; y += Math.sin(h) * 10; if (i % 2 === 0 && blockedPt(a, x, y, p.s + i * 10)) return i - 1; }
    return LOOK;
  };
  const steer = (arm, i) => {
    const p = arm.pts[i], h0 = i > 0 ? arm.pts[i - 1].h : arm.h0, d0 = arm.wantP(p);
    if (simClear(arm, p, h0, d0) === LOOK) return stepTo(h0, d0);
    let best = -1, bt = d0, bs = arm.pref;
    for (const o of OFFS) for (const sg of [arm.pref, -arm.pref]) {
      const tg = d0 + sg * o, c = simClear(arm, p, h0, tg);
      if (c === LOOK) { arm.pref = sg; return stepTo(h0, tg); }
      if (c > best) { best = c; bt = tg; bs = sg; }
    }
    arm.pref = bs; return stepTo(h0, bt);
  };
  spokes.forEach(a => { a.steer = steer; });

  /* 1) 主幹道：長度約到最外圈；撞到場館就在前一點停止 */
  const estJ = Math.ceil((-8 + Math.sqrt(64 + 32.8 * n)) / 16.4) + 1, Lsp = RING_R0 + RING_GAP * estJ - RING_OUT + 150;
  for (const a of spokes) {
    a.ensure(Lsp); let end = Lsp;
    for (const p of a.pts) { if (p.s > Lsp) break; if (p.s > 40 && KEEP.some(B => ptBoxDist(p.x, p.y, B) < EDGE + 6)) { end = Math.max(60, p.s - 30); break; } }
    a.roadLen = end; a.reach = end; a.rbS = [end]; a.maxK = -1;
  }

  /* 2) 環狀街：由內而外，每圈從正南方出發，順、逆時針各一條，輪流放住戶 */
  const corrOK = (a, s0, s1, other) => {
    for (let s = s0; s <= s1; s += 20) {
      const p = a.at(s);
      if (a.thAt(s) > Math.PI * 2 - 0.5 - (other ? other.thAt(other.reach) : 0)) return false;
      for (const B of KEEP) if (ptBoxDist(p.x, p.y, B) < EDGE + 12) return false;
      for (const L of placed) if (L.arm !== a && ptBoxDist(p.x, p.y, L.box) < EDGE + 10) return false;
    }
    return true;
  };
  const lotOK = L => {
    for (const B of KEEP) if (obbHit(L.box, B)) return false;
    const cx = Math.floor(L.cx / 300), cy = Math.floor(L.cz / 300);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const b = LG.get((cx + i) * 100003 + cy + j); if (b) for (const P of b) if (obbHit(L.box, P.box)) return false; }
    for (const a2 of arms) {
      if (a2 === L.arm || a2.reach <= 0) continue;
      for (const p of a2.pts) { if (p.s > a2.reach) break; if (Math.abs(p.x - L.cx) > 400 || Math.abs(p.y - L.cz) > 400) continue; if (ptBoxDist(p.x, p.y, L.box) < EDGE + 8) return false; }
    }
    for (const p of L.arm.pts) { if (Math.abs(p.s - L.s) > 700) continue; if (ptBoxDist(p.x, p.y, L.box) < EDGE - 22) return false; }
    return true;
  };
  let hi = 0;
  for (let j = 1; j <= RING_MAX && hi < n; j++) {
    const R = RING_R0 + RING_GAP * (j - 1), pair = [mkRing(R, 1, j), mkRing(R, -1, j)];
    pair.forEach(a => { a.steer = steer; mk(a); arms.push(a); });
    for (let k = 0; k < 400 && hi < n && pair.some(a => a.active); k++) {
      for (const a of pair) {
        if (!a.active || hi >= n) continue;
        const other = pair[a === pair[0] ? 1 : 0], tar = a.sOf(k) + LOT_HALF + 240;
        if (!corrOK(a, a.reach, tar, other)) { a.rewind(); if (!corrOK(a, a.reach, tar, other)) { a.active = false; continue; } }
        a.reach = Math.max(a.reach, tar);
        let got = 0;
        for (const side of [1, -1]) {
          if (hi >= n) break;
          const L = mkLot(a, k, side);
          if (lotOK(L)) { L.i = hi; lots[hi++] = L; placed.push(L); addLot(L); a.maxK = k; got++; }
        }
        if (got) a.empty = 0; else if (++a.empty >= 4) a.active = false;
      }
    }
    pair.forEach(a => { if (a.maxK >= 0) { a.roadLen = a.sOf(a.maxK) + LOT_HALF + 60; a.rbS = []; } });
  }
  return { arms: arms.filter(a => a.spoke || a.maxK >= 0), lots };
}


/* 房子外觀（不含裝潢；裝潢由地圖物件負責）：回傳 { g, eh, top, hw, hh } */
function houseGroup(tier, T) { return houseExterior(Bld, { solid: MAT, glass: MATG }, tier, T); }

/* 公共會議室（半開放，進入時屋頂變透明；室內畫面時屋頂隱藏、改顯示四面可壓低的牆） */
function pavilionGroup(T, anims) {
  const g = new THREE.Group(), L = (x, y) => [x - PC.x, y - PC.y];
  const put = (id, x, y, ry = 0) => { const m = MODEL[id].mk(T, {}), [a, b] = L(x, y); m.position.set(a, 3, b); m.rotation.y = ry; g.add(m); if (m.userData.upd) anims.push(m.userData.upd); };
  const pb = new Bld(); pb.box("#f6d365", 176, 2, 122, 0, 0, 0); pb.box("#d8d2c4", 170, 3, 116, 0, 0, 0); pb.box("#a3162f", 122, 3.6, 52, 0, 4, 0); g.add(pb.mesh());
  [[466, 34], [616, 34], [466, 132], [541, 132], [616, 132]].forEach(([x, y]) => put("pillar", x, y));
  put("screen", 541, 40); const scrM = g.children[g.children.length - 1];
  put("table", 541, 92); put("lantern", 500, 146); put("lantern", 582, 146);
  [505, 529, 553, 577].forEach(x => { put("chair", x, 66); put("chair", x, 104, Math.PI); });
  const x0 = -95, x1 = 95, z0 = -68, z1 = 68, eh = 49, yR = 73, ins = 46, b = new Bld([0, eh - 4, 0]);
  const A = [x0, eh, z0], B = [x1, eh, z0], Cc = [x1, eh, z1], D = [x0, eh, z1], R0 = [x0 + ins, yR, 0], R1 = [x1 - ins, yR, 0];
  b.quad("#8e1f1a", A, B, R1, R0); b.quad("#c4413a", D, Cc, R1, R0); b.tri("#a02a24", A, D, R0); b.tri("#b3322a", B, Cc, R1);
  b.box("#f6d365", x1 - x0 - 2 * ins + 4, 2.2, 2.2, 0, yR - 1, 0);
  for (const zz of [z0, z1]) b.box("#f6d365", x1 - x0, 1.8, 1.8, 0, eh - 1, zz);
  for (const xx of [x0, x1]) b.box("#f6d365", 1.8, 1.8, z1 - z0, xx, eh - 1, 0);
  const mat = MAT.clone(); mat.transparent = true; mat.side = THREE.DoubleSide;
  const rm = b.mesh(mat, false); rm.castShadow = false; g.add(rm);
  // 室內畫面用的四面牆（高 110，整面北牆放得下跟會議廳一樣寬的大螢幕）
  const walls = new THREE.Group(), wl = [], wm = new THREE.MeshLambertMaterial({ color: "#eadbb0" }), wg0 = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  [[0, -62.5, 184, 3, 0, -1], [0, 62.5, 184, 3, 0, 1], [-89.5, 0, 3, 124, -1, 0], [89.5, 0, 3, 124, 1, 0]].forEach(([x, z, w, d, nx, nz]) => {
    const m = new THREE.Mesh(wg0, wm); m.scale.set(w, 110, d); m.position.set(x, 3, z); m.receiveShadow = true; walls.add(m); wl.push({ mesh: m, nx, nz, h: 110 });
  });
  walls.userData.list = wl; walls.visible = false; g.add(walls);
  return { g, mat, walls, scr: scrM };
}

/* 釣竿（竿、釣線、浮標）：update(貓咪座標、面向、浮標座標、時間、是否咬餌) */
function mkRod() {
  const g = new THREE.Group(); g.visible = false;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 1, 6), new THREE.MeshLambertMaterial({ color: "#7a4a22" }));
  const flt = new THREE.Group();
  flt.add(new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshBasicMaterial({ color: "#ff4d4d" })));
  const tp = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffffff" })); tp.position.y = 1.1; flt.add(tp);
  const N = 8, lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: "#f4f4f4" })); line.frustumCulled = false;
  g.add(rod, flt, line);
  const Hh = new THREE.Vector3(), Tp = new THREE.Vector3(), Dv = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  g.userData.upd = (cx, cy, cz, yaw, fx, fz, t, bite) => {
    const sx = Math.sin(yaw), sz = Math.cos(yaw);
    Hh.set(cx + sx * 4, cy + 8, cz + sz * 4); Tp.set(Hh.x + sx * 8, Hh.y + 12, Hh.z + sz * 8);
    Dv.subVectors(Tp, Hh); const len = Dv.length(); rod.position.copy(Hh).addScaledVector(Dv, 0.5); rod.scale.set(1, len, 1); rod.quaternion.setFromUnitVectors(UP, Dv.normalize());
    const fy = 1.0 + (bite ? Math.sin(t / 50) * 0.9 - 0.9 : Math.sin(t / 420) * 0.3);
    flt.position.set(fx, fy, fz);
    const arr = lg.attributes.position.array, sag = bite ? 0.8 : 3.2;
    for (let i = 0; i < N; i++) { const u = i / (N - 1); arr[i * 3] = Tp.x + (fx - Tp.x) * u; arr[i * 3 + 1] = Tp.y + (fy + 0.8 - Tp.y) * u - Math.sin(Math.PI * u) * sag; arr[i * 3 + 2] = Tp.z + (fz - Tp.z) * u; }
    lg.attributes.position.needsUpdate = true;
  };
  return g;
}
const freeRod = g => g.traverse(x => { x.geometry?.dispose?.(); x.material?.dispose?.(); });
// 小魚（頭朝 +x）
function fishMesh(col) {
  const b = new Bld(); b.ell(col, 3.6, 1.7, 1.1, 0, 0, 0); b.cone(shade(col, 0.8), 1.7, 3, -4.6, -1.5, 0, 0, 0, -Math.PI / 2); b.ball("#ffffff", 0.55, 2, 0.4, 0.9); b.ball("#222222", 0.28, 2.2, 0.4, 1.05);
  return b.mesh(MAT, false);
}
// 寶箱（釣到寶箱時飛起來的模型）
function chestMesh() {
  const b = new Bld();
  b.box("#8a5a2a", 6, 3.4, 4, 0, 0, 0); b.box("#c9965a", 6.4, 1.6, 4.4, 0, 3.4, 0);
  b.box("#ffd24a", 1.2, 2.4, 4.6, 0, 2.4, 0); b.ball("#ffd24a", 0.7, 0, 3.6, 2.4);
  return b.mesh(MAT, false);
}

export function createTown(o) {
  const c = o.canvas; let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: c, antialias: true, powerPreference: "high-performance" }); }
  catch (e) { o.whereEl.textContent = "此裝置不支援 3D 畫面"; return { start() {}, stop() {}, destroy() { o.pickle?.destroy?.(); }, refresh() {}, goto() {}, beat() {} }; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  o.tagsEl.innerHTML = "";
  const ac = new AbortController(), sig = { signal: ac.signal };
  const SKYC = new THREE.Color("#a8dcff"), FOGO = new THREE.Fog("#a8dcff", 380, 1100);
  const scene = new THREE.Scene(); scene.background = SKYC; scene.fog = FOGO;
  const cam = new THREE.PerspectiveCamera(35, 0.6, 3, 9000);
  const hemi = new THREE.HemisphereLight("#d8efff", "#7bbf62", 1.05); scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff1d6", 1.35); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 10, far: 800 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.5;
  scene.add(sun, sun.target);
  const wxFx = createWeatherFx({ scene, sun, hemi, sky: SKYC, fog: FOGO });   // 即時天氣：峇株巴轄
  const lamps = createLamps(scene);                                              // 路燈：天暗、下雨時自動點亮
  const markGeo = new THREE.ConeGeometry(2.6, 6, 8).rotateX(Math.PI), markMat = new THREE.MeshBasicMaterial({ color: "#ffd24a" }), markMat2 = new THREE.MeshBasicMaterial({ color: "#cfe3ff" });
  const proxyMat = new THREE.MeshBasicMaterial({ color: "#000" });
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), gPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitV = new THREE.Vector3(), v3 = new THREE.Vector3();
  const T0 = Date.now(), ZMIN = 0.5, ZMAX_Z = 6, PMIN = 0.2, PMAX = 1.3, P0 = 0.62;
  // 所有泳池共用同一張水面貼圖；湖用自己的一張（重複次數不同）
  const wtex = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64; const x = cv.getContext("2d"); x.fillStyle = "#3fb6e0"; x.fillRect(0, 0, 64, 64); x.strokeStyle = "#8fe0ff"; x.lineWidth = 2;
    for (let k = 0; k < 4; k++) { x.beginPath(); for (let i = 0; i <= 64; i += 4) x.lineTo(i, 8 + k * 16 + Math.sin(i / 8 + k) * 3); x.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const waterMat = new THREE.MeshLambertMaterial({ map: wtex });
  const ltex = wtex.clone(); ltex.needsUpdate = true; ltex.wrapS = ltex.wrapT = THREE.RepeatWrapping; ltex.repeat.set(LAKE.rx * 2 / 34, LAKE.rz * 2 / 34);
  const lakeMat = new THREE.MeshLambertMaterial({ map: ltex, transparent: true, opacity: 0.82 });

  // 世界邊界（碰撞格子的原點）：住戶往北／西擴張時會變成負數
  let WX0 = 0, WX1 = TW, WY0 = 0, WY1 = 1000;
  let H = [], Hmap = new Map(), hv = "", grid = null, GWc = 0, GHc = 0, worldG = null, anims = [], lakeAnims = [], markers = [], seats = [], inter = [], doorOb = null, screenOb = null, stallOb = null, houseLabels = [], pavMat = null, pavO = 0.95;
  let lots = [], carObjs = [], fishSpots = [], lotPick = [];
  let plotObs = [], gs = "";                                  // 自己庭院的花圃互動點、花園狀態簽章
  let autoSpawn = null;   // 最近一次自動放置的位置
  let pos = { x: PLAZA.x, y: PLAZA.y + 70 }, path = [], yaw = 0, sitting = null, pendingSit = null, near = null, raf = 0, last = 0, areaName = "", lastBeat = 0, wasMoving = false, lastOcc = "", cw = 0, ch = 0, frameN = 0;
  let ang = 0, angT = 0, Z = 1, Zt = 1, pit = P0, pitT = P0, drag = null, pinch = null;
  let wasFpv = false, fpSaveZ = 1;                            // 電影院第一人稱：坐下前的縮放倍率（起身時還原）
  let drv = null, myAway = null, fs = null, fx = [];          // 開車、停在外面的車、釣魚、飛起來的魚
  const ptrs = new Map(), peers = new Map(), peerNow = new Map();
  let myRig = null, myKey = "", myEl = null, myRod = null;
  // 匹克球場（court.js 建立一次；每次 build() 重新登記碰撞、點擊區、箭頭與名牌）
  let court = null, courtG = null, courtWalk = false, fbl = 0, hadFocus = false, lastFc = null;
  const courtReg = { solids: [], proxies: [], markers: [], labels: [] };
  let fruity = null, fruG = null; const fruReg = { solids: [], proxies: [], markers: [], labels: [] };
  let npc = null, npcG = null; const npcReg = { solids: [], proxies: [], markers: [], labels: [] };
  let cinema = null, cinG = null; const cinReg = { solids: [], proxies: [], markers: [], labels: [] };
  let snake = null, snkG = null; const snkReg = { solids: [], proxies: [], markers: [], labels: [] };
  let music = null, chat = null;

  let meeting = null;   // 公共會議室視訊（meeting.js）
  let hoops = null, hoopG = null; const hpReg = { solids: [], proxies: [], markers: [], labels: [] };   // 投籃機（hoops.js）

  const mapCache = new Map();
  const mapFor = (tier, deco) => { const k = tier + "|" + deco; let m = mapCache.get(k); if (!m) { m = buildMap(tier, [], deco, true); mapCache.set(k, m); } return m; };

  /* 場館室內模式：走進公共會議室／電影院／水果遊戲庭／匹克球場時，整個畫面切成該場館的室內 */
  const INT_BG = new THREE.Color("#1d2536");
  let inVenue = false, curV = null, tgtV = null, venueT = 0, saveV = null, hid = [], pavG = null, pavWalls = null, pavScr = null, cutV = "", VL = null;
  const getVL = () => VL || (VL = (() => {
    const a = [];
    if (pavWalls) a.push({
      id: "plaza", cx: PLAZA.x, cz: PLAZA.y, hw: 65, hd: 45, w: 148, d: 104, h: 88, keep: pavG, group: null,
      walls: pavWalls.userData.list.map(w => ({ nx: w.nx, nz: w.nz, low: b => { w.mesh.scale.y = b ? 4 : w.h; } })),
      set: on => { pavWalls.visible = on; if (pavScr) pavScr.visible = !on; if (meeting) meeting.setHall(on); }
    });
    [cinema, fruity, court].forEach(m => { if (m && m.venue) a.push(m.venue); });
    return a;
  })());
  const vIn = (V, x, z, was) => { const e = was ? -5 : 2; return Math.abs(x - V.cx) < V.hw - e && Math.abs(z - V.cz) < V.hd - e; };
  const pinV = (x, z) => !curV || (Math.abs(x - curV.cx) < curV.hw + 8 && Math.abs(z - curV.cz) < curV.hd + 8);
  function hideOutdoors() {
    hid.forEach(m => { m.visible = true; }); hid = [];
    const gs2 = [courtG, fruG, npcG, cinG, snkG, hoopG];
    if (inHome) { gs2.forEach(g => { if (g) g.visible = false; }); return; }
    if (!curV) { gs2.forEach(g => { if (g) g.visible = true; }); if (pavWalls) pavWalls.visible = false; if (pavScr) pavScr.visible = true; return; }
    if (worldG) worldG.children.forEach(chd => { if (chd.visible && chd !== curV.keep && !chd.userData.keep) { chd.visible = false; hid.push(chd); } });
    gs2.forEach(g => { if (g) g.visible = g === curV.group; });
  }
  function applyVenue(V) {
    if (V && !curV) { saveV = { pitT, Zt }; pitT = pit = Math.max(pitT, 0.9); Zt = Z = 1; ang = angT; }
    else if (!V && curV && saveV) { pitT = pit = saveV.pitT; Zt = Z = saveV.Zt; ang = angT; saveV = null; }
    if (curV && curV !== V && curV.set) curV.set(false);
    curV = V; inVenue = !!V; hideOutdoors(); if (V && V.set) V.set(true);
    scene.background = V ? INT_BG : SKYC; scene.fog = V ? null : FOGO;
    root.classList.toggle("in-venue", !!V); near = null; cutV = ""; prompt();
  }
  function venueCut() {
    if (!curV || !curV.walls || !curV.walls.length) return; const cdx = Math.sin(ang), cdz = Math.cos(ang); let sg = "";
    curV.walls.forEach(w => { sg += (w.nx * cdx + w.nz * cdz) > 0.25 ? "1" : "0"; });
    if (sg === cutV) return; cutV = sg; curV.walls.forEach((w, i) => w.low(sg[i] === "1"));
  }

  const mkLabel = (txt, cls) => { const el = document.createElement("span"); el.className = "g-tag " + cls; el.textContent = txt; o.tagsEl.appendChild(el); return el; };
  const place = (el, x, y, z, show = true) => { v3.set(x, y, z).project(cam); const vis = show && v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05; el.style.display = vis ? "" : "none"; if (vis) { el.style.left = ((v3.x * 0.5 + 0.5) * 100) + "%"; el.style.top = ((-v3.y * 0.5 + 0.5) * 100) + "%"; } };
  function dispose(g) {
    g.traverse(x => {
      if (x.userData.keep) return;
      x.geometry?.dispose?.();
      const ms = Array.isArray(x.material) ? x.material : x.material ? [x.material] : [];
      ms.forEach(m => { if (m === MAT || m === MATG || m === proxyMat || m === waterMat || m === lakeMat) return; m.map?.dispose?.(); m.dispose?.(); });
    });
  }

  /* 庭院座標（自己的家地圖座標 X,Y）→ 世界座標 */
  const toW = (l, X, Y) => { const lx = (X - 320) * K, lz = (Y - Y0) * K; return { x: l.ax + lx * l.cs + lz * l.sn, z: l.az - lx * l.sn + lz * l.cs }; };

  /* 碰撞與尋路（格子原點在 WX0／WY0，北邊、西邊也能擴張） */
  const blocked = (x, y) => x < WX0 + 6 || x > WX1 - 6 || y < WY0 + 6 || y > WY1 - 6 || grid[Math.floor((y - WY0) / CS) * GWc + Math.floor((x - WX0) / CS)] === 1;
  const carBlocked = (x, y, fly) => x < WX0 + 14 || x > WX1 - 14 || y < WY0 + 14 || y > WY1 - 14 || (!fly && (onMountain(x, y) || blocked(x, y) || blocked(x + 9, y) || blocked(x - 9, y) || blocked(x, y + 9) || blocked(x, y - 9)));
  const markAA = r => { const i0 = Math.max(0, Math.floor((r[0] - R_BODY - WX0) / CS)), i1 = Math.min(GWc - 1, Math.floor((r[2] + R_BODY - WX0) / CS)), j0 = Math.max(0, Math.floor((r[1] - R_BODY - WY0) / CS)), j1 = Math.min(GHc - 1, Math.floor((r[3] + R_BODY - WY0) / CS)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) grid[j * GWc + i] = 1; };
  function markRect(l, r) {
    const cc = toW(l, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2), hx = (r[2] - r[0]) / 2 * K + R_BODY, hz = (r[3] - r[1]) / 2 * K + R_BODY, rad = Math.hypot(hx, hz);
    const i0 = Math.max(0, Math.floor((cc.x - rad - WX0) / CS)), i1 = Math.min(GWc - 1, Math.floor((cc.x + rad - WX0) / CS)), j0 = Math.max(0, Math.floor((cc.z - rad - WY0) / CS)), j1 = Math.min(GHc - 1, Math.floor((cc.z + rad - WY0) / CS));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = WX0 + i * CS + CS / 2 - cc.x, pz = WY0 + j * CS + CS / 2 - cc.z, lx = px * l.cs - pz * l.sn, lz = px * l.sn + pz * l.cs;
      if (Math.abs(lx) <= hx && Math.abs(lz) <= hz) grid[j * GWc + i] = 1;
    }
  }
  const los = (a, b) => { const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 3); for (let i = 1; i < n; i++) if (blocked(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)) return false; return true; };
  function findPath(sx, sy, tx, ty) {
    const ci = v => clamp(Math.floor((v - WX0) / CS), 0, GWc - 1), cj = v => clamp(Math.floor((v - WY0) / CS), 0, GHc - 1);
    const s = cj(sy) * GWc + ci(sx), goal = cj(ty) * GWc + ci(tx), prev = new Int32Array(GWc * GHc).fill(-2), q = [s]; prev[s] = -1;
    const ok = (i, j) => i >= 0 && j >= 0 && i < GWc && j < GHc && !grid[j * GWc + i];
    let best = s, bd = Infinity;
    for (let h = 0; h < q.length; h++) {
      const k = q[h], i = k % GWc, j = (k / GWc) | 0, d = Math.hypot(WX0 + i * CS + CS / 2 - tx, WY0 + j * CS + CS / 2 - ty);
      if (d < bd - 0.01) { bd = d; best = k; }
      if (k === goal) { best = k; break; }
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const ni = i + di, nj = j + dj, nk = nj * GWc + ni;
        if (!ok(ni, nj) || prev[nk] !== -2) continue; if (di && dj && !(ok(i + di, j) && ok(i, j + dj))) continue;
        prev[nk] = k; q.push(nk);
      }
    }
    const pts = []; for (let k = best; k !== -1; k = prev[k]) pts.push({ x: WX0 + (k % GWc) * CS + CS / 2, y: WY0 + ((k / GWc) | 0) * CS + CS / 2 });
    pts.reverse(); pts[0] = { x: sx, y: sy };
    if (!blocked(tx, ty) && ci(tx) === (best % GWc) && cj(ty) === ((best / GWc) | 0)) pts.push({ x: tx, y: ty });
    const out = []; let a = pts[0], i = 0;
    while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !los(a, pts[j])) j--; out.push(pts[j]); a = pts[j]; i = j; }
    return out;
  }

  /* ───────── 自己庭院的作物（真實花園進度；變動時只重畫這一小塊）───────── */
  const gsig = () => o.garden ? JSON.stringify(o.garden().plots.map(s => s ? s.p + ":" + s.w : 0)) : "";
  function fillPlants(l) {
    const pg = l.plantG; if (!pg || !o.garden) return;
    for (let k = pg.children.length - 1; k >= 0; k--) { const cd = pg.children[k]; pg.remove(cd); cd.geometry?.dispose?.(); }
    const gp = o.garden().plots;
    for (const pl of l.M.plots) {
      if (!pl.unlocked) continue;
      const s = gp[pl.i], P = s && PLANT_BY[s.p]; if (!P) continue;
      const pm = plantMesh(P, stageOf(s, P)); pm.position.set(pl.fx, 3, pl.fy); pg.add(pm);
    }
  }
  function refreshGarden() {
    const s = gsig(); if (s === gs) return; gs = s;
    const l = lots.find(x => x.mine); if (l && l.built) fillPlants(l);
  }

  /* ───────── 單一住戶的庭院（靠近時才建立）───────── */
  function buildLot(l) {
    const M = l.M, T = o.scenes[l.tier] || o.scenes[0];
    const g = new THREE.Group(); g.position.set(l.ax, 0, l.az); g.rotation.y = l.phi;
    const inner = new THREE.Group(); inner.scale.setScalar(K); inner.position.set(-320 * K, 0, -Y0 * K); g.add(inner);   // 內部使用「自己的家」的座標
    const an = [];
    // 地面：草坪、花園草皮、前庭小徑
    const fl = new Bld([0, -1e5, 0]), rect = (x0, z0, x1, z1, col, y) => fl.quad(col, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);
    rect(4, Y0, 636, Y1, l.mine ? "#a8dc7a" : "#5f8a45", 0.3);
    rect(10, 350 + GY, 630, 548 + GY, "#5ca24b", 0.6);
    rect(308, M.hy + M.hh, 332, Y1, "#cbbd9a", 0.9);
    inner.add(fl.mesh(MAT, false));
    // 房子（16 級外觀由 houses.js 產生）
    const hg = houseGroup(l.tier, T); hg.g.position.set(320, 0, M.hy + M.hh / 2); inner.add(hg.g);
    // 圍籬與花圃土壤
    const sb = new Bld();
    for (const w of M.walls) if (w.fence && !isGate(w)) sb.box("#b08a52", w.x1 - w.x0, 9, w.y1 - w.y0, w.cx, 0, w.cy);
    for (const pl of M.plots) if (pl.unlocked) { sb.box("#4a3320", 36, 3, 30, pl.fx, 0, pl.fy); sb.box("#7a5a36", 32, 3.6, 26, pl.fx, 0, pl.fy); for (let k = 0; k < 4; k++) sb.box("#6b4a2a", 28, 0.5, 1.6, pl.fx, 3.4, pl.fy - 9 + k * 6); }
    if (sb.i.length) inner.add(sb.mesh());
    // 泳池
    if (M.pool) {
      const p = M.pool, pw = p.x1 - p.x0, ph = p.y1 - p.y0, pb = new Bld(), mx = (p.x0 + p.x1) / 2, mz = (p.y0 + p.y1) / 2;
      pb.box("#e9e4d6", pw + 10, 2.6, 5, mx, 0, p.y0 - 2.5); pb.box("#e9e4d6", pw + 10, 2.6, 5, mx, 0, p.y1 + 2.5); pb.box("#e9e4d6", 5, 2.6, ph, p.x0 - 2.5, 0, mz); pb.box("#e9e4d6", 5, 2.6, ph, p.x1 + 2.5, 0, mz);
      inner.add(pb.mesh());
      const wg = new THREE.PlaneGeometry(pw, ph), uv = wg.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, uv.getX(q) * pw / 30, uv.getY(q) * ph / 30);
      const wm = new THREE.Mesh(wg, waterMat); wm.rotation.x = -Math.PI / 2; wm.position.set(mx, 1.5, mz); wm.receiveShadow = true; inner.add(wm);
    }
    // 庭院物件（噴泉、棕櫚、躺椅、雕像、路燈、信箱、裝潢、樹、水井、稻草人、溫室、風車…）
    for (const b of M.objs) {
      if (b.inside || b.garage || b.fy < Y0 - 6) continue;
      const m = b.art.mk(T, b); m.position.set(b.fx, 0, b.fy); inner.add(m); if (m.userData.upd) an.push(m.userData.upd);
    }
    // 花圃作物：自己的庭院＝真實花園進度；別人的＝依帳號固定的裝飾
    if (l.mine) { l.plantG = new THREE.Group(); inner.add(l.plantG); fillPlants(l); }
    else {
      const pool = PLANTS.filter(p => p.minRank <= l.tier);
      for (const pl of M.plots) {
        if (!pl.unlocked) continue;
        const r = hsh(l.h.uid + ":" + pl.i); if (r % 5 === 0) continue;
        const P = pool[(r >>> 3) % pool.length]; if (!P) continue; const pm = plantMesh(P, 2 + ((r >>> 9) % 3)); pm.position.set(pl.fx, 3, pl.fy); inner.add(pm);
      }
    }
    // 自己的家：房子可點擊（進入房子／學習分類／裝潢／車庫）、每個花圃可點擊、溫室／風車／信箱可點擊
    l.proxies = [];
    if (l.mine && doorOb) {
      const px = new THREE.Mesh(new THREE.BoxGeometry(M.hw, hg.top + 8, M.hh), proxyMat); px.position.set(320, (hg.top + 8) / 2, M.hy + M.hh / 2); px.visible = false; px.userData.ob = doorOb; inner.add(px); l.proxies.push(px);
    }
    if (l.mine) for (const ob of l.plotObs || []) {
      const px = new THREE.Mesh(new THREE.BoxGeometry(36, 16, 30), proxyMat); px.position.set(ob.pl.fx, 8, ob.pl.fy); px.visible = false; px.userData.ob = ob; inner.add(px); l.proxies.push(px);
    }
    if (l.mine) for (const ob of l.slotObs || []) {
      const b = ob.b, px = new THREE.Mesh(new THREE.BoxGeometry(Math.max(14, b.w * 1.1), b.h + 4, Math.max(16, b.fh + 10)), proxyMat);
      px.position.set(b.fx, (b.h + 4) / 2, b.fy); px.visible = false; px.userData.ob = ob; inner.add(px); l.proxies.push(px);
    }
    l.g = g; l.anims = an; l.built = true; worldG.add(g);
  }
  function unloadLot(l) { if (l.g) { worldG.remove(l.g); dispose(l.g); } l.g = null; l.built = false; l.proxies = []; l.plantG = null; l.anims = []; }

  /* ───────── 深海海灘：海、沙灘、棧橋、魚販攤位 ───────── */
  function stallMesh() {
    const g = new THREE.Group(), b = new Bld();
    b.box("#9c6a34", 46, 15, 16, 0, 0, 0); b.box("#c9965a", 50, 2.6, 20, 0, 15, 0);
    for (const x of [-22, 22]) for (const z of [-8, 8]) b.box("#7a4a22", 2.2, 28, 2.2, x, 0, z);
    for (let i = 0; i < 8; i++) b.box(i % 2 ? "#ffffff" : "#2f9fd0", 6.8, 1.4, 27, -24.5 + i * 7, 27.5, 1, 0.19, 0, 0);
    b.box("#2f6fb0", 30, 9, 1.5, 0, 17.6, 9.5); b.ell("#ffd24a", 5, 2.4, 1, -2, 22, 10.6); b.cone("#ffd24a", 2.2, 4, -8.4, 20, 10.6, 0, 0, Math.PI / 2); b.ball("#222", 0.5, 1.8, 22.6, 11.4);
    b.box("#8a5a2a", 11, 6, 8, -14, 17.6, -2); b.box("#8a5a2a", 11, 6, 8, 14, 17.6, -2);
    for (const x of [-16, -12, 12, 16]) b.ell("#9fd3e8", 2.6, 1.2, 1.4, x, 23.8, -2);
    g.add(b.mesh());
    [["#ff8a5c", -10], ["#e0a84a", 0], ["#6fa8a0", 10]].forEach(([col, x]) => { const f = fishMesh(col); f.scale.setScalar(0.9); f.position.set(x, 22.8, 9); f.rotation.z = 0.2; g.add(f); });
    g.position.set(STALL.x, 0, STALL.y);
    return g;
  }
  function buildLake(solids) {
    const g = new THREE.Group(), S0 = o.scenes[0];
    const z0 = WY0 - 1500, z1 = WY1 + 1500, zc = (z0 + z1) / 2, zl = z1 - z0;
    const flat = (col, xa, xb, y, mat) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(xb - xa, zl), mat || new THREE.MeshLambertMaterial({ color: col }));
      m.rotation.x = -Math.PI / 2; m.position.set((xa + xb) / 2, y, zc); m.receiveShadow = true; g.add(m); return m;
    };

    /* ── 無邊無際的深海：岸線以西一路到天邊（遠處交給霧，看起來就和天空融在一起）── */
    flat("#041f4e", SHORE - 14000, SHORE - 1600, 0.3);               // 最遠的深海
    flat("#0a3f7a", SHORE - 1600, SHORE, 0.2);                       // 水底（讓魚游在水下）
    const gc = document.createElement("canvas"); gc.width = 256; gc.height = 4; const gx = gc.getContext("2d"), gr = gx.createLinearGradient(0, 0, 256, 0);
    [[0, "#041f4e"], [0.4, "#0a4590"], [0.72, "#1580c8"], [0.88, "#2fb6dc"], [0.96, "#6fe0d8"], [1, "#a9f0e2"]].forEach(([p, c]) => gr.addColorStop(p, c));
    gx.fillStyle = gr; gx.fillRect(0, 0, 256, 4);
    const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace;
    const sea = flat(null, SHORE - 1600, SHORE, 0.32, new THREE.MeshLambertMaterial({ map: gt, transparent: true, opacity: 0.86 })); sea.renderOrder = 1;   // 岸邊淺青綠 → 遠處深藍
    // 波紋
    const wc = document.createElement("canvas"); wc.width = wc.height = 128; const wx = wc.getContext("2d"); wx.strokeStyle = "rgba(255,255,255,.7)"; wx.lineWidth = 2;
    for (let k = 0; k < 4; k++) { wx.beginPath(); for (let x = 0; x <= 128; x += 4) wx.lineTo(x, 16 + k * 32 + Math.sin(x / 10 + k * 2) * 4); wx.stroke(); }
    const wt = new THREE.CanvasTexture(wc); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.colorSpace = THREE.SRGBColorSpace; wt.repeat.set(1600 / 90, zl / 90);
    const wv = flat(null, SHORE - 1600, SHORE, 0.34, new THREE.MeshBasicMaterial({ map: wt, transparent: true, opacity: 0.22, depthWrite: false })); wv.renderOrder = 2;
    lakeAnims.push(t => { wt.offset.x = (t / 9000) % 1; wt.offset.y = (t / 5000) % 1; });
    // 海浪泡沫（兩道，一前一後推上沙灘）
    const foams = [0, 1].map(k => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, zl), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.6, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(SHORE, 0.37 + k * 0.01, zc); m.scale.set(7, 1, 1); m.renderOrder = 3; g.add(m); return m;
    });
    lakeAnims.push(t => foams.forEach((f, k) => { const s = Math.sin(t / 900 + k * 2.4); f.position.x = SHORE - 8 + s * 9 + k * 10; f.scale.x = 5 + (s + 1) * 3; f.material.opacity = 0.2 + 0.4 * (0.5 + 0.5 * Math.cos(t / 900 + k * 2.4)); }));

    /* ── 沙灘（貼著城市邊緣，南北一路延伸）＋濕沙＋海濱步道 ── */
    flat("#f1e3b4", SHORE, SAND_E, 0.25);
    flat("#d8c18a", SHORE, SHORE + 26, 0.27);
    flat("#e4d29c", SHORE + 26, SHORE + 40, 0.26);
    flat("#d8d2c4", SAND_E, SAND_E + 40, 0.2);                        // 海濱步道（街道盡頭接到這裡）
    flat("#b9b2a0", SAND_E + 38, SAND_E + 42, 0.22);

    /* ── 長木棧橋：從沙灘一路伸進大海，盡頭是寬平台 ── */
    const pb = new Bld(), xe = SHORE - PIER.len, plankEnd = xe + PIER.endlen;
    pb.box("#b07a3e", 14.6, 1.6, PIER.hw * 2, SHORE + 3, 1.2, PIER.z, 0, 0, -0.28);                    // 岸邊斜坡
    for (let x = xe; x < SHORE - 4; x += 8) { const xc = x + 4, hz = xc < plankEnd ? PIER.endhw : PIER.hw; pb.box((((x - xe) / 8) | 0) % 2 ? "#b07a3e" : "#a56f34", 8.2, 1.6, hz * 2, xc, PIER.h - 1.6, PIER.z); }
    const rail = (xa, xb, z) => { pb.box("#7a4a22", xb - xa, 1.2, 1.2, (xa + xb) / 2, PIER.h + 6.6, z); pb.box("#7a4a22", xb - xa, 1, 1, (xa + xb) / 2, PIER.h + 3.2, z); for (let x = xa; x <= xb; x += 16) pb.box("#6b4426", 1.8, 7.6, 1.8, x, PIER.h, z); };
    for (const s of [-1, 1]) {
      rail(plankEnd, SHORE - 6, PIER.z + s * PIER.hw); rail(xe + 4, plankEnd, PIER.z + s * PIER.endhw);
      pb.box("#7a4a22", 1.2, 1.2, PIER.endhw - PIER.hw, plankEnd, PIER.h + 6.6, PIER.z + s * (PIER.hw + PIER.endhw) / 2);
    }
    pb.box("#7a4a22", 1.2, 1.2, PIER.endhw * 2, xe + 4, PIER.h + 6.6, PIER.z);
    for (let x = xe + 6; x < SHORE - 6; x += 24) for (const s of [-1, 1]) pb.cyl("#4a2f18", 1.6, 11, x, -7, PIER.z + s * (x < plankEnd ? PIER.endhw - 3 : PIER.hw - 2));   // 水中的橋墩
    pb.cyl("#6b4426", 1.2, 24, xe + 10, PIER.h, PIER.z); pb.ball("#ffe58a", 3, xe + 10, PIER.h + 26, PIER.z);   // 盡頭的燈
    for (let x = SHORE - 80; x > xe + 60; x -= 70) for (const s of [-1, 1]) { const m = MODEL.lamp.mk(S0, {}); m.position.set(x, PIER.h, PIER.z + s * (PIER.hw - 1)); m.scale.setScalar(0.6); g.add(m); }
    g.add(pb.mesh());

    /* ── 沙灘上的東西 ── */
    const sb = new Bld();
    // 水邊礁石（岸上與淺水）
    for (let k = 0; k < 40; k++) {
      const r = hsh("rock" + k), z = z0 + 1500 + (r % 1000) / 1000 * (WY1 - WY0), s = 2 + (r % 30) / 10;
      if (Math.abs(z - PIER.z) < 50) continue;
      sb.ell(shade("#8f98a3", 0.8 + (r % 25) / 100), s, s * 0.62, s * 0.9, SHORE + ((r >>> 5) % 50) - 30, 0.9, z, 0, (r >>> 3) % 6, 0);
    }
    // 貝殼、海星、漂流木
    for (let k = 0; k < 60; k++) {
      const r = hsh("shell" + k), x = SHORE + 20 + (r % 170), z = 30 + ((r >>> 8) % 430), kind = (r >>> 4) % 3;
      if (Math.abs(x - STALL.x) < 30 && Math.abs(z - STALL.y) < 24) continue;
      if (kind === 0) sb.ell(["#ffd7e0", "#fff1d6", "#ffc9a8"][(r >>> 6) % 3], 1.5, 0.8, 1.2, x, 0.6, z, 0, r % 6, 0);
      else if (kind === 1) { for (let q = 0; q < 5; q++) { const b2 = q * Math.PI * 2 / 5; sb.ell("#ff8a5c", 1.9, 0.35, 0.65, x + Math.cos(b2) * 1.7, 0.55, z + Math.sin(b2) * 1.7, 0, -b2, 0); } sb.ball("#ff8a5c", 0.9, x, 0.7, z); }
      else sb.box("#a98a5a", 7, 1.1, 1.3, x, 0.3, z, 0, r % 6, 0.05);
    }
    // 告示牌、沙堡
    sb.box("#8a5a2a", 1.6, 12, 1.6, SAND_E - 14, 0, 290); sb.box("#c9965a", 16, 7, 1.4, SAND_E - 14, 9, 290); sb.ell("#2f9fd0", 4.2, 1.8, 1, SAND_E - 16, 12.6, 291.2); sb.cone("#2f9fd0", 1.6, 3, SAND_E - 21, 11, 291.2, 0, 0, -Math.PI / 2);
    { const x = 470, z = 305; sb.cyl("#e8d296", 6, 4, x, 0.3, z); sb.cyl("#e8d296", 2.2, 6, x - 5, 0.3, z); sb.cyl("#e8d296", 2.2, 6, x + 5, 0.3, z); sb.cone("#e8d296", 2.4, 3, x - 5, 6.3, z); sb.cone("#e8d296", 2.4, 3, x + 5, 6.3, z); sb.box("#ff4d6d", 0.3, 5, 2, x, 7, z); }
    // 遮陽傘＋毛巾
    [[470, 140, "#ff5a7a"], [520, 330, "#2f9fd0"], [470, 380, "#ffd24a"], [560, 110, "#7be37b"], [510, 60, "#ff8a5c"], [545, 420, "#c77dff"]].forEach(([x, z, col], k) => {
      sb.cyl("#8a5a2a", 0.7, 26, x, 0, z); sb.cone(col, 14, 8, x, 22, z); sb.cone("#ffffff", 8, 4.6, x, 24.6, z); sb.ball(col, 1, x, 31, z);
      sb.box(k % 2 ? "#ff8a5c" : "#ffffff", 18, 0.5, 9, x - 4, 0.3, z + 10, 0, 0.3, 0);
      solids.push([x - 2, z - 2, x + 2, z + 2]);
    });
    g.add(sb.mesh());
    // 躺椅（面向大海）
    [[452, 156], [504, 346], [452, 396], [548, 126]].forEach(([x, z]) => { if (!MODEL.deckchair) return; const m = MODEL.deckchair.mk(S0, {}); m.position.set(x, 0, z); m.rotation.y = Math.PI / 2; g.add(m); solids.push([x - 9, z - 5, x + 9, z + 5]); });
    // 沙灘東緣的棕櫚樹（沿著整條海灘）
    for (let z = WY0 + 40, n = 0; z < WY1 && n < 40; z += 110, n++) {
      if (Math.abs(z - STALL.y) < 50) continue;
      const x = SAND_E - 26 + ((hsh("pz" + z) % 20) - 10), m = (MODEL.palm || MODEL.tree).mk(S0, {}); m.position.set(x, 0, z); m.scale.setScalar(0.95 + (n % 3) * 0.1); g.add(m); solids.push([x - 5, z - 5, x + 5, z + 5]);
      if (m.userData.upd) lakeAnims.push(m.userData.upd);
    }
    // 魚販攤位
    g.add(stallMesh()); solids.push([STALL.x - 26, STALL.y - 12, STALL.x + 26, STALL.y + 12]);

    /* ── 海裡的生物與遠方的帆船 ── */
    ["#ff8a5c", "#ffd24a", "#e0a84a", "#9fd3e8", "#ff6a4a", "#7be3d0", "#e58aa8", "#c9b27a"].forEach((col, k) => {
      const m = fishMesh(col); m.scale.setScalar(1.1); g.add(m);
      const dir = k % 2 ? 1 : -1, w = 0.00022 * (1 + (k % 3) * 0.35) * dir, A = 60 + (k % 4) * 35, B = 90 + (k % 3) * 50, cx = SHORE - 110 - (k % 4) * 50;
      lakeAnims.push(t => { const a = k * 0.8 + t * w; m.position.set(cx + A * Math.cos(a), 0.26, BEACH_Z + B * Math.sin(a)); m.rotation.y = Math.atan2(-(B * Math.cos(a) * dir), -(A * Math.sin(a) * dir)); });
    });
    ["#4aa3ff", "#b57bff", "#5fd3c8"].forEach((col, k) => {      // 深海大魚
      const m = fishMesh(col); m.scale.setScalar(3); g.add(m);
      const A = 120, B = 200, cx = SHORE - 420 - k * 140, w = 0.00012 * (k % 2 ? 1 : -1);
      lakeAnims.push(t => { const a = k * 2 + t * w; m.position.set(cx + A * Math.cos(a), 0.26, BEACH_Z + B * Math.sin(a)); m.rotation.y = Math.atan2(-(B * Math.cos(a) * Math.sign(w)), -(A * Math.sin(a) * Math.sign(w))); });
    });
    const sail = (bx, bz, amp, sp, k, sc) => {
      const b = new Bld(); b.box("#8a5a2a", 14, 3, 5, 0, 0, 0); b.box("#a56f34", 10, 1.5, 6, -1, 3, 0); b.cyl("#6b4426", 0.5, 18, 0, 3, 0); b.box("#ffffff", 0.4, 14, 8, 0, 6, 0.4); b.box("#ff4d6d", 0.5, 3, 3, 0, 19, 0);
      const m = b.mesh(MAT, false); m.scale.setScalar(sc); g.add(m);
      lakeAnims.push(t => { const a = t * sp + k, dz = Math.cos(a) * sp * amp; m.position.set(bx, 0.5 + Math.sin(t / 500 + k) * 0.4, bz + amp * Math.sin(a)); m.rotation.y = dz > 0 ? -Math.PI / 2 : Math.PI / 2; m.rotation.x = Math.sin(t / 650 + k) * 0.06; });
    };
    sail(SHORE - 330, BEACH_Z, 160, 0.00016, 0, 1.4); sail(SHORE - 620, BEACH_Z - 60, 260, 0.00011, 2, 2.2); sail(SHORE - 950, BEACH_Z + 40, 340, 0.00008, 4, 3.2);
    worldG.add(g);
  }

  /* ───────── 建立整個住宅區（住戶名單改變時重建）───────── */
  function build() {
    H = o.houses(); hv = o.houseVer(); Hmap = new Map(H.map(h => [h.uid, h]));
    lots.forEach(unloadLot); lots = [];
    if (worldG) { scene.remove(worldG); dispose(worldG); }
    houseLabels.forEach(x => x.el.remove()); houseLabels = [];
    worldG = new THREE.Group(); scene.add(worldG); worldG.visible = !inHome; anims = []; lakeAnims = []; markers = []; seats = []; doorOb = null; screenOb = null; stallOb = null; carObjs = []; fishSpots = []; lotPick = []; plotObs = []; slotObs = [];
    const S0 = o.scenes[0];

    /* 佈局：四條街分配住戶，並算出每條街的長度、圓環位置 */
    const layout = layoutTown(H.length), arms = layout.arms;
    for (const a of arms) {
      a.ensure(a.roadLen + 20); a.rd = a.pts.filter(p => p.s <= a.roadLen);
      a.nearRb = s => a.rbS.some(r => Math.abs(s - r) < 85);
    }

    // 世界邊界：涵蓋所有庭院與街道，再加一圈緩衝
    { let mnx = 0, mxx = TW, mny = 0, mxy = 1000;
      layout.lots.forEach(L => { if (!L) return; const r = LOT_HALF + ZMAX + 60; mnx = Math.min(mnx, L.cx - r); mxx = Math.max(mxx, L.cx + r); mny = Math.min(mny, L.cz - r); mxy = Math.max(mxy, L.cz + r); });
      arms.forEach(a => a.rd.forEach((e, i) => { if (i % 5) return; mnx = Math.min(mnx, e.x - 160); mxx = Math.max(mxx, e.x + 160); mny = Math.min(mny, e.y - 160); mxy = Math.max(mxy, e.y + 160); }));
      WX0 = Math.min(0, Math.floor((mnx - 100) / CS) * CS); WY0 = Math.min(0, Math.floor((mny - 100) / CS) * CS);
      WX1 = Math.max(TW, Math.ceil((mxx + 100) / CS) * CS); WY1 = Math.max(1000, Math.ceil((mxy + 100) / CS) * CS); }
    placeMountain(PLAZA.x + 600, WY0 - MT.R - 60);
    WX0 = Math.min(WX0, Math.floor((MT.x - MT.R - 100) / CS) * CS); WX1 = Math.max(WX1, Math.ceil((MT.x + MT.R + 100) / CS) * CS); WY0 = Math.floor((MT.z - MT.R - 60) / CS) * CS;
    GWc = Math.ceil((WX1 - WX0) / CS); GHc = Math.ceil((WY1 - WY0) / CS); grid = new Uint8Array(GWc * GHc);
    const proxy = (ob, w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), proxyMat); m.position.set(x, y, z); m.visible = false; m.userData.ob = ob; worldG.add(m); lotPick.push(m); };
    const addMarker = (ob, top, mat = markMat) => { const m = new THREE.Mesh(markGeo, mat); m.userData.keep = true; m.visible = false; worldG.add(m); markers.push({ ob, m, top }); };
    const solids = [];

    /* 地面（大草地） */
    const gwid = WX1 - WX0 + 1600, ghei = WY1 - WY0 + 1600;
    worldG.add(groundMesh(gwid, ghei, (WX0 + WX1) / 2, (WY0 + WY1) / 2));
    worldG.add(buildMountain());
    houseLabels.push({ el: mkLabel("⛰ 登山口", "obj"), x: MT.x, y: 62, z: trailStart().y }, { el: mkLabel("🚩 山頂觀景台", "obj"), x: MT.x, y: MT.H + 56, z: MT.z });

    /* 道路：每條街的人行道、柏油路面、中線；廣場圓環；各街盡頭與途中的迴轉道 */
    const rb = new Bld([0, -1e5, 0]);
    const ribbon = (a, hw, y, col, i0, i1, stepI = 1) => {
      const rd = a.rd;
      for (let i = i0; i < i1; i += stepI) {
        const p = rd[i], q = rd[Math.min(rd.length - 1, i + (stepI > 1 ? 2 : 1))];
        const np = a.head(p.s), nq = a.head(q.s), ax = -Math.sin(np), az = Math.cos(np), bx = -Math.sin(nq), bz = Math.cos(nq);
        rb.quad(col, [p.x + ax * hw, y, p.y + az * hw], [p.x - ax * hw, y, p.y - az * hw], [q.x - bx * hw, y, q.y - bz * hw], [q.x + bx * hw, y, q.y + bz * hw]);
      }
    };
    const annulus = (r0, r1, y, col, N = 56) => { for (let k = 0; k < N; k++) { const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2, P = (r, a) => [PLAZA.x + Math.cos(a) * r, y, PLAZA.y + Math.sin(a) * r]; rb.quad(col, P(r0, a0), P(r1, a0), P(r1, a1), P(r0, a1)); } };
    const discAt = (cx, cz, r, y, col, N = 40) => { for (let k = 0; k < N; k++) { const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2; rb.tri(col, [cx, y, cz], [cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r], [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r]); } };
    for (const a of arms) {
      ribbon(a, EDGE, 0.06, "#d8d2c4", 0, a.rd.length - 1);
      ribbon(a, ROAD_HW, 0.1, "#8e949e", 0, a.rd.length - 1);
      for (let i = 4; i < a.rd.length - 4; i += 4) if (!a.nearRb(a.rd[i].s)) ribbon(a, 0.8, 0.14, "#f0d9a5", i, i + 1, 2);
    }
    discAt(PLAZA.x, PLAZA.y, RING_IN, 0.05, "#cfc8b8");
    annulus(RING_IN, RING_OUT + 12, 0.06, "#d8d2c4"); annulus(RING_IN + 6, RING_OUT, 0.1, "#8e949e");
    for (const a of arms) a.rbS.forEach(s => { const P = a.at(s); discAt(P.x, P.y, 76, 0.07, "#d8d2c4"); discAt(P.x, P.y, 64, 0.11, "#8e949e"); discAt(P.x, P.y, 24, 0.15, "#78c45f"); });
    // 場所之間的小徑（比柏油路面低一點點，經過街道時會被路面蓋住）
    const D45 = (RING_OUT + 3) * Math.SQRT1_2, TRAIL_X = PLAZA.x + 370, FRU_Z = HALL.cz + HALL.d / 2 + 30, SNK_Z = COURT.cz + 110;
    const trails = [
      [[PLAZA.x + RING_OUT + 3, PLAZA.y], [TRAIL_X, PLAZA.y]],
      [[TRAIL_X, PLAZA.y], [TRAIL_X, CIN_STAND.y + 4], [CIN.cx, CIN_STAND.y + 4]],
      [[TRAIL_X, PLAZA.y], [TRAIL_X, COURT.cz], [COURT.cx - COURT.L / 2 - 14, COURT.cz]],
      [[PLAZA.x - D45, PLAZA.y - D45], [PLAZA.x - D45 - 30, PLAZA.y - D45 - 30], [TRAIL_W, PLAZA.y - D45 - 30], [TRAIL_W, FRU_Z], [HALL.cx, FRU_Z]],
      [[TRAIL_X, COURT.cz], [TRAIL_X, SNK_Z], [SNK_STAND.x, SNK_Z], [SNK_STAND.x, SNK_STAND.y]],
      [[SAND_E + 40, BEACH_Z], [SAND_E + 130, BEACH_Z]]
    ];
    const TW_ = 24, trailLamps = [];
    trails.forEach(pts => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.01) continue;
        const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, nx = -dz * TW_ / 2, nz = dx * TW_ / 2;
        rb.quad("#d8c89a", [a[0] + nx, 0.08, a[1] + nz], [a[0] - nx, 0.08, a[1] - nz], [b[0] - nx, 0.08, b[1] - nz], [b[0] + nx, 0.08, b[1] + nz]);
        if (i > 0) discAt(a[0], a[1], TW_ / 2, 0.08, "#d8c89a", 16);
        for (let s = 50; s < len - 20; s += 130) { const side = trailLamps.length % 2 ? -1 : 1; trailLamps.push({ x: a[0] + dx * s - dz * side * (TW_ / 2 + 9), z: a[1] + dz * s + dx * side * (TW_ / 2 + 9) }); }
      }
    });
    worldG.add(rb.mesh(MAT, false));
    for (const a of arms) a.rbS.forEach(s => { const P = a.at(s), m = MODEL.tree.mk(S0, {}); m.position.set(P.x, 0, P.y); m.scale.setScalar(0.8); worldG.add(m); solids.push([P.x - 24, P.y - 24, P.x + 24, P.y + 24]); });

    /* 街邊的樹與路燈（兩戶之間） */
    for (const a of arms) for (let k = 0; k <= a.maxK; k++) {
      const s = a.sOf(k) + a.pitch / 2; if (s > a.roadLen - 40) continue;
      const P = a.at(s), th = a.head(s), dx = Math.cos(th), dz = Math.sin(th);
      [1, -1].forEach(side => {
        const x = P.x + (-dz * side) * 38, z = P.y + (dx * side) * 38, id = (side === 1) === (k % 2 === 0) ? "tree" : "lamp";
        const m = MODEL[id].mk(S0, {}); m.position.set(x, 0, z); m.scale.setScalar(0.8); worldG.add(m); solids.push([x - 4, z - 4, x + 4, z + 4]);
      });
    }

    /* 路燈 */
    {
      const lp = [];
      for (const a of arms) for (let s = 50, k = 0; s < a.roadLen; s += 90, k++) { if (a.nearRb(s)) continue; const P = a.at(s), th = a.head(s), side = k % 2 ? -1 : 1; lp.push({ x: P.x - Math.sin(th) * side * 44, z: P.y + Math.cos(th) * side * 44 }); }
      for (let a = 0; a < 8; a++) { const t = a * Math.PI / 4 + Math.PI / 8; lp.push({ x: PLAZA.x + Math.cos(t) * 178, z: PLAZA.y + Math.sin(t) * 178 }); }
      lp.push({ x: PLAZA.x, z: PLAZA.y - 10 }, { x: NPC_STAND.x - 30, z: 336 }, { x: NPC_STAND.x + 30, z: 336 });
      trailLamps.forEach(p => lp.push(p));
      [[CIN.cx - 116, 168], [CIN.cx + 132, 150], [COURT.cx - 80, COURT.cz + 67], [COURT.cx + 80, COURT.cz + 67], [HALL.cx - 75, HALL.cz + 57], [HALL.cx + 75, HALL.cz + 57], [HALL.cx, HALL.cz - 45], [SAND_E + 20, 80], [SAND_E + 20, 200], [SAND_E + 20, 320], [SAND_E + 20, 440], [500, 150], [500, 350]].forEach(([x, z]) => lp.push({ x, z }));
      lamps.setPoints(lp);
      lamps.setRoad(arms.map(a => a.rd.map(p => ({ x: p.x, z: p.y }))));
      lamps.setSpots([{ x: PLAZA.x, z: PLAZA.y, r: 250 }, { x: COURT.cx, z: COURT.cz, r: 170 }, { x: CIN.cx, z: CIN.cz + 40, r: 190 }, { x: HALL.cx, z: HALL.cz + 20, r: 150 }, { x: NPC_STAND.x, z: 312, r: 110 }, { x: SAND_E - 60, z: BEACH_Z, r: 260 }, { x: SNK.cx, z: SNK.cz, r: 220 }]);
    }

    /* 廣場：公共會議室與周圍的樹（四條街的出口不種樹） */
    const pv = pavilionGroup(S0, anims); pv.g.scale.setScalar(PK); pv.g.position.set(PLAZA.x, 0, PLAZA.y); worldG.add(pv.g); pavMat = pv.mat; pavG = pv.g; pavWalls = pv.walls; pavScr = pv.scr;
    const R = (cx, cy, hx, tp, bt) => { const [a, b] = W(cx, cy); return [a - hx * PK, b - tp * PK, a + hx * PK, b + bt * PK]; };
    [[466, 34], [616, 34], [466, 132], [541, 132], [616, 132]].forEach(([x, y]) => solids.push(R(x, y, 5, 5, 5)));
    solids.push(R(541, 92, 48, 14, 2), R(541, 40, 30, 6, 4));
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2; if (k === 0 || arms.some(r => Math.abs(Math.atan2(Math.sin(a - r.base), Math.cos(a - r.base))) < 0.5)) continue;
      const x = PLAZA.x + Math.cos(a) * (RING_OUT + 40), z = PLAZA.y + Math.sin(a) * (RING_OUT + 40), m = MODEL.tree.mk(S0, {}); m.position.set(x, 0, z); m.scale.setScalar(0.8); worldG.add(m); solids.push([x - 5, z - 5, x + 5, z + 5]);
    }
    houseLabels.push({ el: mkLabel("🏛 公共會議室", "obj"), x: PLAZA.x, y: 62, z: PLAZA.y });
    for (let k = 1; k <= 8; k++) { const [wx, wz] = W(505 + 24 * ((k - 1) % 4), k <= 4 ? 66 : 104), ob = { seat: k, sx: wx, sy: wz, fx: wx, fz: wz }; seats.push(ob); proxy(ob, 12, 18, 12, wx, 9, wz); addMarker(ob, 22, markMat2); }
    { const [wx, wz] = W(541, 40), [fx0, fz0] = W(541, 58); screenOb = { screen: 1, sx: fx0, sy: fz0, fx: wx, fz: wz }; proxy(screenOb, 60 * PK, 40, 12, wx, 22, wz); addMarker(screenOb, 46); }

    /* 深海海灘 */
    buildLake(solids);
    // 海：岸線以西不能走（棧橋除外）
    for (let j = 0; j < GHc; j++) for (let i = 0; i < GWc; i++) {
      const cx = WX0 + i * CS + CS / 2, cz = WY0 + j * CS + CS / 2;
      if (cx < SHORE - 6 && !pierCell(cx, cz)) grid[j * GWc + i] = 1;
    }
    for (let j = 0; j < GHc; j++) for (let i = 0; i < GWc; i++) if (mountainBlocked(WX0 + i * CS + CS / 2, WY0 + j * CS + CS / 2)) grid[j * GWc + i] = 1;
    // 釣魚點：沙灘岸邊、棧橋兩側、棧橋盡頭
    [90, -90, 170, -170, 250, -250].forEach(dz => fishSpots.push({ fishspot: 1, name: "海灘釣魚點", sx: SHORE + 6, sy: BEACH_Z + dz, wx: SHORE - 50, wy: BEACH_Z + dz }));
    for (let x = SHORE - 60; x > SHORE - PIER.len + 60; x -= 70) [-1, 1].forEach(s => fishSpots.push({ fishspot: 1, name: "棧橋釣魚點", sx: x, sy: BEACH_Z + s * (PIER.hw - 5), wx: x, wy: BEACH_Z + s * (PIER.hw + 46) }));
    { const ex = SHORE - PIER.len + 12; [-1, 0, 1].forEach(s => fishSpots.push({ fishspot: 1, name: "棧橋盡頭釣魚點", sx: ex, sy: BEACH_Z + s * 26, wx: ex - 60, wy: BEACH_Z + s * 34 })); }
    fishSpots.forEach(s => { s.fx = s.sx; s.fz = s.sy; s.r = 14; addMarker(s, 20); });
    stallOb = { stall: 1, sx: STALL.x, sy: STALL.y + 28, fx: STALL.x, fz: STALL.y, r: 20 }; addMarker(stallOb, 40);
    houseLabels.push({ el: mkLabel("🏖 深海海灘釣魚區", "obj"), x: SHORE + 40, y: 30, z: BEACH_Z + 70 }, { el: mkLabel("🐟 魚販", "obj"), x: STALL.x, y: 40, z: STALL.y });

    /* 各場館：重新登記碰撞、點擊區、箭頭與名牌（本體 3D 模型是各自的群組，不隨 build 重建） */
    [courtReg, fruReg, npcReg, cinReg, snkReg, hpReg].forEach((reg, ri) => {
      const mod = [court, fruity, npc, cinema, snake, hoops][ri]; if (!mod) return;
      reg.solids.forEach(r => solids.push(r));
      reg.proxies.forEach(a => proxy(...a));
      reg.markers.forEach(a => addMarker(...a));
      reg.labels.forEach(([t, x, y, z]) => houseLabels.push({ el: mkLabel(t, "obj"), x, y, z }));
    });

    const busy = new Set(), mark = (x, z, r) => { for (let i = Math.floor((x - r) / 16); i <= Math.floor((x + r) / 16); i++) for (let j = Math.floor((z - r) / 16); j <= Math.floor((z + r) / 16); j++) busy.add(i + "," + j); };
    arms.forEach(a => { a.rd.forEach(p => mark(p.x, p.y, EDGE + 4)); a.rbS.forEach(s => { const P = a.at(s); mark(P.x, P.y, 80); }); });
    trails.forEach(t => t.slice(1).forEach((b, i) => { const a = t[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12); for (let k = 0; k <= n; k++) mark(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, TW_ / 2 + 4); }));
    const venues = [[COURT.cx, COURT.cz, 100, 70], [CIN.cx, CIN.cz, CIN.w / 2 + 20, CIN.d / 2 + 40], [HALL.cx, HALL.cz, HALL.d, HALL.d], [SNK.cx, SNK.cz, SNK.w / 2 + 40, SNK.d / 2 + 40]];
    worldG.add(tufts(SAND_E + 30, MT.z, WX1, WY1, (x, z) => !busy.has(Math.floor(x / 16) + "," + Math.floor(z / 16)) && !onMountain(x, z) && Math.hypot(x - PLAZA.x, z - PLAZA.y) > RING_OUT + 20
      && !venues.some(v => Math.abs(x - v[0]) < v[2] && Math.abs(z - v[1]) < v[3])
      && !layout.lots.some(L => L && Math.hypot(x - L.cx, z - L.cz) < LOT_HALF * 1.3)));

    /* 住戶的庭院位置（沿著四條街，兩側交錯），以及停在路邊的車 */
    H.forEach((h, i) => {
      const L = layout.lots[i]; if (!L) return;
      const side = L.side, s = L.s, ar = L.arm;
      const tier = clamp(h.tier | 0, 0, MAX_TIER), deco = clamp(h.deco | 0, 0, 6);
      const l = { ...L, i, h, mine: h.uid === o.uid, tier, M: mapFor(tier, deco), g: null, built: false, anims: [], proxies: [], plantG: null, plotObs: [], slotObs: [], cars: [] };
      lots.push(l);
      // 碰撞：房子、庭院物件、泳池、圍籬
      const M = l.M;
      markRect(l, [M.hx, M.hy, M.hx + M.hw, M.hy + M.hh]);
      for (const r of M.solids) if (r[2] > r[0] && r[3] >= Y0) markRect(l, r);
      for (const w of M.walls) if (w.fence && !isGate(w)) markRect(l, [w.x0, w.y0, w.x1, w.y1]);
      // 名牌（高度依這一級房子的最高點）
      const hc = toW(l, 320, M.hy + M.hh / 2), topY = HOUSE[tier].top * K + 8;
      houseLabels.push({ el: mkLabel(l.mine ? "🏠 我的家" : (h.name || "住戶") + "的家", l.mine ? "who me" : "who"), x: hc.x, y: topY, z: hc.z });
      if (l.mine) {
        const front = toW(l, 320, M.hy + M.hh + 18);
        doorOb = { home: 1, sx: front.x, sy: front.z, fx: hc.x, fz: hc.z };
        addMarker(doorOb, topY + 8);
        // 花圃互動點：站在花圃南側（靠街道那邊）操作
        l.plotObs = M.plots.filter(pl => pl.unlocked).map(pl => {
          const cp = toW(l, pl.fx, pl.fy), sp = toW(l, pl.fx, pl.fy + 16), ob = { plot: 1, i: pl.i, pl, sx: sp.x, sy: sp.z, fx: cp.x, fz: cp.z, r: 13 };
          addMarker(ob, 16); plotObs.push(ob); return ob;
        });
        // 場景配置：庭院的溫室／風車（後台指定的學習分類）與信箱（放不下的分類）
        l.slotObs = M.objs.filter(b => (b.slot && !b.inside) || b.mail).map(b => {
          const sp = toW(l, b.sx, b.sy), cp = toW(l, b.fx, b.fy), ob = { b, key: b.key, sx: sp.x, sy: sp.z, fx: cp.x, fz: cp.z, r: 18, h: b.h };
          if (b.mail) ob.hmail = 1; else ob.hslot = 1;
          addMarker(ob, b.h + 12); slotObs.push(ob); return ob;
        });
      }
      // 這戶的車庫車輛：停在自家門前的路邊
      const ids = (h.cars || []).filter(id => MODEL[id] && CAR_BY[id]).slice(0, HOUSE[tier].cars || 1);
      l.cars = ids.map((id, idx) => {
        const so = s + (idx ? 48 : -48), Q = ar.at(so), tq = ar.head(so), qx = Math.cos(tq), qz = Math.sin(tq), nqx = -qz * side, nqz = qx * side;
        const px0 = Q.x + nqx * (ROAD_HW - 17), pz0 = Q.y + nqz * (ROAD_HW - 17), hd = Math.PI / 2 - tq + (side === 1 ? 0 : Math.PI), mod = MODEL[id];
        const node = mod.mk({}, {}); node.position.set(px0, 0, pz0); node.rotation.y = hd - Math.PI / 2; worldG.add(node);
        const ob = { sx: px0, sy: pz0, fx: px0, fz: pz0, r: 34 };
        const cobj = { id, idx, lot: l, mine: l.mine, node, home: { x: px0, z: pz0, h: hd }, ob, hidden: false };
        ob.car = cobj;
        const px = new THREE.Mesh(new THREE.BoxGeometry(mod.w + 8, mod.h + 6, 26), proxyMat); px.position.y = (mod.h + 6) / 2; px.visible = false; px.userData.ob = ob; node.add(px); lotPick.push(px);
        if (l.mine) addMarker(ob, mod.h + 10);
        carObjs.push(cobj);
        return cobj;
      });
    });
    // 重建後，把「正在開的車」「停在外面的車」對回新的物件
    const mineCars = carObjs.filter(cc => cc.mine);
    if (drv) { const nc = mineCars.find(cc => cc.idx === drv.c.idx && cc.id === drv.c.id); if (nc) drv.c = nc; else drv = null; }
    if (myAway) { const nc = mineCars.find(cc => cc.idx === myAway.c.idx && cc.id === myAway.c.id); if (nc) myAway.c = nc; else myAway = null; }
    solids.forEach(markAA);
    inter = [doorOb, ...seats, screenOb, ...fishSpots, stallOb, ...plotObs, ...slotObs, ...mineCars.map(cc => cc.ob), court && court.ob, fruity && fruity.ob, npc && npc.ob, cinema && cinema.ob, ...(cinema ? cinema.seats : []), snake && snake.ob, ...(hoops ? hoops.obs : [])].filter(Boolean);
    if (!doorOb) doorOb = { home: 1, sx: PLAZA.x, sy: PLAZA.y + 70, fx: PLAZA.x, fz: PLAZA.y + 70 };
    // 其他住戶的資料載入後房子會重新排位：還沒移動過的話，跟著自己的家走
    if (autoSpawn && pos.x === autoSpawn.x && pos.y === autoSpawn.y && !path.length && !drv && !inHome && !sitting && !fs) { autoSpawn = spawnPoint(); pos = { ...autoSpawn }; report(); }
    if (!drv && !inHome && blocked(pos.x, pos.y)) pos = { x: doorOb.sx, y: doorOb.sy };
    path = []; near = null; prompt();
    { const P0p = inHome ? home.out : pos; for (const l of lots) if (Math.hypot(P0p.x - l.cx, P0p.y - l.cz) < SHOW_R) buildLot(l); }
    // 重建後把「目前所在的場館」對回新的物件
    VL = null; if (curV) { curV = getVL().find(v => v.id === curV.id) || null; tgtV = curV; inVenue = !!curV; }
    hid = []; hideOutdoors(); if (curV && curV.set) curV.set(true);
    gs = gsig();
  }
  const picks = () => inHome ? home.picks : lotPick.concat(lots.flatMap(l => l.built ? l.proxies || [] : []));

  /* ───────── 自己的家：室內＋場景配置（室內畫在地圖外很遠的地方，座標不會和戶外重疊）───────── */
  const OFF = { x: -4000, y: -4000 };
  let inHome = false, homeBusy = false, home = null, homeSave = null, slotObs = [], asSig = "", hmap = {}, hunp = [];
  const myLot = () => lots.find(x => x.mine);
  const PF = (sx, sy, tx, ty) => inHome ? home.M.findPath(sx - OFF.x, sy - OFF.y, tx - OFF.x, ty - OFF.y).map(p => ({ x: p.x + OFF.x, y: p.y + OFF.y })) : findPath(sx, sy, tx, ty);
  function ensureAssign() {
    const l = myLot(); if (!l) return;
    const cs = o.cats().filter(x => x.spot !== "screen"), sig = l.tier + "|" + cs.map(x => x.id + ":" + (x.spot || "") + ":" + x.type).join(",");
    if (sig === asSig) return; asSig = sig; hmap = {};
    const used = new Set(), avail = l.M.objs.filter(b => b.slot), free = () => avail.filter(b => !hmap[b.key]);
    cs.forEach(x => { if (x.spot && avail.some(b => b.key === x.spot) && !hmap[x.spot]) { hmap[x.spot] = x; used.add(x.id); } });
    const rest = cs.filter(x => !used.has(x.id));
    rest.forEach(x => { const s = free().find(b => b.fit === x.type); if (s) { hmap[s.key] = x; used.add(x.id); } });
    rest.filter(x => !used.has(x.id)).forEach(x => { const s = free()[0]; if (s) { hmap[s.key] = x; used.add(x.id); } });
    hunp = cs.filter(x => !used.has(x.id));
  }
  function slotInfo(b) {
    ensureAssign();
    if (b.hmail) return hunp.length ? { name: "信箱・其他分類", acts: hunp.slice(0, 6).map(x => ({ label: (o.allowed(x) ? "" : "🔒 ") + x.name, fn: () => o.openCat(x.id) })) } : null;
    const cat = hmap[b.key]; if (!cat) return null; const lock = !o.allowed(cat);
    return { name: cat.name, lock, acts: [{ label: lock ? "申請進入" : "進入學習", fn: () => o.openCat(cat.id) }] };
  }
  function buildHome() {
    const th = o.theme(), tier = th.tier, deco = (o.deco ? o.deco() : 0) | 0, key = tier + "|" + deco;
    if (home && home.key === key) return;
    if (home) { scene.remove(home.g); dispose(home.g); home = null; }
    const T = o.scenes[tier] || o.scenes[0], HS = HOUSE[tier], M = buildMap(tier, [], deco, false);
    const hx = M.hx, hy = M.hy, hw = M.hw, hh = M.hh, g = new THREE.Group(); g.position.set(OFF.x, 0, OFF.y);
    const hanims = [], hpicks = [], hinter = [], hmarks = [];
    const fb = new Bld([0, -1e5, 0]), rc = (x0, z0, x1, z1, col, y) => fb.quad(col, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);
    rc(hx, hy, hx + hw, hy + hh, T.floor, 0.1);
    for (let ty = 0; ty < hh; ty += 16) for (let tx = 0; tx < hw; tx += 16) if (((tx + ty) / 16) % 2) rc(hx + tx, hy + ty, hx + Math.min(tx + 16, hw), hy + Math.min(ty + 16, hh), T.floor2, 0.15);
    rc(302, hy + hh - 2, 338, hy + hh + 2, T.accent, 0.2);
    rc(302, hy + hh + 2, 338, hy + hh + 40, "#cbbd9a", 0.1);
    if (M.rug) { const r = M.rug; rc(r.x0, r.y0, r.x1, r.y1, "#8e1a2a", 0.2); rc(r.x0 + 6, r.y0 + 6, r.x1 - 6, r.y1 - 6, "#a3162f", 0.25); }
    g.add(fb.mesh(MAT, false));
    const solidW = M.walls.filter(w => !w.fence);
    const wm = HS.glass ? new THREE.MeshLambertMaterial({ color: vivid("#bfe6fb"), transparent: true, opacity: 0.45, depthWrite: false }) : new THREE.MeshLambertMaterial({ color: vivid(T.wall) });
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wm, Math.max(1, solidW.length)); im.frustumCulled = false; im.receiveShadow = true; im.castShadow = !HS.glass; g.add(im);
    const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), p0 = new THREE.Vector3(), s0 = new THREE.Vector3();
    const setWalls = lows => { solidW.forEach((w, i) => { const h = lows && lows[i] ? 4 : w.h; m4.compose(p0.set(w.cx, h / 2, w.cy), q0, s0.set(w.x1 - w.x0, h, w.y1 - w.y0)); im.setMatrixAt(i, m4); }); im.count = solidW.length; im.instanceMatrix.needsUpdate = true; };
    setWalls(null);
    const addOb = (ob, bx, by, bz, w, h, d) => {
      const px = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), proxyMat); px.position.set(bx, h / 2, bz); px.visible = false; px.userData.ob = ob; g.add(px); hpicks.push(px);
      const mk = new THREE.Mesh(markGeo, ob.hexit ? markMat2 : markMat); mk.userData.keep = true; mk.visible = false; g.add(mk); hmarks.push({ ob, m: mk }); hinter.push(ob);
    };
    for (const b of M.objs) {
      if (!b.inside) continue;
      const n = b.art.mk(T, b); n.position.set(b.fx, 0, b.fy); g.add(n); if (n.userData.upd) hanims.push(n.userData.upd);
      if (!b.slot && !b.link) continue;
      const ob = { sx: OFF.x + b.sx, sy: OFF.y + b.sy, fx: OFF.x + b.fx, fz: OFF.y + b.fy, r: 16, h: b.h, key: b.key };
      if (b.slot) ob.hslot = 1; else { ob.hlink = b.link; ob.label = b.label; }
      addOb(ob, b.fx, 0, b.fy, Math.max(14, b.w * 1.1), b.h + 4, Math.max(16, b.fh + 10));
    }
    addOb({ hexit: 1, sx: OFF.x + 320, sy: OFF.y + hy + hh - 12, fx: OFF.x + 320, fz: OFF.y + hy + hh - 4, r: 16, h: 30 }, 320, 0, hy + hh - 4, 44, 30, 12);
    g.visible = false; scene.add(g);
    home = { key, g, M, anims: hanims, picks: hpicks, inter: hinter, marks: hmarks, setWalls, w: hw, d: hh, h: M.wallH, cx: OFF.x + hx + hw / 2, cz: OFF.y + hy + hh / 2, sig: "", out: { x: pos.x, y: pos.y } };
  }
  function homeCam() {
    const ca = Math.abs(Math.cos(ang)), sa = Math.abs(Math.sin(ang)), cp = Math.cos(pit), sp = Math.sin(pit);
    const halfW = home.w / 2 * ca + home.d / 2 * sa + 8, halfD = home.w / 2 * sa + home.d / 2 * ca + 8, tanV = Math.tan(cam.fov * Math.PI / 360), tanH = tanV * cam.aspect;
    const halfV = halfD * sp + home.h * 0.6 * cp + 6, D = Math.max(halfW / tanH, halfV / tanV) * 1.22 / Z;
    const fl = clamp((Z - 1.2) / 1.2, 0, 1), tx = home.cx + (pos.x - home.cx) * fl, tz = home.cz + (pos.y - home.cz) * fl;
    cam.position.set(tx + Math.sin(ang) * cp * D, 6 + sp * D, tz + Math.cos(ang) * cp * D); cam.lookAt(tx, 6, tz); cam.updateMatrixWorld();
    const cdx = Math.sin(ang), cdz = Math.cos(ang), M = home.M; let sg = "";
    const lows = M.walls.filter(w => !w.fence).map(w => { const nx = w.horiz ? 0 : (w.cx < M.hx + M.hw / 2 ? -1 : 1), nz = w.horiz ? (w.cy < M.hy + M.hh / 2 ? -1 : 1) : 0, lw = (nx * cdx + nz * cdz) > 0.25; sg += lw ? "1" : "0"; return lw; });
    if (sg !== home.sig) { home.sig = sg; home.setWalls(lows); }
  }
  function fadeThen(fn) { const f = o.fadeEl; if (f) f.classList.add("on"); setTimeout(() => { fn(); if (f) f.classList.remove("on"); homeBusy = false; }, 240); }
  function setHomeVis(on) { if (worldG) worldG.visible = !on; if (home) home.g.visible = on; [courtG, fruG, npcG, cinG, snkG, hoopG].forEach(g => { if (g) g.visible = !on; }); }
  function enterHome() {
    if (inHome || homeBusy || drv || inVenue || !myLot()) return;
    homeBusy = true; fs = null; sitting = null; pendingSit = null; path = [];
    fadeThen(() => {
      const out = { x: pos.x, y: pos.y }; buildHome(); home.out = out;
      homeSave = { pitT, Zt }; pitT = pit = Math.max(pitT, 0.9); Zt = Z = 1; ang = angT;
      inHome = true; setHomeVis(true); scene.background = INT_BG; scene.fog = null; root.classList.add("in-venue");
      const s = home.M.spots.house; pos = { x: OFF.x + s.x, y: OFF.y + s.y - 14 }; yaw = Math.PI; path = []; near = null; home.sig = ""; prompt(); report();
    });
  }
  function exitHome(cb) {
    if (!inHome || homeBusy) return; homeBusy = true; path = [];
    fadeThen(() => {
      inHome = false; pos = { x: home.out.x, y: home.out.y };
      if (homeSave) { pitT = pit = homeSave.pitT; Zt = Z = homeSave.Zt; ang = angT; homeSave = null; }
      setHomeVis(false); scene.background = SKYC; scene.fog = FOGO; hideOutdoors(); root.classList.remove("in-venue");
      near = null; sitting = null; path = []; prompt(); report(); if (cb) cb();
    });
  }

  /* ───────── 互動：家（進入房子、花圃、房子、車庫、溫室、風車、信箱）、開會、開車、釣魚、賣魚、打匹克球、玩水果遊戲、看電影、玩貪吃蛇 ───────── */
  const screenCat = () => { const cs = o.cats(); return cs.find(x => x.spot === "screen") || cs.find(x => x.type === "mp3") || cs[0] || null; };
  const taken = n => o.others().some(p => p.mode === "sit" && p.seat === n);
  const stand = () => { sitting = null; pendingSit = null; report(); prompt(); };
  function castAt(b) {
    fs = { spot: b, phase: "wait", biteAt: performance.now() + 2200 + Math.random() * 4300, endAt: 0 };
    yaw = Math.atan2(b.wx - pos.x, b.wy - pos.y); path = []; sitting = null; pendingSit = null; prompt(); report();
  }
  function stopFish() { if (fs && fs.phase === "fight" && o.fishAbort) o.fishAbort(); fs = null; prompt(); report(); }
  // 拉竿：進入「拉力條」搏鬥（由 game.js 的 fishFight 控制）；釣上來後若已釣滿 10 條且還有指定廣告，就收竿並跳出看廣告的提示
  function reel() {
    if (!fs || fs.phase !== "bite") return;
    const spot = fs.spot; fs.phase = "fight"; prompt();
    o.fishFight(res => {
      if (!fs || fs.spot !== spot) return;
      if (!res || res.quit) { stopFish(); return; }
      const f = res.ok ? res.fish : null;
      if (f) { const m = f.chest ? chestMesh() : fishMesh(f.col); m.scale.setScalar(1.3); scene.add(m); fx.push({ m, t0: performance.now(), a: [fs.spot.wx, fs.spot.wy] }); }
      if (f && o.fishBlocked && o.fishBlocked()) { stopFish(); if (o.fishAd) o.fishAd(); return; }
      fs.phase = "wait"; fs.biteAt = performance.now() + 2000 + Math.random() * 4500; prompt();
    });
  }
  function plotInfo(b) {
    const g = o.garden(), s = g.plots[b.i], wt = Math.floor(g.water);
    if (!s) return { name: `🌱 花圃 ${b.i + 1}・空地`, acts: [{ label: "🌱 種植", fn: () => o.plant(b.i) }] };
    const P = PLANT_BY[s.p]; if (!P) return null;
    if (s.w >= P.need) return { name: `🌾 ${P.name}成熟了！`, acts: [{ label: `收成 +${P.coin} coin`, fn: () => o.harvest(b.i) }] };
    return { name: `${P.name}　💧 ${s.w}/${P.need}（水桶 ${wt}）`, acts: [{ label: "💧 澆 5 滴", fn: () => o.waterPlot(b.i, 5) }, { label: "澆滿", fn: () => o.waterPlot(b.i, 999) }] };
  }
  function info(b) {
    if (b.hoop) return hoops ? hoops.info(b) : null;
    if (b.court) return court ? court.info(b) : null;
    if (b.fruity) return fruity ? fruity.info(b) : null;
    if (b.npc) return npc ? npc.info(b) : null;
    if (b.snk) return snake ? snake.info(b) : null;
    if (b.cin) {
      if (!cinema) return null;
      if (!b.seat) return cinema.info(b);                                   // 大門：場次表／走進電影院
      if (sitting === b) return { name: `🎬 第 ${b.row} 排 ${b.col} 號・觀影中（雙指／滾輪可縮放）`, acts: [{ label: "起身", fn: stand }] };
      if (taken(b.seat)) return null;
      return { name: `🎬 第 ${b.row} 排 ${b.col} 號`, acts: [{ label: "坐下看電影", fn: () => { walkTo(b.sx, b.sy); pendingSit = b; } }] };
    }
    if (b.plot) return o.garden ? plotInfo(b) : null;
    if (b.hslot || b.hmail) return slotInfo(b);
    if (b.hlink) return { name: "📖 " + b.label, acts: [{ label: "打開", fn: () => o.openView(b.hlink) }] };
    if (b.hexit) return { name: "🚪 房子門口", acts: [{ label: "離開房子", fn: () => exitHome() }] };
    if (b.home) return { name: "🏠 我的家", acts: [{ label: "🚪 進入房子", fn: enterHome }, { label: "📚 學習分類", fn: () => o.openHome() }, { label: "🎨 裝潢", fn: () => o.openMenu("deco") }, { label: "🚗 車庫", fn: () => o.openGarage() }] };
    if (b.seat) {
      if (sitting === b) {
        const sc = info(screenOb), acts = [{ label: "起身", fn: stand }];
        if (meeting) acts.push({ label: meeting.joined() ? "📹 回到會議" : "📹 視訊會議", fn: () => meeting.open() });
        if (sc && sc.catName) acts.push({ label: (sc.lock ? "申請進入：" : "學習：") + sc.catName, fn: sc.learn });
        return { name: `座位 ${b.seat}・開會中`, acts };
      }
      if (taken(b.seat)) return null;
      return { name: `座位 ${b.seat}`, acts: [{ label: "坐下開會", fn: () => { walkTo(b.sx, b.sy); pendingSit = b; } }] };
    }
    if (b.screen) {
      const cat = screenCat(), lock = cat ? !o.allowed(cat) : false, acts = [];
      const learn = cat ? () => o.openCat(cat.id) : null;
      if (meeting) acts.push({ label: meeting.joined() ? "📹 回到會議" : "📹 視訊會議", fn: () => meeting.open() });
      if (cat) acts.push({ label: lock ? "申請進入" : "進入學習", fn: learn });
      if (!acts.length) return null;
      return { name: meeting ? "📺 投影幕・公共會議室" : cat.name, lock: !meeting && lock, catName: cat ? cat.name : "", learn, acts };
    }
    if (b.fishspot) {
      if (fs && fs.spot === b) {
        if (fs.phase === "fight") return { name: "🎣 搏鬥中・連點控制拉力", acts: [{ label: "放棄收竿", fn: stopFish }] };
        return fs.phase === "bite"
          ? { name: "🐟 魚上鉤了！快拉竿！", acts: [{ label: "拉竿！", fn: reel }, { label: "收竿", fn: stopFish }] }
          : { name: "🎣 釣魚中・等待魚上鉤…", acts: [{ label: "收竿", fn: stopFish }] };
      }
      // 已釣滿 10 條且還有指定廣告：要先看廣告才能再拋竿
      if (o.fishBlocked && o.fishBlocked()) return { name: "🎣 釣滿 10 條了・看廣告才能繼續", acts: [{ label: "📺 看廣告繼續釣魚", fn: () => o.fishAd() }] };
      return { name: b.name, acts: [{ label: "🎣 拋竿", fn: () => castAt(b) }] };
    }
    if (b.stall) { const cnt = o.fishCount(), val = o.fishValue(); return { name: `🐟 魚販・魚簍 ${cnt} 條（約 ${val} coin）`, acts: [{ label: cnt ? `全部賣出 +${val}` : "魚簍是空的", fn: () => o.sellFish() }, { label: "魚簍／魚油兌換", fn: () => o.openFish() }] }; }
    if (b.car) { const cc = b.car; if (!cc.mine || cc.hidden || drv) return null; return { name: `我的${CAR_BY[cc.id].name}`, acts: [{ label: "🚗 上車開走", fn: () => startDrive(cc) }, { label: "車庫", fn: () => o.openGarage() }] }; }
    return null;
  }
  const driveInfo = () => ({ name: `駕駛中・${CAR_BY[drv.c.id].name}`, acts: [{ label: drv.c.id === "car_heli" ? "降落並下車" : "下車", fn: () => { if (drv) { drv.exit = true; drv.target = null; } } }] });
  function prompt() {
    const p = o.promptEl, i = drv ? driveInfo() : near && info(near);
    if (!i) { p.classList.add("hidden"); p.innerHTML = ""; return; }
    p.innerHTML = `<span>${i.lock ? "🔒 " : ""}${o.esc(i.name)}</span><div class="g-acts">${i.acts.map((a, k) => `<button type="button" class="btn btn-primary btn-small" data-k="${k}">${o.esc(a.label)}</button>`).join("")}</div>`;
    p.classList.remove("hidden"); p.querySelectorAll("button").forEach(b => b.onclick = () => i.acts[Number(b.dataset.k)].fn());
  }
  const csNow = () => myAway ? { i: myAway.c.idx, x: r1(myAway.x), y: r1(myAway.z), h: r1(myAway.h) } : {};
  function report() {
    lastBeat = performance.now();
    if (inHome) { const t0 = home.out; o.report({ x: t0.x, y: t0.y, tx: t0.x, ty: t0.y, yaw, mode: "away", seat: 0, cs: csNow() }); return; }
    if (drv) {
      const a = drv.target ? drv.wp || drv.target : { x: drv.x + Math.sin(drv.h) * (drv.v * 1.2 + 8), y: drv.y + Math.cos(drv.h) * (drv.v * 1.2 + 8) };
      o.report({ x: drv.x, y: drv.y, tx: a.x, ty: a.y, yaw: drv.h, mode: "drive", seat: 0, cs: { i: drv.c.idx } });
    } else if (fs) o.report({ x: pos.x, y: pos.y, tx: fs.spot.wx, ty: fs.spot.wy, yaw, mode: "fish", seat: 0, cs: csNow() });
    else { const tg = path.length ? path[path.length - 1] : pos; o.report({ x: pos.x, y: pos.y, tx: tg.x, ty: tg.y, yaw, mode: sitting ? "sit" : "idle", seat: sitting ? sitting.seat : 0, cs: csNow() }); }
  }
  // 比賽中不能自己亂走（court 自己的 walkTo 會設 courtWalk=true 放行）
  function walkTo(x, y) { if (drv || (court && court.playing() && !courtWalk)) return; fs = null; sitting = null; pendingSit = null; path = PF(pos.x, pos.y, x, y); near = null; prompt(); report(); }

  /* ── 開車 ── */
  function startDrive(cc) {
    if (drv) return;
    fs = null; sitting = null; pendingSit = null; path = []; near = null;
    const st = myAway && myAway.c === cc ? myAway : { x: cc.home.x, z: cc.home.z, h: cc.home.h };
    drv = { c: cc, x: st.x, y: st.z, h: st.h, v: 0, target: null, exit: false, lift: 0 };
    myAway = null; pos.x = drv.x; pos.y = drv.y; prompt(); report();
  }
  function finishExit() {
    const D = drv, cc = D.c, dh = Math.hypot(D.x - cc.home.x, D.y - cc.home.z);
    myAway = dh < 70 ? null : { c: cc, x: D.x, z: D.y, h: D.h };
    const rx = Math.cos(D.h), rz = -Math.sin(D.h), fx0 = Math.sin(D.h), fz0 = Math.cos(D.h);
    const cand = [[rx, rz], [-rx, -rz], [-fx0, -fz0], [fx0, fz0]].map(([a, b]) => ({ x: D.x + a * 26, y: D.y + b * 26 }));
    const spot = cand.find(p => !blocked(p.x, p.y)) || cand[0];
    pos.x = spot.x; pos.y = spot.y; yaw = D.h; drv = null; path = []; near = null; prompt(); report();
  }
  function driveStep(dt, t) {
    const D = drv, id = D.c.id, heli = id === "car_heli", sp = DRV[id] || DRV.def, maxV = sp.v;
    driveCar(D, dt, sp, heli, (x, y) => carBlocked(x, y, heli));
    pos.x = D.x; pos.y = D.y;
    const bump = D.v > 5 ? Math.sin(t / 55) * 0.3 * (D.v / maxV) : 0, e = elev(D.x, D.y);
    D.c.node.position.set(D.x, e + D.lift + bump, D.y); D.c.node.rotation.y = D.h - Math.PI / 2;
    if (D.exit && D.v < 2 && D.lift < 1) finishExit();
    return { bump, e };
  }
  // 貓咪坐進車裡（我自己與其他玩家共用）
  function rideCat(rig0, id, x, z, h, lift, bump, t, e) {
    const Rd = RIDE[id] || { sx: 0, top: 10, k: 0.45 }, fx0 = Math.sin(h), fz0 = Math.cos(h);
    rig0.root.scale.setScalar(Rd.k); rig0.root.position.set(x + fx0 * Rd.sx, e + lift + bump + Rd.top - 11.1 * Rd.k, z + fz0 * Rd.sx); rig0.root.rotation.y = h; rig0.update(t, false, true);
  }

  /* 操作：點一下走過去／互動／開車前往；拖曳旋轉與俯仰；雙指或滾輪縮放 */
  c.style.touchAction = "none";
  c.addEventListener("pointerdown", e => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { c.setPointerCapture(e.pointerId); } catch (_) { /* 忽略 */ }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: Zt }; drag = null; }
    else if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, a: angT, k: pitT, moved: false };
  }, sig);
  c.addEventListener("pointermove", e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size >= 2 && pinch) { const [a, b] = [...ptrs.values()]; Zt = clamp(pinch.z * (Math.hypot(a.x - b.x, a.y - b.y) || 1) / pinch.d, ZMIN, ZMAX_Z); return; }
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (drag.moved) { angT = drag.a - dx * 0.012; pitT = clamp(drag.k + dy * 0.006, PMIN, PMAX); }
  }, sig);
  const release = e => { const had = ptrs.delete(e.pointerId), d = drag; if (ptrs.size < 2) pinch = null; if (ptrs.size === 0) { drag = null; if (d && !d.moved && had && e.type === "pointerup") tap(e); } };
  c.addEventListener("pointerup", release, sig); c.addEventListener("pointercancel", release, sig);
  c.addEventListener("wheel", e => { e.preventDefault(); Zt = clamp(Zt * Math.exp(-e.deltaY * 0.0012), ZMIN, ZMAX_Z); }, { passive: false, signal: ac.signal });
  function activate(b) { if (near === b && !path.length) { const i = info(b); if (i) i.acts[0].fn(); return; } walkTo(b.sx, b.sy); if (b.seat) pendingSit = b; }
  function tap(e) {
    if (court && court.playing()) { court.press(); return; }   // 比賽中：點畫面＝發球／回擊
    if (hoops && hoops.playing()) return;
    if (cinema && cinema.fp()) return;                         // 看電影中：點畫面不會走開（要離開請按「起身」）
    const r = c.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam);
    if (drv) { if (!drv.exit && ray.ray.intersectPlane(gPlane, hitV)) { drv.target = { x: hitV.x, y: hitV.z }; report(); } return; }
    for (const h of ray.intersectObjects(picks(), true)) { const b = h.object.userData.ob; if (b && info(b)) { activate(b); return; } }
    if ((inHome ? ray.ray.intersectPlane(gPlane, hitV) : groundHit(ray.ray, hitV))) {
      if (inHome) { hitV.x = clamp(hitV.x, home.cx - home.w / 2 + 10, home.cx + home.w / 2 - 10); hitV.z = clamp(hitV.z, home.cz - home.d / 2 + 10, home.cz + home.d / 2 - 10); }
      walkTo(hitV.x, hitV.z);
    }
  }
  const root = o.rootEl || c.parentElement;
  root.querySelectorAll("[data-rot]").forEach(b => b.onclick = () => { angT += Number(b.dataset.rot) * Math.PI / 6; });
  const compass = root.querySelector("#gCompass");
  if (compass) compass.onclick = () => { angT = Math.round(angT / (2 * Math.PI)) * 2 * Math.PI; pitT = P0; Zt = 1; };

  /* 其他在線玩家（走路、坐著、開車、釣魚） */
  const removeCar = e => { if (e.car) { scene.remove(e.car); free3(e.car); e.car = null; e.carId = ""; } };
  function syncPeers(dt, t) {
    const ids = new Set(); peerNow.clear();
    for (const p of o.others()) {
      ids.add(p.uid); peerNow.set(p.uid, p); let e = peers.get(p.uid);
      if (!e) { e = { pos: { x: p.x, y: p.y }, path: [], yaw: p.yaw, fyaw: p.yaw, ver: -1, key: "", rig: null, mode: "idle", seat: 0, el: mkLabel(p.name, "who"), car: null, carId: "", dh: p.yaw, dv: 0, dt: { x: p.x, y: p.y }, rod: null, prev: "idle" }; peers.set(p.uid, e); }
      if (e.key !== p.key) { if (e.rig) { scene.remove(e.rig.root); free3(e.rig.root); } e.rig = buildCat(p.look); e.rig.root.scale.setScalar(CAT_S); scene.add(e.rig.root); e.key = p.key; }
      const hh = Hmap.get(p.uid), cid = (hh && hh.cars || [])[(p.cs && p.cs.i) | 0], drive = p.mode === "drive" && cid && MODEL[cid] ? cid : null;
      const mode = drive ? "drive" : p.mode === "fish" ? "fish" : p.mode === "sit" ? "sit" : "idle";
      if (e.prev !== mode) { if (mode === "idle" || mode === "sit" || mode === "fish") { e.pos.x = p.x; e.pos.y = p.y; e.path = []; } e.prev = mode; }
      let mv = false, ty = e.yaw, sit = false, ev = elev(e.pos.x, e.pos.y);
      if (drive) {
        if (e.carId !== drive) { removeCar(e); e.car = MODEL[drive].mk({}, {}); e.carId = drive; scene.add(e.car); e.dv = 0; }
        if (e.ver !== p.t) { e.ver = p.t; e.dt = { x: p.tx, y: p.ty }; if (Math.hypot(e.pos.x - p.x, e.pos.y - p.y) > 80) { e.pos.x = p.x; e.pos.y = p.y; e.dh = p.yaw; } }
        const sp = DRV[drive] || DRV.def, dx = e.dt.x - e.pos.x, dz = e.dt.y - e.pos.y, dist = Math.hypot(dx, dz);
        let want = 0;
        if (dist > 6) { let da = Math.atan2(dx, dz) - e.dh; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; e.dh += Math.sign(da) * Math.min(Math.abs(da), sp.t * dt); want = Math.min(sp.v, dist * 2); }
        e.dv += clamp(want - e.dv, -240 * dt, 160 * dt); e.pos.x += Math.sin(e.dh) * e.dv * dt; e.pos.y += Math.cos(e.dh) * e.dv * dt; ev = elev(e.pos.x, e.pos.y);
        e.car.position.set(e.pos.x, ev, e.pos.y); e.car.rotation.y = e.dh - Math.PI / 2; e.yaw = e.dh;
        rideCat(e.rig, drive, e.pos.x, e.pos.y, e.dh, 0, 0, t, ev);
      } else {
        removeCar(e); e.rig.root.scale.setScalar(CAT_S);
        if (e.ver !== p.t) {
          e.ver = p.t; e.mode = mode; e.seat = p.seat; e.fyaw = p.yaw;
          if (Math.hypot(e.pos.x - p.x, e.pos.y - p.y) > 120) { e.pos.x = p.x; e.pos.y = p.y; }
          const gx = mode === "fish" ? p.x : p.tx, gy = mode === "fish" ? p.y : p.ty;
          e.path = Math.hypot(gx - e.pos.x, gy - e.pos.y) > 3 ? findPath(e.pos.x, e.pos.y, gx, gy) : [];
        }
        if (e.path.length) { const q = e.path[0], dx = q.x - e.pos.x, dy = q.y - e.pos.y, d = Math.hypot(dx, dy), st = SPEED * dt; mv = true; if (d > 0.01) ty = Math.atan2(dx, dy); if (d <= st) { e.pos.x = q.x; e.pos.y = q.y; e.path.shift(); } else { e.pos.x += dx / d * st; e.pos.y += dy / d * st; } }
        sit = !mv && mode === "sit"; if (sit || (!mv && mode === "fish")) ty = e.fyaw;
        let dy2 = ty - e.yaw; while (dy2 > Math.PI) dy2 -= 2 * Math.PI; while (dy2 < -Math.PI) dy2 += 2 * Math.PI; e.yaw += dy2 * 0.25;
        ev = elev(e.pos.x, e.pos.y);
        e.rig.update(t, mv, sit); e.rig.root.position.set(e.pos.x, ev, e.pos.y); e.rig.root.rotation.y = e.yaw;
      }
      // 釣竿
      if (mode === "fish" && !mv) { if (!e.rod) { e.rod = mkRod(); scene.add(e.rod); } e.rod.visible = true; e.rod.userData.upd(e.pos.x, ev, e.pos.y, e.yaw, p.tx, p.ty, t, false); }
      else if (e.rod) e.rod.visible = false;
      place(e.el, e.pos.x, 21 + ev, e.pos.y, Math.hypot(pos.x - e.pos.x, pos.y - e.pos.y) < 500);
    }
    for (const [id, e] of peers) if (!ids.has(id)) { if (e.rig) { scene.remove(e.rig.root); free3(e.rig.root); } removeCar(e); if (e.rod) { scene.remove(e.rod); freeRod(e.rod); } e.el.remove(); peers.delete(id); }
  }
  // 停在路邊／停在外面的車；正在被開的車不在這裡畫
  function syncCars() {
    for (const cc of carObjs) {
      let x = cc.home.x, z = cc.home.z, h = cc.home.h, vis = true;
      if (cc.mine) { if (drv && drv.c === cc) vis = false; else if (myAway && myAway.c === cc) { x = myAway.x; z = myAway.z; h = myAway.h; } }
      else { const p = peerNow.get(cc.lot.h.uid), cs = p && p.cs; if (p && cs && (cs.i | 0) === cc.idx) { if (p.mode === "drive") vis = false; else if (typeof cs.x === "number") { x = cs.x; z = cs.y; h = cs.h || 0; } } }
      cc.hidden = !vis; const near2 = Math.hypot(pos.x - x, pos.y - z) < 1100, driving = !!(cc.mine && drv && drv.c === cc);
      cc.node.visible = driving || (vis && near2 && !inVenue);
      if (vis) { cc.node.position.set(x, elev(x, z), z); cc.node.rotation.y = h - Math.PI / 2; cc.ob.sx = x; cc.ob.sy = z; cc.ob.fx = x; cc.ob.fz = z; }
    }
  }

  /* 依距離建立／釋放住戶庭院，並更新動畫 */
  function manageLots(t, maxBuild) {
    let nb = 0;
    for (const l of lots) {
      const P = inHome ? home.out : pos, d = Math.hypot(P.x - l.cx, P.y - l.cz);
      if (!l.built && d < SHOW_R && nb < maxBuild) { buildLot(l); nb++; }
      else if (l.built && d > DROP_R) unloadLot(l);
      if (l.built) { l.g.visible = !inVenue && d < SHOW_R + 120; if (d < 480) l.anims.forEach(f => f(t)); }
    }
  }
  function areaOf(inPav) {
    if (inHome) return "我的家・室內";
    if (Math.abs(pos.x - SNK.cx) < SNK.w / 2 + 40 && Math.abs(pos.y - SNK.cz) < SNK.d / 2 + 40) return "貪吃蛇競技場";
    if (pos.x > CIN.cx - CIN.w / 2 - 4 && pos.x < CIN.cx + CIN.w / 2 + 4 && pos.y > CIN.cz - CIN.d / 2 && pos.y < CIN.cz + CIN.d / 2 + 18) return "皇家電影院";
    if (Math.abs(pos.x - HALL.cx) < HALL.w / 2 + 2 && Math.abs(pos.y - HALL.cz - 1) < HALL.d / 2 + 3) return "水果遊戲庭";
    if (Math.abs(pos.x - COURT.cx) < 80 && Math.abs(pos.y - COURT.cz) < 50) return "匹克球場";
    if (Math.hypot(pos.x - PLAZA.x, pos.y - PLAZA.y) < RING_OUT + 14) return inPav ? "公共會議室" : "中央廣場";
    if (onMountain(pos.x, pos.y)) return mountainElev(pos.x, pos.y) > MT.H - 5 ? "山頂觀景台 🚩" : "登山步道";
    if (pos.x < SAND_E + 20) return "深海海灘";
    for (const l of lots) { const dx = pos.x - l.ax, dz = pos.y - l.az, lx = dx * l.cs - dz * l.sn, lz = dx * l.sn + dz * l.cs; if (Math.abs(lx) <= LOT_HALF && lz >= -5 && lz <= ZMAX) return l.mine ? "我的家" : (l.h.name || "住戶") + "的家"; }
    return "社區街道";
  }

  function frame(now) {
    if (!c.offsetParent) { raf = 0; if (music) music.suspend(); if (chat) chat.suspend(); return; }
    raf = requestAnimationFrame(frame);
    if (now - last < 22) return;
    const dt = Math.min(0.06, (now - last) / 1000); last = now;
    const t = Date.now() - T0; frameN++;
    if (o.houseVer() !== hv) build();
    else if (frameN % 20 === 0) refreshGarden();
    const w = c.clientWidth, h = c.clientHeight; if (w && h && (w !== cw || h !== ch)) { cw = w; ch = h; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    ang += (angT - ang) * 0.25; Z += (Zt - Z) * 0.25; pit += (pitT - pit) * 0.25;
    let moving = false, bump = 0, ev = 0;
    if (drv) { const r = driveStep(dt, t); bump = r.bump; ev = r.e; }
    else {
      if (path.length) {
        const p = path[0], dx = p.x - pos.x, dy = p.y - pos.y, d = Math.hypot(dx, dy), st = (inHome ? 70 : SPEED) * dt; moving = true; wasMoving = true;
        if (d > 0.01) yaw = Math.atan2(dx, dy);
        if (d <= st) { pos.x = p.x; pos.y = p.y; path.shift(); } else { pos.x += dx / d * st; pos.y += dy / d * st; }
      } else if (wasMoving) { wasMoving = false; report(); }
      // 坐下：會議室座位（1‥8）、電影院座位（101‥120）共用；座位 ≥ 5 都面向北邊（yaw = π）
      if (!moving && pendingSit) { const s = pendingSit; pendingSit = null; if (Math.hypot(pos.x - s.sx, pos.y - s.sy) < 14 && !taken(s.seat)) { sitting = s; pos.x = s.sx; pos.y = s.sy; yaw = s.seat >= 5 ? Math.PI : 0; near = s; prompt(); report(); } }
      ev = elev(pos.x, pos.y);
    }
    const nowMs = performance.now();
    if (nowMs - lastBeat > (drv ? 900 : BEAT)) report();
    // 釣魚：等魚上鉤 → 魚上鉤（有 1.7 秒可以拉竿）→ 沒拉就跑掉，繼續等
    if (fs) {
      if (fs.phase === "wait" && nowMs >= fs.biteAt) { fs.phase = "bite"; fs.endAt = nowMs + 1700; prompt(); }
      else if (fs.phase === "bite" && nowMs >= fs.endAt) { fs.phase = "wait"; fs.biteAt = nowMs + 2500 + Math.random() * 4500; prompt(); o.note("魚跑掉了…"); }
    }
    if (!fs && o.fishFighting && o.fishFighting()) o.fishAbort();
    let n = null;
    if (!drv) {
      if (sitting) n = sitting;
      else if (fs) n = fs.spot;
      else if (!moving) { let bd = 1e9; for (const b of (inHome ? home.inter : inter)) { const d = Math.hypot(pos.x - b.sx, pos.y - b.sy); if (d < (b.r || 16) && d < bd && info(b)) { bd = d; n = b; } } }
    }
    if (n !== near) { near = n; prompt(); }
    // 座位被別人坐走／空出來時，更新提示
    { const sit = new Set(); for (const p of o.others()) if (p.mode === "sit") sit.add(p.seat); const occ = seats.concat(cinema ? cinema.seats : []).map(s => sit.has(s.seat) ? 1 : 0).join(""); if (occ !== lastOcc) { lastOcc = occ; prompt(); } }
    const inPav = Math.abs(pos.x - PLAZA.x) < 85 * PK + 12 && Math.abs(pos.y - PLAZA.y) < 58 * PK + 12;
    // 場館室內模式
    {
      let want = null;
      if (!drv && !inHome) { if (curV && vIn(curV, pos.x, pos.y, true)) want = curV; else for (const V of getVL()) if (vIn(V, pos.x, pos.y, false)) { want = V; break; } }
      if (want !== tgtV) { tgtV = want; clearTimeout(venueT); if (o.fadeEl) o.fadeEl.classList.add("on"); venueT = setTimeout(() => { applyVenue(tgtV); if (o.fadeEl) o.fadeEl.classList.remove("on"); }, 240); }
    }
    if (frameN % 8 === 0) { const an = areaOf(inPav); if (an !== areaName) { areaName = an; o.whereEl.textContent = "📍 " + an; } }
    // 場館音樂：依所在場館播放；坐在電影院座位上看電影（第一人稱）時自動暫停
    if (music) music.update(ZONE_KEY[areaName] || "town", !!(cinema && cinema.fp()));
    pavO += ((inVenue ? 0 : inPav ? 0.15 : 0.95) - pavO) * 0.18; if (pavMat) pavMat.opacity = pavO;
    manageLots(t, 2);
    // 我的角色
    const L = o.look(), l2 = L.fur ? L : { ...L, fur: { color: L.skin.color } }, lk = [l2.skin.id, l2.fur?.id, l2.hair?.id, l2.outfit.id, l2.acc?.id, l2.wings?.id].join("|");
    if (lk !== myKey) { if (myRig) { scene.remove(myRig.root); free3(myRig.root); } myRig = buildCat(l2); myRig.root.scale.setScalar(CAT_S); myKey = lk; scene.add(myRig.root); }
    if (drv) rideCat(myRig, drv.c.id, drv.x, drv.y, drv.h, drv.lift, bump, t, ev);
    else {
      myRig.root.scale.setScalar(inHome ? 0.92 : CAT_S); myRig.update(t, moving, !!sitting); myRig.root.position.set(pos.x, ev, pos.y);
      let dy = yaw - myRig.root.rotation.y; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; myRig.root.rotation.y += dy * 0.25;
    }
    // 釣竿與飛起來的魚
    if (!myRod) { myRod = mkRod(); scene.add(myRod); }
    if (fs && !drv) { myRod.visible = true; myRod.userData.upd(pos.x, ev, pos.y, yaw, fs.spot.wx, fs.spot.wy, t, fs.phase !== "wait"); } else myRod.visible = false;
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i], u = (nowMs - f.t0) / 750;
      if (u >= 1) { scene.remove(f.m); free3(f.m); fx.splice(i, 1); continue; }
      f.m.position.set(f.a[0] + (pos.x - f.a[0]) * u, ev + 2 + 16 * Math.sin(Math.PI * u), f.a[1] + (pos.y - f.a[1]) * u); f.m.rotation.set(0, Math.atan2(-(pos.y - f.a[1]), pos.x - f.a[0]), u * 7);
    }
    syncPeers(dt, t); syncCars();
    // 室內畫面時，不在這個場館裡的其他玩家一律隱藏
    for (const e of peers.values()) { const p = !inHome && (!inVenue || pinV(e.pos.x, e.pos.y)); if (e.rig) e.rig.root.visible = p; if (e.car) e.car.visible = p; if (!p) { if (e.rod) e.rod.visible = false; e.el.style.display = "none"; } }
    // 匹克球場
    if (court) {
      court.update(t, Date.now());
      if (court.playing() && (fs || sitting || pendingSit)) { fs = null; sitting = null; pendingSit = null; prompt(); }
    }
    if (fruity) fruity.update(t, Date.now());
    if (npc) npc.update(t, Date.now());
    if (cinema) cinema.update(t, Date.now());
    if (snake) snake.update(t);
    if (hoops) hoops.update(t, Date.now());
    if (meeting) meeting.update(t, Date.now(), Math.hypot(pos.x - PLAZA.x, pos.y - PLAZA.y));
    if (myRig) myRig.root.visible = !(cinema && cinema.fp());
    if (Math.hypot(pos.x - PLAZA.x, pos.y - PLAZA.y) < 600) anims.forEach(f => f(t));
    if (inHome && home) {
      home.anims.forEach(f => f(t)); const bn2 = Math.sin(t / 250) * 1.6;
      for (const { ob, m } of home.marks) { const sh = !!info(ob); m.visible = sh; if (sh) m.position.set(ob.fx - OFF.x, ob.h + 8 + bn2, ob.fz - OFF.y); }
    }
    if (pos.x < SAND_E + 500) lakeAnims.forEach(f => f(t));
    wtex.offset.x = (t / 4000) % 1; wtex.offset.y = (t / 6000) % 1; ltex.offset.x = (t / 5200) % 1; ltex.offset.y = (t / 7400) % 1;
    // 電影院第一人稱：坐下時縮放從 100% 開始，起身時還原
    const fpNow = !!(cinema && cinema.fp());
    if (fpNow !== wasFpv) { wasFpv = fpNow; if (fpNow) { fpSaveZ = Zt; Zt = Z = 1; } else { Zt = Z = fpSaveZ; } }
    // 相機
    const fpv = cinema ? cinema.camera(cam, Z) : false;
    if (fpv) cutV = "";
    if (inHome && home) homeCam();
    else if (!fpv && inVenue && !(curV.id === "court" && court && court.camFocus())) {
      const Rv = curV, ca = Math.abs(Math.cos(ang)), sa = Math.abs(Math.sin(ang)), cp = Math.cos(pit), sp = Math.sin(pit);
      const halfW = Rv.w / 2 * ca + Rv.d / 2 * sa + 8, halfD = Rv.w / 2 * sa + Rv.d / 2 * ca + 8, tanV = Math.tan(cam.fov * Math.PI / 360), tanH = tanV * cam.aspect;
      const halfV = halfD * sp + Rv.h * 0.6 * cp + 6, D = Math.max(halfW / tanH, halfV / tanV) * 1.22 / Z;
      const fl = clamp((Z - 1.2) / 1.2, 0, 1), tx = Rv.cx + (pos.x - Rv.cx) * fl, tz = Rv.cz + (pos.y - Rv.cz) * fl;
      cam.position.set(tx + Math.sin(ang) * cp * D, 6 + sp * D, tz + Math.cos(ang) * cp * D); cam.lookAt(tx, 6, tz); cam.updateMatrixWorld(); venueCut();
    } else if (!fpv) {
      const fc = court ? court.camFocus() : null; if (fc) lastFc = fc;
      if (fc && !hadFocus) { const tg = court.side() === 1 ? -Math.PI / 2 : Math.PI / 2; angT = tg + Math.PI * 2 * Math.round((angT - tg) / (Math.PI * 2)); pitT = Math.max(pitT, 0.8); }
      hadFocus = !!fc; fbl += ((fc ? 1 : 0) - fbl) * 0.12; if (!fc && fbl < 0.01) fbl = 0;
      const cx0 = lastFc ? pos.x + (lastFc.x - pos.x) * fbl : pos.x, cz0 = lastFc ? pos.y + (lastFc.z - pos.y) * fbl : pos.y;
      const D = ((drv ? 270 : 210) + 100 * fbl) / Z, cp = Math.cos(pit), sp = Math.sin(pit);
      cam.position.set(cx0 + Math.sin(ang) * cp * D, 10 + ev + sp * D, cz0 + Math.cos(ang) * cp * D); liftCam(cam, cx0, ev + 12, cz0); cam.lookAt(cx0 - Math.sin(ang) * 14, 6 + ev, cz0 - Math.cos(ang) * 14); cam.updateMatrixWorld();
    }
    const sx0 = inVenue ? curV.cx : pos.x, sz0 = inVenue ? curV.cz : pos.y; sun.position.set(sx0 + 120, 240 + mountainElev(sx0, sz0), sz0 + 90); sun.target.position.set(sx0, mountainElev(sx0, sz0), sz0); sun.target.updateMatrixWorld();
    // 箭頭與名牌
    const bn = Math.sin(t / 250) * 1.6;
    for (const { ob, m, top } of (inHome ? [] : markers)) {
      let show = !drv && !!info(ob);
      if (show && (ob.hslot || ob.hmail)) show = Math.hypot(pos.x - ob.fx, pos.y - ob.fz) < 200;          // 溫室／風車／信箱箭頭：走近才顯示
      if (show && ob.plot) show = Math.hypot(pos.x - ob.fx, pos.y - ob.fz) < 90;                        // 花圃箭頭：走近才顯示
      if (show && ob.fishspot) show = !(fs && fs.spot === ob) && Math.hypot(pos.x - ob.fx, pos.y - ob.fz) < 260;
      if (show && ob.cin && ob.seat) show = !sitting && Math.hypot(pos.x - ob.fx, pos.y - ob.fz) < 130;   // 電影院的 20 個座位箭頭：走近才顯示
      if (show && inVenue) show = pinV(ob.fx, ob.fz);
      m.visible = show; if (show) m.position.set(ob.fx, top + bn + elev(ob.fx, ob.fz), ob.fz);
    }
    for (const l of houseLabels) place(l.el, l.x, l.y, l.z, !inHome && Math.hypot(pos.x - l.x, pos.y - l.z) < 380 && (!inVenue || pinV(l.x, l.z)));
    if (myEl) place(myEl, pos.x, (drv ? 24 : 21) + ev, pos.y);
    if (compass) compass.firstElementChild.style.transform = `rotate(${ang}rad)`;
    wxFx.update(dt, cam, !!fpv || inVenue || inHome); lamps.update(wxFx.lamp(), pos.x, pos.y);
    renderer.render(scene, cam);
  }

  /* 出生點／快速前往 */
  const standNear = cc => { const x = cc.ob.sx, z = cc.ob.sy, hd = cc.home.h, rx = Math.cos(hd), rz = -Math.sin(hd); const cand = [[rx, rz], [-rx, -rz]].map(([a, b]) => ({ x: x + a * 28, y: z + b * 28 })); return cand.find(p => !blocked(p.x, p.y)) || cand[0]; };
  const myCar = () => carObjs.find(cc => cc.mine);
  const carSpotFor = name => {
    if (name === "meeting") return { x: PLAZA.x, y: PLAZA.y + 70 };
    if (name === "lake") return { x: SAND_E - 40, y: BEACH_Z + 12 };
    if (name === "court") return { x: COURT.cx - 120, y: COURT.cz + 3 };
    if (name === "fruity") return { x: HALL.cx, y: HALL.cz + HALL.d / 2 + 30 };
    if (name === "cinema") return { x: CIN_STAND.x - 40, y: CIN_STAND.y + 4 };
    if (name === "snake") return { x: SNK_STAND.x - 30, y: SNK_STAND.y };
    if (name === "hoops") return { x: HOOP_MACH[0].sx, y: HOOP_MACH[0].sy };
    if (name === "npc") return { x: NPC_STAND.x, y: NPC_STAND.y };
    if (name === "garden" && plotObs[0]) return { x: plotObs[0].sx, y: plotObs[0].sy + 20 };
    const cc = myCar(); return cc ? { x: cc.home.x, y: cc.home.z } : { x: PLAZA.x, y: PLAZA.y + 70 };
  };

  /* 建立匹克球場（只建立一次；ctx 由 town 提供） */
  courtG = new THREE.Group(); scene.add(courtG);
  court = createCourt({
    pickle: o.pickle, root: courtG, solids: courtReg.solids, uiRoot: root,
    proxy: (...a) => courtReg.proxies.push(a),
    addMarker: (...a) => courtReg.markers.push(a),
    label: (...a) => courtReg.labels.push(a),
    getPos: () => pos, report, note: m => o.note(m),
    walkTo: (x, y) => { courtWalk = true; try { walkTo(x, y); } finally { courtWalk = false; } },
    lock: (x, y, yw) => { if (drv) return; path = []; fs = null; sitting = null; pendingSit = null; pos.x = x; pos.y = y; yaw = yw; near = null; }
  });
  /* 建立水果合成遊戲庭 */
  fruG = new THREE.Group(); scene.add(fruG);
  fruity = createFruity({
    api: o.fruity, root: fruG, solids: fruReg.solids, uiRoot: root,
    proxy: (...a) => fruReg.proxies.push(a),
    addMarker: (...a) => fruReg.markers.push(a),
    label: (...a) => fruReg.labels.push(a),
    getPos: () => pos
  });

  /* 建立社區任務官 NPC */
  npcG = new THREE.Group(); scene.add(npcG);
  npc = createNpc({
    api: o.npc, root: npcG, solids: npcReg.solids, tagsEl: o.tagsEl,
    proxy: (...a) => npcReg.proxies.push(a),
    addMarker: (...a) => npcReg.markers.push(a),
    label: (...a) => npcReg.labels.push(a),
    getPos: () => pos,
    project: (x, y, z) => { v3.set(x, y, z).project(cam); return { x: v3.x * 0.5 + 0.5, y: -v3.y * 0.5 + 0.5, vis: v3.z < 1 && Math.abs(v3.x) < 1.2 && Math.abs(v3.y) < 1.2 }; },
    refreshPrompt: () => prompt()
  });

  /* 建立皇家電影院 */
  cinG = new THREE.Group(); scene.add(cinG);
  cinema = createCinema({
    api: o.cinema, root: cinG, solids: cinReg.solids, uiRoot: root, canvas: c, tagsEl: o.tagsEl,
    proxy: (...a) => cinReg.proxies.push(a),
    addMarker: (...a) => cinReg.markers.push(a),
    label: (...a) => cinReg.labels.push(a),
    getPos: () => pos, sitting: () => sitting,
    walkTo: (x, y) => walkTo(x, y),
    flash: () => { const f = o.fadeEl; if (f) { f.classList.add("on"); setTimeout(() => f.classList.remove("on"), 300); } },
    view: () => ({ w: c.clientWidth, h: c.clientHeight }),
    note: m => o.note(m)
  });
  if (cinema) {
    // 門前的 6 根裝飾柱：把碰撞縮成中心一小點，避免擠到走不過去
    const zf = CIN.cz + CIN.d / 2;
    cinReg.solids = cinReg.solids.map(r => (r[1] === zf + 5 && r[3] === zf + 13) ? [(r[0] + r[2]) / 2 - 1.5, zf + 7.5, (r[0] + r[2]) / 2 + 1.5, zf + 10.5] : r);
  }

  /* 建立貪吃蛇競技場 */
  snkG = new THREE.Group(); scene.add(snkG);
  snake = createSnake({
    root: snkG, solids: snkReg.solids, uiRoot: root, uid: o.uid,
    proxy: (...a) => snkReg.proxies.push(a),
    addMarker: (...a) => snkReg.markers.push(a),
    label: (...a) => snkReg.labels.push(a),
    getPos: () => pos, note: m => o.note(m),
    award: (n, why) => o.award(n, why)
  });

  /* 建立投籃機 */
  hoopG = new THREE.Group(); scene.add(hoopG);
  hoops = createHoops({
    api: o.hoops, root: hoopG, solids: hpReg.solids, uiRoot: root, mach: HOOP_MACH,
    proxy: (...a) => hpReg.proxies.push(a),
    addMarker: (...a) => hpReg.markers.push(a),
    label: (...a) => hpReg.labels.push(a),
    getPos: () => pos, note: m => o.note(m)
  });

  /* 建立場館音樂 */
  music = createMusic({ api: o.music, btn: root.querySelector("#gMusic") });
  chat = createChat({ db: o.db, uid: o.uid, name: o.myName, uiRoot: root });
  /* 公共會議室視訊 */
  if (o.db) {
    meeting = createMeeting({ db: o.db, uid: o.uid, name: o.myName, admin: !!o.admin, uiRoot: root, note: m => o.note(m) });
    const [scx, scz] = W(541, 40);
    meeting.attach(scene, { x: scx, y: 23.2, z: scz + 1.7, w: 45.5 }, { x: PLAZA.x, y: 44.5, z: PLAZA.y - 48.2, w: 140 });
  }

  // 出生點：預設是自己家門口
  function spawnPoint() {
    let sp;
    if (o.spawn === "meeting") sp = { x: PLAZA.x, y: PLAZA.y + 70 };
    else if (o.spawn === "lake") sp = { x: fishSpots[0].sx, y: fishSpots[0].sy };
    else if (o.spawn === "court") sp = { x: COURT.cx - 110, y: COURT.cz + 3 };
    else if (o.spawn === "fruity") sp = { x: HALL.cx, y: HALL.cz + HALL.d / 2 + 30 };
    else if (o.spawn === "cinema") sp = { x: CIN_STAND.x, y: CIN_STAND.y };
    else if (o.spawn === "snake") sp = { x: SNK_STAND.x, y: SNK_STAND.y };
    else if (o.spawn === "hoops") sp = { x: HOOP_MACH[0].sx, y: HOOP_MACH[0].sy };
    else if (o.spawn === "npc") sp = { x: NPC_STAND.x, y: NPC_STAND.y };
    else if (o.spawn === "garden" && plotObs[0]) sp = { x: plotObs[0].sx, y: plotObs[0].sy };
    else if (o.spawn === "car" && myCar()) sp = standNear(myCar());
    else sp = { x: doorOb.sx, y: doorOb.sy };
    return { x: sp.x, y: sp.y };
  }

  myEl = mkLabel(o.myName || "我", "who me");
  build();
  autoSpawn = spawnPoint(); pos = { ...autoSpawn }; yaw = 0;
  manageLots(0, 99);
  const api = {
    start() { if (!raf) { last = 0; lastBeat = 0; raf = requestAnimationFrame(frame); } if (music) music.resume(); if (chat) chat.resume(); },
    stop() { cancelAnimationFrame(raf); raf = 0; if (music) music.suspend(); if (chat) chat.suspend(); },
    beat() { report(); },
    destroy() {
      cancelAnimationFrame(raf); raf = 0; clearTimeout(venueT); ac.abort(); wxFx.destroy(); lamps.destroy();
      if (court) { court.destroy(); court = null; } if (courtG) scene.remove(courtG); o.pickle?.destroy?.();
      if (fruity) { fruity.destroy(); fruity = null; } if (fruG) scene.remove(fruG);
      if (npc) { npc.destroy(); npc = null; } if (npcG) scene.remove(npcG);
      if (cinema) { cinema.destroy(); cinema = null; } if (cinG) scene.remove(cinG);
      if (snake) { snake.destroy(); snake = null; } if (snkG) scene.remove(snkG);
      if (hoops) { hoops.destroy(); hoops = null; } if (hoopG) scene.remove(hoopG);
      if (music) { music.destroy(); music = null; }
      if (chat) { chat.destroy(); chat = null; }
      if (meeting) { meeting.destroy(); meeting = null; }
      peers.forEach(e => { if (e.rig) { scene.remove(e.rig.root); free3(e.rig.root); } removeCar(e); if (e.rod) { scene.remove(e.rod); freeRod(e.rod); } e.el.remove(); }); peers.clear();
      fx.forEach(f => { scene.remove(f.m); free3(f.m); }); fx = [];
      if (myRod) { scene.remove(myRod); freeRod(myRod); }
      houseLabels.forEach(l => l.el.remove()); myEl?.remove(); if (myRig) free3(myRig.root);
      if (home) { scene.remove(home.g); dispose(home.g); }
      lots.forEach(unloadLot); if (worldG) dispose(worldG); wtex.dispose(); ltex.dispose(); waterMat.dispose(); lakeMat.dispose(); renderer.dispose();
    },
    refresh() { if (o.houseVer() !== hv) build(); else refreshGarden(); prompt(); },
    goto(name) {
      if (court && court.playing()) { o.note("比賽中，請先按「離開」"); return; }
      if (inHome) { exitHome(() => api.goto(name)); return; }
      if (name === "mountain") { if (drv) { o.note("請先下車再登山"); return; } const s = trailStart(); walkTo(s.x, s.y); path = []; pos.x = s.x; pos.y = s.y + 20; report(); return; }
      if (drv) { if (!drv.exit) { drv.target = carSpotFor(name); report(); } return; }
      if (name === "meeting") walkTo(PLAZA.x, PLAZA.y + 70);
      else if (name === "lake") walkTo(fishSpots[0].sx, fishSpots[0].sy);
      else if (name === "court") walkTo(COURT.cx - 92, COURT.cz + 3);
      else if (name === "fruity") walkTo(HALL.cx, HALL.cz + HALL.d / 2 + 30);
      else if (name === "cinema") walkTo(CIN_STAND.x, CIN_STAND.y);
      else if (name === "snake") walkTo(SNK_STAND.x, SNK_STAND.y);
      else if (name === "hoops") walkTo(HOOP_MACH[0].sx, HOOP_MACH[0].sy);
      else if (name === "npc") walkTo(NPC_STAND.x, NPC_STAND.y);
      else if (name === "garden" && plotObs[0]) walkTo(plotObs[0].sx, plotObs[0].sy);
      else if (name === "car" && myCar()) { const p = standNear(myCar()); walkTo(p.x, p.y); }
      else walkTo(doorOb.sx, doorOb.sy);
    }
  };
  return api;
}
