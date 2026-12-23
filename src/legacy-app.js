'use strict';
/* Arante Softweres — Cardápios Inteligentes (interface preservada, montada pela camada React em src/App.jsx; sem CDN)
   Rotas: /  /cadastro  /entrar  /recuperar  /convite  /pagamento/retorno
          /painel#aba  /cardapio/:slug?mesa=  /site/:slug            */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
let app;
let started=false;

/* ---------------- utilidades / segurança ---------------- */
function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ---------------- ícones SVG profissionais (locais, sem CDN/emoji) ----------------
   Conjunto consistente 24x24, traço arredondado, currentColor.
   Uso: icon('cart') / icon('qr', 'ico-lg') — decorativo (aria-hidden);
   o rótulo acessível fica no botão/link que contém o ícone. */
const ICON_PATHS = {
  logo: '<path d="M4 17.5h16"/><path d="M5.5 17.5a6.5 6.5 0 0 1 13 0"/><path d="M12 11V9.2"/><circle cx="12" cy="7.6" r="1.3"/><path d="M3 20.5h18"/>',
  home: '<path d="M4 11.2 12 4l8 7.2"/><path d="M6.5 9.8V20h11V9.8"/><path d="M10 20v-5.2h4V20"/>',
  kanban: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M9.2 4v16M14.8 4v16"/><path d="M6 8h1.4M11.8 8h1.4M11.8 11.5h1.4M17.4 8H18"/>',
  cloche: '<path d="M3.5 18h17"/><path d="M5 18a7 7 0 0 1 14 0"/><path d="M12 11V9.4"/><circle cx="12" cy="7.8" r="1.3"/><path d="M2.8 20.6h18.4"/>',
  menuBook: '<path d="M6 3.8h12.5A1.5 1.5 0 0 1 20 5.3v13.4a1.5 1.5 0 0 1-1.5 1.5H6z"/><path d="M6 3.8v16.4"/><path d="M9.5 8h6M9.5 11.4h6"/><path d="M9.5 16.2c1.6-1.1 3.4-1.1 5 0"/>',
  qr: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><path d="M13.5 13.5h3v3h-3zM17.5 17.5h3v3h-3zM13.5 20.5h.01M20.5 13.5h.01"/>',
  table: '<path d="M4 8.5h16"/><path d="M6 8.5v9M18 8.5v9"/><path d="M4 17.5h16"/><path d="M9 5.2a3 3 0 0 1 6 0"/>',
  wallet: '<path d="M4 7.2A2.2 2.2 0 0 1 6.2 5h11.3A2.5 2.5 0 0 1 20 7.5v9A2.5 2.5 0 0 1 17.5 19H6.2A2.2 2.2 0 0 1 4 16.8z"/><path d="M4 8.2h13.5a2.5 2.5 0 0 1 0 5H4"/><circle cx="16.4" cy="13.4" r="1.15" fill="currentColor" stroke="none"/>',
  chart: '<path d="M4 4v15.2A.8.8 0 0 0 4.8 20H20"/><path d="M7.5 15.5v-4M11.5 15.5V8.8M15.5 15.5v-6.2"/><path d="m6.8 10.8 3.7-3 3 2 4-4.3"/><path d="M14.6 5.5h2.9v2.9"/>',
  users: '<circle cx="9" cy="8.2" r="3.4"/><path d="M3.4 19.4c.7-3 2.9-4.5 5.6-4.5s4.9 1.5 5.6 4.5"/><path d="M15.4 5.4a3.4 3.4 0 0 1 0 6M17.8 15.2c1.5.6 2.5 1.9 2.9 4"/>',
  team: '<circle cx="8" cy="8.6" r="3"/><circle cx="16.4" cy="8.6" r="3"/><path d="M2.8 19.2c.6-2.7 2.6-4.1 5.2-4.1 1.4 0 2.6.4 3.5 1.2M12.5 16.3c.9-.8 2.1-1.2 3.9-1.2 2.6 0 4.6 1.4 5.2 4.1"/><path d="M12.2 12.6v3M10.7 14.1h3"/>',
  message: '<path d="M20 12a8 8 0 1 1-3.2-6.4L20 5l-.7 3A7.96 7.96 0 0 1 20 12z"/><path d="M8.8 10.2c.3 2.4 2.6 4.7 5 5l1.7-1.7 2.6 1.2c-.3 1.4-1.3 2-2.8 1.8C10.7 16 8 13.3 7.5 8.7c-.2-1.5.4-2.5 1.8-2.8l1.2 2.6z"/>',
  crown: '<path d="m3.8 7.5 4.4 3.6L12 5l3.8 6.1 4.4-3.6-1.5 9.4H5.3z"/><path d="M5.3 20h13.4"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3.2v2.6M12 18.2v2.6M3.2 12h2.6M18.2 12h2.6M5.8 5.8l1.8 1.8M16.4 16.4l1.8 1.8M18.2 5.8l-1.8 1.8M7.6 16.4l-1.8 1.8"/><circle cx="12" cy="12" r="7.4" stroke-dasharray="3.2 2.6"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.6 15.6 4.9 4.9"/>',
  cart: '<path d="M3 4.5h2.2l2.1 11a1.8 1.8 0 0 0 1.8 1.5h8.3a1.8 1.8 0 0 0 1.8-1.4L20.6 8H6"/><circle cx="9.6" cy="20.2" r="1.25"/><circle cx="17.2" cy="20.2" r="1.25"/>',
  clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3.2 2"/>',
  pin: '<path d="M12 21s6.6-5.4 6.6-11A6.6 6.6 0 0 0 5.4 10C5.4 15.6 12 21 12 21z"/><circle cx="12" cy="10" r="2.5"/>',
  phone: '<path d="M6.6 3.8h3l1.4 4.4-2 1.6a12.6 12.6 0 0 0 5.2 5.2l1.6-2 4.4 1.4v3a2 2 0 0 1-2.1 2C10.4 18.7 5.3 13.6 4.6 5.9a2 2 0 0 1 2-2.1z"/>',
  pix: '<path d="M12 3.4 20.6 12 12 20.6 3.4 12z"/><path d="M8.6 8.6h6.8v6.8H8.6z"/><path d="m12 8.6 3.4 3.4-3.4 3.4-3.4-3.4z"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.4"/><path d="M3 9.8h18"/><path d="M6.5 15h4.5"/>',
  agent: '<path d="M5 13.5a7 7 0 0 1 14 0"/><rect x="3.6" y="12.8" width="3.6" height="6" rx="1.8"/><rect x="16.8" y="12.8" width="3.6" height="6" rx="1.8"/><path d="M18.6 18.8v.4a2.4 2.4 0 0 1-2.4 2.3h-3.4"/><circle cx="12" cy="13.8" r="2.1"/>',
  globe: '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4c2.3 2.4 3.4 5.3 3.4 8.6s-1.1 6.2-3.4 8.6c-2.3-2.4-3.4-5.3-3.4-8.6S9.7 5.8 12 3.4z"/>',
  edit: '<path d="M15.8 4.6a2.3 2.3 0 0 1 3.3 3.3L9.4 17.6 5 19l1.4-4.4z"/><path d="m13.9 6.5 3.3 3.3"/>',
  camera: '<path d="M4 8h3l1.6-2.4h6.8L17 8h3a1.6 1.6 0 0 1 1.6 1.6v8.8A1.6 1.6 0 0 1 20 20H4a1.6 1.6 0 0 1-1.6-1.6V9.6A1.6 1.6 0 0 1 4 8z"/><circle cx="12" cy="13.6" r="3.6"/>',
  video: '<rect x="3" y="6.5" width="12.5" height="11" rx="2.2"/><path d="m15.5 10.8 5-3.1v8.6l-5-3.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  logout: '<path d="M9.5 4.5H6.8A2.3 2.3 0 0 0 4.5 6.8v10.4a2.3 2.3 0 0 0 2.3 2.3h2.7"/><path d="M15.5 8.5 19 12l-3.5 3.5M19 12H10"/>',
  printer: '<path d="M7 8V3.8h10V8"/><rect x="4" y="8" width="16" height="8" rx="2"/><path d="M7 13.5h10v6.7H7z"/><circle cx="17.4" cy="11" r=".9" fill="currentColor" stroke="none"/>',
  download: '<path d="M12 4v10.5M7.8 10.8 12 15l4.2-4.2"/><path d="M4.5 19.5h15"/>',
  alert: '<path d="M12 4.2 21 19.5H3z"/><path d="M12 10v4.2"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/>',
  note: '<path d="M6.5 3.8h8L19 8.3v11.9H6.5z"/><path d="M14.3 3.8v4.7H19M9.3 13h5.4M9.3 16.4h5.4"/>',
  check: '<path d="m4.8 12.6 4.6 4.6L19.2 7.4"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.6"/><path d="m8.4 12.4 2.6 2.6 4.8-5.4"/>',
  trash: '<path d="M4.5 6.5h15M9.5 6.5V4.8a.8.8 0 0 1 .8-.8h3.4a.8.8 0 0 1 .8.8v1.7M6.5 6.5l.9 12.2A1.8 1.8 0 0 0 9.2 20.4h5.6a1.8 1.8 0 0 0 1.8-1.7l.9-12.2"/><path d="M10 10.5v6M14 10.5v6"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><circle cx="12" cy="15" r="1.3" fill="currentColor" stroke="none"/>',
  star: '<path d="m12 3.6 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.8 1-5.9L3.5 9.8l5.9-.8z"/>',
  pasta: '<path d="M4 13.5h16a8 8 0 0 1-16 0z"/><path d="M7.5 13.5c.8-2.6 2.4-4 4.5-4s3.7 1.4 4.5 4"/><path d="M10.2 9.6c.5-1.9 1.7-3 3.1-3.4M13.8 9.4c.7-1.6 1.9-2.6 3.4-2.8"/>',
  salad: '<path d="M3.8 13h16.4a8.2 8.2 0 0 1-16.4 0z"/><path d="M7 13c-.6-2.8.8-5 3.2-5.8.4 2-.4 4-2 5.3M12.4 12.4c-.2-3 1.4-5.3 4-6 .8 2.4-.2 4.9-2.3 6.2"/>',
  dessert: '<path d="M6 10.5h12l-1.4 9H7.4z"/><path d="M6 10.5a3 3 0 0 1 3-3.2A3.4 3.4 0 0 1 12 5.4a3.4 3.4 0 0 1 3 1.9 3 3 0 0 1 3 3.2"/><path d="M12 5.4V3.8"/><circle cx="12" cy="3.2" r="1"/>'
};
function icon(name, cls) {
  const path = ICON_PATHS[name] || ICON_PATHS.cloche;
  return '<svg class="ico-svg' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true" focusable="false">' + path + '</svg>';
}
function brandSeal(logo, initial) {
  if (logo) return '<span class="brand-seal"><img src="' + esc(logo) + '" alt=""></span>';
  return '<span class="brand-seal" aria-hidden="true">' + icon('logo', 'ico-brand') + '</span>';
}

function safeUrl(u, opts) {
  opts = opts || {};
  if (!u || typeof u !== 'string') return '';
  const s = u.trim();
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(s)) return s;
  if (opts.video && /^data:video\/(mp4|webm);base64,/i.test(s)) return s;
  try {
    const url = new URL(s, location.origin);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch (e) { /* inválida */ }
  return '';
}
function isVideoUrl(u) { return /\.(mp4|webm|mov)(\?|#|$)/i.test(String(u || '')) || /^data:video\//i.test(String(u || '')); }
function money(v) {
  const n = Number(v) || 0;
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
function num(v, d) { const n = Number(v); return Number.isFinite(n) ? n : (d || 0); }
/* A API trabalha em centavos (priceCents, totalCents...); a tela em reais.
   Estes helpers são a ponte — sem eles o preço do seed virava R$ 0,00. */
function cents(v) { return v === undefined || v === null || v === '' ? null : num(v) / 100; }
function moneyCents(v) { return money(cents(v) || 0); }
function productBasePrice(p) {
  if (!p) return 0;
  const c = cents(p.priceCents); if (c !== null) return c;
  return num(p.price);
}
function productPromoPrice(p) {
  if (!p) return 0;
  const c = cents(p.promoPriceCents); if (c !== null) return c;
  return num(p.promoPrice);
}
function productPrice(p) {
  const promo = productPromoPrice(p); const base = productBasePrice(p);
  return promo > 0 && promo < base ? promo : base;
}
function addonPrice(a) {
  if (!a || typeof a === 'string') return 0;
  const c = cents(a.priceCents); if (c !== null) return c;
  return num(a.price);
}
function productAddons(p) {
  if (!p) return [];
  const flat = [];
  (Array.isArray(p.optionGroups) ? p.optionGroups : []).forEach((g) => {
    (Array.isArray(g.options) ? g.options : []).forEach((o) => {
      if (o && o.active !== false) flat.push(Object.assign({}, o, { groupName: g.name || '' }));
    });
  });
  if (flat.length) return flat;
  return asArray(p, ['addons', 'extras', 'options']);
}
/* Estoque null/ausente = ilimitado (seed nasce assim); só 0 é esgotado. */
function productAvailable(p) {
  if (!p || p.available === false || p.active === false) return false;
  if (p.stock === null || p.stock === undefined || p.stock === '') return true;
  return num(p.stock) > 0;
}
function fmtDate(v) {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? esc(v) : d.toLocaleDateString('pt-BR');
}
function fmtDateTime(v) {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? esc(v) : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function minutesAgo(v) {
  const t = new Date(v).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 60000));
}
function agoText(v) {
  const m = minutesAgo(v);
  if (m == null) return '';
  if (m < 1) return 'agora';
  if (m < 60) return 'há ' + m + ' min';
  const h = Math.floor(m / 60);
  return 'há ' + h + 'h' + (m % 60 ? String(m % 60).padStart(2, '0') : '');
}
function slugify(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}
function onlyDigits(s) { return String(s || '').replace(/\D/g, ''); }
function waLink(phone, text) {
  let d = onlyDigits(phone);
  if (d && d.length <= 11) d = '55' + d;
  return 'https://wa.me/' + d + (text ? '?text=' + encodeURIComponent(text) : '');
}
function asArray(data, keys) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  const ks = keys || ['items', 'data', 'results', 'list'];
  for (const k of ks) if (Array.isArray(data[k])) return data[k];
  return [];
}
function pick(obj, keys, fallback) {
  if (!obj) return fallback;
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  return fallback;
}
function toast(msg, isError) {
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' toast-error' : '');
  el.textContent = msg;
  $('#toast-root').appendChild(el);
  setTimeout(() => el.remove(), 5200);
}
async function copyText(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg || 'Copiado!'); return true; }
  catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    ta.remove();
    toast(ok ? (okMsg || 'Copiado!') : 'Não consegui copiar. Copie manualmente.', !ok);
    return ok;
  }
}
function applyBrand(brand, accent) {
  const hex = /^#[0-9a-f]{6}$/i;
  if (brand && hex.test(brand)) document.documentElement.style.setProperty('--brand', brand);
  if (accent && hex.test(accent)) document.documentElement.style.setProperty('--accent', accent);
}
function resetBrand() {
  document.documentElement.style.removeProperty('--brand');
  document.documentElement.style.removeProperty('--accent');
}

/* ---------------- API ---------------- */
class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
/* Cache de leitura por aba: trocar de aba e voltar não refaz a rede.
   TTL curto onde há tempo real (pedidos), maior no catálogo/planos.
   Mutação invalida os recursos afetados; polling usa force (sem cache,
   mas com dedupe de requisições iguais em voo). */
const apiCache = new Map();
const apiInflight = new Map();
const API_TTL_MS = [
  [/^\/api\/orders(?:\?|$)/, 5000],
  [/^\/api\/dashboard(?:\?|$)/, 15000],
  [/^\/api\/finance(?:\?|$)/, 15000],
  [/^\/api\/messages(?:\?|$)/, 10000],
  [/^\/api\/agent\/questions(?:\?|$)/, 15000],
  [/^\/api\/(?:categories|products|promotions|tables)(?:\?|$)/, 60000],
  [/^\/api\/(?:me|plan|settings|users|demo-copilot)(?:\?|$)/, 30000],
  [/^\/api\/plans(?:\?|$)/, 300000],
  [/^\/api\/public\/[^/?]+(?:\?|$)/, 30000],
];
function apiTtl(path) {
  if (/\/api\/(?:payment\/status|health)(?:\?|$)/.test(path)) return 0;
  if (/^\/api\/public\/[^/]+\/orders\//.test(path)) return 0; // status do pedido: sempre fresco
  const hit = API_TTL_MS.find(([re]) => re.test(path));
  return hit ? hit[1] : 0;
}
function invalidateApiCache(match) {
  for (const key of [...apiCache.keys()]) {
    if (!match || (typeof match === 'string' ? key.startsWith(match) : match.test(key))) {
      apiCache.delete(key);
    }
  }
}
function invalidateAfterMutation(path) {
  const resource = String(path).split('?')[0];
  const groups = [
    [/^\/api\/(?:categories|products|promotions|tables)/,
      /^\/api\/(?:categories|products|promotions|tables|dashboard|public\/)/],
    [/^\/api\/orders/, /^\/api\/(?:orders|dashboard|finance|messages)/],
    [/^\/api\/finance/, /^\/api\/(?:finance|dashboard)/],
    [/^\/api\/settings/, /^\/api\/(?:settings|me|plan|public\/|demo-copilot)/],
    [/^\/api\/users/, /^\/api\/users/],
    [/^\/api\/(?:checkout|seed|register|login|logout|recover|invites)/, null], // tudo
    [/^\/api\/demo-copilot/, /^\/api\/demo-copilot/],
    [/^\/api\/public\/[^/]+\/orders/, /^\/api\/(?:orders|dashboard|finance|public\/)/],
  ];
  const hit = groups.find(([re]) => re.test(resource));
  if (hit) invalidateApiCache(hit[1]);
  else invalidateApiCache(resource);
}
function debounce(fn, wait) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait || 140);
  };
}
async function api(path, opts) {
  opts = opts || {};
  const method = String(opts.method || 'GET').toUpperCase();
  const cacheable = method === 'GET' && !opts.force && opts.cache !== false;
  const ttl = cacheable ? (opts.ttl !== undefined ? opts.ttl : apiTtl(path)) : 0;
  if (ttl > 0) {
    const hit = apiCache.get(path);
    if (hit && Date.now() - hit.at < ttl) return hit.data;
  }
  // Dedupe: cliques/prefetch/polling iguais compartilham uma requisição.
  const dedupeKey = method === 'GET' ? path : null;
  if (dedupeKey && apiInflight.has(dedupeKey) && !opts.signal) {
    return apiInflight.get(dedupeKey);
  }
  const request = (async () => {
    let res;
    try {
      res = await fetch(path, {
        method,
        credentials: 'same-origin',
        signal: opts.signal,
        headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
      });
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      throw new ApiError(0, 'network', 'Sem conexão com o servidor. Confira sua internet e tente de novo.');
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      const code = data && data.error ? String(data.error) : '';
      let msg = data && data.message ? String(data.message) : '';
      if (!msg || /^[a-z0-9_]+$/i.test(msg)) msg = friendlyError(code, res.status);
      throw new ApiError(res.status, code, msg);
    }
    if (method !== 'GET') invalidateAfterMutation(path);
    else if (ttl > 0 || (opts.force && apiTtl(path) > 0)) {
      apiCache.set(path, { at: Date.now(), data });
    }
    return data;
  })();
  if (dedupeKey && !opts.signal) {
    apiInflight.set(dedupeKey, request);
    request.then(() => apiInflight.delete(dedupeKey), () => apiInflight.delete(dedupeKey));
  }
  return request;
}
function friendlyError(code, status) {
  const map = {
    email_taken: 'Este e-mail já tem uma conta. Entre com ele para continuar.',
    slug_taken: 'Este endereço do cardápio já está em uso. Escolha outro.',
    invalid_credentials: 'E-mail ou senha incorretos. Confira e tente de novo.',
    unauthorized: 'Sua sessão expirou. Entre novamente.',
    forbidden: 'Você não tem permissão para esta ação.',
    not_found: 'Não encontramos o que você procura.',
    validation_error: 'Confira os dados preenchidos e tente de novo.',
    invalid_coupon: 'Cupom inválido ou expirado.',
    coupon_invalid: 'Cupom inválido ou expirado.',
    plan_required: 'Este recurso faz parte de um plano superior.',
    payment_required: 'É preciso concluir o pagamento para liberar o painel.',
    maintenance_overdue: 'A manutenção está vencida. Renove para reativar os recursos.',
    rate_limited: 'Muitas tentativas. Aguarde um pouco e tente de novo.'
  };
  if (map[code]) return map[code];
  if (status === 401) return 'Sua sessão expirou. Entre novamente.';
  if (status === 403) return 'Você não tem permissão para esta ação.';
  if (status === 404) return 'Não encontramos o que você procura.';
  if (status >= 500) return 'Algo deu errado no servidor. Tente novamente em instantes.';
  return 'Não foi possível concluir. Confira os dados e tente de novo.';
}
/* Mostra erro amigável; email_taken/slug_taken ganham botão "Entrar". */
function showError(box, err) {
  if (!box) { toast(err.message || 'Algo deu errado.', true); return; }
  const needsLogin = err && (err.code === 'email_taken' || err.code === 'slug_taken');
  box.innerHTML = '<div class="alert alert-error" role="alert">' + esc(err.message || 'Algo deu errado.') +
    (needsLogin ? '<div style="margin-top:.7rem"><a class="btn btn-gold btn-sm" href="/entrar">Entrar com minha conta</a></div>' : '') +
    '</div>';
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function loading(el) {
  (el || app).innerHTML = '<div class="skeleton" role="status" aria-label="Carregando">' +
    '<span class="skeleton-line skeleton-title"></span><span class="skeleton-grid">' +
    '<span class="skeleton-card"></span><span class="skeleton-card"></span><span class="skeleton-card"></span>' +
    '</span></div>';
}
function setBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.textContent = label || 'Aguarde…'; }
  else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}

/* Redimensiona/comprime imagem no navegador -> dataURL JPEG (limites de tamanho). */
function fileToDataUrl(file, maxSide, quality) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) return reject(new Error('Envie uma imagem PNG, JPG, WEBP ou GIF.'));
    if (file.size > 12 * 1024 * 1024) return reject(new Error('Imagem muito grande (máx. 12 MB).'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, (maxSide || 900) / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality || 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não consegui ler essa imagem.')); };
    img.src = url;
  });
}
function bindImageInput(input, preview, maxSide, onReady) {
  if (!input) return;
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file, maxSide || 900);
      input.dataset.value = dataUrl;
      if (preview) { preview.src = dataUrl; preview.hidden = false; }
      if (onReady) onReady(dataUrl);
    } catch (e) { toast(e.message, true); input.value = ''; }
  });
}

/* ---------------- drawer / modal (hambúrguer acessível) ---------------- */
const drawer = $('#drawer'), overlay = $('#overlay');
let lastFocus = null;
function openDrawer(html) {
  if (html !== undefined) drawer.innerHTML = html;
  lastFocus = document.activeElement;
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  overlay.hidden = false;
  document.body.classList.add('no-scroll');
  const first = $('a,button', drawer);
  if (first) first.focus();
}
function closeDrawer() {
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  overlay.hidden = true;
  document.body.classList.remove('no-scroll');
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
overlay.addEventListener('click', closeDrawer);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeDrawer(); closeModal(); }
});
drawer.addEventListener('click', (e) => {
  if (e.target.closest('a,button[data-close]')) closeDrawer();
});
function openModal(html, wide) {
  $('#modal-root').innerHTML =
    '<div class="modal-back" data-modal-back><div class="modal' + (wide ? ' modal-wide' : '') +
    '" role="dialog" aria-modal="true">' + html + '</div></div>';
  document.body.classList.add('no-scroll');
  const back = $('[data-modal-back]');
  back.addEventListener('click', (e) => { if (e.target === back) closeModal(); });
  const first = $('input,select,textarea,button', back);
  if (first) first.focus();
  return $('.modal', back);
}
function closeModal() {
  $('#modal-root').innerHTML = '';
  if (!drawer.classList.contains('open')) document.body.classList.remove('no-scroll');
}
function modalHead(title, sub) {
  return '<div class="modal-head"><div><h3>' + esc(title) + '</h3>' +
    (sub ? '<p class="muted small">' + esc(sub) + '</p>' : '') +
    '</div><button type="button" class="icon-btn" data-close-modal aria-label="Fechar">' + icon('close') + '</button></div>';
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-close-modal]')) closeModal();
});
function confirmDialog(title, text, confirmLabel) {
  return new Promise((resolve) => {
    const m = openModal(modalHead(title) + '<p class="muted">' + esc(text) + '</p>' +
      '<div style="display:flex;gap:.7rem;margin-top:1.4rem;flex-wrap:wrap">' +
      '<button class="btn btn-ghost" data-no>Cancelar</button>' +
      '<button class="btn btn-danger" data-yes>' + esc(confirmLabel || 'Confirmar') + '</button></div>');
    $('[data-no]', m).onclick = () => { closeModal(); resolve(false); };
    $('[data-yes]', m).onclick = () => { closeModal(); resolve(true); };
  });
}

/* ---------------- planos (fallback = contrato) ---------------- */
const PLAN_FALLBACK = [
  { id: 'empresarial', name: 'Avançado', badge: 'Plano Premium',
    description: 'Plano Premium — Para restaurantes que buscam uma experiência digital completa.',
    activation: 300, monthly: 99,
    features: ['Cardápio digital com QR Code na mesa', 'Pedidos em tempo real (kanban de atendimento)',
      'Pagamento online Pix/cartão, Pix manual de qualquer banco ou no balcão', 'Indicadores e mais vendidos',
      'Financeiro e fechamento', 'Edição completa do cardápio',
      'Mensagens prontas e automações de retorno'] },
  { id: 'enterprise', name: 'Enterprise', badge: 'Topo de linha',
    description: 'Para operações maiores e negócios com necessidades personalizadas.',
    activation: 500, monthly: 147,
    features: ['Tudo do Avançado, incluindo pagamento online e Pix manual',
      'Agente de atendimento no WhatsApp', 'Domínio próprio do restaurante',
      'Site profissional com SEO no Google'] }
];
function normalizePlans(data) {
  const list = asArray(data, ['plans', 'items', 'data']);
  if (!list.length) return PLAN_FALLBACK;
  return list.map((p) => {
    const fb = PLAN_FALLBACK.find((x) => x.id === (p.id || p.slug || p.plan)) || {};
    return {
      id: p.id || p.slug || p.plan || fb.id,
      name: p.name || fb.name || p.id,
      badge: p.badge || fb.badge || '',
      description: p.description || fb.description || '',
      activation: cents(p.activationCents) !== null ? cents(p.activationCents)
        : num(pick(p, ['activation', 'activationPrice', 'setup', 'price']), fb.activation),
      monthly: cents(p.maintenanceCents) !== null ? cents(p.maintenanceCents)
        : num(pick(p, ['monthly', 'monthlyPrice', 'maintenance', 'recurring']), fb.monthly),
      features: Array.isArray(p.featureList) && p.featureList.length ? p.featureList
        : Array.isArray(p.features) && p.features.length ? p.features : (fb.features || [])
    };
  }).filter((p) => p.id === 'empresarial' || p.id === 'enterprise');
}
function planById(plans, id) { return plans.find((p) => p.id === id) || PLAN_FALLBACK.find((p) => p.id === id); }

/* ---------------- estado da sessão ---------------- */
const session = { me: null, plan: null, settings: null };
function meRestaurant() {
  const me = session.me || {};
  return me.restaurant || me.tenant || me;
}
/* /api/plan devolve { subscription, plan: {...}, plans, history } — o id
   do plano mora em subscription.planId / plan.id (string), nunca em
   plan.plan (objeto). Ler o objeto como id quebrava a aba Planos. */
function subscriptionData() {
  const p = session.plan || {};
  if (p.subscription && typeof p.subscription === 'object') return p.subscription;
  const rest = meRestaurant();
  if (rest.subscription && typeof rest.subscription === 'object') return rest.subscription;
  return p;
}
function planStatus() {
  const sub = subscriptionData();
  return String(sub.status || '').toLowerCase();
}
function currentPlanId() {
  const sub = subscriptionData();
  const p = session.plan || {};
  const candidates = [sub.planId, sub.plan, p.plan && p.plan.id, p.planId,
    session.me && session.me.planId, meRestaurant().planId];
  for (const c of candidates) {
    if (typeof c === 'string' && (c === 'empresarial' || c === 'enterprise')) return c;
  }
  return 'empresarial';
}
function planFeatures() {
  const sub = subscriptionData();
  const p = session.plan || {};
  return sub.features || (p.plan && p.plan.features) ||
    (session.me && session.me.features) || meRestaurant().features || {};
}
function hasFeature(name) {
  const f = planFeatures();
  if (Array.isArray(f)) return f.includes(name);
  if (f && typeof f === 'object' && name in f) return !!f[name];
  const aliases = { onlinePayment: 'pagamentoOnline', manualPix: 'pixManual', agent: 'agente', whatsappAgent: 'agenteWhatsapp', site: 'siteOficial', customDomain: 'dominioProprio' };
  if (aliases[name] && aliases[name] in f) return !!f[aliases[name]];
  const enterprise = currentPlanId() === 'enterprise' && planStatus() === 'active';
  const enterpriseOnly = ['site', 'website', 'agent', 'aiAgent', 'whatsappAgent', 'customDomain', 'seo'];
  return enterpriseOnly.includes(name) ? enterprise : true;
}
function isEnterprise() { return currentPlanId() === 'enterprise'; }
function upsellHtml(what) {
  return '<div class="upsell"><p class="eyebrow">Plano Enterprise</p>' +
    '<h3 style="margin:.5rem 0">' + esc(what) + '</h3>' +
    '<p class="muted">Disponível no Enterprise: ' + money(500) + ' de ativação + ' + money(147) +
    '/mês, com agente de atendimento no WhatsApp, domínio próprio, site profissional e SEO no Google.</p>' +
    '<button class="btn btn-gold" data-upgrade style="margin-top:1rem">Fazer upgrade para Enterprise</button></div>';
}
async function startCheckout(kind, plan, btn) {
  setBusy(btn, true, 'Abrindo pagamento…');
  try {
    const body = { kind: kind };
    if (plan) body.plan = plan;
    const data = await api('/api/checkout', { method: 'POST', body: body });
    const url = pick(data, ['checkoutUrl', 'url', 'paymentUrl'], '');
    if (url && safeUrl(url)) { location.href = url; return; }
    toast('Pagamento criado, mas o link não veio. Tente novamente.', true);
  } catch (e) { toast(e.message, true); }
  setBusy(btn, false);
}
document.addEventListener('click', (e) => {
  const up = e.target.closest('[data-upgrade]');
  if (up) startCheckout('upgrade', 'enterprise', up);
});

