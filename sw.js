/* Service worker do Desafio Quizz.
   Aumenta VERSION sempre que publicares uma nova versão da app. */
const VERSION = 'v3.5-1';
const CORE_CACHE = 'desafio-quizz-core-' + VERSION;
const RUNTIME_CACHE = 'desafio-quizz-runtime';
const ART_CACHE = 'desafio-quizz-art';

const CORE_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

// Bibliotecas externas que a app usa; guardadas para funcionar offline.
const EXTERNAL_FILES = [
  'https://cdn.tailwindcss.com',
  'https://d3js.org/d3.v7.min.js',
  'https://unpkg.com/topojson-client@3',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap',
  'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json',
  'https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const core = await caches.open(CORE_CACHE);
    // cache:'reload' ignora a cache HTTP, para guardar sempre a versão mais recente.
    await Promise.all(CORE_FILES.map((f) => core.add(new Request(f, { cache: 'reload' }))));
    const runtime = await caches.open(RUNTIME_CACHE);
    await Promise.all(EXTERNAL_FILES.map(async (url) => {
      try { await runtime.add(new Request(url, { mode: 'no-cors' })); } catch (e) {}
    }));
    // Não ativa sozinho: espera que a pessoa toque em «Atualizar agora».
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'CACHE_ART' && Array.isArray(data.urls)) {
    // Guarda as imagens de Arte do repositório que ainda não estão em cache.
    event.waitUntil((async () => {
      const cache = await caches.open(ART_CACHE);
      for (const u of data.urls) {
        try {
          if (await cache.match(u)) continue;
          const res = await fetch(u, { cache: 'reload' });
          if (res && res.ok) await cache.put(u, res);
        } catch (e) {}
      }
    })());
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(k => k.startsWith('desafio-quizz-core-') && k !== CORE_CACHE)
      .map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Chamadas à API da Wikimedia/Wikipédia: sempre à rede (a app já guarda as imagens).
  if (url.pathname.endsWith('/w/api.php')) return;

  // Páginas da própria app: rede primeiro (recebe atualizações), cache se estiver offline.
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) {
          const cache = await caches.open(CORE_CACHE);
          cache.put(req, fresh.clone());
        }
        return fresh;
      } catch (e) {
        const cached = await caches.match(req, { ignoreSearch: true });
        return cached || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error());
      }
    })());
    return;
  }

  // Recursos externos (bibliotecas, tipos de letra, bandeiras, mapas):
  // usa a cache e atualiza em segundo plano.
  event.respondWith((async () => {
    const cache = await caches.open(RUNTIME_CACHE);
    const cached = await cache.match(req);
    const network = fetch(req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    return cached || (await network) || Response.error();
  })());
});
