'use strict';
/* Pix manual de qualquer banco + gating do checkout automático:
 * sem handle próprio, restaurante real não usa o handle da plataforma. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { MemoryStore } = require('../lib/store');

function makeApp() {
  let clock = Date.parse('2026-12-21T15:00:00.000Z');
  const amounts = new Map();
  const handles = [];
  const fetchImpl = async (url, opts = {}) => {
    const payload = JSON.parse(opts.body || '{}');
    const reply = (data) => ({ ok: true, status: 200, text: async () => JSON.stringify(data) });
    if (String(url).endsWith('/links')) {
      amounts.set(payload.order_nsu, payload.items[0].price);
      handles.push(payload.handle);
      return reply({ url: `https://checkout.infinitepay.io/pay/${payload.order_nsu}`, slug: `slug-${payload.order_nsu}` });
    }
    if (String(url).endsWith('/payment_check')) {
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
  async function register() {
    seq += 1;
    const reg = await call('POST', '/api/register', {
      body: {
        plan: 'empresarial', restaurantName: `Casa Pix ${seq}`, slug: `casa-pix-${seq}`,
        ownerName: 'Dona Pix', email: `pix${seq}@exemplo.test`, password: 'senha-segura-123',
        whatsapp: '92999990000', address: 'Rua A, 123 — Manaus',
      },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    await call('PATCH', '/api/settings', {
      cookie: reg.cookie,
      body: { orderConfig: { enforceHours: false, acceptOrders: true } },
    });
    return { cookie: reg.cookie, slug: `casa-pix-${seq}` };
  }
  async function activate(r) {
    const co = await call('POST', '/api/checkout', { cookie: r.cookie, body: { kind: 'activation' } });
    const wh = await call('POST', '/api/webhooks/infinitepay', {
      body: { order_nsu: co.body.order_nsu, transaction_nsu: 'tx', invoice_slug: `slug-${co.body.order_nsu}` },
    });
    assert.equal(wh.body.paid, true);
  }
  async function catalog(r) {
    const cat = (await call('POST', '/api/categories', { cookie: r.cookie, body: { name: 'Pratos' } })).body.category;
    const prod = (await call('POST', '/api/products', {
      cookie: r.cookie,
      body: { name: 'Prato Pix', categoryId: cat.id, priceCents: 5000, stock: null },
    })).body.product;
    return prod;
  }
  return { call, register, activate, catalog, handles, advance: (ms) => { clock += ms; } };
}

const orderBody = (prod, extra = {}) => ({
  type: 'retirada', customerName: 'Ana Cliente', customerWhatsapp: '92999991111',
  items: [{ productId: prod.id, qty: 1 }], ...extra,
});

function parseEmv(code) {
  const fields = {};
  let i = 0;
  while (i < code.length) {
    const id = code.slice(i, i + 2);
    const len = Number(code.slice(i + 2, i + 4));
    fields[id] = code.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  assert.equal(i, code.length);
  return fields;
}
function crc16(text) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
    crc &= 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

test('configuração Pix manual valida tipos de chave e exige recebedor/cidade ao ativar', async () => {
  const h = makeApp();
  const r = await h.register();

  let res = await h.call('PATCH', '/api/settings', {
    cookie: r.cookie,
    body: { manualPix: { enabled: true, keyType: 'cpf', key: '111.111.111-11', receiverName: 'Casa Pix', city: 'Manaus' } },
  });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /CPF/);

  res = await h.call('PATCH', '/api/settings', {
    cookie: r.cookie,
    body: { manualPix: { enabled: true, keyType: 'email', key: 'pix@casa.test' } },
  });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /recebedor e cidade/);

  for (const [keyType, key, expected] of [
    ['cpf', '529.982.247-25', '52998224725'],
    ['cnpj', '11.222.333/0001-81', '11222333000181'],
    ['email', 'PIX@Casa.Test', 'pix@casa.test'],
    ['telefone', '(92) 99999-0000', '+5592999990000'],
    ['aleatoria', '123e4567-e89b-42d3-a456-426614174000', '123e4567-e89b-42d3-a456-426614174000'],
  ]) {
    res = await h.call('PATCH', '/api/settings', {
      cookie: r.cookie,
      body: { manualPix: { enabled: true, keyType, key, receiverName: 'Casa Pix', city: 'Manaus', bank: 'Banco Teste' } },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.settings.manualPix.key, expected);
    assert.equal(res.body.settings.manualPix.keyType, keyType);
  }
});

test('sem handle próprio: online automático bloqueado, Pix manual gera BR Code e só paga após confirmação', async () => {
  const h = makeApp();
  const r = await h.register();
  await h.activate(r);
  const prod = await h.catalog(r);
  await h.call('PATCH', '/api/settings', {
    cookie: r.cookie,
    body: {
      manualPix: {
        enabled: true, keyType: 'telefone', key: '92 99999-0000',
        receiverName: 'Casa Pix Restaurante', city: 'Manaus', bank: 'Banco da Casa',
      },
    },
  });

  const pub = await h.call('GET', `/api/public/${r.slug}`);
  assert.equal(pub.body.restaurant.paymentOptions.onlineAutomatic, false);
  assert.match(pub.body.restaurant.paymentOptions.onlineAutomaticReason, /handle InfinitePay próprio/);
  assert.equal(pub.body.restaurant.paymentOptions.manualPix, true);
  assert.equal(pub.body.features.pagamentoOnline, false);
  assert.equal(pub.body.features.pixManual, true);

  const online = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: orderBody(prod, { paymentMethod: 'online' }),
  });
  assert.equal(online.status, 403);
  assert.equal(online.body.error, 'infinitepay_handle_missing');

  const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: orderBody(prod, { paymentMethod: 'pix_manual' }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const order = created.body.order;
  assert.equal(order.paymentStatus, 'pendente_pix');
  assert.equal(order.paid, false);
  assert.equal(order.manualPix.amountCents, 5000);
  assert.match(order.manualPix.qrSvg, /^<svg/);
  const fields = parseEmv(order.manualPix.brCode);
  assert.equal(fields['53'], '986');
  assert.equal(fields['54'], '50.00');
  assert.equal(fields['58'], 'BR');
  assert.equal(fields['59'], 'CASA PIX RESTAURANTE');
  assert.equal(fields['60'], 'MANAUS');
  assert.match(fields['26'], /br\.gov\.bcb\.pix/);
  assert.match(fields['26'], /\+5592999990000/);
  assert.equal(parseEmv(fields['62'])['05'], order.manualPix.txid);
  assert.equal(fields['63'], crc16(order.manualPix.brCode.slice(0, -4)));

  const claim = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/pix-manual-claim`, {
    body: { token: created.body.token },
  });
  assert.equal(claim.status, 200, JSON.stringify(claim.body));
  assert.equal(claim.body.order.paymentStatus, 'aguardando_confirmacao_pix');
  assert.equal(claim.body.order.paid, false, 'Já paguei não marca pago sozinho');

  const kanban = await h.call('GET', '/api/orders', { cookie: r.cookie });
  const inKanban = kanban.body.orders.find((o) => o.code === created.body.code);
  assert.equal(inKanban.paymentLabel, 'Aguardando confirmação do Pix');

  const confirmed = await h.call('POST', `/api/orders/${inKanban.id}/manual-pix/confirm`, {
    cookie: r.cookie, body: {},
  });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  assert.equal(confirmed.body.order.paymentStatus, 'pago');
  assert.equal(confirmed.body.order.paymentLabel, 'Pix manual confirmado');
  assert.equal(confirmed.body.order.manualPix.confirmedByName, 'Dona Pix');
  assert.ok(confirmed.body.order.manualPix.confirmedAt);

  const track = await h.call('GET', `/api/public/${r.slug}/orders/${created.body.code}?token=${created.body.token}`);
  assert.equal(track.body.order.paid, true);
  const finance = await h.call('GET', '/api/finance', { cookie: r.cookie });
  assert.equal(finance.body.revenueByMethod.pix_manual, 5000);
});

test('recusar, expirar e trocar forma de pagamento sem perder o pedido', async () => {
  const h = makeApp();
  const r = await h.register();
  await h.activate(r);
  const prod = await h.catalog(r);
  await h.call('PATCH', '/api/settings', {
    cookie: r.cookie,
    body: { manualPix: { enabled: true, keyType: 'email', key: 'pix@casa.test', receiverName: 'Casa Pix', city: 'Manaus' } },
  });
  const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: orderBody(prod, { paymentMethod: 'pix_manual' }),
  });
  const firstTxid = created.body.order.manualPix.txid;
  const panelOrder = (await h.call('GET', '/api/orders', { cookie: r.cookie })).body.orders[0];

  const rejected = await h.call('POST', `/api/orders/${panelOrder.id}/manual-pix/reject`, {
    cookie: r.cookie, body: { reason: 'Não caiu na conta' },
  });
  assert.equal(rejected.body.order.paymentStatus, 'recusado_pix');
  assert.equal(rejected.body.order.manualPix.rejectionReason, 'Não caiu na conta');

  const regenerated = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/payment-method`, {
    body: { token: created.body.token, paymentMethod: 'pix_manual' },
  });
  assert.equal(regenerated.status, 200, JSON.stringify(regenerated.body));
  assert.equal(regenerated.body.order.paymentStatus, 'pendente_pix');
  assert.notEqual(regenerated.body.order.manualPix.txid, firstTxid);

  h.advance(31 * 60 * 1000);
  const expired = await h.call('GET', `/api/public/${r.slug}/orders/${created.body.code}?token=${created.body.token}`);
  assert.equal(expired.body.order.paymentStatus, 'expirado_pix');
  const claim = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/pix-manual-claim`, {
    body: { token: created.body.token },
  });
  assert.equal(claim.status, 409);
  assert.equal(claim.body.error, 'manual_pix_expired');

  const online = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/payment-method`, {
    body: { token: created.body.token, paymentMethod: 'online' },
  });
  assert.equal(online.status, 403);
  assert.equal(online.body.error, 'infinitepay_handle_missing');

  const counter = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/payment-method`, {
    body: { token: created.body.token, paymentMethod: 'balcao' },
  });
  assert.equal(counter.status, 200);
  assert.equal(counter.body.order.paymentMethod, 'balcao');
  assert.equal(counter.body.order.items.length, 1);
});

test('isolamento e permissão: outro restaurante não confirma; cozinha não confirma Pix', async () => {
  const h = makeApp();
  const r = await h.register();
  await h.activate(r);
  const prod = await h.catalog(r);
  await h.call('PATCH', '/api/settings', {
    cookie: r.cookie,
    body: { manualPix: { enabled: true, keyType: 'email', key: 'pix@casa.test', receiverName: 'Casa Pix', city: 'Manaus' } },
  });
  const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: orderBody(prod, { paymentMethod: 'pix_manual' }),
  });
  const panelOrder = (await h.call('GET', '/api/orders', { cookie: r.cookie })).body.orders[0];

  const other = await h.register();
  const foreign = await h.call('POST', `/api/orders/${panelOrder.id}/manual-pix/confirm`, {
    cookie: other.cookie, body: {},
  });
  assert.equal(foreign.status, 404);

  const invite = await h.call('POST', '/api/users', {
    cookie: r.cookie, body: { email: 'cozinha@casa.test', role: 'cozinha' },
  });
  assert.equal(invite.status, 201, JSON.stringify(invite.body));
  const token = invite.body.inviteToken || invite.body.token || invite.body.invite.token;
  const accepted = await h.call('POST', '/api/invites/accept', {
    body: { token, name: 'Cozinha', password: 'senha-segura-123' },
  });
  assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
  const kitchen = await h.call('POST', `/api/orders/${panelOrder.id}/manual-pix/confirm`, {
    cookie: accepted.cookie, body: {},
  });
  assert.equal(kitchen.status, 403);
  assert.equal(created.body.order.paid, false);
});

test('demonstração simula pagamento online sem usar checkout real da plataforma', async () => {
  const h = makeApp();
  const r = await h.register();
  await h.call('POST', '/api/seed', { cookie: r.cookie, body: { demo: true } });
  const pub = await h.call('GET', `/api/public/${r.slug}`);
  assert.equal(pub.body.restaurant.demoMode, true);
  assert.equal(pub.body.restaurant.paymentOptions.onlineAutomatic, true);
  assert.equal(pub.body.restaurant.paymentOptions.onlineAutomaticDemo, true);
  const product = pub.body.products[0];
  const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: {
      type: 'retirada', customerName: 'Ana', customerWhatsapp: '92999991111',
      paymentMethod: 'online', items: [{ productId: product.id, qty: 1 }],
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const pay = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/pay`, {
    body: { token: created.body.token },
  });
  assert.equal(pay.status, 201, JSON.stringify(pay.body));
  assert.equal(pay.body.simulated, true);
  assert.equal(pay.body.checkoutUrl, null);
  assert.match(pay.body.message, /nenhum dinheiro real/);
  assert.equal(h.handles.includes('arantedev'), false);
});

test('frontend: Pix manual no checkout, acompanhamento, ajustes e Kanban', () => {
  const front = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(front, /Pagar com Pix manual/);
  assert.match(front, /manualPixEnabled/);
  assert.match(front, /Chave Pix/);
  assert.match(front, /Já paguei/);
  assert.match(front, /Enviar comprovante pelo WhatsApp/);
  assert.match(front, /Confirmar Pix/);
  assert.match(front, /Recusar Pix/);
  assert.match(front, /Pix manual de qualquer banco/);
  assert.doesNotMatch(front, /Sem handle próprio, usa a conta da plataforma/);
});
