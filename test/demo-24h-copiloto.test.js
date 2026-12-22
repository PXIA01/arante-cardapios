'use strict';
/* Demonstração gratuita Empresarial 24h + copiloto guiado. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { MemoryStore } = require('../lib/store');

function makeApp() {
  let clock = Date.parse('2026-12-22T04:30:00.000Z');
  const fetchImpl = async (url, opts = {}) => {
    const payload = JSON.parse(opts.body || '{}');
    const reply = (data) => ({ ok: true, status: 200, text: async () => JSON.stringify(data) });
    if (String(url).endsWith('/links')) {
      return reply({ url: `https://checkout.infinitepay.io/pay/${payload.order_nsu}`, slug: `slug-${payload.order_nsu}` });
    }
    if (String(url).endsWith('/payment_check')) {
      return reply({ success: true, paid: true, amount: 30000, paid_amount: 30000 });
    }
    throw new Error(`fetch inesperado: ${url}`);
  };
  const store = new MemoryStore();
  const app = createApp({
    store, now: () => new Date(clock),
    env: { INFINITEPAY_HANDLE: 'arantedev', PUBLIC_URL: 'https://exemplo.test', TZ_NAME: 'America/Boa_Vista' },
    fetchImpl, rateLimit: { max: 1000, windowMs: 3600000 },
    publicRateLimit: { max: 1000, windowMs: 3600000 },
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
  async function registerDemo(extra = {}) {
    seq += 1;
    const reg = await call('POST', '/api/register', {
      body: {
        demo: true, plan: 'enterprise',
        restaurantName: `Casa Demo ${seq}`, slug: `casa-demo-${seq}`,
        ownerName: 'Dona Demo', email: `demo${seq}@exemplo.test`,
        password: 'senha-segura-123', whatsapp: `9299999000${seq}`,
        address: 'Rua Exemplo, 123 — Centro, Manaus', ...extra,
      },
    });
    return { ...reg, slug: extra.slug || `casa-demo-${seq}`, email: extra.email || `demo${seq}@exemplo.test` };
  }
  return { call, registerDemo, store, advance: (ms) => { clock += ms; }, now: () => clock };
}

test('cadastro demo força Empresarial, seed editável e 24h exatas do servidor', async () => {
  const h = makeApp();
  const started = h.now();
  const reg = await h.registerDemo();
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  assert.equal(reg.body.restaurant.subscription.planId, 'empresarial');
  assert.equal(reg.body.demoTrial.status, 'active');
  assert.equal(Date.parse(reg.body.demoTrial.startedAt), started);
  assert.equal(Date.parse(reg.body.demoTrial.endsAt) - started, 24 * 60 * 60 * 1000);
  assert.ok(reg.body.demoSeed.products >= 8);
  assert.ok(reg.body.copilot.steps.length >= 10);

  const pub = await h.call('GET', `/api/public/${reg.slug}?mesa=MESA-1`);
  assert.equal(pub.body.restaurant.demoMode, true);
  assert.equal(pub.body.restaurant.demoTrial.active, true);
  assert.equal(pub.body.restaurant.acceptingOrders, true);
  assert.equal(pub.body.restaurant.paymentOptions.onlineSimulated, true);
  assert.equal(pub.body.restaurant.paymentOptions.manualPixSimulated, true);
  assert.ok(pub.body.products.length >= 8);
  assert.ok(pub.body.table);

  const products = await h.call('GET', '/api/products', { cookie: reg.cookie });
  const product = products.body.products[0];
  const edited = await h.call('PUT', `/api/products/${product.id}`, {
    cookie: reg.cookie, body: { name: 'Prato editado na demo', priceCents: 4321 },
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
});

test('Enterprise bloqueado na demo: agente WhatsApp, configurações Enterprise e site', async () => {
  const h = makeApp();
  const reg = await h.registerDemo();
  const agent = await h.call('POST', `/api/public/${reg.slug}/whatsapp-agent`, {
    body: { message: 'Oi', channel: 'whatsapp' },
  });
  assert.equal(agent.status, 403);
  assert.equal(agent.body.error, 'plan_upgrade_required');
  assert.match(agent.body.message, /Enterprise/);

  const settings = await h.call('PUT', '/api/settings', {
    cookie: reg.cookie,
    body: { enterprise: { customDomain: { domain: 'exemplo.com.br' } } },
  });
  assert.equal(settings.status, 403);
  assert.equal(settings.body.error, 'plan_upgrade_required');

  const plan = await h.call('GET', '/api/plan', { cookie: reg.cookie });
  assert.equal(plan.body.subscription.features.agenteWhatsapp, false);
  assert.equal(plan.body.subscription.features.dominioProprio, false);
  assert.equal(plan.body.subscription.features.siteOficial, false);
  assert.equal(plan.body.subscription.features.seo, false);
  assert.equal(plan.body.subscription.features.kanban, true);
});

test('pedidos mesa/retirada/delivery e Pix manual simulado sem chave real', async () => {
  const h = makeApp();
  const reg = await h.registerDemo();
  const pub = await h.call('GET', `/api/public/${reg.slug}`);
  const product = pub.body.products[0];
  for (const type of ['mesa', 'retirada', 'delivery']) {
    const order = await h.call('POST', `/api/public/${reg.slug}/orders`, {
      body: {
        type, table: type === 'mesa' ? 'MESA-1' : undefined,
        customerName: 'Cliente Demo', customerWhatsapp: '92999991111',
        address: type === 'delivery' ? 'Rua Teste, 100 — Centro' : '',
        paymentMethod: type === 'retirada' ? 'pix_manual' : 'balcao',
        items: [{ productId: product.id, qty: 1 }],
      },
    });
    assert.equal(order.status, 201, JSON.stringify(order.body));
    assert.equal(order.body.order.demo, true);
    if (type === 'retirada') {
      assert.equal(order.body.order.manualPix.simulated, true);
      assert.match(order.body.order.manualPix.receiverName, /DEMONSTRACAO NAO PAGUE/);
      const claim = await h.call(
        'POST', `/api/public/${reg.slug}/orders/${order.body.code}/pix-manual-claim`,
        { body: { token: order.body.token } });
      assert.equal(claim.status, 200);
      const confirm = await h.call(
        'POST', `/api/orders/${order.body.order.id}/manual-pix/confirm`,
        { cookie: reg.cookie, body: {} });
      assert.equal(confirm.status, 200, JSON.stringify(confirm.body));
      assert.equal(confirm.body.order.paymentStatus, 'pago');
    }
  }
  const dashboard = await h.call('GET', '/api/dashboard', { cookie: reg.cookie });
  assert.equal(dashboard.status, 200);
  const finance = await h.call('GET', '/api/finance', { cookie: reg.cookie });
  assert.equal(finance.status, 200);
});

test('após 24h encerra operação/pedidos, preserva dados e só libera planos/copiloto', async () => {
  const h = makeApp();
  const reg = await h.registerDemo();
  const pubBefore = await h.call('GET', `/api/public/${reg.slug}`);
  const product = pubBefore.body.products[0];
  h.advance(24 * 60 * 60 * 1000);

  const me = await h.call('GET', '/api/me', { cookie: reg.cookie });
  assert.equal(me.status, 200);
  assert.equal(me.body.restaurant.subscription.demoTrial.expired, true);

  const plan = await h.call('GET', '/api/plan', { cookie: reg.cookie });
  assert.equal(plan.status, 200);
  assert.equal(plan.body.subscription.demoTrial.status, 'expired');
  assert.equal(plan.body.plans.length, 2);

  for (const [method, pathName, body] of [
    ['GET', '/api/dashboard'],
    ['GET', '/api/orders'],
    ['GET', '/api/products'],
    ['POST', '/api/seed', { demo: true }],
    ['PUT', '/api/settings', { demoMode: true }],
  ]) {
    const res = await h.call(method, pathName, { cookie: reg.cookie, body });
    assert.equal(res.status, 403, `${method} ${pathName}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.error, 'demo_expired');
  }

  const pub = await h.call('GET', `/api/public/${reg.slug}`);
  assert.equal(pub.body.restaurant.demoExpired, true);
  assert.equal(pub.body.restaurant.acceptingOrders, false);
  assert.ok(pub.body.products.some((p) => p.id === product.id), 'dados preservados no cardápio em leitura');
  const order = await h.call('POST', `/api/public/${reg.slug}/orders`, {
    body: {
      type: 'retirada', customerName: 'Cliente', customerWhatsapp: '92999991111',
      paymentMethod: 'balcao', items: [{ productId: product.id, qty: 1 }],
    },
  });
  assert.equal(order.status, 403);

  const copilot = await h.call('GET', '/api/demo-copilot', { cookie: reg.cookie });
  assert.equal(copilot.status, 200);
  assert.match(copilot.body.copilot.demoTrial.message, /terminou/);
});

test('antiabuso: mesmo e-mail ou WhatsApp não renova demonstração', async () => {
  const h = makeApp();
  const first = await h.registerDemo({ email: 'mesma@exemplo.test', whatsapp: '92988887777', slug: 'casa-um' });
  assert.equal(first.status, 201);
  const sameEmail = await h.registerDemo({ email: 'mesma@exemplo.test', whatsapp: '92977776666', slug: 'casa-dois' });
  assert.equal(sameEmail.status, 409);
  assert.equal(sameEmail.body.error, 'demo_already_used');
  const sameWhatsapp = await h.registerDemo({ email: 'outra@exemplo.test', whatsapp: '(92) 98888-7777', slug: 'casa-tres' });
  assert.equal(sameWhatsapp.status, 409);
  assert.equal(sameWhatsapp.body.error, 'demo_already_used');
});

test('copiloto: tour, checklist, perguntas rápidas e isolamento de progresso', async () => {
  const h = makeApp();
  const a = await h.registerDemo();
  const b = await h.registerDemo();
  const copilot = await h.call('GET', '/api/demo-copilot', { cookie: a.cookie });
  assert.equal(copilot.status, 200);
  assert.ok(copilot.body.copilot.steps.some((x) => x.id === 'kanban'));
  assert.ok(copilot.body.copilot.steps.some((x) => x.id === 'enterprise'));
  assert.ok(copilot.body.copilot.questions.some((x) => x.id === 'preco'));

  const progress = await h.call('POST', '/api/demo-copilot/progress', {
    cookie: a.cookie, body: { stepId: 'kanban', done: true },
  });
  assert.equal(progress.body.copilot.progress.completed, 1);
  const other = await h.call('GET', '/api/demo-copilot', { cookie: b.cookie });
  assert.equal(other.body.copilot.progress.completed, 0, 'progresso isolado por restaurante');

  const ask = await h.call('POST', '/api/demo-copilot/ask', {
    cookie: a.cookie, body: { question: 'preco' },
  });
  assert.match(ask.body.answer, /R\$ 300,00/);
  assert.match(ask.body.answer, /R\$ 500,00/);
  const ask2 = await h.call('POST', '/api/demo-copilot/ask', {
    cookie: a.cookie, body: { question: 'Como funciona o QR da mesa?' },
  });
  assert.match(ask2.body.answer, /QR Code próprio/);
});

test('frontend: CTA demo, cadastro 24h, banner, expiração e copiloto acessível', () => {
  const front = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(front, /Acessar demonstração grátis 24h/);
  assert.match(front, /cadastro\?demo=1/);
  assert.match(front, /Demonstração gratuita do Empresarial ativa/);
  assert.match(front, /demo-countdown/);
  assert.match(front, /Sua demonstração de 24 horas terminou/);
  assert.match(front, /Copiloto da demonstração/);
  assert.match(front, /Checklist da demonstração/);
  assert.match(front, /Perguntas rápidas/);
  assert.match(front, /demo-highlight/);
  assert.match(front, /pagamentos são simulados, sem dinheiro real/);
  assert.match(css, /#demo-copilot-panel/);
  assert.match(css, /@media\(max-width:640px\)/);
});

test('contagem nunca passa de 24h: endsAt legado/fuso divergente é limitado no servidor', async () => {
  const h = makeApp();
  const reg = await h.registerDemo();
  const started = Date.parse(reg.body.demoTrial.startedAt);
  // Simula o defeito da captura (24:50:52): fim gravado 50min52s além das 24h.
  h.store.state.restaurants[0].subscription.demoTrial.endsAt =
    new Date(started + (24 * 3600 + 50 * 60 + 52) * 1000).toISOString();
  const plan = await h.call('GET', '/api/plan', { cookie: reg.cookie });
  assert.equal(plan.body.subscription.demoTrial.secondsLeft, 24 * 60 * 60);
  assert.equal(Date.parse(plan.body.subscription.demoTrial.endsAt), started + 24 * 60 * 60 * 1000);
  assert.equal(plan.body.subscription.demoTrial.progressPercent, 0);
  assert.ok(plan.body.subscription.demoTrial.serverNow);
  h.advance(24 * 60 * 60 * 1000);
  const expired = await h.call('GET', '/api/plan', { cookie: reg.cookie });
  assert.equal(expired.body.subscription.demoTrial.status, 'expired');
  assert.equal(expired.body.subscription.demoTrial.secondsLeft, 0);
  assert.equal(expired.body.subscription.demoTrial.progressPercent, 100);
});

test('banner premium fechável/reabrível, progresso e mobile', () => {
  const front = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(front, /id="demo-close-banner" aria-label="Fechar aviso da demonstração"/);
  assert.match(front, /<span>Fechar<\/span>/);
  assert.match(front, /Abrir copiloto[\s\S]*Assinar e continuar[\s\S]*Fechar/);
  assert.match(front, /demo-banner-progress/);
  assert.match(front, /role="progressbar"/);
  assert.match(front, /arante-demo-banner-hidden:/);
  assert.match(front, /sessionStorage\.setItem\(demoBannerStorageKey/);
  assert.match(front, /localStorage\.setItem\(demoBannerStorageKey/);
  assert.match(front, /Mostrar aviso da demonstração/);
  assert.match(front, /demo-reopen-banner-plans/);
  assert.match(front, /demo-reopen-banner-copilot/);
  assert.match(front, /DEMO_DURATION_SECONDS = 24 \* 60 \* 60/);
  assert.match(front, /Math\.min\(DEMO_DURATION_SECONDS/);
  assert.match(front, /performance\.now/);
  assert.match(css, /\.demo-banner\{[^}]*display:grid/);
  assert.match(css, /\.demo-banner-countdown\{[^}]*tabular-nums/);
  assert.match(css, /@media\(max-width:820px\)[\s\S]*\.demo-banner-side/);
  assert.match(css, /@media\(max-width:480px\)[\s\S]*\.demo-banner-actions/);
});
