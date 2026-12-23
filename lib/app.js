'use strict';
/**
 * Arante Softweres — Cardápios Inteligentes (API JSON, sem framework).
 *
 * createApp({ store, now, env, fetchImpl, timeZone, rateLimit,
 *             publicRateLimit, secureCookie }) -> { handle(req), store }
 *   req  = { method, path, query, headers, body, ip }
 *          body pode ser objeto já parseado ou string JSON.
 *   resp = { status, headers, body }  (body objeto; string em CSV/HTML)
 * Testes injetam store em memória/arquivo temporário, `now` fixo e
 * `fetchImpl` mock da InfinitePay. Rede nunca roda dentro da transação.
 *
 * Sessão em cookie HttpOnly; mutações com cookie exigem JSON e Origin da
 * mesma origem (CSRF). Isolamento total por restaurantId em toda leitura
 * e escrita do painel. Erros sempre { error: codigo, message: pt-BR }.
 *
 * PLANOS (checkout InfinitePay, sem renovação automática, sem chave API):
 *  - empresarial: ativação R$ 300,00 + manutenção R$ 99,00/30 dias.
 *    Cardápio digital com QR de mesa, pedidos mesa/retirada/delivery,
 *    pagamento online Pix/cartão ou no balcão, painel/kanban, promoções,
 *    financeiro e mensagens prontas WhatsApp.
 *  - enterprise:  ativação R$ 500,00 + manutenção R$ 147,00/30 dias.
 *    Tudo do Avançado + agente de atendimento no WhatsApp, domínio
 *    próprio, site profissional e SEO no Google (schema.org).
 * Cadastro nasce PENDENTE: login liberado para completar a configuração
 * e pagar a ativação. A demonstração gratuita do Avançado dura 24h
 * exatas pelo relógio do servidor, uma por e-mail/restaurante, com dados
 * seed editáveis e pagamentos simulados (sem dinheiro real). Ao expirar,
 * operação e pedidos encerram, os dados ficam preservados e o login só
 * acessa planos/checkout/suporte até assinar Avançado ou Enterprise.
 * Restaurante real pendente sem demonstração não recebe pedidos.
 * Primeiros 30 dias de manutenção incluídos na ativação/upgrade (sem
 * encurtar manutenção já paga). Renovação manual soma 30 dias ao maior
 * entre hoje e o vencimento. Upgrade Avançado->Enterprise cobra só a
 * diferença de ativação (R$ 200,00). Downgrade não é vendido.
 * Manutenção vencida pausa os recursos premium SEM apagar dados:
 * cardápio público continua em leitura, pedidos novos pausam com
 * mensagem elegante, painel fica em leitura/exportação (status de
 * pedido já aberto pode ser concluído), agente/site/pagamento online
 * pausam e QR de mesa nova não é gerado (mesas existentes continuam
 * listadas). Pagou a manutenção, tudo volta na hora.
 */
const crypto = require('node:crypto');
const { hashPassword, verifyPassword, sha256, safeEqual, randomToken, randomCode, hashCode, id } = require('./security');
const { createStoreFromEnv } = require('./store');

const SESSION_COOKIE = 'arante_cardapios_session';
const SESSION_DAYS = 30;
const ROLES = ['dono', 'gerente', 'atendimento', 'cozinha'];
const ORDER_STATUSES = ['novo', 'aceito', 'preparando', 'pronto', 'entregue', 'finalizado', 'cancelado'];
const ORDER_FLOW = {
  novo: ['aceito', 'cancelado'],
  aceito: ['preparando', 'cancelado'],
  preparando: ['pronto', 'cancelado'],
  pronto: ['entregue', 'finalizado'],
  entregue: ['finalizado'],
  finalizado: [],
  cancelado: [],
};
const ORDER_TYPES = ['mesa', 'retirada', 'delivery'];
const LOCAL_METHODS = ['pix', 'cartao', 'dinheiro', 'outro'];
const MAINTENANCE_DAYS = 30;
const DEMO_TRIAL_MS = 24 * 60 * 60 * 1000;
const PLANS = [
  {
    id: 'empresarial', label: 'Avançado', name: 'Avançado', rank: 1,
    badge: 'Plano Premium',
    description: 'Plano Premium — Para restaurantes que buscam uma experiência digital completa.',
    activationCents: 30000, maintenanceCents: 9900,
    maintenanceDays: MAINTENANCE_DAYS, maintenanceIncludedDays: MAINTENANCE_DAYS,
    features: {
      cardapioDigital: true, qrMesas: true, pedidos: true, painel: true,
      kanban: true, promocoes: true, financeiro: true, equipe: true,
      mensagensWhatsapp: true, pagamentoOnline: true, agente: false, agenteWhatsapp: false,
      dominioProprio: false, siteOficial: false, seo: false,
    },
    featureList: [
      'Cardápio digital com QR Code por mesa e link público',
      'Pedidos na mesa, para retirada e delivery, com taxa e pedido mínimo',
      'Pagamento online Pix/cartão (InfinitePay), Pix manual de qualquer banco ou no balcão',
      'Painel com kanban da cozinha, dashboard e financeiro',
      'Promoções e cupons, clientes e mensagens prontas de WhatsApp (envio manual)',
      'Equipe com perfis: dono, gerente, atendimento e cozinha',
      'Primeiros 30 dias de manutenção incluídos na ativação',
    ],
    excludes: ['Agente de atendimento no WhatsApp', 'Domínio próprio', 'Site profissional e SEO no Google'],
  },
  {
    id: 'enterprise', label: 'Enterprise', name: 'Enterprise', rank: 2,
    badge: 'Topo de linha',
    description: 'Para operações maiores e negócios com necessidades personalizadas.',
    activationCents: 50000, maintenanceCents: 14700,
    maintenanceDays: MAINTENANCE_DAYS, maintenanceIncludedDays: MAINTENANCE_DAYS,
    features: {
      cardapioDigital: true, qrMesas: true, pedidos: true, painel: true,
      kanban: true, promocoes: true, financeiro: true, equipe: true,
      mensagensWhatsapp: true, pagamentoOnline: true, agente: true, agenteWhatsapp: true,
      dominioProprio: true, siteOficial: true, seo: true,
    },
    featureList: [
      'Tudo do plano Avançado, incluindo pagamento online e Pix manual',
      'Agente de atendimento no WhatsApp, respondendo só com dados reais e enviando o link do cardápio/pedido',
      'Domínio próprio do restaurante com status de implantação acompanhado no painel',
      'Site profissional do restaurante com SEO no Google e dados estruturados (schema.org)',
      'Primeiros 30 dias de manutenção incluídos na ativação',
    ],
    excludes: [],
  },
];
const PLAN_BY_ID = Object.fromEntries(PLANS.map((p) => [p.id, p]));
const UPGRADE_RULE = 'Upgrade Avançado para Enterprise paga só a diferença de ativação (R$ 200,00) '
  + 'e inclui os primeiros 30 dias de manutenção do Enterprise, sem encurtar manutenção já paga e vigente. '
  + 'Downgrade não é vendido pelo checkout.';
const MAINTENANCE_RULE = 'Avançado (R$ 99,00) e Enterprise (R$ 147,00) têm manutenção a cada 30 dias, '
  + 'sem renovação automática: os primeiros 30 dias estão incluídos na ativação/upgrade e cada pagamento '
  + 'de manutenção soma 30 dias ao maior entre hoje e o vencimento. Se a manutenção vencer, o cardápio '
  + 'público continua em leitura e o painel em leitura/exportação, mas pedidos novos, agente, site e '
  + 'pagamento online pausam até pagar a manutenção de novo. Nada é apagado.';
