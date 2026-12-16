/* ═════════ 拉力條釣魚 fishing.js ═════════
   ・魚一上鉤就進入「拉力條」：連點畫面（或按空白鍵）增加拉力，拉力會自己慢慢下降，魚也會突然用力拉。
   ・拉力要維持在綠色區間，收線進度才會上升；進度滿 100% 才釣到。
   ・拉力到 100 → 線斷了（用力過猛）；拉力太低 → 進度下降，歸零 → 魚脫鉤（太輕不會上鉤）。
   ・魚種越難：綠色區間越窄、魚拉得越猛、收線越慢。
   ・鳀鱼／沙丁鱼／鲭鱼 各湊 SP_NEED 只 → 1 瓶紐崔萊魚油 → 兌換 OIL_COIN coin（兌換邏輯在 game.js）。 */
export const SP_NEED = 6, OIL_COIN = 1000;

// lo～hi＝綠色安全區（拉力%）、pull＝魚用力時每秒增加的拉力、gain＝在安全區內每秒增加的收線進度、w＝出現權重
export const SPECIES = [
  { id: "small", name: "小魚", col: "#ff8a5c", value: 10, w: 52, lo: 30, hi: 80, pull: 20, gain: 32 },
  { id: "anchovy", sp: "anchovy", name: "鳀鱼", col: "#9fd3e8", value: 0, w: 28, lo: 38, hi: 72, pull: 32, gain: 25 },
  { id: "sardine", sp: "sardine", name: "沙丁鱼", col: "#c8d0dc", value: 0, w: 14, lo: 42, hi: 67, pull: 44, gain: 20 },
  { id: "mackerel", sp: "mackerel", name: "鲭鱼", col: "#4aa3ff", value: 0, w: 6, lo: 46, hi: 62, pull: 58, gain: 16 }
];

export function pickSpecies() {
  let r = Math.random() * SPECIES.reduce((a, s) => a + s.w, 0);
  for (const s of SPECIES) { if ((r -= s.w) < 0) return s; }
  return SPECIES[0];
}

const TAP = 8, DECAY = 22, LOOSE = 16, OVER = 5, TIME_LIMIT = 28;

export function createFight({ root, species: S, onEnd }) {
  const el = document.createElement("div");
  el.style.cssText = "position:absolute;inset:0;z-index:40;display:flex;flex-direction:column;justify-content:flex-end;background:rgba(10,20,40,.35);touch-action:manipulation;user-select:none;-webkit-user-select:none;font-family:inherit";
  el.innerHTML = `<div style="margin:0 10px 14px;padding:12px 14px;border-radius:16px;background:rgba(20,28,44,.94);color:#fff;box-shadow:0 6px 24px rgba(0,0,0,.45)">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>🎣 魚上鉤了！連點控制拉力</b><button type="button" data-q style="background:#3a4560;color:#fff;border:0;border-radius:8px;padding:4px 10px;font-size:12px">放棄收竿</button></div>
    <div style="font-size:12px;opacity:.85;margin-bottom:4px">拉力　<span data-msg>穩住！</span></div>
    <div style="position:relative;height:26px;border-radius:13px;background:#3a4560;overflow:hidden">
      <div style="position:absolute;left:${S.lo}%;width:${S.hi - S.lo}%;top:0;bottom:0;background:rgba(80,220,120,.55)"></div>
      <div style="position:absolute;left:85%;right:0;top:0;bottom:0;background:rgba(255,70,70,.45)"></div>
      <div data-m style="position:absolute;top:-2px;bottom:-2px;width:5px;margin-left:-2px;background:#fff;border-radius:3px;box-shadow:0 0 6px #fff"></div>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:10px;opacity:.7;margin:2px 2px 8px"><span>太鬆・魚會脫鉤</span><span>太緊・線會斷</span></div>
    <div style="font-size:12px;opacity:.85;margin-bottom:4px">收線進度</div>
    <div style="height:12px;border-radius:6px;background:#3a4560;overflow:hidden"><i data-p style="display:block;height:100%;width:30%;background:#ffd24a"></i></div>
    <div style="margin-top:12px;padding:16px;text-align:center;border-radius:14px;background:#2f9fd0;font-weight:700;font-size:18px">👆 連點這裡（或按空白鍵）</div>
  </div>`;
  root.appendChild(el);
  const mk = el.querySelector("[data-m]"), pg = el.querySelector("[data-p]"), msg = el.querySelector("[data-msg]");
  let T = S.lo + 4, prog = 35, done = false, raf = 0, last = performance.now(), age = 0, surgeUntil = 0, nextSurge = last + 900 + Math.random() * 1200;

  const finish = (res, silent) => {
    if (done) return; done = true; cancelAnimationFrame(raf);
    document.removeEventListener("keydown", key); el.remove();
    if (!silent && onEnd) onEnd(res);
  };
  const tap = () => { if (done) return; T = Math.min(100, T + TAP); if (T >= 100) finish({ ok: false, why: "snap" }); };
  const key = e => { if (e.code === "Space") { e.preventDefault(); tap(); } };
  el.addEventListener("pointerdown", e => { if (e.target.closest("[data-q]")) return; e.preventDefault(); tap(); });
  el.querySelector("[data-q]").onclick = e => { e.stopPropagation(); finish({ ok: false, quit: true }); };
  document.addEventListener("keydown", key);

  const step = now => {
    if (done) return; raf = requestAnimationFrame(step);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; age += dt;
    if (now >= nextSurge) { surgeUntil = now + 450 + Math.random() * 450; nextSurge = surgeUntil + 700 + Math.random() * 1500; }   // 魚突然用力
    T -= DECAY * dt;
    if (now < surgeUntil) T += S.pull * dt;
    T += Math.sin(age * 7) * S.pull * 0.12 * dt;
    T = Math.max(0, T);
    if (T >= 100) { finish({ ok: false, why: "snap" }); return; }
    let m;
    if (T < S.lo) { prog -= LOOSE * dt; m = "太鬆！快點擊"; }
    else if (T <= S.hi) { prog += S.gain * dt; m = "穩住！"; }
    else { prog -= OVER * dt; m = "太緊！先放開一下"; }
    if (prog >= 100) { finish({ ok: true }); return; }
    if (prog <= 0) { finish({ ok: false, why: "loose" }); return; }
    if (age > TIME_LIMIT) { finish({ ok: false, why: "escape" }); return; }
    mk.style.left = T + "%"; pg.style.width = prog + "%"; msg.textContent = m;
    mk.style.background = T > 85 || T < S.lo ? "#ff6a6a" : "#fff";
  };
  raf = requestAnimationFrame(step);
  return { abort: () => finish(null, true) };
}