/* ---------------- topo público ---------------- */
function publicHeader(active) {
  return '<header class="topbar">' +
    '<a class="brand-mark" href="/">' + brandSeal() +
    '<span class="brand-name">Arante Softweres<small>Cardápios Inteligentes</small></span></a>' +
    '<nav class="topnav" aria-label="Principal">' +
    '<a href="/#beneficios">Benefícios</a><a href="/#como-funciona">Como funciona</a>' +
    '<a href="/#planos">Planos</a><a href="/#faq">Dúvidas</a>' +
    '<a href="/entrar">Entrar</a>' +
    '<a class="btn btn-ghost btn-sm" href="/cadastro?demo=1">Demonstração grátis 24h</a>' +
    '<a class="btn btn-gold btn-sm" href="/cadastro?plan=empresarial">Ativar meu cardápio</a></nav>' +
    '<button class="burger only-mobile" id="burger" aria-label="Abrir menu" aria-haspopup="true">' + icon('menu', 'ico-nav') + '</button>' +
    '</header>';
}
function bindPublicBurger() {
  const b = $('#burger');
  if (!b) return;
  b.onclick = () => openDrawer(
    '<div class="drawer-head"><span class="brand-mark">' + brandSeal() +
    '<span class="brand-name">Arante Softweres<small>Cardápios Inteligentes</small></span></span>' +
    '<button class="icon-btn" data-close aria-label="Fechar menu">' + icon('close') + '</button></div>' +
    '<a class="nav-item" href="/#beneficios">Benefícios</a>' +
    '<a class="nav-item" href="/#como-funciona">Como funciona</a>' +
    '<a class="nav-item" href="/#planos">Planos</a>' +
    '<a class="nav-item" href="/#faq">Dúvidas frequentes</a>' +
    '<div class="nav-sep"></div>' +
    '<a class="nav-item" href="/entrar">Entrar no painel</a>' +
    '<a class="btn btn-ghost btn-block" href="/cadastro?demo=1" style="margin-top:.8rem">Acessar demonstração grátis 24h</a>' +
    '<a class="btn btn-gold btn-block" href="/cadastro?plan=empresarial" style="margin-top:.6rem">Ativar meu cardápio</a>');
}
function publicFooter() {
  return '<footer class="footer"><div class="wrap" style="display:flex;flex-wrap:wrap;gap:1rem;justify-content:space-between">' +
    '<span><strong style="color:var(--cream)">Arante Softweres</strong> — Cardápios Inteligentes</span>' +
    '<span><a href="/#planos">Planos</a> · <a href="/entrar">Entrar</a> · <a href="/cadastro?plan=enterprise">Enterprise</a></span>' +
    '</div></footer>';
}

/* ================================================================
   1. PÁGINA DE VENDAS
   ================================================================ */
async function viewSales() {
  resetBrand();
  document.title = 'Arante Softweres — Cardápios Inteligentes';
  let plans = PLAN_FALLBACK;
  try { plans = normalizePlans(await api('/api/plans')); } catch (e) { /* usa contrato */ }
  const emp = planById(plans, 'empresarial'), ent = planById(plans, 'enterprise');
  const benefits = [
    ['qr', 'QR Code na mesa', 'O cliente escaneia, vê o cardápio com fotos e pede sem esperar o garçom. O pedido cai direto no seu painel.'],
    ['kanban', 'Cozinha organizada', 'Kanban de atendimento: novo, aceito, preparando, pronto e entregue — com tempo de espera de cada pedido.'],
    ['chart', 'Indicadores de verdade', 'Vendas do dia, ticket médio, pratos mais vendidos e horários de pico para decidir com número, não com achismo.'],
    ['wallet', 'Financeiro no mesmo lugar', 'Receitas por forma de pagamento, contas a pagar e receber e fechamento do dia, com exportação em CSV.'],
    ['edit', 'Você edita tudo', 'Preço, foto, adicional, promoção e disponibilidade mudam na hora, sem depender de ninguém.'],
    ['message', 'Cliente que volta', 'Mensagens prontas de confirmação, cupom de retorno e aniversário — você revisa e envia pelo seu WhatsApp.']
  ];
  app.innerHTML = publicHeader() + '<main>' +
    '<section class="hero"><div class="wrap grid grid-2" style="align-items:center">' +
      '<div><p class="eyebrow">Cardápio digital para restaurantes</p>' +
      '<h1>Seu cardápio na mesa, <span style="color:var(--gold-2)">seus pedidos sob controle.</span></h1>' +
      '<p class="lead">QR Code na mesa, pedido direto no painel da cozinha, financeiro e indicadores — com a cara da sua marca, rápido no celular do cliente.</p>' +
      '<div class="hero-cta"><a class="btn btn-gold" href="/cadastro?demo=1">Acessar demonstração grátis 24h</a>' +
      '<a class="btn btn-ghost" href="#planos">Ver planos e preços</a></div>' +
      '<p class="hero-note">Explore todo o plano Avançado por 24 horas, sem cartão e com copiloto guiando você. Enterprise fica bloqueado na demonstração. Ao assinar, primeiros 30 dias de manutenção incluídos.</p></div>' +
      '<div class="phone-mock" aria-hidden="true"><div class="phone-screen">' +
        '<div class="phone-cover"><div><p class="eyebrow">Mesa 07</p><strong style="font-family:var(--font-display);font-size:1.35rem">Cantina da Praça</strong></div></div>' +
        '<div class="dish-row"><span class="dish-thumb">' + icon('pasta','ico-dish') + '</span><div style="flex:1"><strong>Tagliatelle ao sugo</strong><br><span class="muted small">Massa fresca da casa</span></div><strong style="color:var(--gold-2)">R$ 46</strong></div>' +
        '<div class="dish-row"><span class="dish-thumb">' + icon('salad','ico-dish') + '</span><div style="flex:1"><strong>Salada da casa</strong><br><span class="muted small">Folhas, burrata e pesto</span></div><strong style="color:var(--gold-2)">R$ 32</strong></div>' +
        '<div class="dish-row"><span class="dish-thumb">' + icon('dessert','ico-dish') + '</span><div style="flex:1"><strong>Pudim de leite</strong><br><span class="muted small">Receita da nonna</span></div><strong style="color:var(--gold-2)">R$ 18</strong></div>' +
        '<div style="padding:1rem"><span class="btn btn-gold btn-block">Ver carrinho · R$ 96,00</span></div>' +
      '</div></div>' +
    '</div></section>' +

    '<section class="section" id="beneficios"><div class="wrap">' +
      '<p class="eyebrow center">Benefícios</p><h2 class="center" style="margin:.6rem 0 2.2rem">Menos espera, menos erro, mais giro de mesa</h2>' +
      '<div class="grid grid-3">' + benefits.map((b) =>
        '<article class="card benefit"><div class="ico" aria-hidden="true">' + icon(b[0], 'ico-benefit') + '</div><h3>' + esc(b[1]) +
        '</h3><p class="muted" style="margin-top:.45rem">' + esc(b[2]) + '</p></article>').join('') + '</div>' +
    '</div></section>' +

    '<section class="section" id="como-funciona" style="background:var(--bg-2);border-block:1px solid var(--border-soft)"><div class="wrap">' +
      '<p class="eyebrow center">Como funciona</p><h2 class="center" style="margin:.6rem 0 2.4rem">Do cadastro ao primeiro pedido</h2>' +
      '<div class="grid grid-3 steps">' +
        '<div class="step"><h3>Teste grátis por 24 horas</h3><p class="muted">Cadastre o restaurante, explore todo o Avançado com dados editáveis e copiloto guiado, sem cartão. Depois assine para continuar sem perder nada.</p></div>' +
        '<div class="step"><h3>Monte o cardápio</h3><p class="muted">Categorias, pratos com foto ou vídeo, adicionais, promoções e mesas — ou comece com dados de demonstração e edite depois.</p></div>' +
        '<div class="step"><h3>Imprima os QR Codes</h3><p class="muted">Cada mesa ganha seu QR Code. O cliente pede pelo celular e você acompanha tudo no kanban, do novo ao entregue.</p></div>' +
      '</div></div></section>' +

    '<section class="section" id="planos"><div class="wrap">' +
      '<p class="eyebrow center">Planos</p><h2 class="center" style="margin:.6rem 0 .8rem">Escolha como quer começar</h2>' +
      '<p class="center muted" style="max-width:620px;margin:0 auto 2.4rem">Ativação única + manutenção mensal. Os <strong style="color:var(--gold-2)">primeiros 30 dias de manutenção estão incluídos</strong> nos dois planos.</p>' +
      '<div class="grid grid-2" style="max-width:920px;margin-inline:auto;align-items:stretch">' +
        planCard(emp, false, ['Agente de atendimento no WhatsApp', 'Domínio próprio', 'Site profissional e SEO no Google']) +
        planCard(ent, true, []) +
      '</div>' +
      '<p class="center muted small" style="margin-top:1.4rem">Já tem conta? <a href="/entrar">Entrar no painel</a></p>' +
    '</div></section>' +

    '<section class="section faq" id="faq" style="background:var(--bg-2);border-top:1px solid var(--border-soft)"><div class="wrap" style="max-width:820px">' +
      '<p class="eyebrow center">Dúvidas frequentes</p><h2 class="center" style="margin:.6rem 0 2rem">Perguntas honestas, respostas diretas</h2>' +
      '<div class="grid">' +
      faq('Como funciona a demonstração gratuita de 24 horas?', 'Você cadastra o restaurante sem cartão e explora todo o plano Avançado por 24 horas exatas: cardápio público, QR de mesa, pedidos, Kanban, indicadores, financeiro, edição, mensagens e pagamentos simulados. Um copiloto dentro do app guia o tour e responde dúvidas. Agente no WhatsApp, domínio próprio, site e SEO são do Enterprise e ficam bloqueados. Ao terminar, a operação pausa, seus dados ficam preservados e você assina Avançado ou Enterprise para continuar.') +
      faq('O cliente precisa baixar aplicativo?', 'Não. Ele escaneia o QR Code da mesa e o cardápio abre no navegador do celular, rápido e sem cadastro para pedir.') +
      faq('Como recebo os pedidos?', 'No painel, em um kanban: Novo → Aceito → Preparando → Pronto → Entregue. Você avança com um toque (ou arrastando) e o cliente acompanha o status pelo celular.') +
      faq('Como o cliente paga o pedido?', 'Nos dois planos, ao finalizar o cliente escolhe pagar online com Pix ou cartão pelo checkout da InfinitePay, pagar com Pix manual de qualquer banco ou pagar no balcão. No Pix manual, o cliente paga pela chave do restaurante e o pedido só marca pago depois que você confirma o recebimento no painel.') +
      faq('Uso outro banco. Posso receber por Pix?', 'Sim. Configure sua chave Pix de qualquer banco em Ajustes > Pagamento: o sistema gera QR Code e Pix copia e cola com o valor exato do pedido. Como esse Pix não confirma sozinho, você confere no seu banco e confirma ou recusa no Kanban.') +
      faq('O pagamento online cai direto na minha conta?', 'Você configura seu handle InfinitePay próprio no painel e o Pix/cartão dos clientes é direcionado para essa conta. Sem handle próprio, o checkout automático fica indisponível para restaurante real — nunca mandamos o pedido para a conta da plataforma. Não fazemos split nem retemos o seu dinheiro.') +
      faq('Como funciona o agente no WhatsApp?', 'No Enterprise, o agente responde dúvidas com os dados reais do restaurante — pratos, preços, horários e entrega — e manda o link do cardápio para o cliente fazer o pedido. A conexão do número é feita na implantação; perguntas sem resposta ficam registradas no painel para a equipe.') +
      faq('As mensagens de WhatsApp são automáticas?', 'As mensagens de status ficam prontas (confirmação, pedido pronto, cupom de retorno, aniversário) com prévia para você revisar e enviar pelo seu WhatsApp com um toque.') +
      faq('O Enterprise inclui domínio próprio e SEO?', 'Sim: domínio próprio, site profissional rápido com seus dados, horários e cardápio organizados para o Google encontrar seu restaurante, com status de implantação no painel. Ninguém pode garantir posição no Google, então não prometemos primeiro lugar.') +
      faq('E depois dos 30 dias incluídos?', 'Você renova a manutenção mensal do seu plano (' + money(emp.monthly) + ' no Avançado, ' + money(ent.monthly) + ' no Enterprise) pelo próprio painel. Se vencer, pedidos novos e recursos do plano pausam até renovar — seu cardápio e seus dados continuam guardados.') +
      faq('Posso trocar de plano depois?', 'Pode. O upgrade para o Enterprise é feito no painel, pagando a diferença de ativação definida no checkout.') +
      '</div></div></section>' +
    '</main>' + publicFooter();
  bindPublicBurger();
  if (location.hash) {
    const target = $(location.hash);
    if (target) setTimeout(() => target.scrollIntoView(), 60);
  }
}
function planCard(plan, featured, missing) {
  return '<article class="card plan-card' + (featured ? ' featured' : '') + '">' +
    (plan.badge ? '<span class="badge" style="position:absolute;top:-14px;right:20px;background:var(--gold);color:#1d1608">' + esc(plan.badge) + '</span>' : '') +
    '<p class="eyebrow">' + esc(plan.name) + '</p>' +
    (plan.description ? '<p class="muted" style="margin-top:.5rem">' + esc(plan.description) + '</p>' : '') +
    '<p style="margin-top:.8rem"><span class="plan-price">' + money(plan.activation) + '</span> <span class="muted">ativação única</span></p>' +
    '<p class="muted">+ <strong style="color:var(--cream)">' + money(plan.monthly) + '/mês</strong> de manutenção · primeiros 30 dias incluídos</p>' +
    '<ul>' + plan.features.map((f) => '<li>' + esc(f) + '</li>').join('') +
    missing.map((f) => '<li class="no">' + esc(f) + '</li>').join('') + '</ul>' +
    '<a class="btn ' + (featured ? 'btn-gold' : 'btn-ghost') + ' btn-block" href="/cadastro?plan=' + esc(plan.id) + '">Ativar o ' + esc(plan.name) + '</a>' +
    (plan.id === 'empresarial'
      ? '<a class="btn btn-gold btn-block" href="/cadastro?demo=1" style="margin-top:.6rem">Acessar demonstração grátis 24h</a>' +
        '<p class="muted small center" style="margin-top:.6rem">Sem cartão · todo o Avançado · copiloto guiado</p>'
      : '') +
    '</article>';
}
function faq(q, a) {
  return '<details><summary>' + esc(q) + '</summary><p>' + esc(a) + '</p></details>';
}

/* ================================================================
   2. CADASTRO / LOGIN / RECUPERAÇÃO / PAGAMENTO
   ================================================================ */
async function viewRegister() {
  resetBrand();
  const params = new URLSearchParams(location.search);
  const demoMode = params.get('demo') === '1' || params.get('demo') === 'true';
  let planId = demoMode ? 'empresarial' : params.get('plan') === 'enterprise' ? 'enterprise' : 'empresarial';
  let plans = PLAN_FALLBACK;
  try { plans = normalizePlans(await api('/api/plans')); } catch (e) { /* fallback */ }
  document.title = demoMode ? 'Demonstração grátis 24h — Arante Softweres' : 'Ativar cardápio — Arante Softweres';
  app.innerHTML = publicHeader() + '<main class="auth-shell">' +
    '<p class="eyebrow">' + (demoMode ? 'Demonstração gratuita · Avançado' : 'Ativação') + '</p>' +
    '<h2 style="margin:.4rem 0 .4rem">' + (demoMode ? 'Explore grátis por 24 horas' : 'Cadastre seu restaurante') + '</h2>' +
    '<p class="muted" style="margin-bottom:1.6rem">' + (demoMode
      ? 'Sem cartão e sem pagamento. Você entra com cardápio de exemplo editável, pedidos e pagamentos simulados e um copiloto guiando cada função. Enterprise fica bloqueado. Uma demonstração por e-mail/restaurante.'
      : 'Você paga a ativação logo depois do cadastro. Primeiros 30 dias de manutenção incluídos.') + '</p>' +
    (demoMode
      ? '<div class="alert alert-info" role="status"><strong>24 horas exatas</strong> a partir do cadastro. Ao terminar, pedidos e operação pausam, seus dados ficam preservados e você assina para continuar.</div>'
      : '<div class="seg" role="tablist" aria-label="Escolha o plano" id="plan-seg" style="margin-bottom:1.4rem">' +
        plans.map((p) => '<button type="button" data-plan="' + esc(p.id) + '" class="' + (p.id === planId ? 'active' : '') + '">' +
          esc(p.name) + '<br><span class="small">' + money(p.activation) + ' + ' + money(p.monthly) + '/mês</span></button>').join('') +
        '</div>') +
    '<div id="form-error"></div>' +
    '<form id="register-form" class="card card-gold" novalidate>' +
      '<div class="form-row">' +
        field('Nome do restaurante *', '<input name="restaurantName" required maxlength="90" autocomplete="organization" placeholder="Ex.: Cantina da Praça">') +
        field('Endereço do cardápio (slug) *', '<input name="slug" required maxlength="60" pattern="[a-z0-9-]+" placeholder="cantina-da-praca">', 'Link: /cardapio/<span id="slug-preview">seu-restaurante</span>') +
      '</div><div class="form-row">' +
        field('Seu nome *', '<input name="ownerName" required maxlength="90" autocomplete="name">') +
        field('E-mail *', '<input name="email" type="email" required maxlength="120" autocomplete="email">') +
      '</div><div class="form-row">' +
        field('Senha *', '<input name="password" type="password" required minlength="8" autocomplete="new-password">', 'Mínimo de 8 caracteres.') +
        field('WhatsApp do restaurante', '<input name="whatsapp" inputmode="tel" maxlength="20" placeholder="(92) 99999-9999">') +
      '</div>' +
      field('Endereço', '<input name="address" maxlength="180" placeholder="Rua, número, bairro, cidade">') +
      '<div class="form-row">' +
        field('Instagram', '<input name="instagram" maxlength="60" placeholder="@seurestaurante">') +
        field('Horários de funcionamento', '<input name="hours" maxlength="160" placeholder="Ter a dom, 11h às 23h">') +
      '</div><div class="form-row">' +
        field('Logo', '<input name="logoFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><img class="img-preview" id="logo-preview" hidden alt="Prévia da logo">', 'Redimensionamos no seu navegador.') +
        field('Foto de capa', '<input name="coverFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><img class="img-preview" id="cover-preview" hidden alt="Prévia da capa">') +
      '</div><div class="form-row">' +
        field('Cor da marca', '<input name="brandColor" type="color" value="#c9a45c">') +
        field('Cor de destaque', '<input name="accentColor" type="color" value="#e3c47f">') +
      '</div>' +
      '<button class="btn btn-gold btn-block" type="submit" id="register-btn">' +
        (demoMode ? 'Acessar demonstração grátis 24h' : 'Criar conta e ir para o pagamento') + '</button>' +
      '<p class="muted small center" style="margin-top:1rem">Já tem conta? <a href="/entrar">Entrar</a></p>' +
    '</form></main>' + publicFooter();
  bindPublicBurger();
  const form = $('#register-form');
  bindImageInput(form.logoFile, $('#logo-preview'), 600);
  bindImageInput(form.coverFile, $('#cover-preview'), 1400);
  form.restaurantName.addEventListener('input', () => {
    if (!form.slug.dataset.touched) {
      form.slug.value = slugify(form.restaurantName.value);
      $('#slug-preview').textContent = form.slug.value || 'seu-restaurante';
    }
  });
  form.slug.addEventListener('input', () => {
    form.slug.dataset.touched = '1';
    form.slug.value = slugify(form.slug.value);
    $('#slug-preview').textContent = form.slug.value || 'seu-restaurante';
  });
  $$('#plan-seg button').forEach((b) => b.onclick = () => {
    planId = b.dataset.plan;
    $$('#plan-seg button').forEach((x) => x.classList.toggle('active', x === b));
    history.replaceState(null, '', '/cadastro?plan=' + planId);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const body = {
      plan: planId, demo: demoMode, intent: demoMode ? 'demo' : undefined,
      restaurantName: String(fd.get('restaurantName') || '').trim(),
      slug: slugify(fd.get('slug')),
      ownerName: String(fd.get('ownerName') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      password: String(fd.get('password') || ''),
      whatsapp: String(fd.get('whatsapp') || '').trim(),
      address: String(fd.get('address') || '').trim(),
      instagram: String(fd.get('instagram') || '').trim().replace(/^@/, ''),
      logo: form.logoFile.dataset.value || '',
      cover: form.coverFile.dataset.value || '',
      brandColor: String(fd.get('brandColor') || '#c9a45c'),
      accentColor: String(fd.get('accentColor') || '#e3c47f'),
      hours: String(fd.get('hours') || '').trim()
    };
    if (!body.restaurantName || !body.slug || !body.ownerName || !body.email || body.password.length < 8) {
      showError($('#form-error'), new ApiError(400, 'validation', 'Preencha nome do restaurante, endereço do cardápio, seu nome, e-mail e uma senha com pelo menos 8 caracteres.'));
      return;
    }
    const btn = $('#register-btn');
    setBusy(btn, true, 'Criando sua conta…');
    try {
      const data = await api('/api/register', { method: 'POST', body: body });
      const codes = asArray(data, ['recoveryCodes', 'codes']);
      session.me = data && (data.user || data.me || data);
      if (demoMode) {
        try { sessionStorage.setItem('arante-demo-copilot-open', '1'); } catch (e) { /* segue */ }
        viewRecoveryCodes(codes, () => { location.href = '/painel#inicio'; }, 'Entrar na demonstração');
      } else {
        viewRecoveryCodes(codes, () => viewPendingPayment(planById(plans, planId)));
      }
    } catch (err) {
      showError($('#form-error'), err);
      setBusy(btn, false);
    }
  });
}
function field(label, control, hint) {
  return '<label class="field"><span>' + esc(label) +
    (hint ? ' <span class="hint">' + hint + '</span>' : '') + '</span>' + control + '</label>';
}
function viewRecoveryCodes(codes, next, nextLabel) {
  document.title = 'Códigos de recuperação — Arante Softweres';
  app.innerHTML = publicHeader() + '<main class="auth-shell"><div class="card card-gold">' +
    '<p class="eyebrow">Guarde agora</p><h2 style="margin:.4rem 0">Seus códigos de recuperação</h2>' +
    '<p class="muted">Se esquecer a senha, é com um destes códigos que você volta a entrar. Eles aparecem <strong style="color:var(--gold-2)">uma única vez</strong> — salve em lugar seguro e não compartilhe.</p>' +
    (codes.length
      ? '<div class="recovery-codes">' + codes.map((c) => '<code>' + esc(typeof c === 'string' ? c : (c.code || c)) + '</code>').join('') + '</div>' +
        '<div style="display:flex;gap:.7rem;flex-wrap:wrap"><button class="btn btn-ghost" id="copy-codes">Copiar códigos</button>' +
        '<button class="btn btn-ghost" id="download-codes">Baixar arquivo</button></div>'
      : '<div class="alert alert-info">A conta foi criada. Gere seus códigos de recuperação depois, em Ajustes do painel.</div>') +
    '<label class="check" style="margin-top:1.2rem"><input type="checkbox" id="saved-codes"><span>Salvei meus códigos em lugar seguro.</span></label>' +
    '<button class="btn btn-gold btn-block" id="codes-next" disabled>' + esc(nextLabel || 'Continuar para o pagamento') + '</button>' +
    '</div></main>' + publicFooter();
  bindPublicBurger();
  const plain = codes.map((c) => (typeof c === 'string' ? c : (c.code || ''))).join('\n');
  const copyBtn = $('#copy-codes');
  if (copyBtn) copyBtn.onclick = () => copyText(plain, 'Códigos copiados. Guarde bem!');
  const dl = $('#download-codes');
  if (dl) dl.onclick = () => downloadText('codigos-de-recuperacao.txt',
    'Arante Softweres — Cardápios Inteligentes\nCódigos de recuperação (guarde em lugar seguro):\n\n' + plain + '\n');
  $('#saved-codes').onchange = (e) => { $('#codes-next').disabled = !e.target.checked; };
  $('#codes-next').onclick = next;
}
function downloadText(filename, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function viewPendingPayment(plan) {
  document.title = 'Pagar ativação — Arante Softweres';
  app.innerHTML = publicHeader() + '<main class="auth-shell"><div class="card card-gold center">' +
    '<p class="eyebrow">Quase lá</p><h2 style="margin:.5rem 0">Ative o plano ' + esc(plan.name) + '</h2>' +
    '<p class="plan-price" style="margin:1rem 0 .3rem">' + money(plan.activation) + '</p>' +
    '<p class="muted">ativação única · depois ' + money(plan.monthly) + '/mês de manutenção<br><strong style="color:var(--gold-2)">Primeiros 30 dias de manutenção incluídos.</strong></p>' +
    '<p class="muted" style="margin:1.2rem 0">O pagamento é feito no checkout seguro (Pix ou cartão). Assim que confirmar, seu painel libera sozinho.</p>' +
    '<button class="btn btn-gold btn-block" id="pay-activation">' + icon('pix') + 'Pagar ativação agora</button>' +
    '<p class="small muted" style="margin-top:1rem">Já pagou? <a href="/painel">Ir para o painel</a> · <a href="/entrar">Entrar com outra conta</a></p>' +
    '</div></main>' + publicFooter();
  bindPublicBurger();
  $('#pay-activation').onclick = (e) => startCheckout('activation', plan.id, e.currentTarget);
}
function viewLogin() {
  resetBrand();
  document.title = 'Entrar — Arante Softweres';
  app.innerHTML = publicHeader() + '<main class="auth-shell" style="max-width:480px">' +
    '<p class="eyebrow">Painel do restaurante</p><h2 style="margin:.4rem 0 1.4rem">Entrar</h2>' +
    '<div id="form-error"></div><form id="login-form" class="card card-gold">' +
    field('E-mail', '<input name="email" type="email" required autocomplete="email">') +
    field('Senha', '<input name="password" type="password" required autocomplete="current-password">') +
    '<button class="btn btn-gold btn-block" type="submit" id="login-btn">Entrar no painel</button>' +
    '<p class="small muted center" style="margin-top:1rem"><a href="/recuperar">Esqueci a senha (usar código de recuperação)</a><br>' +
    'Ainda não tem cardápio? <a href="/#planos">Ver planos</a></p></form></main>' + publicFooter();
  bindPublicBurger();
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = $('#login-btn');
    setBusy(btn, true, 'Entrando…');
    try {
      await api('/api/login', { method: 'POST', body: { email: String(fd.get('email')).trim(), password: String(fd.get('password')) } });
      location.href = '/painel';
    } catch (err) { showError($('#form-error'), err); setBusy(btn, false); }
  });
}
function viewRecover() {
  resetBrand();
  document.title = 'Recuperar acesso — Arante Softweres';
  app.innerHTML = publicHeader() + '<main class="auth-shell" style="max-width:480px">' +
    '<p class="eyebrow">Recuperação</p><h2 style="margin:.4rem 0 .5rem">Esqueci a senha</h2>' +
    '<p class="muted" style="margin-bottom:1.4rem">Use um dos códigos de recuperação que você salvou no cadastro e defina uma senha nova.</p>' +
    '<div id="form-error"></div><form id="recover-form" class="card card-gold">' +
    field('E-mail', '<input name="email" type="email" required autocomplete="email">') +
    field('Código de recuperação', '<input name="code" required autocomplete="off" placeholder="XXXX-XXXX-XXXX">') +
    field('Nova senha', '<input name="password" type="password" required minlength="8" autocomplete="new-password">', 'Mínimo de 8 caracteres.') +
    '<button class="btn btn-gold btn-block" type="submit" id="recover-btn">Trocar a senha e entrar</button>' +
    '<p class="small muted center" style="margin-top:1rem"><a href="/entrar">Voltar para entrar</a></p></form></main>' + publicFooter();
  bindPublicBurger();
  $('#recover-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = $('#recover-btn');
    setBusy(btn, true, 'Conferindo código…');
    try {
      await api('/api/recover', { method: 'POST', body: {
        email: String(fd.get('email')).trim(),
        code: String(fd.get('code')).trim(),
        recoveryCode: String(fd.get('code')).trim(),
        password: String(fd.get('password')),
        newPassword: String(fd.get('password'))
      } });
      toast('Senha trocada! Entrando no painel…');
      location.href = '/painel';
    } catch (err) { showError($('#form-error'), err); setBusy(btn, false); }
  });
}
function viewInvite() {
  resetBrand();
  const token = new URLSearchParams(location.search).get('token') || '';
  document.title = 'Aceitar convite — Arante Softweres';
  app.innerHTML = publicHeader() + '<main class="auth-shell" style="max-width:480px">' +
    '<p class="eyebrow">Equipe</p><h2 style="margin:.4rem 0 .5rem">Aceitar convite</h2>' +
    '<p class="muted" style="margin-bottom:1.4rem">Complete seus dados para entrar na equipe do restaurante.</p>' +
    '<div id="form-error"></div><form id="invite-form" class="card card-gold">' +
    field('Seu nome', '<input name="name" required autocomplete="name">') +
    field('E-mail', '<input name="email" type="email" required autocomplete="email">') +
    field('Senha', '<input name="password" type="password" required minlength="8" autocomplete="new-password">') +
    field('Código do convite', '<input name="token" required value="' + esc(token) + '">') +
    '<button class="btn btn-gold btn-block" type="submit" id="invite-btn">Aceitar e entrar</button>' +
    '</form></main>' + publicFooter();
  bindPublicBurger();
  $('#invite-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = $('#invite-btn');
    setBusy(btn, true, 'Aceitando…');
    try {
      await api('/api/invites/accept', { method: 'POST', body: {
        token: String(fd.get('token')).trim(), name: String(fd.get('name')).trim(),
        email: String(fd.get('email')).trim(), password: String(fd.get('password'))
      } });
      location.href = '/painel';
    } catch (err) { showError($('#form-error'), err); setBusy(btn, false); }
  });
}
/* Retorno do pagamento: confere status com polling curto e honesto. */
async function viewPaymentReturn() {
  resetBrand();
  const params = new URLSearchParams(location.search);
  const orderNsu = params.get('order_nsu') || params.get('orderNsu') || params.get('order') || '';
  document.title = 'Confirmando pagamento — Arante Softweres';
  app.innerHTML = publicHeader() + '<main class="auth-shell" style="max-width:540px"><div class="card card-gold center" id="pay-status">' +
    '<div class="spinner" role="status" aria-label="Conferindo pagamento"></div>' +
    '<h2>Conferindo seu pagamento…</h2><p class="muted" style="margin-top:.6rem">Isso leva alguns segundos. Não feche esta página.</p></div></main>' + publicFooter();
  bindPublicBurger();
  const box = $('#pay-status');
  const render = (ok, title, text, actions) => {
    box.innerHTML = '<div class="status-ico ' + (ok ? 'ok' : 'wait') + '">' + icon(ok ? 'checkCircle' : 'clock', 'ico-xl') + '</div>' +
      '<h2 style="margin:.6rem 0">' + esc(title) + '</h2><p class="muted">' + esc(text) + '</p>' +
      '<div style="display:grid;gap:.7rem;margin-top:1.4rem">' + actions + '</div>';
  };
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const data = await api('/api/payment/status' + (orderNsu ? '?order_nsu=' + encodeURIComponent(orderNsu) : ''));
      const status = String(pick(data, ['status', 'state', 'paymentStatus'], '')).toLowerCase();
      const paid = data && (data.paid === true || data.confirmed === true ||
        ['paid', 'confirmed', 'approved', 'active', 'success', 'completed'].includes(status));
      if (paid) {
        render(true, 'Pagamento confirmado!',
          'Seu plano está ativo. Monte o cardápio, cadastre as mesas e imprima os QR Codes.',
          '<a class="btn btn-gold btn-block" href="/painel">Abrir meu painel</a>');
        return;
      }
      if (['failed', 'refused', 'cancelled', 'canceled', 'expired'].includes(status)) {
        render(false, 'Pagamento não confirmado',
          'O pagamento não foi concluído. Você pode tentar de novo pelo painel, sem criar outra conta.',
          '<a class="btn btn-gold btn-block" href="/painel">Tentar de novo no painel</a><a class="btn btn-ghost btn-block" href="/entrar">Entrar</a>');
        return;
      }
    } catch (e) {
      if (e.status === 401) {
        render(false, 'Entre para conferir',
          'Seu pagamento pode já ter confirmado. Entre na sua conta para ver o plano ativo.',
          '<a class="btn btn-gold btn-block" href="/entrar">Entrar no painel</a>');
        return;
      }
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  render(false, 'Ainda conferindo…',
    'O Pix/cartão pode levar alguns minutos para confirmar. Entre no painel: assim que o pagamento cair, o plano libera sozinho. Se já pagou e nada mudou em 15 minutos, guarde o comprovante.',
    '<a class="btn btn-gold btn-block" href="/painel">Ir para o painel</a>' +
    '<button class="btn btn-ghost btn-block" onclick="location.reload()">Conferir de novo</button>');
}

