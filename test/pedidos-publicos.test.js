'use strict';
/* Testes de contrato: cardápio público, pedido (mesa/retirada/delivery),
 * totais no servidor, estoque, cupom, kanban/tempos, mensagens prontas,
 * gating Enterprise (pagamento online, agente, site). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { MemoryStore } = require('../lib/store');

function makeApp() {
  let clock = Date.parse('2026-12-21T15:00:00.000Z'); // 11:00 America/Boa_Vista
  const amounts = new Map(); const mock = { checkOverride: null };
  const fetchImpl = async (url, opts = {}) => {
    const payload = JSON.parse(opts.body || '{}');
    const reply = (data) => ({ ok: true, status: 200, text: async () => JSON.stringify(data) });
    if (String(url).endsWith('/links')) {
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
  async function call(method, rawPath, { body, cookie, headers = {} } = {}) {
    const [p, qs] = rawPath.split('?');
    const res = await app.handle({
      method, path: p, query: Object.fromEntries(new URLSearchParams(qs || '')),
      headers: {
        host: 'exemplo.test',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}), ...headers,
      },
      body, ip: '127.0.0.1',
    });
    const sc = res.headers && res.headers['set-cookie'];
    return { ...res, cookie: sc ? sc.split(';')[0] : cookie };
  }
  let seq = 0;
  async function restaurant(plan = 'empresarial') {
    seq += 1;
    const reg = await call('POST', '/api/register', {
      body: {
        plan, restaurantName: `Casa ${seq}`, slug: `casa-${seq}`, ownerName: 'Dona',
        email: `casa${seq}@exemplo.test`, password: 'senha-segura-123', whatsapp: '92999990000',
        address: 'Rua das Flores, 123 — Centro, Manaus',
      },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    const co = await call('POST', '/api/checkout', { cookie: reg.cookie, body: { kind: 'activation' } });
    const wh = await call('POST', '/api/webhooks/infinitepay', {
      body: { order_nsu: co.body.order_nsu, transaction_nsu: 'tx', invoice_slug: `slug-${co.body.order_nsu}` },
    });
    assert.equal(wh.body.paid, true);
    return { cookie: reg.cookie, slug: `casa-${seq}` };
  }
  return { call, restaurant, mock, advance: (ms) => { clock += ms; } };
}

/* Catálogo padrão: prato 5000 com adicional 500 (grupo opcional) e
 * tamanho obrigatório grátis, estoque 5; cupom 10%; mesa MESA-1;
 * taxa delivery 700. */
async function catalog(h, r) {
  await h.call('PATCH', '/api/settings', {
    cookie: r.cookie,
    body: { infinitepayHandle: 'casateste', orderConfig: { deliveryFeeCents: 700, minOrderCents: 0, enforceHours: false } },
  });
  const cat = (await h.call('POST', '/api/categories', { cookie: r.cookie, body: { name: 'Pratos' } })).body.category;
  const prod = (await h.call('POST', '/api/products', {
    cookie: r.cookie,
    body: {
      name: 'Tambaqi na brasa', categoryId: cat.id, priceCents: 5000, stock: 5, featured: true,
      optionGroups: [
        {
          name: 'Adicionais', required: false, maxSelect: 2,
          options: [{ name: 'Farofa extra', priceCents: 500 }, { name: 'Molho picante', priceCents: 300 }],
        },
        {
          name: 'Tamanho', required: true, minSelect: 1, maxSelect: 1,
          options: [{ name: 'Inteiro', priceCents: 0 }, { name: 'Meio', priceCents: 0 }],
        },
      ],
    },
  })).body.product;
  const promo = (await h.call('POST', '/api/promotions', {
    cookie: r.cookie, body: { code: 'BEMVINDO10', type: 'percent', value: 10 },
  })).body.promotion;
  const table = (await h.call('POST', '/api/tables', {
    cookie: r.cookie, body: { name: 'Mesa 1', code: 'MESA-1' },
  })).body.table;
  const farofa = prod.optionGroups[0].options[0];
  const inteiro = prod.optionGroups[1].options[0];
  return { cat, prod, promo, table, farofa, inteiro };
}
const orderBody = (c, extra = {}) => ({
  type: 'mesa', tableCode: 'MESA-1', customerName: 'Ana Cliente', customerWhatsapp: '92999991111',
  items: [{ productId: c.prod.id, qty: 2, options: [c.farofa.id, c.inteiro.id] }],
  ...extra,
});

