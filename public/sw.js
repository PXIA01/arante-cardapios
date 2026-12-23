'use strict';
/* Arante Softweres — Cardápios Inteligentes (PWA)
   Service worker SEGURO: cache somente do shell/estáticos públicos.
   NUNCA intercepta nem guarda: /api/, /site/ (HTML dinâmico da Function),
   checkout/Pix/pagamento, autenticação, pedidos ou qualquer dado.
   Requisições fora da allowlist seguem direto para a rede (sem respondWith). */
const CACHE = 'cardapios-shell-v1';
const SHELL = [
  '/',
  '/index.html',
  '/offline.html',
  '/app.js',
  '/styles.css',
  '/chunks/legacy-app.js',
  '/manifest.webmanifest',
  '/vendor/qrcode.js',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-192.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png'
];
/* Estáticos que podem ser servidos do cache primeiro (mudam raramente). */
const CACHE_FIRST = new Set([
  '/vendor/qrcode.js',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-192.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png'
]);
/* Shell que deve buscar a rede primeiro (deploy novo entra na hora). */
const NETWORK_FIRST = new Set([
  '/', '/index.html', '/offline.html', '/app.js', '/styles.css',
  '/chunks/legacy-app.js', '/manifest.webmanifest'
]);
/* Prefixos que jamais são interceptados: API, site dinâmico, pagamento,
   checkout, Pix, autenticação e qualquer rota com dados/pedidos. */
const NEVER = [
  '/api/', '/site/', '/pagamento', '/retorno', '/checkout', '/pix',
  '/entrar', '/login', '/recuperar', '/convite', '/cadastro'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function cacheable(response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return false;
  const cc = (response.headers.get('cache-control') || '').toLowerCase();
  if (cc.includes('no-store') || cc.includes('private')) return false;
  if (response.headers.has('set-cookie')) return false;
  return true;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (NEVER.some((p) => path === p || path.startsWith(p))) return;

  /* Navegação (abrir o app / rota da SPA): rede primeiro; sem rede,
     entrega o shell em cache e, se nem isso houver, a tela offline.
     O shell não contém dados — painel/pedidos sempre vêm da /api/. */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match('/index.html')) || (await cache.match('/offline.html'));
      })
    );
    return;
  }

  /* Só estáticos da allowlist entram em cache. Qualquer outro GET
     (imagem de prato, vídeo, arquivo do restaurante...) vai à rede. */
  if (url.search) return;
  if (!CACHE_FIRST.has(path) && !NETWORK_FIRST.has(path)) return;

  if (CACHE_FIRST.has(path)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (cacheable(res)) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }))
    );
    return;
  }

  event.respondWith(
    fetch(req).then((res) => {
      if (cacheable(res)) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(req)) || (await cache.match('/offline.html'));
    })
  );
});
