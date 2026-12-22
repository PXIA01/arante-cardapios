'use strict';
/* Testes de contrato: planos, checkout InfinitePay, manutenção, upgrade,
 * estorno, cadastro/login/recuperação. Sem rede: fetchImpl mockado,
 * store em memória e relógio injetado (options.now). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../lib/app');
const { MemoryStore } = require('../lib/store');

const DAY = 86400000;
function makeApp() {
  let clock = Date.parse('2026-12-21T15:00:00.000Z'); // 11:00 em America/Boa_Vista
  const links = []; const checks = []; const amounts = new Map();
  const mock = { checkOverride: null };
  const fetchImpl = async (url, opts = {}) => {
    const payload = JSON.parse(opts.body || '{}');
    const reply = (data, status = 200) => ({
      ok: status >= 200 && status < 300, status,
      text: async () => JSON.stringify(data),
    });
    if (String(url).endsWith('/links')) {
      links.push({ url: String(url), payload });
      amounts.set(payload.order_nsu, payload.items[0].price);
      return reply({ url: `https://checkout.infinitepay.io/pay/${payload.order_nsu}`, slug: `slug-${payload.order_nsu}` });
    }
    if (String(url).endsWith('/payment_check')) {
      checks.push(payload);
      if (mock.checkOverride) return reply(mock.checkOverride(payload, amounts.get(payload.order_nsu)));
      const amount = amounts.get(payload.order_nsu);
      return reply({ success: true, paid: true, amount, paid_amount: amount, capture_method: 'pix' });
    }
    throw new Error(`fetch inesperado: ${url}`);
  };
  const app = createApp({
    store: new MemoryStore(),
    now: () => new Date(clock),
    env: {
      INFINITEPAY_HANDLE: 'arantedev', PUBLIC_URL: 'https://exemplo.test',
      TZ_NAME: 'America/Boa_Vista', NODE_ENV: 'test',
    },
    fetchImpl,
    rateLimit: { max: 1000, windowMs: 3600000 },
    publicRateLimit: { max: 1000, windowMs: 3600000 },
  });
  async function call(method, rawPath, { body, cookie, headers = {} } = {}) {
    const [path, qs] = rawPath.split('?');
    const res = await app.handle({
      method, path,
      query: Object.fromEntries(new URLSearchParams(qs || '')),
      headers: {
        host: 'exemplo.test',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body, ip: '127.0.0.1',
    });
    const setCookie = res.headers && res.headers['set-cookie'];
    return { ...res, cookie: setCookie ? setCookie.split(';')[0] : cookie };
  }
  let seq = 0;
  async function register(plan = 'empresarial', extra = {}) {
    seq += 1;
    const res = await call('POST', '/api/register', {
      body: {
        plan, restaurantName: `Restaurante ${seq}`, slug: `restaurante-${seq}`,
        ownerName: 'Dona Teste', email: `dona${seq}@exemplo.test`,
        password: 'senha-segura-123', whatsapp: '92999990000', ...extra,
      },
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return { ...res, slug: `restaurante-${seq}`, email: `dona${seq}@exemplo.test` };
  }
  async function checkout(cookie, body) {
    const res = await call('POST', '/api/checkout', { cookie, body });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res;
  }
  const webhook = (orderNsu, extra = {}) => call('POST', '/api/webhooks/infinitepay', {
    body: { order_nsu: orderNsu, transaction_nsu: `tx-${orderNsu}`, invoice_slug: `slug-${orderNsu}`, ...extra },
  });
  async function pay(cookie, body) {
    const co = await checkout(cookie, body);
    const wh = await webhook(co.body.order_nsu);
    assert.equal(wh.body.paid, true, JSON.stringify(wh.body));
    return co;
  }
  const plan = async (cookie) => (await call('GET', '/api/plan', { cookie })).body.subscription;
  // Sessão dura 30 dias: depois de avançar o relógio além disso, logar de novo.
  async function relogin(reg) {
    const res = await call('POST', '/api/login', {
      body: { email: reg.email, password: 'senha-segura-123' },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    reg.cookie = res.cookie;
    return reg.cookie;
  }
  return {
    app, call, register, checkout, webhook, pay, plan, relogin, links, checks, mock,
    advance: (ms) => { clock += ms; },
    nowMs: () => clock,
  };
}

test('health e plans expõem os dois planos com valores e gating do contrato', async () => {
  const h = makeApp();
  const health = await h.call('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);
  assert.equal(health.body.database, 'ok');

  const { body } = await h.call('GET', '/api/plans');
  const emp = body.plans.find((p) => p.id === 'empresarial');
  const ent = body.plans.find((p) => p.id === 'enterprise');
  assert.equal(body.plans.length, 2);
  assert.equal(emp.name, 'Avançado');
  assert.equal(emp.badge, 'Plano Premium');
  assert.equal(emp.description, 'Plano Premium — Para restaurantes que buscam uma experiência digital completa.');
  assert.equal(ent.name, 'Enterprise');
  assert.equal(ent.badge, 'Topo de linha');
  assert.equal(ent.description, 'Para operações maiores e negócios com necessidades personalizadas.');
  assert.equal(emp.activationCents, 30000);
  assert.equal(emp.maintenanceCents, 9900);
  assert.equal(ent.activationCents, 50000);
  assert.equal(ent.maintenanceCents, 14700);
  assert.equal(emp.maintenanceIncludedDays, 30);
  assert.equal(ent.maintenanceIncludedDays, 30);
  assert.equal(emp.features.pagamentoOnline, true);
  assert.equal(emp.features.agente, false);
  assert.equal(emp.features.agenteWhatsapp, false);
  assert.equal(emp.features.dominioProprio, false);
  assert.equal(emp.features.siteOficial, false);
  assert.equal(emp.features.seo, false);
  assert.equal(ent.features.pagamentoOnline, true);
  assert.equal(ent.features.agente, true);
  assert.equal(ent.features.agenteWhatsapp, true);
  assert.equal(ent.features.dominioProprio, true);
  assert.equal(ent.features.siteOficial, true);
  assert.equal(ent.features.seo, true);
  assert.match(body.maintenanceRule, /30 dias/);
  assert.match(body.upgradeRule, /200/);
});

test('cadastro nasce pendente; slug e e-mail são únicos; plano inválido é recusado', async () => {
  const h = makeApp();
  const reg = await h.register('empresarial');
  assert.equal(reg.body.restaurant.subscription.status, 'pending');
  assert.equal(reg.body.recoveryCodes.length, 8);
  assert.ok(reg.cookie.includes('arante_cardapios_session='));

  const dupSlug = await h.call('POST', '/api/register', {
    body: {
      plan: 'enterprise', restaurantName: 'Outro', slug: reg.slug, ownerName: 'X',
      email: 'outro@exemplo.test', password: 'senha-segura-123', whatsapp: '92999990001',
    },
  });
  assert.equal(dupSlug.status, 409);
  assert.equal(dupSlug.body.error, 'slug_taken');

  const dupEmail = await h.call('POST', '/api/register', {
    body: {
      plan: 'enterprise', restaurantName: 'Outro', slug: 'outro-lugar', ownerName: 'X',
      email: reg.email, password: 'senha-segura-123', whatsapp: '92999990001',
    },
  });
  assert.equal(dupEmail.status, 409);
  assert.equal(dupEmail.body.error, 'email_taken');

  const badPlan = await h.call('POST', '/api/register', {
    body: {
      plan: 'basico', restaurantName: 'Outro', slug: 'outro-lugar', ownerName: 'X',
      email: 'x@exemplo.test', password: 'senha-segura-123', whatsapp: '92999990001',
    },
  });
  assert.equal(badPlan.status, 400);

  const pub = await h.call('GET', `/api/public/${reg.slug}`);
  assert.equal(pub.status, 200); // leitura/prévia liberada
  assert.equal(pub.body.restaurant.acceptingOrders, false); // pedidos só após ativar
});

test('login/logout/me e recuperação por código (uso único, regeneração invalida antigos)', async () => {
  const h = makeApp();
  const reg = await h.register('empresarial');
  const me = await h.call('GET', '/api/me', { cookie: reg.cookie });
  assert.equal(me.body.user.email, reg.email);
  assert.equal(me.body.user.role, 'dono');
  assert.equal((await h.call('GET', '/api/me')).status, 401);

  assert.equal((await h.call('POST', '/api/login', {
    body: { email: reg.email, password: 'errada-12345' },
  })).status, 401);
  const login = await h.call('POST', '/api/login', {
    body: { email: reg.email, password: 'senha-segura-123' },
  });
  assert.equal(login.status, 200);
  await h.call('POST', '/api/logout', { cookie: login.cookie, body: {} });
  assert.equal((await h.call('GET', '/api/me', { cookie: login.cookie })).status, 401);

  const code = reg.body.recoveryCodes[0];
  const recovered = await h.call('POST', '/api/recover', {
    body: { email: reg.email, code, newPassword: 'nova-senha-456' },
  });
  assert.equal(recovered.status, 200, JSON.stringify(recovered.body));
  // Código já usado não serve de novo.
  assert.equal((await h.call('POST', '/api/recover', {
    body: { email: reg.email, code, newPassword: 'outra-senha-789' },
  })).status, 401);
  assert.equal((await h.call('POST', '/api/login', {
    body: { email: reg.email, password: 'nova-senha-456' },
  })).status, 200);

  // Regenerar exige a senha atual e invalida os códigos antigos.
  assert.equal((await h.call('POST', '/api/recovery-codes', {
    cookie: recovered.cookie, body: { password: 'errada-12345' },
  })).status, 401);
  const regen = await h.call('POST', '/api/recovery-codes', {
    cookie: recovered.cookie, body: { password: 'nova-senha-456' },
  });
  assert.equal(regen.body.recoveryCodes.length, 8);
  assert.equal((await h.call('POST', '/api/recover', {
    body: { email: reg.email, code: reg.body.recoveryCodes[1], newPassword: 'outra-senha-789' },
  })).status, 401);
});

test('ativação Avançado: checkout 30000 no handle arantedev, só ativa com payment_check exato', async () => {
  const h = makeApp();
  const reg = await h.register('empresarial');
  const co = await h.checkout(reg.cookie, { kind: 'activation' });
  assert.equal(co.body.amountCents, 30000);
  assert.match(co.body.checkoutUrl, /^https:\/\//);
  const linkCall = h.links.at(-1);
  assert.equal(linkCall.payload.handle, 'arantedev');
  assert.equal(linkCall.payload.items[0].price, 30000);
  assert.equal(linkCall.payload.order_nsu, co.body.order_nsu);
  assert.match(linkCall.payload.webhook_url, /\/api\/webhooks\/infinitepay$/);

  // Webhook "falso": payload diz pago, mas payment_check diz paid:false.
  h.mock.checkOverride = () => ({ success: true, paid: false, amount: 30000, paid_amount: 0 });
  let wh = await h.webhook(co.body.order_nsu, { paid: true, status: 'paid' });
  assert.equal(wh.body.paid, false);
  assert.equal((await h.plan(reg.cookie)).status, 'pending');

  // Valor errado (amount ou paid_amount divergente) não ativa.
  h.mock.checkOverride = () => ({ success: true, paid: true, amount: 30000, paid_amount: 29900 });
  wh = await h.webhook(co.body.order_nsu);
  assert.equal(wh.body.paid, false);
  h.mock.checkOverride = () => ({ success: true, paid: true, amount: 100, paid_amount: 100 });
  wh = await h.webhook(co.body.order_nsu);
  assert.equal(wh.body.paid, false);
  assert.equal((await h.plan(reg.cookie)).status, 'pending');

  // Agora o payment_check confirma o valor exato.
  h.mock.checkOverride = null;
  const t0 = h.nowMs();
  wh = await h.webhook(co.body.order_nsu);
  assert.equal(wh.body.paid, true);
  const sub = await h.plan(reg.cookie);
  assert.equal(sub.status, 'active');
  assert.equal(sub.planId, 'empresarial');
  // Primeiros 30 dias de manutenção incluídos.
  assert.equal(Date.parse(sub.maintenanceEndsAt), t0 + 30 * DAY);
  assert.equal(sub.maintenanceStatus, 'active');

  // Idempotência: repetir webhook e consultar status não soma dias de novo.
  wh = await h.webhook(co.body.order_nsu);
  assert.equal(wh.body.paid, true);
  const status = await h.call('GET',
    `/api/payment/status?order_nsu=${co.body.order_nsu}&transaction_nsu=tx-${co.body.order_nsu}&slug=slug-${co.body.order_nsu}`);
  assert.equal(status.body.paid, true);
  assert.equal(Date.parse((await h.plan(reg.cookie)).maintenanceEndsAt), t0 + 30 * DAY);
});

test('ativação Enterprise cobra 50000 e manutenção é 14700', async () => {
  const h = makeApp();
  const reg = await h.register('enterprise');
  const co = await h.pay(reg.cookie, { kind: 'activation' });
  assert.equal(co.body.amountCents, 50000);
  const sub = await h.plan(reg.cookie);
  assert.equal(sub.planId, 'enterprise');
  assert.equal(sub.maintenanceCents, 14700);
  assert.equal(sub.features.pagamentoOnline, true);
  assert.equal(sub.features.agente, true);
  assert.equal(sub.features.agenteWhatsapp, true);
  assert.equal(sub.features.dominioProprio, true);
  assert.equal(sub.features.seo, true);
});

test('manutenção: renovar antes do vencimento soma 30 ao vencimento; depois, soma 30 de hoje', async () => {
  const h = makeApp();
  const reg = await h.register('empresarial');
  const t0 = h.nowMs();
  await h.pay(reg.cookie, { kind: 'activation' });

  h.advance(5 * DAY);
  const maint = await h.pay(reg.cookie, { kind: 'maintenance' });
  assert.equal(maint.body.amountCents, 9900);
  assert.equal(Date.parse((await h.plan(reg.cookie)).maintenanceEndsAt), t0 + 60 * DAY);

  // Vence (61 dias depois do início) e renova: 30 dias a partir de hoje.
  h.advance(56 * DAY);
  await h.relogin(reg);
  assert.equal((await h.plan(reg.cookie)).maintenanceStatus, 'expired');
  await h.pay(reg.cookie, { kind: 'maintenance' });
  assert.equal(Date.parse((await h.plan(reg.cookie)).maintenanceEndsAt), t0 + 61 * DAY + 30 * DAY);
  assert.equal((await h.plan(reg.cookie)).maintenanceStatus, 'active');
});

test('manutenção vencida pausa premium/pedidos sem apagar dados; pagar reativa', async () => {
  const h = makeApp();
  const reg = await h.register('enterprise');
  await h.pay(reg.cookie, { kind: 'activation' });
  const cat = await h.call('POST', '/api/categories', { cookie: reg.cookie, body: { name: 'Pratos' } });
  const prod = await h.call('POST', '/api/products', {
    cookie: reg.cookie,
    body: { name: 'Tambaqi', categoryId: cat.body.category.id, priceCents: 5000 },
  });
  assert.equal(prod.status, 201, JSON.stringify(prod.body));

  h.advance(31 * DAY);
  await h.relogin(reg);
  const sub = await h.plan(reg.cookie);
  assert.equal(sub.maintenanceStatus, 'expired');
  assert.equal(sub.features.pagamentoOnline, false);
  assert.equal(sub.features.agente, false);
  assert.equal(sub.features.pedidosNovos, false);

  // Cardápio público continua em leitura, com o prato lá (nada apagado).
  const pub = await h.call('GET', `/api/public/${reg.slug}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.products.length, 1);
  assert.equal(pub.body.restaurant.acceptingOrders, false);

  // Pedido novo pausado; escrita no painel pausada; leitura do painel ok.
  const order = await h.call('POST', `/api/public/${reg.slug}/orders`, {
    body: {
      type: 'retirada', customerName: 'Cliente', customerWhatsapp: '92999991111',
      items: [{ productId: prod.body.product.id, qty: 1 }],
    },
  });
  assert.equal(order.status, 403);
  assert.equal((await h.call('POST', '/api/categories', {
    cookie: reg.cookie, body: { name: 'Nova' },
  })).status, 403);
  const list = await h.call('GET', '/api/products', { cookie: reg.cookie });
  assert.equal(list.body.products.length, 1);
  assert.equal((await h.call('GET', '/api/finance/export.csv', { cookie: reg.cookie })).status, 200);

  // Agente e site pausados no vencimento.
  assert.equal((await h.call('POST', `/api/public/${reg.slug}/agent`, {
    body: { message: 'qual o horário?' },
  })).status, 403);
  assert.equal((await h.call('GET', `/site/${reg.slug}`)).status, 404);

  // Pagou a manutenção: tudo volta.
  await h.pay(reg.cookie, { kind: 'maintenance' });
  assert.equal((await h.plan(reg.cookie)).features.agente, true);
  assert.equal((await h.call('GET', `/api/public/${reg.slug}`)).body.restaurant.acceptingOrders, true);
});

test('upgrade Avançado->Enterprise cobra só a diferença (20000) e não encurta manutenção', async () => {
  const h = makeApp();
  const reg = await h.register('empresarial');
  const t0 = h.nowMs();
  await h.pay(reg.cookie, { kind: 'activation' });
  h.advance(10 * DAY); // restam 20 dias incluídos

  const up = await h.pay(reg.cookie, { kind: 'upgrade', plan: 'enterprise' });
  assert.equal(up.body.amountCents, 20000);
  const sub = await h.plan(reg.cookie);
  assert.equal(sub.planId, 'enterprise');
  assert.equal(sub.maintenanceCents, 14700);
  // Inclui 30 dias do Enterprise a partir do upgrade (t0+40), sem encurtar.
  assert.equal(Date.parse(sub.maintenanceEndsAt), t0 + 40 * DAY);
  assert.equal(sub.features.pagamentoOnline, true);

  // Downgrade não é vendido; reativar o mesmo plano também não cobra de novo.
  assert.equal((await h.call('POST', '/api/checkout', {
    cookie: reg.cookie, body: { kind: 'upgrade', plan: 'empresarial' },
  })).status, 409);
  assert.equal((await h.call('POST', '/api/checkout', {
    cookie: reg.cookie, body: { kind: 'upgrade', plan: 'enterprise' },
  })).status, 409);
  // Manutenção de outro plano é recusada.
  assert.equal((await h.call('POST', '/api/checkout', {
    cookie: reg.cookie, body: { kind: 'maintenance', plan: 'empresarial' },
  })).status, 400);
});

test('antes de ativar, trocar de plano cobra a ativação cheia do destino', async () => {
  const h = makeApp();
  const reg = await h.register('empresarial');
  const co = await h.checkout(reg.cookie, { kind: 'upgrade', plan: 'enterprise' });
  assert.equal(co.body.amountCents, 50000);
  assert.equal(co.body.kind, 'activation');
  // Manutenção antes da ativação não existe.
  const reg2 = await h.register('empresarial');
  assert.equal((await h.call('POST', '/api/checkout', {
    cookie: reg2.cookie, body: { kind: 'maintenance' },
  })).status, 409);
});

test('estorno da ativação revoga o plano; estorno da manutenção retira só o crédito dela', async () => {
  const h = makeApp();
  const reg = await h.register('empresarial');
  const t0 = h.nowMs();
  const act = await h.pay(reg.cookie, { kind: 'activation' });
  const maint = await h.pay(reg.cookie, { kind: 'maintenance' });
  assert.equal(Date.parse((await h.plan(reg.cookie)).maintenanceEndsAt), t0 + 60 * DAY);

  // Estorna a manutenção: volta aos 30 dias incluídos, plano segue ativo.
  let wh = await h.webhook(maint.body.order_nsu, { event: 'refunded' });
  assert.equal(wh.body.refunded, true);
  let sub = await h.plan(reg.cookie);
  assert.equal(sub.status, 'active');
  assert.equal(Date.parse(sub.maintenanceEndsAt), t0 + 30 * DAY);

  // Estorna a ativação: sem outro pagamento sustentando, volta a pendente.
  wh = await h.webhook(act.body.order_nsu, { event: 'chargeback' });
  assert.equal(wh.body.refunded, true);
  sub = await h.plan(reg.cookie);
  assert.equal(sub.status, 'pending');

  // Pedido estornado nunca reativa, mesmo com payment_check dizendo pago.
  wh = await h.webhook(act.body.order_nsu);
  assert.equal(wh.body.paid, false);
  assert.equal((await h.plan(reg.cookie)).status, 'pending');
});

test('webhook/status de pagamento desconhecido não ativa nada', async () => {
  const h = makeApp();
  const reg = await h.register('empresarial');
  const wh = await h.call('POST', '/api/webhooks/infinitepay', {
    body: { order_nsu: 'AC-inexistente', transaction_nsu: 'tx', invoice_slug: 'slug', paid: true },
  });
  assert.equal(wh.status, 400);
  const status = await h.call('GET', '/api/payment/status?order_nsu=AC-inexistente');
  assert.equal(status.status, 404);
  assert.equal((await h.plan(reg.cookie)).status, 'pending');
});

test('checkout exige login de dono', async () => {
  const h = makeApp();
  assert.equal((await h.call('POST', '/api/checkout', { body: { kind: 'activation' } })).status, 401);
  assert.equal((await h.call('GET', '/api/plan')).status, 401);
});
