/* The app has moved. Clears this app's own saved copy ("pcrm-…" only) and retires itself. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf("pcrm-") === 0).map(k => caches.delete(k)))).then(() => self.registration.unregister())));
