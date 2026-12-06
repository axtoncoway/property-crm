/* Offline shell (same approach as WST): network first so agents get the newest version; saved copy when offline. */
const CACHE = "pcrm-shell-v3";
/* Shares the axtoncoway.github.io address with WST CRM: only ever touch caches named "pcrm-…", never WST's. */
const SHELL = ["./", "index.html", "manifest.json", "icon.svg", "config.js", "js/engine.js", "js/i18n.js", "js/templates.js", "js/seed.js", "js/app.js", "privacy.html"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf("pcrm-") === 0 && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req).then(res => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })
    .catch(() => caches.match(req).then(hit => hit || caches.match("index.html"))));
});