/* ================================================================
   3. PAINEL ADMINISTRATIVO
   ================================================================ */
const PANEL_TABS = [
  ['inicio', 'home', 'Início'],
  ['atendimento', 'kanban', 'Atendimento'],
  ['cardapio', 'menuBook', 'Cardápio'],
  ['mesas', 'qr', 'Mesas & QR'],
  ['financeiro', 'wallet', 'Financeiro'],
  ['mensagens', 'message', 'Mensagens'],
  ['clientes', 'users', 'Clientes'],
  ['agente', 'agent', 'Agente', 'enterprise'],
  ['equipe', 'team', 'Equipe'],
  ['planos', 'crown', 'Planos'],
  ['ajustes', 'settings', 'Ajustes']
];
const TAB_PREFETCH = {
  inicio: ['/api/dashboard'],
  atendimento: ['/api/orders?limit=200'],
  cardapio: ['/api/products', '/api/categories'],
  mesas: ['/api/tables'],
  financeiro: ['/api/finance'],
  mensagens: ['/api/orders?limit=50'],
  clientes: ['/api/orders?limit=500'],
  agente: ['/api/agent/questions'],
  equipe: ['/api/users'],
  planos: ['/api/plans', '/api/plan'],
  ajustes: ['/api/settings'],
};
function prefetchTab(tab) {
  (TAB_PREFETCH[tab] || []).forEach((path) => { api(path).catch(() => {}); });
}
function bindTabPrefetch(root) {
  $$('[data-tab]', root || document).forEach((a) => {
    const warm = () => prefetchTab(a.dataset.tab);
    a.addEventListener('pointerenter', warm, { passive: true });
    a.addEventListener('focus', warm);
    a.addEventListener('touchstart', warm, { passive: true });
  });
}
const ORDER_STATUSES = [
  ['novo', 'Novo'], ['aceito', 'Aceito'], ['preparando', 'Preparando'],
  ['pronto', 'Pronto'], ['entregue', 'Entregue / Finalizado'], ['cancelado', 'Cancelado']
];
const STATUS_ALIASES = {
  new: 'novo', pending: 'novo', novo: 'novo', recebido: 'novo',
  accepted: 'aceito', aceito: 'aceito', confirmed: 'aceito', confirmado: 'aceito',
  preparing: 'preparando', preparando: 'preparando', in_preparation: 'preparando',
  ready: 'pronto', pronto: 'pronto',
  delivered: 'entregue', completed: 'entregue', entregue: 'entregue', finalizado: 'entregue', finished: 'entregue',
  cancelled: 'cancelado', canceled: 'cancelado', cancelado: 'cancelado'
};
function normStatus(s) { return STATUS_ALIASES[String(s || 'novo').toLowerCase()] || 'novo'; }
function statusLabel(s) {
  const found = ORDER_STATUSES.find((x) => x[0] === normStatus(s));
  return found ? found[1] : String(s || '');
}
function orderItems(order) { return asArray(order, ['items', 'orderItems', 'products']); }
function orderTotal(order) {
  const c = cents(order && order.totalCents); if (c !== null) return c;
  return num(pick(order, ['total', 'amount', 'grandTotal'], 0));
}
function orderItemTotal(i) {
  const c = cents(i && i.lineTotalCents); if (c !== null) return c;
  const unit = cents(i && i.unitPriceCents);
  if (unit !== null) return unit * num(pick(i, ['quantity', 'qty'], 1));
  return num(pick(i, ['total', 'subtotal'], num(pick(i, ['price', 'unitPrice'], 0)) * num(pick(i, ['quantity', 'qty'], 1))));
}
function orderWhen(order) { return pick(order, ['createdAt', 'created_at', 'date', 'placedAt'], null); }
function orderCustomer(order) {
  const c = order.customer || {};
  return {
    name: pick(order, ['customerName', 'name'], c.name || 'Cliente'),
    phone: pick(order, ['customerPhone', 'phone', 'whatsapp'], c.phone || c.whatsapp || ''),
    email: pick(order, ['customerEmail', 'email'], c.email || '')
  };
}
function orderPlace(order) {
  const type = String(pick(order, ['type', 'fulfillment', 'channel'], '')).toLowerCase();
  const table = pick(order, ['tableName', 'table', 'tableNumber', 'mesa'], null);
  const tableLabel = table && typeof table === 'object' ? (table.name || table.number || table.id) : table;
  if (tableLabel) return 'Mesa ' + tableLabel;
  if (type.includes('deliver') || type === 'delivery' || type === 'entrega') return 'Delivery';
  if (type.includes('pickup') || type.includes('retirada') || type.includes('takeaway')) return 'Retirada';
  if (type.includes('mesa') || type.includes('table') || type.includes('dine')) return 'Mesa';
  return type ? type : 'Balcão';
}

/* ---------- demonstração 24h + copiloto ---------- */
function demoTrialData() {
  const sub = subscriptionData();
  return sub.demoTrial || sub.demo || meRestaurant().demoTrial || null;
}
function demoTrialActive() {
  const d = demoTrialData();
  return Boolean(d && (d.active || d.status === 'active'));
}
function demoTrialExpired() {
  const d = demoTrialData();
  return Boolean(d && (d.expired || d.status === 'expired'));
}
const DEMO_DURATION_SECONDS = 24 * 60 * 60;
let demoCountdownAnchor = null;
function demoRemainingSeconds() {
  const d = demoTrialData();
  if (!d) return 0;
  const endsMs = Date.parse(d.endsAt || '');
  const startedMs = Date.parse(d.startedAt || '');
  const serverNowMs = Date.parse(d.serverNow || '');
  // Âncora no secondsLeft do servidor + relógio monotônico do aparelho:
  // fuso/relógio local divergente não infla a contagem (nada de 24:50:52)
  // e o tick de 1s não acumula drift.
  const key = [d.startedAt || '', d.endsAt || '', d.secondsLeft].join('|');
  if (!demoCountdownAnchor || demoCountdownAnchor.key !== key) {
    let initial = Number(d.secondsLeft);
    if (!Number.isFinite(initial)) {
      const effectiveEnds = Number.isFinite(startedMs)
        ? Math.min(endsMs, startedMs + DEMO_DURATION_SECONDS * 1000)
        : endsMs;
      const reference = Number.isFinite(serverNowMs) ? serverNowMs : Date.now();
      initial = Number.isFinite(effectiveEnds)
        ? Math.ceil((effectiveEnds - reference) / 1000)
        : 0;
    }
    demoCountdownAnchor = {
      key,
      seconds: Math.max(0, Math.min(DEMO_DURATION_SECONDS, initial)),
      at: (window.performance && performance.now) ? performance.now() : Date.now(),
    };
  }
  const nowMono = (window.performance && performance.now) ? performance.now() : Date.now();
  const elapsed = Math.floor((nowMono - demoCountdownAnchor.at) / 1000);
  return Math.max(0, Math.min(DEMO_DURATION_SECONDS, demoCountdownAnchor.seconds - elapsed));
}
function demoCountdownText() {
  const totalSec = demoRemainingSeconds();
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const sec = totalSec % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}
function demoProgressPercent() {
  if (demoTrialExpired()) return 100;
  const pct = ((DEMO_DURATION_SECONDS - demoRemainingSeconds()) / DEMO_DURATION_SECONDS) * 100;
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
}
function demoBannerStorageKey() {
  const rest = meRestaurant();
  const d = demoTrialData() || {};
  const identity = rest.id || rest.slug || d.slug || 'restaurante';
  const today = new Date();
  const day = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') +
    '-' + String(today.getDate()).padStart(2, '0');
  return 'arante-demo-banner-hidden:' + identity + ':' + (d.startedAt || 'demo') + ':' + day;
}
function demoBannerHidden() {
  try {
    return sessionStorage.getItem(demoBannerStorageKey()) === '1' ||
      localStorage.getItem(demoBannerStorageKey()) === '1';
  } catch (e) { return false; }
}
function setDemoBannerHidden(hidden) {
  try {
    if (hidden) {
      sessionStorage.setItem(demoBannerStorageKey(), '1');
      localStorage.setItem(demoBannerStorageKey(), '1');
    } else {
      sessionStorage.removeItem(demoBannerStorageKey());
      localStorage.removeItem(demoBannerStorageKey());
    }
  } catch (e) { /* armazenamento indisponível: banner segue visível */ }
}
function demoBannerHtml() {
  if ((!demoTrialActive() && !demoTrialExpired()) || demoBannerHidden()) return '';
  const expired = demoTrialExpired();
  const progress = demoProgressPercent();
  return '<section class="demo-banner' + (expired ? ' demo-banner-expired' : '') +
    '" role="' + (expired ? 'alert' : 'status') + '" aria-label="Status da demonstração gratuita">' +
    '<div class="demo-banner-icon" aria-hidden="true">' + icon(expired ? 'alert' : 'clock', 'ico-lg') + '</div>' +
    '<div class="demo-banner-main">' +
      '<div class="demo-banner-topline"><span class="demo-banner-status"><span class="demo-live-dot" aria-hidden="true"></span>' +
        (expired ? 'Demonstração encerrada' : 'Demonstração ativa') + '</span>' +
        '<span class="demo-banner-plan">Plano Avançado · grátis por 24h</span></div>' +
      '<h3>' + (expired ? 'Sua demonstração de 24 horas terminou' : 'Demonstração gratuita do Avançado ativa') + '</h3>' +
      '<p>' + (expired
        ? 'Operação e pedidos estão pausados, mas seus dados estão preservados. Assine para continuar de onde parou.'
        : 'Explore cardápio, QR, pedidos, Kanban, financeiro, mensagens e pagamentos simulados. Enterprise fica bloqueado.') + '</p>' +
      '<div class="demo-banner-progress" role="progressbar" aria-label="Tempo da demonstração utilizado" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + progress + '">' +
        '<span class="demo-banner-progress-fill" style="width:' + progress + '%"></span></div>' +
    '</div>' +
    '<div class="demo-banner-side">' +
      '<span class="demo-banner-count-label">' + (expired ? 'Tempo restante' : 'Restam') + '</span>' +
      '<strong class="demo-banner-countdown demo-countdown-value" id="demo-countdown">' + esc(demoCountdownText()) + '</strong>' +
      '<div class="demo-banner-actions">' +
        (expired ? '' : '<button type="button" class="btn btn-gold btn-sm" id="demo-open-copilot">Abrir copiloto</button>') +
        '<a class="btn ' + (expired ? 'btn-gold' : 'btn-ghost') + ' btn-sm" href="/painel#planos">' +
          (expired ? 'Ver planos e assinar' : 'Assinar e continuar') + '</a>' +
        '<button type="button" class="btn btn-ghost btn-sm demo-banner-close" id="demo-close-banner" aria-label="Fechar aviso da demonstração">' +
          icon('close', 'ico-inline') + '<span>Fechar</span></button>' +
      '</div>' +
      '<span class="demo-banner-note">Fechar só oculta o aviso hoje; a demonstração continua.</span>' +
    '</div></section>';
}
function renderDemoBanner() {
  const slot = $('#demo-banner-slot');
  if (!slot) return;
  slot.innerHTML = demoBannerHtml();
  const close = $('#demo-close-banner', slot);
  if (close) close.onclick = () => {
    setDemoBannerHidden(true);
    renderDemoBanner();
    toast('Aviso ocultado por hoje. Reabra em Planos ou pelo copiloto.');
  };
  const openCopilot = $('#demo-open-copilot', slot);
  if (openCopilot) openCopilot.onclick = () => {
    const fab = $('#demo-copilot-fab');
    if (fab) fab.click();
  };
}
function reopenDemoBanner() {
  setDemoBannerHidden(false);
  renderDemoBanner();
  const banner = $('.demo-banner');
  if (banner) {
    banner.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const close = $('#demo-close-banner', banner);
    if (close) close.focus({ preventScroll: true });
  }
}
let demoCopilotState = null;
let demoCopilotStep = 0;
function removeDemoCopilot() {
  const old = $('#demo-copilot-root');
  if (old) old.remove();
  document.body.classList.remove('demo-copilot-open');
}
async function mountDemoCopilot(autoOpen) {
  removeDemoCopilot();
  if (!demoTrialActive() && !demoTrialExpired()) return;
  let data;
  try { data = await api('/api/demo-copilot'); } catch (e) { return; }
  demoCopilotState = data.copilot || data;
  const root = document.createElement('div');
  root.id = 'demo-copilot-root';
  root.innerHTML =
    '<button type="button" id="demo-copilot-fab" aria-haspopup="dialog" aria-expanded="false">' +
      icon('agent', 'ico-nav') + '<span>Copiloto</span></button>' +
    '<section id="demo-copilot-panel" role="dialog" aria-modal="false" aria-label="Copiloto da demonstração" hidden></section>';
  document.body.appendChild(root);
  const panel = $('#demo-copilot-panel', root);
  const fab = $('#demo-copilot-fab', root);
  const render = () => {
    const c = demoCopilotState || {};
    const steps = c.steps || [];
    const step = steps[Math.min(demoCopilotStep, Math.max(0, steps.length - 1))] || {};
    const progress = c.progress || { completed: 0, total: steps.length, percent: 0 };
    panel.innerHTML =
      '<div class="demo-copilot-head"><div><p class="eyebrow">Copiloto da demonstração</p>' +
      '<h3>' + (demoTrialExpired() ? 'Demonstração encerrada' : 'Explore o Avançado guiado') + '</h3>' +
      '<p class="muted small">' + (demoTrialExpired()
        ? 'Seus dados estão preservados. Assine para continuar.'
        : 'Restam <strong id="demo-copilot-countdown">' + esc(demoCountdownText()) + '</strong> · ' +
          progress.completed + '/' + progress.total + ' etapas') + '</p></div>' +
      '<button type="button" class="icon-btn" id="demo-copilot-close" aria-label="Fechar copiloto">' + icon('close') + '</button></div>' +
      '<div class="demo-progress" aria-label="Progresso do tour"><span style="width:' + progress.percent + '%"></span></div>' +
      (demoTrialExpired()
        ? '<p class="muted" style="margin-top:1rem">A operação e os pedidos pausaram ao fim das 24 horas. Você continua no login para assinar Avançado ou Enterprise e falar com suporte, sem perder cardápio, mesas, fotos ou configurações.</p>'
        : '<article class="demo-step"><p class="eyebrow">Etapa ' + (demoCopilotStep + 1) + ' de ' + steps.length + '</p>' +
          '<h4>' + esc(step.title || '') + '</h4><p class="muted">' + esc(step.text || '') + '</p>' +
          '<label class="check" style="margin-top:.8rem"><input type="checkbox" id="demo-step-done" ' +
            (step.done ? 'checked' : '') + '><span>Marcar etapa como concluída</span></label>' +
          '<div class="demo-copilot-actions">' +
            '<button type="button" class="btn btn-ghost btn-sm" id="demo-step-prev" ' + (demoCopilotStep === 0 ? 'disabled' : '') + '>Anterior</button>' +
            '<button type="button" class="btn btn-gold btn-sm" id="demo-step-go">Ir para esta função</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" id="demo-step-next" ' +
              (demoCopilotStep >= steps.length - 1 ? 'disabled' : '') + '>Próxima</button>' +
          '</div></article>' +
          '<details class="demo-checklist"><summary>Checklist da demonstração</summary><ol>' +
            steps.map((x, i) => '<li class="' + (x.done ? 'done' : '') + '">' +
              '<button type="button" data-demo-step="' + i + '">' + (x.done ? icon('check','ico-inline') + ' ' : '') + esc(x.title) + '</button></li>').join('') +
          '</ol></details>') +
      '<h4 style="margin-top:1rem">Perguntas rápidas</h4><div class="demo-questions">' +
        (c.questions || []).map((q) => '<button type="button" data-demo-question="' + esc(q.id) + '">' + esc(q.question) + '</button>').join('') +
      '</div><div class="chat-box demo-chat" id="demo-copilot-chat" aria-live="polite">' +
        '<div class="chat-msg">Oi! Eu explico cada função do Avançado e te levo até a tela certa. Pergunte ou siga o tour.</div></div>' +
      '<form id="demo-copilot-form" class="demo-copilot-form">' +
        '<input id="demo-copilot-input" maxlength="500" placeholder="Pergunte ao copiloto…" aria-label="Pergunte ao copiloto" autocomplete="off">' +
        '<button class="btn btn-gold" type="submit">Perguntar</button></form>' +
      '<div class="demo-copilot-actions" style="margin-top:1rem">' +
        '<a class="btn btn-gold" href="/painel#planos" id="demo-copilot-subscribe">Assinar e continuar</a>' +
        (demoBannerHidden()
          ? '<button type="button" class="btn btn-ghost" id="demo-reopen-banner-copilot">Mostrar aviso da demonstração</button>' : '') +
        (c.support && c.support.whatsappLink
          ? '<a class="btn btn-ghost" target="_blank" rel="noopener" href="' + esc(c.support.whatsappLink) + '">Suporte no WhatsApp</a>' : '') +
      '</div>';
    $('#demo-copilot-close', panel).onclick = () => setOpen(false);
    const prev = $('#demo-step-prev', panel);
    if (prev) prev.onclick = () => { demoCopilotStep = Math.max(0, demoCopilotStep - 1); render(); };
    const next = $('#demo-step-next', panel);
    if (next) next.onclick = () => { demoCopilotStep = Math.min(steps.length - 1, demoCopilotStep + 1); render(); };
    const go = $('#demo-step-go', panel);
    if (go) go.onclick = () => goToDemoStep(step);
    const done = $('#demo-step-done', panel);
    if (done) done.onchange = async () => {
      try {
        const updated = await api('/api/demo-copilot/progress', {
          method: 'POST', body: { stepId: step.id, done: done.checked }
        });
        demoCopilotState = updated.copilot || updated;
        render();
      } catch (e) { toast(e.message, true); }
    };
    $$('[data-demo-step]', panel).forEach((b) => b.onclick = () => {
      demoCopilotStep = Number(b.dataset.demoStep) || 0;
      render();
    });
    $$('[data-demo-question]', panel).forEach((b) => b.onclick = () => askDemoCopilot(b.dataset.demoQuestion, b.textContent));
    $('#demo-copilot-form', panel).onsubmit = (e) => {
      e.preventDefault();
      const input = $('#demo-copilot-input', panel);
      const question = input.value.trim();
      if (!question) return;
      input.value = '';
      askDemoCopilot(question, question);
    };
    const subscribe = $('#demo-copilot-subscribe', panel);
    if (subscribe) subscribe.onclick = () => setOpen(false);
    const reopen = $('#demo-reopen-banner-copilot', panel);
    if (reopen) reopen.onclick = () => { setOpen(false); reopenDemoBanner(); };
  };
  const setOpen = (open) => {
    panel.hidden = !open;
    fab.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.classList.toggle('demo-copilot-open', open);
    if (open) {
      render();
      const close = $('#demo-copilot-close', panel);
      if (close) close.focus();
    } else {
      fab.focus();
    }
  };
  fab.onclick = () => setOpen(panel.hidden);
  render();
  let shouldOpen = autoOpen;
  try {
    if (sessionStorage.getItem('arante-demo-copilot-open') === '1') {
      shouldOpen = true;
      sessionStorage.removeItem('arante-demo-copilot-open');
    }
  } catch (e) { /* segue */ }
  if (shouldOpen && demoTrialActive()) setOpen(true);
}
function goToDemoStep(step) {
  if (!step) return;
  if (step.tab && location.hash !== '#' + step.tab) location.hash = '#' + step.tab;
  setTimeout(() => {
    const target = step.target ? $(step.target) : null;
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.add('demo-highlight');
    setTimeout(() => target.classList.remove('demo-highlight'), 2600);
  }, 450);
}
async function askDemoCopilot(question, label) {
  const chat = $('#demo-copilot-chat');
  if (!chat) return;
  const add = (text, mine) => {
    const div = document.createElement('div');
    div.className = 'chat-msg' + (mine ? ' me' : '');
    div.textContent = text;
    chat.appendChild(div);
    chat.scrollTop = chat.scrollHeight;
    return div;
  };
  add(label || question, true);
  const typing = add('Pensando…', false);
  try {
    const data = await api('/api/demo-copilot/ask', { method: 'POST', body: { question: question } });
    typing.textContent = data.answer || 'Não consegui responder agora.';
    if (data.copilot) demoCopilotState = data.copilot;
  } catch (e) {
    typing.textContent = e.message;
  }
  chat.scrollTop = chat.scrollHeight;
}