test('cardápio público por slug e mesa (?mesa=) traz catálogo, cupom e gating', async () => {
  const h = makeApp();
  const r = await h.restaurant('empresarial');
  await catalog(h, r);
  const pub = await h.call('GET', `/api/public/${r.slug}?mesa=MESA-1`);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.table.code, 'MESA-1');
  assert.equal(pub.body.products[0].name, 'Tambaqi na brasa');
  assert.equal(pub.body.promotions[0].code, 'BEMVINDO10');
  assert.equal(pub.body.features.pagamentoOnline, true);
  assert.equal(pub.body.features.agenteWhatsapp, false);
  assert.equal(pub.body.features.agente, false);
  assert.equal(pub.body.restaurant.acceptingOrders, true);
  assert.equal((await h.call('GET', '/api/public/nao-existe')).status, 404);
});

test('pedido na mesa: total calculado no servidor (adicionais + cupom), estoque baixa', async () => {
  const h = makeApp();
  const r = await h.restaurant('empresarial');
  const c = await catalog(h, r);
  const res = await h.call('POST', `/api/public/${r.slug}/orders`, {
    // Cliente tentando mandar total/preço falsos: servidor ignora.
    body: { ...orderBody(c, { couponCode: 'bemvindo10' }), totalCents: 1, subtotalCents: 1 },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const o = res.body.order;
  assert.equal(o.subtotalCents, 11000); // 2 x (5000 + 500)
  assert.equal(o.discountCents, 1100); // 10%
  assert.equal(o.deliveryFeeCents, 0); // mesa não paga taxa
  assert.equal(o.totalCents, 9900);
  assert.equal(o.status, 'novo');
  assert.equal(o.tableCode, 'MESA-1');
  assert.ok(res.body.token);
  assert.match(res.body.whatsappLink, /^https:\/\/wa\.me\/55/);
  // Mensagem pronta registrada (sem envio automático: é link para a equipe).
  assert.match(res.body.message.text, /Ana/);
  assert.match(res.body.message.link, /^https:\/\/wa\.me\//);

  const prod = (await h.call('GET', '/api/products', { cookie: r.cookie })).body.products[0];
  assert.equal(prod.stock, 3);
  const promo = (await h.call('GET', '/api/promotions', { cookie: r.cookie })).body.promotions[0];
  assert.equal(promo.usedCount, 1);
});

test('retirada sem taxa; delivery soma a taxa e exige endereço e WhatsApp', async () => {
  const h = makeApp();
  const r = await h.restaurant('empresarial');
  const c = await catalog(h, r);
  const item = { items: [{ productId: c.prod.id, qty: 1, options: [c.inteiro.id] }] };

  const pickup = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: { type: 'retirada', customerName: 'Bia', customerWhatsapp: '92999992222', ...item },
  });
  assert.equal(pickup.body.order.totalCents, 5000);
  assert.equal(pickup.body.order.deliveryFeeCents, 0);

  const delivery = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: {
      type: 'delivery', customerName: 'Bia', customerWhatsapp: '92999992222',
      address: 'Rua A, 10 — Centro', couponCode: 'BEMVINDO10', ...item,
    },
  });
  assert.equal(delivery.body.order.discountCents, 500);
  assert.equal(delivery.body.order.deliveryFeeCents, 700);
  assert.equal(delivery.body.order.totalCents, 5200); // 5000 - 500 + 700

  const noAddress = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: { type: 'delivery', customerName: 'Bia', customerWhatsapp: '92999992222', ...item },
  });
  assert.equal(noAddress.status, 400);
  const noWhats = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: { type: 'retirada', customerName: 'Bia', ...item },
  });
  assert.equal(noWhats.status, 400);
});