function planById(v) {
  return PLAN_BY_ID[String(v || '').trim().toLowerCase()] || null;
}
function fmtBRL(cents) {
  const v = (Number(cents) || 0) / 100;
  return `R$ ${v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}
function planView(plan) {
  return {
    id: plan.id, label: plan.label, name: plan.name, badge: plan.badge, description: plan.description, rank: plan.rank,
    activationCents: plan.activationCents, priceCents: plan.activationCents,
    priceLabel: fmtBRL(plan.activationCents), activationLabel: fmtBRL(plan.activationCents),
    maintenanceCents: plan.maintenanceCents, maintenancePriceCents: plan.maintenanceCents,
    maintenanceLabel: `${fmtBRL(plan.maintenanceCents)}/30 dias`,
    maintenanceDays: plan.maintenanceDays, maintenanceIncludedDays: plan.maintenanceIncludedDays,
    billing: {
      type: 'activation_plus_maintenance', activationCents: plan.activationCents,
      maintenanceCents: plan.maintenanceCents, maintenanceDays: plan.maintenanceDays, autoRenew: false,
    },
    features: { ...plan.features },
    featureList: [...plan.featureList], includes: [...plan.featureList], excludes: [...plan.excludes],
  };
}
const plansView = () => PLANS.map(planView);

const LOGO_MAX_BYTES = 300 * 1024;
const COVER_MAX_BYTES = 800 * 1024;
const PHOTO_MAX_BYTES = 600 * 1024;
const VIDEO_MAX_BYTES = 2 * 1024 * 1024;
const MAX_BODY_CHARS = 4 * 1024 * 1024;

class HttpError extends Error {
  constructor(status, message, code, opts = {}) {
    super(message);
    this.status = status;
    this.code = code || 'error';
    if (opts.persist) this.persist = true;
    if (opts.data) this.data = opts.data;
  }
}
const bad = (m, c) => new HttpError(400, m, c || 'validation');
const unauthorized = () => new HttpError(401, 'Sessão inválida ou expirada. Faça login de novo.', 'unauthorized');
const forbidden = (m) => new HttpError(403, m || 'Você não tem permissão para isso.', 'forbidden');
const notFound = (m) => new HttpError(404, m || 'Não encontramos o que você procura.', 'not_found');
const conflict = (m, c) => new HttpError(409, m, c || 'conflict');

/* ---------------- validação / normalização ---------------- */
const FIELD_LABELS = {
  name: 'o nome', restaurantName: 'o nome do restaurante', ownerName: 'o seu nome',
  email: 'o e-mail', password: 'a senha', newPassword: 'a nova senha',
  whatsapp: 'o WhatsApp', customerWhatsapp: 'o WhatsApp', address: 'o endereço',
  instagram: 'o Instagram', slug: 'o endereço do link', priceCents: 'o preço',
  amountCents: 'o valor', date: 'a data', code: 'o código', plan: 'o plano',
  message: 'a mensagem', categoryId: 'a categoria', productId: 'o prato',
  deliveryFeeCents: 'a taxa de entrega', minOrderCents: 'o pedido mínimo',
  stock: 'o estoque', qty: 'a quantidade', couponCode: 'o cupom',
};
const fieldLabel = (field) => FIELD_LABELS[field] || 'esse campo';

function reqStr(input, field, label, max = 200) {
  const v = input ? input[field] : undefined;
  if (typeof v !== 'string' || !v.trim()) throw bad(`Informe ${label || fieldLabel(field)}.`);
  return v.trim().slice(0, max);
}
function optStr(input, field, fallback = '', max = 500) {
  const v = input ? input[field] : undefined;
  if (v === undefined || v === null) return fallback;
  return String(v).trim().slice(0, max);
}
function num(v, field, { min = -Infinity, max = Infinity, integer = false, fallback } = {}) {
  if (v === undefined || v === null || v === '') {
    if (fallback !== undefined) return fallback;
    throw bad(`Informe ${fieldLabel(field)}.`);
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw bad(`Confira ${fieldLabel(field)}: o valor informado não é válido.`);
  return integer ? Math.round(n) : n;
}
const money = (v, field, fallback) => num(v, field, { min: 0, max: 100000000, integer: true, fallback });
function bool(v, fallback = false) {
  if (v === undefined || v === null) return fallback;
  return v === true || v === 'true' || v === 1;
}
function normEmail(v) {
  const email = String(v || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) throw bad('Informe um e-mail válido.');
  return email;
}
function checkPassword(v) {
  const p = String(v || '');
  if (p.length < 8) throw bad('A senha precisa ter pelo menos 8 caracteres.');
  if (p.length > 200) throw bad('A senha é longa demais. Use até 200 caracteres.');
  return p;
}
function slugify(v) {
  return String(v || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}
const RESERVED_SLUGS = new Set(['api', 'entrar', 'cardapio', 'site', 'pagamento', 'admin', 'login', 'cadastro', 'arante', 'www']);
function checkSlug(v, fallbackName) {
  const slug = slugify(v || fallbackName || '');
  if (slug.length < 3 || RESERVED_SLUGS.has(slug)) {
    throw bad('Escolha um endereço de link com pelo menos 3 letras ou números (ex.: pizzaria-do-ze).');
  }
  return slug;
}
function digits(v) { return String(v || '').replace(/\D/g, ''); }
function normWhatsapp(v, required = false) {
  const d = digits(v);
  if (!d) { if (required) throw bad('Informe o WhatsApp.'); return ''; }
  if (d.length < 10 || d.length > 13) throw bad('WhatsApp inválido. Use DDD + número (ex.: 92 99999-9999).');
  return d;
}
function normColor(v, fallback) {
  if (v === undefined || v === null || v === '') return fallback;
  const s = String(v).trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(s)) throw bad('Cor inválida. Use o formato #RRGGBB (ex.: #e11d48).');
  return s.toLowerCase();
}
function normInstagram(v) {
  const s = String(v || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '');
  if (!s) return '';
  if (!/^[A-Za-z0-9._]{1,30}$/.test(s)) throw bad('Confira o Instagram: informe só o nome de usuário, sem espaços.');
  return s;
}
function normHandle(v) {
  const s = String(v || '').trim().replace(/^@/, '').replace(/^\$/, '');
  if (!s) return '';
  if (!/^[A-Za-z0-9._-]{2,60}$/.test(s)) throw bad('Confira o handle da InfinitePay: use só letras, números, ponto, hífen ou underline.');
  return s;
}

/* Pix manual (qualquer banco): chave validada por tipo e BR Code EMV
 * gerado localmente. Não há confirmação automática: o restaurante
 * confere o recebimento e confirma/recusa no painel. */
function validCpf(d) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  for (const len of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < len; i += 1) sum += Number(d[i]) * (len + 1 - i);
    if (((sum * 10) % 11) % 10 !== Number(d[len])) return false;
  }
  return true;
}
function validCnpj(d) {
  if (!/^\d{14}$/.test(d) || /^(\d)\1{13}$/.test(d)) return false;
  for (const len of [12, 13]) {
    let sum = 0; let weight = len - 7;
    for (let i = 0; i < len; i += 1) { sum += Number(d[i]) * weight; weight = weight === 2 ? 9 : weight - 1; }
    if (((sum % 11) < 2 ? 0 : 11 - (sum % 11)) !== Number(d[len])) return false;
  }
  return true;
}
function normPixKey(value, typeIn) {
  const raw = String(value || '').trim();
  if (!raw) return { key: '', keyType: '' };
  let type = String(typeIn || '').trim().toLowerCase()
    .replace('aleatoria', 'aleatoria').replace('random', 'aleatoria')
    .replace('telefone', 'telefone').replace('celular', 'telefone')
    .replace('e-mail', 'email');
  const d = digits(raw);
  if (!type) {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw)) type = 'aleatoria';
    else if (raw.includes('@')) type = 'email';
    else if (d.length === 14) type = 'cnpj';
    else if (raw.startsWith('+') || d.length >= 12) type = 'telefone';
    else if (d.length === 11 && validCpf(d)) type = 'cpf';
    else if (d.length === 10 || d.length === 11) type = 'telefone';
    else type = 'cpf';
  }
  if (!['cpf', 'cnpj', 'email', 'telefone', 'aleatoria'].includes(type)) {
    throw bad('Confira o tipo da chave Pix: CPF, CNPJ, e-mail, telefone ou aleatória.');
  }
  if (type === 'cpf') {
    if (!validCpf(d)) throw bad('Confira a chave Pix: o CPF informado não é válido.');
    return { key: d, keyType: type };
  }
  if (type === 'cnpj') {
    if (!validCnpj(d)) throw bad('Confira a chave Pix: o CNPJ informado não é válido.');
    return { key: d, keyType: type };
  }
  if (type === 'email') {
    const key = raw.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key) || key.length > 77) throw bad('Confira a chave Pix: informe um e-mail válido.');
    return { key, keyType: type };
  }
  if (type === 'telefone') {
    const local = d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
    if (!/^\d{10,11}$/.test(local)) throw bad('Confira a chave Pix: use telefone com DDD (ex.: 92 99999-9999).');
    return { key: `+55${local}`, keyType: type };
  }
  const key = raw.toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key)) {
    throw bad('Confira a chave Pix aleatória: ela tem formato de código com hífens.');
  }
  return { key, keyType: type };
}
function maskPixKey(key, type) {
  const s = String(key || '');
  if (!s) return '';
  if (type === 'email') {
    const [user, domain] = s.split('@');
    return `${user.slice(0, 2)}***@${domain || ''}`;
  }
  if (type === 'aleatoria') return `${s.slice(0, 8)}…${s.slice(-4)}`;
  const d = digits(s);
  return d.length > 4 ? `***${d.slice(-4)}` : '***';
}
const pixText = (v, max) => String(v || '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, ' ')
  .replace(/\s+/g, ' ').trim().toUpperCase().slice(0, max);
function crc16Ccitt(text) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
    crc &= 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
function pixBrCode({ key, receiverName, city, amountCents, txid }) {
  const field = (id, value) => `${id}${String(value.length).padStart(2, '0')}${value}`;
  const merchant = field('00', 'br.gov.bcb.pix') + field('01', key);
  const cleanTxid = String(txid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const payload = field('00', '01') + field('26', merchant) + field('52', '0000')
    + field('53', '986') + field('54', (amountCents / 100).toFixed(2))
    + field('58', 'BR') + field('59', pixText(receiverName, 25) || 'RESTAURANTE')
    + field('60', pixText(city, 15) || 'BRASIL') + field('62', field('05', cleanTxid)) + '6304';
  return payload + crc16Ccitt(payload);
}
// Imagem base64 (data URL PNG/JPEG/WebP; SVG recusado por segurança) com
// teto de tamanho e conferência dos magic bytes — nada de arquivo
// disfarçado de imagem guardado no banco.
function validateImage(value, { label = 'Imagem', maxBytes = PHOTO_MAX_BYTES } = {}) {
  if (value === undefined || value === null || value === '') return '';
  const s = String(value).trim();
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(s);
  if (!m) throw bad(`${label} inválida: envie uma imagem PNG, JPG ou WebP.`);
  const buf = Buffer.from(m[2].replace(/\s/g, ''), 'base64');
  if (!buf.length || buf.length > maxBytes) {
    throw bad(`${label} muito grande: depois de comprimida ela pode ter no máximo ${Math.round(maxBytes / 1024)} KB.`);
  }
  const kind = m[1];
  const magicOk = (kind === 'png' && buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)
    || (kind === 'jpeg' && buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    || (kind === 'webp' && buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP');
  if (!magicOk) throw bad(`${label} inválida: o arquivo não é uma imagem PNG, JPG ou WebP de verdade.`);
  return `data:image/${kind};base64,${buf.toString('base64')}`;
}
function validateImageOrUrl(value, opts) {
  if (value === undefined || value === null || value === '') return '';
  const s = String(value).trim();
  if (/^https:\/\//i.test(s)) {
    if (s.length > 500) throw bad(`${opts.label} inválida: o link é longo demais.`);
    try { new URL(s); } catch { throw bad(`${opts.label} inválida: confira o link da imagem.`); }
    return s;
  }
  return validateImage(s, opts);
}
function validateVideo(value) {
  if (value === undefined || value === null || value === '') return '';
  const s = String(value).trim();
  if (/^https:\/\//i.test(s)) {
    if (s.length > 500) throw bad('Vídeo inválido: o link é longo demais.');
    try { new URL(s); } catch { throw bad('Vídeo inválido: confira o link do vídeo.'); }
    return s;
  }
  const m = /^data:video\/(mp4|webm);base64,([A-Za-z0-9+/=\s]+)$/.exec(s);
  if (!m) throw bad('Vídeo inválido: envie um link https ou um arquivo MP4/WebM pequeno.');
  const buf = Buffer.from(m[2].replace(/\s/g, ''), 'base64');
  if (!buf.length || buf.length > VIDEO_MAX_BYTES) {
    throw bad('Vídeo muito grande: o upload pode ter no máximo 2 MB. Para vídeos maiores, use um link.');
  }
  const magicOk = (m[1] === 'mp4' && buf.length > 8 && buf.toString('ascii', 4, 8) === 'ftyp')
    || (m[1] === 'webm' && buf.length > 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3);
  if (!magicOk) throw bad('Vídeo inválido: o arquivo não é um MP4/WebM de verdade.');
  return `data:video/${m[1]};base64,${buf.toString('base64')}`;
}
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function checkDate(v, label = 'a data') {
  const s = String(v || '');
  if (!DATE_RE.test(s)) throw bad(`Informe ${label} corretamente (ano-mês-dia).`);
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw bad(`A data informada não é válida. Confira ${label} e tente de novo.`);
  }
  return s;
}
function optDate(v, label) {
  if (v === undefined || v === null || v === '') return '';
  return checkDate(v, label);
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function parseHHMM(v) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ''));
  if (!m) throw bad('Horário inválido. Confira o horário e tente de novo.');
  const h = Number(m[1]); const min = Number(m[2]);
  if (h > 23 || min > 59) throw bad('Horário inválido. Confira o horário e tente de novo.');
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}
const hhmmToMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
// Horários por dia da semana (0=domingo). Fechamento menor que a abertura
// é virada de madrugada (ex.: 18:00–02:00), comum em restaurante.
function defaultHours() {
  const day = () => ({ closed: false, open: '10:00', close: '23:00', breakStart: '', breakEnd: '' });
  return { 0: day(), 1: day(), 2: day(), 3: day(), 4: day(), 5: day(), 6: day() };
}
function normHours(input, fallback) {
  if (input === undefined || input === null) return fallback || defaultHours();
  // Texto livre ("Seg a Sex 11h-23h") é guardado à parte como hoursText;
  // a grade estruturada continua valendo para abrir/fechar pedidos.
  if (typeof input === 'string') return fallback || defaultHours();
  if (typeof input !== 'object') throw bad('Confira os horários de funcionamento e tente de novo.');
  const out = {};
  for (let d = 0; d <= 6; d += 1) {
    const raw = Array.isArray(input) ? input[d] : (input[d] !== undefined ? input[d] : input[String(d)]);
    const base = (fallback && fallback[d]) || defaultHours()[d];
    if (raw === undefined || raw === null) { out[d] = { ...base }; continue; }
    const closed = bool(raw.closed, false);
    const open = raw.open ? parseHHMM(raw.open) : base.open;
    const close = raw.close ? parseHHMM(raw.close) : base.close;
    const breakStart = raw.breakStart ? parseHHMM(raw.breakStart) : '';
    const breakEnd = raw.breakEnd ? parseHHMM(raw.breakEnd) : '';
    if (!closed && open === close) throw bad('Abertura e fechamento não podem ser o mesmo horário.');
    if ((breakStart && !breakEnd) || (!breakStart && breakEnd)) throw bad('Informe início e fim do intervalo, ou deixe os dois vazios.');
    if (breakStart && hhmmToMin(breakEnd) <= hhmmToMin(breakStart)) throw bad('O fim do intervalo precisa ser depois do início.');
    out[d] = { closed, open, close, breakStart, breakEnd };
  }
  return out;
}
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
function stripAccents(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function normalizeTableKey(value) {
  return stripAccents(value).trim().toUpperCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
function tableNumberKey(value) {
  const match = normalizeTableKey(value).match(/^(?:MESA-?)?0*(\d+)$/);
  return match ? String(Number(match[1])) : '';
}
function findTableByInput(tables, input) {
  const key = normalizeTableKey(input);
  if (!key) return null;
  const exact = tables.find((t) => normalizeTableKey(t.code) === key)
    || tables.find((t) => normalizeTableKey(t.name) === key);
  if (exact) return exact;

  const number = tableNumberKey(input);
  if (!number) return null;
  const candidates = tables.map((table) => {
    let score = 0;
    if (tableNumberKey(table.code) === number) {
      score = /^MESA-?\d+$/.test(normalizeTableKey(table.code)) ? 3 : 2;
    } else if (tableNumberKey(table.name) === number) {
      score = 1;
    }
    return { table, score };
  }).filter((candidate) => candidate.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!candidates.length) return null;
  if (candidates[1] && candidates[1].score === candidates[0].score) return null;
  return candidates[0].table;
}

function createApp(options = {}) {
  const env = options.env || process.env;
  const store = options.store || createStoreFromEnv(env);
  const nowFn = options.now || (() => new Date());
  const timeZone = options.timeZone || env.TZ_NAME || 'America/Boa_Vista';
  const rateCfg = { max: 10, windowMs: 15 * 60 * 1000, ...(options.rateLimit || {}) };
  const publicRateCfg = { max: 60, windowMs: 60 * 60 * 1000, ...(options.publicRateLimit || {}) };
  const allowedOrigins = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const secureCookie = options.secureCookie !== undefined
    ? options.secureCookie
    : (env.COOKIE_SECURE === '1' || env.NODE_ENV === 'production');
  // Checkout InfinitePay (padrão provado nos produtos do Deulen, sem chave
  // API). fetchImpl é injetável para testes; em produção é o fetch global.
  const fetchImpl = options.fetchImpl || ((...args) => fetch(...args));
  const platformHandle = () => normHandle(env.INFINITEPAY_HANDLE || 'arantedev') || 'arantedev';
  const infinitePayApiBase = () => String(env.INFINITEPAY_API_BASE || 'https://api.checkout.infinitepay.io').replace(/\/+$/, '');
  function publicBaseUrl(req) {
    const configured = String(env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
    if (configured) return configured;
    const host = req && req.headers && req.headers.host;
    if (host) {
      const proto = (req.headers['x-forwarded-proto'] || '').split(',')[0].trim()
        || (env.NODE_ENV === 'production' || env.NETLIFY === 'true' ? 'https' : 'http');
      return `${proto}://${host}`;
    }
    return 'https://arante-softwere-cardapio-inteligente.netlify.app';
  }
  async function infinitePay(pathname, payload) {
    const res = await fetchImpl(infinitePayApiBase() + pathname, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined,
    });
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
    return { status: res.status, ok: res.ok, data };
  }

  const now = () => nowFn();
  const nowIso = () => now().toISOString();
  const nowMs = () => now().getTime();
  function localParts() {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
      }).formatToParts(now());
      const get = (t) => parts.find((p) => p.type === t).value;
      const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
      return {
        date: `${get('year')}-${get('month')}-${get('day')}`,
        minutes: (Number(get('hour')) % 24) * 60 + Number(get('minute')),
        weekday: weekdayMap[get('weekday')],
      };
    } catch {
      const d = now();
      return { date: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), weekday: d.getUTCDay() };
    }
  }
  const todayStr = () => localParts().date;
  // Data local (fuso do restaurante) de um instante ISO, p/ relatórios.
  function localDateOf(iso) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
        .format(new Date(iso));
    } catch { return String(iso || '').slice(0, 10); }
  }
  function isOpenNow(restaurant) {
    const { minutes, weekday } = localParts();
    const hours = restaurant.hours || defaultHours();
    const inWindow = (day, mins, overnightFromYesterday) => {
      if (!day || day.closed) return false;
      const open = hhmmToMin(day.open); const close = hhmmToMin(day.close);
      if (overnightFromYesterday) return close < open && mins < close;
      if (close > open) {
        if (mins < open || mins >= close) return false;
      } else if (mins < open) return false; // virada: vale até a madrugada de amanhã
      if (day.breakStart && day.breakEnd
        && mins >= hhmmToMin(day.breakStart) && mins < hhmmToMin(day.breakEnd)) return false;
      return true;
    };
    return inWindow(hours[weekday], minutes, false)
      || inWindow(hours[(weekday + 6) % 7], minutes, true);
  }

  function json(status, body, headers = {}) {
    return { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers }, body };
  }
  function sessionCookie(token, req) {
    const secure = secureCookie || (req.headers && req.headers['x-forwarded-proto'] === 'https');
    return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
  }
  const clearCookie = () => `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
  function cookieToken(req) {
    const header = (req.headers && req.headers.cookie) || '';
    for (const part of String(header).split(';')) {
      const [k, ...rest] = part.trim().split('=');
      if (k === SESSION_COOKIE) return rest.join('=');
    }
    return null;
  }
  function checkCsrf(req) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
    const ct = (req.headers && req.headers['content-type']) || '';
    const hasBody = req.body !== undefined && req.body !== null && req.body !== '';
    if (hasBody && !ct.includes('application/json')) {
      throw new HttpError(415, 'Não conseguimos ler esse envio. Recarregue a página e tente de novo.', 'unsupported_media_type');
    }
    if (cookieToken(req)) {
      const origin = req.headers && req.headers.origin;
      if (origin) {
        let originHost = null;
        try { originHost = new URL(origin).host; } catch { /* inválida abaixo */ }
        const host = req.headers.host;
        if (!allowedOrigins.includes(origin) && (!originHost || (host && originHost !== host))) {
          throw new HttpError(403, 'Por segurança, recarregue a página e tente de novo.', 'csrf');
        }
      }
    }
  }
  function rateLimit(state, key, cfg = rateCfg) {
    const t = nowMs();
    state.rateLimits = state.rateLimits.filter((r) => t - r.windowStart < cfg.windowMs);
    let entry = state.rateLimits.find((r) => r.key === key);
    if (!entry) { entry = { key, count: 0, windowStart: t }; state.rateLimits.push(entry); }
    if (entry.count >= cfg.max) {
      throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.', 'rate_limited', { persist: true });
    }
    entry.count += 1;
  }
  const rateLimitClear = (state, key) => { state.rateLimits = state.rateLimits.filter((r) => r.key !== key); };

  /* ---------------- sessão / auth / permissões ---------------- */
  function createSession(state, user) {
    const token = randomToken();
    const t = nowMs();
    state.sessions = state.sessions.filter((s) => new Date(s.expiresAt).getTime() > t);
    state.sessions.push({
      id: id('ses'), userId: user.id, restaurantId: user.restaurantId,
      tokenHash: sha256(token), createdAt: nowIso(),
      expiresAt: new Date(t + SESSION_DAYS * 86400 * 1000).toISOString(),
    });
    return token;
  }
  function authContext(state, req) {
    const token = cookieToken(req);
    if (!token) return null;
    const session = state.sessions.find((s) => safeEqual(s.tokenHash, sha256(token)));
    if (!session || new Date(session.expiresAt).getTime() <= nowMs()) return null;
    const user = state.users.find((u) => u.id === session.userId);
    if (!user || !user.active) return null;
    const restaurant = state.restaurants.find((r) => r.id === user.restaurantId);
    if (!restaurant) return null;
    return { user, restaurant, session };
  }
  function requireAuth(state, req) {
    const ctx = authContext(state, req);
    if (!ctx) throw unauthorized();
    return ctx;
  }
  function requireRole(ctx, roles) {
    if (!roles.includes(ctx.user.role)) throw forbidden();
  }
  function makeRecoveryCodes(user) {
    const codes = Array.from({ length: 8 }, () => randomCode(3, 4));
    user.recoveryCodes = codes.map((code) => ({ hash: hashCode(code), usedAt: null, createdAt: nowIso() }));
    return codes;
  }
  const rows = (state, key, restaurantId) => state[key].filter((r) => r.restaurantId === restaurantId);
  const findRow = (state, key, restaurantId, rowId) => state[key].find((r) => r.restaurantId === restaurantId && r.id === rowId);

  /* ---------------- configurações do restaurante ---------------- */
  function defaultSettings() {
    return {
      orderConfig: {
        acceptTable: true, acceptPickup: true, acceptDelivery: true,
        deliveryFeeCents: 0, minOrderCents: 0, estimatedMinutes: 40,
        enforceHours: true, acceptOrders: true,
      },
      infinitepayHandle: '',
      manualPix: { enabled: false, key: '', keyType: '', receiverName: '', city: '', bank: '' },
      messageTemplates: {
        confirmacao: 'Olá, {nome}! Recebemos seu pedido {codigo} no {restaurante} ({total}). Já vamos preparar!',
        aceito: 'Olá, {nome}! Seu pedido {codigo} foi aceito e já entra na cozinha.',
        preparando: 'Olá, {nome}! Seu pedido {codigo} está sendo preparado.',
        pronto: 'Olá, {nome}! Seu pedido {codigo} está pronto.',
        entregue: 'Olá, {nome}! Seu pedido {codigo} foi entregue. Bom apetite!',
        cancelado: 'Olá, {nome}. Seu pedido {codigo} foi cancelado. Qualquer dúvida, chama a gente por aqui.',
        retorno: 'Olá, {nome}! Sentimos sua falta no {restaurante}. Que tal pedir de novo hoje?',
        aniversario: 'Parabéns, {nome}! O {restaurante} te deseja um feliz aniversário.',
        cupom: 'Olá, {nome}! Use o cupom {cupom} no {restaurante} e aproveite.',
      },
      automations: {
        statusMessages: true, returnEnabled: true, birthdayEnabled: true,
        returnCouponCode: '', stuckOrderMinutes: 30,
      },
      site: { enabled: true, title: '', description: '', about: '' },
      demoMode: false,
      demoCopilot: { completed: [], dismissed: false, updatedAt: null },
      enterprise: {
        whatsappAgent: {
          enabled: true, status: 'pendente_conexao', provider: 'nao_conectado',
          phone: '', greeting: '', notes: '',
        },
        customDomain: { domain: '', status: 'pendente' },
        seo: { status: 'pendente', city: '', keywords: '' },
      },
    };
  }
  function ensureSettings(restaurant) {
    const base = defaultSettings();
    const cur = restaurant.settings && typeof restaurant.settings === 'object' ? restaurant.settings : {};
    cur.orderConfig = { ...base.orderConfig, ...(cur.orderConfig || {}) };
    cur.messageTemplates = { ...base.messageTemplates, ...(cur.messageTemplates || {}) };
    cur.automations = { ...base.automations, ...(cur.automations || {}) };
    cur.site = { ...base.site, ...(cur.site || {}) };
    const ent = cur.enterprise && typeof cur.enterprise === 'object' ? cur.enterprise : {};
    cur.enterprise = {
      whatsappAgent: { ...base.enterprise.whatsappAgent, ...(ent.whatsappAgent || {}) },
      customDomain: { ...base.enterprise.customDomain, ...(ent.customDomain || {}) },
      seo: { ...base.enterprise.seo, ...(ent.seo || {}) },
    };
    if (typeof cur.demoMode !== 'boolean') cur.demoMode = false;
    cur.demoCopilot = { ...base.demoCopilot, ...(cur.demoCopilot && typeof cur.demoCopilot === 'object' ? cur.demoCopilot : {}) };
    if (!Array.isArray(cur.demoCopilot.completed)) cur.demoCopilot.completed = [];
    if (typeof cur.infinitepayHandle !== 'string') cur.infinitepayHandle = '';
    cur.manualPix = { ...base.manualPix, ...(cur.manualPix && typeof cur.manualPix === 'object' ? cur.manualPix : {}) };
    restaurant.settings = cur;
    if (!restaurant.hours) restaurant.hours = defaultHours();
    return cur;
  }

  /* ---------------- plano / assinatura / gating ---------------- */
  function normalizeSubscription(restaurant) {
    if (!restaurant.subscription || typeof restaurant.subscription !== 'object') {
      restaurant.subscription = {
        planId: 'empresarial', chosenPlanId: 'empresarial', status: 'pending',
        activatedAt: null, upgradedAt: null, maintenanceEndsAt: null, history: [],
      };
    }
    const sub = restaurant.subscription;
    const plan = planById(sub.planId) || PLANS[0];
    sub.planId = plan.id;
    sub.chosenPlanId = (planById(sub.chosenPlanId) || plan).id;
    if (sub.status !== 'active') sub.status = 'pending';
    if (!Array.isArray(sub.history)) sub.history = [];
    if (sub.demoTrial !== null && sub.demoTrial !== undefined
      && (typeof sub.demoTrial !== 'object' || !sub.demoTrial.startedAt || !sub.demoTrial.endsAt)) {
      sub.demoTrial = null;
    }
    if (sub.demoTrial === undefined) sub.demoTrial = null;
    return sub;
  }
  function maintenanceInfo(restaurant) {
    const sub = normalizeSubscription(restaurant);
    const plan = PLAN_BY_ID[sub.planId];
    const base = {
      priceCents: plan.maintenanceCents, days: plan.maintenanceDays,
      includedDays: plan.maintenanceIncludedDays, autoRenew: false, rule: MAINTENANCE_RULE,
    };
    if (sub.status === 'pending') {
      return { ...base, status: 'pending_activation', endsAt: null, daysLeft: null, nextDueAt: null, alertLevel: null };
    }
    const endsMs = sub.maintenanceEndsAt ? Date.parse(sub.maintenanceEndsAt) : null;
    if (endsMs && endsMs > nowMs()) {
      const daysLeft = Math.ceil((endsMs - nowMs()) / 86400000);
      return {
        ...base, status: 'active', endsAt: sub.maintenanceEndsAt, daysLeft,
        nextDueAt: sub.maintenanceEndsAt, alertLevel: daysLeft <= 7 ? 'warning' : null,
      };
    }
    return {
      ...base, status: 'expired', endsAt: sub.maintenanceEndsAt || null, daysLeft: 0,
      nextDueAt: sub.maintenanceEndsAt || null, alertLevel: 'critical',
    };
  }
  // Demonstração gratuita: Avançado completo por 24h exatas do
  // servidor. Enterprise continua bloqueado. Pedidos/pagamentos são
  // simulados e marcados demo; após expirar nada operacional volta sem
  // assinatura, mas todos os dados editados ficam preservados.
  function demoTrialInfo(restaurant) {
    const sub = normalizeSubscription(restaurant);
    const trial = sub.demoTrial;
    if (!trial) {
      return {
        status: 'none', active: false, expired: false, planId: 'empresarial',
        startedAt: null, endsAt: null, serverNow: nowIso(), secondsLeft: 0, durationHours: 24,
        durationSeconds: 24 * 60 * 60, elapsedSeconds: 0, progressPercent: 0,
      };
    }
    const startedMs = Date.parse(trial.startedAt);
    const storedEndsMs = Date.parse(trial.endsAt);
    // Nunca confie num endsAt gravado além de startedAt+24h (demo antiga,
    // relógio/fuso divergente ou dado legado): o teto é sempre 24h exatas.
    const endsMs = Number.isFinite(startedMs)
      ? Math.min(storedEndsMs, startedMs + DEMO_TRIAL_MS)
      : storedEndsMs;
    const currentMs = nowMs();
    const active = sub.status === 'pending' && Number.isFinite(endsMs) && endsMs > currentMs;
    const expired = sub.status === 'pending' && Number.isFinite(endsMs) && endsMs <= currentMs;
    const secondsLeft = active
      ? Math.min(24 * 60 * 60, Math.ceil((endsMs - currentMs) / 1000))
      : 0;
    return {
      status: sub.status === 'active' ? 'converted' : active ? 'active' : 'expired',
      active, expired, planId: 'empresarial',
      startedAt: trial.startedAt,
      endsAt: Number.isFinite(endsMs) ? new Date(endsMs).toISOString() : trial.endsAt,
      serverNow: new Date(currentMs).toISOString(),
      secondsLeft,
      durationHours: 24,
      durationSeconds: 24 * 60 * 60,
      elapsedSeconds: active ? (24 * 60 * 60) - secondsLeft : (expired ? 24 * 60 * 60 : 0),
      progressPercent: active
        ? Math.round((((24 * 60 * 60) - secondsLeft) / (24 * 60 * 60)) * 1000) / 10
        : (expired ? 100 : 0),
      message: active
        ? 'Demonstração gratuita do plano Avançado ativa por 24 horas.'
        : expired
          ? 'Sua demonstração de 24 horas terminou. Assine o Avançado ou o Enterprise para continuar sem perder seus dados.'
          : 'Demonstração convertida em assinatura.',
    };
  }
  const demoTrialActive = (restaurant) => demoTrialInfo(restaurant).active;
  const demoTrialExpired = (restaurant) => demoTrialInfo(restaurant).expired;
  function startDemoTrial(restaurant, identity = {}) {
    const sub = normalizeSubscription(restaurant);
    if (sub.status === 'active') {
      throw conflict('Este restaurante já tem plano ativo e não precisa de demonstração.', 'already_active');
    }
    if (sub.demoTrial) {
      const info = demoTrialInfo(restaurant);
      if (info.active) return info;
      throw conflict(
        'A demonstração gratuita de 24 horas já foi usada neste restaurante/e-mail e não pode ser renovada. Assine um plano para continuar.',
        'demo_already_used');
    }
    const startedMs = nowMs();
    sub.planId = 'empresarial';
    sub.chosenPlanId = 'empresarial';
    sub.demoTrial = {
      planId: 'empresarial',
      startedAt: new Date(startedMs).toISOString(),
      endsAt: new Date(startedMs + DEMO_TRIAL_MS).toISOString(),
      emailHash: identity.email ? sha256(String(identity.email).trim().toLowerCase()) : '',
      whatsappHash: identity.whatsapp ? sha256(digits(identity.whatsapp)) : '',
      slug: restaurant.slug,
    };
    sub.history.push({ type: 'demo_started', toPlanId: 'empresarial', at: nowIso(), endsAt: sub.demoTrial.endsAt });
    ensureSettings(restaurant);
    restaurant.settings.demoMode = true;
    restaurant.settings.orderConfig.acceptOrders = true;
    restaurant.settings.orderConfig.enforceHours = false;
    restaurant.updatedAt = nowIso();
    return demoTrialInfo(restaurant);
  }
  function isDemoMode(restaurant) {
    ensureSettings(restaurant);
    return normalizeSubscription(restaurant).status === 'pending'
      && restaurant.settings.demoMode === true
      && demoTrialActive(restaurant);
  }
  function ensureDemoModeFromSeed(state, restaurant) {
    ensureSettings(restaurant);
    if (normalizeSubscription(restaurant).status !== 'pending') return false;
    const seeded = ['categories', 'products', 'tables', 'orders']
      .some((key) => rows(state, key, restaurant.id).some((r) => r.demo));
    if (!seeded && !restaurant.settings.demoMode) return false;
    // Migração de demonstrações antigas sem prazo: ganham as 24h a partir
    // do primeiro acesso após esta versão; depois disso, expira de verdade.
    if (!normalizeSubscription(restaurant).demoTrial) {
      const owner = state.users.find((u) => u.restaurantId === restaurant.id && u.role === 'dono');
      startDemoTrial(restaurant, { email: owner && owner.email, whatsapp: restaurant.whatsapp });
      state.__needsPersist = true; // leitura pública migra uma vez e persiste
    }
    restaurant.settings.demoMode = true;
    return isDemoMode(restaurant);
  }
  function requireDemoNotExpired(restaurant) {
    if (demoTrialExpired(restaurant)) {
      throw new HttpError(403,
        'Sua demonstração gratuita de 24 horas terminou. Seus dados estão preservados: assine o Avançado ou o Enterprise para continuar.',
        'demo_expired');
    }
  }
  // Recursos EFETIVOS agora: pendente real = nada público; pendente demo =
  // recursos do plano escolhido para prova; manutenção vencida = só
  // leitura; ativo em dia = recursos do plano.
  function effectiveFeatures(restaurant) {
    const sub = normalizeSubscription(restaurant);
    const plan = PLAN_BY_ID[sub.planId];
    if (sub.status === 'pending') {
      if (isDemoMode(restaurant)) {
        return {
          ...PLAN_BY_ID.empresarial.features,
          cardapioLeitura: true, painelLeitura: true, pedidosNovos: true,
          demoMode: true, demoTrial: true, demoExpired: false,
        };
      }
      return {
        ...Object.fromEntries(Object.keys(plan.features).map((k) => [k, false])),
        cardapioLeitura: true, painelLeitura: true, pedidosNovos: false,
        demoMode: false, demoTrial: false, demoExpired: demoTrialExpired(restaurant),
      };
    }
    if (maintenanceInfo(restaurant).status !== 'active') {
      return {
        ...Object.fromEntries(Object.keys(plan.features).map((k) => [k, false])),
        cardapioDigital: true, cardapioLeitura: true, painel: true, painelLeitura: true,
        financeiro: true, pedidosNovos: false, demoMode: false,
      };
    }
    return { ...plan.features, cardapioLeitura: true, painelLeitura: true, pedidosNovos: true, demoMode: false };
  }
  const planActive = (restaurant) => normalizeSubscription(restaurant).status === 'active';
  const maintenanceActive = (restaurant) => maintenanceInfo(restaurant).status === 'active';
  const fullyActive = (restaurant) => planActive(restaurant) && maintenanceActive(restaurant);
  // Escrita no painel: pendente pode completar a configuração; manutenção
  // vencida deixa o painel em leitura/exportação (status de pedido aberto
  // é a exceção, tratada na rota de status).
  function requirePanelWrite(restaurant) {
    requireDemoNotExpired(restaurant);
    if (planActive(restaurant) && !maintenanceActive(restaurant)) {
      throw new HttpError(403,
        'A manutenção do plano venceu: o painel está em modo leitura. Pague a manutenção para voltar a editar e receber pedidos.',
        'maintenance_expired');
    }
  }
  function requireFeature(restaurant, feature, label) {
    const sub = normalizeSubscription(restaurant);
    requireDemoNotExpired(restaurant);
    if (sub.status === 'pending' && isDemoMode(restaurant)) {
      if (!PLAN_BY_ID.empresarial.features[feature]) {
        throw new HttpError(403,
          `${label[0].toUpperCase() + label.slice(1)} é recurso do plano Enterprise e não entra na demonstração gratuita do Avançado. Assine o Enterprise para liberar.`,
          'plan_upgrade_required');
      }
      return;
    }
    if (sub.status === 'pending') {
      throw new HttpError(403,
        `Ative o plano ${PLAN_BY_ID[sub.planId].label} para liberar ${label}.`,
        'activation_required');
    }
    if (!maintenanceActive(restaurant)) {
      throw new HttpError(403,
        `A manutenção do plano venceu e ${label} está pausado. Pague a manutenção para reativar.`,
        'maintenance_expired');
    }
    if (!PLAN_BY_ID[sub.planId].features[feature]) {
      throw new HttpError(403,
        `${label[0].toUpperCase() + label.slice(1)} é recurso do plano Enterprise. Faça o upgrade para liberar.`,
        'plan_upgrade_required');
    }
  }
  function subscriptionStatus(restaurant) {
    const sub = normalizeSubscription(restaurant);
    const plan = PLAN_BY_ID[sub.planId];
    const maint = maintenanceInfo(restaurant);
    const features = effectiveFeatures(restaurant);
    const pausedFeatures = Object.keys(plan.features).filter((k) => plan.features[k] && !features[k]);
    const alerts = [];
    const demoTrial = demoTrialInfo(restaurant);
    if (demoTrial.active) {
      alerts.push({
        code: 'demo_active', level: 'info',
        message: `Demonstração gratuita do Avançado ativa até ${demoTrial.endsAt}. Explore tudo do Avançado; Enterprise continua bloqueado.`,
        action: { type: 'activation', kind: 'activation', planId: 'empresarial', amountCents: PLAN_BY_ID.empresarial.activationCents },
      });
    } else if (demoTrial.expired) {
      alerts.push({
        code: 'demo_expired', level: 'critical',
        message: 'Sua demonstração de 24 horas terminou. Assine o Avançado ou o Enterprise para continuar sem perder seus dados.',
        action: { type: 'activation', kind: 'activation', planId: plan.id, amountCents: plan.activationCents },
      });
    } else if (sub.status === 'pending') {
      alerts.push({
        code: 'activation_pending', level: 'warning',
        message: `Ative o plano ${plan.label} por ${fmtBRL(plan.activationCents)} para abrir o cardápio para pedidos. Os primeiros 30 dias de manutenção estão incluídos.`,
        action: { type: 'activation', kind: 'activation', planId: plan.id, amountCents: plan.activationCents },
      });
    } else if (maint.status === 'expired') {
      alerts.push({
        code: 'maintenance_expired', level: 'critical',
        message: `Manutenção do plano ${plan.label} vencida: cardápio em leitura e pedidos novos pausados. Pague ${fmtBRL(plan.maintenanceCents)} para reativar por 30 dias.`,
        action: { type: 'maintenance', kind: 'maintenance', planId: plan.id, amountCents: plan.maintenanceCents },
      });
    } else if (maint.daysLeft !== null && maint.daysLeft <= 7) {
      alerts.push({
        code: 'maintenance_expiring', level: 'warning',
        message: `Manutenção do plano ${plan.label} vence em ${maint.daysLeft} dia(s). Renovar soma 30 dias ao vencimento, sem perder dias.`,
        action: { type: 'maintenance', kind: 'maintenance', planId: plan.id, amountCents: plan.maintenanceCents },
      });
    }
    const upgradeOptions = sub.status === 'active'
      ? PLANS.filter((p) => p.rank > plan.rank).map((p) => ({
        planId: p.id, label: p.label, type: 'upgrade', kind: 'upgrade',
        activationDifferenceCents: p.activationCents - plan.activationCents,
        amountCents: p.activationCents - plan.activationCents,
        maintenanceCents: p.maintenanceCents, maintenanceIncludedDays: p.maintenanceIncludedDays,
        rule: UPGRADE_RULE,
      }))
      : PLANS.filter((p) => p.id !== plan.id).map((p) => ({
        planId: p.id, label: p.label, type: 'activation', kind: 'activation',
        activationCents: p.activationCents, amountCents: p.activationCents,
        maintenanceCents: p.maintenanceCents, maintenanceIncludedDays: p.maintenanceIncludedDays,
        rule: 'Antes da ativação, trocar de plano é só escolher: paga-se a ativação cheia do plano escolhido.',
      }));
    const nextAction = sub.status === 'pending'
      ? { type: 'activation', kind: 'activation', planId: plan.id, amountCents: plan.activationCents }
      : maint.status === 'expired'
        ? { type: 'maintenance', kind: 'maintenance', planId: plan.id, amountCents: plan.maintenanceCents }
        : null;
    return {
      plan: plan.id, planId: plan.id, planLabel: plan.label, label: plan.label,
      activationCents: plan.activationCents, maintenanceCents: plan.maintenanceCents,
      maintenanceDays: plan.maintenanceDays, status: sub.status,
      chosenPlanId: sub.chosenPlanId,
      currentPlanId: sub.status === 'active' ? plan.id : null,
      activatedAt: sub.activatedAt || null, upgradedAt: sub.upgradedAt || null,
      maintenance: maint, maintenanceStatus: maint.status,
      maintenanceEndsAt: maint.endsAt, maintenanceDaysLeft: maint.daysLeft,
      endsAt: maint.endsAt, daysLeft: maint.daysLeft,
      features, planFeatures: { ...plan.features }, pausedFeatures,
      demoTrial, demo: demoTrial,
      alerts, upgradeOptions, upgradeRule: UPGRADE_RULE, maintenanceRule: MAINTENANCE_RULE,
      nextAction, history: [...sub.history].slice(-50).reverse(),
    };
  }

  /* ---------------- views ---------------- */
  const userView = (u) => ({
    id: u.id, name: u.name, email: u.email, role: u.role,
    restaurantId: u.restaurantId, active: u.active !== false,
    createdAt: u.createdAt,
  });
  function restaurantView(r) {
    ensureSettings(r);
    const subscription = subscriptionStatus(r);
    return {
      id: r.id, name: r.name, slug: r.slug,
      whatsapp: r.whatsapp || '', address: r.address || '', instagram: r.instagram || '',
      logo: r.logo || '', cover: r.cover || '', hasLogo: Boolean(r.logo), hasCover: Boolean(r.cover),
      brandColor: r.brandColor, accentColor: r.accentColor, hours: r.hours, hoursText: r.hoursText || '',
      settings: r.settings, planId: subscription.planId, subscription,
      features: subscription.features,
      publicLink: `/cardapio/${r.slug}`, siteLink: `/site/${r.slug}`,
      createdAt: r.createdAt, updatedAt: r.updatedAt,
    };
  }
  function publicRestaurantView(r) {
    ensureSettings(r);
    const features = effectiveFeatures(r);
    const oc = r.settings.orderConfig;
    return {
      id: r.id, name: r.name, slug: r.slug,
      whatsapp: r.whatsapp || '', address: r.address || '', instagram: r.instagram || '',
      logo: r.logo || '', cover: r.cover || '',
      brandColor: r.brandColor, accentColor: r.accentColor, hours: r.hours, hoursText: r.hoursText || '',
      openNow: isOpenNow(r),
      demoMode: Boolean(features.demoMode),
      demoTrial: demoTrialInfo(r),
      demoExpired: Boolean(features.demoExpired),
      acceptingOrders: Boolean(features.pedidosNovos && oc.acceptOrders
        && (!oc.enforceHours || isOpenNow(r))),
      orderConfig: {
        acceptTable: oc.acceptTable, acceptPickup: oc.acceptPickup, acceptDelivery: oc.acceptDelivery,
        acceptOrders: oc.acceptOrders, enforceHours: oc.enforceHours,
        deliveryFeeCents: oc.deliveryFeeCents, minOrderCents: oc.minOrderCents,
        estimatedMinutes: oc.estimatedMinutes,
      },
      paymentOptions: paymentOptions(r),
      features: {
        pagamentoOnline: Boolean(paymentOptions(r).onlineAutomatic),
        pixManual: Boolean(paymentOptions(r).manualPix),
        agente: Boolean(features.agente),
        agenteWhatsapp: Boolean(features.agenteWhatsapp),
        dominioProprio: Boolean(features.dominioProprio),
        seo: Boolean(features.seo),
        site: Boolean(features.siteOficial && r.settings.site.enabled),
        pedidosNovos: Boolean(features.pedidosNovos),
      },
      enterprise: {
        whatsappAgent: { ...r.settings.enterprise.whatsappAgent },
        customDomain: { ...r.settings.enterprise.customDomain },
        seo: { ...r.settings.enterprise.seo },
      },
      pausedMessage: features.demoExpired
        ? 'A demonstração gratuita deste restaurante terminou. Os pedidos estão pausados até a assinatura de um plano.'
        : !oc.acceptOrders
        ? 'Os pedidos online estão desligados no momento. Chama a gente no WhatsApp que atendemos você.'
        : (oc.enforceHours && !isOpenNow(r)
          ? 'O restaurante está fechado para pedidos agora. Confira os horários e peça quando abrirmos.'
          : (!features.pedidosNovos
            ? 'Estamos pausando os pedidos online por aqui no momento. Chama a gente no WhatsApp que atendemos você.'
            : '')),
    };
  }
  const categoryView = (c) => ({
    id: c.id, name: c.name, description: c.description || '',
    sortOrder: c.sortOrder || 0, active: c.active !== false, demo: Boolean(c.demo),
    createdAt: c.createdAt, updatedAt: c.updatedAt,
  });
  function effectivePriceCents(p) {
    const base = Number(p.priceCents) || 0;
    const promo = p.promoPriceCents === undefined || p.promoPriceCents === null
      ? null : Number(p.promoPriceCents);
    return promo !== null && promo > 0 && promo < base ? promo : base;
  }
  function productView(p) {
    return {
      id: p.id, categoryId: p.categoryId, name: p.name, description: p.description || '',
      priceCents: p.priceCents, price: (Number(p.priceCents) || 0) / 100,
      priceLabel: fmtBRL(p.priceCents),
      promoPriceCents: p.promoPriceCents === undefined ? null : p.promoPriceCents,
      promoPrice: p.promoPriceCents === undefined || p.promoPriceCents === null
        ? null : p.promoPriceCents / 100,
      effectivePriceCents: effectivePriceCents(p),
      photo: p.photo || '', video: p.video || '',
      optionGroups: p.optionGroups || [], available: p.available !== false,
      stock: p.stock === undefined ? null : p.stock,
      featured: Boolean(p.featured), prepMinutes: p.prepMinutes || null,
      sortOrder: p.sortOrder || 0, demo: Boolean(p.demo),
      createdAt: p.createdAt, updatedAt: p.updatedAt,
    };
  }
  const promotionView = (p) => ({
    id: p.id, code: p.code, description: p.description || '', type: p.type,
    value: p.value, minOrderCents: p.minOrderCents || 0,
    startsAt: p.startsAt || null, endsAt: p.endsAt || null,
    usageLimit: p.usageLimit === undefined ? null : p.usageLimit,
    usedCount: p.usedCount || 0, active: p.active !== false, demo: Boolean(p.demo),
    createdAt: p.createdAt, updatedAt: p.updatedAt,
  });
  function tableView(t, restaurant, req, opts = {}) {
    const link = `/cardapio/${restaurant.slug}?mesa=${encodeURIComponent(t.code)}`;
    const features = effectiveFeatures(restaurant);
    return {
      id: t.id, name: t.name, code: t.code, seats: t.seats || 4, active: t.active !== false, demo: Boolean(t.demo),
      link, url: req ? `${publicBaseUrl(req)}${link}` : link,
      // QR é só o link impresso: gera sempre (mesmo com ativação pendente
      // ou manutenção vencida). Quem pausa é o pedido, com erro claro.
      // Lista não carrega um SVG por mesa (era ~180 KB com 5 mesas):
      // o painel desenha o QR no canvas; ?qr=1/single devolve o SVG.
      qrSvg: opts.includeQr ? qrSvg(req ? `${publicBaseUrl(req)}${link}` : link) : null,
      qrPaused: !features.pedidosNovos,
      createdAt: t.createdAt, updatedAt: t.updatedAt,
    };
  }
  // QR em SVG gerado no backend (qrcode-generator, sem CDN). O frontend
  // também pode gerar a partir do link; se a dependência não estiver
  // instalada, qrSvg vem null e o link continua valendo.
  function qrSvg(text) {
    try {
      const qrcode = require('qrcode-generator');
      const qr = qrcode(0, 'M');
      qr.addData(String(text));
      qr.make();
      const count = qr.getModuleCount();
      const cell = 8; const margin = cell * 2;
      const size = count * cell + margin * 2;
      let rects = '';
      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (qr.isDark(r, c)) rects += `<rect x="${margin + c * cell}" y="${margin + r * cell}" width="${cell}" height="${cell}"/>`;
        }
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="QR Code"><rect width="${size}" height="${size}" fill="#ffffff"/><g fill="#111111">${rects}</g></svg>`;
    } catch { return null; }
  }

  /* Disponibilidade real de pagamento: automático exige handle próprio
   * (demo pode usar a plataforma, claramente); Pix manual exige chave
   * configurada. Nunca mandar pedido real para o handle da plataforma. */
  function paymentOptions(restaurant) {
    ensureSettings(restaurant);
    const features = effectiveFeatures(restaurant);
    const demo = Boolean(features.demoMode);
    const ownHandle = normHandle(restaurant.settings.infinitepayHandle || '');
    const mp = restaurant.settings.manualPix || {};
    const manualConfigured = Boolean(mp.enabled && mp.key && mp.receiverName && mp.city);
    const planAllows = Boolean(features.pagamentoOnline);
    return {
      onlineAutomatic: Boolean(planAllows && (ownHandle || demo)),
      onlineAutomaticDemo: Boolean(planAllows && demo),
      onlineSimulated: Boolean(planAllows && demo),
      onlineAutomaticReason: !planAllows
        ? 'Pagamento online não está disponível neste plano ou está pausado.'
        : (!ownHandle && !demo
          ? 'Pagamento online automático indisponível: o restaurante ainda não configurou o handle InfinitePay próprio.'
          : ''),
      manualPix: Boolean(planAllows && (manualConfigured || demo)),
      manualPixDemo: Boolean(planAllows && demo),
      manualPixSimulated: Boolean(planAllows && demo),
      manualPixBank: demo ? 'Demonstração (simulado)' : manualConfigured ? (mp.bank || '') : '',
      manualPixReceiver: demo ? 'Pagamento simulado — não pague' : manualConfigured ? mp.receiverName : '',
      counter: true,
    };
  }
  function requireOnlineAutomatic(restaurant) {
    requireFeature(restaurant, 'pagamentoOnline', 'o pagamento online');
    const opts = paymentOptions(restaurant);
    if (!opts.onlineAutomatic) {
      throw new HttpError(403, opts.onlineAutomaticReason
        + ' Escolha Pix manual, se estiver disponível, ou pagar no balcão.', 'infinitepay_handle_missing');
    }
    return opts;
  }
  function requireManualPix(restaurant) {
    requireFeature(restaurant, 'pagamentoOnline', 'o Pix manual');
    const opts = paymentOptions(restaurant);
    if (!opts.manualPix) {
      throw new HttpError(403,
        'Pix manual não está disponível neste restaurante. Escolha outra forma de pagamento.',
        'manual_pix_unavailable');
    }
    return opts;
  }
  function refreshManualPixExpiry(order) {
    if (order && order.paymentMethod === 'pix_manual' && order.manualPix
      && ['pendente_pix', 'aguardando_confirmacao_pix'].includes(order.paymentStatus)
      && order.manualPix.expiresAt && Date.parse(order.manualPix.expiresAt) <= nowMs()) {
      order.paymentStatus = 'expirado_pix';
      order.manualPix.expiredAt = nowIso();
      order.updatedAt = nowIso();
      order.events = [...(order.events || []), { status: order.status, event: 'pix_manual_expirado', at: nowIso(), by: 'sistema' }];
    }
    return order;
  }
  function attachManualPix(order, restaurant) {
    const demo = isDemoMode(restaurant);
    const mp = demo
      ? {
        key: 'demonstracao@arante.invalid', keyType: 'email',
        receiverName: 'DEMONSTRACAO NAO PAGUE', city: 'MANAUS', bank: 'Demonstração (simulado)',
      }
      : restaurant.settings.manualPix;
    const txid = (`AC${order.code.replace(/[^A-Za-z0-9]/g, '')}${crypto.randomBytes(3).toString('hex')}`)
      .replace(/[^A-Za-z0-9]/g, '').slice(0, 25);
    const brCode = pixBrCode({
      key: mp.key, receiverName: mp.receiverName, city: mp.city,
      amountCents: order.totalCents, txid,
    });
    order.manualPix = {
      keyType: mp.keyType, keyMasked: maskPixKey(mp.key, mp.keyType),
      receiverName: mp.receiverName, city: mp.city, bank: mp.bank || '',
      txid, brCode, qrSvg: qrSvg(brCode), amountCents: order.totalCents, simulated: demo,
      expiresAt: new Date(nowMs() + 30 * 60 * 1000).toISOString(),
      claimedAt: null, confirmedAt: null, confirmedBy: null, confirmedByName: '',
      rejectedAt: null, rejectedBy: null, rejectedByName: '', rejectionReason: '',
    };
    order.paymentMethod = 'pix_manual';
    order.paymentStatus = 'pendente_pix';
    order.localMethod = '';
    return order.manualPix;
  }
  function manualPixView(order) {
    if (!order.manualPix) return null;
    const mp = order.manualPix;
    return {
      keyType: mp.keyType || '', keyMasked: mp.keyMasked || '',
      receiverName: mp.receiverName || '', city: mp.city || '', bank: mp.bank || '',
      txid: mp.txid || '', brCode: mp.brCode || '', qrSvg: mp.qrSvg || null, simulated: Boolean(mp.simulated),
      amountCents: mp.amountCents, amountLabel: fmtBRL(mp.amountCents),
      expiresAt: mp.expiresAt || null, claimedAt: mp.claimedAt || null,
      confirmedAt: mp.confirmedAt || null, confirmedByName: mp.confirmedByName || '',
      rejectedAt: mp.rejectedAt || null, rejectedByName: mp.rejectedByName || '',
      rejectionReason: mp.rejectionReason || '',
    };
  }
  function orderView(o, { withToken = false } = {}) {
    const view = {
      id: o.id, code: o.code, type: o.type,
      tableId: o.tableId || null, tableCode: o.tableCode || '', tableName: o.tableName || '',
      customerName: o.customerName, customerWhatsapp: o.customerWhatsapp || '',
      address: o.address || '', items: o.items,
      subtotalCents: o.subtotalCents, discountCents: o.discountCents || 0,
      deliveryFeeCents: o.deliveryFeeCents || 0, totalCents: o.totalCents,
      totalLabel: fmtBRL(o.totalCents), couponCode: o.couponCode || '',
      note: o.note || '', status: o.status, cancelReason: o.cancelReason || '',
      paymentMethod: o.paymentMethod, localMethod: o.localMethod || '',
      paymentStatus: o.paymentStatus, demo: Boolean(o.demo),
      paymentLabel: o.paymentStatus === 'pago'
        ? (o.paymentMethod === 'pix_manual' ? 'Pix manual confirmado' : 'Pago online')
        : o.paymentStatus === 'estornado' ? 'Pagamento estornado'
          : o.paymentStatus === 'falhou' ? 'Pagamento não concluído'
            : o.paymentStatus === 'aguardando_confirmacao_pix' ? 'Aguardando confirmação do Pix'
              : o.paymentStatus === 'pendente_pix' ? 'Aguardando pagamento Pix'
                : o.paymentStatus === 'recusado_pix' ? 'Pix não confirmado'
                  : o.paymentStatus === 'expirado_pix' ? 'Pix expirado'
                    : o.paymentMethod === 'online' ? 'Aguardando pagamento online'
                      : 'Pagar no balcão',
      manualPix: manualPixView(o),
      paid: o.paymentStatus === 'pago',
      paidAt: o.paidAt || null,
      events: o.events || [], createdAt: o.createdAt, updatedAt: o.updatedAt,
      acceptedAt: o.acceptedAt || null, readyAt: o.readyAt || null,
      deliveredAt: o.deliveredAt || null, finishedAt: o.finishedAt || null,
      cancelledAt: o.cancelledAt || null,
    };
    if (withToken) view.token = o.publicToken;
    return view;
  }
  const customerView = (state, c) => {
    const orders = rows(state, 'orders', c.restaurantId)
      .filter((o) => o.customerId === c.id && o.status !== 'cancelado' && !o.demo);
    return {
      id: c.id, name: c.name, whatsapp: c.whatsapp || '', birthdate: c.birthdate || '',
      address: c.address || '', notes: c.notes || '', demo: Boolean(c.demo),
      stats: {
        orders: orders.length,
        totalSpentCents: orders.reduce((s, o) => s + o.totalCents, 0),
        lastOrderAt: orders.map((o) => o.createdAt).sort().pop() || null,
      },
      createdAt: c.createdAt, updatedAt: c.updatedAt,
    };
  };
  const financeEntryView = (e) => ({
    id: e.id, type: e.type, category: e.category || '', description: e.description || '',
    amountCents: e.amountCents, amount: e.amountCents / 100, amountLabel: fmtBRL(e.amountCents),
    date: e.date, dueDate: e.dueDate || '', method: e.method || '',
    status: e.status, createdAt: e.createdAt, updatedAt: e.updatedAt,
  });
  const messageView = (m) => ({
    id: m.id, type: m.type, orderId: m.orderId || null, customerId: m.customerId || null,
    customerName: m.customerName || '', whatsapp: m.whatsapp || '',
    text: m.text, link: m.link || '', createdAt: m.createdAt,
  });
  function waLink(whatsapp, text) {
    const d = digits(whatsapp);
    if (!d) return '';
    const full = d.length <= 11 ? `55${d}` : d;
    return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
  }
  function renderTemplate(template, vars) {
    return String(template || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? '' : String(vars[k])));
  }
  // Mensagem pronta registrada (sem envio automático: quem envia é a
  // equipe, abrindo o link wa.me com a prévia).
  function recordMessage(state, restaurant, { type, order, customer, text, whatsapp, customerName }) {
    ensureSettings(restaurant);
    if (restaurant.settings.automations.statusMessages === false && order) return null;
    const msg = {
      id: id('msg'), restaurantId: restaurant.id, type,
      orderId: order ? order.id : null, customerId: customer ? customer.id : null,
      customerName: customerName || (order && order.customerName) || (customer && customer.name) || '',
      whatsapp: whatsapp || (order && order.customerWhatsapp) || (customer && customer.whatsapp) || '',
      text, link: '', createdAt: nowIso(),
    };
    msg.link = waLink(msg.whatsapp, text);
    state.messages.push(msg);
    if (state.messages.length > 5000) state.messages = state.messages.slice(-5000);
    return msg;
  }
  function orderMessage(state, restaurant, order, type) {
    ensureSettings(restaurant);
    const template = restaurant.settings.messageTemplates[type]
      || restaurant.settings.messageTemplates.confirmacao;
    const text = renderTemplate(template, {
      nome: (order.customerName || '').split(' ')[0] || 'cliente',
      codigo: order.code, restaurante: restaurant.name,
      total: fmtBRL(order.totalCents), status: order.status,
      cupom: restaurant.settings.automations.returnCouponCode || '',
    });
    return recordMessage(state, restaurant, { type, order, text });
  }

  /* ---------------- checkout InfinitePay (plano e pedido online) ---------------- */
  // platformOrders.kind: activation | maintenance | upgrade | order
  // (order = pagamento online de um pedido de comida).
  // maintenanceCreditMs guarda quanta manutenção o pedido acrescentou,
  // para o estorno retirar exatamente isso, sem tocar em outros pagamentos.
  function applyPaidPlatformOrder(state, restaurant, order, source) {
    const sub = normalizeSubscription(restaurant);
    if (order.kind === 'order') {
      const food = state.orders.find((o) => o.id === order.foodOrderId && o.restaurantId === restaurant.id);
      if (food) {
        food.paymentStatus = 'pago';
        food.paymentMethod = 'online';
        food.paidAt = nowIso();
        food.updatedAt = nowIso();
        food.events = [...(food.events || []), { status: food.status, event: 'pagamento_online_confirmado', at: nowIso(), by: 'infinitepay' }];
      }
      return subscriptionStatus(restaurant);
    }
    const target = planById(order.toPlanId) || PLANS[0];
    if (order.previousPlanId === undefined) order.previousPlanId = sub.status === 'active' ? sub.planId : null;
    if (order.previousStatus === undefined) order.previousStatus = sub.status;
    const prevMaintEndsAt = sub.maintenanceEndsAt || null;
    if (order.previousMaintenanceEndsAt === undefined) order.previousMaintenanceEndsAt = prevMaintEndsAt;
    const prevMaintMs = prevMaintEndsAt ? Date.parse(prevMaintEndsAt) : null;
    let maintEndsMs = prevMaintMs;
    let creditMs = 0;
    if (order.kind === 'maintenance') {
      // Renovação manual: soma 30 dias ao maior entre hoje e o vencimento.
      maintEndsMs = Math.max(nowMs(), prevMaintMs || 0) + MAINTENANCE_DAYS * 86400000;
      creditMs = MAINTENANCE_DAYS * 86400000;
    } else {
      // Ativação/upgrade incluem os primeiros 30 dias, sem encurtar o já pago.
      maintEndsMs = Math.max(prevMaintMs || 0, nowMs() + target.maintenanceIncludedDays * 86400000);
      const coveredUntil = Math.max(nowMs(), prevMaintMs && prevMaintMs > nowMs() ? prevMaintMs : nowMs());
      creditMs = Math.max(0, maintEndsMs - coveredUntil);
    }
    order.maintenanceCreditMs = creditMs;
    order.maintenanceEndsAtAfter = maintEndsMs ? new Date(maintEndsMs).toISOString() : null;
    sub.planId = target.id;
    sub.chosenPlanId = target.id;
    sub.status = 'active';
    sub.maintenanceEndsAt = maintEndsMs ? new Date(maintEndsMs).toISOString() : prevMaintEndsAt;
    if (order.kind === 'activation' || !sub.activatedAt) sub.activatedAt = nowIso();
    if (order.kind === 'upgrade') sub.upgradedAt = nowIso();
    sub.lastOrderNsu = order.order_nsu;
    sub.history = [...(sub.history || []), {
      type: order.kind, source, order_nsu: order.order_nsu, amountCents: order.amountCents,
      fromPlanId: order.previousPlanId || null, toPlanId: target.id,
      previousMaintenanceEndsAt: prevMaintEndsAt,
      newMaintenanceEndsAt: sub.maintenanceEndsAt, at: nowIso(),
    }];
    restaurant.updatedAt = nowIso();
    return subscriptionStatus(restaurant);
  }
  // Estorno/chargeback: revoga SOMENTE o efeito daquele pedido. Se outro
  // pagamento já sustenta o plano atual, marca para conferência manual em
  // vez de derrubar o acesso sozinho.
  function refundPlatformOrder(state, restaurant, order) {
    if (order.kind === 'order') {
      const food = state.orders.find((o) => o.id === order.foodOrderId && o.restaurantId === restaurant.id);
      if (food && food.paymentStatus === 'pago') {
        food.paymentStatus = 'estornado';
        food.updatedAt = nowIso();
        food.events = [...(food.events || []), { status: food.status, event: 'pagamento_online_estornado', at: nowIso(), by: 'infinitepay' }];
      }
      return subscriptionStatus(restaurant);
    }
    const sub = normalizeSubscription(restaurant);
    const target = planById(order.toPlanId) || PLANS[0];
    const creditMs = Number(order.maintenanceCreditMs
      || (order.kind === 'maintenance' ? MAINTENANCE_DAYS * 86400000 : 0));
    if (creditMs && sub.maintenanceEndsAt) {
      const endsMs = Date.parse(sub.maintenanceEndsAt) - creditMs;
      sub.maintenanceEndsAt = endsMs > 0 ? new Date(endsMs).toISOString() : null;
    }
    let requiresReview = false;
    if (order.kind !== 'maintenance') {
      const current = PLAN_BY_ID[sub.planId];
      const support = rows(state, 'platformOrders', restaurant.id).filter((o) => o.order_nsu !== order.order_nsu
        && o.status === 'paid' && o.kind !== 'maintenance' && o.kind !== 'order'
        && (planById(o.toPlanId) || PLANS[0]).rank >= current.rank);
      if (support.length) {
        requiresReview = true;
      } else {
        const prevPlan = planById(order.previousPlanId);
        if (prevPlan && (order.previousStatus === 'active' || order.kind === 'upgrade')) {
          sub.planId = prevPlan.id;
          sub.chosenPlanId = prevPlan.id;
          sub.status = 'active';
        } else {
          sub.status = 'pending';
          sub.planId = target.id;
          sub.chosenPlanId = target.id;
        }
      }
    }
    order.refundRequiresReview = requiresReview;
    sub.history = [...(sub.history || []), {
      type: 'refund', source: 'infinitepay_refund', order_nsu: order.order_nsu,
      amountCents: order.amountCents, fromPlanId: target.id, toPlanId: sub.planId,
      status: sub.status, requiresReview, at: nowIso(),
    }];
    restaurant.updatedAt = nowIso();
    return subscriptionStatus(restaurant);
  }
  const platformOrderView = (o) => ({
    order_nsu: o.order_nsu, orderNsu: o.order_nsu, kind: o.kind, type: o.kind,
    planId: o.toPlanId || null, toPlanId: o.toPlanId || null, fromPlanId: o.fromPlanId || null,
    foodOrderId: o.foodOrderId || null, foodOrderCode: o.foodOrderCode || null,
    amountCents: o.amountCents, amountLabel: fmtBRL(o.amountCents), status: o.status,
    checkoutUrl: o.checkoutUrl || null,
    createdAt: o.createdAt, paidAt: o.paidAt || null, refundedAt: o.refundedAt || null,
    maintenanceEndsAtAfter: o.maintenanceEndsAtAfter || null,
    refundRequiresReview: Boolean(o.refundRequiresReview),
  });

  // Cria o link na InfinitePay FORA da transação (rede não segura o banco):
  // 1) transação prepara e grava o platformOrder pendente;
  // 2) POST /links; 3) transação grava checkoutUrl/slug ou o erro.
  async function createInfinitePayLink(req, prepared) {
    const { order, description, handle, redirectPath, customer } = prepared;
    const base = publicBaseUrl(req);
    let result;
    try {
      result = await infinitePay('/links', {
        handle,
        items: [{ description, price: order.amountCents, quantity: 1 }],
        order_nsu: order.order_nsu,
        redirect_url: `${base}${redirectPath}${redirectPath.includes('?') ? '&' : '?'}order_nsu=${encodeURIComponent(order.order_nsu)}`,
        webhook_url: `${base}/api/webhooks/infinitepay`,
        ...(customer ? { customer } : {}),
      });
    } catch (err) {
      await store.transact((state) => {
        const o = state.platformOrders.find((x) => x.order_nsu === order.order_nsu);
        if (o && o.status === 'pending') {
          o.status = 'checkout_error'; o.updatedAt = nowIso();
          if (o.kind === 'order') {
            const food = state.orders.find((x) => x.id === o.foodOrderId);
            if (food && food.paymentStatus !== 'pago') {
              food.paymentStatus = 'falhou'; food.updatedAt = nowIso();
              food.events = [...(food.events || []), { status: food.status, event: 'pagamento_online_falhou', at: nowIso(), by: 'infinitepay' }];
            }
          }
        }
      });
      console.error('[arante-cardapios] checkout erro de rede:', err && err.message ? err.message : err);
      return { error: json(502, { error: 'checkout_unavailable', message: 'Não foi possível abrir o checkout agora. Tente de novo em instantes.' }) };
    }
    const checkoutUrl = result.data.url || result.data.link || result.data.checkout_url || result.data.checkoutUrl;
    let validUrl = false;
    try { validUrl = new URL(checkoutUrl).protocol === 'https:'; } catch { validUrl = false; }
    if (!result.ok || !validUrl) {
      await store.transact((state) => {
        const o = state.platformOrders.find((x) => x.order_nsu === order.order_nsu);
        if (o && o.status === 'pending') {
          o.status = 'checkout_error'; o.updatedAt = nowIso();
          if (o.kind === 'order') {
            const food = state.orders.find((x) => x.id === o.foodOrderId);
            if (food && food.paymentStatus !== 'pago') {
              food.paymentStatus = 'falhou'; food.updatedAt = nowIso();
              food.events = [...(food.events || []), { status: food.status, event: 'pagamento_online_falhou', at: nowIso(), by: 'infinitepay' }];
            }
          }
        }
      });
      console.error('[arante-cardapios] checkout InfinitePay respondeu', result.status);
      return { error: json(502, { error: 'checkout_unavailable', message: 'Não foi possível abrir o checkout agora. Tente de novo em instantes.' }) };
    }
    const saved = await store.transact((state) => {
      const o = state.platformOrders.find((x) => x.order_nsu === order.order_nsu);
      o.slug = result.data.slug || result.data.invoice_slug || o.slug;
      o.checkoutUrl = checkoutUrl;
      o.status = 'pending';
      o.updatedAt = nowIso();
      const restaurant = state.restaurants.find((r) => r.id === o.restaurantId);
      return { order: platformOrderView(o), subscription: restaurant ? subscriptionStatus(restaurant) : null };
    });
    return { checkoutUrl, ...saved };
  }

  // POST /api/checkout { kind: 'activation'|'maintenance'|'upgrade', plan? }
  // Só o dono mexe em plano. Sem kind, cobra o próximo pagamento devido.
  async function createPlanCheckout(req) {
    const prepared = await store.transact((state) => {
      const ctx = requireAuth(state, req);
      requireRole(ctx, ['dono']);
      rateLimit(state, `checkout:${ctx.user.id}`, { max: 10, windowMs: 60 * 60 * 1000 });
      const restaurant = ctx.restaurant;
      const sub = normalizeSubscription(restaurant);
      const current = PLAN_BY_ID[sub.planId];
      const body = req.body || {};
      const rawKind = body.kind || body.type || null;
      const kindIn = rawKind ? String(rawKind).toLowerCase() : null;
      if (kindIn && !['activation', 'maintenance', 'upgrade'].includes(kindIn)) {
        throw bad('Tipo de checkout inválido. Use activation, maintenance ou upgrade.');
      }
      const planRaw = body.plan !== undefined ? body.plan : body.planId;
      const planIn = planRaw !== undefined && planRaw !== null && planRaw !== '' ? planById(planRaw) : null;
      if (planRaw !== undefined && planRaw !== null && planRaw !== '' && !planIn) {
        throw bad('Plano inválido. Escolha Avançado ou Enterprise.');
      }
      let kind; let target; let amountCents; let description;
      if (sub.status === 'pending') {
        if (kindIn === 'maintenance') {
          throw conflict('Ative o plano primeiro: a manutenção só existe depois da ativação.', 'activation_required');
        }
        // Antes de pagar, "upgrade" é só troca de escolha: ativação cheia
        // do plano de destino, sem cobrar diferença de quem não pagou nada.
        kind = 'activation';
        target = planIn || current;
        amountCents = target.activationCents;
        description = `Arante Cardápios — ativação do plano ${target.label}`;
        sub.planId = target.id;
        sub.chosenPlanId = target.id;
        restaurant.updatedAt = nowIso();
      } else if (kindIn === 'maintenance' || (!kindIn && !planIn)) {
        if (planIn && planIn.id !== current.id) {
          throw bad('Manutenção é sempre do plano atual. Para mudar de plano, use o upgrade.');
        }
        kind = 'maintenance';
        target = current;
        amountCents = current.maintenanceCents;
        description = `Arante Cardápios — manutenção do plano ${current.label} (30 dias)`;
      } else if (planIn || kindIn === 'upgrade') {
        if (!planIn) throw bad('Informe o plano de destino do upgrade.');
        if (planIn.rank === current.rank) {
          throw conflict(
            `Você já está no plano ${current.label}: a ativação não é cobrada de novo. Para manter tudo ativo, pague a manutenção de ${fmtBRL(current.maintenanceCents)}.`,
            'already_active',
          );
        }
        if (planIn.rank < current.rank) {
          throw conflict('Downgrade não é vendido pelo checkout. Fale com o suporte para mudar para um plano menor.', 'downgrade_not_available');
        }
        kind = 'upgrade';
        target = planIn;
        amountCents = target.activationCents - current.activationCents;
        description = `Arante Cardápios — upgrade ${current.label} para ${target.label} (diferença de ativação)`;
      } else {
        throw conflict('Não há pagamento devido agora.', 'already_active');
      }
      const order = {
        id: id('ord'),
        order_nsu: `AC-${nowMs().toString(36)}-${crypto.randomBytes(6).toString('hex')}`,
        restaurantId: restaurant.id, userId: ctx.user.id, kind,
        toPlanId: target.id, fromPlanId: sub.status === 'active' ? current.id : null,
        foodOrderId: null, foodOrderCode: null,
        handle: platformHandle(), amountCents, status: 'pending',
        slug: null, transaction_nsu: null, checkoutUrl: null,
        previousPlanId: sub.status === 'active' ? current.id : null,
        previousStatus: sub.status,
        previousMaintenanceEndsAt: sub.maintenanceEndsAt || null,
        maintenanceCreditMs: 0, maintenanceEndsAtAfter: null,
        createdAt: nowIso(), updatedAt: nowIso(), paidAt: null, refundedAt: null,
      };
      state.platformOrders.push(order);
      return {
        order: { ...order }, description, handle: order.handle,
        redirectPath: '/pagamento/retorno',
        customer: { name: ctx.user.name, email: ctx.user.email },
      };
    });
    const result = await createInfinitePayLink(req, prepared);
    if (result.error) return result.error;
    return json(201, {
      checkoutUrl: result.checkoutUrl,
      orderNsu: prepared.order.order_nsu, order_nsu: prepared.order.order_nsu,
      amountCents: prepared.order.amountCents, amountLabel: fmtBRL(prepared.order.amountCents),
      kind: prepared.order.kind, planId: prepared.order.toPlanId,
      order: result.order, subscription: result.subscription,
      plan: planView(planById(prepared.order.toPlanId)), plans: plansView(),
    });
  }

  // Confirma um checkout: webhook/retorno só avisam; aplica SOMENTE com
  // payment_check paid:true e amount E paid_amount exatos ao valor do
  // pedido. Idempotente: já pago nunca aplica de novo; estornado nunca
  // reativa. O handle conferido é o do próprio pedido (plataforma no
  // plano; restaurante, se configurado, no pagamento online do pedido).
  async function confirmPlatformOrder(orderNsu, { transaction_nsu, slug } = {}) {
    const snapshot = await store.transact((state) => {
      const order = state.platformOrders.find((o) => o.order_nsu === orderNsu);
      if (!order) throw notFound('Pagamento não encontrado. Confira o link e tente de novo.');
      if (transaction_nsu) order.transaction_nsu = String(transaction_nsu).slice(0, 160);
      if (slug) order.slug = String(slug).slice(0, 200);
      order.updatedAt = nowIso();
      const restaurant = state.restaurants.find((r) => r.id === order.restaurantId);
      return { order: { ...order }, subscription: restaurant ? subscriptionStatus(restaurant) : null };
    });
    const { order } = snapshot;
    const base = {
      order: platformOrderView(order), orderNsu: order.order_nsu, order_nsu: order.order_nsu,
      kind: order.kind, amountCents: order.amountCents, subscription: snapshot.subscription,
      plans: plansView(),
    };
    if (order.status === 'paid') return { ...base, paid: true, already: true, status: 'paid' };
    if (order.status === 'refunded') return { ...base, paid: false, refunded: true, status: 'refunded' };
    if (!order.transaction_nsu || !order.slug) {
      return { ...base, paid: false, status: order.status, reason: 'missing_transaction' };
    }
    const expected = Number(order.amountCents);
    if (!Number.isInteger(expected) || expected <= 0) {
      return { ...base, paid: false, status: order.status, reason: 'invalid_order' };
    }
    const { ok, data } = await infinitePay('/payment_check', {
      handle: order.handle || platformHandle(),
      order_nsu: order.order_nsu,
      transaction_nsu: order.transaction_nsu,
      slug: order.slug,
    });
    const amount = data.amount === undefined || data.amount === null ? null : Number(data.amount);
    const paidAmount = data.paid_amount === undefined || data.paid_amount === null ? null : Number(data.paid_amount);
    const confirmed = ok && data.success !== false && data.paid === true
      && amount === expected && paidAmount === expected;
    return store.transact((state) => {
      const o = state.platformOrders.find((x) => x.order_nsu === orderNsu);
      const restaurant = state.restaurants.find((r) => r.id === o.restaurantId);
      const view = {
        order: platformOrderView(o), orderNsu: o.order_nsu, order_nsu: o.order_nsu,
        kind: o.kind, amountCents: o.amountCents, plans: plansView(),
      };
      if (o.status === 'paid') {
        return { ...view, paid: true, already: true, status: 'paid', subscription: subscriptionStatus(restaurant) };
      }
      if (o.status === 'refunded') {
        return { ...view, paid: false, refunded: true, status: 'refunded', subscription: subscriptionStatus(restaurant) };
      }
      if (!confirmed) {
        if (data.paid === false) o.status = 'payment_not_confirmed';
        o.lastCheckAt = nowIso();
        o.updatedAt = nowIso();
        return {
          ...view, order: platformOrderView(o), paid: false, status: o.status, reason: 'not_paid',
          subscription: subscriptionStatus(restaurant),
          check: { paid: data.paid === true, amount, paidAmount, expectedAmountCents: expected },
        };
      }
      const subscription = applyPaidPlatformOrder(state, restaurant, o, 'infinitepay');
      o.status = 'paid';
      o.paidAt = nowIso();
      o.captureMethod = data.capture_method || null;
      o.updatedAt = nowIso();
      return {
        ...view, order: platformOrderView(o), paid: true, already: false, status: 'paid', subscription,
      };
    });
  }

  async function handleWebhook(req) {
    const body = req.body || {};
    const orderNsu = String(body.order_nsu || body.orderNsu || '').slice(0, 120);
    const event = String(body.event || body.status || body.type || '').toLowerCase();
    const isRefund = ['refunded', 'chargeback', 'refund', 'estornado', 'estorno'].some((k) => event.includes(k))
      || body.refunded === true || body.chargeback === true;
    const isCanceled = ['canceled', 'cancelled', 'payment_failed', 'cancelado'].some((k) => event.includes(k));
    const pre = await store.transact((state) => {
      rateLimit(state, `webhook:${req.ip || 'unknown'}`, { max: 120, windowMs: 15 * 60 * 1000 });
      const order = state.platformOrders.find((o) => o.order_nsu === orderNsu);
      if (!order) throw new HttpError(400, 'Pagamento desconhecido.', 'unknown_order', { persist: true });
      if (isRefund) {
        if (order.status === 'paid') {
          const restaurant = state.restaurants.find((r) => r.id === order.restaurantId);
          order.status = 'refunded';
          order.refundedAt = nowIso();
          order.updatedAt = nowIso();
          if (restaurant) refundPlatformOrder(state, restaurant, order);
        }
        return { done: true, body: { ok: true, paid: false, refunded: order.status === 'refunded', status: order.status } };
      }
      if (isCanceled && order.status !== 'paid') {
        order.status = 'canceled';
        order.updatedAt = nowIso();
        if (order.kind === 'order') {
          const food = state.orders.find((x) => x.id === order.foodOrderId);
          if (food && food.paymentStatus !== 'pago') {
            food.paymentStatus = 'falhou'; food.updatedAt = nowIso();
            food.events = [...(food.events || []), { status: food.status, event: 'pagamento_online_falhou', at: nowIso(), by: 'infinitepay' }];
          }
        }
        return { done: true, body: { ok: true, paid: false, status: order.status } };
      }
      return { done: false };
    });
    if (pre.done) return json(200, pre.body);
    try {
      // Nunca ativa pelo payload: confirma no payment_check com valor exato.
      const result = await confirmPlatformOrder(orderNsu, {
        transaction_nsu: body.transaction_nsu || body.transactionNsu,
        slug: body.invoice_slug || body.slug,
      });
      return json(200, { ok: true, paid: result.paid, status: result.status });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      console.error('[arante-cardapios] webhook erro ao confirmar:', err && err.message ? err.message : err);
      return json(400, { ok: false, error: 'confirm_failed', message: 'Não conseguimos confirmar agora. Tente de novo.' });
    }
  }

  /* ---------------- catálogo: normalização ---------------- */
  function normOptionGroups(input, existing) {
    // Aceita optionGroups [{name, required, minSelect, maxSelect,
    // options:[{name, priceCents, active}]}] ou atalhos options/addons
    // (lista plana vira um grupo "Adicionais" opcional).
    let raw = input.optionGroups !== undefined ? input.optionGroups : undefined;
    if (raw === undefined && (input.options !== undefined || input.addons !== undefined)) {
      const flat = input.options !== undefined ? input.options : input.addons;
      raw = Array.isArray(flat) && flat.length
        ? [{ name: 'Adicionais', required: false, options: flat }] : [];
    }
    if (raw === undefined) return existing || [];
    if (!Array.isArray(raw) || raw.length > 10) throw bad('Confira os grupos de adicionais do prato e tente de novo.');
    const prevById = new Map();
    for (const g of existing || []) {
      prevById.set(g.id, g);
      for (const o of g.options || []) prevById.set(o.id, o);
    }
    return raw.map((g) => {
      if (!g || typeof g !== 'object') throw bad('Confira os grupos de adicionais do prato e tente de novo.');
      const optionsRaw = Array.isArray(g.options) ? g.options : [];
      if (optionsRaw.length > 40) throw bad('Um grupo de adicionais pode ter no máximo 40 opções.');
      const options = optionsRaw.map((o) => {
        if (!o || typeof o !== 'object') throw bad('Confira as opções dos adicionais e tente de novo.');
        return {
          id: o.id && prevById.has(String(o.id)) ? String(o.id) : id('opt'),
          name: reqStr(o, 'name', 'o nome da opção', 80),
          priceCents: o.priceCents !== undefined
            ? money(o.priceCents, 'priceCents', 0)
            : Math.round(num(o.price, 'priceCents', { min: 0, max: 1000000, fallback: 0 }) * 100),
          active: o.active === undefined ? true : bool(o.active, true),
        };
      });
      const required = bool(g.required, false);
      const minSelect = num(g.minSelect, 'minSelect', { min: 0, max: 40, integer: true, fallback: required ? 1 : 0 });
      const maxSelect = num(g.maxSelect, 'maxSelect', { min: 0, max: 40, integer: true, fallback: Math.max(options.length, 1) });
      if (maxSelect < minSelect) throw bad('Nos adicionais, o máximo de escolhas não pode ser menor que o mínimo.');
      return {
        id: g.id && prevById.has(String(g.id)) ? String(g.id) : id('grp'),
        name: reqStr(g, 'name', 'o nome do grupo de adicionais', 80),
        required, minSelect: required ? Math.max(1, minSelect) : minSelect,
        maxSelect, options,
      };
    });
  }
  function applyCategoryInput(state, restaurant, body, existing) {
    const c = existing || { id: id('cat'), restaurantId: restaurant.id, createdAt: nowIso(), demo: false };
    if (!existing || body.name !== undefined) c.name = reqStr(body, 'name', 'o nome da categoria', 80);
    if (body.description !== undefined) c.description = optStr(body, 'description', '', 300);
    else if (!existing) c.description = '';
    if (body.sortOrder !== undefined) c.sortOrder = num(body.sortOrder, 'sortOrder', { min: -1000, max: 1000, integer: true });
    else if (!existing) c.sortOrder = rows(state, 'categories', restaurant.id).length;
    if (body.active !== undefined) c.active = bool(body.active, true);
    else if (!existing) c.active = true;
    c.updatedAt = nowIso();
    return c;
  }
  function applyProductInput(state, restaurant, body, existing) {
    const p = existing || { id: id('prd'), restaurantId: restaurant.id, createdAt: nowIso(), demo: false };
    if (!existing || body.name !== undefined) p.name = reqStr(body, 'name', 'o nome do prato', 120);
    if (body.description !== undefined) p.description = optStr(body, 'description', '', 600);
    else if (!existing) p.description = '';
    if (!existing || body.priceCents !== undefined || body.price !== undefined) {
      p.priceCents = body.priceCents !== undefined
        ? money(body.priceCents, 'priceCents')
        : Math.round(num(body.price, 'priceCents', { min: 0, max: 1000000 }) * 100);
    }
    if (body.promoPrice !== undefined) {
      p.promoPriceCents = body.promoPrice === null || body.promoPrice === ''
        ? null : Math.round(num(body.promoPrice, 'priceCents', { min: 0, max: 1000000 }) * 100);
    } else if (body.promoPriceCents !== undefined) {
      p.promoPriceCents = body.promoPriceCents === null ? null : money(body.promoPriceCents, 'priceCents', 0);
    } else if (!existing) p.promoPriceCents = null;
    if (!existing || body.categoryId !== undefined) {
      const categoryId = body.categoryId ? String(body.categoryId) : '';
      if (categoryId) {
        if (!findRow(state, 'categories', restaurant.id, categoryId)) {
          throw bad('Categoria não encontrada. Escolha uma categoria do seu cardápio.');
        }
        p.categoryId = categoryId;
      } else if (!existing) {
        // Sem categoria: usa a primeira ou cria "Cardápio" (primeiro prato
        // não pode travar por falta de categoria).
        let first = rows(state, 'categories', restaurant.id)[0];
        if (!first) {
          first = {
            id: id('cat'), restaurantId: restaurant.id, name: 'Cardápio', description: '',
            sortOrder: 0, active: true, demo: false, createdAt: nowIso(), updatedAt: nowIso(),
          };
          state.categories.push(first);
        }
        p.categoryId = first.id;
      }
    }
    const photoIn = body.photo !== undefined ? body.photo : (body.image !== undefined ? body.image : body.media);
    if (photoIn !== undefined) p.photo = validateImageOrUrl(photoIn, { label: 'Foto do prato', maxBytes: PHOTO_MAX_BYTES });
    else if (!existing) p.photo = '';
    if (body.video !== undefined) p.video = validateVideo(body.video);
    else if (!existing) p.video = '';
    p.optionGroups = normOptionGroups(body, existing ? existing.optionGroups : []);
    if (body.available !== undefined) p.available = bool(body.available, true);
    else if (!existing) p.available = true;
    if (body.stock !== undefined) {
      p.stock = body.stock === null || body.stock === ''
        ? null : num(body.stock, 'stock', { min: 0, max: 100000, integer: true });
    } else if (!existing) p.stock = null;
    if (body.featured !== undefined) p.featured = bool(body.featured, false);
    else if (!existing) p.featured = false;
    if (body.prepMinutes !== undefined) {
      p.prepMinutes = body.prepMinutes === null || body.prepMinutes === ''
        ? null : num(body.prepMinutes, 'prepMinutes', { min: 1, max: 600, integer: true });
    } else if (!existing) p.prepMinutes = null;
    if (body.sortOrder !== undefined) p.sortOrder = num(body.sortOrder, 'sortOrder', { min: -1000, max: 1000, integer: true });
    else if (!existing) p.sortOrder = rows(state, 'products', restaurant.id).length;
    p.updatedAt = nowIso();
    return p;
  }
  function applyPromotionInput(state, restaurant, body, existing) {
    const p = existing || { id: id('promo'), restaurantId: restaurant.id, createdAt: nowIso(), usedCount: 0, demo: false };
    if (!existing || body.code !== undefined) {
      const code = String(body.code || '').trim().toUpperCase().replace(/\s+/g, '');
      if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw bad('Cupom inválido: use de 3 a 30 letras, números, hífen ou underline.');
      const clash = rows(state, 'promotions', restaurant.id)
        .some((x) => x.code === code && x.id !== p.id);
      if (clash) throw conflict('Já existe um cupom com esse código.', 'coupon_taken');
      p.code = code;
    }
    if (body.description !== undefined || body.name !== undefined) {
      p.description = optStr(body, body.description !== undefined ? 'description' : 'name', '', 200);
    } else if (!existing) p.description = '';
    if (!existing || body.type !== undefined) {
      const type = String(body.type || 'percent').toLowerCase();
      if (!['percent', 'fixed', 'free_delivery'].includes(type)) throw bad('Tipo de promoção inválido. Use percent (porcentagem), fixed (valor fixo) ou free_delivery (entrega grátis).');
      p.type = type;
    }
    if (!existing || body.value !== undefined || body.type !== undefined) {
      if (p.type === 'free_delivery') {
        p.value = 0;
      } else if (p.type === 'fixed' && body.minOrder !== undefined && body.value !== undefined) {
        // Estilo frontend (minOrder em R$): value fixo também vem em R$.
        p.value = Math.round(num(body.value, 'value', { min: 0.01, max: 1000000 }) * 100);
      } else {
        const value = num(body.value !== undefined ? body.value : p.value, 'value', { min: 1, max: 100000000, integer: true });
        if (p.type === 'percent' && value > 90) throw bad('O desconto em porcentagem pode ser de no máximo 90%.');
        p.value = value;
      }
    }
    if (body.minOrderCents !== undefined) p.minOrderCents = money(body.minOrderCents, 'minOrderCents', 0);
    else if (body.minOrder !== undefined) p.minOrderCents = Math.round(num(body.minOrder, 'minOrderCents', { min: 0, max: 1000000, fallback: 0 }) * 100);
    else if (!existing) p.minOrderCents = 0;
    if (body.startsAt !== undefined) p.startsAt = body.startsAt ? checkDate(String(body.startsAt).slice(0, 10), 'a data de início') : null;
    else if (!existing) p.startsAt = null;
    if (body.endsAt !== undefined) p.endsAt = body.endsAt ? checkDate(String(body.endsAt).slice(0, 10), 'a data de fim') : null;
    else if (!existing) p.endsAt = null;
    if (p.startsAt && p.endsAt && p.endsAt < p.startsAt) throw bad('A data de fim da promoção precisa ser depois da data de início.');
    if (body.usageLimit !== undefined) {
      p.usageLimit = body.usageLimit === null || body.usageLimit === ''
        ? null : num(body.usageLimit, 'usageLimit', { min: 1, max: 1000000, integer: true });
    } else if (!existing) p.usageLimit = null;
    if (body.active !== undefined) p.active = bool(body.active, true);
    else if (!existing) p.active = true;
    p.updatedAt = nowIso();
    return p;
  }
  function applyTableInput(state, restaurant, body, existing) {
    const t = existing || { id: id('tbl'), restaurantId: restaurant.id, createdAt: nowIso(), demo: false };
    if (!existing || body.name !== undefined) t.name = reqStr(body, 'name', 'o nome da mesa', 60);
    if (!existing || body.code !== undefined) {
      let code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (!code) {
        const n = rows(state, 'tables', restaurant.id).length + 1;
        code = `MESA-${n}`;
        while (rows(state, 'tables', restaurant.id).some((x) => x.code === code && x.id !== t.id)) {
          code = `MESA-${Number(code.split('-')[1]) + 1}`;
        }
      }
      if (code.length < 2 || code.length > 30) throw bad('Código da mesa inválido: use de 2 a 30 letras ou números.');
      const clash = rows(state, 'tables', restaurant.id).some((x) => x.code === code && x.id !== t.id);
      if (clash) throw conflict('Já existe uma mesa com esse código.', 'table_code_taken');
      t.code = code;
    }
    if (body.active !== undefined) t.active = bool(body.active, true);
    else if (!existing) t.active = true;
    if (body.seats !== undefined) t.seats = num(body.seats, 'seats', { min: 1, max: 100, integer: true, fallback: 4 });
    else if (!existing) t.seats = 4;
    t.updatedAt = nowIso();
    return t;
  }
  function upsertCustomer(state, restaurant, { name, whatsapp, birthdate, address }) {
    if (!whatsapp) return null;
    let customer = rows(state, 'customers', restaurant.id).find((c) => c.whatsapp === whatsapp);
    if (!customer) {
      customer = {
        id: id('cus'), restaurantId: restaurant.id, name: name || '', whatsapp,
        birthdate: birthdate || '', address: address || '', notes: '', demo: false,
        createdAt: nowIso(), updatedAt: nowIso(),
      };
      state.customers.push(customer);
    } else {
      if (name) customer.name = name;
      if (birthdate) customer.birthdate = birthdate;
      if (address) customer.address = address;
      customer.updatedAt = nowIso();
    }
    return customer;
  }

  /* ---------------- pedido público ---------------- */
  function findPublicRestaurant(state, slug) {
    const restaurant = state.restaurants.find((r) => r.slug === slugify(slug));
    if (!restaurant) throw notFound('Cardápio não encontrado. Confira o link e tente de novo.');
    ensureSettings(restaurant);
    return restaurant;
  }
  function publicMenu(state, restaurant, req) {
    ensureDemoModeFromSeed(state, restaurant);
    const categories = rows(state, 'categories', restaurant.id)
      .filter((c) => c.active !== false)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name));
    const products = rows(state, 'products', restaurant.id)
      .filter((p) => p.available !== false)
      .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0)
        || (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name));
    const today = todayStr();
    const promotions = rows(state, 'promotions', restaurant.id)
      .filter((p) => p.active !== false
        && (!p.startsAt || p.startsAt <= today) && (!p.endsAt || p.endsAt >= today)
        && (p.usageLimit === null || p.usageLimit === undefined || (p.usedCount || 0) < p.usageLimit))
      .map((p) => ({
        code: p.code, description: p.description || '', type: p.type, value: p.value,
        minOrderCents: p.minOrderCents || 0,
        label: p.type === 'percent' ? `${p.value}% OFF com o cupom ${p.code}` : `${fmtBRL(p.value)} OFF com o cupom ${p.code}`,
      }));
    let table = null;
    const mesa = req.query.mesa || req.query.table || req.query.tableCode;
    if (mesa) {
      const found = findTableByInput(
        rows(state, 'tables', restaurant.id).filter((t) => t.active !== false),
        mesa,
      );
      if (found) table = { id: found.id, name: found.name, code: found.code };
    }
    return {
      restaurant: publicRestaurantView(restaurant),
      categories: categories.map(categoryView),
      products: products.map(productView),
      promotions, table,
      features: publicRestaurantView(restaurant).features,
    };
  }
  function createPublicOrder(state, restaurant, req) {
    const body = req.body || {};
    // Honeypot: campo escondido que só robô preenche.
    if (body.website || body.company || body.honeypot) {
      throw bad('Não conseguimos registrar esse pedido. Recarregue a página e tente de novo.', 'spam_detected');
    }
    rateLimit(state, `public-order:${restaurant.id}:${req.ip || 'unknown'}`, publicRateCfg);
    ensureDemoModeFromSeed(state, restaurant);
    const demoMode = isDemoMode(restaurant);
    const features = effectiveFeatures(restaurant);
    if (!features.pedidosNovos) {
      throw new HttpError(403,
        'Estamos pausando os pedidos online por aqui no momento. Chama a gente no WhatsApp que atendemos você.',
        'orders_paused');
    }
    ensureSettings(restaurant);
    const oc = restaurant.settings.orderConfig;
    if (!oc.acceptOrders) {
      throw new HttpError(403, 'Os pedidos online estão pausados no momento. Chama a gente no WhatsApp!', 'orders_paused');
    }
    if (oc.enforceHours && !isOpenNow(restaurant)) {
      throw new HttpError(409, 'Estamos fechados agora. Confira os horários no cardápio e peça quando abrirmos.', 'closed');
    }
    const type = String(body.type || '').toLowerCase();
    if (!ORDER_TYPES.includes(type)) throw bad('Escolha como quer receber: na mesa, retirada ou delivery.');
    if (type === 'mesa' && !oc.acceptTable) throw conflict('Pedidos na mesa estão pausados no momento.', 'type_unavailable');
    if (type === 'retirada' && !oc.acceptPickup) throw conflict('Retirada no balcão está pausada no momento.', 'type_unavailable');
    if (type === 'delivery' && !oc.acceptDelivery) throw conflict('Delivery está pausado no momento.', 'type_unavailable');
    let table = null;
    if (type === 'mesa') {
      const tables = rows(state, 'tables', restaurant.id).filter((t) => t.active !== false);
      if (body.tableId) table = tables.find((t) => t.id === String(body.tableId));
      const tableCodeIn = body.tableCode || body.mesa || body.table;
      if (!table && tableCodeIn) table = findTableByInput(tables, tableCodeIn);
      if (!table) throw bad('Mesa não encontrada. Escaneie o QR Code da mesa de novo ou chame a equipe.');
    }
    const customerName = reqStr(body, 'customerName', 'o seu nome', 80);
    const customerWhatsapp = normWhatsapp(body.customerWhatsapp || body.customerPhone || body.whatsapp, type !== 'mesa');
    const address = optStr(body, 'address', '', 300);
    if (type === 'delivery' && address.length < 8) {
      throw bad('Informe o endereço completo para entrega (rua, número e bairro).');
    }
    const birthdate = body.birthdate ? checkDate(String(body.birthdate).slice(0, 10), 'o aniversário') : '';
    const paymentRaw = String(body.paymentMethod || 'balcao').toLowerCase();
    const paymentMethod = paymentRaw === 'local' ? 'balcao'
      : ['pix_manual', 'pix-manual', 'manual_pix'].includes(paymentRaw) ? 'pix_manual' : paymentRaw;
    if (!['balcao', 'online', 'pix_manual'].includes(paymentMethod)) {
      throw bad('Forma de pagamento inválida. Escolha pagar online, Pix manual ou no balcão.');
    }
    if (paymentMethod === 'online') requireOnlineAutomatic(restaurant);
    if (paymentMethod === 'pix_manual') requireManualPix(restaurant);
    const localMethod = body.localMethod ? String(body.localMethod).toLowerCase() : '';
    if (localMethod && !LOCAL_METHODS.includes(localMethod)) throw bad('Confira a forma de pagamento no local e tente de novo.');
    if (!Array.isArray(body.items) || !body.items.length) throw bad('Seu pedido está vazio. Escolha pelo menos um prato.');
    if (body.items.length > 50) throw bad('Pedido muito grande. Divida em dois pedidos ou chame a equipe.');
    // Totais SEMPRE calculados no servidor, a partir do catálogo real.
    const items = [];
    let subtotalCents = 0;
    for (const raw of body.items) {
      if (!raw || typeof raw !== 'object') throw bad('Confira os itens do pedido e tente de novo.');
      const product = findRow(state, 'products', restaurant.id, String(raw.productId || ''));
      if (!product || product.available === false) {
        throw conflict('Um dos pratos do pedido não está disponível agora. Atualize o cardápio e tente de novo.', 'product_unavailable');
      }
      const qty = num(raw.qty !== undefined ? raw.qty : raw.quantity, 'qty', { min: 1, max: 99, integer: true });
      if (product.stock !== null && product.stock !== undefined && product.stock < qty) {
        throw conflict(`Só restam ${product.stock} unidade(s) de ${product.name}. Ajuste a quantidade e tente de novo.`, 'out_of_stock');
      }
      // options: [optionId] (canônico) ou addons: [{id}|{name}] (alias).
      const rawChosen = [...(Array.isArray(raw.options) ? raw.options : []),
        ...(Array.isArray(raw.addons) ? raw.addons : [])];
      const chosenIds = [];
      for (const entry of rawChosen) {
        if (typeof entry === 'string') { chosenIds.push(entry); continue; }
        if (entry && entry.id) { chosenIds.push(String(entry.id)); continue; }
        if (entry && entry.name) {
          const match = (product.optionGroups || [])
            .flatMap((g) => g.options || [])
            .find((o) => stripAccents(o.name) === stripAccents(entry.name));
          if (match) chosenIds.push(match.id);
          else throw bad('Confira os adicionais do pedido e tente de novo.');
        }
      }
      const chosen = [];
      for (const group of product.optionGroups || []) {
        const inGroup = (group.options || []).filter((o) => chosenIds.includes(o.id));
        if (inGroup.some((o) => o.active === false)) {
          throw conflict(`Uma opção de ${product.name} não está disponível agora. Atualize o cardápio e tente de novo.`, 'option_unavailable');
        }
        const min = group.required ? Math.max(1, group.minSelect || 0) : (group.minSelect || 0);
        if (inGroup.length < min) throw bad(`Escolha ${min} opção(ões) em "${group.name}" para ${product.name}.`);
        if (group.maxSelect && inGroup.length > group.maxSelect) {
          throw bad(`Em "${group.name}" você pode escolher no máximo ${group.maxSelect} opção(ões).`);
        }
        for (const o of inGroup) chosen.push({ id: o.id, groupName: group.name, name: o.name, priceCents: o.priceCents });
      }
      const unknown = chosenIds.filter((oid) => !chosen.some((c) => c.id === oid));
      if (unknown.length) throw bad('Confira os adicionais do pedido e tente de novo.');
      const unitCents = effectivePriceCents(product) + chosen.reduce((s, o) => s + o.priceCents, 0);
      subtotalCents += unitCents * qty;
      items.push({
        productId: product.id, name: product.name, qty,
        unitPriceCents: effectivePriceCents(product), options: chosen,
        note: optStr(raw, raw.note !== undefined ? 'note' : 'notes', '', 200), lineTotalCents: unitCents * qty,
      });
    }
    if (oc.minOrderCents && subtotalCents < oc.minOrderCents) {
      throw conflict(`O pedido mínimo é ${fmtBRL(oc.minOrderCents)}. Adicione mais um item para continuar.`, 'min_order');
    }
    let discountCents = 0;
    let couponCode = '';
    if (body.couponCode || body.coupon) {
      couponCode = String(body.couponCode || body.coupon).trim().toUpperCase();
      const promo = rows(state, 'promotions', restaurant.id).find((p) => p.code === couponCode);
      const today = todayStr();
      if (!promo || promo.active === false
        || (promo.startsAt && promo.startsAt > today) || (promo.endsAt && promo.endsAt < today)
        || (promo.usageLimit !== null && promo.usageLimit !== undefined && (promo.usedCount || 0) >= promo.usageLimit)) {
        throw conflict('Esse cupom não está válido agora. Confira o código e tente de novo.', 'coupon_invalid');
      }
      if (promo.minOrderCents && subtotalCents < promo.minOrderCents) {
        throw conflict(`Esse cupom vale para pedidos a partir de ${fmtBRL(promo.minOrderCents)}.`, 'coupon_min_order');
      }
      discountCents = promo.type === 'percent'
        ? Math.floor((subtotalCents * promo.value) / 100)
        : promo.type === 'free_delivery'
          ? (type === 'delivery' ? oc.deliveryFeeCents : 0)
          : Math.min(promo.value, subtotalCents);
      if (!demoMode) { promo.usedCount = (promo.usedCount || 0) + 1; promo.updatedAt = nowIso(); }
    }
    const deliveryFeeCents = type === 'delivery' ? oc.deliveryFeeCents : 0;
    const totalCents = Math.max(0, subtotalCents + deliveryFeeCents - discountCents);
    // Baixa de estoque simples (restaurada se o pedido for cancelado).
    // Demonstração não mexe em estoque/cupom de produção.
    for (const item of demoMode ? [] : items) {
      const product = findRow(state, 'products', restaurant.id, item.productId);
      if (product && product.stock !== null && product.stock !== undefined) {
        product.stock = Math.max(0, product.stock - item.qty);
        product.updatedAt = nowIso();
      }
    }
    const customer = upsertCustomer(state, restaurant, {
      name: customerName, whatsapp: customerWhatsapp, birthdate, address,
    });
    const seq = rows(state, 'orders', restaurant.id).length + 1;
    const order = {
      id: id('ped'), restaurantId: restaurant.id,
      code: `P-${String(seq).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      publicToken: randomToken(),
      type, tableId: table ? table.id : null,
      tableCode: table ? table.code : '', tableName: table ? table.name : '',
      customerId: customer ? customer.id : null,
      customerName, customerWhatsapp, address, items,
      subtotalCents, discountCents, deliveryFeeCents, totalCents,
      couponCode, note: optStr(body, body.note !== undefined ? 'note' : 'notes', '', 400),
      status: 'novo', cancelReason: '',
      paymentMethod, localMethod,
      paymentStatus: paymentMethod === 'online' ? 'pendente' : paymentMethod === 'pix_manual' ? 'pendente_pix' : 'local',
      demo: demoMode,
      events: [{ status: 'novo', event: demoMode ? 'criado_demo' : 'criado', at: nowIso(), by: 'cliente' }],
      createdAt: nowIso(), updatedAt: nowIso(),
      acceptedAt: null, readyAt: null, deliveredAt: null, finishedAt: null, cancelledAt: null,
    };
    if (paymentMethod === 'pix_manual') attachManualPix(order, restaurant);
    state.orders.push(order);
    const message = orderMessage(state, restaurant, order, 'confirmacao');
    return { order, message };
  }

  /* ---------------- agente de atendimento (Enterprise) ---------------- */
  function agentAnswer(state, restaurant, message) {
    ensureSettings(restaurant);
    const oc = restaurant.settings.orderConfig;
    const text = stripAccents(message);
    const products = rows(state, 'products', restaurant.id).filter((p) => p.available !== false);
    const featured = products.filter((p) => p.featured).slice(0, 3);
    const list = (arr) => arr.map((p) => `${p.name} (${fmtBRL(p.priceCents)})`).join(', ');
    const hoursToday = () => {
      const day = (restaurant.hours || defaultHours())[localParts().weekday];
      return day.closed ? 'hoje estamos fechados' : `hoje funcionamos das ${day.open} às ${day.close}`;
    };
    if (/(horario|abre|fecha|funciona|aberto)/.test(text)) {
      return `Olá! ${hoursToday()[0].toUpperCase() + hoursToday().slice(1)}. ${isOpenNow(restaurant) ? 'Estamos abertos agora — pode pedir pelo cardápio!' : 'No momento estamos fechados, mas você já pode ver o cardápio.'}`;
    }
    if (/(entrega|delivery|taxa|frete|entregam)/.test(text)) {
      if (!oc.acceptDelivery) return 'No momento não estamos fazendo delivery, mas você pode pedir para retirada ou na mesa pelo cardápio.';
      return `Fazemos delivery! A taxa é ${oc.deliveryFeeCents ? fmtBRL(oc.deliveryFeeCents) : 'grátis'}${oc.minOrderCents ? ` e o pedido mínimo é ${fmtBRL(oc.minOrderCents)}` : ''}. O tempo estimado é de ${oc.estimatedMinutes} minutos. É só montar o pedido aqui no cardápio.`;
    }
    if (/(endereco|onde|localiza|fica)/.test(text)) {
      return restaurant.address
        ? `Estamos em ${restaurant.address}. Você também pode pedir pelo cardápio para retirada ou delivery.`
        : 'Você pode pedir pelo cardápio para retirada ou delivery. Qualquer dúvida, chama a gente no WhatsApp.';
    }
    if (/(pagamento|pagar|pix|cartao|dinheiro)/.test(text)) {
      const features = effectiveFeatures(restaurant);
      return features.pagamentoOnline
        ? 'Você pode pagar online (Pix ou cartão) ou no balcão. Monte o pedido no cardápio, clique em Finalizar pedido e escolha como pagar.'
        : 'O pagamento é feito no balcão (Pix, cartão ou dinheiro). Monte seu pedido aqui no cardápio!';
    }
    if (/(cupom|promocao|desconto|oferta)/.test(text)) {
      const today = todayStr();
      const promos = rows(state, 'promotions', restaurant.id)
        .filter((p) => p.active !== false && (!p.startsAt || p.startsAt <= today) && (!p.endsAt || p.endsAt >= today));
      if (promos.length) {
        return `Temos promoção ativa: ${promos.map((p) => (p.type === 'percent' ? `${p.value}% OFF com o cupom ${p.code}` : `${fmtBRL(p.value)} OFF com o cupom ${p.code}`)).join('; ')}. Aplique no fechamento do pedido!`;
      }
      return `No momento não temos cupom ativo, mas ${featured.length ? `os destaques são ${list(featured)}` : 'o cardápio está cheio de opções'}. Dá uma olhada!`;
    }
    // Procura prato citado na mensagem (nome ou palavra significativa).
    const found = products.find((p) => {
      const name = stripAccents(p.name);
      return text.includes(name) || name.split(/\s+/).filter((w) => w.length >= 4).some((w) => text.includes(w));
    });
    if (found) {
      return `${found.name} custa ${fmtBRL(found.priceCents)}${found.description ? ` — ${found.description}` : ''}. Quer pedir? É só adicionar aqui no cardápio.`;
    }
    if (/(cardapio|menu|prato|comida|tem o que|opcoes|recomenda|sugere)/.test(text)) {
      const cats = rows(state, 'categories', restaurant.id).filter((c) => c.active !== false);
      return `Nosso cardápio tem ${cats.length ? cats.map((c) => c.name).join(', ') : 'várias opções'}.${featured.length ? ` Os destaques: ${list(featured)}.` : ''} Monte seu pedido aqui mesmo!`;
    }
    if (/(mesa|reserva)/.test(text)) {
      return oc.acceptTable
        ? 'Para pedir na mesa, escaneie o QR Code que está na sua mesa e monte o pedido aqui no cardápio. A gente leva até você!'
        : 'No momento os pedidos são para retirada ou delivery, direto aqui pelo cardápio.';
    }
    if (/^(oi|ola|bom dia|boa tarde|boa noite|eai|hey)\b/.test(text)) {
      return `Olá! Bem-vindo ao ${restaurant.name}. Posso ajudar com o cardápio, horários, entrega ou pagamento — ou monte seu pedido aqui mesmo!`;
    }
    return null; // sem resposta: registra a pergunta para a equipe
  }


  /* ---------------- copiloto da demonstração ---------------- */
  const DEMO_COPILOT_STEPS = [
    { id: 'inicio', tab: 'inicio', target: '[data-tab="inicio"]', title: 'Veja o movimento do dia', text: 'No Início você acompanha vendas, pedidos, ticket médio, mais vendidos e horários de pico. Na demonstração, os pedidos de exemplo entram aqui para você explorar.' },
    { id: 'cardapio-publico', tab: 'inicio', target: '[data-copy]', title: 'Abra seu cardápio público', text: 'Use o link do cardápio para ver a experiência do cliente: capa, logo, cores, categorias, pratos, adicionais e carrinho. Faça um pedido de teste na mesa, retirada ou delivery.' },
    { id: 'kanban', tab: 'atendimento', target: '[data-tab="atendimento"]', title: 'Atenda no Kanban', text: 'Em Atendimento, cada pedido anda de Novo para Aceito, Preparando, Pronto e Entregue. Avance um pedido de exemplo e veja a mensagem pronta para o cliente.' },
    { id: 'editar-cardapio', tab: 'cardapio', target: '[data-tab="cardapio"]', title: 'Edite produtos e fotos', text: 'Em Cardápio você cria categorias e pratos, muda preço, foto, vídeo, adicionais, estoque, disponibilidade e promoções. Tudo que editar na demonstração fica preservado se assinar.' },
    { id: 'mesas-qr', tab: 'mesas', target: '[data-tab="mesas"]', title: 'QR Code de cada mesa', text: 'Em Mesas & QR, cada mesa tem link e QR Code próprios. O cliente escaneia, pede pelo celular e o pedido já chega identificado pela mesa.' },
    { id: 'pagamentos', tab: 'ajustes', target: '[data-tab="ajustes"]', title: 'Teste as formas de pagamento', text: 'Na demonstração, pagamento online e Pix manual são simulados, sem dinheiro real. No plano ativo, o online usa seu handle InfinitePay próprio, o Pix manual usa sua chave de qualquer banco com confirmação no painel, e também existe pagar no balcão.' },
    { id: 'financeiro', tab: 'financeiro', target: '[data-tab="financeiro"]', title: 'Confira o financeiro', text: 'No Financeiro você vê receitas por forma de pagamento, contas a pagar e receber, saldo e exportação. Pedidos da demonstração aparecem só durante as 24 horas para exploração.' },
    { id: 'mensagens', tab: 'mensagens', target: '[data-tab="mensagens"]', title: 'Mensagens prontas e automação', text: 'Em Mensagens ficam confirmações e status do pedido, retorno, aniversário e cupom, sempre com prévia para você revisar e enviar pelo WhatsApp. Não há envio automático escondido.' },
    { id: 'marca', tab: 'ajustes', target: '[data-tab="ajustes"]', title: 'Deixe com a cara do restaurante', text: 'Em Ajustes você troca logo, capa, cores, horários, endereço, WhatsApp, taxas, pedido mínimo e formas de atendimento.' },
    { id: 'enterprise', tab: 'planos', target: '[data-tab="planos"]', title: 'O que fica no Enterprise', text: 'Agente de atendimento no WhatsApp, domínio próprio, site profissional e SEO no Google são do Enterprise e ficam bloqueados nesta demonstração do Avançado.' },
    { id: 'assinar', tab: 'planos', target: '[data-tab="planos"]', title: 'Continue sem perder nada', text: 'Avançado: R$ 300,00 de ativação + R$ 99,00/mês, com os primeiros 30 dias de manutenção incluídos. Enterprise: R$ 500,00 + R$ 147,00/mês. Ao assinar, seu cardápio editado continua aqui.' },
  ];
  const DEMO_COPILOT_QUESTIONS = [
    { id: 'duracao', question: 'Quanto tempo dura a demonstração?', answer: 'São 24 horas exatas a partir do cadastro, pelo relógio do servidor. O banner no painel mostra a contagem regressiva. Não renova com o mesmo e-mail/restaurante.' },
    { id: 'preco', question: 'Quanto custa depois?', answer: 'Avançado: R$ 300,00 de ativação + R$ 99,00/mês. Enterprise: R$ 500,00 + R$ 147,00/mês. Nos dois, os primeiros 30 dias de manutenção estão incluídos e não há renovação automática.' },
    { id: 'enterprise', question: 'O que não consigo testar?', answer: 'Agente de atendimento no WhatsApp, domínio próprio, site profissional e SEO no Google são exclusivos do Enterprise e ficam bloqueados na demonstração do Avançado.' },
    { id: 'pagamento', question: 'Preciso pagar para testar pedido?', answer: 'Não. Na demonstração, pagamento online e Pix manual são simulados e marcados como demonstração. Não pague o QR/copia e cola de teste. Também dá para testar pagar no balcão.' },
    { id: 'dados', question: 'Perco o que editei ao assinar?', answer: 'Não. Produtos, fotos, mesas, cores e configurações ficam preservados. Ao pagar a ativação, você continua do ponto em que parou.' },
    { id: 'expirou', question: 'O que acontece quando acabam as 24 horas?', answer: 'Pedidos e operação encerram. Você ainda entra para ver planos, pagar a ativação e falar com suporte. Seus dados continuam guardados.' },
    { id: 'qr', question: 'Como funciona o QR da mesa?', answer: 'Cada mesa tem um QR Code próprio em Mesas & QR. O cliente escaneia, abre o cardápio no navegador, pede e o pedido cai no Kanban já com a mesa identificada.' },
    { id: 'pix', question: 'Posso usar Pix de outro banco?', answer: 'Sim, no plano ativo: configure sua chave Pix de qualquer banco em Ajustes > Pagamento. O cliente paga e você confirma o recebimento no Kanban. Na demonstração isso é simulado.' },
  ];
  function demoCopilotView(restaurant) {
    ensureSettings(restaurant);
    const completed = new Set(restaurant.settings.demoCopilot.completed || []);
    const steps = DEMO_COPILOT_STEPS.map((step) => ({ ...step, done: completed.has(step.id) }));
    return {
      demoTrial: demoTrialInfo(restaurant),
      steps,
      questions: DEMO_COPILOT_QUESTIONS,
      progress: {
        completed: steps.filter((x) => x.done).length,
        total: steps.length,
        percent: steps.length ? Math.round((steps.filter((x) => x.done).length / steps.length) * 100) : 0,
      },
      dismissed: Boolean(restaurant.settings.demoCopilot.dismissed),
      support: {
        whatsapp: '5592986001217',
        whatsappLink: waLink('5592986001217', 'Olá! Estou na demonstração dos Cardápios Inteligentes e preciso de ajuda.'),
      },
      cta: { label: 'Assinar e continuar', tab: 'planos' },
    };
  }
  function demoCopilotAnswer(restaurant, message) {
    const text = stripAccents(message);
    const byId = DEMO_COPILOT_QUESTIONS.find((q) => q.id === String(message || '').trim());
    if (byId) return byId.answer;
    if (/(quanto tempo|dura|24|expira|acaba|termina)/.test(text)) return DEMO_COPILOT_QUESTIONS[0].answer;
    if (/(preco|custa|valor|mensal|ativacao|plano)/.test(text)) return DEMO_COPILOT_QUESTIONS[1].answer;
    if (/(enterprise|agente|dominio|seo|site)/.test(text)) return DEMO_COPILOT_QUESTIONS[2].answer;
    if (/(pagamento|pagar|pix|cartao|balcao|infinitepay)/.test(text)) return DEMO_COPILOT_QUESTIONS[3].answer;
    if (/(perco|dados|editei|preserv)/.test(text)) return DEMO_COPILOT_QUESTIONS[4].answer;
    if (/(qr|mesa)/.test(text)) return DEMO_COPILOT_QUESTIONS[6].answer;
    if (/(kanban|pedido|cozinha|atendimento)/.test(text)) return DEMO_COPILOT_STEPS[2].text;
    if (/(produto|foto|video|cardapio|preco do prato)/.test(text)) return DEMO_COPILOT_STEPS[3].text;
    if (/(financeiro|indicador|relatorio|vendas)/.test(text)) return DEMO_COPILOT_STEPS[6].text;
    if (/(mensagem|whatsapp|automacao|cupom|aniversario)/.test(text)) return DEMO_COPILOT_STEPS[7].text;
    if (/(logo|capa|cor|marca|horario)/.test(text)) return DEMO_COPILOT_STEPS[8].text;
    return 'Posso explicar a demonstração, preços, pagamentos simulados, QR de mesa, Kanban, edição do cardápio, financeiro, mensagens e o que fica no Enterprise. Escolha uma pergunta rápida ou siga o tour guiado.';
  }

  /* ---------------- seed demo (idempotente) ---------------- */
  function seedDemo(state, restaurant) {
    ensureSettings(restaurant);
    requireDemoNotExpired(restaurant);
    if (normalizeSubscription(restaurant).status === 'pending'
      && !normalizeSubscription(restaurant).demoTrial) {
      const owner = state.users.find((u) => u.restaurantId === restaurant.id && u.role === 'dono');
      startDemoTrial(restaurant, { email: owner && owner.email, whatsapp: restaurant.whatsapp });
    }
    restaurant.settings.demoMode = true;
    const existing = rows(state, 'categories', restaurant.id).filter((c) => c.demo);
    if (existing.length) {
      // Repara demo antigo gravado sem preço (ex.: edição com formulário
      // que lia o campo errado): só mexe em produto demo com preço <= 0.
      const seedPrices = {
        'Bolinho de mandioca (6 un.)': 1890, 'Salada da casa': 1690,
        'Tambaqi na brasa': 7990, 'Frango grelhado com legumes': 3490,
        'Risoto de camarão': 5490, 'Suco natural de cupuaçu': 1200,
        'Refrigerante lata': 700, 'Pudim de leite': 1490,
      };
      for (const prod of rows(state, 'products', restaurant.id).filter((x) => x.demo)) {
        if (!(Number(prod.priceCents) > 0) && seedPrices[prod.name]) {
          prod.priceCents = seedPrices[prod.name];
          prod.updatedAt = nowIso();
        }
        if (prod.stock === undefined) prod.stock = null;
      }
      return {
        ok: true, alreadySeeded: true,
        categories: existing.length,
        products: rows(state, 'products', restaurant.id).filter((p) => p.demo).length,
        tables: rows(state, 'tables', restaurant.id).filter((t) => t.demo).length,
        orders: rows(state, 'orders', restaurant.id).filter((o) => o.demo).length,
      };
    }
    const catDefs = [
      ['Entradas', 'Para começar bem'],
      ['Pratos principais', 'Os favoritos da casa'],
      ['Bebidas', 'Geladinhas'],
      ['Sobremesas', 'Para fechar com chave de ouro'],
    ];
    const cats = catDefs.map(([name, description], i) => {
      const c = {
        id: id('cat'), restaurantId: restaurant.id, name, description,
        sortOrder: i, active: true, demo: true, createdAt: nowIso(), updatedAt: nowIso(),
      };
      state.categories.push(c);
      return c;
    });
    const productDefs = [
      [0, 'Bolinho de mandioca (6 un.)', 'Crocante por fora, macio por dentro, com molho da casa.', 1890, true],
      [0, 'Salada da casa', 'Folhas, tomate, cenoura e molho de mostarda e mel.', 1690, false],
      [1, 'Tambaqi na brasa', 'Acompanha arroz, farofa e vinagrete. Serve 2 pessoas.', 7990, true],
      [1, 'Frango grelhado com legumes', 'Peito de frango grelhado, legumes salteados e arroz branco.', 3490, false],
      [1, 'Risoto de camarão', 'Camarões salteados, parmesão e toque de limão.', 5490, true],
      [2, 'Suco natural de cupuaçu', '300 ml, feito na hora.', 1200, false],
      [2, 'Refrigerante lata', '350 ml, vários sabores.', 700, false],
      [3, 'Pudim de leite', 'Receita da vovó, com calda de caramelo.', 1490, true],
    ];
    const products = productDefs.map(([catIdx, name, description, priceCents, featured], i) => {
      const p = {
        id: id('prd'), restaurantId: restaurant.id, categoryId: cats[catIdx].id,
        name, description, priceCents, photo: '', video: '',
        optionGroups: catIdx === 1 ? [{
          id: id('grp'), name: 'Adicionais', required: false, minSelect: 0, maxSelect: 3,
          options: [
            { id: id('opt'), name: 'Farofa extra', priceCents: 500, active: true },
            { id: id('opt'), name: 'Molho picante da casa', priceCents: 300, active: true },
          ],
        }] : [],
        available: true, stock: null, featured, prepMinutes: catIdx === 1 ? 25 : 10,
        sortOrder: i, demo: true, createdAt: nowIso(), updatedAt: nowIso(),
      };
      state.products.push(p);
      return p;
    });
    const tables = [1, 2, 3, 4, 5].map((n) => {
      const t = {
        id: id('tbl'), restaurantId: restaurant.id, name: `Mesa ${n}`, code: `MESA-${n}`,
        active: true, demo: true, createdAt: nowIso(), updatedAt: nowIso(),
      };
      state.tables.push(t);
      return t;
    });
    const promo = {
      id: id('promo'), restaurantId: restaurant.id, code: 'BEMVINDO10',
      description: '10% OFF no primeiro pedido', type: 'percent', value: 10,
      minOrderCents: 0, startsAt: null, endsAt: null, usageLimit: null, usedCount: 0,
      active: true, demo: true, createdAt: nowIso(), updatedAt: nowIso(),
    };
    state.promotions.push(promo);
    const demoOrders = [
      { name: 'Cliente Exemplo', type: 'mesa', table: tables[0], items: [[2, 1], [5, 2]], status: 'finalizado', localMethod: 'pix' },
      { name: 'Maria Exemplo', type: 'delivery', table: null, items: [[3, 1], [7, 1]], status: 'preparando', localMethod: 'cartao' },
      { name: 'João Exemplo', type: 'retirada', table: null, items: [[0, 1], [6, 1]], status: 'novo', localMethod: 'dinheiro' },
    ];
    const orders = demoOrders.map((d, i) => {
      const items = d.items.map(([pIdx, qty]) => ({
        productId: products[pIdx].id, name: products[pIdx].name, qty,
        unitPriceCents: products[pIdx].priceCents, options: [], note: '',
        lineTotalCents: products[pIdx].priceCents * qty,
      }));
      const subtotalCents = items.reduce((s, it) => s + it.lineTotalCents, 0);
      ensureSettings(restaurant);
      const deliveryFeeCents = d.type === 'delivery' ? restaurant.settings.orderConfig.deliveryFeeCents : 0;
      const order = {
        id: id('ped'), restaurantId: restaurant.id,
        code: `DEMO-${i + 1}`, publicToken: randomToken(),
        type: d.type, tableId: d.table ? d.table.id : null,
        tableCode: d.table ? d.table.code : '', tableName: d.table ? d.table.name : '',
        customerId: null, customerName: d.name, customerWhatsapp: '',
        address: d.type === 'delivery' ? 'Rua Exemplo, 123 — Centro' : '',
        items, subtotalCents, discountCents: 0, deliveryFeeCents,
        totalCents: subtotalCents + deliveryFeeCents, couponCode: '', note: 'Pedido de demonstração',
        status: d.status, cancelReason: '', paymentMethod: 'balcao', localMethod: d.localMethod,
        paymentStatus: 'local', demo: true,
        events: [{ status: d.status, event: 'demo', at: nowIso(), by: 'seed' }],
        createdAt: nowIso(), updatedAt: nowIso(),
        acceptedAt: null, readyAt: null,
        deliveredAt: d.status === 'finalizado' ? nowIso() : null,
        finishedAt: d.status === 'finalizado' ? nowIso() : null, cancelledAt: null,
      };
      state.orders.push(order);
      return order;
    });
    return {
      ok: true, alreadySeeded: false,
      categories: cats.length, products: products.length,
      tables: tables.length, promotions: 1, orders: orders.length,
    };
  }

  /* ---------------- dashboard / financeiro ---------------- */
  function periodRange(req) {
    const today = todayStr();
    let from = req.query.from ? checkDate(req.query.from, 'a data inicial') : null;
    let to = req.query.to ? checkDate(req.query.to, 'a data final') : null;
    const period = String(req.query.period || '').toLowerCase();
    if (!from && !to) {
      if (period === '7d' || period === 'semana') { from = addDays(today, -6); to = today; }
      else if (period === '30d' || period === 'mes') { from = addDays(today, -29); to = today; }
      else { from = today; to = today; }
    }
    if (!from) from = to;
    if (!to) to = from;
    if (to < from) throw bad('A data final precisa ser depois da data inicial.');
    return { from, to };
  }
  const inRange = (iso, from, to) => {
    const d = localDateOf(iso);
    return d >= from && d <= to;
  };
  function dashboardData(state, restaurant, req) {
    const { from, to } = periodRange(req);
    const all = rows(state, 'orders', restaurant.id).filter((o) => !o.demo || demoTrialActive(restaurant));
    const periodOrders = all.filter((o) => inRange(o.createdAt, from, to));
    const valid = periodOrders.filter((o) => o.status !== 'cancelado');
    const cancelled = periodOrders.filter((o) => o.status === 'cancelado');
    const salesCents = valid.reduce((s, o) => s + o.totalCents, 0);
    const byProduct = new Map();
    for (const o of valid) {
      for (const item of o.items) {
        const cur = byProduct.get(item.productId) || { productId: item.productId, name: item.name, qty: 0, totalCents: 0 };
        cur.qty += item.qty;
        cur.totalCents += item.lineTotalCents;
        byProduct.set(item.productId, cur);
      }
    }
    const byHour = {};
    for (const o of valid) {
      try {
        const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' })
          .format(new Date(o.createdAt));
        byHour[hour] = (byHour[hour] || 0) + 1;
      } catch { /* ignora */ }
    }
    const prepTimes = valid
      .filter((o) => o.acceptedAt && o.readyAt)
      .map((o) => (Date.parse(o.readyAt) - Date.parse(o.acceptedAt)) / 60000)
      .filter((m) => m >= 0 && m < 24 * 60);
    ensureSettings(restaurant);
    const stuckMinutes = restaurant.settings.automations.stuckOrderMinutes || 30;
    const stuck = all
      .filter((o) => ['novo', 'aceito', 'preparando'].includes(o.status)
        && nowMs() - Date.parse(o.updatedAt) > stuckMinutes * 60000)
      .map((o) => ({
        ...orderView(o),
        waitingMinutes: Math.floor((nowMs() - Date.parse(o.updatedAt)) / 60000),
      }));
    const byStatus = {};
    for (const s of ORDER_STATUSES) byStatus[s] = all.filter((o) => o.status === s).length;
    const byType = {};
    for (const t of ORDER_TYPES) byType[t] = valid.filter((o) => o.type === t).length;
    return {
      period: { from, to },
      salesCents, salesLabel: fmtBRL(salesCents),
      orders: valid.length, totalOrders: periodOrders.length,
      cancelledOrders: cancelled.length,
      cancellationRate: periodOrders.length ? Math.round((cancelled.length / periodOrders.length) * 1000) / 10 : 0,
      averageTicketCents: valid.length ? Math.round(salesCents / valid.length) : 0,
      averageTicketLabel: fmtBRL(valid.length ? Math.round(salesCents / valid.length) : 0),
      bestSellers: [...byProduct.values()].sort((a, b) => b.qty - a.qty).slice(0, 10),
      peakHours: Object.entries(byHour)
        .map(([hour, count]) => ({ hour: `${hour}:00`, count }))
        .sort((a, b) => b.count - a.count).slice(0, 5),
      averagePrepMinutes: prepTimes.length
        ? Math.round((prepTimes.reduce((s, m) => s + m, 0) / prepTimes.length) * 10) / 10 : null,
      byStatus, byType,
      stuckOrders: stuck, stuckOrderMinutes: stuckMinutes,
      alerts: stuck.length ? [{
        code: 'stuck_orders', level: 'warning',
        message: `${stuck.length} pedido(s) parado(s) há mais de ${stuckMinutes} minutos. Confira a cozinha.`,
      }] : [],
    };
  }
  // Receita de pedido conta quando entregue/finalizado (ou pago online);
  // forma: online, ou localMethod (pix/cartao/dinheiro/outro).
  function orderRevenueMethod(o) {
    if (o.paymentStatus === 'pago') return o.paymentMethod === 'pix_manual' ? 'pix_manual' : 'online';
    return LOCAL_METHODS.includes(o.localMethod) ? o.localMethod : 'outro';
  }
  function financeData(state, restaurant, req) {
    const { from, to } = periodRange(req);
    const orders = rows(state, 'orders', restaurant.id)
      .filter((o) => (!o.demo || demoTrialActive(restaurant)) && o.status !== 'cancelado'
        && (['entregue', 'finalizado'].includes(o.status) || o.paymentStatus === 'pago')
        && inRange(o.finishedAt || o.deliveredAt || o.createdAt, from, to));
    const byMethod = { pix: 0, pix_manual: 0, cartao: 0, dinheiro: 0, online: 0, outro: 0 };
    for (const o of orders) byMethod[orderRevenueMethod(o)] += o.totalCents;
    const orderRevenueCents = orders.reduce((s, o) => s + o.totalCents, 0);
    const entries = rows(state, 'financeEntries', restaurant.id)
      .filter((e) => e.date >= from && e.date <= to)
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
    const paidIn = entries.filter((e) => e.type === 'receita' && e.status === 'pago')
      .reduce((s, e) => s + e.amountCents, 0);
    const paidOut = entries.filter((e) => e.type === 'despesa' && e.status === 'pago')
      .reduce((s, e) => s + e.amountCents, 0);
    const receivable = entries.filter((e) => e.type === 'receita' && e.status === 'pendente')
      .reduce((s, e) => s + e.amountCents, 0);
    const payable = entries.filter((e) => e.type === 'despesa' && e.status === 'pendente')
      .reduce((s, e) => s + e.amountCents, 0);
    const byDay = {};
    for (const o of orders) {
      const d = localDateOf(o.finishedAt || o.deliveredAt || o.createdAt);
      byDay[d] = (byDay[d] || 0) + o.totalCents;
    }
    return {
      period: { from, to },
      orderRevenueCents, orderRevenueLabel: fmtBRL(orderRevenueCents),
      ordersCount: orders.length,
      revenueByMethod: byMethod,
      revenueByMethodLabels: Object.fromEntries(Object.entries(byMethod).map(([k, v]) => [k, fmtBRL(v)])),
      entriesInCents: paidIn, entriesOutCents: paidOut,
      receivableCents: receivable, payableCents: payable,
      balanceCents: orderRevenueCents + paidIn - paidOut,
      balanceLabel: fmtBRL(orderRevenueCents + paidIn - paidOut),
      revenueByDay: Object.entries(byDay).sort().map(([date, cents]) => ({ date, cents, label: fmtBRL(cents) })),
      entries: entries.slice(-Math.min(500, Math.max(1, Number.parseInt(req.query.entriesLimit, 10) || 200))).map(financeEntryView),
      entriesTotal: entries.length,
    };
  }
  function applyFinanceEntryInput(body, existing, restaurant) {
    const e = existing || { id: id('fin'), restaurantId: restaurant.id, createdAt: nowIso() };
    if (!existing || body.type !== undefined) {
      const raw = String(body.type || '').toLowerCase();
      const type = { receita: 'receita', income: 'receita', despesa: 'despesa', expense: 'despesa' }[raw];
      if (!type) throw bad('Tipo inválido. Use receita ou despesa.');
      e.type = type;
    }
    if (body.category !== undefined) e.category = optStr(body, 'category', '', 60);
    else if (!existing) e.category = '';
    if (body.description !== undefined) e.description = optStr(body, 'description', '', 200);
    else if (!existing) e.description = '';
    if (!existing || body.amountCents !== undefined || body.amount !== undefined) {
      e.amountCents = body.amountCents !== undefined
        ? num(body.amountCents, 'amountCents', { min: 1, max: 100000000, integer: true })
        : Math.round(num(body.amount, 'amountCents', { min: 0.01, max: 1000000 }) * 100);
    }
    if (!existing || body.date !== undefined) e.date = checkDate(body.date || todayStr(), 'a data do lançamento');
    if (body.dueDate !== undefined) e.dueDate = optDate(body.dueDate, 'o vencimento');
    else if (!existing) e.dueDate = '';
    if (body.method !== undefined) {
      const method = String(body.method || '').toLowerCase();
      if (method && ![...LOCAL_METHODS, 'online', 'transferencia', 'boleto'].includes(method)) {
        throw bad('Forma de pagamento inválida. Confira e tente de novo.');
      }
      e.method = method;
    } else if (!existing) e.method = '';
    if (body.status !== undefined) {
      const status = String(body.status).toLowerCase();
      if (!['pendente', 'pago'].includes(status)) throw bad('Status inválido. Use pendente ou pago.');
      e.status = status;
    } else if (!existing) e.status = 'pendente';
    e.updatedAt = nowIso();
    return e;
  }

  /* ---------------- site oficial (Enterprise, SEO) ---------------- */
  function siteHtml(state, restaurant, req) {
    ensureSettings(restaurant);
    const base = publicBaseUrl(req);
    const site = restaurant.settings.site;
    const title = site.title || `${restaurant.name} — Cardápio e pedidos`;
    const description = site.description
      || `Veja o cardápio do ${restaurant.name}, peça na mesa, para retirada ou delivery.`;
    const categories = rows(state, 'categories', restaurant.id).filter((c) => c.active !== false);
    const products = rows(state, 'products', restaurant.id).filter((p) => p.available !== false);
    const dayNames = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
    const openingHours = [];
    for (let d = 0; d <= 6; d += 1) {
      const day = (restaurant.hours || defaultHours())[d];
      if (day && !day.closed) openingHours.push(`${dayNames[d]} ${day.open}–${day.close}`);
    }
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'Restaurant',
      name: restaurant.name,
      url: `${base}/site/${restaurant.slug}`,
      ...(restaurant.address ? { address: { '@type': 'PostalAddress', streetAddress: restaurant.address } } : {}),
      ...(restaurant.whatsapp ? { telephone: `+${digits(restaurant.whatsapp).length <= 11 ? '55' : ''}${digits(restaurant.whatsapp)}` } : {}),
      ...(restaurant.instagram ? { sameAs: [`https://instagram.com/${restaurant.instagram}`] } : {}),
      servesCuisine: categories.map((c) => c.name),
      hasMenu: {
        '@type': 'Menu',
        url: `${base}/cardapio/${restaurant.slug}`,
        hasMenuSection: categories.map((c) => ({
          '@type': 'MenuSection', name: c.name,
          hasMenuItem: products.filter((p) => p.categoryId === c.id).map((p) => ({
            '@type': 'MenuItem', name: p.name,
            ...(p.description ? { description: p.description } : {}),
            offers: { '@type': 'Offer', price: (p.priceCents / 100).toFixed(2), priceCurrency: 'BRL' },
          })),
        })),
      },
    };
    const menuHtml = categories.map((c) => `
      <section><h2>${escapeHtml(c.name)}</h2><ul>
      ${products.filter((p) => p.categoryId === c.id)
        .map((p) => `<li><strong>${escapeHtml(p.name)}</strong> — ${escapeHtml(fmtBRL(p.priceCents))}${p.description ? `<br><span>${escapeHtml(p.description)}</span>` : ''}</li>`).join('')}
      </ul></section>`).join('');
    return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${escapeHtml(`${base}/site/${restaurant.slug}`)}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:type" content="website">
<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>
<style>body{font-family:system-ui,sans-serif;margin:0;color:#1c1917}header{background:${escapeHtml(restaurant.brandColor)};color:#fff;padding:2rem 1rem;text-align:center}main{max-width:760px;margin:0 auto;padding:1rem}h2{color:${escapeHtml(restaurant.brandColor)}}a.btn{display:inline-block;background:${escapeHtml(restaurant.accentColor)};color:#fff;padding:.8rem 1.4rem;border-radius:999px;text-decoration:none;font-weight:700}li{margin:.5rem 0}</style>
</head><body>
<header><h1>${escapeHtml(restaurant.name)}</h1><p>${escapeHtml(description)}</p>
<p><a class="btn" href="/cardapio/${escapeHtml(restaurant.slug)}">Ver cardápio e pedir</a></p></header>
<main>
${site.about ? `<section><h2>Sobre nós</h2><p>${escapeHtml(site.about)}</p></section>` : ''}
${restaurant.address ? `<section><h2>Endereço</h2><p>${escapeHtml(restaurant.address)}</p></section>` : ''}
${openingHours.length ? `<section><h2>Horários</h2><p>${openingHours.map(escapeHtml).join('<br>')}</p></section>` : ''}
${menuHtml}
</main></body></html>`;
  }
  function siteUnavailableHtml(restaurant) {
    const name = restaurant ? restaurant.name : 'Restaurante';
    return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(name)}</title><meta name="robots" content="noindex">
<style>body{font-family:system-ui,sans-serif;margin:0;color:#1c1917;display:grid;place-items:center;min-height:100vh;text-align:center;padding:1rem}</style>
</head><body><main><h1>${escapeHtml(name)}</h1>
<p>O site oficial está em preparação. ${restaurant ? `Enquanto isso, veja o <a href="/cardapio/${escapeHtml(restaurant.slug)}">cardápio digital</a>.` : 'Confira o link e tente de novo.'}</p>
</main></body></html>`;
  }

  /* ---------------- rotas (dentro da transação) ---------------- */
  async function route(state, req) {
    const seg = req.segments; // ['api', ...]
    const body = req.body || {};
    const method = req.method;

    /* ----- público: planos ----- */
    if (method === 'GET' && req.path === '/api/plans') {
      return json(200, { plans: plansView(), upgradeRule: UPGRADE_RULE, maintenanceRule: MAINTENANCE_RULE });
    }

    /* ----- cadastro / login / sessão ----- */
    if (method === 'POST' && req.path === '/api/register') {
      rateLimit(state, `register:${req.ip || 'unknown'}`);
      const wantsDemo = body.demo === true || body.demo === 'true'
        || ['demo', 'demonstracao', 'demo24h', 'trial'].includes(String(body.intent || body.trial || '').toLowerCase());
      const planRaw = body.plan !== undefined ? body.plan : body.planId;
      const plan = wantsDemo ? PLAN_BY_ID.empresarial : planRaw ? planById(planRaw) : PLANS[0];
      if (!plan) throw bad('Plano inválido. Escolha Avançado ou Enterprise.');
      const restaurantName = reqStr(body, 'restaurantName', 'o nome do restaurante', 100);
      const slug = checkSlug(body.slug, restaurantName);
      if (state.restaurants.some((r) => r.slug === slug)) {
        throw conflict('Esse endereço de link já está em uso. Escolha outro (ex.: acrescente a cidade).', 'slug_taken');
      }
      const email = normEmail(body.email);
      if (state.users.some((u) => u.email === email)) {
        throw conflict(wantsDemo
          ? 'Este e-mail já tem conta. A demonstração gratuita é uma por e-mail/restaurante: entre na sua conta ou assine um plano.'
          : 'Já existe uma conta com esse e-mail. Faça login ou recupere o acesso.',
        wantsDemo ? 'demo_already_used' : 'email_taken');
      }
      if (wantsDemo) {
        const emailHash = sha256(email);
        const whatsappDigits = digits(body.whatsapp || '');
        const whatsappHash = whatsappDigits ? sha256(whatsappDigits) : '';
        const reused = state.restaurants.some((r) => {
          const trial = r.subscription && r.subscription.demoTrial;
          return trial && (trial.emailHash === emailHash
            || (whatsappHash && trial.whatsappHash === whatsappHash)
            || trial.slug === slug);
        });
        if (reused) {
          throw conflict(
            'A demonstração gratuita de 24 horas já foi usada com este e-mail, WhatsApp ou restaurante e não pode ser renovada. Assine um plano para continuar.',
            'demo_already_used');
        }
      }
      const password = checkPassword(body.password);
      const restaurant = {
        id: id('rst'), name: restaurantName, slug,
        whatsapp: normWhatsapp(body.whatsapp, false),
        address: optStr(body, 'address', '', 300),
        instagram: normInstagram(body.instagram),
        logo: validateImage(body.logo, { label: 'Logo', maxBytes: LOGO_MAX_BYTES }),
        cover: validateImage(body.cover, { label: 'Capa', maxBytes: COVER_MAX_BYTES }),
        brandColor: normColor(body.brandColor, '#b91c1c'),
        accentColor: normColor(body.accentColor, '#f59e0b'),
        hours: normHours(body.hours),
        hoursText: typeof body.hours === 'string' ? body.hours.trim().slice(0, 200) : '',
        settings: defaultSettings(),
        subscription: {
          planId: plan.id, chosenPlanId: plan.id, status: 'pending',
          activatedAt: null, upgradedAt: null, maintenanceEndsAt: null,
          history: [{ type: 'registered', toPlanId: plan.id, at: nowIso() }],
        },
        createdAt: nowIso(), updatedAt: nowIso(),
      };
      if (body.orderConfig && typeof body.orderConfig === 'object') {
        restaurant.settings.orderConfig = normOrderConfig(body.orderConfig, restaurant.settings.orderConfig);
      }
      let demoTrial = null;
      let demoSeed = null;
      if (wantsDemo) {
        demoTrial = startDemoTrial(restaurant, { email, whatsapp: restaurant.whatsapp });
      }
      const user = {
        id: id('usr'), restaurantId: restaurant.id,
        name: reqStr(body, 'ownerName', 'o seu nome', 100),
        email, role: 'dono', active: true,
        passwordHash: await hashPassword(password),
        recoveryCodes: [], createdAt: nowIso(),
      };
      const recoveryCodes = makeRecoveryCodes(user);
      state.restaurants.push(restaurant);
      state.users.push(user);
      if (wantsDemo) demoSeed = seedDemo(state, restaurant);
      const token = createSession(state, user);
      return json(201, {
        user: userView(user), restaurant: restaurantView(restaurant),
        recoveryCodes, demoTrial, demoSeed,
        copilot: wantsDemo ? demoCopilotView(restaurant) : null,
        message: wantsDemo
          ? 'Demonstração gratuita do Avançado ativa por 24 horas, sem cartão. Guarde os códigos de recuperação e explore com o copiloto.'
          : 'Conta criada! Guarde os códigos de recuperação e ative o plano para abrir o cardápio para pedidos.',
      }, { 'set-cookie': sessionCookie(token, req) });
    }
    if (method === 'POST' && req.path === '/api/login') {
      const email = String(body.email || '').trim().toLowerCase();
      rateLimit(state, `login:${req.ip || 'unknown'}:${email}`);
      const user = state.users.find((u) => u.email === email);
      const ok = user && user.active && (await verifyPassword(String(body.password || ''), user.passwordHash));
      if (!ok) throw new HttpError(401, 'E-mail ou senha incorretos. Confira e tente de novo.', 'invalid_credentials');
      rateLimitClear(state, `login:${req.ip || 'unknown'}:${email}`);
      const restaurant = state.restaurants.find((r) => r.id === user.restaurantId);
      const token = createSession(state, user);
      return json(200, { user: userView(user), restaurant: restaurantView(restaurant) },
        { 'set-cookie': sessionCookie(token, req) });
    }
    if (method === 'POST' && req.path === '/api/logout') {
      const token = cookieToken(req);
      if (token) state.sessions = state.sessions.filter((s) => !safeEqual(s.tokenHash, sha256(token)));
      return json(200, { ok: true }, { 'set-cookie': clearCookie() });
    }
    if (method === 'GET' && req.path === '/api/me') {
      const ctx = requireAuth(state, req);
      return json(200, { user: userView(ctx.user), restaurant: restaurantView(ctx.restaurant) });
    }
    if (method === 'POST' && req.path === '/api/recover') {
      const email = String(body.email || '').trim().toLowerCase();
      rateLimit(state, `recover:${req.ip || 'unknown'}:${email}`);
      const newPassword = checkPassword(body.newPassword);
      const user = state.users.find((u) => u.email === email && u.active);
      const codeHash = hashCode(body.code || '');
      const entry = user && (user.recoveryCodes || []).find((c) => !c.usedAt && safeEqual(c.hash, codeHash));
      if (!entry) throw new HttpError(401, 'Código de recuperação inválido ou já usado. Confira e tente de novo.', 'invalid_recovery_code');
      entry.usedAt = nowIso();
      user.passwordHash = await hashPassword(newPassword);
      state.sessions = state.sessions.filter((s) => s.userId !== user.id);
      const restaurant = state.restaurants.find((r) => r.id === user.restaurantId);
      const token = createSession(state, user);
      return json(200, {
        ok: true, user: userView(user), restaurant: restaurantView(restaurant),
        message: 'Senha trocada. Guarde os códigos de recuperação restantes em lugar seguro.',
      }, { 'set-cookie': sessionCookie(token, req) });
    }
    if (method === 'POST' && req.path === '/api/recovery-codes') {
      const ctx = requireAuth(state, req);
      const ok = await verifyPassword(String(body.password || ''), ctx.user.passwordHash);
      if (!ok) throw new HttpError(401, 'Senha incorreta. Confira e tente de novo.', 'invalid_credentials');
      const recoveryCodes = makeRecoveryCodes(ctx.user);
      return json(200, { recoveryCodes, message: 'Novos códigos gerados. Os antigos não valem mais.' });
    }
    if (method === 'POST' && req.path === '/api/invites/accept') {
      rateLimit(state, `invite:${req.ip || 'unknown'}`);
      const tokenHash = sha256(String(body.token || ''));
      const invite = state.invites.find((i) => safeEqual(i.tokenHash, tokenHash));
      if (!invite || invite.usedAt || Date.parse(invite.expiresAt) <= nowMs()) {
        throw new HttpError(401, 'Convite inválido ou vencido. Peça um novo convite ao dono do restaurante.', 'invalid_invite');
      }
      const password = checkPassword(body.password);
      if (state.users.some((u) => u.email === invite.email)) {
        throw conflict('Já existe uma conta com esse e-mail. Faça login.', 'email_taken');
      }
      const user = {
        id: id('usr'), restaurantId: invite.restaurantId,
        name: reqStr(body, 'name', 'o seu nome', 100),
        email: invite.email, role: invite.role, active: true,
        passwordHash: await hashPassword(password),
        recoveryCodes: [], createdAt: nowIso(),
      };
      const recoveryCodes = makeRecoveryCodes(user);
      invite.usedAt = nowIso();
      state.users.push(user);
      const restaurant = state.restaurants.find((r) => r.id === user.restaurantId);
      const token = createSession(state, user);
      return json(201, { user: userView(user), restaurant: restaurantView(restaurant), recoveryCodes },
        { 'set-cookie': sessionCookie(token, req) });
    }

    /* ----- público: cardápio / pedido / agente ----- */
    if (seg[1] === 'public' && seg[2]) {
      const restaurant = findPublicRestaurant(state, decodeURIComponent(seg[2]));
      if (method === 'GET' && seg.length === 3) {
        return json(200, publicMenu(state, restaurant, req));
      }
      if (method === 'POST' && seg.length === 4 && seg[3] === 'orders') {
        const { order, message } = createPublicOrder(state, restaurant, req);
        return json(201, {
          order: orderView(order, { withToken: true }),
          code: order.code, token: order.publicToken,
          message: message ? messageView(message) : null,
          whatsappLink: restaurant.whatsapp
            ? waLink(restaurant.whatsapp, `Olá! Fiz o pedido ${order.code} pelo cardápio (${fmtBRL(order.totalCents)}).`)
            : '',
        });
      }
      if (seg.length >= 5 && seg[3] === 'orders') {
        const code = decodeURIComponent(seg[4]);
        const order = rows(state, 'orders', restaurant.id).find((o) => o.code === code);
        const token = String(req.query.token || body.token || '');
        if (!order || !token || !safeEqual(sha256(token), sha256(order.publicToken))) {
          throw notFound('Pedido não encontrado. Confira o código e o link do pedido.');
        }
        if (method === 'GET' && seg.length === 5) {
          ensureDemoModeFromSeed(state, restaurant);
          refreshManualPixExpiry(order);
          return json(200, { order: orderView(order), restaurant: publicRestaurantView(restaurant) });
        }
        if (method === 'POST' && seg.length === 6 && seg[5] === 'pix-manual-claim') {
          refreshManualPixExpiry(order);
          if (order.status === 'cancelado') throw conflict('Esse pedido foi cancelado.', 'order_cancelled');
          if (order.paymentStatus === 'pago') throw conflict('Esse pedido já está pago. Obrigado!', 'already_paid');
          if (order.paymentMethod !== 'pix_manual' || !order.manualPix) {
            throw conflict('Esse pedido não está com Pix manual.', 'manual_pix_unavailable');
          }
          if (order.paymentStatus === 'expirado_pix') {
            throw conflict('Esse Pix expirou. Gere um novo Pix ou troque a forma de pagamento.', 'manual_pix_expired');
          }
          if (order.paymentStatus === 'recusado_pix') {
            throw conflict('O restaurante não confirmou esse Pix. Gere um novo Pix ou fale com a equipe.', 'manual_pix_rejected');
          }
          order.manualPix.claimedAt = order.manualPix.claimedAt || nowIso();
          order.paymentStatus = 'aguardando_confirmacao_pix';
          order.updatedAt = nowIso();
          order.events = [...(order.events || []), {
            status: order.status, event: 'pix_manual_cliente_pagou', at: nowIso(), by: 'cliente',
          }];
          return json(200, { order: orderView(order), restaurant: publicRestaurantView(restaurant) });
        }
        if (method === 'POST' && seg.length === 6 && seg[5] === 'payment-method') {
          const wantedRaw = String(body.paymentMethod || '').toLowerCase();
          const wanted = wantedRaw === 'local' ? 'balcao'
            : ['pix_manual', 'pix-manual', 'manual_pix'].includes(wantedRaw) ? 'pix_manual' : wantedRaw;
          if (!['balcao', 'online', 'pix_manual'].includes(wanted)) {
            throw bad('Escolha pagar online, Pix manual ou no balcão.');
          }
          refreshManualPixExpiry(order);
          if (order.status === 'cancelado') throw conflict('Esse pedido foi cancelado.', 'order_cancelled');
          if (order.paymentStatus === 'pago') throw conflict('Esse pedido já está pago. Obrigado!', 'already_paid');
          ensureDemoModeFromSeed(state, restaurant);
          if (wanted === 'online') {
            requireOnlineAutomatic(restaurant);
            order.paymentMethod = 'online';
            order.paymentStatus = 'pendente';
          } else if (wanted === 'pix_manual') {
            requireManualPix(restaurant);
            attachManualPix(order, restaurant);
          } else {
            order.paymentMethod = 'balcao';
            order.paymentStatus = 'local';
            if (body.localMethod) {
              const localMethod = String(body.localMethod).toLowerCase();
              if (!LOCAL_METHODS.includes(localMethod)) throw bad('Confira a forma de pagamento no balcão e tente de novo.');
              order.localMethod = localMethod;
            }
          }
          order.updatedAt = nowIso();
          order.events = [...(order.events || []), {
            status: order.status,
            event: wanted === 'online' ? 'pagamento_online_escolhido'
              : wanted === 'pix_manual' ? 'pix_manual_escolhido' : 'pagamento_balcao_escolhido',
            at: nowIso(), by: 'cliente',
          }];
          return json(200, { order: orderView(order), restaurant: publicRestaurantView(restaurant) });
        }
        // POST .../pay é tratado fora da transação (rede) em handle().
      }
      if (method === 'POST' && seg.length === 4 && (seg[3] === 'agent' || seg[3] === 'whatsapp-agent')) {
        if (body.website || body.company || body.honeypot) {
          throw bad('Não conseguimos enviar essa mensagem. Recarregue a página e tente de novo.', 'spam_detected');
        }
        rateLimit(state, `agent:${restaurant.id}:${req.ip || 'unknown'}`, { max: 30, windowMs: 60 * 60 * 1000 });
        ensureDemoModeFromSeed(state, restaurant);
        const channel = seg[3] === 'whatsapp-agent' || String(body.channel || '').toLowerCase() === 'whatsapp'
          ? 'whatsapp' : 'cardapio';
        if (channel === 'whatsapp') {
          requireFeature(restaurant, 'agenteWhatsapp', 'o agente de atendimento no WhatsApp');
          if (restaurant.settings.enterprise.whatsappAgent.enabled === false) {
            throw new HttpError(403, 'O agente no WhatsApp está pausado neste restaurante.', 'agent_paused');
          }
        } else {
          requireFeature(restaurant, 'agente', 'o agente de atendimento');
        }
        const message = reqStr(body, 'message', 'a mensagem', 500);
        const menuUrl = `${publicBaseUrl(req)}/cardapio/${restaurant.slug}`;
        let answer = agentAnswer(state, restaurant, message);
        let matched = Boolean(answer);
        let question = null;
        if (!answer) {
          question = {
            id: id('aq'), restaurantId: restaurant.id, question: message, channel,
            customerName: optStr(body, 'customerName', '', 80),
            customerWhatsapp: normWhatsapp(body.customerWhatsapp || body.whatsapp, false),
            answer: '', status: 'pendente', createdAt: nowIso(), answeredAt: null,
          };
          state.agentQuestions.push(question);
          answer = `Boa pergunta! Registrei aqui e a equipe do ${restaurant.name} responde em breve. Enquanto isso, você já pode ver o cardápio e fazer o pedido: ${menuUrl}`;
        } else if (channel === 'whatsapp' && !answer.includes(menuUrl)) {
          answer = `${answer}\n\nCardápio e pedido: ${menuUrl}`;
        }
        if (!Array.isArray(state.agentConversations)) state.agentConversations = [];
        const conversation = {
          id: id('conv'), restaurantId: restaurant.id, channel,
          customerName: optStr(body, 'customerName', '', 80),
          customerWhatsapp: normWhatsapp(body.customerWhatsapp || body.whatsapp, false),
          message, answer, matched, questionId: question ? question.id : null,
          demo: isDemoMode(restaurant), createdAt: nowIso(),
        };
        state.agentConversations.push(conversation);
        if (state.agentConversations.length > 5000) state.agentConversations = state.agentConversations.slice(-5000);
        return json(200, {
          answer, matched, channel, menuUrl,
          questionId: question ? question.id : null, conversationId: conversation.id,
          whatsappAgent: { ...restaurant.settings.enterprise.whatsappAgent },
        });
      }
      throw notFound('Rota não encontrada.');
    }

    /* ----- daqui em diante: painel autenticado ----- */
    const ctx = requireAuth(state, req);
    const { restaurant, user } = ctx;
    ensureSettings(restaurant);
    const isWrite = !['GET', 'HEAD'].includes(method);
    // Demonstração expirada: login continua, mas só planos/checkout,
    // copiloto de assinatura e suporte. Operação encerrada no servidor.
    if (demoTrialExpired(restaurant)) {
      const allowedExpired = (method === 'GET' && req.path === '/api/plan')
        || (method === 'GET' && req.path === '/api/settings')
        || req.path === '/api/demo-copilot'
        || req.path === '/api/demo-copilot/ask'
        || req.path === '/api/demo-copilot/progress';
      if (!allowedExpired) requireDemoNotExpired(restaurant);
    }
    if (req.path === '/api/demo-copilot' && method === 'GET') {
      return json(200, { copilot: demoCopilotView(restaurant) });
    }
    if (req.path === '/api/demo-copilot/ask' && method === 'POST') {
      rateLimit(state, `demo-copilot:${user.id}`, { max: 60, windowMs: 60 * 60 * 1000 });
      const question = reqStr(body, 'question', 'a pergunta', 500);
      return json(200, {
        answer: demoCopilotAnswer(restaurant, question),
        copilot: demoCopilotView(restaurant),
      });
    }
    if (req.path === '/api/demo-copilot/progress' && method === 'POST') {
      const completedIn = Array.isArray(body.completed) ? body.completed : [];
      const validIds = new Set(DEMO_COPILOT_STEPS.map((x) => x.id));
      if (body.stepId !== undefined) {
        const stepId = String(body.stepId);
        if (!validIds.has(stepId)) throw bad('Etapa do tour inválida.');
        const set = new Set(restaurant.settings.demoCopilot.completed || []);
        if (body.done === false) set.delete(stepId); else set.add(stepId);
        restaurant.settings.demoCopilot.completed = [...set];
      } else if (completedIn.length) {
        restaurant.settings.demoCopilot.completed = [...new Set(completedIn.map(String).filter((x) => validIds.has(x)))];
      }
      if (body.dismissed !== undefined) restaurant.settings.demoCopilot.dismissed = bool(body.dismissed, false);
      restaurant.settings.demoCopilot.updatedAt = nowIso();
      restaurant.updatedAt = nowIso();
      return json(200, { copilot: demoCopilotView(restaurant) });
    }

    if (method === 'GET' && req.path === '/api/plan') {
      requireRole(ctx, ['dono']);
      const history = rows(state, 'platformOrders', restaurant.id)
        .filter((o) => o.kind !== 'order')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 30).map(platformOrderView);
      return json(200, {
        subscription: subscriptionStatus(restaurant),
        plan: planView(PLAN_BY_ID[normalizeSubscription(restaurant).planId]),
        plans: plansView(), history,
        upgradeRule: UPGRADE_RULE, maintenanceRule: MAINTENANCE_RULE,
      });
    }

    if (req.path === '/api/settings') {
      if (method === 'GET') {
        return json(200, { restaurant: restaurantView(restaurant), settings: restaurant.settings });
      }
      if (method === 'PUT' || method === 'PATCH') {
        requireRole(ctx, ['dono', 'gerente']);
        requirePanelWrite(restaurant);
        if (body.name !== undefined || body.restaurantName !== undefined) {
          restaurant.name = reqStr(body, body.name !== undefined ? 'name' : 'restaurantName', 'o nome do restaurante', 100);
        }
        if (body.slug !== undefined && slugify(body.slug) !== restaurant.slug) {
          const slug = checkSlug(body.slug);
          if (state.restaurants.some((r) => r.slug === slug && r.id !== restaurant.id)) {
            throw conflict('Esse endereço de link já está em uso. Escolha outro.', 'slug_taken');
          }
          restaurant.slug = slug;
        }
        if (body.whatsapp !== undefined) restaurant.whatsapp = normWhatsapp(body.whatsapp, false);
        if (body.address !== undefined) restaurant.address = optStr(body, 'address', '', 300);
        if (body.instagram !== undefined) restaurant.instagram = normInstagram(body.instagram);
        if (body.logo !== undefined) restaurant.logo = validateImage(body.logo, { label: 'Logo', maxBytes: LOGO_MAX_BYTES });
        if (body.cover !== undefined) restaurant.cover = validateImage(body.cover, { label: 'Capa', maxBytes: COVER_MAX_BYTES });
        if (body.brandColor !== undefined) restaurant.brandColor = normColor(body.brandColor, restaurant.brandColor);
        if (body.accentColor !== undefined) restaurant.accentColor = normColor(body.accentColor, restaurant.accentColor);
        if (body.hours !== undefined) {
          if (typeof body.hours === 'string') restaurant.hoursText = body.hours.trim().slice(0, 200);
          else restaurant.hours = normHours(body.hours, restaurant.hours);
        }
        if (body.hoursText !== undefined) restaurant.hoursText = optStr(body, 'hoursText', '', 200);
        const s = restaurant.settings;
        // Aliases planos (acceptTable/deliveryFee em R$/open/siteEnabled/
        // templates) são traduzidos para a estrutura canônica.
        const flatOc = {};
        if (body.acceptTable !== undefined) flatOc.acceptTable = body.acceptTable;
        if (body.acceptPickup !== undefined) flatOc.acceptPickup = body.acceptPickup;
        if (body.acceptDelivery !== undefined) flatOc.acceptDelivery = body.acceptDelivery;
        if (body.open !== undefined) flatOc.acceptOrders = body.open;
        if (body.deliveryFee !== undefined) flatOc.deliveryFeeCents = Math.round(Number(body.deliveryFee) * 100) || 0;
        if (body.minOrder !== undefined) flatOc.minOrderCents = Math.round(Number(body.minOrder) * 100) || 0;
        if (body.estimatedMinutes !== undefined) flatOc.estimatedMinutes = body.estimatedMinutes;
        if (Object.keys(flatOc).length) s.orderConfig = normOrderConfig(flatOc, s.orderConfig);
        if (body.siteEnabled !== undefined) s.site.enabled = bool(body.siteEnabled, true);
        if (body.templates !== undefined && body.messageTemplates === undefined) body.messageTemplates = body.templates;
        if (body.returnCouponTemplate) s.messageTemplates.retorno = String(body.returnCouponTemplate).slice(0, 500);
        if (body.birthdayTemplate) s.messageTemplates.aniversario = String(body.birthdayTemplate).slice(0, 500);
        if (body.orderConfig !== undefined) s.orderConfig = normOrderConfig(body.orderConfig, s.orderConfig);
        if (body.infinitepayHandle !== undefined) s.infinitepayHandle = normHandle(body.infinitepayHandle);
        if (body.manualPix !== undefined) {
          if (!body.manualPix || typeof body.manualPix !== 'object' || Array.isArray(body.manualPix)) {
            throw bad('Confira a configuração do Pix manual e tente de novo.');
          }
          const mpIn = body.manualPix;
          const next = { ...s.manualPix };
          if (mpIn.enabled !== undefined) next.enabled = bool(mpIn.enabled, false);
          if (mpIn.key !== undefined || mpIn.keyType !== undefined) {
            const normalized = normPixKey(mpIn.key !== undefined ? mpIn.key : next.key,
              mpIn.keyType !== undefined ? mpIn.keyType : next.keyType);
            next.key = normalized.key; next.keyType = normalized.keyType;
          }
          if (mpIn.receiverName !== undefined) next.receiverName = optStr(mpIn, 'receiverName', '', 80);
          if (mpIn.city !== undefined) next.city = optStr(mpIn, 'city', '', 60);
          if (mpIn.bank !== undefined) next.bank = optStr(mpIn, 'bank', '', 60);
          if (next.enabled && (!next.key || !next.receiverName || !next.city)) {
            throw bad('Para ativar o Pix manual, informe chave Pix, nome do recebedor e cidade.');
          }
          s.manualPix = next;
        }
        if (body.messageTemplates !== undefined) {
          if (!body.messageTemplates || typeof body.messageTemplates !== 'object') throw bad('Confira os textos das mensagens e tente de novo.');
          for (const [k, v] of Object.entries(body.messageTemplates)) {
            if (k in s.messageTemplates) s.messageTemplates[k] = optStr({ v }, 'v', '', 500);
          }
        }
        if (body.automations !== undefined) {
          if (!body.automations || typeof body.automations !== 'object') throw bad('Confira as automações e tente de novo.');
          const a = body.automations;
          if (a.statusMessages !== undefined) s.automations.statusMessages = bool(a.statusMessages, true);
          if (a.returnEnabled !== undefined) s.automations.returnEnabled = bool(a.returnEnabled, true);
          if (a.birthdayEnabled !== undefined) s.automations.birthdayEnabled = bool(a.birthdayEnabled, true);
          if (a.returnCouponCode !== undefined) {
            s.automations.returnCouponCode = String(a.returnCouponCode || '').trim().toUpperCase().slice(0, 30);
          }
          if (a.stuckOrderMinutes !== undefined) {
            s.automations.stuckOrderMinutes = num(a.stuckOrderMinutes, 'stuckOrderMinutes', { min: 5, max: 240, integer: true });
          }
        }
        if (body.site !== undefined) {
          if (!body.site || typeof body.site !== 'object') throw bad('Confira os textos do site e tente de novo.');
          if (body.site.enabled !== undefined) s.site.enabled = bool(body.site.enabled, true);
          if (body.site.title !== undefined) s.site.title = optStr(body.site, 'title', '', 120);
          if (body.site.description !== undefined) s.site.description = optStr(body.site, 'description', '', 300);
          if (body.site.about !== undefined) s.site.about = optStr(body.site, 'about', '', 1000);
        }
        if (body.demoMode !== undefined) {
          const wantsDemoMode = bool(body.demoMode, false);
          if (wantsDemoMode) {
            requireDemoNotExpired(restaurant);
            if (normalizeSubscription(restaurant).status === 'pending'
              && !normalizeSubscription(restaurant).demoTrial) {
              startDemoTrial(restaurant, { email: user.email, whatsapp: restaurant.whatsapp });
            }
          }
          s.demoMode = wantsDemoMode;
        }
        if (body.enterprise !== undefined) {
          if (!body.enterprise || typeof body.enterprise !== 'object') throw bad('Confira a configuração Enterprise e tente de novo.');
          requireFeature(restaurant, 'agenteWhatsapp', 'o agente de atendimento no WhatsApp');
          const ent = body.enterprise;
          const statuses = ['pendente', 'pendente_conexao', 'em_implantacao', 'conectado', 'ativo', 'pausado'];
          const cleanStatus = (v, fallback) => {
            const status = String(v || fallback).toLowerCase();
            if (!statuses.includes(status)) throw bad('Confira o status de implantação e tente de novo.');
            return status;
          };
          if (ent.whatsappAgent !== undefined) {
            const a = ent.whatsappAgent || {};
            if (a.enabled !== undefined) s.enterprise.whatsappAgent.enabled = bool(a.enabled, true);
            if (a.status !== undefined) s.enterprise.whatsappAgent.status = cleanStatus(a.status, 'pendente_conexao');
            if (a.provider !== undefined) {
              const provider = String(a.provider || 'nao_conectado').toLowerCase();
              if (!['nao_conectado', 'meta_cloud', 'provedor_parceiro'].includes(provider)) {
                throw bad('Confira o provedor do WhatsApp e tente de novo.');
              }
              s.enterprise.whatsappAgent.provider = provider;
            }
            if (a.phone !== undefined) s.enterprise.whatsappAgent.phone = normWhatsapp(a.phone, false);
            if (a.greeting !== undefined) s.enterprise.whatsappAgent.greeting = optStr(a, 'greeting', '', 300);
            if (a.notes !== undefined) s.enterprise.whatsappAgent.notes = optStr(a, 'notes', '', 500);
          }
          if (ent.customDomain !== undefined) {
            const d = ent.customDomain || {};
            if (d.domain !== undefined) {
              const domain = String(d.domain || '').trim().toLowerCase()
                .replace(/^https?:\/\//, '').replace(/\/$/, '').slice(0, 120);
              if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) throw bad('Confira o domínio próprio e tente de novo.');
              s.enterprise.customDomain.domain = domain;
            }
            if (d.status !== undefined) s.enterprise.customDomain.status = cleanStatus(d.status, 'pendente');
          }
          if (ent.seo !== undefined) {
            const seo = ent.seo || {};
            if (seo.status !== undefined) s.enterprise.seo.status = cleanStatus(seo.status, 'pendente');
            if (seo.city !== undefined) s.enterprise.seo.city = optStr(seo, 'city', '', 80);
            if (seo.keywords !== undefined) s.enterprise.seo.keywords = optStr(seo, 'keywords', '', 300);
          }
        }
        restaurant.updatedAt = nowIso();
        return json(200, { restaurant: restaurantView(restaurant), settings: restaurant.settings });
      }
      throw notFound('Rota não encontrada.');
    }

    // CRUD genérico do catálogo (categorias/produtos/promoções/mesas).
    const catalog = {
      categories: { key: 'categories', apply: applyCategoryInput, view: categoryView, label: 'categoria', writeRoles: ['dono', 'gerente'] },
      products: { key: 'products', apply: applyProductInput, view: productView, label: 'prato', writeRoles: ['dono', 'gerente'] },
      promotions: { key: 'promotions', apply: applyPromotionInput, view: promotionView, label: 'promoção', writeRoles: ['dono', 'gerente'] },
      tables: { key: 'tables', apply: (st, r, b, e) => applyTableInput(st, r, b, e), view: (t, opts) => tableView(t, restaurant, req, opts), label: 'mesa', writeRoles: ['dono', 'gerente', 'atendimento'] },
    };
    if (catalog[seg[1]]) {
      const cfg = catalog[seg[1]];
      if (method === 'GET' && seg.length === 2) {
        let list = rows(state, cfg.key, restaurant.id);
        if (seg[1] === 'products' && req.query.categoryId) list = list.filter((p) => p.categoryId === req.query.categoryId);
        list = [...list].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || String(a.name || a.code).localeCompare(String(b.name || b.code)));
        const includeQr = ['1', 'true', 'yes'].includes(String(req.query.qr || '').toLowerCase());
        return json(200, { [seg[1]]: list.map((row) => cfg.view(row, { includeQr })) });
      }
      if (method === 'POST' && seg.length === 2) {
        requireRole(ctx, cfg.writeRoles);
        requirePanelWrite(restaurant);
        // QR de mesa nova é recurso premium: com manutenção vencida o
        // painel já está em leitura (requirePanelWrite acima).
        const row = cfg.apply(state, restaurant, body, null);
        state[cfg.key].push(row);
        return json(201, { [cfg.label === 'prato' ? 'product' : cfg.label === 'categoria' ? 'category' : cfg.label === 'promoção' ? 'promotion' : 'table']: cfg.view(row, { includeQr: true }) });
      }
      if (seg.length === 3) {
        const row = findRow(state, cfg.key, restaurant.id, decodeURIComponent(seg[2]));
        if (!row) throw notFound(`Não encontramos ${cfg.label === 'mesa' ? 'essa mesa' : cfg.label === 'prato' ? 'esse prato' : cfg.label === 'categoria' ? 'essa categoria' : 'essa promoção'} no seu restaurante.`);
        if (method === 'GET') return json(200, { item: cfg.view(row, { includeQr: true }) });
        if (method === 'PUT' || method === 'PATCH') {
          requireRole(ctx, cfg.writeRoles);
          requirePanelWrite(restaurant);
          cfg.apply(state, restaurant, body, row);
          return json(200, { item: cfg.view(row, { includeQr: true }) });
        }
        if (method === 'DELETE') {
          requireRole(ctx, cfg.writeRoles);
          requirePanelWrite(restaurant);
          if (seg[1] === 'categories' && rows(state, 'products', restaurant.id).some((p) => p.categoryId === row.id)) {
            throw conflict('Essa categoria ainda tem pratos. Mova ou apague os pratos antes.', 'category_in_use');
          }
          state[cfg.key] = state[cfg.key].filter((x) => x.id !== row.id);
          return json(200, { ok: true });
        }
      }
      throw notFound('Rota não encontrada.');
    }

    /* ----- pedidos (painel/kanban) ----- */
    if (seg[1] === 'orders') {
      if (method === 'GET' && seg.length === 2) {
        let list = rows(state, 'orders', restaurant.id);
        if (req.query.status) {
          const wanted = String(req.query.status).split(',').map((s) => s.trim()).filter(Boolean);
          list = list.filter((o) => wanted.includes(o.status));
        }
        if (req.query.date) {
          const date = checkDate(req.query.date);
          list = list.filter((o) => localDateOf(o.createdAt) === date);
        }
        if (req.query.type) list = list.filter((o) => o.type === req.query.type);
        list.forEach((o) => refreshManualPixExpiry(o));
        const total = list.length;
        const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 500));
        const offset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
        list = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(offset, offset + limit);
        const byStatus = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0]));
        for (const o of rows(state, 'orders', restaurant.id)) {
          if (byStatus[o.status] !== undefined) byStatus[o.status] += 1;
        }
        return json(200, {
          orders: list.map((o) => orderView(o)), byStatus,
          total, limit, offset, hasMore: offset + list.length < total,
        });
      }
      if (seg.length === 3 && method === 'GET') {
        const order = findRow(state, 'orders', restaurant.id, decodeURIComponent(seg[2]));
        if (!order) throw notFound('Pedido não encontrado.');
        refreshManualPixExpiry(order);
        return json(200, { order: orderView(order) });
      }
      if (seg.length === 5 && seg[3] === 'manual-pix' && ['confirm', 'reject'].includes(seg[4])
        && method === 'POST') {
        requireRole(ctx, ['dono', 'gerente', 'atendimento']);
        const order = findRow(state, 'orders', restaurant.id, decodeURIComponent(seg[2]));
        if (!order) throw notFound('Pedido não encontrado.');
        refreshManualPixExpiry(order);
        if (order.status === 'cancelado') throw conflict('Esse pedido foi cancelado.', 'order_cancelled');
        if (order.paymentStatus === 'pago') throw conflict('Esse pedido já está pago.', 'already_paid');
        if (order.paymentMethod !== 'pix_manual' || !order.manualPix) {
          throw conflict('Esse pedido não está aguardando Pix manual.', 'manual_pix_unavailable');
        }
        if (seg[4] === 'confirm') {
          if (!['pendente_pix', 'aguardando_confirmacao_pix'].includes(order.paymentStatus)) {
            throw conflict('Esse Pix não pode ser confirmado agora. Peça ao cliente gerar um novo Pix.', 'manual_pix_not_confirmable');
          }
          order.paymentStatus = 'pago';
          order.paidAt = nowIso();
          order.manualPix.confirmedAt = nowIso();
          order.manualPix.confirmedBy = user.id;
          order.manualPix.confirmedByName = user.name;
          order.events = [...(order.events || []), {
            status: order.status, event: 'pix_manual_confirmado', at: nowIso(), by: user.id, byName: user.name,
          }];
        } else {
          if (!['pendente_pix', 'aguardando_confirmacao_pix', 'expirado_pix'].includes(order.paymentStatus)) {
            throw conflict('Esse Pix não pode ser recusado agora.', 'manual_pix_not_rejectable');
          }
          const reason = optStr(body, 'reason', '', 200);
          order.paymentStatus = 'recusado_pix';
          order.manualPix.rejectedAt = nowIso();
          order.manualPix.rejectedBy = user.id;
          order.manualPix.rejectedByName = user.name;
          order.manualPix.rejectionReason = reason;
          order.events = [...(order.events || []), {
            status: order.status, event: 'pix_manual_recusado', at: nowIso(), by: user.id, byName: user.name,
          }];
        }
        order.updatedAt = nowIso();
        return json(200, { order: orderView(order) });
      }
      if (seg.length === 4 && seg[3] === 'status' && (method === 'PATCH' || method === 'PUT' || method === 'POST')) {
        // Todos os perfis movem o kanban; cozinha só aceita/prepara/pronto
        // (não cancela nem entrega). Manutenção vencida: concluir pedido
        // já aberto continua liberado.
        const order = findRow(state, 'orders', restaurant.id, decodeURIComponent(seg[2]));
        if (!order) throw notFound('Pedido não encontrado.');
        const next = String(body.status || '').toLowerCase();
        if (!ORDER_STATUSES.includes(next)) throw bad('Status inválido. Confira o fluxo do pedido e tente de novo.');
        if (user.role === 'cozinha' && !['aceito', 'preparando', 'pronto'].includes(next)) {
          throw forbidden('A cozinha move o pedido até "pronto". Entrega e cancelamento são com o atendimento.');
        }
        if (next === order.status) return json(200, { order: orderView(order), message: null });
        if (!ORDER_FLOW[order.status].includes(next)) {
          throw conflict(`Esse pedido está "${order.status}" e não pode ir direto para "${next}". Siga o fluxo do kanban.`, 'invalid_transition');
        }
        if (next === 'cancelado') {
          const reason = optStr(body, 'reason', '', 200) || optStr(body, 'cancelReason', '', 200);
          if (!reason) throw bad('Informe o motivo do cancelamento.');
          order.cancelReason = reason;
          order.cancelledAt = nowIso();
          // Devolve estoque e cupom.
          for (const item of order.items) {
            const product = findRow(state, 'products', restaurant.id, item.productId);
            if (product && product.stock !== null && product.stock !== undefined) {
              product.stock += item.qty;
              product.updatedAt = nowIso();
            }
          }
          if (order.couponCode) {
            const promo = rows(state, 'promotions', restaurant.id).find((p) => p.code === order.couponCode);
            if (promo && promo.usedCount > 0) promo.usedCount -= 1;
          }
        }
        order.status = next;
        order.updatedAt = nowIso();
        if (next === 'aceito') order.acceptedAt = nowIso();
        if (next === 'pronto') order.readyAt = nowIso();
        if (next === 'entregue') order.deliveredAt = nowIso();
        if (next === 'finalizado') {
          order.finishedAt = nowIso();
          if (!order.deliveredAt) order.deliveredAt = nowIso();
        }
        order.events = [...(order.events || []), { status: next, event: 'status', at: nowIso(), by: user.id, byName: user.name }];
        const msgType = { aceito: 'aceito', preparando: 'preparando', pronto: 'pronto', entregue: 'entregue', finalizado: 'entregue', cancelado: 'cancelado' }[next];
        const message = msgType ? orderMessage(state, restaurant, order, msgType) : null;
        return json(200, { order: orderView(order), message: message ? messageView(message) : null });
      }
      throw notFound('Rota não encontrada.');
    }

    /* ----- dashboard / financeiro ----- */
    if (method === 'GET' && req.path === '/api/dashboard') {
      requireRole(ctx, ['dono', 'gerente', 'atendimento']);
      return json(200, dashboardData(state, restaurant, req));
    }
    if (seg[1] === 'finance') {
      requireRole(ctx, ['dono', 'gerente']);
      if (method === 'GET' && seg.length === 2) {
        return json(200, financeData(state, restaurant, req));
      }
      if (method === 'GET' && seg.length === 3 && seg[2] === 'export.csv') {
        const { from, to } = periodRange(req);
        const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const lines = ['data;tipo;categoria;descricao;forma;status;valor_centavos;valor'];
        const orders = rows(state, 'orders', restaurant.id)
          .filter((o) => (!o.demo || demoTrialActive(restaurant)) && o.status !== 'cancelado'
            && (['entregue', 'finalizado'].includes(o.status) || o.paymentStatus === 'pago')
            && inRange(o.finishedAt || o.deliveredAt || o.createdAt, from, to));
        for (const o of orders) {
          lines.push([localDateOf(o.finishedAt || o.deliveredAt || o.createdAt), 'receita_pedido', o.type,
            `Pedido ${o.code} — ${o.customerName}`, orderRevenueMethod(o), 'pago',
            o.totalCents, (o.totalCents / 100).toFixed(2).replace('.', ',')].map(esc).join(';'));
        }
        const entries = rows(state, 'financeEntries', restaurant.id)
          .filter((e) => e.date >= from && e.date <= to)
          .sort((a, b) => a.date.localeCompare(b.date));
        for (const e of entries) {
          lines.push([e.date, e.type, e.category, e.description, e.method, e.status,
            e.amountCents, (e.amountCents / 100).toFixed(2).replace('.', ',')].map(esc).join(';'));
        }
        return {
          status: 200,
          headers: {
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition': `attachment; filename="financeiro-${restaurant.slug}-${from}-${to}.csv"`,
          },
          body: `\uFEFF${lines.join('\n')}\n`,
        };
      }
      if (seg[2] === 'entries') {
        if (method === 'GET' && seg.length === 3) {
          const { from, to } = periodRange(req);
          const entries = rows(state, 'financeEntries', restaurant.id)
            .filter((e) => e.date >= from && e.date <= to)
            .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
          return json(200, { entries: entries.map(financeEntryView) });
        }
        if (method === 'POST' && seg.length === 3) {
          requirePanelWrite(restaurant);
          const entry = applyFinanceEntryInput(body, null, restaurant);
          state.financeEntries.push(entry);
          return json(201, { entry: financeEntryView(entry) });
        }
        if (seg.length === 4) {
          const entry = findRow(state, 'financeEntries', restaurant.id, decodeURIComponent(seg[3]));
          if (!entry) throw notFound('Lançamento não encontrado.');
          if (method === 'PUT' || method === 'PATCH') {
            requirePanelWrite(restaurant);
            applyFinanceEntryInput(body, entry, restaurant);
            return json(200, { entry: financeEntryView(entry) });
          }
          if (method === 'DELETE') {
            requirePanelWrite(restaurant);
            state.financeEntries = state.financeEntries.filter((x) => x.id !== entry.id);
            return json(200, { ok: true });
          }
        }
      }
      throw notFound('Rota não encontrada.');
    }

    /* ----- mensagens prontas / clientes / agente ----- */
    if (method === 'GET' && req.path === '/api/messages') {
      requireRole(ctx, ['dono', 'gerente', 'atendimento']);
      let list = rows(state, 'messages', restaurant.id);
      if (req.query.orderId) list = list.filter((m) => m.orderId === req.query.orderId);
      list = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200);
      // Sugestões calculadas (retorno/aniversário/cupom), sem envio automático.
      const suggestions = [];
      const auto = restaurant.settings.automations;
      const today = todayStr();
      const customers = rows(state, 'customers', restaurant.id).filter((c) => c.whatsapp);
      if (auto.birthdayEnabled) {
        for (const c of customers) {
          if (c.birthdate && c.birthdate.slice(5) === today.slice(5)) {
            const text = renderTemplate(restaurant.settings.messageTemplates.aniversario, {
              nome: c.name.split(' ')[0], restaurante: restaurant.name,
            });
            suggestions.push({
              type: 'aniversario', customerId: c.id, customerName: c.name,
              whatsapp: c.whatsapp, text, link: waLink(c.whatsapp, text),
            });
          }
        }
      }
      if (auto.returnEnabled) {
        const cutoff = nowMs() - 30 * 86400000;
        for (const c of customers) {
          const last = rows(state, 'orders', restaurant.id)
            .filter((o) => o.customerId === c.id && o.status !== 'cancelado')
            .map((o) => o.createdAt).sort().pop();
          if (last && Date.parse(last) < cutoff) {
            const template = auto.returnCouponCode
              ? restaurant.settings.messageTemplates.cupom
              : restaurant.settings.messageTemplates.retorno;
            const text = renderTemplate(template, {
              nome: c.name.split(' ')[0], restaurante: restaurant.name, cupom: auto.returnCouponCode,
            });
            suggestions.push({
              type: auto.returnCouponCode ? 'cupom' : 'retorno', customerId: c.id,
              customerName: c.name, whatsapp: c.whatsapp, text, link: waLink(c.whatsapp, text),
            });
          }
        }
      }
      return json(200, { messages: list.map(messageView), suggestions: suggestions.slice(0, 50) });
    }
    if (seg[1] === 'customers') {
      requireRole(ctx, ['dono', 'gerente', 'atendimento']);
      if (method === 'GET' && seg.length === 2) {
        let list = rows(state, 'customers', restaurant.id);
        if (req.query.q) {
          const q = stripAccents(req.query.q);
          list = list.filter((c) => stripAccents(c.name).includes(q) || c.whatsapp.includes(digits(req.query.q)));
        }
        list = [...list].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 500);
        return json(200, { customers: list.map((c) => customerView(state, c)) });
      }
      if (method === 'POST' && seg.length === 2) {
        requirePanelWrite(restaurant);
        const whatsapp = normWhatsapp(body.whatsapp, true);
        if (rows(state, 'customers', restaurant.id).some((c) => c.whatsapp === whatsapp)) {
          throw conflict('Já existe um cliente com esse WhatsApp.', 'customer_taken');
        }
        const customer = {
          id: id('cus'), restaurantId: restaurant.id,
          name: reqStr(body, 'name', 'o nome do cliente', 100), whatsapp,
          birthdate: body.birthdate ? checkDate(String(body.birthdate).slice(0, 10), 'o aniversário') : '',
          address: optStr(body, 'address', '', 300), notes: optStr(body, 'notes', '', 300),
          demo: false, createdAt: nowIso(), updatedAt: nowIso(),
        };
        state.customers.push(customer);
        return json(201, { customer: customerView(state, customer) });
      }
      if (seg.length === 3) {
        const customer = findRow(state, 'customers', restaurant.id, decodeURIComponent(seg[2]));
        if (!customer) throw notFound('Cliente não encontrado.');
        if (method === 'GET') return json(200, { customer: customerView(state, customer) });
        if (method === 'PUT' || method === 'PATCH') {
          requirePanelWrite(restaurant);
          if (body.name !== undefined) customer.name = reqStr(body, 'name', 'o nome do cliente', 100);
          if (body.whatsapp !== undefined) {
            const whatsapp = normWhatsapp(body.whatsapp, true);
            if (rows(state, 'customers', restaurant.id).some((c) => c.whatsapp === whatsapp && c.id !== customer.id)) {
              throw conflict('Já existe um cliente com esse WhatsApp.', 'customer_taken');
            }
            customer.whatsapp = whatsapp;
          }
          if (body.birthdate !== undefined) {
            customer.birthdate = body.birthdate ? checkDate(String(body.birthdate).slice(0, 10), 'o aniversário') : '';
          }
          if (body.address !== undefined) customer.address = optStr(body, 'address', '', 300);
          if (body.notes !== undefined) customer.notes = optStr(body, 'notes', '', 300);
          customer.updatedAt = nowIso();
          return json(200, { customer: customerView(state, customer) });
        }
        if (method === 'DELETE') {
          requirePanelWrite(restaurant);
          state.customers = state.customers.filter((x) => x.id !== customer.id);
          return json(200, { ok: true });
        }
      }
      throw notFound('Rota não encontrada.');
    }
    if (seg[1] === 'agent' && seg[2] === 'questions') {
      requireRole(ctx, ['dono', 'gerente', 'atendimento']);
      if (method === 'GET' && seg.length === 3) {
        let list = rows(state, 'agentQuestions', restaurant.id);
        if (req.query.status) list = list.filter((q) => q.status === req.query.status);
        list = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200);
        const conversations = rows(state, 'agentConversations', restaurant.id)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200);
        ensureSettings(restaurant);
        return json(200, {
          questions: list, conversations,
          whatsappAgent: { ...restaurant.settings.enterprise.whatsappAgent },
          customDomain: { ...restaurant.settings.enterprise.customDomain },
          seo: { ...restaurant.settings.enterprise.seo },
        });
      }
      if (seg.length === 4 && (method === 'PATCH' || method === 'PUT')) {
        requirePanelWrite(restaurant);
        const question = findRow(state, 'agentQuestions', restaurant.id, decodeURIComponent(seg[3]));
        if (!question) throw notFound('Pergunta não encontrada.');
        if (body.answer !== undefined) question.answer = optStr(body, 'answer', '', 1000);
        if (body.status !== undefined) {
          const status = String(body.status).toLowerCase();
          if (!['pendente', 'respondida', 'arquivada'].includes(status)) throw bad('Status inválido. Use pendente, respondida ou arquivada.');
          question.status = status;
        } else if (question.answer) question.status = 'respondida';
        if (question.status === 'respondida') question.answeredAt = nowIso();
        return json(200, { question });
      }
      throw notFound('Rota não encontrada.');
    }

    /* ----- equipe (usuários/convites): só dono ----- */
    if (seg[1] === 'users') {
      requireRole(ctx, ['dono']);
      if (method === 'GET' && seg.length === 2) {
        const users = rows(state, 'users', restaurant.id).map(userView);
        const invites = rows(state, 'invites', restaurant.id)
          .filter((i) => !i.usedAt && Date.parse(i.expiresAt) > nowMs())
          .map((i) => ({
            id: i.id, email: i.email, role: i.role, name: i.name || '',
            expiresAt: i.expiresAt, createdAt: i.createdAt,
          }));
        return json(200, { users, invites });
      }
      if (method === 'POST' && seg.length === 2) {
        requirePanelWrite(restaurant);
        const email = normEmail(body.email);
        const role = normalizeRole(body.role || 'atendimento');
        if (!role) throw bad('Perfil inválido. Escolha dono, gerente, atendimento ou cozinha.');
        if (state.users.some((u) => u.email === email)) {
          throw conflict('Já existe uma conta com esse e-mail.', 'email_taken');
        }
        if (body.password) {
          // Criação direta (dono define a senha inicial).
          const created = {
            id: id('usr'), restaurantId: restaurant.id,
            name: reqStr(body, 'name', 'o nome da pessoa', 100),
            email, role, active: true,
            passwordHash: await hashPassword(checkPassword(body.password)),
            recoveryCodes: [], createdAt: nowIso(),
          };
          const recoveryCodes = makeRecoveryCodes(created);
          state.users.push(created);
          return json(201, { user: userView(created), recoveryCodes });
        }
        const token = randomToken();
        const invite = {
          id: id('inv'), restaurantId: restaurant.id, email, role,
          name: optStr(body, 'name', '', 100),
          tokenHash: sha256(token),
          expiresAt: new Date(nowMs() + 7 * 86400000).toISOString(),
          usedAt: null, createdAt: nowIso(), createdBy: user.id,
        };
        state.invites = state.invites.filter((i) => !(i.restaurantId === restaurant.id && i.email === email && !i.usedAt));
        state.invites.push(invite);
        return json(201, {
          invite: { id: invite.id, email, role, expiresAt: invite.expiresAt },
          inviteToken: token,
          inviteLink: `${publicBaseUrl(req)}/convite?token=${encodeURIComponent(token)}`,
          inviteUrl: `${publicBaseUrl(req)}/convite?token=${encodeURIComponent(token)}`,
          message: 'Convite criado. Envie o link para a pessoa; ele vale por 7 dias e só pode ser usado uma vez.',
        });
      }
      if (seg.length === 3) {
        const target = findRow(state, 'users', restaurant.id, decodeURIComponent(seg[2]));
        if (!target) throw notFound('Usuário não encontrado.');
        const owners = rows(state, 'users', restaurant.id).filter((u) => u.role === 'dono' && u.active);
        if (method === 'PATCH' || method === 'PUT') {
          requirePanelWrite(restaurant);
          if (body.name !== undefined) target.name = reqStr(body, 'name', 'o nome da pessoa', 100);
          if (body.role !== undefined) {
            const role = normalizeRole(body.role);
            if (!role) throw bad('Perfil inválido. Escolha dono, gerente, atendimento ou cozinha.');
            if (target.id === user.id && role !== 'dono') throw conflict('Você não pode tirar o seu próprio acesso de dono.', 'self_demote');
            if (target.role === 'dono' && role !== 'dono' && owners.length <= 1) {
              throw conflict('O restaurante precisa de pelo menos um dono ativo.', 'last_owner');
            }
            target.role = role;
          }
          if (body.active !== undefined) {
            const active = bool(body.active, true);
            if (target.id === user.id && !active) throw conflict('Você não pode desativar a sua própria conta.', 'self_deactivate');
            if (target.role === 'dono' && !active && owners.length <= 1) {
              throw conflict('O restaurante precisa de pelo menos um dono ativo.', 'last_owner');
            }
            target.active = active;
            if (!active) state.sessions = state.sessions.filter((s) => s.userId !== target.id);
          }
          return json(200, { user: userView(target) });
        }
        if (method === 'DELETE') {
          requirePanelWrite(restaurant);
          if (target.id === user.id) throw conflict('Você não pode apagar a sua própria conta.', 'self_delete');
          if (target.role === 'dono' && owners.length <= 1) {
            throw conflict('O restaurante precisa de pelo menos um dono ativo.', 'last_owner');
          }
          state.users = state.users.filter((u) => u.id !== target.id);
          state.sessions = state.sessions.filter((s) => s.userId !== target.id);
          return json(200, { ok: true });
        }
      }
      throw notFound('Rota não encontrada.');
    }

    if (method === 'POST' && req.path === '/api/seed') {
      requireRole(ctx, ['dono', 'gerente']);
      requirePanelWrite(restaurant);
      if (body.demo !== true && body.demo !== 'true') {
        throw bad('Para carregar a demonstração, confirme com { "demo": true }.');
      }
      return json(200, seedDemo(state, restaurant));
    }

    throw notFound('Rota não encontrada.');
  }

  function normalizeRole(v) {
    const raw = String(v || '').toLowerCase();
    const alias = { kitchen: 'cozinha', waiter: 'atendimento', manager: 'gerente', admin: 'dono', owner: 'dono' };
    const role = alias[raw] || raw;
    return ROLES.includes(role) ? role : null;
  }
  function normOrderConfig(input, fallback) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw bad('Confira as configurações de pedidos e tente de novo.');
    }
    const oc = { ...fallback };
    if (input.acceptTable !== undefined) oc.acceptTable = bool(input.acceptTable, true);
    if (input.acceptPickup !== undefined) oc.acceptPickup = bool(input.acceptPickup, true);
    if (input.acceptDelivery !== undefined) oc.acceptDelivery = bool(input.acceptDelivery, true);
    if (input.acceptOrders !== undefined) oc.acceptOrders = bool(input.acceptOrders, true);
    if (input.enforceHours !== undefined) oc.enforceHours = bool(input.enforceHours, true);
    if (input.deliveryFeeCents !== undefined) oc.deliveryFeeCents = money(input.deliveryFeeCents, 'deliveryFeeCents', 0);
    if (input.minOrderCents !== undefined) oc.minOrderCents = money(input.minOrderCents, 'minOrderCents', 0);
    if (input.estimatedMinutes !== undefined) {
      oc.estimatedMinutes = num(input.estimatedMinutes, 'estimatedMinutes', { min: 5, max: 300, integer: true });
    }
    return oc;
  }

  // POST /api/public/:slug/orders/:code/pay { token }
  // Avançado/Enterprise ativo (ou demonstração pendente). Checkout do valor EXATO do pedido, no handle
  // do restaurante (settings.infinitepayHandle); sem handle próprio só a
  // demonstração usa a plataforma, claramente identificada. Pago só via
  // payment_check exato (webhook/retorno/status).
  async function createOrderPayment(req, slug, code) {
    const prepared = await store.transact((state) => {
      const restaurant = findPublicRestaurant(state, slug);
      rateLimit(state, `order-pay:${restaurant.id}:${req.ip || 'unknown'}`, { max: 20, windowMs: 60 * 60 * 1000 });
      ensureDemoModeFromSeed(state, restaurant);
      const payOpts = requireOnlineAutomatic(restaurant);
      const order = rows(state, 'orders', restaurant.id).find((o) => o.code === code);
      const token = String((req.body || {}).token || req.query.token || '');
      if (!order || !token || !safeEqual(sha256(token), sha256(order.publicToken))) {
        throw notFound('Pedido não encontrado. Confira o código e o link do pedido.');
      }
      if (order.status === 'cancelado') throw conflict('Esse pedido foi cancelado e não pode ser pago.', 'order_cancelled');
      if (order.paymentStatus === 'pago') throw conflict('Esse pedido já está pago. Obrigado!', 'already_paid');
      if (isDemoMode(restaurant)) {
        order.paymentMethod = 'online';
        order.paymentStatus = 'pago';
        order.paidAt = nowIso();
        order.demoPaymentSimulated = true;
        order.updatedAt = nowIso();
        order.events = [...(order.events || []), {
          status: order.status, event: 'pagamento_online_simulado_demo', at: nowIso(), by: 'demonstracao',
        }];
        return {
          simulatedDemo: true,
          order: orderView(order),
          amountCents: order.totalCents,
          redirectPath: `/cardapio/${restaurant.slug}?pedido=${encodeURIComponent(order.code)}&token=${encodeURIComponent(order.publicToken)}`,
        };
      }
      const handle = restaurant.settings.infinitepayHandle || (payOpts.onlineAutomaticDemo ? platformHandle() : '');
      const platformOrder = {
        id: id('ord'),
        order_nsu: `AC-${nowMs().toString(36)}-${crypto.randomBytes(6).toString('hex')}`,
        restaurantId: restaurant.id, userId: null, kind: 'order',
        toPlanId: null, fromPlanId: null,
        foodOrderId: order.id, foodOrderCode: order.code,
        handle, amountCents: order.totalCents, status: 'pending',
        slug: null, transaction_nsu: null, checkoutUrl: null,
        previousPlanId: null, previousStatus: null, previousMaintenanceEndsAt: null,
        maintenanceCreditMs: 0, maintenanceEndsAtAfter: null,
        createdAt: nowIso(), updatedAt: nowIso(), paidAt: null, refundedAt: null,
      };
      state.platformOrders.push(platformOrder);
      order.paymentMethod = 'online';
      order.paymentStatus = 'pendente';
      order.updatedAt = nowIso();
      return {
        order: { ...platformOrder },
        description: `${restaurant.name} — pedido ${order.code}`,
        handle,
        redirectPath: `/cardapio/${restaurant.slug}?pedido=${encodeURIComponent(order.code)}&token=${encodeURIComponent(order.publicToken)}`,
        customer: order.customerWhatsapp
          ? { name: order.customerName, phone_number: digits(order.customerWhatsapp) }
          : { name: order.customerName },
        foodOrder: orderView(order),
        demoCheckout: Boolean(payOpts.onlineAutomaticDemo),
      };
    });
    if (prepared.simulatedDemo) {
      return json(201, {
        simulated: true, demoPayment: true, checkoutUrl: null,
        redirectUrl: `${publicBaseUrl(req)}${prepared.redirectPath}`,
        amountCents: prepared.amountCents, amountLabel: fmtBRL(prepared.amountCents),
        order: prepared.order,
        message: 'Pagamento online simulado na demonstração: nenhum dinheiro real foi cobrado.',
      });
    }
    const result = await createInfinitePayLink(req, prepared);
    if (result.error) return result.error;
    return json(201, {
      checkoutUrl: result.checkoutUrl,
      orderNsu: prepared.order.order_nsu, order_nsu: prepared.order.order_nsu,
      amountCents: prepared.order.amountCents, amountLabel: fmtBRL(prepared.order.amountCents),
      order: prepared.foodOrder,
      message: prepared.demoCheckout
        ? 'Checkout de demonstração da plataforma. Em produção, o restaurante usa o handle InfinitePay próprio.'
        : 'Pague pelo link seguro da InfinitePay. A confirmação é automática após o pagamento.',
    });
  }

  async function handle(rawReq) {
    const req = { ...rawReq };
    req.method = String(req.method || 'GET').toUpperCase();
    req.path = String(req.path || '/').split('?')[0];
    if (req.path.length > 1 && req.path.endsWith('/')) req.path = req.path.replace(/\/+$/, '');
    try { req.path = decodeURI(req.path); } catch { /* mantém como veio */ }
    req.query = req.query && typeof req.query === 'object' ? req.query : {};
    req.headers = {};
    for (const [k, v] of Object.entries(rawReq.headers || {})) req.headers[k.toLowerCase()] = v;
    req.segments = req.path.split('/').filter(Boolean);
    req.ip = rawReq.ip || 'unknown';
    try {
      checkCsrf(req); // antes do parse: corpo não-JSON em mutação = 415
    } catch (err) {
      if (err instanceof HttpError) return json(err.status, { error: err.code, message: err.message });
      throw err;
    }
    if (typeof req.body === 'string') {
      if (req.body.length > MAX_BODY_CHARS) {
        return json(413, { error: 'too_large', message: 'O envio é grande demais. Reduza as imagens e tente de novo.' });
      }
      const text = req.body.trim();
      if (!text) req.body = {};
      else {
        try { req.body = JSON.parse(text); } catch {
          return json(400, { error: 'invalid_json', message: 'Não conseguimos ler esse envio. Recarregue a página e tente de novo.' });
        }
      }
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) req.body = {};

    if (req.method === 'GET' && req.path === '/api/health') {
      try {
        await store.ping(); // SELECT 1 real no Postgres
        return json(200, { ok: true, database: 'ok', storage: store.kind, timeZone, now: nowIso() });
      } catch {
        return json(503, {
          ok: false, database: 'unavailable', error: 'database_unavailable',
          message: 'Estamos com uma instabilidade no servidor. Aguarde um instante e tente de novo.',
        });
      }
    }

    // Site oficial (Enterprise ativo + site ligado): HTML com SEO/schema.
    // Sem o recurso, 404 elegante com link para o cardápio. As demais
    // rotas de página (/, /entrar, /cardapio/:slug) são da SPA (public/).
    if (req.method === 'GET' && req.segments[0] === 'site' && req.segments[1]) {
      try {
        const runSite = store.read ? store.read.bind(store) : store.transact.bind(store);
        return await runSite((state) => {
          const restaurant = state.restaurants.find((r) => r.slug === slugify(decodeURIComponent(req.segments[1])));
          const features = restaurant ? effectiveFeatures(restaurant) : null;
          if (!restaurant || !features.siteOficial || !restaurant.settings.site.enabled) {
            return {
              status: 404,
              headers: { 'content-type': 'text/html; charset=utf-8' },
              body: siteUnavailableHtml(restaurant || null),
            };
          }
          return {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' },
            body: siteHtml(state, restaurant, req),
          };
        });
      } catch (err) {
        console.error('[arante-cardapios] erro no site:', err && err.message ? err.message : err);
        return {
          status: 500, headers: { 'content-type': 'text/html; charset=utf-8' },
          body: siteUnavailableHtml(null),
        };
      }
    }
    if (!req.path.startsWith('/api/')) {
      return json(404, { error: 'not_found', message: 'Página não encontrada.' });
    }
    try {
      // Fluxos com rede (InfinitePay) fora da transação.
      if (req.method === 'POST' && req.path === '/api/checkout') return await createPlanCheckout(req);
      if (req.method === 'POST' && req.path === '/api/webhooks/infinitepay') return await handleWebhook(req);
      if (req.method === 'GET' && req.path === '/api/payment/status') {
        // Sem sessão: o order_nsu é opaco/unguessável. Com transaction/slug
        // na URL (retorno do checkout), confirma de verdade no payment_check.
        const result = await confirmPlatformOrder(String(req.query.order_nsu || req.query.orderNsu || '').slice(0, 120), {
          transaction_nsu: req.query.transaction_nsu,
          slug: req.query.slug || req.query.invoice_slug,
        });
        return json(200, result);
      }
      if (req.method === 'POST'
        && req.segments[1] === 'public' && req.segments[3] === 'orders'
        && req.segments[5] === 'pay' && req.segments.length === 6) {
        return await createOrderPayment(
          req,
          decodeURIComponent(req.segments[2]),
          decodeURIComponent(req.segments[4]),
        );
      }
      if ((req.method === 'GET' || req.method === 'HEAD') && store.read) {
        const first = await store.read(async (state) => ({
          result: await route(state, req), needsPersist: Boolean(state.__needsPersist),
        }));
        if (!first.needsPersist) return first.result;
        // Migração legada da demo: repete uma vez gravando o prazo.
        return await store.transact((state) => route(state, req));
      }
      return await store.transact((state) => route(state, req));
    } catch (err) {
      if (err instanceof HttpError) {
        return json(err.status, { error: err.code, message: err.message, ...(err.data || {}) });
      }
      console.error('[arante-cardapios] erro interno:', err && err.message ? err.message : err);
      return json(500, { error: 'internal', message: 'Algo deu errado por aqui. Aguarde um instante e tente de novo.' });
    }
  }

  return { handle, store };
}

module.exports = {
  createApp, HttpError, slugify, ROLES, ORDER_STATUSES, ORDER_FLOW, ORDER_TYPES,
  PLANS, planById, planView, plansView, UPGRADE_RULE, MAINTENANCE_RULE,
  validateImage, fmtBRL,
};