async function viewPanel() {
  loading();
  // Paralelo: antes eram 3 idas sequenciais à Function antes da 1ª aba.
  const [meRes, planRes, settingsRes] = await Promise.allSettled([
    api('/api/me'), api('/api/plan'), api('/api/settings'),
  ]);
  if (meRes.status !== 'fulfilled') { location.href = '/entrar'; return; }
  session.me = meRes.value;
  session.plan = planRes.status === 'fulfilled' ? planRes.value : null;
  session.settings = settingsRes.status === 'fulfilled' ? settingsRes.value : null;
  const rest = Object.assign({}, meRestaurant(), session.settings || {});
  applyBrand(rest.brandColor, rest.accentColor);
  const name = pick(rest, ['restaurantName', 'name'], 'Meu restaurante');
  const logo = safeUrl(pick(rest, ['logo', 'logoUrl'], ''));
  document.title = name + ' — Painel | Arante Softweres';
  const navItems = (active, cls) => PANEL_TABS.map((t) => {
    const locked = t[3] === 'enterprise' && !isEnterprise();
    const expiredLocked = demoTrialExpired() && t[0] !== 'planos';
    return '<a href="/painel#' + t[0] + '" data-tab="' + t[0] + '" class="' + (cls || '') + (t[0] === active ? ' active' : '') +
      (expiredLocked ? ' nav-locked' : '') + '" ' + (expiredLocked ? 'aria-disabled="true"' : '') + '>' +
      icon(t[1], 'ico-nav') + esc(t[2]) +
      (locked ? '<span class="lock">' + icon('lock','ico-inline') + 'Enterprise</span>' : '') +
      (expiredLocked ? '<span class="lock">' + icon('lock','ico-inline') + 'Assine</span>' : '') + '</a>';
  }).join('');
  const subStatus = planStatus();
  const maintStatus = String(subscriptionData().maintenanceStatus || '').toLowerCase();
  const pending = subStatus === 'pending';
  const overdue = subStatus === 'active' && maintStatus === 'expired';
  app.innerHTML =
    '<header class="topbar">' +
      '<button class="burger" id="panel-burger" aria-label="Abrir menu do painel" aria-haspopup="true">' + icon('menu', 'ico-nav') + '</button>' +
      '<a class="brand-mark" href="/painel#inicio">' + brandSeal(logo) +
        '<span class="brand-name">' + esc(name) + '<small>' + esc(currentPlanId() === 'enterprise' ? 'Enterprise' : 'Avançado') + ' · Arante Softweres</small></span></a>' +
      '<nav class="topnav" aria-label="Atalhos">' +
        (rest.slug ? '<a href="/cardapio/' + esc(rest.slug) + '" target="_blank" rel="noopener">Ver cardápio</a>' : '') +
        '<a href="/painel#atendimento">Atendimento</a>' +
        '<button class="btn btn-ghost btn-sm" id="logout-btn">Sair</button></nav>' +
    '</header>' +
    '<div class="panel"><nav class="panel-side" id="panel-side" aria-label="Menu do painel">' + navItems(currentTab()) +
      '<div class="nav-sep" style="border-top:1px solid var(--border-soft);margin:.7rem 0"></div>' +
      '<button id="logout-btn-2">' + icon('logout','ico-nav') + 'Sair</button></nav>' +
      '<main class="panel-main" id="panel-main">' +
        '<div id="demo-banner-slot"></div>' +
        (pending && !demoTrialActive() && !demoTrialExpired() ? '<div class="alert alert-info"><strong>Ativação pendente.</strong> ' +
              'Conclua o pagamento para liberar todos os recursos. ' +
              '<button class="btn btn-gold btn-sm" id="pay-now" style="margin-left:.5rem">Pagar ativação</button></div>' : '') +
        (overdue ? '<div class="alert alert-error"><strong>Manutenção vencida.</strong> Site, agente e pagamento online ficam pausados até renovar. ' +
          '<button class="btn btn-gold btn-sm" id="renew-now" style="margin-left:.5rem">Renovar manutenção</button></div>' : '') +
        '<div id="tab-content"></div>' +
      '</main></div>';
  const doLogout = async () => {
    try { await api('/api/logout', { method: 'POST', body: {} }); } catch (e) { /* segue */ }
    location.href = '/';
  };
  const lb = $('#logout-btn'); if (lb) lb.onclick = doLogout;
  const lb2 = $('#logout-btn-2'); if (lb2) lb2.onclick = doLogout;
  const payNow = $('#pay-now');
  if (payNow) payNow.onclick = (e) => startCheckout('activation', currentPlanId(), e.currentTarget);
  const renew = $('#renew-now');
  if (renew) renew.onclick = (e) => startCheckout('maintenance', null, e.currentTarget);
  $('#panel-burger').onclick = () => openDrawer(
    '<div class="drawer-head"><span class="brand-mark">' + brandSeal(logo) +
      '<span class="brand-name">' + esc(name) + '<small>Painel</small></span></span>' +
      '<button class="icon-btn" data-close aria-label="Fechar menu">' + icon('close') + '</button></div>' +
    navItems(currentTab(), 'nav-item') +
    '<div class="nav-sep"></div><button class="nav-item" id="drawer-logout">' + icon('logout','ico-nav') + 'Sair</button>');
  bindTabPrefetch(drawer);
  drawer.addEventListener('click', (e) => {
    if (e.target.id === 'drawer-logout') { closeDrawer(); doLogout(); }
  });
  window.onhashchange = () => { if (location.pathname.startsWith('/painel')) renderTab(); };
  if (demoTrialExpired() && currentTab() !== 'planos') history.replaceState(null, '', '/painel#planos');
  bindTabPrefetch(document);
  renderTab();
  renderDemoBanner();
  mountDemoCopilot(false);
  // Aquece as abas mais usadas quando o navegador está ocioso.
  const warmIdle = () => ['atendimento', 'cardapio', 'financeiro'].forEach(prefetchTab);
  if (window.requestIdleCallback) requestIdleCallback(warmIdle, { timeout: 2500 });
  else setTimeout(warmIdle, 1200);
  if (window.__aranteDemoTimer) clearInterval(window.__aranteDemoTimer);
  if (demoTrialActive()) {
    let reloaded = false;
    const tick = () => {
      const text = demoCountdownText();
      $$('.demo-countdown-value').forEach((el) => { el.textContent = text; });
      const progress = demoProgressPercent();
      const fill = $('.demo-banner-progress-fill');
      if (fill) fill.style.width = progress + '%';
      const bar = $('.demo-banner-progress');
      if (bar) bar.setAttribute('aria-valuenow', String(progress));
      if (demoRemainingSeconds() <= 0 && !reloaded) {
        reloaded = true;
        clearInterval(window.__aranteDemoTimer);
        location.reload();
      }
    };
    tick();
    window.__aranteDemoTimer = setInterval(tick, 1000);
  }
}
function currentTab() {
  const tab = (location.hash || '#inicio').slice(1);
  return PANEL_TABS.some((t) => t[0] === tab) ? tab : 'inicio';
}
function renderTab() {
  closeDrawer();
  let tab = currentTab();
  if (demoTrialExpired() && tab !== 'planos') {
    tab = 'planos';
    history.replaceState(null, '', '/painel#planos');
    toast('Demonstração encerrada. Assine um plano para continuar sem perder seus dados.', true);
  }
  $$('#panel-side a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  const box = $('#tab-content');
  if (!box) return;
  const views = {
    inicio: tabDashboard, atendimento: tabKanban, cardapio: tabMenuAdmin,
    mesas: tabTables, financeiro: tabFinance, mensagens: tabMessages,
    clientes: tabCustomers, agente: tabAgent, equipe: tabTeam,
    planos: tabPlans, ajustes: tabSettings
  };
  (views[tab] || tabDashboard)(box).catch((e) => {
    box.innerHTML = '<div class="alert alert-error" role="alert">' + esc(e.message || 'Algo deu errado.') + '</div>';
  });
  window.scrollTo({ top: 0 });
}
function pageHead(title, sub, actions) {
  return '<div class="page-head"><div style="margin-right:auto"><h2>' + esc(title) + '</h2>' +
    (sub ? '<p class="muted">' + esc(sub) + '</p>' : '') + '</div>' + (actions || '') + '</div>';
}

/* ---------- Início / dashboard BI ---------- */
async function tabDashboard(box) {
  loading(box);
  let dash = {};
  try { dash = await api('/api/dashboard') || {}; } catch (e) { dash = {}; }
  const get = (keys, d) => num(pick(dash, keys, d));
  const salesToday = get(['salesToday', 'todaySales', 'revenueToday', 'sales', 'revenue'], 0);
  const ordersToday = get(['ordersToday', 'todayOrders', 'ordersCount', 'orders'], 0);
  const ticket = get(['averageTicket', 'ticketMedio', 'avgTicket'], ordersToday ? salesToday / ordersToday : 0);
  const cancellations = get(['cancellations', 'cancelled', 'cancelledOrders'], 0);
  const stuck = get(['stuckOrders', 'lateOrders', 'parados'], 0);
  const top = asArray(dash, ['topProducts', 'bestSellers', 'maisVendidos', 'topItems']);
  const peak = pick(dash, ['peakHour', 'peak', 'horarioPico'], null);
  const byHour = asArray(dash, ['salesByHour', 'byHour', 'hourly']);
  const recent = asArray(dash, ['recentOrders', 'latestOrders']);
  const maxTop = Math.max(1, ...top.map((t) => num(pick(t, ['quantity', 'qty', 'count', 'sold'], 0))));
  const maxHour = Math.max(1, ...byHour.map((h) => num(pick(h, ['total', 'sales', 'value', 'count'], 0))));
  const rest = Object.assign({}, meRestaurant(), session.settings || {});
  box.innerHTML = pageHead('Início', 'Como está o restaurante hoje',
      '<a class="btn btn-ghost" href="/painel#atendimento">Abrir atendimento</a>') +
    '<div class="grid grid-4">' +
      kpi('Vendas de hoje', money(salesToday), ordersToday + ' pedido(s)') +
      kpi('Ticket médio', money(ticket), 'por pedido') +
      kpi('Horário de pico', peak ? esc(String(peak)) : '—', 'maior movimento') +
      kpi('Cancelamentos', String(cancellations), stuck ? stuck + ' pedido(s) parado(s)' : 'nenhum pedido parado') +
    '</div>' +
    '<div class="grid grid-2" style="margin-top:1.1rem">' +
      '<section class="card"><h3>Mais vendidos</h3>' +
        (top.length ? top.slice(0, 8).map((t) => {
          const q = num(pick(t, ['quantity', 'qty', 'count', 'sold'], 0));
          return '<div class="bar-row"><span>' + esc(pick(t, ['name', 'productName', 'title'], 'Produto')) + '</span>' +
            '<span class="bar-track"><span class="bar-fill" style="display:block;width:' + Math.round(q / maxTop * 100) + '%"></span></span>' +
            '<strong>' + q + '</strong></div>';
        }).join('') : '<p class="muted" style="margin-top:.6rem">Ainda sem vendas registradas. Compartilhe o QR Code das mesas para começar.</p>') +
      '</section>' +
      '<section class="card"><h3>Vendas por horário</h3>' +
        (byHour.length ? byHour.map((h) => {
          const v = num(pick(h, ['total', 'sales', 'value', 'count'], 0));
          return '<div class="bar-row"><span>' + esc(pick(h, ['hour', 'label', 'time'], '')) + '</span>' +
            '<span class="bar-track"><span class="bar-fill" style="display:block;width:' + Math.round(v / maxHour * 100) + '%"></span></span>' +
            '<span>' + money(v) + '</span></div>';
        }).join('') : '<p class="muted" style="margin-top:.6rem">O gráfico de pico aparece conforme os pedidos entram.</p>') +
      '</section></div>' +
    (recent.length ? '<section class="card" style="margin-top:1.1rem"><h3>Pedidos recentes</h3><div class="tbl-wrap"><table class="tbl">' +
      '<thead><tr><th>Pedido</th><th>Cliente</th><th>Onde</th><th>Status</th><th>Total</th><th>Quando</th></tr></thead><tbody>' +
      recent.slice(0, 10).map((o) => '<tr><td>#' + esc(pick(o, ['code', 'number', 'id'], '')) + '</td><td>' +
        esc(orderCustomer(o).name) + '</td><td>' + esc(orderPlace(o)) + '</td><td><span class="badge">' +
        esc(statusLabel(o.status)) + '</span></td><td>' + money(orderTotal(o)) + '</td><td>' + esc(agoText(orderWhen(o))) + '</td></tr>').join('') +
      '</tbody></table></div></section>' : '') +
    '<section class="card" style="margin-top:1.1rem"><h3>Links do seu restaurante</h3>' +
      (rest.slug
        ? '<p class="muted" style="margin:.5rem 0">Cardápio: <a href="/cardapio/' + esc(rest.slug) + '" target="_blank" rel="noopener">' + esc(location.origin + '/cardapio/' + rest.slug) + '</a></p>' +
          (isEnterprise() ? '<p class="muted">Site: <a href="/site/' + esc(rest.slug) + '" target="_blank" rel="noopener">' + esc(location.origin + '/site/' + rest.slug) + '</a></p>'
            : '<p class="muted">Site profissional com sua marca: recurso do <a href="/painel#planos">plano Enterprise</a>.</p>') +
          '<div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:.9rem">' +
          '<button class="btn btn-ghost btn-sm" data-copy="' + esc(location.origin + '/cardapio/' + rest.slug) + '">Copiar link do cardápio</button>' +
          '<a class="btn btn-ghost btn-sm" href="/painel#mesas">Gerar QR Codes das mesas</a></div>'
        : '<p class="muted">Defina o endereço (slug) em Ajustes para gerar os links.</p>') +
    '</section>';
  bindCopyButtons(box);
}
function kpi(label, value, sub) {
  return '<div class="kpi"><p class="label">' + esc(label) + '</p><p class="value">' + value +
    '</p><p class="sub">' + esc(sub || '') + '</p></div>';
}
function bindCopyButtons(root) {
  $$('[data-copy]', root).forEach((b) => b.onclick = () => copyText(b.dataset.copy, 'Link copiado!'));
}

/* ---------- Kanban de atendimento ---------- */
const DEFAULT_TEMPLATES = {
  novo: 'Olá, {cliente}! Recebemos seu pedido #{pedido} no {restaurante}. Já vamos confirmar. 🍽️',
  aceito: 'Olá, {cliente}! Seu pedido #{pedido} foi aceito e já entra na fila da cozinha. Total: {total}.',
  preparando: 'Olá, {cliente}! Seu pedido #{pedido} está sendo preparado. 👨‍🍳',
  pronto: 'Olá, {cliente}! Seu pedido #{pedido} está pronto! 🎉',
  entregue: 'Obrigado pela visita, {cliente}! Esperamos você de novo no {restaurante}. ⭐',
  cancelado: 'Olá, {cliente}. Infelizmente precisamos cancelar seu pedido #{pedido}. Pedimos desculpas pelo transtorno.'
};
function messageTemplates() {
  const s = session.settings || {};
  return Object.assign({}, DEFAULT_TEMPLATES, s.templates || s.messageTemplates || {});
}
function fillTemplate(tpl, order) {
  const rest = Object.assign({}, meRestaurant(), session.settings || {});
  return String(tpl || '')
    .replace(/\{cliente\}/g, orderCustomer(order).name)
    .replace(/\{pedido\}/g, String(pick(order, ['code', 'number', 'id'], '')))
    .replace(/\{total\}/g, money(orderTotal(order)))
    .replace(/\{restaurante\}/g, pick(rest, ['restaurantName', 'name'], 'nosso restaurante'))
    .replace(/\{mesa\}/g, orderPlace(order));
}
let kanbanTimer = null;
async function tabKanban(box) {
  box.innerHTML = pageHead('Atendimento', 'Arraste os pedidos ou use os botões. Atualiza sozinho a cada 20 segundos.',
    '<button class="btn btn-ghost" id="kanban-refresh">↻ Atualizar</button>');
  const board = document.createElement('div');
  board.innerHTML = '<div class="spinner" role="status" aria-label="Carregando pedidos"></div>';
  box.appendChild(board);
  let orders = [];
  const render = () => {
    board.innerHTML = '<div class="kanban">' + ORDER_STATUSES.map(([status, label]) => {
      const col = orders.filter((o) => normStatus(o.status) === status);
      return '<section class="kcol" data-status="' + status + '" aria-label="' + esc(label) + '">' +
        '<div class="kcol-head">' + esc(label) + '<span class="count">' + col.length + '</span></div>' +
        (col.length ? col.slice(0, 40).map((o) => kanbanCard(o)).join('') +
          (col.length > 40 ? '<p class="muted small center" style="padding:.7rem 0">+ ' + (col.length - 40) + ' pedido(s) nesta coluna</p>' : '')
          : '<p class="muted small center" style="padding:1rem 0">Nenhum pedido</p>') +
        '</section>';
    }).join('') + '</div>';
    bindKanban(board, () => orders, load);
  };
  let failures = 0;
  const load = async (force) => {
    try {
      orders = asArray(await api('/api/orders?limit=200', { force: Boolean(force) }), ['orders', 'items', 'data']);
      failures = 0;
      render();
    } catch (e) {
      failures += 1;
      if (!orders.length) board.innerHTML = '<div class="alert alert-error" role="alert">' + esc(e.message) + '</div>';
    }
  };
  $('#kanban-refresh').onclick = () => load(true);
  await load(false);
  clearInterval(kanbanTimer);
  // Polling inteligente: só na aba visível, com recuo após erros.
  let ticks = 0;
  kanbanTimer = setInterval(() => {
    if (!(location.pathname.startsWith('/painel') && currentTab() === 'atendimento')) {
      clearInterval(kanbanTimer); return;
    }
    if (document.hidden) return;
    ticks += 1;
    if (failures && ticks % Math.min(6, failures + 1) !== 0) return;
    load(true);
  }, 20000);
}
function kanbanCard(o) {
  const status = normStatus(o.status);
  const mins = minutesAgo(orderWhen(o));
  const late = mins != null && mins >= 25 && ['novo', 'aceito', 'preparando'].includes(status);
  const idx = ORDER_STATUSES.findIndex((s) => s[0] === status);
  const next = status !== 'cancelado' && idx >= 0 && idx < 4 ? ORDER_STATUSES[idx + 1] : null;
  const items = orderItems(o);
  return '<article class="kcard' + (late ? ' late' : '') + '" draggable="true" data-order-id="' + esc(o.id) + '">' +
    '<div style="display:flex;justify-content:space-between;gap:.5rem"><strong>#' + esc(pick(o, ['code', 'number', 'id'], '')) + '</strong>' +
    '<span class="small ' + (late ? '' : 'muted') + '"' + (late ? ' style="color:#f0a79c;font-weight:800"' : '') + '>' +
    esc(agoText(orderWhen(o))) + (late ? ' · parado' : '') + '</span></div>' +
    '<div class="meta"><span class="badge">' + esc(orderPlace(o)) + '</span>' +
    '<span class="badge">' + esc(orderCustomer(o).name) + '</span>' +
    (o.demo ? '<span class="badge badge-warn">Demonstração</span>' : '') +
    '<span class="badge ' + (o.paymentStatus === 'pago' || o.paid ? 'badge-ok' : 'badge-warn') + '">' +
      esc(o.paymentLabel || (o.paymentStatus === 'pago' || o.paid ? 'Pago online'
        : o.paymentMethod === 'online' ? 'Aguardando pagamento online' : 'Pagar no balcão')) + '</span></div>' +
    '<ul>' + items.slice(0, 5).map((i) => '<li>' + num(pick(i, ['quantity', 'qty'], 1)) + '× ' +
      esc(pick(i, ['name', 'productName', 'title'], 'Item')) + '</li>').join('') +
      (items.length > 5 ? '<li>+ ' + (items.length - 5) + ' item(ns)…</li>' : '') + '</ul>' +
    (o.notes || o.observation ? '<p class="small note-line">' + icon('note','ico-inline') + ' ' + esc(o.notes || o.observation) + '</p>' : '') +
    '<p class="total">' + money(orderTotal(o)) + '</p>' +
    '<div class="actions">' +
      (next ? '<button class="btn btn-gold btn-sm" data-advance="' + esc(o.id) + '" data-to="' + next[0] + '">→ ' + esc(next[1].split(' /')[0]) + '</button>' : '') +
      (['pendente_pix', 'aguardando_confirmacao_pix'].includes(o.paymentStatus)
        ? '<button class="btn btn-gold btn-sm" data-pix-confirm="' + esc(o.id) + '">Confirmar Pix</button>' +
          '<button class="btn btn-danger btn-sm" data-pix-reject="' + esc(o.id) + '">Recusar Pix</button>' : '') +
      '<button class="btn btn-ghost btn-sm" data-detail="' + esc(o.id) + '">Detalhes</button>' +
      '<button class="btn btn-ghost btn-sm" data-msg="' + esc(o.id) + '">' + icon('message') + 'Mensagem</button>' +
      (status !== 'cancelado' && status !== 'entregue'
        ? '<button class="btn btn-danger btn-sm" data-cancel="' + esc(o.id) + '">Cancelar</button>' : '') +
    '</div></article>';
}
function bindKanban(board, getOrders, reload) {
  const find = (id) => getOrders().find((o) => String(o.id) === String(id));
  const setStatus = async (id, status) => {
    try {
      await api('/api/orders/' + encodeURIComponent(id) + '/status', { method: 'PATCH', body: { status: status } });
      toast('Pedido movido para ' + statusLabel(status) + '.');
      await reload();
    } catch (e) { toast(e.message, true); }
  };
  $$('[data-advance]', board).forEach((b) => b.onclick = () => setStatus(b.dataset.advance, b.dataset.to));
  $$('[data-cancel]', board).forEach((b) => b.onclick = async () => {
    if (await confirmDialog('Cancelar pedido?', 'O cliente verá o pedido como cancelado. Essa ação não pode ser desfeita.', 'Cancelar pedido')) {
      setStatus(b.dataset.cancel, 'cancelado');
    }
  });
  const manualPixAction = async (id, action) => {
    const order = find(id);
    if (action === 'confirm' && !(await confirmDialog('Confirmar recebimento do Pix?',
      'Confira no banco do restaurante se o valor do pedido ' + (order ? order.code : '') + ' caiu. Só confirme depois de ver o dinheiro na conta.', 'Confirmar recebimento'))) return;
    let reason = '';
    if (action === 'reject') {
      reason = prompt('Motivo da recusa do Pix (opcional):') || '';
      if (!(await confirmDialog('Recusar este Pix?', 'O cliente verá que o Pix não foi confirmado e poderá gerar outro ou trocar a forma de pagamento.', 'Recusar Pix'))) return;
    }
    try {
      await api('/api/orders/' + encodeURIComponent(id) + '/manual-pix/' + action,
        { method: 'POST', body: { reason: reason } });
      toast(action === 'confirm' ? 'Pix confirmado. Pedido marcado como pago.' : 'Pix recusado.');
      await reload();
    } catch (e) { toast(e.message, true); }
  };
  $$('[data-pix-confirm]', board).forEach((b) => b.onclick = () => manualPixAction(b.dataset.pixConfirm, 'confirm'));
  $$('[data-pix-reject]', board).forEach((b) => b.onclick = () => manualPixAction(b.dataset.pixReject, 'reject'));
  $$('[data-detail]', board).forEach((b) => b.onclick = () => orderDetailModal(find(b.dataset.detail), reload));
  $$('[data-msg]', board).forEach((b) => b.onclick = () => orderMessageModal(find(b.dataset.msg)));
  $$('.kcard', board).forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', card.dataset.orderId);
      e.dataTransfer.effectAllowed = 'move';
    });
  });
  $$('.kcol', board).forEach((col) => {
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drag-over'); });
    col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('drag-over');
      const id = e.dataTransfer.getData('text/plain');
      const order = find(id);
      if (order && normStatus(order.status) !== col.dataset.status) setStatus(id, col.dataset.status);
    });
  });
}
function orderDetailModal(o, reload) {
  if (!o) return;
  const c = orderCustomer(o);
  const items = orderItems(o);
  openModal(modalHead('Pedido #' + pick(o, ['code', 'number', 'id'], ''), orderPlace(o) + ' · ' + fmtDateTime(orderWhen(o))) +
    '<p><strong>' + esc(c.name) + '</strong>' + (c.phone ? ' · ' + esc(c.phone) : '') + '</p>' +
    '<p style="margin:.4rem 0"><span class="badge">' + esc(statusLabel(o.status)) + '</span> ' +
    (o.demo ? '<span class="badge badge-warn">Demonstração</span> ' : '') +
    '<span class="badge">' + esc(o.paymentLabel || (o.paymentMethod === 'online' ? 'Aguardando pagamento online' : 'Pagar no balcão')) + '</span></p>' +
    '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Item</th><th>Qtd</th><th>Valor</th></tr></thead><tbody>' +
    items.map((i) => {
      const addons = asArray(i, ['addons', 'extras', 'options']);
      return '<tr><td>' + esc(pick(i, ['name', 'productName', 'title'], 'Item')) +
        (addons.length ? '<br><span class="muted small">+ ' + addons.map((a) => esc(typeof a === 'string' ? a : a.name)).join(', ') + '</span>' : '') +
        (i.notes || i.observation ? '<br><span class="small note-line">' + icon('note','ico-inline') + ' ' + esc(i.notes || i.observation) + '</span>' : '') +
        '</td><td>' + num(pick(i, ['quantity', 'qty'], 1)) + '</td><td>' +
        money(orderItemTotal(i)) + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<div class="totals">' +
      (o.subtotalCents != null ? '<div class="row"><span>Subtotal</span><span>' + moneyCents(o.subtotalCents) + '</span></div>' : '') +
      (o.deliveryFeeCents ? '<div class="row"><span>Taxa de entrega</span><span>' + moneyCents(o.deliveryFeeCents) + '</span></div>' : '') +
      (o.discountCents ? '<div class="row"><span>Desconto</span><span>− ' + moneyCents(o.discountCents) + '</span></div>' : '') +
      '<div class="row grand"><span>Total</span><span>' + money(orderTotal(o)) + '</span></div></div>' +
    (o.address ? '<p class="muted note-line">' + icon('pin','ico-inline') + ' ' + esc(typeof o.address === 'string' ? o.address : JSON.stringify(o.address)) + '</p>' : '') +
    (o.notes || o.observation ? '<p class="note-line">' + icon('note','ico-inline') + ' ' + esc(o.notes || o.observation) + '</p>' : '') +
    (o.manualPix ? '<div class="alert alert-info" style="margin-top:1rem"><strong>Pix manual</strong><br>' +
      'Recebedor: ' + esc(o.manualPix.receiverName || '') + ' · Chave: ' + esc(o.manualPix.keyMasked || '') +
      (o.manualPix.bank ? ' · Banco: ' + esc(o.manualPix.bank) : '') + '<br>Txid: <code>' + esc(o.manualPix.txid || '') + '</code>' +
      (o.manualPix.claimedAt ? '<br>Cliente clicou “Já paguei” em ' + esc(fmtDateTime(o.manualPix.claimedAt)) + '.' : '') +
      (o.manualPix.confirmedByName ? '<br>Confirmado por ' + esc(o.manualPix.confirmedByName) + ' em ' + esc(fmtDateTime(o.manualPix.confirmedAt)) + '.' : '') +
      (o.manualPix.rejectedByName ? '<br>Recusado por ' + esc(o.manualPix.rejectedByName) + (o.manualPix.rejectionReason ? ': ' + esc(o.manualPix.rejectionReason) : '') : '') +
      '</div>' : '') +
    '<div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:1.2rem">' +
    (['pendente_pix', 'aguardando_confirmacao_pix'].includes(o.paymentStatus)
      ? '<button class="btn btn-gold" id="detail-pix-confirm">Confirmar recebimento do Pix</button>' +
        '<button class="btn btn-danger" id="detail-pix-reject">Recusar Pix</button>' : '') +
    '<button class="btn btn-gold" id="detail-msg">' + icon('message') + 'Mensagem pronta</button>' +
    '<button class="btn btn-ghost" data-close-modal>Fechar</button></div>', true);
  $('#detail-msg').onclick = () => orderMessageModal(o);
  const pixAction = async (action) => {
    if (action === 'confirm' && !(await confirmDialog('Confirmar recebimento do Pix?',
      'Confira no banco do restaurante se o valor caiu. Só confirme depois de ver o dinheiro na conta.', 'Confirmar recebimento'))) return;
    let reason = '';
    if (action === 'reject') {
      reason = prompt('Motivo da recusa do Pix (opcional):') || '';
      if (!(await confirmDialog('Recusar este Pix?', 'O cliente poderá gerar outro Pix ou trocar a forma de pagamento.', 'Recusar Pix'))) return;
    }
    try {
      await api('/api/orders/' + encodeURIComponent(o.id) + '/manual-pix/' + action,
        { method: 'POST', body: { reason: reason } });
      toast(action === 'confirm' ? 'Pix confirmado. Pedido marcado como pago.' : 'Pix recusado.');
      closeModal();
      if (reload) await reload();
    } catch (e) { toast(e.message, true); }
  };
  const confirmBtn = $('#detail-pix-confirm');
  if (confirmBtn) confirmBtn.onclick = () => pixAction('confirm');
  const rejectBtn = $('#detail-pix-reject');
  if (rejectBtn) rejectBtn.onclick = () => pixAction('reject');
}
function orderMessageModal(o) {
  if (!o) return;
  const status = normStatus(o.status);
  const tpl = messageTemplates()[status] || DEFAULT_TEMPLATES[status] || '';
  const text = fillTemplate(tpl, o);
  const phone = orderCustomer(o).phone;
  const m = openModal(modalHead('Mensagem para o cliente', 'Revise e envie pelo seu WhatsApp — nada é enviado automaticamente.') +
    '<label class="field"><span>Texto (' + esc(statusLabel(status)) + ')</span>' +
    '<textarea id="msg-text" rows="4">' + esc(text) + '</textarea></label>' +
    '<div style="display:flex;gap:.6rem;flex-wrap:wrap">' +
    '<button class="btn btn-ghost" id="msg-copy">Copiar</button>' +
    (phone ? '<a class="btn btn-gold" id="msg-wa" target="_blank" rel="noopener" href="' + esc(waLink(phone, text)) + '">Abrir no WhatsApp</a>'
      : '<span class="muted small">Cliente sem WhatsApp cadastrado neste pedido — copie e envie pelo canal que tiver.</span>') +
    '</div>');
  const ta = $('#msg-text', m);
  $('#msg-copy', m).onclick = () => copyText(ta.value, 'Mensagem copiada!');
  const wa = $('#msg-wa', m);
  if (wa) ta.addEventListener('input', () => { wa.href = waLink(phone, ta.value); });
}

/* ---------- Cardápio (categorias / produtos / promoções) ---------- */
async function tabMenuAdmin(box) {
  let section = 'produtos';
  box.innerHTML = pageHead('Cardápio', 'Categorias, produtos, adicionais e promoções — mudanças valem na hora.') +
    '<div class="tabs" role="tablist">' +
    [['produtos', 'Produtos'], ['categorias', 'Categorias'], ['promocoes', 'Promoções e cupons']]
      .map(([id, label]) => '<button role="tab" data-section="' + id + '" class="' + (id === section ? 'active' : '') + '">' + label + '</button>').join('') +
    '</div><div id="menu-admin-body"></div>';
  const body = $('#menu-admin-body', box);
  const render = async () => {
    $$('[data-section]', box).forEach((b) => b.classList.toggle('active', b.dataset.section === section));
    loading(body);
    try {
      if (section === 'produtos') await adminProducts(body);
      else if (section === 'categorias') await adminCategories(body);
      else await adminPromotions(body);
    } catch (e) {
      body.innerHTML = '<div class="alert alert-error" role="alert">' + esc(e.message) + '</div>';
    }
  };
  $$('[data-section]', box).forEach((b) => b.onclick = () => { section = b.dataset.section; render(); });
  await render();
}
function mediaThumb(url, alt) {
  const u = safeUrl(url, { video: true });
  if (!u) return '<span class="dish-thumb" aria-hidden="true">' + icon('cloche','ico-dish') + '</span>';
  if (isVideoUrl(u)) return '<video class="media" src="' + esc(u) + '" muted playsinline preload="none" style="width:64px;height:64px;flex-basis:64px;border-radius:12px;object-fit:cover"></video>';
  return '<img src="' + esc(u) + '" alt="' + esc(alt || '') + '" style="width:64px;height:64px;border-radius:12px;object-fit:cover" loading="lazy" decoding="async">';
}
async function adminCategories(body) {
  const cats = asArray(await api('/api/categories'), ['categories', 'items', 'data']);
  body.innerHTML = '<div class="toolbar"><span class="grow muted">' + cats.length + ' categoria(s)</span>' +
    '<button class="btn btn-gold" id="new-cat">' + icon('plus') + 'Nova categoria</button></div>' +
    (cats.length ? '<div class="grid grid-3">' + cats.map((c) =>
      '<article class="card"><h3>' + esc(c.name) + '</h3>' +
      (c.description ? '<p class="muted small">' + esc(c.description) + '</p>' : '') +
      '<p style="margin:.6rem 0"><span class="badge ' + (c.active === false ? 'badge-danger' : 'badge-ok') + '">' +
      (c.active === false ? 'Oculta' : 'Visível') + '</span></p>' +
      '<div class="row-actions"><button class="btn btn-ghost btn-sm" data-edit-cat="' + esc(c.id) + '">' + icon('edit') + 'Editar</button>' +
      '<button class="btn btn-danger btn-sm" data-del-cat="' + esc(c.id) + '">' + icon('trash') + 'Excluir</button></div></article>').join('') + '</div>'
      : '<div class="empty">Nenhuma categoria ainda. Crie a primeira (ex.: Entradas, Pratos, Bebidas).</div>');
  const form = (cat) => {
    const m = openModal(modalHead(cat ? 'Editar categoria' : 'Nova categoria') +
      '<div id="cat-error"></div><form id="cat-form">' +
      field('Nome *', '<input name="name" required maxlength="70" value="' + esc(cat ? cat.name : '') + '">') +
      field('Descrição', '<input name="description" maxlength="160" value="' + esc(cat ? (cat.description || '') : '') + '">') +
      field('Ordem', '<input name="sortOrder" type="number" min="0" max="999" value="' + esc(cat ? num(cat.sortOrder) : cats.length) + '">') +
      '<label class="check"><input type="checkbox" name="active" ' + (!cat || cat.active !== false ? 'checked' : '') + '><span>Visível no cardápio</span></label>' +
      '<button class="btn btn-gold btn-block" type="submit">Salvar categoria</button></form>');
    $('#cat-form', m).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = { name: String(fd.get('name')).trim(), description: String(fd.get('description')).trim(),
        sortOrder: num(fd.get('sortOrder')), active: fd.get('active') === 'on' };
      try {
        if (cat) await api('/api/categories/' + encodeURIComponent(cat.id), { method: 'PUT', body: payload });
        else await api('/api/categories', { method: 'POST', body: payload });
        closeModal(); toast('Categoria salva!'); adminCategories(body);
      } catch (err) { showError($('#cat-error', m), err); }
    };
  };
  $('#new-cat').onclick = () => form(null);
  $$('[data-edit-cat]', body).forEach((b) => b.onclick = () => form(cats.find((c) => String(c.id) === b.dataset.editCat)));
  $$('[data-del-cat]', body).forEach((b) => b.onclick = async () => {
    if (await confirmDialog('Excluir categoria?', 'Os produtos dela podem ficar sem categoria. Prefira ocultar se for temporário.', 'Excluir')) {
      try { await api('/api/categories/' + encodeURIComponent(b.dataset.delCat), { method: 'DELETE' }); toast('Categoria excluída.'); adminCategories(body); }
      catch (e) { toast(e.message, true); }
    }
  });
}
function parseAddonsText(text) {
  return String(text || '').split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    const parts = line.split(/[:|]/);
    return { name: (parts[0] || '').trim(), price: num(String(parts[1] || '0').replace(',', '.')) };
  }).filter((a) => a.name);
}
function addonsToText(addons) {
  return asArray({ items: addons }).map((a) =>
    (typeof a === 'string' ? a : a.name) + ': ' + addonPrice(a).toFixed(2).replace('.', ',')).join('\n');
}
async function adminProducts(body) {
  const [productsData, catsData] = await Promise.all([api('/api/products'), api('/api/categories').catch(() => [])]);
  const products = asArray(productsData, ['products', 'items', 'data']);
  const cats = asArray(catsData, ['categories', 'items', 'data']);
  const catName = (id) => { const c = cats.find((x) => String(x.id) === String(id)); return c ? c.name : 'Sem categoria'; };
  body.innerHTML = '<div class="toolbar"><input class="grow" id="prod-search" type="search" placeholder="Buscar produto…" aria-label="Buscar produto">' +
    '<button class="btn btn-gold" id="new-prod">+ Novo produto</button></div><div id="prod-list"></div>';
  const list = $('#prod-list', body);
  const renderList = (filter) => {
    const shown = products.filter((p) => !filter || String(p.name).toLowerCase().includes(filter));
    list.innerHTML = shown.length ? '<div class="grid grid-2">' + shown.slice(0, 80).map((p) => {
      const available = productAvailable(p);
      const stock = pick(p, ['stock', 'inventory'], null);
      return '<article class="card" style="display:flex;gap:1rem">' + mediaThumb(pick(p, ['image', 'photo', 'media', 'video', 'imageUrl'], ''), p.name) +
        '<div style="flex:1;min-width:0"><strong>' + esc(p.name) + '</strong> ' +
        '<span class="badge">' + esc(catName(pick(p, ['categoryId', 'category_id', 'category'], ''))) + '</span>' +
        '<p class="muted small">' + esc(p.description || '') + '</p>' +
        '<p style="color:var(--gold-2);font-weight:800">' + money(productPrice(p)) +
        (productPromoPrice(p) > 0 && productPromoPrice(p) < productBasePrice(p)
          ? ' <span class="muted" style="text-decoration:line-through;font-weight:400">' + money(productBasePrice(p)) + '</span>' : '') + '</p>' +
        '<p class="small"><span class="badge ' + (available ? 'badge-ok' : 'badge-danger') + '">' + (available ? 'Disponível' : 'Indisponível') + '</span>' +
        (stock !== null ? ' <span class="muted">estoque: ' + esc(stock) + '</span>' : '') + '</p>' +
        '<div class="row-actions" style="margin-top:.6rem"><button class="btn btn-ghost btn-sm" data-edit-prod="' + esc(p.id) + '">' + icon('edit') + 'Editar</button>' +
        '<button class="btn btn-ghost btn-sm" data-toggle-prod="' + esc(p.id) + '">' + (available ? 'Pausar' : 'Reativar') + '</button>' +
        '<button class="btn btn-danger btn-sm" data-del-prod="' + esc(p.id) + '">' + icon('trash') + 'Excluir</button></div></div></article>';
    }).join('') + '</div>'
      : '<div class="empty">Nenhum produto encontrado. Cadastre o primeiro prato do cardápio.</div>';
    $$('[data-edit-prod]', list).forEach((b) => b.onclick = () => productForm(products.find((p) => String(p.id) === b.dataset.editProd)));
    $$('[data-toggle-prod]', list).forEach((b) => b.onclick = async () => {
      const p = products.find((x) => String(x.id) === b.dataset.toggleProd);
      try {
        await api('/api/products/' + encodeURIComponent(p.id), { method: 'PUT',
          body: { available: p.available === false } });
        toast('Disponibilidade atualizada.'); adminProducts(body);
      } catch (e) { toast(e.message, true); }
    });
    $$('[data-del-prod]', list).forEach((b) => b.onclick = async () => {
      if (await confirmDialog('Excluir produto?', 'Ele sai do cardápio na hora. Pedidos antigos não são alterados.', 'Excluir')) {
        try { await api('/api/products/' + encodeURIComponent(b.dataset.delProd), { method: 'DELETE' }); toast('Produto excluído.'); adminProducts(body); }
        catch (e) { toast(e.message, true); }
      }
    });
  };
  renderList('');
  $('#prod-search', body).addEventListener('input', debounce((e) => renderList(e.target.value.trim().toLowerCase()), 140));
  const productForm = (p) => {
    const media = p ? pick(p, ['image', 'photo', 'media', 'video', 'imageUrl'], '') : '';
    const m = openModal(modalHead(p ? 'Editar produto' : 'Novo produto') +
      '<div id="prod-error"></div><form id="prod-form">' +
      field('Nome *', '<input name="name" required maxlength="90" value="' + esc(p ? p.name : '') + '">') +
      field('Categoria', '<select name="categoryId"><option value="">Sem categoria</option>' +
        cats.map((c) => '<option value="' + esc(c.id) + '"' +
          (p && String(pick(p, ['categoryId', 'category_id', 'category'], '')) === String(c.id) ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select>') +
      field('Descrição', '<textarea name="description" maxlength="400">' + esc(p ? (p.description || '') : '') + '</textarea>') +
      '<div class="form-row">' +
        field('Preço (R$) *', '<input name="price" type="number" step="0.01" min="0" required value="' + esc(p ? productBasePrice(p).toFixed(2) : '') + '">') +
        field('Preço promocional (R$)', '<input name="promoPrice" type="number" step="0.01" min="0" value="' + esc(p && productPromoPrice(p) ? productPromoPrice(p).toFixed(2) : '') + '">') +
      '</div><div class="form-row">' +
        field('Estoque (vazio = ilimitado)', '<input name="stock" type="number" min="0" value="' + esc(p && p.stock != null ? p.stock : '') + '">') +
        field('Ordem', '<input name="sortOrder" type="number" min="0" value="' + esc(p ? num(p.sortOrder) : products.length) + '">') +
      '</div>' +
      field('Foto ou vídeo (URL)', '<input name="mediaUrl" maxlength="600" placeholder="https://…/foto.jpg ou vídeo .mp4" value="' + esc(/^data:/.test(media) ? '' : media) + '">',
        'Ou envie uma foto abaixo.') +
      field('Enviar foto', '<input name="photoFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif">' +
        '<img class="img-preview" id="prod-preview" alt="Prévia do produto" ' + (safeUrl(media) && !isVideoUrl(media) ? 'src="' + esc(safeUrl(media)) + '"' : 'hidden') + '>') +
      field('Adicionais (um por linha: nome: preço)', '<textarea name="addons" placeholder="Queijo extra: 6,00&#10;Bacon: 8,00">' +
        esc(p ? addonsToText(productAddons(p)) : '') + '</textarea>') +
      '<label class="check"><input type="checkbox" name="available" ' + (!p || p.available !== false ? 'checked' : '') + '><span>Disponível para pedidos</span></label>' +
      '<label class="check"><input type="checkbox" name="featured" ' + (p && p.featured ? 'checked' : '') + '><span>Destaque no cardápio/site</span></label>' +
      '<button class="btn btn-gold btn-block" type="submit">Salvar produto</button></form>', true);
    const form = $('#prod-form', m);
    bindImageInput(form.photoFile, $('#prod-preview', m), 1000);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const mediaUrl = String(fd.get('mediaUrl') || '').trim();
      if (mediaUrl && !safeUrl(mediaUrl, { video: true })) {
        showError($('#prod-error', m), new ApiError(400, 'validation', 'A URL da foto/vídeo não é válida. Use um link https:// de imagem ou vídeo.'));
        return;
      }
      const payload = {
        name: String(fd.get('name')).trim(),
        categoryId: String(fd.get('categoryId') || '') || null,
        description: String(fd.get('description') || '').trim(),
        price: num(String(fd.get('price')).replace(',', '.')),
        promoPrice: fd.get('promoPrice') ? num(String(fd.get('promoPrice')).replace(',', '.')) : null,
        stock: fd.get('stock') === '' ? null : num(fd.get('stock')),
        sortOrder: num(fd.get('sortOrder')),
        image: form.photoFile.dataset.value || mediaUrl || (p ? media : ''),
        media: form.photoFile.dataset.value || mediaUrl || (p ? media : ''),
        addons: parseAddonsText(fd.get('addons')),
        available: fd.get('available') === 'on',
        featured: fd.get('featured') === 'on'
      };
      try {
        if (p) await api('/api/products/' + encodeURIComponent(p.id), { method: 'PUT', body: payload });
        else await api('/api/products', { method: 'POST', body: payload });
        closeModal(); toast('Produto salvo!'); adminProducts(body);
      } catch (err) { showError($('#prod-error', m), err); }
    };
  };
  $('#new-prod').onclick = () => productForm(null);
}
async function adminPromotions(body) {
  const promos = asArray(await api('/api/promotions'), ['promotions', 'items', 'data']);
  body.innerHTML = '<div class="toolbar"><span class="grow muted">Cupons e promoções que o cliente usa no cardápio.</span>' +
    '<button class="btn btn-gold" id="new-promo">' + icon('plus') + 'Nova promoção</button></div>' +
    (promos.length ? '<div class="grid grid-3">' + promos.map((p) =>
      '<article class="card"><span class="badge">' + esc(pick(p, ['code', 'coupon'], 'PROMO')) + '</span>' +
      '<h3 style="margin:.5rem 0">' + esc(pick(p, ['name', 'title', 'description'], 'Promoção')) + '</h3>' +
      '<p class="muted small">' + esc(promoSummary(p)) + '</p>' +
      '<p class="small muted">' + (p.startsAt || p.endsAt ? fmtDate(p.startsAt) + ' → ' + fmtDate(p.endsAt) : 'Sem período definido') + '</p>' +
      '<p style="margin:.5rem 0"><span class="badge ' + (p.active === false ? 'badge-danger' : 'badge-ok') + '">' + (p.active === false ? 'Inativa' : 'Ativa') + '</span></p>' +
      '<div class="row-actions"><button class="btn btn-ghost btn-sm" data-edit-promo="' + esc(p.id) + '">' + icon('edit') + 'Editar</button>' +
      '<button class="btn btn-danger btn-sm" data-del-promo="' + esc(p.id) + '">' + icon('trash') + 'Excluir</button></div></article>').join('') + '</div>'
      : '<div class="empty">Nenhuma promoção ainda. Crie um cupom de retorno, por exemplo VOLTE10.</div>');
  const form = (p) => {
    const m = openModal(modalHead(p ? 'Editar promoção' : 'Nova promoção / cupom') +
      '<div id="promo-error"></div><form id="promo-form">' +
      '<div class="form-row">' +
        field('Código do cupom *', '<input name="code" required maxlength="30" value="' + esc(p ? pick(p, ['code', 'coupon'], '') : '') + '" placeholder="VOLTE10">') +
        field('Nome', '<input name="name" maxlength="80" value="' + esc(p ? (p.name || '') : '') + '">') +
      '</div><div class="form-row">' +
        field('Tipo', '<select name="type"><option value="percent"' + (p && p.type === 'percent' ? ' selected' : '') + '>Percentual (%)</option>' +
          '<option value="fixed"' + (p && p.type === 'fixed' ? ' selected' : '') + '>Valor fixo (R$)</option>' +
          '<option value="free_delivery"' + (p && p.type === 'free_delivery' ? ' selected' : '') + '>Entrega grátis</option></select>') +
        field('Valor', '<input name="value" type="number" step="0.01" min="0" value="' + esc(p ? num(pick(p, ['value', 'discount', 'amount'], 0)) : '') + '">') +
      '</div><div class="form-row">' +
        field('Pedido mínimo (R$)', '<input name="minOrder" type="number" step="0.01" min="0" value="' + esc(p ? num(p.minOrder) : 0) + '">') +
        field('Limite de usos', '<input name="usageLimit" type="number" min="0" value="' + esc(p && p.usageLimit ? p.usageLimit : '') + '">') +
      '</div><div class="form-row">' +
        field('Começa em', '<input name="startsAt" type="date" value="' + esc(p && p.startsAt ? String(p.startsAt).slice(0, 10) : '') + '">') +
        field('Termina em', '<input name="endsAt" type="date" value="' + esc(p && p.endsAt ? String(p.endsAt).slice(0, 10) : '') + '">') +
      '</div>' +
      '<label class="check"><input type="checkbox" name="active" ' + (!p || p.active !== false ? 'checked' : '') + '><span>Ativa</span></label>' +
      '<button class="btn btn-gold btn-block" type="submit">Salvar promoção</button></form>');
    $('#promo-form', m).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        code: String(fd.get('code')).trim().toUpperCase(), name: String(fd.get('name')).trim(),
        type: String(fd.get('type')), value: num(fd.get('value')), minOrder: num(fd.get('minOrder')),
        usageLimit: fd.get('usageLimit') ? num(fd.get('usageLimit')) : null,
        startsAt: fd.get('startsAt') || null, endsAt: fd.get('endsAt') || null,
        active: fd.get('active') === 'on'
      };
      try {
        if (p) await api('/api/promotions/' + encodeURIComponent(p.id), { method: 'PUT', body: payload });
        else await api('/api/promotions', { method: 'POST', body: payload });
        closeModal(); toast('Promoção salva!'); adminPromotions(body);
      } catch (err) { showError($('#promo-error', m), err); }
    };
  };
  $('#new-promo').onclick = () => form(null);
  $$('[data-edit-promo]', body).forEach((b) => b.onclick = () => form(promos.find((p) => String(p.id) === b.dataset.editPromo)));
  $$('[data-del-promo]', body).forEach((b) => b.onclick = async () => {
    if (await confirmDialog('Excluir promoção?', 'O cupom para de funcionar imediatamente.', 'Excluir')) {
      try { await api('/api/promotions/' + encodeURIComponent(b.dataset.delPromo), { method: 'DELETE' }); toast('Promoção excluída.'); adminPromotions(body); }
      catch (e) { toast(e.message, true); }
    }
  });
}
function promoSummary(p) {
  const v = num(pick(p, ['value', 'discount', 'amount'], 0));
  if (p.type === 'free_delivery') return 'Entrega grátis';
  if (p.type === 'fixed') return money(v / 100) + ' de desconto';
  return v + '% de desconto';
}