test('validações do pedido: mesa, estoque, disponibilidade, adicionais, cupom, mínimo', async () => {
  const h = makeApp();
  const r = await h.restaurant('empresarial');
  const c = await catalog(h, r);
  const post = (body) => h.call('POST', `/api/public/${r.slug}/orders`, { body });

  assert.equal((await post(orderBody(c, { tableCode: 'MESA-99' }))).status, 400);
  // Sem o tamanho obrigatório.
  assert.equal((await post({
    ...orderBody(c), items: [{ productId: c.prod.id, qty: 1, options: [c.farofa.id] }],
  })).status, 400);
  // Adicional desconhecido.
  assert.equal((await post({
    ...orderBody(c), items: [{ productId: c.prod.id, qty: 1, options: [c.inteiro.id, 'opt_falso'] }],
  })).status, 400);
  // Acima do estoque (5).
  const over = await post({
    ...orderBody(c), items: [{ productId: c.prod.id, qty: 6, options: [c.inteiro.id] }],
  });
  assert.equal(over.status, 409);
  assert.equal(over.body.error, 'out_of_stock');
  // Cupom inválido.
  assert.equal((await post(orderBody(c, { couponCode: 'NAOEXISTE' }))).status, 409);
  // Prato indisponível.
  await h.call('PATCH', `/api/products/${c.prod.id}`, { cookie: r.cookie, body: { available: false } });
  const unav = await post(orderBody(c));
  assert.equal(unav.status, 409);
  assert.equal(unav.body.error, 'product_unavailable');
  await h.call('PATCH', `/api/products/${c.prod.id}`, { cookie: r.cookie, body: { available: true } });
  // Pedido mínimo.
  await h.call('PATCH', '/api/settings', {
    cookie: r.cookie, body: { orderConfig: { minOrderCents: 20000 } },
  });
  const min = await post(orderBody(c));
  assert.equal(min.status, 409);
  assert.equal(min.body.error, 'min_order');
});

test('acompanhamento do pedido exige o token certo', async () => {
  const h = makeApp();
  const r = await h.restaurant('empresarial');
  const c = await catalog(h, r);
  const created = await h.call('POST', `/api/public/${r.slug}/orders`, { body: orderBody(c) });
  const { code, token } = created.body;
  const ok = await h.call('GET', `/api/public/${r.slug}/orders/${code}?token=${token}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.order.code, code);
  assert.equal((await h.call('GET', `/api/public/${r.slug}/orders/${code}?token=errado`)).status, 404);
  assert.equal((await h.call('GET', `/api/public/${r.slug}/orders/${code}`)).status, 404);
});

test('kanban: fluxo válido com tempos e mensagem por status; salto inválido é recusado', async () => {
  const h = makeApp();
  const r = await h.restaurant('empresarial');
  const c = await catalog(h, r);
  const created = await h.call('POST', `/api/public/${r.slug}/orders`, { body: orderBody(c) });
  const id = created.body.order.id;
  const move = (status, extra = {}) => h.call('PATCH', `/api/orders/${id}/status`, {
    cookie: r.cookie, body: { status, ...extra },
  });

  assert.equal((await move('preparando')).status, 409); // novo -> preparando pula etapa
  assert.equal((await move('entregue')).status, 409);

  for (const status of ['aceito', 'preparando', 'pronto', 'entregue', 'finalizado']) {
    h.advance(10 * 60000);
    const res = await move(status);
    assert.equal(res.status, 200, `${status}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.order.status, status);
    assert.ok(res.body.message && res.body.message.text.includes(created.body.code),
      `mensagem pronta no status ${status}`);
    assert.match(res.body.message.link, /^https:\/\/wa\.me\/55/);
  }
  const final = (await h.call('GET', `/api/orders/${id}`, { cookie: r.cookie })).body.order;
  assert.ok(final.acceptedAt && final.readyAt && final.deliveredAt && final.finishedAt);
  assert.ok(Date.parse(final.readyAt) > Date.parse(final.acceptedAt));
  assert.equal(final.events.filter((e) => e.event === 'status').length, 5);
  assert.equal((await move('aceito')).status, 409); // finalizado é terminal

  const messages = await h.call('GET', `/api/messages?orderId=${id}`, { cookie: r.cookie });
  assert.ok(messages.body.messages.length >= 6); // confirmação + 5 status
});

