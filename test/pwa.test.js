'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (r) => fs.readFileSync(path.join(root, r), 'utf8');

function pngSize(rel) {
  const b = fs.readFileSync(path.join(root, rel));
  assert.equal(b.toString('ascii', 1, 4), 'PNG', rel + ' é PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test('PWA: manifest instalável Arante Softweres, standalone, escopo raiz', () => {
  const m = JSON.parse(read('public/manifest.webmanifest'));
  assert.match(m.name, /Arante Softweres — Cardápios Inteligentes/);
  assert.equal(m.short_name, 'Cardápios');
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, '/');
  assert.equal(m.scope, '/');
  assert.equal(m.id, '/');
  assert.equal(m.theme_color, '#12100c');
  assert.equal(m.background_color, '#12100c');
  assert.equal(m.lang, 'pt-BR');
  const byPurpose = (p) => m.icons.filter((i) => i.purpose === p).map((i) => i.sizes).sort();
  assert.deepEqual(byPurpose('any'), ['192x192', '512x512']);
  assert.deepEqual(byPurpose('maskable'), ['192x192', '512x512']);
  for (const icon of m.icons) {
    assert.ok(fs.existsSync(path.join(root, 'public', icon.src)), icon.src);
  }
  assert.ok(m.shortcuts.some((s) => s.url === '/painel'));
  assert.ok(m.shortcuts.some((s) => s.url === '/cadastro?demo=1'));
});

test('PWA: ícones 192/512/maskable/apple-touch nas dimensões certas', () => {
  assert.deepEqual(pngSize('public/icons/icon-192.png'), [192, 192]);
  assert.deepEqual(pngSize('public/icons/icon-512.png'), [512, 512]);
  assert.deepEqual(pngSize('public/icons/maskable-192.png'), [192, 192]);
  assert.deepEqual(pngSize('public/icons/maskable-512.png'), [512, 512]);
  assert.deepEqual(pngSize('public/icons/apple-touch-icon.png'), [180, 180]);
});

test('PWA: index liga manifest, apple-touch e metas mobile', () => {
  const html = read('index.html');
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\/icons\/apple-touch-icon\.png"/);
  assert.match(html, /name="theme-color" content="#12100c"/);
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /name="mobile-web-app-capable" content="yes"/);
  assert.match(html, /arante-softwere-cardapio-inteligente\.netlify\.app/);
  assert.match(html, /property="og:image" content="https:\/\/arante-softwere-cardapio-inteligente\.netlify\.app\/og-image\.png"/);
  assert.match(html, /property="og:image:width" content="1200"/);
  assert.match(html, /property="og:image:height" content="630"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /name="twitter:image" content="https:\/\/arante-softwere-cardapio-inteligente\.netlify\.app\/og-image\.png"/);
  assert.deepEqual(pngSize('public/og-image.png'), [1200, 630]);
});

test('PWA: service worker só shell/estáticos, nunca API/checkout/Pix/auth/dados', () => {
  const sw = read('public/sw.js');
  for (const never of ["'/api/'", "'/site/'", "'/pagamento'", "'/checkout'", "'/pix'",
    "'/entrar'", "'/login'", "'/recuperar'", "'/convite'", "'/cadastro'"]) {
    assert.ok(sw.includes(never), 'NEVER contém ' + never);
  }
  assert.match(sw, /req\.method !== 'GET'/);
  assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.match(sw, /NEVER\.some/);
  // Allowlist fechada: nada de cache genérico de qualquer GET.
  assert.match(sw, /CACHE_FIRST\.has\(path\) && !NETWORK_FIRST\.has\(path\)/);
  assert.doesNotMatch(sw, /cache\.put\(req, copy\)[\s\S]{0,0}$/m);
  for (const shell of ["'/index.html'", "'/app.js'", "'/styles.css'",
    "'/chunks/legacy-app.js'", "'/manifest.webmanifest'", "'/offline.html'",
    "'/vendor/qrcode.js'", "'/icons/icon-512.png'"]) {
    assert.ok(sw.includes(shell), 'shell contém ' + shell);
  }
  assert.match(sw, /no-store/);
  assert.match(sw, /set-cookie/);
  assert.ok(fs.existsSync(path.join(root, 'public/offline.html')));
  assert.match(read('public/offline.html'), /Sem conexão/);
});

test('PWA: botão Baixar app com prompt nativo, instruções e estado instalado', () => {
  const app = read('src/App.jsx');
  assert.match(app, /Baixar app/);
  assert.match(app, /Instalar app/);
  assert.match(app, /App instalado/);
  assert.match(app, /beforeinstallprompt/);
  assert.match(app, /appinstalled/);
  assert.match(app, /Adicionar à Tela de Início/);
  assert.match(app, /Instalar app[\s\S]*Adicionar à tela inicial/);
  const pwa = read('src/pwa.js');
  assert.match(pwa, /serviceWorker\.register\('\/sw\.js', \{ scope: '\/' \}\)/);
  assert.match(pwa, /display-mode: standalone/);
  assert.match(pwa, /navigator\.standalone/);
  assert.match(read('src/main.jsx'), /registerServiceWorker\(\)/);
  assert.match(read('src/styles.css'), /\.install-app\{/);
});

test('PWA: build exige artefatos e Netlify serve SW/manifest sem cache velho', () => {
  const pkg = JSON.parse(read('package.json'));
  for (const f of ['dist/manifest.webmanifest', 'dist/sw.js', 'dist/offline.html',
    'dist/icons/icon-192.png', 'dist/icons/icon-512.png',
    'dist/icons/maskable-512.png', 'dist/icons/apple-touch-icon.png', 'dist/og-image.png']) {
    assert.ok(pkg.scripts.build.includes(f), 'build exige ' + f);
  }
  const toml = read('netlify.toml');
  assert.match(toml, /for = "\/sw\.js"[\s\S]*Service-Worker-Allowed = "\/"/);
  assert.match(toml, /for = "\/manifest\.webmanifest"[\s\S]*application\/manifest\+json/);
  assert.match(toml, /for = "\/icons\/\*"/);
  // Demo/copiloto, QR, planos e checkout preservados na interface.
  const legacy = read('src/legacy-app.js');
  assert.match(legacy, /demo-copilot/);
  assert.match(legacy, /Avançado/);
  assert.match(legacy, /Baixar app/);
});