/* ---------- Mesas & QR Code ----------
   QR sem CDN: tenta carregar /vendor/qrcode.js (servido pelo backend a partir
   de node_modules, ex.: qrcode-generator). Se window.qrcode existir, desenha
   no canvas e permite baixar PNG. Sem a biblioteca, mostra o link da mesa
   copiável e o cartão para imprimir com o link — nunca quebra a tela. */
let qrLibPromise = null;
function loadQrLib() {
  if (window.qrcode || window.QRCode) return Promise.resolve(true);
  if (!qrLibPromise) {
    qrLibPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = '/vendor/qrcode.js';
      s.onload = () => resolve(!!(window.qrcode || window.QRCode));
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
      setTimeout(() => resolve(!!(window.qrcode || window.QRCode)), 4000);
    });
  }
  return qrLibPromise;
}
function drawQr(canvas, text) {
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#111111';
  if (typeof window.qrcode === 'function') {
    // qrcode-generator: qrcode(typeNumber, errorLevel); 0 = automático em versões novas
    let qr = null;
    for (const type of [0, 8, 10, 12, 15, 20, 25, 30, 40]) {
      try { qr = window.qrcode(type, 'M'); qr.addData(text); qr.make(); break; }
      catch (e) { qr = null; }
    }
    if (!qr) return false;
    const count = qr.getModuleCount();
    const quiet = 2, cell = size / (count + quiet * 2);
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, Math.ceil(cell), Math.ceil(cell));
    }
    return true;
  }
  if (window.QRCode && typeof window.QRCode.toCanvas === 'function') {
    window.QRCode.toCanvas(canvas, text, { width: size, margin: 2 });
    return true;
  }
  return false;
}
async function tabTables(box) {
  loading(box);
  const rest = Object.assign({}, meRestaurant(), session.settings || {});
  const slug = rest.slug || '';
  let tables = [];
  try { tables = asArray(await api('/api/tables'), ['tables', 'items', 'data']); }
  catch (e) { box.innerHTML = '<div class="alert alert-error" role="alert">' + esc(e.message) + '</div>'; return; }
  const hasQr = await loadQrLib();
  const tableLink = (t) => location.origin + '/cardapio/' + slug + '?mesa=' +
    encodeURIComponent(pick(t, ['code', 'number', 'name', 'id'], ''));
  box.innerHTML = pageHead('Mesas & QR Code', 'Cada mesa tem seu QR: o pedido já chega identificado.',
      '<button class="btn btn-ghost no-print" onclick="window.print()">' + icon('printer') + 'Imprimir cartões</button>' +
      '<button class="btn btn-gold no-print" id="new-table">' + icon('plus') + 'Nova mesa</button>') +
    (!slug ? '<div class="alert alert-error">Defina o endereço (slug) do restaurante em Ajustes para gerar os links das mesas.</div>' : '') +
    (!hasQr && !tables.some((t) => t.qrSvg) ? '<div class="alert alert-info no-print">A biblioteca de QR Code (<code>/vendor/qrcode.js</code>) não foi encontrada neste servidor. ' +
      'Você ainda pode copiar o link de cada mesa e imprimir o cartão com o link. Quando o backend servir a biblioteca, os QR Codes aparecem aqui automaticamente.</div>' : '') +
    (tables.length ? '<div class="grid grid-3">' + tables.map((t) => {
      const label = pick(t, ['name', 'number', 'id'], 'Mesa');
      return '<article class="card qr-card"><h3>' + esc(String(label).match(/mesa/i) ? label : 'Mesa ' + label) + '</h3>' +
        '<p class="muted small">Escaneie para ver o cardápio e pedir</p>' +
        (t.qrSvg ? '<div class="qr-box qr-svg" role="img" aria-label="QR Code da ' + esc(label) + '">' + t.qrSvg + '</div>'
               : hasQr ? '<div class="qr-box"><canvas width="392" height="392" data-qr="' + esc(tableLink(t)) + '" role="img" aria-label="QR Code da ' + esc(label) + '"></canvas></div>'
               : '<div class="qr-fallback">' + esc(tableLink(t)) + '</div>') +
        '<p class="small muted" style="word-break:break-all">' + esc(tableLink(t)) + '</p>' +
        '<div class="row-actions no-print" style="justify-content:center;margin-top:.8rem">' +
          '<button class="btn btn-ghost btn-sm" data-copy="' + esc(tableLink(t)) + '">Copiar link</button>' +
          ((hasQr || t.qrSvg) ? '<button class="btn btn-ghost btn-sm" data-download-qr="' + esc(label) + '">Baixar PNG</button>' : '') +
          '<button class="btn btn-ghost btn-sm" data-edit-table="' + esc(t.id) + '">' + icon('edit') + 'Editar</button>' +
          '<button class="btn btn-danger btn-sm" data-del-table="' + esc(t.id) + '">' + icon('trash') + 'Excluir</button>' +
        '</div></article>';
    }).join('') + '</div>'
      : '<div class="empty">Nenhuma mesa cadastrada. Crie as mesas do salão para gerar os QR Codes.</div>');
  $$('canvas[data-qr]', box).forEach((canvas) => {
    if (!drawQr(canvas, canvas.dataset.qr)) {
      canvas.parentElement.outerHTML = '<div class="qr-fallback">' + esc(canvas.dataset.qr) + '</div>';
    }
  });
  bindCopyButtons(box);
  $$('[data-download-qr]', box).forEach((b) => b.onclick = () => {
    const card = b.closest('.qr-card');
    const canvas = $('canvas[data-qr]', card);
    const finish = (href) => { const a = document.createElement('a'); a.href = href; a.download = 'qr-' + slugify(b.dataset.downloadQr) + '.png'; a.click(); };
    if (canvas) { finish(canvas.toDataURL('image/png')); return; }
    const svg = $('svg', card);
    if (!svg) return;
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = 784; c.height = 784; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0,0,784,784); x.drawImage(img, 0, 0, 784, 784); finish(c.toDataURL('image/png')); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  });
  const form = (t) => {
    const m = openModal(modalHead(t ? 'Editar mesa' : 'Nova mesa') +
      '<div id="table-error"></div><form id="table-form">' +
      '<div class="form-row">' +
        field('Número / nome *', '<input name="name" required maxlength="40" value="' + esc(t ? pick(t, ['name', 'number'], '') : '') + '" placeholder="07 ou Varanda 2">') +
        field('Lugares', '<input name="seats" type="number" min="1" max="50" value="' + esc(t ? num(t.seats, 4) : 4) + '">') +
      '</div>' +
      '<label class="check"><input type="checkbox" name="active" ' + (!t || t.active !== false ? 'checked' : '') + '><span>Mesa ativa</span></label>' +
      '<button class="btn btn-gold btn-block" type="submit">Salvar mesa</button></form>');
    $('#table-form', m).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const name = String(fd.get('name')).trim();
      const payload = { name: name, number: name, seats: num(fd.get('seats'), 4), active: fd.get('active') === 'on' };
      try {
        if (t) await api('/api/tables/' + encodeURIComponent(t.id), { method: 'PUT', body: payload });
        else await api('/api/tables', { method: 'POST', body: payload });
        closeModal(); toast('Mesa salva!'); tabTables(box);
      } catch (err) { showError($('#table-error', m), err); }
    };
  };
  $('#new-table').onclick = () => form(null);
  $$('[data-edit-table]', box).forEach((b) => b.onclick = () => form(tables.find((t) => String(t.id) === b.dataset.editTable)));
  $$('[data-del-table]', box).forEach((b) => b.onclick = async () => {
    if (await confirmDialog('Excluir mesa?', 'O QR Code dela para de identificar pedidos.', 'Excluir')) {
      try { await api('/api/tables/' + encodeURIComponent(b.dataset.delTable), { method: 'DELETE' }); toast('Mesa excluída.'); tabTables(box); }
      catch (e) { toast(e.message, true); }
    }
  });
}

/* ---------- Financeiro ---------- */
async function tabFinance(box) {
  loading(box);
  let fin = {};
  try { fin = await api('/api/finance') || {}; }
  catch (e) { box.innerHTML = '<div class="alert alert-error" role="alert">' + esc(e.message) + '</div>'; return; }
  const entries = asArray(fin, ['entries', 'items', 'transactions', 'data']);
  const byMethod = fin.revenueByMethod || fin.byPaymentMethod || fin.byMethod || fin.paymentMethods || {};
  const income = num(pick(fin, ['income', 'revenue', 'totalIncome', 'entradas'], entries.filter((x) => x.type !== 'expense' && x.type !== 'despesa').reduce((s, x) => s + num(x.amount), 0)));
  const expense = num(pick(fin, ['expense', 'expenses', 'totalExpense', 'saidas'], entries.filter((x) => x.type === 'expense' || x.type === 'despesa').reduce((s, x) => s + num(x.amount), 0)));
  const methodRows = Array.isArray(byMethod)
    ? byMethod.map((m) => [pick(m, ['method', 'name', 'label'], 'Outro'), num(pick(m, ['total', 'amount', 'value'], 0))])
    : Object.entries(byMethod).map(([k, v]) => [k, num(typeof v === 'object' ? pick(v, ['total', 'amount'], 0) : v)]);
  const methodLabel = (m) => ({ pix: 'Pix', card: 'Cartão', credit_card: 'Cartão de crédito', debit_card: 'Cartão de débito',
    cash: 'Dinheiro', dinheiro: 'Dinheiro', online: 'Online (InfinitePay)', pix_manual: 'Pix manual', outro: 'Outro', other: 'Outro' })[String(m).toLowerCase()] || m;
  box.innerHTML = pageHead('Financeiro', 'Receitas, contas e fechamento do período.',
      '<a class="btn btn-ghost" href="/api/finance/export.csv" download>' + icon('download') + 'Exportar CSV</a>' +
      '<button class="btn btn-gold" id="new-entry">+ Lançamento</button>') +
    '<div class="grid grid-3">' +
      kpi('Receitas', money(income), 'no período') +
      kpi('Despesas', money(expense), 'contas e custos lançados') +
      kpi('Saldo', money(income - expense), income - expense >= 0 ? 'positivo' : 'atenção: negativo') +
    '</div>' +
    '<section class="card" style="margin-top:1.1rem"><h3>Receitas por forma de pagamento</h3>' +
      (methodRows.length ? methodRows.map(([m, v]) =>
        '<div class="bar-row"><span>' + esc(methodLabel(m)) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="display:block;width:' +
        Math.round(v / Math.max(1, ...methodRows.map((r) => r[1])) * 100) + '%"></span></span>' +
        '<strong>' + money(v) + '</strong></div>').join('')
        : '<p class="muted" style="margin-top:.6rem">Sem receitas registradas no período.</p>') +
    '</section>' +
    '<section class="card" style="margin-top:1.1rem"><h3>Lançamentos e contas</h3>' +
      (entries.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Tipo</th><th>Valor</th><th></th></tr></thead><tbody>' +
        entries.slice(-100).map((x) => {
          const isExpense = x.type === 'expense' || x.type === 'despesa';
          return '<tr><td>' + fmtDate(pick(x, ['date', 'createdAt', 'dueDate'], null)) + '</td><td>' +
            esc(pick(x, ['description', 'name', 'title'], '—')) + '</td><td>' + esc(x.category || '—') + '</td>' +
            '<td><span class="badge ' + (isExpense ? 'badge-danger' : 'badge-ok') + '">' + (isExpense ? 'Despesa' : 'Receita') + '</span></td>' +
            '<td>' + (isExpense ? '− ' : '+ ') + money(x.amount) + '</td>' +
            '<td><div class="row-actions"><button class="btn btn-ghost btn-sm" data-edit-entry="' + esc(x.id) + '">' + icon('edit') + 'Editar</button>' +
            '<button class="btn btn-danger btn-sm" data-del-entry="' + esc(x.id) + '">' + icon('trash') + 'Excluir</button></div></td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<p class="muted" style="margin-top:.6rem">Nenhum lançamento manual. As vendas dos pedidos entram aqui conforme o backend registra.</p>') +
    '</section>';
  const form = (entry) => {
    const m = openModal(modalHead(entry ? 'Editar lançamento' : 'Novo lançamento') +
      '<div id="entry-error"></div><form id="entry-form">' +
      '<div class="form-row">' +
        field('Tipo', '<select name="type"><option value="income"' + (entry && entry.type === 'income' ? ' selected' : '') + '>Receita</option>' +
          '<option value="expense"' + (entry && (entry.type === 'expense' || entry.type === 'despesa') ? ' selected' : '') + '>Despesa / conta</option></select>') +
        field('Valor (R$) *', '<input name="amount" type="number" step="0.01" min="0" required value="' + esc(entry ? num(entry.amount) : '') + '">') +
      '</div>' +
      field('Descrição *', '<input name="description" required maxlength="120" value="' + esc(entry ? pick(entry, ['description', 'name'], '') : '') + '" placeholder="Ex.: Aluguel, fornecedor de bebidas…">') +
      '<div class="form-row">' +
        field('Categoria', '<input name="category" maxlength="60" value="' + esc(entry ? (entry.category || '') : '') + '">') +
        field('Data / vencimento', '<input name="date" type="date" value="' + esc(entry && (entry.date || entry.dueDate) ? String(entry.date || entry.dueDate).slice(0, 10) : new Date().toISOString().slice(0, 10)) + '">') +
      '</div>' +
      '<button class="btn btn-gold btn-block" type="submit">Salvar lançamento</button></form>');
    $('#entry-form', m).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = { type: String(fd.get('type')), amount: num(fd.get('amount')),
        description: String(fd.get('description')).trim(), category: String(fd.get('category')).trim(),
        date: fd.get('date') || null, dueDate: fd.get('date') || null };
      try {
        if (entry) await api('/api/finance/entries/' + encodeURIComponent(entry.id), { method: 'PUT', body: payload });
        else await api('/api/finance/entries', { method: 'POST', body: payload });
        closeModal(); toast('Lançamento salvo!'); tabFinance(box);
      } catch (err) { showError($('#entry-error', m), err); }
    };
  };
  $('#new-entry').onclick = () => form(null);
  $$('[data-edit-entry]', box).forEach((b) => b.onclick = () => form(entries.find((x) => String(x.id) === b.dataset.editEntry)));
  $$('[data-del-entry]', box).forEach((b) => b.onclick = async () => {
    if (await confirmDialog('Excluir lançamento?', 'Ele sai do fechamento do período.', 'Excluir')) {
      try { await api('/api/finance/entries/' + encodeURIComponent(b.dataset.delEntry), { method: 'DELETE' }); toast('Lançamento excluído.'); tabFinance(box); }
      catch (e) { toast(e.message, true); }
    }
  });
}

/* ---------- Mensagens / automações ---------- */
async function tabMessages(box) {
  const templates = messageTemplates();
  const rest = Object.assign({}, meRestaurant(), session.settings || {});
  const extras = {
    retorno: pick(session.settings || {}, ['returnCouponTemplate'], 'Olá, {cliente}! Sentimos sua falta no {restaurante}. Use o cupom VOLTE10 e ganhe 10% no próximo pedido. 🍽️'),
    aniversario: pick(session.settings || {}, ['birthdayTemplate'], 'Feliz aniversário, {cliente}! 🎂 Para comemorar, você tem uma sobremesa por nossa conta no {restaurante} esta semana.'),
    parado: 'Olá, {cliente}! Seu pedido #{pedido} está demorando mais que o normal e já estamos cuidando dele. Obrigado pela paciência! 🙏'
  };
  box.innerHTML = pageHead('Mensagens e automações', 'Textos prontos com prévia. Você revisa e envia pelo seu WhatsApp — nada sai automaticamente.') +
    '<section class="card"><h3>Mensagens por status do pedido</h3><p class="muted small" style="margin:.4rem 0 1rem">Use {cliente}, {pedido}, {total}, {restaurante} e {mesa} — trocamos pelos dados reais.</p>' +
    '<form id="templates-form">' +
    ORDER_STATUSES.map(([status, label]) =>
      field(label, '<textarea name="tpl-' + status + '" rows="2" maxlength="500">' + esc(templates[status] || '') + '</textarea>')).join('') +
    '<h3 style="margin:1.2rem 0 .8rem">Cliente que volta</h3>' +
    field('Cupom de retorno', '<textarea name="tpl-retorno" rows="2" maxlength="500">' + esc(extras.retorno) + '</textarea>') +
    field('Aniversário', '<textarea name="tpl-aniversario" rows="2" maxlength="500">' + esc(extras.aniversario) + '</textarea>') +
    field('Alerta de pedido parado', '<textarea name="tpl-parado" rows="2" maxlength="500">' + esc(extras.parado) + '</textarea>') +
    '<div id="tpl-error"></div><button class="btn btn-gold" type="submit">Salvar mensagens</button></form></section>' +
    '<section class="card" style="margin-top:1.1rem"><h3>Enviar agora (prévia)</h3>' +
    '<p class="muted small" style="margin:.4rem 0 1rem">Escolha um pedido recente para montar a mensagem com os dados dele.</p>' +
    '<div class="toolbar"><select id="msg-order" class="grow" aria-label="Pedido"><option value="">Carregando pedidos…</option></select>' +
    '<select id="msg-kind" aria-label="Tipo de mensagem">' +
      ORDER_STATUSES.map(([s, l]) => '<option value="' + s + '">' + esc(l) + '</option>').join('') +
      '<option value="retorno">Cupom de retorno</option><option value="aniversario">Aniversário</option>' +
      '<option value="parado">Pedido parado</option></select></div>' +
    '<label class="field"><span>Prévia</span><textarea id="msg-preview" rows="3"></textarea></label>' +
    '<div style="display:flex;gap:.6rem;flex-wrap:wrap"><button class="btn btn-ghost" id="msg-copy">Copiar</button>' +
    '<a class="btn btn-gold" id="msg-wa" target="_blank" rel="noopener" href="#">Abrir no WhatsApp</a></div>' +
    '<div id="msg-history" style="margin-top:1.2rem"></div></section>';
  let orders = [];
  try { orders = asArray(await api('/api/orders?limit=50'), ['orders', 'items', 'data']); } catch (e) { orders = []; }
  const orderSel = $('#msg-order', box);
  orderSel.innerHTML = orders.length
    ? orders.slice(0, 50).map((o) => '<option value="' + esc(o.id) + '">#' + esc(pick(o, ['code', 'number', 'id'], '')) +
        ' · ' + esc(orderCustomer(o).name) + ' · ' + esc(orderPlace(o)) + ' · ' + money(orderTotal(o)) + '</option>').join('')
    : '<option value="">Nenhum pedido ainda</option>';
  const preview = () => {
    const order = orders.find((o) => String(o.id) === orderSel.value) || { customerName: 'cliente', code: '—', total: 0 };
    const kind = $('#msg-kind', box).value;
    const tpl = kind in extras ? extras[kind] : (messageTemplates()[kind] || '');
    const text = fillTemplate(tpl, order);
    $('#msg-preview', box).value = text;
    const phone = orderCustomer(order).phone;
    const wa = $('#msg-wa', box);
    wa.href = phone ? waLink(phone, text) : '#';
    wa.classList.toggle('btn-ghost', !phone);
    wa.textContent = phone ? 'Abrir no WhatsApp' : 'Cliente sem WhatsApp no pedido';
    loadHistory(orderSel.value);
  };
  const loadHistory = async (orderId) => {
    const hist = $('#msg-history', box);
    if (!orderId) { hist.innerHTML = ''; return; }
    try {
      const msgs = asArray(await api('/api/messages?orderId=' + encodeURIComponent(orderId)), ['messages', 'items', 'data']);
      hist.innerHTML = msgs.length ? '<h4>Histórico deste pedido</h4>' + msgs.map((m) =>
        '<p class="muted small" style="margin-top:.4rem">' + fmtDateTime(pick(m, ['createdAt', 'date'], null)) + ' — ' +
        esc(pick(m, ['text', 'message', 'body'], '')) + '</p>').join('') : '';
    } catch (e) { hist.innerHTML = ''; }
  };
  orderSel.onchange = preview;
  $('#msg-kind', box).onchange = preview;
  $('#msg-copy', box).onclick = () => copyText($('#msg-preview', box).value, 'Mensagem copiada!');
  preview();
  $('#templates-form', box).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const next = {};
    ORDER_STATUSES.forEach(([s]) => { next[s] = String(fd.get('tpl-' + s) || '').trim(); });
    try {
      session.settings = await api('/api/settings', { method: 'PUT', body: {
        templates: next,
        returnCouponTemplate: String(fd.get('tpl-retorno') || '').trim(),
        birthdayTemplate: String(fd.get('tpl-aniversario') || '').trim()
      } }) || session.settings;
      if (session.settings) session.settings.templates = next;
      toast('Mensagens salvas!');
      preview();
    } catch (err) { showError($('#tpl-error', box), err); }
  };
  void rest;
}

