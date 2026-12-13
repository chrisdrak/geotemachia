/* Γεωτεμάχια Mobile — service worker: η εφαρμογή ανοίγει και χωρίς internet. */
const CACHE = 'geotemachia-mobile-v1.1-gh';
const FILES = ["./", "./app.js", "./core.js", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png", "./index.html", "./lib/leaflet.css", "./lib/leaflet.js", "./lib/pdf.min.mjs", "./lib/pdf.worker.min.mjs", "./lib/standard_fonts/FoxitDingbats.pfb", "./lib/standard_fonts/FoxitFixed.pfb", "./lib/standard_fonts/FoxitFixedBold.pfb", "./lib/standard_fonts/FoxitFixedBoldItalic.pfb", "./lib/standard_fonts/FoxitFixedItalic.pfb", "./lib/standard_fonts/FoxitSerif.pfb", "./lib/standard_fonts/FoxitSerifBold.pfb", "./lib/standard_fonts/FoxitSerifBoldItalic.pfb", "./lib/standard_fonts/FoxitSerifItalic.pfb", "./lib/standard_fonts/FoxitSymbol.pfb", "./lib/standard_fonts/LICENSE_FOXIT", "./lib/standard_fonts/LICENSE_LIBERATION", "./lib/standard_fonts/LiberationSans-Bold.ttf", "./lib/standard_fonts/LiberationSans-BoldItalic.ttf", "./lib/standard_fonts/LiberationSans-Italic.ttf", "./lib/standard_fonts/LiberationSans-Regular.ttf", "./manifest.webmanifest"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;   // υπόβαθρα & AI: πάντα από το δίκτυο
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
