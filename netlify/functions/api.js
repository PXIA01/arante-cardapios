'use strict';
/**
 * Adaptador Netlify Function — Arante Softweres, Cardápios Inteligentes.
 * O netlify.toml reescreve /api/* e /site/* para esta função, então os
 * caminhos públicos são exatamente os do contrato da API.
 * Exige DATABASE_URL (Neon Postgres) no ambiente da Netlify — o sistema
 * de arquivos da função é efêmero e não pode guardar o arquivo de dados.
 */
const { createApp } = require('../../lib/app');

let app;
function getApp() {
  if (!app) app = createApp();
  return app;
}

exports.handler = async (event) => {
  let path = event.path || '/api/health';
  // Invocação direta (/.netlify/functions/api/...) normaliza para /api/...
  // e o rewrite de /site/* chega como /.netlify/functions/api/site/...,
  // que volta a ser /site/... para o roteador reconhecer.
  path = path.replace(/^\/\.netlify\/functions\/api(?=\/|$)/, (match, offset, whole) => {
    const rest = whole.slice(match.length);
    return rest.startsWith('/site/') ? '' : '/api';
  });
  if (path === '/api' || path === '') path = '/api/health';
  const headers = {};
  for (const [k, v] of Object.entries(event.headers || {})) headers[k.toLowerCase()] = v;
  const body = event.isBase64Encoded
    ? Buffer.from(event.body || '', 'base64').toString('utf8')
    : (event.body || '');
  const ip = (headers['x-forwarded-for'] || headers['x-nf-client-connection-ip'] || '')
    .split(',')[0].trim() || 'unknown';
  const result = await getApp().handle({
    method: event.httpMethod,
    path,
    query: event.queryStringParameters || {},
    headers,
    body,
    ip,
  });
  return {
    statusCode: result.status,
    headers: result.headers,
    body: typeof result.body === 'string' ? result.body : JSON.stringify(result.body),
  };
};