/* ---------- Clientes (derivados dos pedidos) ---------- */
async function tabCustomers(box) {
  loading(box);
  let orders = [];
  try { orders = asArray(await api('/api/orders?limit=500'), ['orders', 'items', 'data']); }
  catch (e) { box.innerHTML = '<div class="alert alert-error" role="alert">' + esc(e.message) + '</div>'; return; }
  const map = new Map();
  orders.forEach((o) => {
    const c = orderCustomer(o);
    const key = onlyDigits(c.phone) || c.email || c.name;
    if (!map.has(key)) map.set(key, { name: c.name, phone: c.phone, email: c.email, orders: 0, spent: 0, last: null });
    const row = map.get(key);
    row.orders += 1;
    if (normStatus(o.status) !== 'cancelado') row.spent += orderTotal(o);
    const when = orderWhen(o);
    if (when && (!row.last || new Date(when) > new Date(row.last))) row.last = when;
  });
  const customers = Array.from(map.values()).sort((a, b) => b.spent - a.spent);
  box.innerHTML = pageHead('Clientes', 'Quem já pediu, quanto gastou e quando voltou.') +
    (customers.length ? '<section class="card"><div class="tbl-wrap"><table class="tbl">' +
      '<thead><tr><th>Cliente</th><th>Contato</th><th>Pedidos</th><th>Total gasto</th><th>Último pedido</th><th></th></tr></thead><tbody>' +
      customers.slice(0, 100).map((c) => '<tr><td><strong>' + esc(c.name) + '</strong></td><td>' + esc(c.phone || c.email || '—') + '</td>' +
        '<td>' + c.orders + '</td><td>' + money(c.spent) + '</td><td>' + fmtDate(c.last) + '</td>' +
        '<td>' + (c.phone ? '<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="' +
          esc(waLink(c.phone, 'Olá, ' + c.name + '! Aqui é do restaurante. Temos novidades no cardápio para você. 🍽️')) + '">WhatsApp</a>' : '') +
        '</td></tr>').join('') + '</tbody></table></div></section>'
      : '<div class="empty">Ainda sem clientes. Eles aparecem aqui conforme os pedidos entram pelo cardápio.</div>');
}

/* ---------- Agente (Enterprise) ---------- */
async function tabAgent(box) {
  box.innerHTML = pageHead('Agente no WhatsApp', 'Atendimento com dados reais, link do cardápio/pedido e perguntas registradas para a equipe.');
  if (!hasFeature('whatsappAgent')) {
    box.innerHTML += upsellHtml('Atenda clientes no WhatsApp com o agente');
    return;
  }
  const rest = meRestaurant();
  const ent = (rest.settings && rest.settings.enterprise) || {};
  const wa = ent.whatsappAgent || {};
  const domain = ent.customDomain || {};
  const seo = ent.seo || {};
  const statusLabel = (v) => ({ pendente: 'Pendente', pendente_conexao: 'Pendente de conexão',
    em_implantacao: 'Em implantação', conectado: 'Conectado', ativo: 'Ativo', pausado: 'Pausado' })[v] || v || 'Pendente';
  box.innerHTML += '<section class="card card-gold"><h3>Implantação Enterprise</h3>' +
    '<div class="grid grid-3" style="margin-top:1rem">' +
      '<div><p class="eyebrow">Agente no WhatsApp</p><p><strong>' + esc(statusLabel(wa.status)) + '</strong></p>' +
      '<p class="muted small">' + esc(wa.phone || rest.whatsapp || 'Número ainda não configurado') + '</p></div>' +
      '<div><p class="eyebrow">Domínio próprio</p><p><strong>' + esc(domain.domain || 'Ainda não definido') + '</strong></p>' +
      '<p class="muted small">' + esc(statusLabel(domain.status)) + '</p></div>' +
      '<div><p class="eyebrow">SEO no Google</p><p><strong>' + esc(statusLabel(seo.status)) + '</strong></p>' +
      '<p class="muted small">' + esc([seo.city, seo.keywords].filter(Boolean).join(' · ') || 'Cidade e palavras-chave em Ajustes') + '</p></div>' +
    '</div><p class="muted small" style="margin-top:1rem">O agente responde com pratos, preços, horários e entrega cadastrados e envia o link do cardápio para o cliente finalizar o pedido. ' +
    'O envio automático oficial depende da conexão do número/provedor na implantação; enquanto isso, as conversas e perguntas sem resposta ficam registradas aqui.</p></section>' +
    '<section class="card" style="margin-top:1.1rem"><h3>Testar o agente</h3>' +
    '<form id="agent-test" style="display:flex;gap:.6rem;margin-top:.8rem;flex-wrap:wrap">' +
    '<input name="message" maxlength="500" placeholder="Ex.: quanto custa o prato destaque? vocês fazem delivery?" aria-label="Mensagem de teste" style="flex:1;min-width:240px">' +
    '<button class="btn btn-gold" type="submit">Perguntar</button></form>' +
    '<div id="agent-test-result" style="margin-top:.8rem"></div></section>' +
    '<h3 style="margin:1.4rem 0 .8rem">Conversas e perguntas</h3>';
  const body = document.createElement('div');
  body.innerHTML = '<div class="spinner" role="status" aria-label="Carregando conversas"></div>';
  box.appendChild(body);
  const testForm = $('#agent-test', box);
  if (testForm) testForm.onsubmit = async (e) => {
    e.preventDefault();
    const message = String(new FormData(testForm).get('message') || '').trim();
    if (!message) return;
    const result = $('#agent-test-result', box);
    result.innerHTML = '<p class="muted">Perguntando…</p>';
    try {
      const data = await api('/api/public/' + encodeURIComponent(rest.slug) + '/whatsapp-agent',
        { method: 'POST', body: { message: message, channel: 'whatsapp' } });
      result.innerHTML = '<div class="alert alert-info" role="status">' + esc(data.answer || '') + '</div>';
      setTimeout(() => { if (currentTab() === 'agente') tabAgent(box); }, 900);
    } catch (err) { result.innerHTML = '<div class="alert alert-error" role="alert">' + esc(err.message) + '</div>'; }
  };
  try {
    const data = await api('/api/agent/questions');
    const questions = asArray(data, ['questions', 'items', 'data']);
    const conversations = asArray(data, ['conversations']);
    const convHtml = conversations.length
      ? '<div class="grid grid-2" style="margin-bottom:1.1rem">' + conversations.slice(0, 12).map((c) =>
          '<article class="card"><p><span class="badge">' + esc(c.channel === 'whatsapp' ? 'WhatsApp' : 'Cardápio') + '</span> ' +
          (c.demo ? '<span class="badge badge-warn">Demonstração</span>' : '') + '</p>' +
          '<p style="margin-top:.5rem"><strong>' + esc(c.message || '') + '</strong></p>' +
          '<p class="muted" style="margin-top:.4rem">' + esc(c.answer || '') + '</p>' +
          '<p class="muted small" style="margin-top:.5rem">' + fmtDateTime(c.createdAt) + '</p></article>').join('') + '</div>'
      : '';
    body.innerHTML = convHtml + (questions.length
      ? '<div class="grid grid-2">' + questions.map((q) =>
          '<article class="card"><p><strong>' + esc(pick(q, ['question', 'message', 'text'], '')) + '</strong></p>' +
          (pick(q, ['answer', 'reply', 'response'], null)
            ? '<p class="muted note-line" style="margin-top:.5rem">' + icon('agent','ico-inline') + ' ' + esc(pick(q, ['answer', 'reply', 'response'], '')) + '</p>'
            : '<p style="margin-top:.5rem"><span class="badge badge-warn">Sem resposta</span> ' +
              '<span class="muted small">Cadastre essa informação no cardápio/ajustes para o agente aprender.</span></p>') +
          '<p class="muted small" style="margin-top:.6rem">' + fmtDateTime(pick(q, ['createdAt', 'date'], null)) + '</p></article>').join('') + '</div>'
      : (conversations.length ? '' : '<div class="empty">Nenhuma conversa ainda. Teste o agente acima ou aguarde clientes chamarem no WhatsApp.</div>'));
  } catch (e) {
    body.innerHTML = '<div class="alert alert-error" role="alert">' + esc(e.message) + '</div>';
  }
}

/* ---------- Equipe / convites ---------- */
async function tabTeam(box) {
  loading(box);
  let users = [];
  try { users = asArray(await api('/api/users'), ['users', 'items', 'data', 'members']); }
  catch (e) { box.innerHTML = '<div class="alert alert-error" role="alert">' + esc(e.message) + '</div>'; return; }
  const roleLabel = (r) => ({ owner: 'Dono(a)', admin: 'Administrador', manager: 'Gerente',
    kitchen: 'Cozinha', waiter: 'Atendimento', staff: 'Equipe', viewer: 'Somente leitura' })[String(r || 'staff').toLowerCase()] || r;
  box.innerHTML = pageHead('Equipe', 'Quem acessa o painel e com qual perfil.',
      '<button class="btn btn-gold" id="invite-btn">+ Convidar pessoa</button>') +
    (users.length ? '<section class="card"><div class="tbl-wrap"><table class="tbl">' +
      '<thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Status</th><th></th></tr></thead><tbody>' +
      users.map((u) => '<tr><td><strong>' + esc(pick(u, ['name', 'ownerName'], '—')) + '</strong></td>' +
        '<td>' + esc(u.email || '—') + '</td><td><span class="badge">' + esc(roleLabel(u.role)) + '</span></td>' +
        '<td>' + esc(u.status === 'invited' || u.pending ? 'Convite pendente' : 'Ativo') + '</td>' +
        '<td><div class="row-actions">' +
          '<button class="btn btn-ghost btn-sm" data-role-user="' + esc(u.id) + '">Perfil</button>' +
          '<button class="btn btn-danger btn-sm" data-del-user="' + esc(u.id) + '">Remover</button></div></td></tr>').join('') +
      '</tbody></table></div></section>'
      : '<div class="empty">Só você por aqui. Convide a cozinha e o atendimento para acompanhar os pedidos.</div>');
  $('#invite-btn').onclick = () => {
    const m = openModal(modalHead('Convidar para a equipe', 'A pessoa recebe um link/código para criar o acesso.') +
      '<div id="invite-error"></div><form id="invite-form">' +
      field('E-mail da pessoa *', '<input name="email" type="email" required>') +
      field('Perfil', '<select name="role"><option value="cozinha">Cozinha (vê e avança pedidos)</option>' +
        '<option value="atendimento">Atendimento</option><option value="gerente">Gerente</option>' +
        '<option value="dono">Dono</option></select>') +
      '<button class="btn btn-gold btn-block" type="submit">Criar convite</button></form><div id="invite-result"></div>');
    $('#invite-form', m).onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const data = await api('/api/users', { method: 'POST', body: {
          email: String(fd.get('email')).trim(), role: String(fd.get('role')), invite: true } });
        const token = pick(data || {}, ['inviteToken', 'token', 'code'], '');
        const link = pick(data || {}, ['inviteUrl', 'url'], token ? location.origin + '/convite?token=' + encodeURIComponent(token) : '');
        $('#invite-result', m).innerHTML = '<div class="alert alert-ok" style="margin-top:1rem">Convite criado!' +
          (link ? '<br><span style="word-break:break-all">' + esc(link) + '</span>' +
            '<div style="margin-top:.6rem"><button class="btn btn-gold btn-sm" id="copy-invite">Copiar link do convite</button></div>'
            : ' Avise a pessoa para conferir o e-mail.') + '</div>';
        const copyBtn = $('#copy-invite', m);
        if (copyBtn) copyBtn.onclick = () => copyText(link, 'Link do convite copiado!');
        setTimeout(() => { if (currentTab() === 'equipe') tabTeam(box); }, 600);
      } catch (err) { showError($('#invite-error', m), err); }
    };
  };
  $$('[data-role-user]', box).forEach((b) => b.onclick = () => {
    const u = users.find((x) => String(x.id) === b.dataset.roleUser);
    const m = openModal(modalHead('Perfil de ' + pick(u, ['name', 'email'], 'usuário')) +
      '<form id="role-form">' + field('Perfil', '<select name="role">' +
        [['cozinha', 'Cozinha'], ['atendimento', 'Atendimento'], ['gerente', 'Gerente'], ['dono', 'Dono']]
          .map(([v, l]) => '<option value="' + v + '"' + (u && u.role === v ? ' selected' : '') + '>' + l + '</option>').join('') +
        '</select>') + '<button class="btn btn-gold btn-block" type="submit">Salvar perfil</button></form>');
    $('#role-form', m).onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('/api/users/' + encodeURIComponent(u.id), { method: 'PUT', body: { role: String(new FormData(e.target).get('role')) } });
        closeModal(); toast('Perfil atualizado!'); tabTeam(box);
      } catch (err) { toast(err.message, true); }
    };
  });
  $$('[data-del-user]', box).forEach((b) => b.onclick = async () => {
    if (await confirmDialog('Remover da equipe?', 'A pessoa perde o acesso ao painel imediatamente.', 'Remover')) {
      try { await api('/api/users/' + encodeURIComponent(b.dataset.delUser), { method: 'DELETE' }); toast('Acesso removido.'); tabTeam(box); }
      catch (e) { toast(e.message, true); }
    }
  });
}

/* ---------- Planos ---------- */
async function tabPlans(box) {
  loading(box);
  let plans = PLAN_FALLBACK;
  let planError = null;
  const [plansRes, planRes] = await Promise.allSettled([api('/api/plans'), api('/api/plan')]);
  if (plansRes.status === 'fulfilled') plans = normalizePlans(plansRes.value);
  if (planRes.status === 'fulfilled') session.plan = planRes.value; else planError = planRes.reason;
  const sub = subscriptionData();
  const current = planById(plans, currentPlanId()) || PLAN_FALLBACK[0];
  const status = planStatus();
  const maintStatus = String(sub.maintenanceStatus || '').toLowerCase();
  const pending = status === 'pending';
  const overdue = status === 'active' && maintStatus === 'expired';
  const statusBadge = demoTrialActive()
    ? '<span class="badge badge-ok">Demonstração ativa · ' + esc(demoCountdownText()) + '</span>'
    : demoTrialExpired()
      ? '<span class="badge badge-danger">Demonstração encerrada</span>'
      : pending
        ? '<span class="badge badge-warn">Aguardando ativação</span>'
    : overdue
      ? '<span class="badge badge-danger">Manutenção vencida</span>'
      : status === 'active'
        ? '<span class="badge badge-ok">Ativo</span>'
        : '<span class="badge badge-warn">Aguardando pagamento</span>';
  const history = asArray(session.plan || {}, ['history', 'payments', 'invoices']);
  const dueAt = sub.maintenanceEndsAt || sub.endsAt || null;
  const mainButton = pending
    ? '<button class="btn btn-gold" id="pay-activation">Pagar ativação (' + money(current.activation) + ')</button>'
    : '<button class="btn btn-gold" id="renew-maintenance">' +
      (overdue ? 'Pagar manutenção' : 'Renovar manutenção') + ' (' + money(current.monthly) + ')</button>';
  box.innerHTML = pageHead('Planos', 'Seu plano, vencimento e renovação.') +
    (planError ? '<div class="alert alert-error" role="alert">Não consegui conferir sua assinatura agora (' +
      esc(planError.message) + '). Os planos abaixo continuam valendo; recarregue a página para tentar de novo.</div>' : '') +
    '<section class="card card-gold"><div style="display:flex;flex-wrap:wrap;gap:1rem;align-items:center">' +
      '<div style="margin-right:auto"><p class="eyebrow">' + (pending ? 'Plano escolhido' : 'Plano atual') + '</p>' +
      '<h3 style="font-size:1.7rem">' + esc(current.name) + '</h3>' +
      '<p class="muted">' + money(current.activation) + ' ativação · ' + money(current.monthly) + '/mês de manutenção</p>' +
      '<p class="muted">' + (demoTrialActive()
        ? 'Você está explorando o Avançado grátis. Assine quando quiser continuar sem perder cardápio, mesas, fotos e configurações.'
        : demoTrialExpired()
          ? 'As 24 horas terminaram e a operação pausou. Seus dados estão preservados: pague a ativação para reabrir tudo.'
          : pending
            ? 'Ative para liberar pedidos pelo cardápio. Os primeiros 30 dias de manutenção estão incluídos na ativação.'
            : 'Vencimento da manutenção: <strong style="color:var(--cream)">' + fmtDate(dueAt) + '</strong>') + '</p></div>' +
      '<div>' + statusBadge + '</div></div>' +
      '<div style="display:flex;gap:.7rem;flex-wrap:wrap;margin-top:1.3rem">' + mainButton +
        (!isEnterprise() ? '<button class="btn btn-ghost" data-upgrade>' +
          (pending ? 'Ativar já no Enterprise' : 'Fazer upgrade para Enterprise') + '</button>' : '') +
        ((demoTrialActive() || demoTrialExpired()) && demoBannerHidden()
          ? '<button class="btn btn-ghost" id="demo-reopen-banner-plans">Mostrar aviso da demonstração</button>' : '') +
      '</div><p class="muted small" style="margin-top:.9rem">Os primeiros 30 dias de manutenção estão incluídos na ativação. ' +
      'Se a manutenção vencer, pedidos novos e recursos do plano pausam até renovar; cardápio e dados ficam guardados.</p></section>' +
    '<div class="grid grid-2" style="margin-top:1.1rem;align-items:stretch">' +
      plans.map((p) => planCard(p, p.id === 'enterprise', p.id === 'empresarial'
        ? ['Agente de atendimento no WhatsApp', 'Domínio próprio', 'Site profissional e SEO no Google'] : [])).join('') +
    '</div>' +
    (history.length ? '<section class="card" style="margin-top:1.1rem"><h3>Histórico de pagamentos</h3>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Data</th><th>Descrição</th><th>Valor</th><th>Status</th></tr></thead><tbody>' +
      history.map((h) => '<tr><td>' + fmtDate(pick(h, ['paidAt', 'date', 'createdAt'], null)) + '</td><td>' +
        esc(pick(h, ['description', 'kind', 'type'], 'Pagamento')) + '</td><td>' +
        (h.amountCents !== undefined && h.amountCents !== null ? moneyCents(h.amountCents)
          : money(pick(h, ['amount', 'value', 'total'], 0))) +
        '</td><td>' + esc(pick(h, ['status'], '—')) + '</td></tr>').join('') + '</tbody></table></div></section>' : '');
  const reopenBanner = $('#demo-reopen-banner-plans', box);
  if (reopenBanner) reopenBanner.onclick = () => { reopenDemoBanner(); tabPlans(box); };
  const payBtn = $('#pay-activation', box);
  if (payBtn) payBtn.onclick = (e) => startCheckout('activation', current.id, e.currentTarget);
  const renewBtn = $('#renew-maintenance', box);
  if (renewBtn) renewBtn.onclick = (e) => startCheckout('maintenance', null, e.currentTarget);
  $$('.plan-card .btn', box).forEach((b) => {
    const href = b.getAttribute('href') || '';
    if (href.includes('plan=' + current.id)) {
      b.textContent = pending ? 'Plano escolhido' : 'Plano atual';
      b.removeAttribute('href'); b.classList.add('btn-ghost');
      if (pending) b.onclick = (e) => { e.preventDefault(); startCheckout('activation', current.id, b); };
    } else if (href.includes('enterprise')) {
      b.textContent = pending ? 'Ativar no Enterprise' : 'Fazer upgrade';
      b.removeAttribute('href');
      b.onclick = (e) => { e.preventDefault(); startCheckout(pending ? 'activation' : 'upgrade', 'enterprise', b); };
    } else if (href.includes('empresarial') && pending) {
      b.textContent = 'Ativar no Avançado';
      b.removeAttribute('href');
      b.onclick = (e) => { e.preventDefault(); startCheckout('activation', 'empresarial', b); };
    }
  });
}

