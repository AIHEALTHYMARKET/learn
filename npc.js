/* ═════════ 社區任務官 NPC（住宅區中央廣場）═════════
   ・站在廣場南側的小講台，頭上有「！」（今日任務還沒完成）或「✓」（已完成）。
   ・走近會冒出短句泡泡；走到她面前按「聊聊今日任務」→ 一句一句出現在頭上的對話泡泡（打字效果），
     按「繼續」看下一句（也可以直接點泡泡），最後一句可選擇直接前往：學習任務／房子裝潢／任務清單／遊戲庭／跟進任務。
   ・說話內容全部由 game.js 的 api.daily() 動態產生。
   ・【新】跟進網站任務：api.daily().fq = { state, wings, tasks:[{id,title,sub,done}] }
       state="ok"（有用跟進網站）→ 顯示逾期／跟進／邀約三項任務與進度，每項 500 coin、全完成得發光翅膀
       state="unlinked"/"mismatch" → 只提醒一句「到跟進任務連結一次」
       其他（none／init／沒提供）→ 完全不顯示跟進任務
   ctx: { api, root, solids, proxy, addMarker, label, getPos, project, tagsEl, refreshPrompt }
   api: { daily(), goTask(id), openMenu(tab), goPlace(key) } */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { Bld, buildCat } from "./world.js";

export const NPC = { x: 1100, z: 312 };
export const NPC_STAND = { x: 1100, y: 340 };
const LOOK = {
  skin: { id: "npc_q", breed: "ragdoll" }, fur: { id: "npc_qf", color: "#fbf6ee" }, hair: null,
  outfit: { id: "npc_qo", kind: "suit", color: "#1e2c4a", color2: "#f6d365" }, acc: { id: "npc_qa", kind: "glasses" }
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const NUM = ["一", "二", "三", "四", "五"];

let cssDone = false;
function injectCss() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement("style"); s.id = "npcCss";
  s.textContent = `.g-bubble{position:absolute;transform:translate(-50%,-100%);width:max-content;max-width:64%;background:#fff;color:#172235;border:2px solid #17243a;border-radius:16px;padding:9px 14px 15px;font-size:13px;font-weight:700;line-height:1.55;box-shadow:0 6px 18px #0006;pointer-events:auto;cursor:pointer;z-index:3;text-align:left;white-space:pre-wrap}
.g-bubble:after{content:"";position:absolute;left:50%;bottom:-9px;width:14px;height:14px;background:#fff;border-right:2px solid #17243a;border-bottom:2px solid #17243a;transform:translateX(-50%) rotate(45deg)}
.g-bubble .g-br{visibility:hidden}
.g-bubble .g-bn{position:absolute;right:9px;bottom:2px;font-style:normal;font-size:10px;color:#c9a45e;animation:gbn 1s infinite}
.g-bubble.tease{font-size:11px;padding:5px 10px;opacity:.95;pointer-events:none;cursor:default;border-width:1.5px}
.g-bubble.tease .g-bn{display:none}
@keyframes gbn{50%{transform:translateY(2px);opacity:.4}}`;
  document.head.appendChild(s);
}

function markTex(txt, bg) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 64; const x = cv.getContext("2d");
  x.fillStyle = bg; x.beginPath(); x.arc(32, 32, 29, 0, 6.2832); x.fill(); x.lineWidth = 4; x.strokeStyle = "#ffffff"; x.stroke();
  x.fillStyle = "#ffffff"; x.font = "900 40px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(txt, 32, 35);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function signTex() {
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 96; const x = cv.getContext("2d");
  x.fillStyle = "#17243a"; x.fillRect(0, 0, 256, 96); x.strokeStyle = "#f6d365"; x.lineWidth = 6; x.strokeRect(5, 5, 246, 86);
  x.fillStyle = "#f6d365"; x.font = "bold 34px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("📋 每日任務", 128, 40);
  x.fillStyle = "#cfd7e3"; x.font = "bold 20px sans-serif"; x.fillText("學習 · 賺 coin · 擴建家園", 128, 74);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// 跟進任務的狀態整理（daily().fq 沒提供時＝不顯示）
