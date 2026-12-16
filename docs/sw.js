"use strict";
// 앱 파일을 바꾸면 VERSION을 올려 이전 캐시를 비웁니다.
var VERSION = "v249";
var SHELL = "ipo-shell-" + VERSION;
var DATA = "ipo-data";
var FILES = ["./", "index.html", "style.css", "app.js", "manifest.webmanifest",
  "icons/icon-192-v5.png", "icons/icon-512-v5.png", "icons/apple-touch-icon-v5.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(Promise.all([
    // cache: "reload"로 브라우저 HTTP 캐시(최대 10분)를 건너뛰어 새 판의 파일을 받습니다(옛 아이콘, 옛 manifest가 섞여 들어가지 않게).
    caches.open(SHELL).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: "reload" }); })); }),
    // 첫 방문 직후 오프라인이 되어도 열리도록 데이터도 미리 받아 둡니다.
    caches.open(DATA).then(function (c) { return c.addAll(["data/deals.json", "data/biotech.json", "data/news.json"]); })
  ]).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== SHELL && k !== DATA; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // 데이터는 최신 우선, 오프라인이면 마지막으로 받은 본을 사용
  if (url.pathname.endsWith("/data/deals.json") || url.pathname.endsWith("/data/biotech.json") || url.pathname.endsWith("/data/news.json")) {
    e.respondWith(fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(DATA).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () { return caches.match(req); }));
    return;
  }
  // 앱 파일은 네트워크 우선(최대 2.5초), 느리거나 오프라인이면 캐시 사용: 설치형 앱이 옛 판에 머물지 않게 함
  e.respondWith(caches.match(req).then(function (hit) {
    var net = fetch(req, { cache: "no-cache" }).then(function (res) {
      if (res.ok) { var copy = res.clone(); caches.open(SHELL).then(function (c) { c.put(req, copy); }); }
      return res;
    });
    if (!hit) return net;
    return new Promise(function (resolve) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; resolve(hit); } }, 2500);
      net.then(function (res) { if (!done) { done = true; clearTimeout(t); resolve(res); } },
               function () { if (!done) { done = true; clearTimeout(t); resolve(hit); } });
    });
  }));
});
