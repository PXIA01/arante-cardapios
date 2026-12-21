'use strict';
/* Ícones SVG profissionais + novo domínio (2026-12-21):
 * - UI principal sem emoji: conjunto ICON_PATHS local, sem CDN.
 * - Domínio padrão arante-softwere-<projeto>:
 *   https://arante-softwere-cardapio-inteligente.netlify.app */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const front = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public', 'styles.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const NEW_DOMAIN = 'arante-softwere-cardapio-inteligente.netlify.app';
const OLD_DOMAIN = 'arante-cardapios.netlify.app';

test('conjunto de ícones SVG cobre navegação e ações principais', () => {
  const required = ['logo', 'home', 'kanban', 'menuBook', 'qr', 'wallet', 'chart',
    'users', 'team', 'message', 'crown', 'settings', 'search', 'cart', 'clock',
    'pin', 'phone', 'pix', 'card', 'agent', 'globe', 'edit', 'camera', 'video',
    'plus', 'close', 'menu', 'logout', 'printer', 'download', 'alert', 'note',
    'checkCircle', 'trash', 'lock', 'cloche'];
  for (const name of required) {
    assert.match(front, new RegExp(`\\b${name}:\\s*'<`), `ícone ${name} ausente`);
  }
  assert.match(front, /function icon\(name, cls\)/);
  assert.match(front, /aria-hidden="true" focusable="false"/);
  assert.match(css, /\.ico-svg\{/);
  assert.match(css, /\.ico-nav\{/);
  // abas do painel usam nomes de ícone, não emoji
  assert.match(front, /\['inicio', 'home', 'Início'\]/);
  assert.match(front, /\['mesas', 'qr', 'Mesas & QR'\]/);
  assert.match(front, /\['planos', 'crown', 'Planos'\]/);
});

test('UI principal sem emoji (templates de WhatsApp são conteúdo, não ícone)', () => {
  // Remove os templates de mensagem (conteúdo enviado ao cliente) antes de varrer.
  const uiOnly = front
    .split('\n')
    .filter((line) => !/(novo|preparando|pronto|entregue|retorno|aniversario|parado):|waLink\(c\.phone|Template'/.test(line))
    .join('\n');
  const emoji = uiOnly.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu) || [];
  assert.deepEqual([...new Set(emoji)], [], `emoji na UI: ${[...new Set(emoji)].join(' ')}`);
  assert.ok(!front.includes('>✕</button>'), 'botão fechar ainda usa símbolo genérico');
  assert.ok(!front.includes('<span></span></button>'), 'hambúrguer ainda usa spans genéricos');
});

test('favicon é logo mark SVG profissional (cloche), sem letra genérica', () => {
  assert.match(html, /rel="icon" href="data:image\/svg\+xml,/);
  assert.ok(!html.includes('%3EA%3C/text%3E'), 'favicon ainda é a letra A');
});

test('domínio novo em fallback, README, netlify.toml e kit; antigo fora', () => {
  const files = ['lib/app.js', 'README.md', 'netlify.toml',
    'demo-clientes/00-LEIA-ANTES-DE-VENDER.md', 'demo-clientes/01-mensagem-whatsapp.md',
    'demo-clientes/02-proposta-comercial.md', 'demo-clientes/03-roteiro-demonstracao-objecoes.md',
    'demo-clientes/04-acompanhamento-e-checklist.md', 'public/app.js', 'public/index.html'];
  for (const f of files) {
    const content = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!content.includes(OLD_DOMAIN), `${f} ainda tem domínio antigo`);
  }
  const lib = fs.readFileSync(path.join(root, 'lib', 'app.js'), 'utf8');
  assert.ok(lib.includes(`return 'https://${NEW_DOMAIN}';`), 'fallback PUBLIC_URL não atualizado');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.ok(readme.includes(`https://${NEW_DOMAIN}`), 'README sem domínio novo');
  const toml = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8');
  assert.ok(toml.includes(`https://${NEW_DOMAIN}`), 'netlify.toml sem domínio novo');
});
