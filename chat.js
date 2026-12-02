/* 住宅區聊天室：左下角。訊息不存在本機；離開遊戲頁就停止監聽、清空畫面，並刪除自己這次送出的訊息 */
import { collection, addDoc, deleteDoc, doc, onSnapshot, query, where } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const MAX_LEN = 100, MAX_LINES = 30, FADE_MS = 15000, GAP_MS = 1200;

export function createChat({ db, uid, name, uiRoot }) {
  if (!db || !uid || !uiRoot) return null;
  const myName = String(name || "學員").slice(0, 12);
  const el = document.createElement("div");
  el.className = "g-chat";
  el.innerHTML = `<div class="g-chat-log"></div><div class="g-chat-row"><input type="text" maxlength="${MAX_LEN}" placeholder="說點什麼…" enterkeyhint="send" autocomplete="off"><button type="button" class="g-chat-send">送出</button></div><button type="button" class="g-chat-btn" aria-label="聊天室">💬</button>`;
  uiRoot.appendChild(el);
  const log = el.querySelector(".g-chat-log"), input = el.querySelector("input"), btn = el.querySelector(".g-chat-btn"), sendBtn = el.querySelector(".g-chat-send");
  let unsub = null, mine = [], lastSend = 0, timers = new Set(), dead = false;

  const setOpen = on => {
    el.classList.toggle("open", on);
    if (on) { setTimeout(() => input.focus(), 30); log.scrollTop = log.scrollHeight; } else input.blur();
  };
  btn.onclick = () => setOpen(!el.classList.contains("open"));

  function addLine(d) {
    if (!d || typeof d.text !== "string") return;
    const line = document.createElement("div");
    line.className = "g-cl" + (d.uid === uid ? " me" : "");
    const b = document.createElement("b"); b.textContent = String(d.name || "住戶").slice(0, 12) + "：";
    const s = document.createElement("span"); s.textContent = d.text.slice(0, MAX_LEN);
    line.append(b, s); log.appendChild(line);
    while (log.children.length > MAX_LINES) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    const tm = setTimeout(() => { timers.delete(tm); line.classList.add("old"); }, FADE_MS); timers.add(tm);
    if (d.uid !== uid && !el.classList.contains("open")) btn.classList.add("ping");
  }
  btn.addEventListener("click", () => btn.classList.remove("ping"));

  async function send() {
    const text = input.value.trim().slice(0, MAX_LEN);
    if (!text) return;
    const now = Date.now();
    if (now - lastSend < GAP_MS) return;
    lastSend = now; input.value = "";
    try { const r = await addDoc(collection(db, "townChat"), { uid, name: myName, text, t: now }); mine.push(r.id); }
    catch (e) { console.warn("聊天室送出失敗（Firestore Rules 可能尚未更新）", e.code || e.message); }
  }
  sendBtn.onclick = send;
  input.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); send(); } });
  input.addEventListener("keyup", e => e.stopPropagation());

  function start() {
    if (unsub || dead) return;
    let first = true;   // 第一批是「進來之前」的舊訊息，直接略過，只顯示之後新來的
    try {
      unsub = onSnapshot(query(collection(db, "townChat"), where("t", ">", Date.now() - 600000)),
        snap => { if (first) { first = false; return; } snap.docChanges().forEach(c => { if (c.type === "added") addLine(c.doc.data()); }); },
        e => console.warn("聊天室同步失敗（Firestore Rules 可能尚未更新）", e.code || e.message));
    } catch (e) { console.warn(e); }
  }
  function clear() { timers.forEach(clearTimeout); timers.clear(); log.innerHTML = ""; input.value = ""; btn.classList.remove("ping"); setOpen(false); }
  function suspend() {
    if (unsub) { try { unsub(); } catch (_) { /* 忽略 */ } unsub = null; }
    const ids = mine; mine = [];
    ids.forEach(id => deleteDoc(doc(db, "townChat", id)).catch(() => {}));   // 離開就把自己的訊息一併清掉
    clear();
  }
  start();
  return {
    resume: start, suspend,
    destroy() { dead = true; suspend(); el.remove(); }
  };
}