test('cancelar exige motivo e devolve estoque e cupom', async () => {
  const h = makeApp();
  const r = await h.restaurant('empresarial');
  const c = await catalog(h, r);
  const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: orderBody(c, { couponCode: 'BEMVINDO10' }),
  });
  const id = created.body.order.id;
  assert.equal((await h.call('PATCH', `/api/orders/${id}/status`, {
    cookie: r.cookie, body: { status: 'cancelado' },
  })).status, 400);
  const cancelled = await h.call('PATCH', `/api/orders/${id}/status`, {
    cookie: r.cookie, body: { status: 'cancelado', reason: 'Cliente desistiu' },
  });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.order.cancelReason, 'Cliente desistiu');
  const prod = (await h.call('GET', '/api/products', { cookie: r.cookie })).body.products[0];
  assert.equal(prod.stock, 5);
  const promo = (await h.call('GET', '/api/promotions', { cookie: r.cookie })).body.promotions[0];
  assert.equal(promo.usedCount, 0);
});

test('Empresarial: pagamento online liberado; agente WhatsApp e site são Enterprise', async () => {
  const h = makeApp();
  const r = await h.restaurant('empresarial');
  const c = await catalog(h, r);
  const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: orderBody(c, { paymentMethod: 'online' }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.order.paymentLabel, 'Aguardando pagamento online');

  const pay = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/pay`, {
    body: { token: created.body.token },
  });
  assert.equal(pay.status, 201, JSON.stringify(pay.body));
  assert.match(pay.body.checkoutUrl, /checkout\.infinitepay\.io/);

  const agent = await h.call('POST', `/api/public/${r.slug}/agent`, { body: { message: 'oi' } });
  assert.equal(agent.status, 403);
  assert.equal(agent.body.error, 'plan_upgrade_required');

  const site = await h.call('GET', `/site/${r.slug}`);
  assert.equal(site.status, 404);
});

test('pagamento online do pedido só confirma com valor exato; estorno revoga só o pedido', async () => {
  const h = makeApp();
  const r = await h.restaurant('enterprise');
  const c = await catalog(h, r);
  const created = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: orderBody(c, { paymentMethod: 'online' }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.order.paymentStatus, 'pendente');

  const pay = await h.call('POST', `/api/public/${r.slug}/orders/${created.body.code}/pay`, {
    body: { token: created.body.token },
  });
  assert.equal(pay.status, 201, JSON.stringify(pay.body));
  assert.equal(pay.body.amountCents, created.body.order.totalCents);
  const nsu = pay.body.order_nsu;
  const wh = (extra = {}) => h.call('POST', '/api/webhooks/infinitepay', {
    body: { order_nsu: nsu, transaction_nsu: 'tx-pedido', invoice_slug: `slug-${nsu}`, ...extra },
  });

  // Valor errado não marca o pedido como pago.
  h.mock.checkOverride = (payload, amount) => ({ success: true, paid: true, amount, paid_amount: amount - 100 });
  assert.equal((await wh()).body.paid, false);
  let track = await h.call('GET', `/api/public/${r.slug}/orders/${created.body.code}?token=${created.body.token}`);
  assert.notEqual(track.body.order.paymentStatus, 'pago');

  h.mock.checkOverride = null;
  assert.equal((await wh()).body.paid, true);
  track = await h.call('GET', `/api/public/${r.slug}/orders/${created.body.code}?token=${created.body.token}`);
  assert.equal(track.body.order.paymentStatus, 'pago');
  // Idempotente.
  assert.equal((await wh()).body.paid, true);

  // Estorno: pedido volta a estornado, plano continua ativo.
  const refund = await wh({ event: 'refunded' });
  assert.equal(refund.body.refunded, true);
  track = await h.call('GET', `/api/public/${r.slug}/orders/${created.body.code}?token=${created.body.token}`);
  assert.equal(track.body.order.paymentStatus, 'estornado');
  const plan = await h.call('GET', '/api/plan', { cookie: r.cookie });
  assert.equal(plan.body.subscription.status, 'active');
  assert.equal(plan.body.subscription.maintenanceStatus, 'active');
});

test('Enterprise: agente responde com dados reais e registra pergunta sem resposta', async () => {
  const h = makeApp();
  const r = await h.restaurant('enterprise');
  await catalog(h, r);
  const ask = (message) => h.call('POST', `/api/public/${r.slug}/agent`, { body: { message } });

  const hours = await ask('qual o horário de funcionamento?');
  assert.equal(hours.status, 200);
  assert.match(hours.body.answer, /10:00|23:00|abertos/);
  const dish = await ask('quanto custa o tambaqi?');
  assert.match(dish.body.answer, /Tambaqi na brasa/);
  assert.match(dish.body.answer, /R\$ 50,00/);
  const delivery = await ask('vocês fazem delivery? qual a taxa?');
  assert.match(delivery.body.answer, /R\$ 7,00/);

  const unknown = await ask('vocês aceitam vale-refeição da firma XYZ?');
  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.matched, false);
  const questions = await h.call('GET', '/api/agent/questions', { cookie: r.cookie });
  assert.equal(questions.body.questions.length, 1);
  const qid = questions.body.questions[0].id;
  const answered = await h.call('PATCH', `/api/agent/questions/${qid}`, {
    cookie: r.cookie, body: { answer: 'Aceitamos sim!', status: 'respondida' },
  });
  assert.equal(answered.body.question.status, 'respondida');
});

test('Enterprise: site oficial com SEO/schema.org; link de mesa com QR nos dados e no frontend', async () => {
  const h = makeApp();
  const r = await h.restaurant('enterprise');
  const c = await catalog(h, r);

  const site = await h.call('GET', `/site/${r.slug}`);
  assert.equal(site.status, 200);
  assert.match(site.headers['content-type'], /text\/html/);
  assert.match(site.body, /application\/ld\+json/);
  assert.match(site.body, /"@type":\s*"Restaurant"/);
  assert.match(site.body, /Tambaqi na brasa/);
  assert.match(site.body, new RegExp(`/cardapio/${r.slug}`));

  // Dados da mesa: link público com ?mesa=CODIGO e QR (SVG quando a
  // dependência qrcode-generator está instalada).
  const tables = await h.call('GET', '/api/tables', { cookie: r.cookie });
  const table = tables.body.tables[0];
  assert.equal(table.code, 'MESA-1');
  assert.match(table.link, new RegExp(`/cardapio/${r.slug}\\?mesa=MESA-1`));
  assert.match(table.url, /\?mesa=MESA-1$/);
  if (table.qrSvg !== null) assert.match(table.qrSvg, /<svg/);

  // Frontend monta o link da mesa a partir do código da mesa.
  const front = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(front, /\?mesa=/);
  assert.match(front, /data-qr/);
  const linkLine = front.split('\n').find((l) => l.includes('?mesa=') && l.includes('encodeURIComponent'))
    || front.split('\n').find((l) => l.includes("'?mesa='"));
  assert.ok(linkLine, 'frontend deve montar o link ?mesa=');
  const context = front.slice(front.indexOf('tableLink'), front.indexOf('tableLink') + 300);
  assert.match(context, /(\.code\b|'code'|"code")/,
    'link da mesa no frontend deve usar o código da mesa (t.code), igual ao backend (?mesa=MESA-1)');
  // E o QR precisa renderizar: ou o frontend usa o qrSvg que o backend
  // manda em /api/tables, ou alguém serve /vendor/qrcode.js de verdade.
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const netlify = fs.readFileSync(path.join(__dirname, '..', 'netlify.toml'), 'utf8');
  assert.ok(
    front.includes('qrSvg') || server.includes('/vendor/') || netlify.includes('/vendor/'),
    'QR da mesa não renderiza: frontend ignora table.qrSvg e /vendor/qrcode.js não é servido',
  );
  void c;
});
