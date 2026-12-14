/* PWA：註冊 Service Worker，並在頁首加上「安裝」按鈕。
   Chrome／Edge／Android：瀏覽器判定可安裝時才顯示，點了會跳出安裝視窗。
   iPhone／iPad Safari 沒有安裝視窗，點按鈕會顯示「加入主畫面」的做法。 */
(function () {
  if ("serviceWorker" in navigator) addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  var standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone;
  if (standalone) return;
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  var deferred = null;

  function btn() {
    var b = document.getElementById("installBtn");
    if (b) return b;
    var box = document.querySelector(".top-actions");
    if (!box) return null;
    b = document.createElement("button");
    b.type = "button"; b.id = "installBtn"; b.className = "icon-btn install-btn hidden";
    b.textContent = "⤓ 安裝"; b.title = "安裝成 App";
    box.insertBefore(b, document.getElementById("refreshBtn") || box.firstChild);
    b.addEventListener("click", function () {
      if (deferred) {
        deferred.prompt();
        deferred.userChoice.finally(function () { deferred = null; b.classList.add("hidden"); });
      } else if (ios) {
        alert("在 Safari 點下方的「分享」按鈕，再選「加入主畫面」，就能像 App 一樣開啟。");
      }
    });
    return b;
  }
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); deferred = e;
    var b = btn(); if (b) b.classList.remove("hidden");
  });
  window.addEventListener("appinstalled", function () { deferred = null; var b = btn(); if (b) b.classList.add("hidden"); });
  document.addEventListener("DOMContentLoaded", function () {
    var b = btn(); if (b && ios) b.classList.remove("hidden");
  });
})();
