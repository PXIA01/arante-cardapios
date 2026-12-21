'use strict';
/* Fluxo pedido completo + planos novos:
 * Empresarial com pagamento online; Enterprise com agente WhatsApp,
 * domínio próprio, site e SEO; demonstração pendente prova checkout. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { MemoryStore } = require('../lib/store');

function makeApp() {
  let clock = Date.parse('2026-12-21T15:00:00.000Z');
  const amounts = new Map();
  const mock = { checkOverride: null, linksFail: false };
  const fetchImpl = async (url, opts = {}) => {
    const payload = JSON.parse(opts.body || '{}');
    const reply = (data, ok = true, status = 200) => ({ ok, status, text: async () => JSON.stringify(data) });
    if (String(url).endsWith('/links')) {
      if (mock.linksFail) return reply({ error: 'indisponivel' }, false, 502);
      amounts.set(payload.order_nsu, payload.items[0].price);
      return reply({ url: `https://checkout.infinitepay.io/pay/${payload.order_nsu}`, slug: `slug-${payload.order_nsu}` });
    }
    if (String(url).endsWith('/payment_check')) {
      if (mock.checkOverride) return reply(mock.checkOverride(payload, amounts.get(payload.order_nsu)));
      const amount = amounts.get(payload.order_nsu);
      return reply({ success: true, paid: true, amount, paid_amount: amount });
    }
    throw new Error(`fetch inesperado: ${url}`);
  };
  const app = createApp({
    store: new MemoryStore(), now: () => new Date(clock),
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
        plan, restaurantName: `Casa Fluxo ${seq}`, slug: `casa-fluxo-${seq}`, ownerName: 'Dona',
        email: `fluxo${seq}@exemplo.test`, password: 'senha-segura-123', whatsapp: '92999990000',
        address: 'Rua das Flores, 123 — Centro, Manaus',
      },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    await call('PATCH', '/api/settings', {
      cookie: reg.cookie,
      body: { orderConfig: { enforceHours: false, acceptOrders: true, deliveryFeeCents: 700 } },
    });
    return { cookie: reg.cookie, slug: `casa-fluxo-${seq}` };
  }
  async function activate(r) {
    const co = await call('POST', '/api/checkout', { cookie: r.cookie, body: { kind: 'activation' } });
    const wh = await call('POST', '/api/webhooks/infinitepay', {
      body: { order_nsu: co.body.order_nsu, transaction_nsu: 'tx', invoice_slug: `slug-${co.body.order_nsu}` },
    });
    assert.equal(wh.body.paid, true);
  }
  async function seed(r) {
    const res = await call('POST', '/api/seed', { cookie: r.cookie, body: { demo: true } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const pub = await call('GET', `/api/public/${r.slug}?mesa=MESA-1`);
    const product = pub.body.products.find((p) => p.name === 'Tambaqi na brasa');
    const farofa = product.optionGroups[0].options.find((o) => o.name === 'Farofa extra');
    const molho = product.optionGroups[0].options.find((o) => o.name === 'Molho picante da casa');
    return { pub, product, farofa, molho };
  }
  return { call, register, activate, seed, mock, advance: (ms) => { clock += ms; } };
}

const orderPayload = (seed, extra = {}) => ({
  type: 'mesa', table: 'MESA-1', mesa: 'MESA-1',
  customerName: 'Ana Cliente', customerPhone: '92999991111',
  items: [{
    productId: seed.product.id, quantity: 1,
    addons: [
      { id: seed.farofa.id, name: seed.farofa.name, price: 5 },
      { id: seed.molho.id, name: seed.molho.name, price: 3 },
    ],
    notes: 'sem cebola',
  }],
  ...extra,
});

test('demonstração pendente: carrinho completo até checkout online, pedido demo fora do financeiro', async () => {
  const h = makeApp();
  const r = await h.register('empresarial');
  const seed = await h.seed(r);
  assert.equal(seed.pub.body.restaurant.demoMode, true);
  assert.equal(seed.pub.body.restaurant.acceptingOrders, true);
  assert.equal(seed.pub.body.features.pagamentoOnline, true);

  const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: orderPayload(seed, { paymentMethod: 'online' }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.order.demo, true);
  assert.equal(created.body.order.totalCents, 8790); // 79,90 + 5 + 3
  assert.equal(created.body.order.paymentLabel, 'Aguardando pagamento online');

  const pay = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/pay`, {
    body: { token: created.body.token },
  });
  assert.equal(pay.status, 201, JSON.stringify(pay.body));
  assert.equal(pay.body.amountCents, 8790);
  assert.match(pay.body.checkoutUrl, /checkout\.infinitepay\.io/);

  const wh = await h.call('POST', '/api/webhooks/infinitepay', {
    body: { order_nsu: pay.body.order_nsu, transaction_nsu: 'tx-demo', invoice_slug: `slug-${pay.body.order_nsu}` },
  });
  assert.equal(wh.body.paid, true);
  const track = await h.call('GET', `/api/public/${r.slug}/orders/${created.body.code}?token=${created.body.token}`);
  assert.equal(track.body.order.paymentStatus, 'pago');
  assert.equal(track.body.order.demo, true);

  const finance = await h.call('GET', '/api/finance', { cookie: r.cookie });
  assert.equal(finance.body.orderRevenueCents, 0, 'pedido demo não entra no financeiro');
  const kanban = await h.call('GET', '/api/orders', { cookie: r.cookie });
  assert.ok(kanban.body.orders.some((o) => o.code === created.body.code && o.demo));
});

test('restaurante real pendente sem demonstração continua sem pedidos de produção', async () => {
  const h = makeApp();
  const r = await h.register('empresarial');
  const cat = (await h.call('POST', '/api/categories', { cookie: r.cookie, body: { name: 'Pratos' } })).body.category;
  const prod = (await h.call('POST', '/api/products', {
    cookie: r.cookie, body: { name: 'Prato real', categoryId: cat.id, priceCents: 5000 },
  })).body.product;
  const pub = await h.call('GET', `/api/public/${r.slug}`);
  assert.equal(pub.body.restaurant.demoMode, false);
  assert.equal(pub.body.restaurant.acceptingOrders, false);
  const order = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: {
      type: 'retirada', customerName: 'Ana', customerWhatsapp: '92999991111',
      paymentMethod: 'balcao', items: [{ productId: prod.id, qty: 1 }],
    },
  });
  assert.equal(order.status, 403);
  assert.equal(order.body.error, 'orders_paused');
});

test('falha no checkout mantém pedido aguardando; tentar de novo ou trocar para balcão', async () => {
  const h = makeApp();
  const r = await h.register('empresarial');
  await h.activate(r);
  await h.call('PATCH', '/api/settings', { cookie: r.cookie, body: { infinitepayHandle: 'casafluxo' } });
  const seed = await h.seed(r);
  const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: orderPayload(seed, { paymentMethod: 'online' }),
  });
  assert.equal(created.status, 201);

  h.mock.linksFail = true;
  const failed = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/pay`, {
    body: { token: created.body.token },
  });
  assert.equal(failed.status, 502);
  let track = await h.call('GET', `/api/public/${r.slug}/orders/${created.body.code}?token=${created.body.token}`);
  assert.equal(track.body.order.paymentStatus, 'falhou');
  assert.equal(track.body.order.items.length, 1, 'pedido/carrinho não se perde');

  h.mock.linksFail = false;
  const retry = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/pay`, {
    body: { token: created.body.token },
  });
  assert.equal(retry.status, 201, JSON.stringify(retry.body));

  const switched = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/payment-method`, {
    body: { token: created.body.token, paymentMethod: 'balcao' },
  });
  assert.equal(switched.status, 200, JSON.stringify(switched.body));
  assert.equal(switched.body.order.paymentMethod, 'balcao');
  assert.equal(switched.body.order.paymentLabel, 'Pagar no balcão');
  track = await h.call('GET', `/api/public/${r.slug}/orders/${created.body.code}?token=${created.body.token}`);
  assert.equal(track.body.order.paymentStatus, 'local');
});

test('pagar no balcão envia ao Kanban nos tipos mesa/retirada/delivery', async () => {
  const h = makeApp();
  const r = await h.register('empresarial');
  await h.activate(r);
  const seed = await h.seed(r);
  for (const extra of [
    { type: 'mesa', table: 'MESA-1', mesa: 'MESA-1' },
    { type: 'retirada' },
    { type: 'delivery', address: 'Rua A, 123 — Centro' },
  ]) {
    const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
      body: orderPayload(seed, { ...extra, paymentMethod: 'balcao' }),
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.order.paymentLabel, 'Pagar no balcão');
    assert.equal(created.body.order.status, 'novo');
  }
  const kanban = await h.call('GET', '/api/orders?status=novo', { cookie: r.cookie });
  assert.ok(kanban.body.orders.filter((o) => o.paymentMethod === 'balcao').length >= 3);
});

test('mesa cadastrada aceita 7, 07, MESA-7 e variações; QR resolve para a mesa canônica', async () => {
  const h = makeApp();
  const r = await h.register('empresarial');
  await h.activate(r);
  const seed = await h.seed(r);
  const createdTable = await h.call('POST', '/api/tables', {
    cookie: r.cookie, body: { name: 'Mesa 7', code: 'MESA-7' },
  });
  assert.equal(createdTable.status, 201, JSON.stringify(createdTable.body));

  for (const mesa of ['1', '01', 'MESA-1']) {
    const pub = await h.call('GET', `/api/public/${r.slug}?mesa=${encodeURIComponent(mesa)}`);
    assert.equal(pub.status, 200, JSON.stringify(pub.body));
    assert.equal(pub.body.table.code, 'MESA-1', `QR ?mesa=${mesa} deve preencher MESA-1`);
  }
  const qrSeven = await h.call('GET', `/api/public/${r.slug}?mesa=07`);
  assert.equal(qrSeven.body.table.code, 'MESA-7');
  assert.equal(qrSeven.body.table.name, 'Mesa 7');

  for (const mesa of ['7', '07', 'MESA-7', 'mesa 07', 'MESA_07']) {
    const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
      body: orderPayload(seed, { type: 'mesa', table: mesa, mesa, paymentMethod: 'balcao' }),
    });
    assert.equal(created.status, 201, `${mesa}: ${JSON.stringify(created.body)}`);
    assert.equal(created.body.order.tableCode, 'MESA-7');
    assert.equal(created.body.order.tableName, 'Mesa 7');
  }

  const missing = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: orderPayload(seed, { type: 'mesa', table: '08', mesa: '08', paymentMethod: 'balcao' }),
  });
  assert.equal(missing.status, 400);
  assert.match(missing.body.message, /Mesa não encontrada/);
});

test('retirada e delivery ignoram mesa antiga e não vinculam pedido à mesa', async () => {
  const h = makeApp();
  const r = await h.register('empresarial');
  await h.activate(r);
  const seed = await h.seed(r);
  for (const extra of [
    { type: 'retirada', table: '07', mesa: 'MESA-7' },
    { type: 'delivery', address: 'Rua A, 123 — Centro', table: '07', mesa: 'MESA-7' },
  ]) {
    const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
      body: orderPayload(seed, { ...extra, paymentMethod: 'balcao' }),
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.order.tableId, null);
    assert.equal(created.body.order.tableCode, '');
    assert.equal(created.body.order.tableName, '');
  }
});

test('frontend carrinho: um campo de mesa, só no modo Mesa, QR preenche e payload omite mesa fora dela', () => {
  const front = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.equal((front.match(/Número da mesa \*/g) || []).length, 1, 'não pode duplicar o campo Número da mesa');
  assert.match(front, /const qrTable = pub\.table && pub\.table\.code \? pub\.table : null;/);
  assert.match(front, /const mesa = qrTable \? String\(qrTable\.code\) : '';/);
  assert.match(front, /let tableInput = mesa \|\| mesaParam \|\| '';/);
  assert.match(front, /\$\('#table-field', m\)\.innerHTML = type === 'mesa'/);
  assert.match(front, /value="' \+ esc\(tableInput\) \+ '"/);
  assert.match(front, /if \(type === 'mesa'\) \{\s+const tableValue = String\(fd\.get\('table'\) \|\| tableInput \|\| ''\)\.trim\(\);\s+payload\.table = tableValue;\s+payload\.mesa = tableValue;\s+\}/);
  assert.doesNotMatch(front, /table: mesa \|\| String\(fd\.get\('table'\)/);
});