const fqInfo = d => {
  const fq = d && d.fq ? d.fq : {}, tasks = Array.isArray(fq.tasks) ? fq.tasks : [];
  const ok = fq.state === "ok" && tasks.length > 0;
  return { ok, link: fq.state === "unlinked" || fq.state === "mismatch", tasks, wings: !!fq.wings, allDone: ok && tasks.every(k => k.done), todo: ok ? tasks.filter(k => !k.done).length : 0 };
};

export function createNpc(ctx) {
  const api = ctx.api; if (!api) return null;
  injectCss();
  const g = new THREE.Group(); ctx.root.add(g);

  /* ── 3D：小講台、告示牌、任務官貓咪、頭上標記 ── */
  const pb = new Bld();
  pb.cyl("#f6d365", 17, 1.4, NPC.x, 0, NPC.z); pb.cyl("#a3162f", 14, 1.6, NPC.x, 0, NPC.z);
  pb.box("#6b4426", 2, 24, 2, NPC.x + 24, 0, NPC.z + 6); pb.box("#6b4426", 2, 24, 2, NPC.x + 42, 0, NPC.z + 6);
  g.add(pb.mesh());
  const board = new THREE.Mesh(new THREE.PlaneGeometry(26, 10), new THREE.MeshBasicMaterial({ map: signTex() })); board.position.set(NPC.x + 33, 24, NPC.z + 7.2); g.add(board);
  const rig = buildCat(LOOK); rig.root.scale.setScalar(0.62); g.add(rig.root);
  const exTex = markTex("!", "#e63950"), okTex = markTex("✓", "#2fae6a");
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: exTex, depthTest: false, transparent: true })); sp.scale.set(8, 8, 1); sp.renderOrder = 10; g.add(sp);
  ctx.solids.push([NPC.x - 9, NPC.z - 8, NPC.x + 9, NPC.z + 8], [NPC.x + 22, NPC.z + 4, NPC.x + 44, NPC.z + 9]);

  const ob = { npc: 1, sx: NPC_STAND.x, sy: NPC_STAND.y, fx: NPC.x, fz: NPC.z, h: 34, r: 34 };
  ctx.proxy(ob, 26, 38, 26, NPC.x, 19, NPC.z); ctx.addMarker(ob, 44); ctx.label("📋 任務官 小喵", NPC.x, 40, NPC.z);

  /* ── 對話泡泡（頭上）── */
  const bub = document.createElement("div"); bub.className = "g-bubble hidden";
  bub.innerHTML = `<span class="g-bs"></span><span class="g-br"></span><i class="g-bn">▶</i>`;
  ctx.tagsEl.appendChild(bub);
  const bs = bub.querySelector(".g-bs"), br = bub.querySelector(".g-br"), bn = bub.querySelector(".g-bn");
  let shownKey = "", vis = false;
  const setBubble = (chars, shown, arrow, tease) => {
    const k = chars.length + ":" + shown + ":" + arrow + ":" + tease + ":" + chars[0] + chars[chars.length - 1];
    if (k === shownKey) return; shownKey = k;
    bs.textContent = chars.slice(0, shown).join(""); br.textContent = chars.slice(shown).join(""); bn.style.display = arrow ? "" : "none"; bub.classList.toggle("tease", !!tease);
  };
  const hide = () => { if (vis) { vis = false; bub.classList.add("hidden"); } };

  /* ── 對話內容 ── */
  function script() {
    const d = api.daily(), f = fqInfo(d), L = [], h = new Date().getHours(), hi = h < 11 ? "早安" : h < 18 ? "午安" : "晚安";
    let n = 0; const head = () => "第" + NUM[n++] + "件事";
    L.push(`${hi}，${d.name}！我是社區任務官小喵 🐱`);
    L.push("每天我都會提醒你今天要完成的事，一件一件來～");
    L.push(`📚 ${head()}：今日學習任務`);
    if (!d.tasks.length) L.push(d.reason === "none" ? "管理員還沒有設定今天的學習任務，先做下一件事吧！" : d.reason === "off" ? "目前讀不到任務內容，可能還沒取得該分類的進入權限。" : "你已經把指定的學習單元都學完了，今天沒有新任務，太厲害了！");
    else {
      d.tasks.forEach((t, i) => L.push(`${d.tasks.length > 1 ? `任務 ${i + 1}：` : ""}《${t.title}》（${t.cat}）${t.done ? " ✅ 已完成" : ""}`));
      if (d.allDone) { L.push("學習任務全部完成了，你真棒！🎉"); L.push("今天的遊戲庭可以無限暢玩囉 🎮"); }
      else { L.push("怎麼算完成？學完單元後，在該單元的筆記寫下「超過 50 字」的心得。"); L.push("完成任務，就獎勵你：今天遊戲庭無限玩次數 🎮"); }
    }
    // 【新】跟進網站任務：只有「有在用跟進網站」的學員才會看到
    if (f.ok) {
      L.push(`📞 ${head()}：跟進網站任務（每項 500 coin，沒有上限）`);
      f.tasks.forEach(k => L.push(`${k.done ? "✅" : "⬜"} ${k.title}\n${k.sub}`));
      if (f.allDone) L.push(f.wings ? "三項都完成了！你已經擁有發光的翅膀 ✨" : "三項都完成了！發光的翅膀送給你 ✨");
      else {
        L.push("到跟進網站完成後，回到遊戲會自動同步，達標就發 500 coin～");
        L.push(f.wings ? "你已經擁有發光的翅膀了 ✨，繼續賺 coin 吧！" : "同一天把三項全部完成，還能獲得發光的翅膀 ✨");
      }
    }
    L.push(`🏡 ${head()}：賺 coin，擴建你的家！`);
    if (d.goal > 0) L.push(`今天已賺 ${d.earned} coin，目標 ${d.goal} coin${d.earned >= d.goal ? " ✅" : ""}`);
    L.push("收成花園、湖邊釣魚賣魚、玩遊戲庭、完成學習單元，都能賺 coin。");
    L.push(d.decoLv < d.decoMax ? `房子外觀裝潢 ${d.decoLv}/${d.decoMax}，下一個是「${d.decoNext}」！` : "房子外觀裝潢已經全部完成了，好漂亮！");
    if (d.nextRank) L.push(`獎銜晉升時房子還會升級喔！下一個獎銜：${d.nextRank}`);
    if (f.link) L.push("📞 如果你有在用「跟進網站」，到選單的「跟進任務」連結一次，就能領跟進獎勵囉！");
    L.push("要現在出發嗎？");
    return L;
  }

  let dlg = null;
  const end = () => { dlg = null; shownKey = ""; hide(); ctx.refreshPrompt(); };
  const setLine = () => { dlg.chars = Array.from(dlg.lines[dlg.i]); dlg.shown = 0; dlg.t0 = Date.now(); ctx.refreshPrompt(); };
  const start = () => { dlg = { lines: script(), i: 0, chars: [], shown: 0, t0: 0 }; setLine(); };
  const advance = () => {
    if (!dlg) return;
    if (dlg.shown < dlg.chars.length) { dlg.shown = dlg.chars.length; ctx.refreshPrompt(); return; }
    if (dlg.i < dlg.lines.length - 1) { dlg.i++; setLine(); }
  };
  const skip = () => { if (!dlg) return; dlg.i = dlg.lines.length - 1; setLine(); };
  bub.addEventListener("click", () => { if (dlg) advance(); });

  function choices() {
    const d = api.daily(), f = fqInfo(d), todo = d.tasks.filter(t => !t.done), acts = [];
    if (todo.length) acts.push({ label: todo.length === 1 ? "📚 去學習任務" : "📚 學習任務", fn: () => { end(); todo.length === 1 ? api.goTask(todo[0].id) : api.openMenu("daily"); } });
    if (f.ok && f.todo) acts.push({ label: "📞 跟進任務", fn: () => { end(); api.openMenu("follow"); } });
    else if (f.link) acts.push({ label: "🔗 連結跟進網站", fn: () => { end(); api.openMenu("follow"); } });
    acts.push({ label: "🏡 擴建房子", fn: () => { end(); api.openMenu("deco"); } });
    acts.push({ label: "🍉 去遊戲庭", fn: () => { end(); api.goPlace("fruity"); } });
    acts.push({ label: "📋 任務清單", fn: () => { end(); api.openMenu("daily"); } });
    acts.push({ label: "稍後再說", fn: end });
    return acts;
  }

  /* ── 每幀更新 ── */
  let lastSt = 0, st = null, yaw = 0;
  const teaseLines = () => {
    if (!st) return ["嗨～"];
    const f = fqInfo(st), L = [];
    if (st.allDone) L.push("🎉 今日學習任務全部完成！", "遊戲庭今天無限玩～");
    else if (st.tasks.length) L.push("📋 今天的學習任務還沒完成喔～", "寫下超過 50 字的筆記，遊戲就能無限玩！");
    if (f.ok) L.push(f.allDone ? "📞 跟進任務全部完成！" : `📞 跟進網站還有 ${f.todo} 項任務，每項 500 coin！`);
    if (!L.length) L.push("今天也要賺 coin 擴建家園喔！", "來找我聊聊今日任務～");
    else L.push("來找我領任務吧！");
    return L;
  };
  function update(t, now) {
    const p = ctx.getPos(), d = Math.hypot(p.x - NPC.x, p.y - NPC.z);
    let ty = d < 220 ? Math.atan2(p.x - NPC.x, p.y - NPC.z) : 0, dy = ty - yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; yaw += dy * 0.15;
    rig.update(t, false, false); rig.root.position.set(NPC.x, 1.6, NPC.z); rig.root.rotation.y = yaw;
    if (now - lastSt > 800) {
      lastSt = now; try { st = api.daily(); } catch (_) { st = null; }
      if (st) {
        const f = fqInfo(st), hasStudy = st.tasks.length > 0;
        sp.visible = hasStudy || f.ok;                                           // 學習任務或跟進任務有任何一項就顯示標記
        const allOk = (!hasStudy || st.allDone) && (!f.ok || f.allDone);        // 兩邊都完成才是 ✓
        sp.material.map = allOk ? okTex : exTex; sp.material.needsUpdate = true;
      }
    }
    sp.position.set(NPC.x, 29 + Math.sin(t / 260) * 1.6, NPC.z);
    if (dlg && d > 90) end();
    if (dlg) {
      const n = dlg.chars.length, want = Math.min(n, Math.floor((now - dlg.t0) / 30));
      if (want !== dlg.shown) { dlg.shown = want; if (want >= n) ctx.refreshPrompt(); }
    }
    let show = false;
    if (dlg) { setBubble(dlg.chars, dlg.shown, dlg.shown >= dlg.chars.length && dlg.i < dlg.lines.length - 1, false); show = true; }
    else if (d < 190 && st) { const L = teaseLines(), line = L[Math.floor(now / 4500) % L.length]; setBubble(Array.from(line), line.length, false, true); show = true; }
    if (show) {
      const pr = ctx.project(NPC.x, 60, NPC.z);
      if (pr.vis) { bub.style.left = clamp(pr.x, 0.33, 0.67) * 100 + "%"; bub.style.top = Math.max(pr.y, 0.3) * 100 + "%"; if (!vis) { vis = true; bub.classList.remove("hidden"); } }
      else hide();
    } else hide();
  }

  return {
    ob, update,
    info() {
      if (!dlg) return { name: "📋 社區任務官 小喵", acts: [{ label: "💬 聊聊今日任務", fn: start }] };
      const last = dlg.i >= dlg.lines.length - 1, typed = dlg.shown >= dlg.chars.length;
      if (!last || !typed) return { name: "📋 任務官 小喵", acts: last ? [{ label: "繼續 ▶", fn: advance }] : [{ label: "繼續 ▶", fn: advance }, { label: "跳過", fn: skip }] };
      return { name: "📋 要出發嗎？", acts: choices() };
    },
    destroy() {
      bub.remove(); ctx.root.remove(g);
      g.traverse(x => { x.geometry?.dispose?.(); const m = x.material; if (m && m.map) m.map.dispose?.(); });
    }
  };
}