/* ---------- Ajustes ---------- */
async function tabSettings(box) {
  loading(box);
  let s = {};
  try { s = await api('/api/settings') || {}; session.settings = s; }
  catch (e) { box.innerHTML = '<div class="alert alert-error" role="alert">' + esc(e.message) + '</div>'; return; }
  const rest = Object.assign({}, meRestaurant(), s);
  const logo = safeUrl(pick(rest, ['logo', 'logoUrl'], ''));
  const cover = safeUrl(pick(rest, ['cover', 'coverUrl'], ''));
  const settingsObj = s.settings || s;
  const cfg = settingsObj.orderConfig || s.orderConfig || s.config || {};
  const entCfg = settingsObj.enterprise || {};
  const waCfg = entCfg.whatsappAgent || {};
  const domainCfg = entCfg.customDomain || {};
  const seoCfg = entCfg.seo || {};
  const manualPixCfg = settingsObj.manualPix || {};
  const statusOptions = (current) => [['pendente', 'Pendente'], ['pendente_conexao', 'Pendente de conexão'],
    ['em_implantacao', 'Em implantação'], ['conectado', 'Conectado'], ['ativo', 'Ativo'], ['pausado', 'Pausado']]
    .map(([v, l]) => '<option value="' + v + '"' + (current === v ? ' selected' : '') + '>' + l + '</option>').join('');
  box.innerHTML = pageHead('Ajustes', 'Marca, horários e regras dos pedidos.') +
    '<form id="settings-form"><div id="settings-error"></div>' +
    '<section class="card"><h3>Identidade do restaurante</h3><div style="height:.8rem"></div>' +
      '<div class="form-row">' +
        field('Nome do restaurante', '<input name="restaurantName" maxlength="90" value="' + esc(pick(rest, ['restaurantName', 'name'], '')) + '">') +
        field('Endereço do cardápio (slug)', '<input name="slug" maxlength="60" value="' + esc(rest.slug || '') + '">', 'Trocar muda o link e os QR Codes.') +
      '</div><div class="form-row">' +
        field('WhatsApp', '<input name="whatsapp" maxlength="20" value="' + esc(rest.whatsapp || '') + '">') +
        field('Instagram', '<input name="instagram" maxlength="60" value="' + esc(rest.instagram || '') + '" placeholder="@seurestaurante">') +
      '</div>' +
      field('Endereço', '<input name="address" maxlength="180" value="' + esc(rest.address || '') + '">') +
      field('Horários', '<input name="hours" maxlength="200" value="' + esc(typeof rest.hours === 'string' ? rest.hours : '') + '" placeholder="Ter a dom, 11h às 23h">') +
      '<div class="form-row">' +
        field('Logo', '<input name="logoFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif">' +
          '<img class="img-preview" id="set-logo-preview" alt="Logo atual" ' + (logo ? 'src="' + esc(logo) + '"' : 'hidden') + '>') +
        field('Foto de capa', '<input name="coverFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif">' +
          '<img class="img-preview" id="set-cover-preview" alt="Capa atual" ' + (cover ? 'src="' + esc(cover) + '"' : 'hidden') + '>') +
      '</div><div class="form-row">' +
        field('Cor da marca', '<input name="brandColor" type="color" value="' + esc(/^#[0-9a-f]{6}$/i.test(rest.brandColor || '') ? rest.brandColor : '#c9a45c') + '">') +
        field('Cor de destaque', '<input name="accentColor" type="color" value="' + esc(/^#[0-9a-f]{6}$/i.test(rest.accentColor || '') ? rest.accentColor : '#e3c47f') + '">') +
      '</div></section>' +
    '<section class="card" style="margin-top:1.1rem"><h3>Pedidos</h3><div style="height:.8rem"></div>' +
      '<label class="check"><input type="checkbox" name="acceptTable" ' + (cfg.acceptTable !== false ? 'checked' : '') + '><span>Aceitar pedidos na mesa (QR Code)</span></label>' +
      '<label class="check"><input type="checkbox" name="acceptPickup" ' + (cfg.acceptPickup !== false ? 'checked' : '') + '><span>Aceitar retirada no balcão</span></label>' +
      '<label class="check"><input type="checkbox" name="acceptDelivery" ' + (cfg.acceptDelivery ? 'checked' : '') + '><span>Aceitar delivery</span></label>' +
      '<label class="check"><input type="checkbox" name="open" ' + (cfg.acceptOrders !== false && cfg.open !== false && cfg.isOpen !== false ? 'checked' : '') + '><span>Restaurante aberto para pedidos agora</span></label>' +
      '<label class="check"><input type="checkbox" name="demoMode" ' + (settingsObj.demoMode ? 'checked' : '') + '><span>Demonstração gratuita do Avançado por 24 horas (uma por e-mail/restaurante; pagamentos simulados)</span></label>' +
      '<div class="form-row" style="margin-top:.8rem">' +
        field('Taxa de entrega (R$)', '<input name="deliveryFee" type="number" step="0.01" min="0" value="' + esc(cents(cfg.deliveryFeeCents) !== null ? cents(cfg.deliveryFeeCents) : num(cfg.deliveryFee)) + '">') +
        field('Pedido mínimo (R$)', '<input name="minOrder" type="number" step="0.01" min="0" value="' + esc(cents(cfg.minOrderCents) !== null ? cents(cfg.minOrderCents) : num(cfg.minOrder)) + '">') +
      '</div>' +
      field('Tempo estimado (minutos)', '<input name="estimatedMinutes" type="number" min="1" max="240" value="' + esc(num(cfg.estimatedMinutes, 35)) + '">') +
    '</section>' +
    '<section class="card" style="margin-top:1.1rem"><h3>Pagamento</h3>' +
      '<p class="muted" style="margin:.5rem 0 1rem">Incluído no Avançado e no Enterprise. Ao finalizar, o cliente escolhe checkout automático, Pix manual ou balcão, conforme o que você configurar aqui.</p>' +
      '<h4>Checkout automático InfinitePay</h4>' +
      field('Handle InfinitePay do restaurante', '<input name="infinitepayHandle" maxlength="60" value="' + esc(settingsObj.infinitepayHandle || pick(s, ['infinitepayHandle', 'infinitePayHandle', 'paymentHandle'], '')) + '" placeholder="$seurestaurante">',
        'É para essa conta que o Pix/cartão dos clientes é direcionado. Sem handle próprio, o checkout automático fica indisponível para restaurante real.') +
      '<h4 style="margin-top:1.2rem">Pix manual de qualquer banco</h4>' +
      '<p class="muted small" style="margin:.4rem 0 .8rem">O cliente paga pela sua chave, com QR Code e copia e cola no valor exato. Você confere no seu banco e confirma ou recusa no Kanban — o sistema não marca pago sozinho.</p>' +
      '<label class="check"><input type="checkbox" name="manualPixEnabled" ' + (manualPixCfg.enabled ? 'checked' : '') + '><span>Ativar Pix manual</span></label>' +
      '<div class="form-row" style="margin-top:.8rem">' +
        field('Tipo da chave Pix', '<select name="manualPixKeyType">' +
          [['', 'Detectar automaticamente'], ['cpf', 'CPF'], ['cnpj', 'CNPJ'], ['email', 'E-mail'], ['telefone', 'Telefone'], ['aleatoria', 'Aleatória']]
            .map(([v, l]) => '<option value="' + v + '"' + ((manualPixCfg.keyType || '') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>') +
        field('Chave Pix', '<input name="manualPixKey" maxlength="90" value="' + esc(manualPixCfg.key || '') + '" placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória">',
          'Confira a chave antes de salvar: é para ela que o cliente vai pagar.') +
      '</div><div class="form-row">' +
        field('Nome do recebedor', '<input name="manualPixReceiver" maxlength="80" value="' + esc(manualPixCfg.receiverName || '') + '" placeholder="Nome que aparece no Pix">') +
        field('Cidade', '<input name="manualPixCity" maxlength="60" value="' + esc(manualPixCfg.city || '') + '" placeholder="Manaus">') +
      '</div>' +
      field('Banco (opcional)', '<input name="manualPixBank" maxlength="60" value="' + esc(manualPixCfg.bank || '') + '" placeholder="Ex.: Nubank, Bradesco, Caixa…">') +
    '</section>' +
    '<section class="card" style="margin-top:1.1rem"><h3>Enterprise: agente no WhatsApp, domínio e SEO ' +
      (isEnterprise() ? '' : '<span class="badge">Enterprise</span>') + '</h3>' +
      (isEnterprise()
        ? '<div style="height:.8rem"></div>' +
          '<label class="check"><input type="checkbox" name="agentEnabled" ' + (waCfg.enabled !== false ? 'checked' : '') + '><span>Agente de atendimento no WhatsApp ligado</span></label>' +
          '<div class="form-row" style="margin-top:.8rem">' +
          field('Número do agente (WhatsApp)', '<input name="agentPhone" maxlength="20" value="' + esc(waCfg.phone || rest.whatsapp || '') + '" placeholder="(92) 99999-9999">') +
          field('Status da conexão', '<select name="agentStatus">' + statusOptions(waCfg.status || 'pendente_conexao') + '</select>',
            'O envio automático oficial depende da conexão do número/provedor.') +
          '</div><div class="form-row">' +
          field('Provedor', '<select name="agentProvider">' +
            [['nao_conectado', 'Ainda não conectado'], ['meta_cloud', 'Meta Cloud API'], ['provedor_parceiro', 'Provedor parceiro']]
              .map(([v, l]) => '<option value="' + v + '"' + ((waCfg.provider || 'nao_conectado') === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>') +
          field('Saudação do agente', '<input name="agentGreeting" maxlength="300" value="' + esc(waCfg.greeting || '') + '" placeholder="Olá! Como posso ajudar?">') +
          '</div><div class="form-row">' +
          field('Domínio próprio', '<input name="customDomain" maxlength="120" value="' + esc(domainCfg.domain || '') + '" placeholder="cardapio.seurestaurante.com.br">') +
          field('Status do domínio', '<select name="domainStatus">' + statusOptions(domainCfg.status || 'pendente') + '</select>') +
          '</div><div class="form-row">' +
          field('Status do SEO no Google', '<select name="seoStatus">' + statusOptions(seoCfg.status || 'pendente') + '</select>') +
          field('Cidade do SEO', '<input name="seoCity" maxlength="80" value="' + esc(seoCfg.city || '') + '" placeholder="Manaus">') +
          '</div>' +
          field('Palavras-chave do SEO', '<input name="seoKeywords" maxlength="300" value="' + esc(seoCfg.keywords || '') + '" placeholder="restaurante em Manaus, delivery, almoço">') +
          field('Status do site profissional', '<select name="siteEnabled"><option value="true"' + ((!settingsObj.site || settingsObj.site.enabled !== false) ? ' selected' : '') + '>Publicado</option>' +
            '<option value="false"' + ((settingsObj.site && settingsObj.site.enabled === false) ? ' selected' : '') + '>Pausado</option></select>') +
          (rest.slug ? '<p class="muted small">Site: <a href="/site/' + esc(rest.slug) + '" target="_blank" rel="noopener">' +
            esc(location.origin + '/site/' + rest.slug) + '</a></p>' : '')
        : '<p class="muted" style="margin:.6rem 0 1rem">Agente de atendimento no WhatsApp, domínio próprio, site profissional e SEO no Google fazem parte do Enterprise.</p>' +
          '<button type="button" class="btn btn-gold" data-upgrade>Fazer upgrade para Enterprise</button>') +
    '</section>' +
    '<button class="btn btn-gold btn-block" type="submit" style="margin-top:1.2rem">Salvar ajustes</button></form>' +
    '<section class="card" style="margin-top:1.1rem"><h3>Começar rápido</h3>' +
      '<p class="muted" style="margin:.5rem 0 1rem">Dados de exemplo editáveis da demonstração de 24 horas: categorias, produtos, mesas, promoção e pedidos marcados como demonstração.</p>' +
      '<button class="btn btn-ghost" id="seed-btn">Criar dados de demonstração</button></section>' +
    '<section class="card" style="margin-top:1.1rem"><h3>Segurança</h3>' +
      '<p class="muted" style="margin:.5rem 0 1rem">Gere novos códigos de recuperação. Os antigos param de funcionar.</p>' +
      '<button class="btn btn-ghost" id="new-codes-btn">Gerar novos códigos de recuperação</button>' +
      '<div id="new-codes"></div></section>';
  const form = $('#settings-form', box);
  bindImageInput(form.logoFile, $('#set-logo-preview', box), 600);
  bindImageInput(form.coverFile, $('#set-cover-preview', box), 1400);
  form.brandColor.addEventListener('input', () => applyBrand(form.brandColor.value, form.accentColor.value));
  form.accentColor.addEventListener('input', () => applyBrand(form.brandColor.value, form.accentColor.value));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = {
      restaurantName: String(fd.get('restaurantName')).trim(),
      slug: slugify(fd.get('slug')),
      whatsapp: String(fd.get('whatsapp')).trim(),
      instagram: String(fd.get('instagram')).trim().replace(/^@/, ''),
      address: String(fd.get('address')).trim(),
      hours: String(fd.get('hours')).trim(),
      brandColor: String(fd.get('brandColor')),
      accentColor: String(fd.get('accentColor')),
      acceptTable: fd.get('acceptTable') === 'on',
      acceptPickup: fd.get('acceptPickup') === 'on',
      acceptDelivery: fd.get('acceptDelivery') === 'on',
      open: fd.get('open') === 'on',
      deliveryFee: num(fd.get('deliveryFee')),
      minOrder: num(fd.get('minOrder')),
      estimatedMinutes: num(fd.get('estimatedMinutes'), 35)
    };
    if (form.logoFile.dataset.value) payload.logo = form.logoFile.dataset.value;
    if (form.coverFile.dataset.value) payload.cover = form.coverFile.dataset.value;
    payload.demoMode = fd.get('demoMode') === 'on';
    payload.infinitepayHandle = String(fd.get('infinitepayHandle') || '').trim();
    payload.manualPix = {
      enabled: fd.get('manualPixEnabled') === 'on',
      keyType: String(fd.get('manualPixKeyType') || ''),
      key: String(fd.get('manualPixKey') || '').trim(),
      receiverName: String(fd.get('manualPixReceiver') || '').trim(),
      city: String(fd.get('manualPixCity') || '').trim(),
      bank: String(fd.get('manualPixBank') || '').trim()
    };
    if (isEnterprise()) {
      payload.siteEnabled = fd.get('siteEnabled') === 'true';
      payload.enterprise = {
        whatsappAgent: {
          enabled: fd.get('agentEnabled') === 'on',
          phone: String(fd.get('agentPhone') || '').trim(),
          status: String(fd.get('agentStatus') || 'pendente_conexao'),
          provider: String(fd.get('agentProvider') || 'nao_conectado'),
          greeting: String(fd.get('agentGreeting') || '').trim()
        },
        customDomain: {
          domain: String(fd.get('customDomain') || '').trim(),
          status: String(fd.get('domainStatus') || 'pendente')
        },
        seo: {
          status: String(fd.get('seoStatus') || 'pendente'),
          city: String(fd.get('seoCity') || '').trim(),
          keywords: String(fd.get('seoKeywords') || '').trim()
        }
      };
    }
    try {
      session.settings = await api('/api/settings', { method: 'PUT', body: payload }) || payload;
      toast('Ajustes salvos!');
    } catch (err) { showError($('#settings-error', box), err); }
  };
  $('#seed-btn', box).onclick = async (e) => {
    if (!(await confirmDialog('Criar dados de demonstração?', 'Categorias, produtos e mesas de exemplo serão adicionados ao seu cardápio.', 'Criar demonstração'))) return;
    setBusy(e.currentTarget, true, 'Criando…');
    try {
      await api('/api/seed', { method: 'POST', body: { demo: true } });
      toast('Demonstração criada! Veja em Cardápio e Mesas & QR.');
    } catch (err) { toast(err.message, true); }
    setBusy(e.currentTarget, false);
  };
  $('#new-codes-btn', box).onclick = async (e) => {
    const m = openModal(modalHead('Gerar novos códigos', 'Os códigos antigos param de funcionar na hora. Confirme sua senha.') +
      '<div id="codes-error"></div><form id="codes-form">' +
      field('Sua senha *', '<input name="password" type="password" required autocomplete="current-password">') +
      '<button class="btn btn-gold btn-block" type="submit">Gerar novos códigos</button></form>');
    $('#codes-form', m).onsubmit = async (ev) => {
      ev.preventDefault();
      const btn = $('button[type=submit]', ev.target); setBusy(btn, true, 'Gerando…');
      try {
        const data = await api('/api/recovery-codes', { method: 'POST', body: { password: String(new FormData(ev.target).get('password')) } });
        closeModal();
      const codes = asArray(data, ['recoveryCodes', 'codes']);
      $('#new-codes', box).innerHTML = codes.length
        ? '<div class="alert alert-info" style="margin-top:1rem">Guarde agora — eles aparecem uma única vez.</div>' +
          '<div class="recovery-codes">' + codes.map((c) => '<code>' + esc(typeof c === 'string' ? c : c.code) + '</code>').join('') + '</div>' +
          '<button class="btn btn-ghost btn-sm" id="copy-new-codes">Copiar códigos</button>'
        : '<div class="alert alert-info" style="margin-top:1rem">Novos códigos gerados.</div>';
        const copyBtn = $('#copy-new-codes', box);
        if (copyBtn) copyBtn.onclick = () => copyText(codes.map((c) => (typeof c === 'string' ? c : c.code)).join('\n'), 'Códigos copiados!');
      } catch (err) { showError($('#codes-error', m), err); setBusy(btn, false); }
    };
  };
}

/* ================================================================
   4. CARDÁPIO PÚBLICO  /cardapio/:slug?mesa=
   ================================================================ */
function publicDataNormalize(data) {
  const d = data || {};
  const restaurant = d.restaurant || d.tenant || d.settings || d;
  return {
    restaurant: restaurant,
    categories: asArray(d, ['categories']),
    products: asArray(d, ['products', 'items', 'menu']),
    promotions: asArray(d, ['promotions', 'coupons']),
    config: d.config || d.orderConfig || restaurant.orderConfig || restaurant,
    features: d.features || restaurant.features || {},
    paymentOptions: d.paymentOptions || restaurant.paymentOptions || {},
    plan: pick(d, ['plan', 'planId'], pick(restaurant, ['plan', 'planId'], 'empresarial')),
    table: d.table || null
  };
}
function publicHasFeature(pub, name) {
  const f = pub.features || {};
  const aliases = { onlinePayment: 'pagamentoOnline', agent: 'agente', whatsappAgent: 'agenteWhatsapp', site: 'siteOficial', customDomain: 'dominioProprio' };
  if (Array.isArray(f)) return f.includes(name) || f.includes(aliases[name]);
  if (f && name in f) return !!f[name];
  if (aliases[name] && aliases[name] in f) return !!f[aliases[name]];
  return false;
}
function productMedia(p) { return safeUrl(pick(p, ['image', 'photo', 'media', 'video', 'imageUrl'], ''), { video: true }); }

async function viewPublicMenu(slug) {
  const params = new URLSearchParams(location.search);
  const mesaParam = params.get('mesa') || '';
  loading();
  let pub;
  try {
    pub = publicDataNormalize(await api('/api/public/' + encodeURIComponent(slug) +
      (mesaParam ? '?mesa=' + encodeURIComponent(mesaParam) : '')));
  } catch (e) {
    app.innerHTML = publicHeader() + '<main class="auth-shell center"><div class="card">' +
      '<div class="status-ico wait">' + icon('cloche','ico-xl') + '</div><h2 style="margin:.6rem 0">Cardápio não encontrado</h2>' +
      '<p class="muted">' + esc(e.message) + '</p>' +
      '<a class="btn btn-gold" href="/" style="margin-top:1.2rem">Conhecer o Arante Softweres</a></div></main>' + publicFooter();
    bindPublicBurger();
    return;
  }
  const r = pub.restaurant;
  const name = pick(r, ['restaurantName', 'name'], 'Restaurante');
  applyBrand(r.brandColor, r.accentColor);
  document.title = name + ' — Cardápio';
  const logo = safeUrl(pick(r, ['logo', 'logoUrl'], ''));
  const cover = safeUrl(pick(r, ['cover', 'coverUrl'], ''));
  const cfg = pub.config || {};
  const qrTable = pub.table && pub.table.code ? pub.table : null;
  const mesa = qrTable ? String(qrTable.code) : '';
  const mesaLabel = qrTable ? String(qrTable.name || qrTable.code) : '';
  const demoMode = r.demoMode === true;
  const accepting = r.acceptingOrders !== false && cfg.acceptOrders !== false;
  const isOpen = accepting;
  const pausedMessage = accepting ? '' : (r.pausedMessage ||
    'Os pedidos online estão pausados no momento. Chama a gente no WhatsApp que atendemos você.');
  const minOrder = cents(cfg.minOrderCents) !== null ? cents(cfg.minOrderCents) : num(cfg.minOrder);
  const deliveryFee = cents(cfg.deliveryFeeCents) !== null ? cents(cfg.deliveryFeeCents) : num(cfg.deliveryFee);
  const cart = [];
  const catsWithProducts = pub.categories.filter((c) =>
    pub.products.some((p) => String(pick(p, ['categoryId', 'category_id', 'category'], '')) === String(c.id)));
  const uncategorized = pub.products.filter((p) =>
    !pub.categories.some((c) => String(c.id) === String(pick(p, ['categoryId', 'category_id', 'category'], ''))));

  app.innerHTML =
    '<header class="topbar"><a class="brand-mark" href="/cardapio/' + esc(slug) + (mesa ? '?mesa=' + encodeURIComponent(mesa) : '') + '">' +
      brandSeal(logo) +
      '<span class="brand-name">' + esc(name) + '<small>' + (mesaLabel ? esc(mesaLabel) : 'Cardápio digital') + '</small></span></a>' +
      '<nav class="topnav"><a href="/site/' + esc(slug) + '">' + icon('globe','ico-nav') + 'Site do restaurante</a></nav>' +
      '<button class="burger only-mobile" id="menu-burger" aria-label="Abrir menu" aria-haspopup="true">' + icon('menu', 'ico-nav') + '</button></header>' +
    '<section class="menu-hero">' +
      (cover ? '<img class="cover" src="' + esc(cover) + '" alt="">' : '') + '<div class="shade"></div>' +
      '<div class="menu-hero-inner">' +
        (logo ? '<img class="menu-logo" src="' + esc(logo) + '" alt="Logo de ' + esc(name) + '">' : '') +
        '<h1>' + esc(name) + '</h1>' +
        '<p style="color:var(--cream-2);margin-top:.4rem">' +
          [r.address, typeof r.hours === 'string' ? r.hours : '', mesaLabel ? 'Você está na ' + mesaLabel : '']
            .filter(Boolean).map(esc).join(' · ') + '</p>' +
        '<p style="margin-top:.7rem"><span class="badge ' + (isOpen ? 'badge-ok' : 'badge-danger') + '">' +
          (isOpen ? 'Aberto para pedidos' : 'Fechado no momento') + '</span>' +
          (demoMode ? ' <span class="badge badge-warn">Modo demonstração</span>' : '') +
          (cfg.estimatedMinutes ? ' <span class="badge">' + esc(cfg.estimatedMinutes) + ' min</span>' : '') +
          (minOrder ? ' <span class="badge">Mínimo ' + money(minOrder) + '</span>' : '') + '</p>' +
      '</div></section>' +
    (demoMode ? '<div style="width:min(980px,100% - 2.5rem);margin:1.1rem auto 0">' +
      '<div class="alert alert-info" role="status"><strong>Demonstração gratuita do Avançado:</strong> faça o pedido completo para testar — ele fica marcado como demonstração e os pagamentos são simulados, sem dinheiro real.</div></div>' : '') +
    (pausedMessage ? '<div style="width:min(980px,100% - 2.5rem);margin:1.1rem auto 0">' +
      '<div class="alert alert-info" role="status">' + esc(pausedMessage) + '</div></div>' : '') +
    '<div style="width:min(980px,100% - 2.5rem);margin:1.1rem auto 0">' +
      '<div class="search-field">' + icon('search','ico-search') + '<input id="menu-search" type="search" placeholder="Buscar no cardápio…" aria-label="Buscar no cardápio"></div></div>' +
    '<nav class="cat-nav" aria-label="Categorias"><div class="cat-nav-inner">' +
      catsWithProducts.map((c) => '<a href="#cat-' + esc(c.id) + '">' + esc(c.name) + '</a>').join('') +
      (uncategorized.length ? '<a href="#cat-outros">Outros</a>' : '') +
    '</div></nav>' +
    '<main class="menu-wrap" id="menu-body"></main>' +
    '<button class="btn btn-brand cart-fab" id="cart-fab" hidden></button>' +
    (publicHasFeature(pub, 'whatsappAgent')
      ? '<button class="btn btn-ghost chat-fab" id="agent-fab" aria-label="Falar com o agente no WhatsApp">' + icon('message') + 'WhatsApp</button>' : '') +
    '<footer class="footer"><div class="wrap center">Cardápio digital por <a href="/">Arante Softweres — Cardápios Inteligentes</a></div></footer>';
  $('#menu-burger').onclick = () => openDrawer(
    '<div class="drawer-head"><span class="brand-mark">' + brandSeal(logo) +
      '<span class="brand-name">' + esc(name) + '<small>Cardápio</small></span></span>' +
      '<button class="icon-btn" data-close aria-label="Fechar menu">' + icon('close') + '</button></div>' +
    catsWithProducts.map((c) => '<a class="nav-item" href="#cat-' + esc(c.id) + '">' + esc(c.name) + '</a>').join('') +
    '<div class="nav-sep"></div>' +
    '<a class="nav-item" href="/site/' + esc(slug) + '">' + icon('globe','ico-nav') + 'Site do restaurante</a>' +
    (r.whatsapp ? '<a class="nav-item" target="_blank" rel="noopener" href="' + esc(waLink(r.whatsapp, 'Olá! Vim pelo cardápio digital.')) + '">WhatsApp do restaurante</a>' : '') +
    (r.instagram ? '<a class="nav-item" target="_blank" rel="noopener" href="https://instagram.com/' + esc(String(r.instagram).replace(/^@/, '')) + '">Instagram</a>' : ''));

  const body = $('#menu-body');
  const productCard = (p) => {
    const media = productMedia(p);
    const available = productAvailable(p);
    return '<button type="button" class="product' + (available ? '' : ' unavailable') + '" data-product="' + esc(p.id) + '"' +
      (available ? '' : ' disabled aria-disabled="true"') + '>' +
      '<span class="info"><strong>' + esc(p.name) + '</strong>' +
      (p.featured ? ' <span class="badge">Destaque</span>' : '') +
      (p.description ? '<span class="desc">' + esc(p.description) + '</span>' : '') +
      '<span class="price">' + money(productPrice(p)) +
        (productPromoPrice(p) > 0 && productPromoPrice(p) < productBasePrice(p)
          ? ' <span class="muted" style="text-decoration:line-through;font-weight:400">' + money(productBasePrice(p)) + '</span>' : '') +
        (available ? '' : ' · <span style="color:#f0a79c">Esgotado</span>') + '</span></span>' +
      (media ? (isVideoUrl(media)
        ? '<video class="media" src="' + esc(media) + '" muted playsinline loop preload="none" aria-label="Vídeo de ' + esc(p.name) + '"></video>'
        : '<img class="media" src="' + esc(media) + '" alt="' + esc(p.name) + '" loading="lazy" decoding="async">') : '') +
      '</button>';
  };
  const renderMenu = (filter) => {
    const match = (p) => !filter || (String(p.name) + ' ' + String(p.description || '')).toLowerCase().includes(filter);
    let html = '';
    catsWithProducts.forEach((c) => {
      const items = pub.products.filter((p) =>
        String(pick(p, ['categoryId', 'category_id', 'category'], '')) === String(c.id) && match(p));
      if (!items.length) return;
      html += '<section id="cat-' + esc(c.id) + '" style="scroll-margin-top:140px;margin-top:2rem">' +
        '<h2>' + esc(c.name) + '</h2>' +
        (c.description ? '<p class="muted">' + esc(c.description) + '</p>' : '') +
        '<div class="grid grid-2" style="margin-top:1rem">' + items.map(productCard).join('') + '</div></section>';
    });
    const others = uncategorized.filter(match);
    if (others.length) {
      html += '<section id="cat-outros" style="scroll-margin-top:140px;margin-top:2rem"><h2>Outros</h2>' +
        '<div class="grid grid-2" style="margin-top:1rem">' + others.map(productCard).join('') + '</div></section>';
    }
    body.innerHTML = html || '<div class="empty" style="margin-top:2rem">Nada encontrado por aqui. Tente outra busca.</div>';
    $$('[data-product]', body).forEach((b) => b.onclick = () =>
      productModal(pub.products.find((p) => String(p.id) === b.dataset.product)));
    $$('video.media', body).forEach((v) => {
      v.addEventListener('mouseenter', () => v.play().catch(() => {}));
      v.addEventListener('mouseleave', () => v.pause());
    });
  };
  renderMenu('');
  $('#menu-search').addEventListener('input', debounce((e) => renderMenu(e.target.value.trim().toLowerCase()), 140));

  const cartTotal = () => cart.reduce((s, i) => s + i.unit * i.qty, 0);
  const cartCount = () => cart.reduce((s, i) => s + i.qty, 0);
  const updateFab = () => {
    const fab = $('#cart-fab');
    fab.hidden = cartCount() === 0;
    fab.innerHTML = icon('cart') + 'Ver carrinho (' + cartCount() + ') · ' + money(cartTotal());
  };
  $('#cart-fab').onclick = () => checkoutModal();

  function productModal(p) {
    if (!p) return;
    const media = productMedia(p);
    const addons = productAddons(p);
    const paused = !isOpen;
    const pausedText = pausedMessage || 'O restaurante está fechado ou com pedidos desligados agora. Chama a gente no WhatsApp que atendemos você.';
    const dis = paused ? ' disabled aria-disabled="true"' : '';
    let qty = 1;
    const m = openModal(modalHead(p.name, p.description || '') +
      (paused ? '<div class="alert alert-error paused-banner" role="alert">' +
        '<strong>Pedidos online pausados</strong><span>' + esc(pausedText) + '</span>' +
        (r.whatsapp ? '<a class="btn btn-gold btn-sm" target="_blank" rel="noopener" href="' +
          esc(waLink(r.whatsapp, 'Olá! Vim pelo cardápio digital e quero fazer um pedido.')) + '">' +
          icon('message') + 'Pedir pelo WhatsApp</a>' : '') + '</div>' : '') +
      (media ? (isVideoUrl(media)
        ? '<video src="' + esc(media) + '" controls playsinline style="width:100%;border-radius:14px;margin-bottom:1rem;max-height:300px;object-fit:cover"></video>'
        : '<img src="' + esc(media) + '" alt="' + esc(p.name) + '" style="width:100%;border-radius:14px;margin-bottom:1rem;max-height:300px;object-fit:cover">') : '') +
      (addons.length ? '<h4 style="margin-bottom:.5rem">Adicionais</h4>' + addons.map((a, i) => {
        const aName = typeof a === 'string' ? a : a.name;
        const aPrice = addonPrice(a);
        return '<label class="check' + (paused ? ' check-disabled' : '') + '"><input type="checkbox" data-addon="' + i + '"' + dis + '><span style="flex:1">' + esc(aName) +
          '</span><strong class="addon-price">+ ' + money(aPrice) + '</strong></label>';
      }).join('') : '') +
      '<label class="field" style="margin-top:1rem"><span>Observação</span>' +
      '<input id="item-notes" maxlength="200" placeholder="Ex.: sem cebola, ponto da carne…"' + dis + '></label>' +
      '<div style="display:flex;align-items:center;gap:1rem;flex-wrap:wrap">' +
        '<span class="qty' + (paused ? ' qty-disabled' : '') + '"><button type="button" id="qty-minus" aria-label="Diminuir"' + dis + '>−</button>' +
        '<output id="qty-out" aria-live="polite">1</output>' +
        '<button type="button" id="qty-plus" aria-label="Aumentar"' + dis + '>+</button></span>' +
        '<button class="btn ' + (paused ? 'btn-paused' : 'btn-brand') + '" id="add-cart" style="flex:1"' + dis + '>' +
        (paused ? 'Pedidos pausados' : '') + '</button></div>');
    const chosen = () => $$('[data-addon]:checked', m).map((c) => addons[Number(c.dataset.addon)]);
    const unit = () => productPrice(p) + chosen().reduce((s, a) => s + addonPrice(a), 0);
    const refresh = () => {
      $('#qty-out', m).textContent = qty;
      if (!paused) $('#add-cart', m).innerHTML = icon('cart') + 'Adicionar · ' + money(unit() * qty);
    };
    $('#qty-minus', m).onclick = () => { if (paused) return; qty = Math.max(1, qty - 1); refresh(); };
    $('#qty-plus', m).onclick = () => { if (paused) return; qty = Math.min(50, qty + 1); refresh(); };
    $$('[data-addon]', m).forEach((c) => c.onchange = refresh);
    refresh();
    $('#add-cart', m).onclick = () => {
      if (paused) return;
      cart.push({
        productId: p.id, name: p.name, qty: qty, unit: unit(),
        addons: chosen().map((a) => ({ id: a.id || undefined, name: typeof a === 'string' ? a : a.name, price: addonPrice(a) })),
        notes: $('#item-notes', m).value.trim()
      });
      closeModal();
      updateFab();
      toast(p.name + ' adicionado ao carrinho');
    };
  }

  function checkoutModal() {
    const types = [];
    if (cfg.acceptTable !== false) types.push(['mesa', 'Na mesa']);
    if (cfg.acceptPickup !== false) types.push(['retirada', 'Retirada']);
    if (cfg.acceptDelivery) types.push(['delivery', 'Delivery']);
    if (!types.length) types.push(['retirada', 'Retirada']);
    let type = mesa && cfg.acceptTable !== false ? 'mesa' : types[0][0];
    let tableInput = mesa || mesaParam || '';
    let coupon = null;
    const payOpts = pub.paymentOptions || r.paymentOptions || {};
    const canOnline = payOpts.onlineAutomatic !== undefined ? payOpts.onlineAutomatic : publicHasFeature(pub, 'onlinePayment');
    const canManualPix = payOpts.manualPix !== undefined ? payOpts.manualPix : publicHasFeature(pub, 'manualPix');
    let paymentMethod = canOnline ? 'online' : canManualPix ? 'pix_manual' : 'balcao';
    const m = openModal(modalHead('Seu pedido', name) +
      '<div id="checkout-error"></div>' +
      '<div id="cart-lines"></div>' +
      '<div class="seg" id="type-seg" role="tablist" aria-label="Como quer receber" style="margin:1rem 0">' +
        types.map(([id, label]) => '<button type="button" data-type="' + id + '" class="' + (id === type ? 'active' : '') + '">' + esc(label) + '</button>').join('') +
      '</div><form id="checkout-form">' +
      '<div id="table-field"></div>' +
      field('Seu nome *', '<input name="customerName" required maxlength="80" autocomplete="name">') +
      field('WhatsApp *', '<input name="customerPhone" required inputmode="tel" maxlength="20" placeholder="(92) 99999-9999" autocomplete="tel">') +
      '<div id="address-field"></div>' +
      '<div style="display:flex;gap:.6rem;align-items:flex-end">' +
        '<label class="field" style="flex:1;margin:0"><span>Cupom de desconto</span>' +
        '<input name="coupon" maxlength="30" placeholder="Ex.: VOLTE10" style="text-transform:uppercase"></label>' +
        '<button type="button" class="btn btn-ghost" id="apply-coupon">Aplicar</button></div>' +
      '<p id="coupon-msg" class="small" style="margin-top:.4rem"></p>' +
      field('Observação do pedido', '<input name="notes" maxlength="240" placeholder="Algum recado para a cozinha?">') +
      '<fieldset class="payment-choice"><legend>Como você quer pagar?</legend>' +
        (canOnline
          ? '<label class="payment-option"><input type="radio" name="paymentMethod" value="online"' + (paymentMethod === 'online' ? ' checked' : '') + '>' +
            '<span><strong>' + icon('pix','ico-inline') + ' Pagar online' + (payOpts.onlineSimulated ? ' (simulado)' : '') + '</strong>' +
            '<small>' + (payOpts.onlineSimulated
              ? 'Demonstração: confirma sem cobrar dinheiro real.'
              : 'Pix ou cartão no checkout seguro da InfinitePay. Confirmação automática após o pagamento.') + '</small></span></label>'
          : '<div class="payment-option payment-option-disabled" aria-disabled="true">' +
            '<span><strong>' + icon('pix','ico-inline') + ' Pagar online indisponível</strong>' +
            '<small>' + esc(payOpts.onlineAutomaticReason || 'O restaurante ainda não configurou o checkout automático.') + '</small></span></div>') +
        (canManualPix
          ? '<label class="payment-option"><input type="radio" name="paymentMethod" value="pix_manual"' + (paymentMethod === 'pix_manual' ? ' checked' : '') + '>' +
            '<span><strong>' + icon('qr','ico-inline') + ' Pagar com Pix manual' + (payOpts.manualPixSimulated ? ' (simulado)' : '') + '</strong>' +
            '<small>' + (payOpts.manualPixSimulated
              ? 'Demonstração: não pague o QR/copia e cola. Clique em “Já paguei” e confirme no Kanban para testar.'
              : 'QR Code e Pix copia e cola de qualquer banco' + (payOpts.manualPixBank ? ' (' + esc(payOpts.manualPixBank) + ')' : '') +
                '. Depois de pagar, clique em “Já paguei” e o restaurante confirma o recebimento.') + '</small></span></label>'
          : '') +
        '<label class="payment-option"><input type="radio" name="paymentMethod" value="balcao"' +
          (paymentMethod === 'balcao' ? ' checked' : '') + '>' +
          '<span><strong>' + icon('wallet','ico-inline') + ' Pagar no balcão</strong>' +
          '<small>Envia o pedido agora e você paga no restaurante.</small></span></label>' +
      '</fieldset>' +
      '<div class="totals" id="checkout-totals"></div>' +
      '<button class="btn btn-brand btn-block" type="submit" id="send-order">Finalizar pedido</button>' +
      '<p class="muted small center" style="margin-top:.7rem" id="payment-help"></p>' +
      '</form>', true);
    const form = $('#checkout-form', m);
    const totals = () => {
      const subtotal = cartTotal();
      const fee = type === 'delivery' ? deliveryFee : 0;
      let discount = 0;
      if (coupon) {
        if (coupon.type === 'free_delivery') discount = fee;
        else if (coupon.type === 'fixed') discount = Math.min(subtotal, num(coupon.value) / 100);
        else discount = subtotal * num(coupon.value) / 100;
      }
      return { subtotal: subtotal, fee: fee, discount: discount, total: Math.max(0, subtotal + fee - discount) };
    };
    const renderCart = () => {
      $('#cart-lines', m).innerHTML = cart.length ? cart.map((i, idx) =>
        '<div class="cart-line"><div style="flex:1"><strong>' + i.qty + '× ' + esc(i.name) + '</strong>' +
        (i.addons.length ? '<br><span class="muted small">+ ' + i.addons.map((a) => esc(a.name)).join(', ') + '</span>' : '') +
        (i.notes ? '<br><span class="small note-line">' + icon('note','ico-inline') + ' ' + esc(i.notes) + '</span>' : '') +
        '</div><strong>' + money(i.unit * i.qty) + '</strong>' +
        '<button type="button" class="icon-btn" data-remove="' + idx + '" aria-label="Remover ' + esc(i.name) + '">' + icon('close') + '</button></div>').join('')
        : '<p class="muted center" style="padding:1rem">Carrinho vazio.</p>';
      $$('[data-remove]', m).forEach((b) => b.onclick = () => {
        cart.splice(Number(b.dataset.remove), 1);
        updateFab();
        if (!cart.length) closeModal(); else { renderCart(); renderTotals(); }
      });
    };
    const renderTotals = () => {
      const t = totals();
      $('#checkout-totals', m).innerHTML =
        '<div class="row"><span>Subtotal</span><span>' + money(t.subtotal) + '</span></div>' +
        (t.fee ? '<div class="row"><span>Taxa de entrega</span><span>' + money(t.fee) + '</span></div>' : '') +
        (t.discount ? '<div class="row"><span>Desconto do cupom</span><span>− ' + money(t.discount) + '</span></div>' : '') +
        '<div class="row grand"><span>Total</span><span>' + money(t.total) + '</span></div>';
      const sendBtn = $('#send-order', m);
      if (sendBtn && !sendBtn.disabled) sendBtn.textContent = 'Finalizar pedido · ' + money(t.total);
    };
    const renderTypeFields = () => {
      const currentTable = $('input[name="table"]', m);
      if (currentTable) tableInput = currentTable.value;
      $('#table-field', m).innerHTML = type === 'mesa'
        ? field('Número da mesa *', '<input name="table" required maxlength="20" placeholder="Ex.: 07 ou MESA-7" value="' + esc(tableInput) + '">') : '';
      const tableField = $('input[name="table"]', m);
      if (tableField) tableField.oninput = () => { tableInput = tableField.value; };
      $('#address-field', m).innerHTML = type === 'delivery'
        ? field('Endereço de entrega *', '<input name="address" required maxlength="200" placeholder="Rua, número, bairro e referência">') : '';
      renderTotals();
    };
    const renderPayment = () => {
      const help = $('#payment-help', m);
      const btn = $('#send-order', m);
      if (help) help.textContent = paymentMethod === 'online'
        ? (payOpts.onlineSimulated
          ? 'Demonstração: ao finalizar, o pagamento online é simulado e confirmado sem cobrar dinheiro real.'
          : 'Ao finalizar, abrimos o checkout para pagar com Pix ou cartão. Se não concluir, o pedido fica aguardando pagamento e você pode tentar de novo ou trocar a forma de pagamento.')
        : paymentMethod === 'pix_manual'
          ? (payOpts.manualPixSimulated
            ? 'Demonstração: mostramos o Pix simulado. Não pague de verdade; clique em “Já paguei” e confirme no Kanban.'
            : 'Ao finalizar, mostramos o QR Code e o Pix copia e cola. Pague no app do seu banco, clique em “Já paguei” e aguarde o restaurante confirmar.')
          : 'Ao finalizar, seu pedido vai direto para a cozinha e você paga no balcão.';
      if (btn) btn.textContent = 'Finalizar pedido · ' + money(totals().total);
    };
    $$('input[name="paymentMethod"]', m).forEach((radio) => radio.onchange = () => {
      paymentMethod = radio.value;
      renderPayment();
    });
    $$('#type-seg button', m).forEach((b) => b.onclick = () => {
      type = b.dataset.type;
      $$('#type-seg button', m).forEach((x) => x.classList.toggle('active', x === b));
      renderTypeFields();
    });
    $('#apply-coupon', m).onclick = () => {
      const code = String(form.coupon.value || '').trim().toUpperCase();
      const msg = $('#coupon-msg', m);
      if (!code) { coupon = null; msg.textContent = ''; renderTotals(); return; }
      const found = pub.promotions.find((p) =>
        String(pick(p, ['code', 'coupon'], '')).toUpperCase() === code && p.active !== false);
      if (!found) {
        coupon = null;
        msg.innerHTML = '<span style="color:#f0a79c">Cupom não encontrado. Confira o código — a validação final é feita ao enviar o pedido.</span>';
      } else if ((cents(found.minOrderCents) || num(found.minOrder)) > cartTotal()) {
        coupon = null;
        msg.innerHTML = '<span style="color:#f0a79c">Este cupom vale para pedidos a partir de ' +
          money(cents(found.minOrderCents) || num(found.minOrder)) + '.</span>';
      } else {
        coupon = found;
        msg.innerHTML = '<span style="color:#b7dca6">Cupom aplicado: ' + esc(promoSummary(found)) + '</span>';
      }
      renderTotals();
    };
    renderCart();
    renderTypeFields();
    renderPayment();
    form.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const t = totals();
      if (minOrder && t.subtotal < minOrder) {
        showError($('#checkout-error', m), new ApiError(400, 'min_order',
          'O pedido mínimo é ' + money(minOrder) + '. Adicione mais um item para continuar.'));
        return;
      }
      const payload = {
        type: type,
        customerName: String(fd.get('customerName') || '').trim(),
        customerPhone: String(fd.get('customerPhone') || '').trim(),
        address: String(fd.get('address') || '').trim(),
        coupon: String(fd.get('coupon') || '').trim().toUpperCase() || undefined,
        paymentMethod: paymentMethod,
        notes: String(fd.get('notes') || '').trim(),
        items: cart.map((i) => ({ productId: i.productId, quantity: i.qty, addons: i.addons, notes: i.notes }))
      };
      if (type === 'mesa') {
        const tableValue = String(fd.get('table') || tableInput || '').trim();
        payload.table = tableValue;
        payload.mesa = tableValue;
      }
      const btn = $('#send-order', m);
      setBusy(btn, true, paymentMethod === 'online' ? 'Finalizando e abrindo checkout…' : paymentMethod === 'pix_manual' ? 'Gerando seu Pix…' : 'Finalizando pedido…');
      try {
        const data = await api('/api/public/' + encodeURIComponent(slug) + '/orders', { method: 'POST', body: payload });
        const order = (data && (data.order || data)) || {};
        const code = pick(order, ['code', 'number', 'id'], '');
        const token = pick(order, ['token', 'trackingToken', 'accessToken'], pick(data || {}, ['token'], ''));
        cart.length = 0;
        updateFab();
        if (paymentMethod === 'online') {
          try {
            const pay = await api('/api/public/' + encodeURIComponent(slug) + '/orders/' +
              encodeURIComponent(code) + '/pay', { method: 'POST', body: { token: token } });
            const url = pick(pay || {}, ['checkoutUrl', 'url', 'paymentUrl'], '');
            if (url && safeUrl(url)) { location.href = url; return; }
            if (pay && pay.simulated) {
              closeModal();
              toast('Pagamento online simulado confirmado. Nenhum dinheiro real foi cobrado.');
              viewTracking(slug, code, token, pub);
              return;
            }
            throw new Error('O checkout não abriu agora.');
          } catch (payErr) {
            closeModal();
            toast('Pedido criado e aguardando pagamento. Tente pagar de novo ou troque para o balcão.', true);
            viewTracking(slug, code, token, pub);
            return;
          }
        }
        closeModal();
        toast(paymentMethod === 'pix_manual'
          ? (payOpts.manualPixSimulated ? 'Pedido criado. Pix simulado: não pague, clique em “Já paguei”.' : 'Pedido criado. Pague o Pix e clique em “Já paguei”.')
          : 'Pedido enviado! Pague no balcão.');
        viewTracking(slug, code, token, pub);
      } catch (err) {
        showError($('#checkout-error', m), err);
        setBusy(btn, false);
        renderPayment();
      }
    };
  }

  const agentFab = $('#agent-fab');
  if (agentFab) agentFab.onclick = () => agentChatModal(slug, name, pub);
  /* Se voltou de um pedido (link de acompanhamento), abre o status. */
  const trackCode = params.get('pedido');
  const trackToken = params.get('token');
  const paymentNsu = params.get('order_nsu');
  if (trackCode && paymentNsu) {
    api('/api/payment/status?order_nsu=' + encodeURIComponent(paymentNsu) +
      (params.get('transaction_nsu') ? '&transaction_nsu=' + encodeURIComponent(params.get('transaction_nsu')) : '') +
      (params.get('slug') ? '&slug=' + encodeURIComponent(params.get('slug')) : ''))
      .catch(() => null)
      .then(() => viewTracking(slug, trackCode, trackToken || '', pub));
  } else if (trackCode) viewTracking(slug, trackCode, trackToken || '', pub);
}

function agentChatModal(slug, restaurantName, pub) {
  const r = (pub && pub.restaurant) || {};
  const wa = r.enterprise && r.enterprise.whatsappAgent || {};
  const phone = wa.phone || r.whatsapp || '';
  const connected = ['conectado', 'ativo'].includes(String(wa.status || '').toLowerCase());
  const m = openModal(modalHead('Agente no WhatsApp', restaurantName + ' · responde com dados reais e manda o link do cardápio/pedido.') +
    (phone ? '<p style="margin-bottom:.8rem"><a class="btn btn-brand btn-block" target="_blank" rel="noopener" href="' +
      esc(waLink(phone, 'Olá! Quero ver o cardápio e fazer um pedido.')) + '">' + icon('message') +
      (connected ? 'Conversar no WhatsApp' : 'Chamar no WhatsApp') + '</a></p>' : '') +
    '<div class="chat-box" id="chat-box"><div class="chat-msg">Olá! Posso ajudar com o cardápio, horários, entrega e pagamento. O que você quer saber?</div></div>' +
    '<form id="chat-form" style="display:flex;gap:.6rem;margin-top:.8rem">' +
    '<input id="chat-input" maxlength="500" placeholder="Pergunte aqui…" aria-label="Sua pergunta" autocomplete="off">' +
    '<button class="btn btn-brand" type="submit">Enviar</button></form>');
  const boxEl = $('#chat-box', m);
  const addMsg = (text, mine) => {
    const div = document.createElement('div');
    div.className = 'chat-msg' + (mine ? ' me' : '');
    div.textContent = text;
    boxEl.appendChild(div);
    boxEl.scrollTop = boxEl.scrollHeight;
    return div;
  };
  $('#chat-form', m).onsubmit = async (e) => {
    e.preventDefault();
    const input = $('#chat-input', m);
    const message = input.value.trim();
    if (!message) return;
    input.value = '';
    addMsg(message, true);
    const typing = addMsg('Digitando…', false);
    try {
      const data = await api('/api/public/' + encodeURIComponent(slug) + '/whatsapp-agent',
        { method: 'POST', body: { message: message, channel: 'whatsapp' } });
      typing.textContent = pick(data || {}, ['reply', 'answer', 'message', 'text'],
        'Não consegui responder agora. Chame a equipe pelo WhatsApp do restaurante, por favor.');
    } catch (err) {
      typing.textContent = err.message;
    }
    boxEl.scrollTop = boxEl.scrollHeight;
  };
}

/* Acompanhamento do pedido com polling + pagamento online/balcão */
function viewTracking(slug, code, token, pub) {
  const name = pick(pub.restaurant, ['restaurantName', 'name'], 'Restaurante');
  let timer = null;
  const m = openModal(modalHead('Pedido #' + code, name) +
    '<div id="track-body"><div class="spinner" role="status" aria-label="Buscando seu pedido"></div></div>');
  const body = $('#track-body', m);
  const stop = () => clearInterval(timer);
  const observer = new MutationObserver(() => { if (!document.body.contains(m)) { stop(); observer.disconnect(); } });
  observer.observe(document.body, { childList: true, subtree: true });
  const load = async () => {
    try {
      const data = await api('/api/public/' + encodeURIComponent(slug) + '/orders/' +
        encodeURIComponent(code) + (token ? '?token=' + encodeURIComponent(token) : ''));
      const order = (data && (data.order || data)) || {};
      const status = normStatus(order.status);
      const steps = ['novo', 'aceito', 'preparando', 'pronto', 'entregue'];
      const idx = steps.indexOf(status);
      const paid = order.paid === true || ['paid', 'pago'].includes(String(order.paymentStatus || '').toLowerCase());
      const awaitingOnline = !paid && order.paymentMethod === 'online' && status !== 'cancelado';
      const restNow = (data && data.restaurant) || pub.restaurant || {};
      const payOpts = restNow.paymentOptions || pub.paymentOptions || {};
      const canPay = (payOpts.onlineAutomatic !== undefined ? payOpts.onlineAutomatic
        : publicHasFeature(pub, 'onlinePayment')) && !paid && status !== 'cancelado';
      const canManualPix = (payOpts.manualPix !== undefined ? payOpts.manualPix
        : publicHasFeature(pub, 'manualPix')) && !paid && status !== 'cancelado';
      const manual = order.manualPix || null;
      const manualPending = !paid && order.paymentMethod === 'pix_manual'
        && ['pendente_pix', 'aguardando_confirmacao_pix'].includes(order.paymentStatus);
      const manualProblem = !paid && order.paymentMethod === 'pix_manual'
        && ['recusado_pix', 'expirado_pix'].includes(order.paymentStatus);
      body.innerHTML =
        (status === 'cancelado'
          ? '<div class="alert alert-error">Este pedido foi cancelado. Se precisar, fale com o restaurante.</div>'
          : '<div class="status-steps">' + steps.map((s, i) =>
              '<div class="st' + (i <= idx ? ' done' : '') + '">' + esc(statusLabel(s).split(' /')[0]) + '</div>').join('') + '</div>' +
            '<p class="center"><strong>' + esc(statusLabel(status)) + '</strong>' +
            (order.estimatedMinutes ? ' · previsão de ' + esc(order.estimatedMinutes) + ' min' : '') + '</p>') +
        '<div class="tbl-wrap" style="margin-top:1rem"><table class="tbl"><tbody>' +
          orderItems(order).map((i) => '<tr><td>' + num(pick(i, ['quantity', 'qty'], 1)) + '× ' +
            esc(pick(i, ['name', 'productName', 'title'], 'Item')) + '</td><td style="text-align:right">' +
            money(orderItemTotal(i)) + '</td></tr>').join('') +
        '</tbody></table></div>' +
        '<div class="totals"><div class="row grand"><span>Total</span><span>' + money(orderTotal(order)) + '</span></div></div>' +
        '<p class="center">' + (order.demo ? '<span class="badge badge-warn">Pedido de demonstração</span> ' : '') +
          '<span class="badge ' + (paid ? 'badge-ok' : 'badge-warn') + '">' +
          (paid ? icon('check','ico-inline') + ' ' : '') +
          esc(order.paymentLabel || (paid ? 'Pago online' : awaitingOnline ? 'Aguardando pagamento online' : 'Pagar no balcão')) +
          '</span></p>' +
        (awaitingOnline ? '<div class="alert alert-info" role="status" style="margin-top:1rem">Seu pedido está aguardando o pagamento online. ' +
          'Você pode tentar de novo ou trocar a forma de pagamento, sem perder o pedido.</div>' : '') +
        (manualPending && manual ? '<section class="manual-pix-box" aria-label="Pagamento Pix manual">' +
          '<h3>' + (manual.simulated ? 'Pix manual simulado — não pague' : 'Pague com Pix') + '</h3>' +
          '<p class="muted">Valor exato: <strong>' + money(orderTotal(order)) + '</strong> · Recebedor: ' +
            esc(manual.receiverName || '') + (manual.bank ? ' · ' + esc(manual.bank) : '') + '</p>' +
          (manual.qrSvg && String(manual.qrSvg).startsWith('<svg')
            ? '<div class="qr-box manual-pix-qr">' + manual.qrSvg + '</div>' : '') +
          '<label class="field"><span>Pix copia e cola</span>' +
          '<textarea id="manual-pix-code" readonly rows="3">' + esc(manual.brCode || '') + '</textarea></label>' +
          '<button class="btn btn-ghost btn-block" id="copy-manual-pix">Copiar código Pix</button>' +
          '<p class="muted small" style="margin-top:.7rem">Chave: ' + esc(manual.keyMasked || '') +
            ' · Txid: <code>' + esc(manual.txid || '') + '</code>' +
            (manual.expiresAt ? ' · Válido até ' + esc(fmtDateTime(manual.expiresAt)) : '') + '</p>' +
          (order.paymentStatus === 'aguardando_confirmacao_pix'
            ? '<div class="alert alert-info" role="status">Você avisou que pagou. Aguarde o restaurante confirmar o recebimento — o pedido só marca pago depois dessa confirmação.</div>'
            : '<p class="muted small">' + (manual.simulated
              ? 'Demonstração: clique em “Já paguei” e confirme no Kanban. Nenhum dinheiro real deve ser enviado.'
              : 'Depois de pagar no app do seu banco, clique em “Já paguei”.') + '</p>') +
          '</section>' : '') +
        (manualProblem ? '<div class="alert alert-error" role="alert" style="margin-top:1rem">' +
          (order.paymentStatus === 'expirado_pix'
            ? 'Esse Pix expirou. Gere um novo Pix ou troque a forma de pagamento.'
            : 'O restaurante não confirmou esse Pix' + (manual && manual.rejectionReason ? ': ' + esc(manual.rejectionReason) : '') +
              '. Gere um novo Pix, fale com a equipe ou troque a forma de pagamento.') + '</div>' : '') +
        '<div style="display:grid;gap:.6rem;margin-top:1rem">' +
          (manualPending && order.paymentStatus === 'pendente_pix'
            ? '<button class="btn btn-brand btn-block" id="manual-pix-claim">' + icon('check') + 'Já paguei</button>' : '') +
          (manualPending && restNow.whatsapp
            ? '<a class="btn btn-ghost btn-block" target="_blank" rel="noopener" href="' +
              esc(waLink(restNow.whatsapp, 'Olá! Paguei o Pix do pedido ' + code + ' (' + money(orderTotal(order)) + '). Vou enviar o comprovante por aqui.')) +
              '">' + icon('message') + 'Enviar comprovante pelo WhatsApp</a>' : '') +
          (canPay && order.paymentMethod !== 'pix_manual' ? '<button class="btn btn-brand btn-block" id="pay-order">' + icon('pix') +
            (awaitingOnline ? 'Tentar pagar online de novo' : 'Pagar online com Pix ou cartão') + '</button>' : '') +
          (canPay && (manualPending || manualProblem)
            ? '<button class="btn btn-ghost btn-block" id="pay-order">' + icon('pix') + 'Trocar para pagar online</button>' : '') +
          (canManualPix && order.paymentMethod !== 'pix_manual'
            ? '<button class="btn btn-ghost btn-block" id="pay-manual-pix">' + icon('qr') + 'Pagar com Pix manual</button>' : '') +
          (manualProblem && canManualPix
            ? '<button class="btn btn-brand btn-block" id="pay-manual-pix">' + icon('qr') + 'Gerar novo Pix manual</button>' : '') +
          ((awaitingOnline || manualPending || manualProblem)
            ? '<button class="btn btn-ghost btn-block" id="pay-counter">' + icon('wallet') +
              'Trocar para pagar no balcão</button>' : '') +
          '<button class="btn btn-ghost btn-block" id="copy-track">Copiar link de acompanhamento</button>' +
          '<button class="btn btn-ghost btn-block" data-close-modal>Voltar ao cardápio</button>' +
        '</div>';
      const payBtn = $('#pay-order', body);
      if (payBtn) payBtn.onclick = async () => {
        setBusy(payBtn, true, 'Abrindo pagamento…');
        try {
          const pay = await api('/api/public/' + encodeURIComponent(slug) + '/orders/' +
            encodeURIComponent(code) + '/pay', { method: 'POST', body: { token: token } });
          const url = pick(pay || {}, ['checkoutUrl', 'url', 'paymentUrl'], '');
          if (url && safeUrl(url)) { location.href = url; return; }
          if (pay && pay.simulated) {
            toast('Pagamento online simulado confirmado. Nenhum dinheiro real foi cobrado.');
            load();
            return;
          }
          toast('O link de pagamento não veio. Tente de novo ou pague no restaurante.', true);
        } catch (e) { toast(e.message, true); }
        setBusy(payBtn, false);
      };
      const counterBtn = $('#pay-counter', body);
      if (counterBtn) counterBtn.onclick = async () => {
        setBusy(counterBtn, true, 'Trocando…');
        try {
          await api('/api/public/' + encodeURIComponent(slug) + '/orders/' +
            encodeURIComponent(code) + '/payment-method',
            { method: 'POST', body: { token: token, paymentMethod: 'balcao' } });
          toast('Pronto: você paga no balcão.');
          load();
        } catch (e) { toast(e.message, true); setBusy(counterBtn, false); }
      };
      const copyPixBtn = $('#copy-manual-pix', body);
      if (copyPixBtn) copyPixBtn.onclick = () => copyText(manual ? manual.brCode : '', 'Código Pix copiado!');
      const claimBtn = $('#manual-pix-claim', body);
      if (claimBtn) claimBtn.onclick = async () => {
        setBusy(claimBtn, true, 'Avisando o restaurante…');
        try {
          await api('/api/public/' + encodeURIComponent(slug) + '/orders/' +
            encodeURIComponent(code) + '/pix-manual-claim',
            { method: 'POST', body: { token: token } });
          toast('Aviso enviado. Aguarde o restaurante confirmar o Pix.');
          load();
        } catch (e) { toast(e.message, true); setBusy(claimBtn, false); }
      };
      const manualBtn = $('#pay-manual-pix', body);
      if (manualBtn) manualBtn.onclick = async () => {
        setBusy(manualBtn, true, 'Gerando Pix…');
        try {
          await api('/api/public/' + encodeURIComponent(slug) + '/orders/' +
            encodeURIComponent(code) + '/payment-method',
            { method: 'POST', body: { token: token, paymentMethod: 'pix_manual' } });
          toast('Pix gerado. Pague e clique em “Já paguei”.');
          load();
        } catch (e) { toast(e.message, true); setBusy(manualBtn, false); }
      };
      $('#copy-track', body).onclick = () => copyText(
        location.origin + '/cardapio/' + slug + '?pedido=' + encodeURIComponent(code) +
        (token ? '&token=' + encodeURIComponent(token) : ''), 'Link de acompanhamento copiado!');
      if (status === 'entregue' || status === 'cancelado') stop();
    } catch (e) {
      body.innerHTML = '<div class="alert alert-error" role="alert">' + esc(e.message) + '</div>' +
        '<button class="btn btn-ghost btn-block" data-close-modal>Voltar ao cardápio</button>';
      stop();
    }
  };
  load();
  timer = setInterval(() => { if (!document.hidden) load(); }, 12000);
}

/* ================================================================
   5. SITE PÚBLICO  /site/:slug
   ================================================================ */
async function viewPublicSite(slug) {
  loading();
  let pub;
  try {
    pub = publicDataNormalize(await api('/api/public/' + encodeURIComponent(slug)));
  } catch (e) {
    app.innerHTML = publicHeader() + '<main class="auth-shell center"><div class="card">' +
      '<h2>Site não encontrado</h2><p class="muted" style="margin-top:.6rem">' + esc(e.message) + '</p>' +
      '<a class="btn btn-gold" href="/" style="margin-top:1.2rem">Conhecer o Arante Softweres</a></div></main>' + publicFooter();
    bindPublicBurger();
    return;
  }
  const r = pub.restaurant;
  const name = pick(r, ['restaurantName', 'name'], 'Restaurante');
  applyBrand(r.brandColor, r.accentColor);
  document.title = name + (r.address ? ' — ' + r.address : '');
  const logo = safeUrl(pick(r, ['logo', 'logoUrl'], ''));
  const cover = safeUrl(pick(r, ['cover', 'coverUrl'], ''));
  const featured = pub.products.filter((p) => p.featured && p.available !== false);
  const highlights = (featured.length ? featured : pub.products.filter((p) => p.available !== false)).slice(0, 6);
  app.innerHTML =
    '<header class="topbar"><a class="brand-mark" href="/site/' + esc(slug) + '">' +
      brandSeal(logo) +
      '<span class="brand-name">' + esc(name) + '</span></a>' +
      '<nav class="topnav"><a href="#destaques">Destaques</a><a href="#visite">Visite</a>' +
      '<a class="btn btn-brand btn-sm" href="/cardapio/' + esc(slug) + '">Ver cardápio e pedir</a></nav>' +
      '<button class="burger only-mobile" id="site-burger" aria-label="Abrir menu" aria-haspopup="true">' + icon('menu', 'ico-nav') + '</button></header>' +
    '<main><section class="site-hero">' +
      (cover ? '<img class="cover" src="' + esc(cover) + '" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">' : '') +
      '<div class="shade" style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,8,4,.2),rgba(10,8,4,.9) 80%)"></div>' +
      '<div class="menu-hero-inner" style="padding-bottom:3rem">' +
        (logo ? '<img class="menu-logo" src="' + esc(logo) + '" alt="Logo de ' + esc(name) + '">' : '') +
        '<p class="eyebrow">Bem-vindo</p><h1>' + esc(name) + '</h1>' +
        '<p style="color:var(--cream-2);max-width:560px;margin:1rem 0 1.6rem">' +
          esc(pick(r, ['description', 'about', 'slogan'], 'Sabor, cuidado e aquele atendimento que faz você voltar. Veja o cardápio e peça direto da mesa ou para retirar.')) + '</p>' +
        '<div class="hero-cta"><a class="btn btn-brand" href="/cardapio/' + esc(slug) + '">Ver cardápio e pedir</a>' +
        (r.whatsapp ? '<a class="btn btn-ghost" target="_blank" rel="noopener" href="' + esc(waLink(r.whatsapp, 'Olá! Vim pelo site de vocês.')) + '">Falar no WhatsApp</a>' : '') +
        '</div></div></section>' +
    (highlights.length ? '<section class="section" id="destaques"><div class="wrap">' +
      '<p class="eyebrow center">Da nossa cozinha</p><h2 class="center" style="margin:.6rem 0 2.2rem">Destaques da casa</h2>' +
      '<div class="grid grid-3">' + highlights.map((p) => {
        const media = productMedia(p);
        return '<article class="card" style="padding:0;overflow:hidden">' +
          (media ? (isVideoUrl(media)
            ? '<video src="' + esc(media) + '" muted playsinline loop preload="none" style="width:100%;height:190px;object-fit:cover"></video>'
            : '<img src="' + esc(media) + '" alt="' + esc(p.name) + '" loading="lazy" decoding="async" style="width:100%;height:190px;object-fit:cover">') : '') +
          '<div style="padding:1.2rem"><h3>' + esc(p.name) + '</h3>' +
          (p.description ? '<p class="muted" style="margin:.4rem 0">' + esc(p.description) + '</p>' : '') +
          '<p style="color:var(--accent);font-weight:800">' + money(productPrice(p)) + '</p></div></article>';
      }).join('') + '</div>' +
      '<p class="center" style="margin-top:2rem"><a class="btn btn-brand" href="/cardapio/' + esc(slug) + '">Ver cardápio completo</a></p>' +
      '</div></section>' : '') +
    '<section class="section" id="visite" style="background:var(--bg-2);border-top:1px solid var(--border-soft)"><div class="wrap">' +
      '<p class="eyebrow center">Visite</p><h2 class="center" style="margin:.6rem 0 2rem">Onde e quando</h2>' +
      '<div class="grid grid-3">' +
        '<div class="card center"><div class="info-ico">' + icon('pin','ico-lg') + '</div><h3 style="margin:.5rem 0">Endereço</h3>' +
          '<p class="muted">' + esc(r.address || 'Consulte pelo WhatsApp') + '</p></div>' +
        '<div class="card center"><div class="info-ico">' + icon('clock','ico-lg') + '</div><h3 style="margin:.5rem 0">Horários</h3>' +
          '<p class="muted">' + esc(typeof r.hours === 'string' && r.hours ? r.hours : 'Consulte pelo WhatsApp') + '</p></div>' +
        '<div class="card center"><div class="info-ico">' + icon('phone','ico-lg') + '</div><h3 style="margin:.5rem 0">Contato</h3>' +
          '<p class="muted">' + (r.whatsapp ? esc(r.whatsapp) + '<br>' : '') +
          (r.instagram ? '<a target="_blank" rel="noopener" href="https://instagram.com/' + esc(String(r.instagram).replace(/^@/, '')) + '">@' + esc(String(r.instagram).replace(/^@/, '')) + '</a>' : '') + '</p></div>' +
      '</div></div></section></main>' +
    '<footer class="footer"><div class="wrap" style="display:flex;flex-wrap:wrap;gap:1rem;justify-content:space-between">' +
      '<span><strong style="color:var(--cream)">' + esc(name) + '</strong></span>' +
      '<span>Site por <a href="/">Arante Softweres — Cardápios Inteligentes</a></span></div></footer>';
  $('#site-burger').onclick = () => openDrawer(
    '<div class="drawer-head"><span class="brand-mark">' + brandSeal(logo) +
      '<span class="brand-name">' + esc(name) + '</span></span>' +
      '<button class="icon-btn" data-close aria-label="Fechar menu">' + icon('close') + '</button></div>' +
    '<a class="nav-item" href="#destaques">Destaques</a><a class="nav-item" href="#visite">Visite</a>' +
    '<div class="nav-sep"></div>' +
    '<a class="btn btn-brand btn-block" href="/cardapio/' + esc(slug) + '">Ver cardápio e pedir</a>');
}

/* ---------------- roteador ---------------- */
function route() {
  closeDrawer();
  closeModal();
  clearInterval(kanbanTimer);
  window.onhashchange = null;
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const menuMatch = path.match(/^\/cardapio\/([^/]+)$/);
  const siteMatch = path.match(/^\/site\/([^/]+)$/);
  if (path === '/') viewSales();
  else if (path === '/cadastro') viewRegister();
  else if (path === '/entrar' || path === '/login') viewLogin();
  else if (path === '/recuperar') viewRecover();
  else if (path === '/convite') viewInvite();
  else if (path === '/pagamento/retorno' || path === '/pagamento' || path === '/retorno') viewPaymentReturn();
  else if (path === '/painel' || path.startsWith('/painel/')) viewPanel();
  else if (menuMatch) viewPublicMenu(decodeURIComponent(menuMatch[1]));
  else if (siteMatch) viewPublicSite(decodeURIComponent(siteMatch[1]));
  else {
    resetBrand();
    app.innerHTML = publicHeader() + '<main class="auth-shell center"><div class="card">' +
      '<h2>Página não encontrada</h2><p class="muted" style="margin:.6rem 0 1.2rem">O endereço que você abriu não existe por aqui.</p>' +
      '<a class="btn btn-gold" href="/">Voltar ao início</a></div></main>' + publicFooter();
    bindPublicBurger();
  }
  window.scrollTo({ top: 0 });
}
window.addEventListener('popstate', route);
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.origin);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/vendor/')) return;
  /* âncoras da mesma página (categorias, seções) usam o comportamento nativo */
  if (url.pathname === location.pathname && url.hash) return;
  e.preventDefault();
  history.pushState(null, '', url.pathname + url.search + url.hash);
  route();
});

export function startCardapios() {
  if (started) return;
  started = true;
  app = $('#app');
  route();
}
