'use strict';
/* Testes de contrato: isolamento entre restaurantes, perfis
 * (dono/gerente/atendimento/cozinha), convites, CSRF, mídia inválida,
 * CRUD do painel, dashboard/financeiro/CSV batendo com os pedidos, seed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../lib/app');
const { MemoryStore } = require('../lib/store');

function makeApp() {
  let clock = Date.parse('2026-12-21T15:00:00.000Z');
  const amounts = new Map();
  const fetchImpl = async (url, opts = {}) => {
    const payload = JSON.parse(opts.body || '{}');
    const reply = (data) => ({ ok: true, status: 200, text: async () => JSON.stringify(data) });
    if (String(url).endsWith('/links')) {
      amounts.set(payload.order_nsu, payload.items[0].price);
      return reply({ url: `https://checkout.infinitepay.io/pay/${payload.order_nsu}`, slug: `slug-${payload.order_nsu}` });
    }
    const amount = amounts.get(payload.order_nsu);
    return reply({ success: true, paid: true, amount, paid_amount: amount });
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
  async function restaurant(plan = 'empresarial', activate = true) {
    seq += 1;
    const reg = await call('POST', '/api/register', {
      body: {
        plan, restaurantName: `Casa ${seq}`, slug: `casa-${seq}`, ownerName: 'Dona',
        email: `casa${seq}@exemplo.test`, password: 'senha-segura-123', whatsapp: '92999990000',
      },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    if (activate) {
      const co = await call('POST', '/api/checkout', { cookie: reg.cookie, body: { kind: 'activation' } });
      await call('POST', '/api/webhooks/infinitepay', {
        body: { order_nsu: co.body.order_nsu, transaction_nsu: 'tx', invoice_slug: `slug-${co.body.order_nsu}` },
      });
    }
    await call('PATCH', '/api/settings', {
      cookie: reg.cookie, body: { orderConfig: { enforceHours: false, deliveryFeeCents: 500 } },
    });
    return { cookie: reg.cookie, slug: `casa-${seq}`, email: `casa${seq}@exemplo.test` };
  }
  async function inviteUser(owner, role) {
    seq += 1;
    const email = `equipe${seq}@exemplo.test`;
    const inv = await call('POST', '/api/users', {
      cookie: owner.cookie, body: { email, role, name: `Pessoa ${role}` },
    });
    assert.equal(inv.status, 201, JSON.stringify(inv.body));
    const accepted = await call('POST', '/api/invites/accept', {
      body: { token: inv.body.inviteToken, name: `Pessoa ${role}`, password: 'senha-equipe-123' },
    });
    assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
    return { cookie: accepted.cookie, email, token: inv.body.inviteToken, user: accepted.body.user };
  }
  return { call, restaurant, inviteUser, advance: (ms) => { clock += ms; } };
}

async function catalog(h, r) {
  const cat = (await h.call('POST', '/api/categories', { cookie: r.cookie, body: { name: 'Pratos' } })).body.category;
  const prod = (await h.call('POST', '/api/products', {
    cookie: r.cookie, body: { name: 'Prato da casa', categoryId: cat.id, priceCents: 4000 },
  })).body.product;
  const table = (await h.call('POST', '/api/tables', {
    cookie: r.cookie, body: { name: 'Mesa 1', code: 'MESA-1' },
  })).body.table;
  return { cat, prod, table };
}
async function publicOrder(h, r, prod, extra = {}) {
  const res = await h.call('POST', `/api/public/${r.slug}/orders`, {
    body: {
      type: 'retirada', customerName: 'Cliente', customerWhatsapp: '92999991111',
      localMethod: 'pix', items: [{ productId: prod.id, qty: 1 }], ...extra,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}
async function finishOrder(h, r, id) {
  for (const status of ['aceito', 'preparando', 'pronto', 'entregue', 'finalizado']) {
    const res = await h.call('PATCH', `/api/orders/${id}/status`, { cookie: r.cookie, body: { status } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }
}

test('isolamento: restaurante B não lê nem altera dados do restaurante A', async () => {
  const h = makeApp();
  const a = await h.restaurant();
  const b = await h.restaurant();
  const c = await catalog(h, a);
  const order = await publicOrder(h, a, c.prod);
  const entry = (await h.call('POST', '/api/finance/entries', {
    cookie: a.cookie,
    body: { type: 'despesa', amountCents: 1000, date: '2026-12-21', status: 'pago', description: 'Gás' },
  })).body.entry;

  for (const path of [
    `/api/products/${c.prod.id}`, `/api/categories/${c.cat.id}`, `/api/tables/${c.table.id}`,
    `/api/orders/${order.order.id}`,
  ]) {
    assert.equal((await h.call('GET', path, { cookie: b.cookie })).status, 404, path);
    assert.equal((await h.call('PATCH', path, { cookie: b.cookie, body: { name: 'Hack' } })).status, 404, path);
    assert.equal((await h.call('DELETE', path, { cookie: b.cookie })).status, 404, path);
  }
  assert.equal((await h.call('PATCH', `/api/orders/${order.order.id}/status`, {
    cookie: b.cookie, body: { status: 'aceito' },
  })).status, 404);
  assert.equal((await h.call('PATCH', `/api/finance/entries/${entry.id}`, {
    cookie: b.cookie, body: { amountCents: 1 },
  })).status, 404);
  assert.equal((await h.call('DELETE', `/api/finance/entries/${entry.id}`, { cookie: b.cookie })).status, 404);

  assert.equal((await h.call('GET', '/api/products', { cookie: b.cookie })).body.products.length, 0);
  assert.equal((await h.call('GET', '/api/orders', { cookie: b.cookie })).body.orders.length, 0);
  assert.equal((await h.call('GET', `/api/public/${b.slug}`)).body.products.length, 0);
  // Dados de A intactos.
  const prodA = await h.call('GET', `/api/products/${c.prod.id}`, { cookie: a.cookie });
  assert.equal(prodA.body.item.name, 'Prato da casa');
});

test('perfis: cozinha só kanban até pronto; atendimento sem financeiro; gerente sem equipe/plano', async () => {
  const h = makeApp();
  const owner = await h.restaurant();
  const c = await catalog(h, owner);
  const order = await publicOrder(h, owner, c.prod);
  const cozinha = await h.inviteUser(owner, 'cozinha');
  const atendimento = await h.inviteUser(owner, 'atendimento');
  const gerente = await h.inviteUser(owner, 'gerente');
  assert.equal(cozinha.user.role, 'cozinha');

  // Cozinha: move aceito/preparando/pronto; não cancela, não entrega,
  // não mexe em catálogo, financeiro, dashboard, equipe nem plano.
  const move = (cookie, status, extra = {}) => h.call('PATCH', `/api/orders/${order.order.id}/status`, {
    cookie, body: { status, ...extra },
  });
  assert.equal((await move(cozinha.cookie, 'aceito')).status, 200);
  assert.equal((await move(cozinha.cookie, 'cancelado', { reason: 'x' })).status, 403);
  assert.equal((await move(cozinha.cookie, 'preparando')).status, 200);
  assert.equal((await move(cozinha.cookie, 'pronto')).status, 200);
  assert.equal((await move(cozinha.cookie, 'entregue')).status, 403);
  assert.equal((await h.call('POST', '/api/products', {
    cookie: cozinha.cookie, body: { name: 'X', categoryId: c.cat.id, priceCents: 100 },
  })).status, 403);
  assert.equal((await h.call('GET', '/api/finance', { cookie: cozinha.cookie })).status, 403);
  assert.equal((await h.call('GET', '/api/dashboard', { cookie: cozinha.cookie })).status, 403);
  assert.equal((await h.call('GET', '/api/users', { cookie: cozinha.cookie })).status, 403);
  assert.equal((await h.call('GET', '/api/plan', { cookie: cozinha.cookie })).status, 403);
  assert.equal((await h.call('PATCH', '/api/settings', {
    cookie: cozinha.cookie, body: { name: 'Outro nome' },
  })).status, 403);

  // Atendimento: entrega/finaliza, mesas, mensagens, dashboard;
  // sem financeiro, sem catálogo, sem equipe.
  assert.equal((await move(atendimento.cookie, 'entregue')).status, 200);
  assert.equal((await move(atendimento.cookie, 'finalizado')).status, 200);
  assert.equal((await h.call('GET', '/api/dashboard', { cookie: atendimento.cookie })).status, 200);
  assert.equal((await h.call('GET', '/api/messages', { cookie: atendimento.cookie })).status, 200);
  assert.equal((await h.call('POST', '/api/tables', {
    cookie: atendimento.cookie, body: { name: 'Mesa 2', code: 'MESA-2' },
  })).status, 201);
  assert.equal((await h.call('GET', '/api/finance', { cookie: atendimento.cookie })).status, 403);
  assert.equal((await h.call('POST', '/api/categories', {
    cookie: atendimento.cookie, body: { name: 'X' },
  })).status, 403);
  assert.equal((await h.call('GET', '/api/users', { cookie: atendimento.cookie })).status, 403);

  // Gerente: catálogo/financeiro/configurações; sem equipe, plano e checkout.
  assert.equal((await h.call('GET', '/api/finance', { cookie: gerente.cookie })).status, 200);
  assert.equal((await h.call('POST', '/api/categories', {
    cookie: gerente.cookie, body: { name: 'Bebidas' },
  })).status, 201);
  assert.equal((await h.call('GET', '/api/users', { cookie: gerente.cookie })).status, 403);
  assert.equal((await h.call('GET', '/api/plan', { cookie: gerente.cookie })).status, 403);
  assert.equal((await h.call('POST', '/api/checkout', {
    cookie: gerente.cookie, body: { kind: 'maintenance' },
  })).status, 403);
});

test('convite é de uso único, expira e e-mail duplicado é recusado', async () => {
  const h = makeApp();
  const owner = await h.restaurant();
  const member = await h.inviteUser(owner, 'atendimento');
  assert.equal((await h.call('POST', '/api/invites/accept', {
    body: { token: member.token, name: 'Outra', password: 'senha-equipe-123' },
  })).status, 401);
  assert.equal((await h.call('POST', '/api/users', {
    cookie: owner.cookie, body: { email: member.email, role: 'cozinha' },
  })).status, 409);

  const inv = await h.call('POST', '/api/users', {
    cookie: owner.cookie, body: { email: 'tarde@exemplo.test', role: 'cozinha' },
  });
  h.advance(8 * 86400000); // convite vale 7 dias
  assert.equal((await h.call('POST', '/api/invites/accept', {
    body: { token: inv.body.inviteToken, name: 'Tarde', password: 'senha-equipe-123' },
  })).status, 401);

  const users = await h.call('GET', '/api/users', { cookie: owner.cookie });
  assert.equal(users.body.users.length, 2); // dono + atendimento
});

test('CSRF: mutação com cookie e Origin de outro site é recusada; corpo não-JSON também', async () => {
  const h = makeApp();
  const r = await h.restaurant();
  const evil = await h.call('POST', '/api/categories', {
    cookie: r.cookie, body: { name: 'X' }, headers: { origin: 'https://site-malicioso.test' },
  });
  assert.equal(evil.status, 403);
  assert.equal(evil.body.error, 'csrf');

  const same = await h.call('POST', '/api/categories', {
    cookie: r.cookie, body: { name: 'Ok' }, headers: { origin: 'https://exemplo.test' },
  });
  assert.equal(same.status, 201);

  const form = await h.call('POST', '/api/categories', {
    cookie: r.cookie, body: 'name=X', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  });
  assert.equal(form.status, 415);
});

test('mídia inválida é recusada (SVG, arquivo disfarçado); PNG de verdade entra', async () => {
  const h = makeApp();
  const r = await h.restaurant();
  const c = await catalog(h, r);
  const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

  const ok = await h.call('PATCH', `/api/products/${c.prod.id}`, {
    cookie: r.cookie, body: { photo: png1x1 },
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));

  for (const photo of [
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'data:image/png;base64,aGVsbG8gd29ybGQ=', // "hello world" disfarçado
    'http://inseguro.test/foto.png',
    'data:video/mp4;base64,aGVsbG8=',
  ]) {
    const res = await h.call('PATCH', `/api/products/${c.prod.id}`, {
      cookie: r.cookie, body: { photo },
    });
    assert.equal(res.status, 400, photo);
  }
  const badVideo = await h.call('PATCH', `/api/products/${c.prod.id}`, {
    cookie: r.cookie, body: { video: 'data:video/mp4;base64,aGVsbG8gd29ybGQ=' },
  });
  assert.equal(badVideo.status, 400);
  const badLogo = await h.call('PATCH', '/api/settings', {
    cookie: r.cookie, body: { logo: 'data:image/png;base64,aGVsbG8=' },
  });
  assert.equal(badLogo.status, 400);
});

test('CRUD do painel: categoria em uso não apaga; cupom e mesa duplicados recusados', async () => {
  const h = makeApp();
  const r = await h.restaurant();
  const c = await catalog(h, r);
  assert.equal((await h.call('DELETE', `/api/categories/${c.cat.id}`, { cookie: r.cookie })).status, 409);

  await h.call('POST', '/api/promotions', {
    cookie: r.cookie, body: { code: 'DEZ10', type: 'percent', value: 10 },
  });
  assert.equal((await h.call('POST', '/api/promotions', {
    cookie: r.cookie, body: { code: 'dez10', type: 'fixed', value: 500 },
  })).status, 409);
  assert.equal((await h.call('POST', '/api/tables', {
    cookie: r.cookie, body: { name: 'Outra mesa', code: 'MESA-1' },
  })).status, 409);

  const settings = await h.call('PATCH', '/api/settings', {
    cookie: r.cookie,
    body: { name: 'Casa Nova', whatsapp: '92988887777', brandColor: '#123456' },
  });
  assert.equal(settings.body.restaurant.name, 'Casa Nova');
  assert.equal((await h.call('PATCH', '/api/settings', {
    cookie: r.cookie, body: { brandColor: 'vermelho' },
  })).status, 400);
});

test('dashboard e financeiro batem com os pedidos; CSV exporta os mesmos valores', async () => {
  const h = makeApp();
  const r = await h.restaurant();
  const c = await catalog(h, r);

  const o1 = await publicOrder(h, r, c.prod); // retirada pix 4000
  await finishOrder(h, r, o1.order.id);
  const o2 = await publicOrder(h, r, c.prod, {
    type: 'delivery', address: 'Rua A, 10 — Centro', localMethod: 'cartao',
    items: [{ productId: c.prod.id, qty: 2 }],
  }); // 8000 + 500 taxa = 8500
  await finishOrder(h, r, o2.order.id);
  const o3 = await publicOrder(h, r, c.prod); // cancelado: fora das contas
  await h.call('PATCH', `/api/orders/${o3.order.id}/status`, {
    cookie: r.cookie, body: { status: 'cancelado', reason: 'Erro do cliente' },
  });

  const dash = await h.call('GET', '/api/dashboard', { cookie: r.cookie });
  assert.equal(dash.body.salesCents, 12500);
  assert.equal(dash.body.orders, 2);
  assert.equal(dash.body.cancelledOrders, 1);
  assert.equal(dash.body.averageTicketCents, 6250);
  assert.equal(dash.body.bestSellers[0].qty, 3);
  assert.equal(dash.body.byType.retirada, 1);
  assert.equal(dash.body.byType.delivery, 1);

  await h.call('POST', '/api/finance/entries', {
    cookie: r.cookie,
    body: { type: 'despesa', category: 'insumos', description: 'Mercado', amountCents: 2000, date: '2026-12-21', status: 'pago', method: 'pix' },
  });
  await h.call('POST', '/api/finance/entries', {
    cookie: r.cookie,
    body: { type: 'receita', category: 'evento', description: 'Encomenda', amountCents: 3000, date: '2026-12-21', status: 'pendente' },
  });
  const fin = await h.call('GET', '/api/finance', { cookie: r.cookie });
  assert.equal(fin.body.orderRevenueCents, 12500);
  assert.equal(fin.body.revenueByMethod.pix, 4000);
  assert.equal(fin.body.revenueByMethod.cartao, 8500);
  assert.equal(fin.body.entriesOutCents, 2000);
  assert.equal(fin.body.receivableCents, 3000);
  assert.equal(fin.body.balanceCents, 12500 - 2000);

  const csv = await h.call('GET', '/api/finance/export.csv', { cookie: r.cookie });
  assert.equal(csv.status, 200);
  assert.match(csv.headers['content-type'], /text\/csv/);
  assert.match(csv.body, /receita_pedido/);
  assert.match(csv.body, /"4000"/);
  assert.match(csv.body, /"8500"/);
  assert.match(csv.body, /Mercado/);
  assert.doesNotMatch(csv.body, new RegExp(o3.code)); // cancelado fora do CSV
});

test('seed de demonstração é idempotente e exige confirmação explícita', async () => {
  const h = makeApp();
  const r = await h.restaurant('empresarial', false); // pendente pode configurar
  assert.equal((await h.call('POST', '/api/seed', { cookie: r.cookie, body: {} })).status, 400);
  const first = await h.call('POST', '/api/seed', { cookie: r.cookie, body: { demo: true } });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.ok(first.body.products >= 5);
  assert.ok(first.body.tables >= 3);
  const second = await h.call('POST', '/api/seed', { cookie: r.cookie, body: { demo: true } });
  assert.equal(second.body.alreadySeeded, true);
  const products = await h.call('GET', '/api/products', { cookie: r.cookie });
  assert.equal(products.body.products.length, first.body.products);
  const tables = await h.call('GET', '/api/tables', { cookie: r.cookie });
  assert.match(tables.body.tables[0].link, /\?mesa=MESA-1/);
});
