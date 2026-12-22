'use strict';
/* Performance entre abas: leitura sem trava/regrava, payload leve,
   cache/prefetch no frontend e headers de estáticos. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../lib/app');
const { MemoryStore, PostgresStore, emptyState } = require('../lib/store');

const root = path.join(__dirname, '..');

test('store: read não altera rev e transact sem mudança não regrava', async () => {
  const store = new MemoryStore();
  await store.transact((s) => { s.rev = 7; });
  const rev = store.state.rev;
  const seen = await store.read((s) => { s.restaurants.push({ id: 'x' }); return s.rev; });
  assert.equal(seen, rev);
  assert.equal(store.state.restaurants.length, 0, 'read não vaza mutação');
  await store.transact(() => 'sem mudança');
  assert.equal(store.state.rev, rev, 'transact idempotente não incrementa rev');
  await store.transact((s) => { s.restaurants.push({ id: 'y' }); });
  assert.equal(store.state.rev, rev + 1);
});

test('postgres: read é SELECT simples, sem FOR UPDATE nem UPDATE', async () => {
  const queries = [];
  const client = {
    query: async (sql) => { queries.push(sql); return { rows: [{ doc: emptyState() }] }; },
  };
  const store = new PostgresStore({ client });
  await store.read((s) => s.rev);
  assert.equal(queries.length, 1);
  assert.match(queries[0], /^SELECT doc FROM/);
  assert.doesNotMatch(queries[0], /FOR UPDATE|UPDATE|BEGIN/);
});

test('GET do painel usa leitura (rev estável) e mesas vêm leves', async () => {
  const store = new MemoryStore();
  const app = createApp({ store, env: { NODE_ENV: 'test' } });
  const call = async (method, p, body, cookie) => app.handle({
    method, path: p.split('?')[0],
    query: Object.fromEntries(new URLSearchParams(p.split('?')[1] || '')),
    headers: { cookie: cookie || '', origin: 'http://localhost', 'content-type': 'application/json' },
    body: body || {}, ip: '127.0.0.1',
  });
  const reg = await call('POST', '/api/register', {
    restaurantName: 'Perf', ownerName: 'Dono', email: 'perf@exemplo.test',
    password: 'senha12345', whatsapp: '92999999999', demo: true,
  });
  assert.equal(reg.status, 201);
  const cookie = String(reg.headers['set-cookie']).split(';')[0];
  const revBefore = store.state.rev;
  for (const p of ['/api/me', '/api/plan', '/api/settings', '/api/dashboard',
    '/api/orders?limit=200', '/api/products', '/api/categories', '/api/tables',
    '/api/finance', '/api/users', '/api/plans']) {
    const res = await call('GET', p, null, cookie);
    assert.equal(res.status, 200, p);
  }
  assert.equal(store.state.rev, revBefore, 'trocar de aba não regrava o estado');

  const tables = await call('GET', '/api/tables', null, cookie);
  assert.ok(tables.body.tables.length >= 5);
  assert.ok(tables.body.tables.every((t) => t.qrSvg === null));
  assert.ok(Buffer.byteLength(JSON.stringify(tables.body)) < 10000, 'lista de mesas leve');
  const tablesQr = await call('GET', '/api/tables?qr=1', null, cookie);
  assert.match(tablesQr.body.tables[0].qrSvg, /<svg/);

  const orders = await call('GET', '/api/orders?limit=2', null, cookie);
  assert.ok(orders.body.orders.length <= 2);
  assert.equal(orders.body.limit, 2);
  assert.ok(orders.body.total >= orders.body.orders.length);
});

test('frontend: cache por aba, prefetch, dedupe, debounce e skeleton', () => {
  const front = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'public', 'styles.css'), 'utf8');
  const toml = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8');
  assert.match(front, /const apiCache = new Map\(\)/);
  assert.match(front, /apiInflight/);
  assert.match(front, /invalidateAfterMutation/);
  assert.match(front, /TAB_PREFETCH/);
  assert.match(front, /pointerenter/);
  assert.match(front, /requestIdleCallback/);
  assert.match(front, /Promise\.allSettled\(\[\s*api\('\/api\/me'\)/);
  assert.match(front, /debounce\(\(e\) => renderList/);
  assert.match(front, /class="skeleton"/);
  assert.match(front, /preload="none"/);
  assert.match(css, /\.skeleton-card/);
  assert.match(css, /content-visibility:auto/);
  assert.match(toml, /stale-while-revalidate/);
});
