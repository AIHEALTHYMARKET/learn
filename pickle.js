/* ═════════ 匹克球比賽引擎（15 分制；可與 NPC 對打，或與在線學員即時對戰）═════════
   ・回合制「時機回擊」：球飛過來時，在亮區內按下「回擊」就能打回去；打得越準、越後面回合，球越快、亮區越小。
   ・15 分制：先拿 15 分且領先 2 分獲勝（最多打到 20 分）。每一分都算分，得分的人下一球發球。
   ・對戰資料存在 Firestore 單一文件 matches/court1（一座球場）；所有狀態改變都用交易（transaction）＋步數檢查，避免兩邊同時寫入互相覆蓋。
   ・NPC 對打完全在本機進行，不寫資料庫。
   ・o: { db, uid, name, note(msg), reward(kind) → 實際發出的 coin（0＝已達每日上限）} */
import { doc, onSnapshot, runTransaction, deleteDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export const WIN = 15, CAP = 20;
export const winW = rl => Math.max(140, 270 - rl * 7);                         // 回擊判定寬度（毫秒，±）
const nextDur = (rl, q) => Math.round(Math.max(600, Math.min(1400, 1350 - rl * 40 - q * 280)));   // 球飛行時間
const rid = () => Math.random().toString(36).slice(2, 10);
const STALE_WAIT = 40000, STALE_ANY = 45000;

export function createPickle(o) {
    const gate = o.gate || null; let countedMid = "";
const ref = doc(o.db, "matches", "court1");
  let pressedStep = -1, D = null, npc = false, me = 0, flyStart = 0, lastChange = Date.now(), busy = -1, awarded = "", lastReward = 0, plan = null, cool = 0, first = true, starting = false;
  const note = m => { try { o.note && o.note(m); } catch (_) { /* 忽略 */ } };

    function setD(nd) {
    const prev = D; D = nd;
    if (!npc) me = nd.p1 === o.uid ? 1 : nd.p2 === o.uid ? 2 : 0;
    if (!prev || prev.mid !== nd.mid) lastReward = 0;
    if (gate && !npc && me && nd.ph === "serve" && countedMid !== nd.mid) { countedMid = nd.mid; gate.use("pickPk"); }   // PK 真的開打才算一次
    if (!prev || prev.step !== nd.step || prev.mid !== nd.mid) {
      lastChange = Date.now();
      if (nd.ph === "fly") flyStart = lastChange;
      if (nd.ph === "end" && (!prev || prev.ph !== "end") && me && nd.w === me && !nd.ab && awarded !== nd.mid) {
        awarded = nd.mid; try { lastReward = (o.reward && o.reward(npc ? "npc" : "pvp")) | 0; } catch (_) { lastReward = 0; }
      }
    }
  }

  function clear() { D = null; me = 0; npc = false; plan = null; busy = -1; }

  /* 所有狀態改變都走這裡（NPC＝直接改本機；對戰＝交易寫入） */
  async function commit(mut) {
    if (!D) return;
    const exp = D.step; if (busy === exp) return; busy = exp;
    if (npc) { const nd = { ...D }; mut(nd); nd.step = exp + 1; nd.t = Date.now(); setD(nd); return; }
    try {
      const nd = await runTransaction(o.db, async tx => {
        const s = await tx.get(ref); if (!s.exists()) return null;
        const cur = s.data(); if (cur.step !== exp) return null;
        const n = { ...cur }; mut(n); n.step = exp + 1; n.t = Date.now(); tx.set(ref, n); return n;
      });
      if (nd) setD(nd);
    } catch (e) { console.warn("球場寫入失敗", e.code || e.message); busy = -1; }
  }
  const serveMut = n => { n.ph = "fly"; n.ht = n.sv; n.dur = 1250; n.q = 0.5; n.rl = 1; };
  function point(side, timeout) {
    commit(n => {
      if (side === 1) n.s1++; else n.s2++;
      n.rl = 0; n.to = timeout ? (n.to || 0) + 1 : 0;
      const sw = side === 1 ? n.s1 : n.s2, lo = side === 1 ? n.s2 : n.s1;
      if ((sw >= WIN && sw - lo >= 2) || sw >= CAP) { n.ph = "end"; n.w = side; }
      else if (n.to >= 3) { n.ph = "end"; n.w = side; n.ab = 1; }          // 連續 3 次沒人回擊：視為離開，比賽中止（不發 coin）
      else { n.ph = "serve"; n.sv = side; }
    });
  }

  /* 計時：判定沒回擊、NPC 行動、等待心跳、結束後清場 */
  function tick() {
    if (!D) return; const now = Date.now();
    if (D.ph === "fly") {
      const recv = D.ht === 1 ? 2 : 1, W = winW(D.rl), end = flyStart + D.dur;
      if (npc) {
        if (recv === 2) {
          if (!plan || plan.step !== D.step) plan = { step: D.step, ok: Math.random() < Math.max(0.5, Math.min(0.92, 0.97 - 0.12 * D.q - D.rl * 0.004)), q: 0.35 + Math.random() * 0.55, at: end + 120 + Math.random() * 140 };
          if (now >= plan.at) { const q = plan.q; if (plan.ok) commit(n => { n.ht = 2; n.q = q; n.rl = n.rl + 1; n.dur = nextDur(n.rl, q); n.to = 0; }); else point(1, false); }
        } else if (now > end + W) point(2, pressedStep !== D.step);
      } else if (me && me === recv && now > end + W) point(D.ht, pressedStep !== D.step);
      else if (me && me === D.ht && now > end + W + 4500) point(me, true);        // 對手離線：由打出球的人結算
    } else if (D.ph === "serve") {
      if (npc && D.sv === 2) { if (now - lastChange > 1100) commit(serveMut); }
      else if (me && D.sv === me) { if (now - lastChange > 12000) commit(serveMut); }  // 太久沒發球：自動發球
      else if (!npc && me && now - lastChange > 28000) commit(n => { n.ph = "end"; n.w = me; n.ab = 1; });
    } else if (D.ph === "wait") {
      if (!npc && me === 1 && now - lastChange > 10000) commit(() => {});         // 等待中的心跳
    } else if (D.ph === "end" && now - lastChange > 5500) {
      if (!npc && me === 1) deleteDoc(ref).catch(() => {});
      clear();
    }
  }
  const timer = setInterval(tick, 120);

  const unsub = onSnapshot(ref, snap => {
    const isFirst = first; first = false;
    if (npc || starting) return;
    if (!snap.exists()) { if (D) clear(); return; }
    const nd = snap.data();
    if (!D) {
      if (nd.ph === "end") return;
      if (isFirst && nd.p1 === o.uid && nd.ph === "wait") { deleteDoc(ref).catch(() => {}); return; }   // 上次離開時留下的
    }
    setD(nd);
  }, e => console.warn("球場同步失敗（Firestore Rules 可能尚未更新）", e.code || e.message));

  return {
    view() {
      if (!D) return null;
      return { ph: D.ph, me, npc, sv: D.sv, ht: D.ht, dur: D.dur, rl: D.rl, step: D.step, q: D.q, w: D.w, ab: D.ab, flyStart, W: winW(D.rl), reward: lastReward,
        a: { uid: D.p1, name: D.n1, score: D.s1 }, b: { uid: D.p2, name: D.n2, score: D.s2 } };
    },
    status() {
      if (!D || D.ph === "end") return { kind: "free" };
      if (!me && Date.now() - lastChange > STALE_ANY) return { kind: "free" };
      return { kind: D.ph === "wait" ? "wait" : "busy", n1: D.n1, n2: D.n2, s1: D.s1, s2: D.s2 };
    },
    sideOf(uid) { return D && !npc ? (D.p1 === uid ? 1 : D.p2 === uid ? 2 : 0) : 0; },
    /* 加入等待中的學員；沒有人就自己在場邊等 */
        async start() {
      if (me || starting) return;
      if (gate && gate.blocked("pickPk")) { note("匹克球 PK 已玩滿 3 次，請先看廣告"); gate.ad("pickPk"); return; }
      starting = true;
         try {
        const res = await runTransaction(o.db, async tx => {
          const s = await tx.get(ref), now = Date.now(), cur = s.exists() ? s.data() : null;
          if (cur && cur.ph === "wait" && cur.p1 !== o.uid && now - cur.t < STALE_WAIT) { const n = { ...cur, p2: o.uid, n2: o.name, ph: "serve", sv: 1, step: cur.step + 1, t: now, to: 0 }; tx.set(ref, n); return { n }; }
          if (!cur || cur.ph === "end" || now - cur.t > STALE_WAIT - 5000 || cur.p1 === o.uid) {
            const n = { mid: rid(), p1: o.uid, n1: o.name, p2: "", n2: "", s1: 0, s2: 0, sv: 1, step: 0, ph: "wait", ht: 0, dur: 0, q: 0, rl: 0, w: 0, ab: 0, to: 0, t: now }; tx.set(ref, n); return { n };
          }
          return { busy: true };
        });
        if (res.busy) note("球場正在使用中，可以站在旁邊觀戰"); else { npc = false; busy = -1; setD(res.n); }
      } catch (e) { console.warn(e); note("無法連線球場（請確認 Firestore Rules 已加入 matches）"); }
      starting = false;
    },
        async startNpc() {
      if (me && !npc) await this.leave();
      if (me) return;
      if (gate && gate.blocked("pickNpc")) { note("NPC 對打已玩滿 3 次，請先看廣告"); gate.ad("pickNpc"); return; }
      if (gate) gate.use("pickNpc");
      npc = true; me = 1; busy = -1; plan = null;
      setD({ mid: rid(), p1: o.uid, n1: o.name, p2: "npc", n2: "小白（NPC）", s1: 0, s2: 0, sv: 1, step: 0, ph: "serve", ht: 0, dur: 0, q: 0, rl: 0, w: 0, ab: 0, to: 0, t: Date.now() });
    },

    serve() { if (D && D.ph === "serve" && me && D.sv === me) commit(serveMut); },
    /* 回擊：回傳 "early"（太早）／"ok" */
    hit() {
      if (!D || D.ph !== "fly" || !me || me === D.ht) return;
      const now = Date.now(); pressedStep = D.step; if (now < cool) return "early";
      const W = winW(D.rl), err = now - (flyStart + D.dur);
      if (err < -W) { cool = now + 450; return "early"; }
      if (err > W) return;
      const q = Math.max(0.05, 1 - Math.abs(err) / W), m = me;
      commit(n => { n.ht = m; n.q = q; n.rl = n.rl + 1; n.dur = nextDur(n.rl, q); n.to = 0; });
      return "ok";
    },
    async leave() {
      if (!D) return;
      if (npc) { clear(); return; }
      if (me === 1 && D.ph === "wait") { try { await deleteDoc(ref); } catch (_) { /* 忽略 */ } clear(); return; }
      if (me && D.ph !== "end") { const m = me; await commit(n => { n.ph = "end"; n.w = m === 1 ? 2 : 1; n.ab = 1; }); }
      clear();
    },
    destroy() { clearInterval(timer); unsub(); if (D && me && !npc) { if (me === 1 && D.ph === "wait") deleteDoc(ref).catch(() => {}); else if (D.ph !== "end") { const m = me; commit(n => { n.ph = "end"; n.w = m === 1 ? 2 : 1; n.ab = 1; }); } } }
  };
}
