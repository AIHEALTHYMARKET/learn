/* Service Worker：讓網站可安裝，並在離線時至少能開啟外殼。
   策略：同網域檔案「網路優先、失敗才用快取」，所以更新程式碼後不會卡在舊版。
   Firebase、YouTube、Dropbox 等外部請求、音檔與 Range 請求一律不碰。 */
const V = "unfinished-v1";
const CORE = ["./", "index.html", "styles.css", "desktop.css", "game.css", "theme.js", "app.js", "manifest.webmanifest", "icon-192.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (req.headers.has("range") || /\.(mp3|m4a|wav|ogg|mp4)$/i.test(url.pathname)) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(V).then(c => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(req).then(r => r || (req.mode === "navigate" ? caches.match("index.html") : Response.error())))
  );
});