test('Enterprise: agente WhatsApp com link, conversa registrada, domínio e SEO configuráveis', async () => {
  const h = makeApp();
  const r = await h.register('enterprise');
  await h.activate(r);
  const seed = await h.seed(r);

  const settings = await h.call('PUT', '/api/settings', {
    cookie: r.cookie,
    body: {
      enterprise: {
        whatsappAgent: { enabled: true, phone: '92999990000', status: 'em_implantacao', provider: 'meta_cloud' },
        customDomain: { domain: 'cardapio.casafluxo.com.br', status: 'em_implantacao' },
        seo: { status: 'em_implantacao', city: 'Manaus', keywords: 'restaurante em Manaus' },
      },
    },
  });
  assert.equal(settings.status, 200, JSON.stringify(settings.body));
  assert.equal(settings.body.settings.enterprise.customDomain.domain, 'cardapio.casafluxo.com.br');
  assert.equal(settings.body.settings.enterprise.seo.city, 'Manaus');

  const ask = await h.call('POST', `/api/public/${r.slug}/whatsapp-agent`, {
    body: { message: 'quanto custa o tambaqi? vocês fazem delivery?', channel: 'whatsapp', customerName: 'Ana', customerWhatsapp: '92999991111' },
  });
  assert.equal(ask.status, 200, JSON.stringify(ask.body));
  assert.match(ask.body.answer, /cardapio\/casa-fluxo-/);
  assert.equal(ask.body.channel, 'whatsapp');

  const unknown = await h.call('POST', `/api/public/${r.slug}/whatsapp-agent`, {
    body: { message: 'vocês têm espaço kids com monitor?', channel: 'whatsapp' },
  });
  assert.equal(unknown.body.matched, false);
  const panel = await h.call('GET', '/api/agent/questions', { cookie: r.cookie });
  assert.ok(panel.body.conversations.length >= 2);
  assert.ok(panel.body.questions.length >= 1);
  assert.equal(panel.body.whatsappAgent.status, 'em_implantacao');
  assert.equal(panel.body.customDomain.domain, 'cardapio.casafluxo.com.br');
  void seed;
});

test('Empresarial não configura agente WhatsApp/domínio/SEO Enterprise', async () => {
  const h = makeApp();
  const r = await h.register('empresarial');
  await h.activate(r);
  const res = await h.call('PUT', '/api/settings', {
    cookie: r.cookie,
    body: { enterprise: { customDomain: { domain: 'cardapio.exemplo.com.br', status: 'ativo' } } },
  });
  assert.equal(res.status, 403);
  assert.equal(res.body.error, 'plan_upgrade_required');
});

test('frontend: finalizar com escolha online/balcão, demo e planos novos', () => {
  const front = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(front, /Finalizar pedido/);
  assert.match(front, /Pagar online/);
  assert.match(front, /Pagar no balcão/);
  assert.match(front, /paymentMethod: paymentMethod/);
  assert.match(front, /Trocar para pagar no balcão/);
  assert.match(front, /Tentar pagar online de novo/);
  assert.match(front, /Modo demonstração/);
  assert.match(front, /Agente de atendimento no WhatsApp/);
  assert.match(front, /Domínio próprio/);
  assert.match(front, /SEO no Google/);
  assert.doesNotMatch(front, /planCard\(emp, false, \['Pagamento online/);
});
