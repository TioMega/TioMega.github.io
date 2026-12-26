/* Mega Mesa RPG — service worker da versão hospedada (PWA).
   Cache do app para abrir rápido/offline; a mesa em si (relays,
   WebRTC, sons da fonte) continua precisando de internet e NUNCA
   passa por este cache: só arquivos da própria origem são guardados.
   CACHE_VERSION é carimbada pelo publicar.py a cada regeneração —
   ao abrir, o app compara versao.json e se atualiza antes de conectar. */
const CACHE_VERSION = "8d94611dfaf3";
const CACHE = "mesa-rpg-" + CACHE_VERSION;
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // cache:"reload" fura o cache HTTP do hospedeiro (GitHub Pages
      // manda max-age=600): versão nova não fica presa na velha.
      .then((cache) => Promise.all(APP_SHELL.map((u) =>
        cache.add(new Request(u, { cache: "reload" })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith("mesa-rpg-") && k !== CACHE)
          .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Fora da origem (relay MQTT é WebSocket e nem passa aqui; fonte de
  // som, STUN etc.): rede direta, sem cache.
  if (url.origin !== self.location.origin) return;
  // versao.json é o termômetro de atualização: NUNCA do cache.
  if (url.pathname.endsWith("/versao.json")) {
    event.respondWith(fetch(req, { cache: "no-store" }));
    return;
  }
  const online = self.navigator.onLine !== false;
  if (req.mode === "navigate") {
    // Página: rede primeiro (versão nova aparece), cache de reserva
    // (abre offline). O HTML fresco também atualiza o cache.
    // Offline nem tenta a rede: abre do cache sem erro no console.
    if (!online) {
      event.respondWith(
        caches.match("./index.html", { ignoreSearch: true })
          .then((cached) => cached || caches.match("./", { ignoreSearch: true })));
      return;
    }
    event.respondWith(
      fetch(req, { cache: "no-store" }).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
        return res;
      }).catch(() => caches.match("./index.html", { ignoreSearch: true })
        .then((cached) => cached || caches.match("./", { ignoreSearch: true })))
    );
    return;
  }
  // Estáticos da origem (manifest, ícones): cache primeiro, sem
  // revalidar em segundo plano — quem atualiza é o precache da
  // versão nova do SW. (Revalidar offline só sujava o console.)
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
