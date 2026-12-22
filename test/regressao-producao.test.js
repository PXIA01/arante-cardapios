'use strict';
/* Regressão dos bugs de produção (2026-12-21):
 * 1. Cardápio público mostrava produtos do seed a R$ 0,00 / "Esgotado"
 *    (frontend lia p.price e tratava stock null como 0; API usa
 *    priceCents e stock null = ilimitado).
 * 2. QR de mesa sem /vendor/qrcode.js no build Netlify (e qrSvg nulo com
 *    ativação pendente).
 * 3. Aba Planos quebrava ("Não foi possível carregar"): currentPlanId lia
 *    session.plan.plan (objeto) como id e planById devolvia undefined. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { MemoryStore } = require('../lib/store');

const root = path.join(__dirname, '..');
const front = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');

function makeApp() {
  const amounts = new Map();
  const fetchImpl = async (url, opts = {}) => {
    const payload = JSON.parse(opts.body || '{}');
    const reply = (data) => ({ ok: true, status: 200, text: async () => JSON.stringify(data) });
    if (String(url).endsWith('/links')) {
      amounts.set(payload.order_nsu, payload.items[0].price);
      return reply({ url: `https://checkout.infinitepay.io/pay/${payload.order_nsu}`, slug: `slug-${payload.order_nsu}` });
    }
    if (String(url).endsWith('/payment_check')) {
      const amount = amounts.get(payload.order_nsu);
      return reply({ success: true, paid: true, amount, paid_amount: amount });
    }
    throw new Error(`fetch inesperado: ${url}`);
  };
  const app = createApp({
    store: new MemoryStore(),
    now: () => new Date('2026-12-21T15:00:00.000Z'),
    env: { INFINITEPAY_HANDLE: 'arantedev', PUBLIC_URL: 'https://exemplo.test', TZ_NAME: 'America/Boa_Vista' },
    fetchImpl, rateLimit: { max: 1000, windowMs: 3600000 }, publicRateLimit: { max: 1000, windowMs: 3600000 },
  });
  async function call(method, rawPath, { body, cookie } = {}) {
    const [p, qs] = rawPath.split('?');
    const res = await app.handle({
      method, path: p, query: Object.fromEntries(new URLSearchParams(qs || '')),
      headers: {
        host: 'exemplo.test',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
      },
      body, ip: '127.0.0.1',
    });
    const sc = res.headers && res.headers['set-cookie'];
    return { ...res, cookie: sc ? sc.split(';')[0] : cookie };
  }
  let seq = 0;
  async function register(plan = 'empresarial') {
    seq += 1;
    const reg = await call('POST', '/api/register', {
      body: {
        plan, restaurantName: `Casa ${seq}`, slug: `casa-${seq}`, ownerName: 'Dona',
        email: `casa${seq}@exemplo.test`, password: 'senha-segura-123', whatsapp: '92999990000',
      },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    return { cookie: reg.cookie, slug: `casa-${seq}` };
  }
  async function activate(r) {
    const co = await call('POST', '/api/checkout', { cookie: r.cookie, body: { kind: 'activation' } });
    const wh = await call('POST', '/api/webhooks/infinitepay', {
      body: { order_nsu: co.body.order_nsu, transaction_nsu: 'tx', invoice_slug: `slug-${co.body.order_nsu}` },
    });
    assert.equal(wh.body.paid, true);
  }
  return { call, register, activate };
}

test('seed pendente: modo demonstração prova pedido completo marcado demo', async () => {
  const h = makeApp();
  const r = await h.register('empresarial'); // pendente de ativação paga
  const seed = await h.call('POST', '/api/seed', { cookie: r.cookie, body: { demo: true } });
  assert.equal(seed.status, 200, JSON.stringify(seed.body));

  const pub = await h.call('GET', `/api/public/${r.slug}?mesa=MESA-1`);
  assert.equal(pub.status, 200);
  assert.ok(pub.body.products.length >= 8);
  for (const p of pub.body.products) {
    assert.ok(p.priceCents > 0, `${p.name} sem preço`);
    assert.equal(p.price, p.priceCents / 100);
    assert.equal(p.available, true, `${p.name} indisponível`);
    assert.equal(p.stock, null, `${p.name} estoque deveria ser ilimitado (null)`);
  }
  const tambaqui = pub.body.products.find((p) => p.name === 'Tambaqi na brasa');
  assert.equal(tambaqui.priceCents, 7990);
  assert.equal(tambaqui.priceLabel, 'R$ 79,90');
  assert.equal(pub.body.restaurant.demoMode, true);
  assert.equal(pub.body.restaurant.acceptingOrders, true);
  assert.equal(pub.body.restaurant.pausedMessage, '');
  assert.equal(pub.body.features.pagamentoOnline, true);

  // QR da mesa existe mesmo pendente (imprimir cartão não depende do plano).
  const tables = await h.call('GET', '/api/tables', { cookie: r.cookie });
  assert.ok(tables.body.tables.length >= 5);
  // Lista leve (sem um SVG por mesa); QR sob demanda com ?qr=1.
  for (const t of tables.body.tables) assert.equal(t.qrSvg, null);
  const tablesQr = await h.call('GET', '/api/tables?qr=1', { cookie: r.cookie });
  for (const t of tablesQr.body.tables) {
    assert.match(t.qrSvg || '', /<svg/, `mesa ${t.code} sem QR`);
    assert.match(t.url, new RegExp(`\\?mesa=${t.code}$`));
  }

  // Pedido de demonstração: fluxo completo liberado, marcado demo.
  const order = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: {
      type: 'mesa', table: 'MESA-1', mesa: 'MESA-1',
      customerName: 'Ana', customerPhone: '92999991111',
      items: [{ productId: tambaqui.id, quantity: 1, addons: [], notes: '' }],
    },
  });
  assert.equal(order.status, 201, JSON.stringify(order.body));
  assert.equal(order.body.order.demo, true);
  assert.equal(order.body.order.paymentMethod, 'balcao');
  assert.equal(order.body.order.paymentLabel, 'Pagar no balcão');
});

test('plano ativo: pedido público novo com payload do frontend funciona (seed + adicional)', async () => {
  const h = makeApp();
  const r = await h.register('empresarial');
  await h.activate(r);
  await h.call('POST', '/api/seed', { cookie: r.cookie, body: { demo: true } });
  await h.call('PATCH', '/api/settings', {
    cookie: r.cookie, body: { orderConfig: { enforceHours: false } },
  });
  const pub = await h.call('GET', `/api/public/${r.slug}?mesa=MESA-1`);
  assert.equal(pub.body.restaurant.acceptingOrders, true);
  const tambaqui = pub.body.products.find((p) => p.name === 'Tambaqi na brasa');
  const farofa = tambaqui.optionGroups[0].options.find((o) => o.name === 'Farofa extra');
  assert.equal(farofa.priceCents, 500);

  // Mesmo formato que o checkout do frontend envia.
  const res = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: {
      type: 'mesa', table: 'MESA-1', mesa: 'MESA-1',
      customerName: 'Ana Cliente', customerPhone: '92999991111',
      coupon: 'BEMVINDO10', notes: '',
      items: [{
        productId: tambaqui.id, quantity: 1,
        addons: [{ id: farofa.id, name: farofa.name, price: 5 }], notes: 'sem cebola',
      }],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.order.subtotalCents, 8490); // 7990 + 500
  assert.equal(res.body.order.discountCents, 849); // 10%
  assert.equal(res.body.order.totalCents, 7641);
  assert.equal(res.body.order.tableCode, 'MESA-1');
});

test('preço promocional vale no cardápio e no total do pedido', async () => {
  const h = makeApp();
  const r = await h.register('empresarial');
  await h.activate(r);
  const cat = (await h.call('POST', '/api/categories', { cookie: r.cookie, body: { name: 'Pratos' } })).body.category;
  const prod = (await h.call('POST', '/api/products', {
    cookie: r.cookie,
    body: { name: 'Prato promo', categoryId: cat.id, price: 50, promoPrice: 39.9, stock: null },
  })).body.product;
  assert.equal(prod.priceCents, 5000);
  assert.equal(prod.promoPriceCents, 3990);
  assert.equal(prod.effectivePriceCents, 3990);
  const res = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: {
      type: 'retirada', customerName: 'Ana', customerPhone: '92999991111',
      items: [{ productId: prod.id, quantity: 2 }],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.order.totalCents, 7980);
});

test('aba Planos: /api/plan pendente tem forma que o frontend lê sem quebrar', async () => {
  const h = makeApp();
  const r = await h.register('enterprise'); // pendente
  const plan = await h.call('GET', '/api/plan', { cookie: r.cookie });
  assert.equal(plan.status, 200);
  assert.equal(plan.body.subscription.status, 'pending');
  assert.equal(plan.body.subscription.planId, 'enterprise');
  assert.equal(plan.body.plan.id, 'enterprise');
  assert.equal(plan.body.plan.activationCents, 50000);
  assert.equal(plan.body.plan.maintenanceCents, 14700);
  assert.ok(Array.isArray(plan.body.plans));
  assert.ok(Array.isArray(plan.body.history));

  // Frontend: lê subscription.planId (string), nunca plan.plan (objeto).
  assert.match(front, /function subscriptionData\(\)/);
  assert.match(front, /sub\.planId/);
  assert.doesNotMatch(front, /pick\(p, \['plan', 'planId', 'id'\]/);
  assert.match(front, /Pagar ativação/);
  // normalizePlans converte centavos da API.
  assert.match(front, /cents\(p\.activationCents\)/);
  assert.match(front, /cents\(p\.maintenanceCents\)/);
  assert.match(front, /p\.featureList/);
});

test('frontend público: preço em centavos e estoque null = disponível', () => {
  assert.match(front, /function productBasePrice\(p\)/);
  assert.match(front, /p\.priceCents/);
  assert.match(front, /function productAvailable\(p\)/);
  assert.match(front, /p\.stock === null/);
  assert.doesNotMatch(front, /num\(p\.stock, 1\) > 0/);
  assert.doesNotMatch(front, /money\(p\.price\)/);
  // Config pública aninhada e features em português da API.
  assert.match(front, /restaurant\.orderConfig/);
  assert.match(front, /pagamentoOnline/);
  assert.match(front, /pausedMessage/);
});

test('QR local sem CDN: vendor no repo e no build/upload Netlify', () => {
  const vendor = path.join(root, 'public', 'vendor', 'qrcode.js');
  assert.ok(fs.existsSync(vendor), 'public/vendor/qrcode.js ausente');
  const code = fs.readFileSync(vendor, 'utf8');
  assert.match(code, /QR Code Generator/);
  assert.match(code, /var qrcode =/);
  const toml = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8');
  assert.match(toml, /cp -R public\/\. dist\//);
  assert.match(toml, /test -f dist\/vendor\/qrcode\.js/);
  // Nenhum CDN no frontend.
  assert.doesNotMatch(front, /https?:\/\/cdn/);
  assert.match(front, /\/vendor\/qrcode\.js/);
  assert.match(front, /t\.qrSvg/);
});

test('modal pausado: aviso no topo, controles desabilitados, botão cinza sem total, checkbox dourado', () => {
  const css = fs.readFileSync(path.join(root, 'public', 'styles.css'), 'utf8');
  // Banner de pausa antes da mídia/adicionais, com botão WhatsApp.
  assert.match(front, /paused-banner/);
  assert.match(front, /Pedidos online pausados/);
  assert.match(front, /Pedir pelo WhatsApp/);
  assert.ok(front.indexOf('paused-banner') < front.indexOf("'<h4 style=\"margin-bottom:.5rem\">Adicionais</h4>'"),
    'aviso de pausa deve vir antes dos adicionais');
  // Adicionais, observação e quantidade desabilitados quando pausado.
  assert.match(front, /data-addon="' \+ i \+ '"' \+ dis/);
  assert.match(front, /id="item-notes"[^']*' \+ dis/);
  assert.match(front, /id="qty-minus"[^']*' \+ dis/);
  assert.match(front, /id="qty-plus"[^']*' \+ dis/);
  // Botão cinza "Pedidos pausados", sem total; refresh não sobrescreve.
  assert.match(front, /btn-paused/);
  assert.match(front, /paused \? 'Pedidos pausados' : ''/);
  assert.match(front, /if \(!paused\) \$\('#add-cart', m\)\.innerHTML/);
  assert.match(front, /if \(paused\) return;/);
  // Aberto: total soma adicionais (unit = preço + adicionais, × qty).
  assert.match(front, /const unit = \(\) => productPrice\(p\) \+ chosen\(\)\.reduce/);
  assert.match(front, /'Adicionar · ' \+ money\(unit\(\) \* qty\)/);
  // Checkbox dourado fixo (não rosa da marca) + foco acessível + botão pausado cinza.
  assert.match(css, /\.check input\{[^}]*accent-color:#c9a45c/);
  assert.doesNotMatch(css, /\.check input\{[^}]*accent-color:var\(--brand\)/);
  assert.match(css, /\.check input:focus-visible\{outline:2px solid #e3c47f/);
  assert.match(css, /\.btn-paused\{background:#3a3a3a/);
  assert.match(css, /\.addon-price\{color:#e3c47f\}/);
});

test('backend: pausedMessage também quando fechado ou pedidos desligados', async () => {
  const h = makeApp();
  const r = await h.register('empresarial');
  await h.activate(r);
  await h.call('POST', '/api/seed', { cookie: r.cookie, body: { demo: true } });
  // Pedidos desligados nas configurações.
  await h.call('PATCH', '/api/settings', {
    cookie: r.cookie, body: { orderConfig: { acceptOrders: false } },
  });
  let pub = await h.call('GET', `/api/public/${r.slug}`);
  assert.equal(pub.body.restaurant.acceptingOrders, false);
  assert.match(pub.body.restaurant.pausedMessage, /desligados/);
  // Reaberto: sem mensagem de pausa.
  await h.call('PATCH', '/api/settings', {
    cookie: r.cookie, body: { orderConfig: { acceptOrders: true, enforceHours: false } },
  });
  pub = await h.call('GET', `/api/public/${r.slug}`);
  assert.equal(pub.body.restaurant.acceptingOrders, true);
  assert.equal(pub.body.restaurant.pausedMessage, '');
});
