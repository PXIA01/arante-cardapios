'use strict';
/**
 * Camada de persistência — Arante Softweres, Cardápios Inteligentes.
 *
 * Todo o estado da aplicação é um documento JSON versionado:
 *   { version, rev, restaurants[], users[], sessions[], invites[],
 *     categories[], products[], promotions[], tables[], orders[],
 *     customers[], messages[], financeEntries[], agentQuestions[], agentConversations[],
 *     platformOrders[], rateLimits[] }
 *
 * Cada array é uma "tabela" lógica; toda linha de restaurante carrega
 * restaurantId (isolamento total entre restaurantes). `orders` são os
 * pedidos de comida; `platformOrders` são os checkouts InfinitePay
 * (ativação/manutenção/upgrade do plano e pagamento online de pedido).
 *
 * Em produção (Neon Postgres via DATABASE_URL) o documento vive numa linha
 * JSONB. Leituras usam SELECT simples (sem trava nem regrava); escritas
 * rodam numa transação com SELECT ... FOR UPDATE, então instâncias
 * simultâneas da Netlify Function não perdem escrita uma da outra.
 * Sem DATABASE_URL, cai para arquivo local (desenvolvimento);
 * nos testes, MemoryStore/FileStore temporário.
 *
 * Contratos: read(fn) — fn(state) só lê; transact(fn) — fn(state) muta
 * o rascunho e retorna o resultado. Transação sem mudança não regrava.
 * Sucesso = commit. Erro com `persist === true` (ex.: contador de rate
 * limit) também commita o rascunho antes de relançar; qualquer outro erro
 * faz rollback. Rede (InfinitePay) NUNCA roda dentro da transação.
 */
const fs = require('node:fs');
const path = require('node:path');

function emptyState() {
  return {
    version: 1,
    rev: 0,
    restaurants: [],
    users: [],
    sessions: [],
    invites: [],
    categories: [],
    products: [],
    promotions: [],
    tables: [],
    orders: [],
    customers: [],
    messages: [],
    financeEntries: [],
    agentQuestions: [],
    agentConversations: [],
    platformOrders: [],
    rateLimits: [],
  };
}

