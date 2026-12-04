const CACHE = "fininsights-web-v17";
const CORE = [
  "./",
  "./index.html",
  "./styles.css",
  "./web-bridge.js",
  "./app.js",
  "./html2pdf.bundle.min.js",
  "./manifest.json",
  "./icon.svg",
  "./logo.svg",
  "./logo.png",
  "./logo_light.svg",
  "./logo_dark.svg",
  "./pdf_logo.svg",
  "./start-logo.svg"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const reqUrl = new URL(e.request.url);
  if (reqUrl.origin !== location.origin) return;
  // Never intercept Cloudflare Worker /api/* calls
  if (reqUrl.pathname.startsWith("/api/")) return;
  // Network-first so local edits take effect immediately while staying offline-capable
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then(c => c || caches.match("./index.html")))
  );
});