function sanitizeConnectionString(raw) {
  if (typeof raw !== 'string') return '';
  let value = raw.trim();
  // Aceita formas comuns de copiar/colar sem nunca logar o segredo:
  // DATABASE_URL=..., psql 'postgresql://...', "postgresql://...", quebras.
  value = value.replace(/^DATABASE_URL\s*=\s*/i, '').trim();
  value = value.replace(/^psql\s+/i, '').trim();
  for (let i = 0; i < 3; i += 1) {
    const first = value[0]; const last = value[value.length - 1];
    if (value.length >= 2 && ((first === "'" && last === "'") || (first === '"' && last === '"') || (first === '`' && last === '`'))) {
      value = value.slice(1, -1).trim();
      value = value.replace(/^psql\s+/i, '').trim();
    } else break;
  }
  value = value.replace(/\s+/g, '').replace(/;$/, '');
  if (!/^postgres(?:ql)?:\/\//i.test(value)) return value;
  try {
    const url = new URL(value);
    // O node-postgres não precisa do channel_binding do libpq; strings do
    // Neon podem trazê-lo e algumas versões do pg o repassam ao servidor.
    url.searchParams.delete('channel_binding');
    // SSL é configurado explicitamente abaixo; remover o sslmode evita que
    // o pg o reinterprete ou sobrescreva o objeto ssl explícito.
    url.searchParams.delete('sslmode');
    return url.toString();
  } catch {
    return value;
  }
}

function sanitizeError(err) {
  const code = err && (err.code || err.name) ? String(err.code || err.name) : 'unknown';
  let message = err && err.message ? String(err.message) : 'erro desconhecido';
  message = message
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[connection-string omitida]')
    .replace(/(password|senha|DATABASE_URL)\s*[:=]\s*[^\s,;]+/gi, '$1=[omitido]')
    .slice(0, 300);
  return { code, message };
}

function normalizeState(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  for (const key of Object.keys(base)) {
    if (Array.isArray(base[key])) base[key] = Array.isArray(raw[key]) ? raw[key] : [];
  }
  base.version = raw.version || 1;
  base.rev = Number(raw.rev) || 0;
  return base;
}

// Serializa transações dentro de um processo (stores de arquivo/memória).
class Queue {
  constructor() { this.tail = Promise.resolve(); }
  run(fn) {
    const result = this.tail.then(fn, fn);
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }
}

class MemoryStore {
  constructor(initial) {
    this.kind = 'memory';
    this.state = normalizeState(initial ? structuredClone(initial) : null);
    this.queue = new Queue();
  }
  async ping() { return true; }
  async read(fn) {
    // Clone: leitura nunca vaza mutação acidental para o estado vivo.
    return fn(structuredClone(this.state));
  }
  async transact(fn) {
    return this.queue.run(async () => {
      const draft = structuredClone(this.state);
      const before = JSON.stringify(draft);
      try {
        const result = await fn(draft);
        if (JSON.stringify(draft) !== before) { draft.rev += 1; this.state = draft; }
        return result;
      } catch (err) {
        if (err && err.persist && JSON.stringify(draft) !== before) {
          draft.rev += 1; this.state = draft;
        }
        throw err;
      }
    });
  }
}

class FileStore {
  constructor(file) {
    this.kind = 'file';
    this.file = file;
    this.queue = new Queue();
  }
  load() {
    try {
      return normalizeState(JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch (err) {
      if (err.code === 'ENOENT') return emptyState();
      throw err;
    }
  }
  save(state) {
    fs.mkdirSync(path.dirname(path.resolve(this.file)), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, this.file); // substituição atômica
  }
  async ping() { this.load(); return true; }
  async read(fn) { return fn(this.load()); }
  async transact(fn) {
    return this.queue.run(async () => {
      const draft = this.load();
      const before = JSON.stringify(draft);
      try {
        const result = await fn(draft);
        if (JSON.stringify(draft) !== before) { draft.rev += 1; this.save(draft); }
        return result;
      } catch (err) {
        if (err && err.persist && JSON.stringify(draft) !== before) {
          draft.rev += 1; this.save(draft);
        }
        throw err;
      }
    });
  }
}

const TABLE = 'arante_cardapios_state';
const ROW_ID = 'main';

class PostgresStore {
  /**
   * @param {object} opts
   * @param {string} [opts.connectionString] DATABASE_URL (Neon)
   * @param {object} [opts.pool] pool injetado com connect() (testes)
   * @param {object} [opts.client] cliente único injetado com query() (testes)
   */
  constructor(opts = {}) {
    this.kind = 'postgres';
    this.connectionString = sanitizeConnectionString(opts.connectionString || '');
    this.pool = opts.pool || null;
    this.injectedClient = opts.client || null;
  }
  getPool() {
    if (!this.pool) {
      // Require preguiçoso: modo arquivo local e testes não precisam de deps.
      const { Pool } = require('pg');
      const cs = this.connectionString || '';
      if (!/^postgres(?:ql)?:\/\//i.test(cs)) {
        const err = new Error('DATABASE_URL ausente ou em formato inválido');
        err.code = 'DATABASE_URL_INVALID';
        throw err;
      }
      const needsSsl = /neon\.tech/i.test(cs) || !/localhost|127\.0\.0\.1/i.test(cs);
      this.pool = new Pool({
        connectionString: cs,
        max: 3,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 10000,
        query_timeout: 15000,
        ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      });
      this.pool.on('error', (err) => {
        const safe = sanitizeError(err);
        console.error(`[arante-cardapios] erro no pool Postgres (${safe.code}): ${safe.message}`);
      });
    }
    return this.pool;
  }
  async ping() {
    // Health REAL: SELECT 1 no banco, não só "processo de pé".
    const client = this.injectedClient || (await this.getPool().connect());
    try {
      await client.query('SELECT 1 AS ok');
      return true;
    } finally {
      if (!this.injectedClient && client.release) client.release();
    }
  }
  async read(fn) {
    const client = this.injectedClient || (await this.getPool().connect());
    try {
      // Sem BEGIN/FOR UPDATE/UPDATE: abas e polling não travam nem
      // regravam o documento inteiro (com imagens base64) a cada leitura.
      const res = await client.query(`SELECT doc FROM ${TABLE} WHERE id = $1`, [ROW_ID]);
      return await fn(normalizeState(res.rows[0] ? res.rows[0].doc : null));
    } catch (err) {
      if (err && err.code === '42P01') return fn(emptyState()); // tabela ainda não criada
      throw err;
    } finally {
      if (!this.injectedClient && client.release) client.release();
    }
  }
  async transact(fn) {
    const client = this.injectedClient || (await this.getPool().connect());
    let finished = false;
    try {
      await client.query('BEGIN');
      await client.query(
        `CREATE TABLE IF NOT EXISTS ${TABLE} (id text PRIMARY KEY, doc jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`
      );
      await client.query(
        `INSERT INTO ${TABLE} (id, doc) VALUES ($1, $2::jsonb) ON CONFLICT (id) DO NOTHING`,
        [ROW_ID, JSON.stringify(emptyState())]
      );
      const res = await client.query(`SELECT doc FROM ${TABLE} WHERE id = $1 FOR UPDATE`, [ROW_ID]);
      const draft = normalizeState(res.rows[0] ? res.rows[0].doc : null);
      const before = JSON.stringify(draft);
      let result;
      try {
        result = await fn(draft);
      } catch (err) {
        const after = JSON.stringify(draft);
        if (err && err.persist && after !== before) {
          draft.rev += 1;
          await client.query(`UPDATE ${TABLE} SET doc = $2::jsonb, updated_at = now() WHERE id = $1`,
            [ROW_ID, JSON.stringify(draft)]);
          await client.query('COMMIT');
        } else {
          await client.query('ROLLBACK');
        }
        finished = true;
        throw err;
      }
      if (JSON.stringify(draft) !== before) {
        draft.rev += 1;
        await client.query(`UPDATE ${TABLE} SET doc = $2::jsonb, updated_at = now() WHERE id = $1`,
          [ROW_ID, JSON.stringify(draft)]);
      }
      await client.query('COMMIT');
      finished = true;
      return result;
    } catch (err) {
      if (!finished) {
        try { await client.query('ROLLBACK'); } catch { /* já fechado */ }
      }
      throw err;
    } finally {
      if (!this.injectedClient && client.release) client.release();
    }
  }
}

function createStoreFromEnv(env = process.env) {
  if (sanitizeConnectionString(env.DATABASE_URL || '')) {
    return new PostgresStore({ connectionString: env.DATABASE_URL });
  }
  const file = env.DATA_FILE || path.join(process.cwd(), 'data.json');
  return new FileStore(file);
}

module.exports = {
  emptyState, normalizeState, MemoryStore, FileStore, PostgresStore,
  createStoreFromEnv, sanitizeConnectionString, sanitizeError,
};
