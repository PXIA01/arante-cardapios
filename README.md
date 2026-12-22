# Arante Softweres — Cardápios Inteligentes

Cardápio digital para restaurantes, bares, pizzarias, lanchonetes e delivery:
o cliente escaneia o QR Code da mesa (ou abre o link público), vê o cardápio
com a cara da marca e pede pelo celular — na mesa, para retirada ou delivery.
O pedido cai no painel da equipe, com kanban da cozinha, dashboard,
financeiro e mensagens prontas de WhatsApp.

Sem aplicativo para baixar: tudo roda no navegador do celular do cliente e
no painel do restaurante.

## Planos e regras de cobrança

- **Avançado — Plano Premium:** Para restaurantes que buscam uma experiência digital completa.
- **Enterprise — Topo de linha:** Para operações maiores e negócios com necessidades personalizadas.

| | **Avançado** | **Enterprise** |
|---|---|---|
| Ativação (pagamento único) | R$ 300,00 | R$ 500,00 |
| Manutenção | R$ 99,00 a cada 30 dias | R$ 147,00 a cada 30 dias |
| Cardápio digital com QR Code por mesa | ✅ | ✅ |
| Pedidos na mesa, retirada e delivery | ✅ | ✅ |
| Painel com kanban, dashboard e financeiro | ✅ | ✅ |
| Promoções/cupons, clientes, equipe com perfis | ✅ | ✅ |
| Mensagens prontas de WhatsApp (envio manual) | ✅ | ✅ |
| Pagamento online Pix/cartão, Pix manual de qualquer banco ou no balcão | ✅ | ✅ |
| Agente de atendimento no WhatsApp | — | ✅ |
| Domínio próprio | — | ✅ |
| Site profissional + SEO no Google | — | ✅ |

Regras que valem para os dois planos:

- **Primeiros 30 dias de manutenção incluídos** na ativação (e no upgrade),
  sem encurtar manutenção já paga e vigente.
- **Sem renovação automática.** A manutenção é paga manualmente pelo
  checkout; cada pagamento **soma 30 dias ao maior entre hoje e o
  vencimento** — renovar adiantado não perde dias.
- **Upgrade** Avançado → Enterprise cobra só a **diferença de ativação
  (R$ 200,00)**. Antes de ativar, trocar de plano é só escolher: paga-se a
  ativação cheia do plano escolhido. Downgrade não é vendido pelo checkout.
- **Manutenção vencida pausa, não apaga.** O cardápio público continua em
  leitura e o painel fica em leitura/exportação (pedido já aberto pode ser
  concluído), mas pedidos novos, agente, site e QR de mesa
  nova pausam até pagar a manutenção. Pagou, tudo volta na hora.
- O cadastro nasce **pendente**: o login já funciona para montar o cardápio
  e pagar a ativação. Restaurante real pendente sem demonstração não recebe
  pedidos de produção.
- **Demonstração gratuita de 24 horas (Avançado):** CTA na página de
  vendas (`/cadastro?demo=1`), sem cartão/pagamento, uma por
  e-mail/restaurante (WhatsApp/slug também travam repetição). O servidor
  grava início/fim exatos, carrega seed editável e libera todo o
  Avançado: cardápio público, QR de mesas, pedidos
  mesa/retirada/delivery, Kanban, indicadores, financeiro, edição de
  produtos/fotos/vídeos/logo/marca/cores, mensagens, automação e
  pagamentos **simulados** (online e Pix manual sem dinheiro real; balcão
  normal). Agente WhatsApp, domínio próprio, site e SEO do Enterprise
  ficam bloqueados com explicação/upgrade. Banner mostra contagem
  regressiva. Após 24h, operação/pedidos encerram no servidor, dados ficam
  preservados e o login só acessa planos/checkout/suporte até assinar.
- **Copiloto da demonstração:** botão flutuante no painel, tour guiado por
  telas/funções com destaque do elemento, checklist com progresso salvo por
  restaurante, perguntas rápidas e respostas determinísticas baseadas nas
  funções/preços reais do app, fechar/reabrir, acessível no mobile e CTA
  para assinar. APIs: `GET /api/demo-copilot`,
  `POST /api/demo-copilot/ask`, `POST /api/demo-copilot/progress`.
- Pagamento (ativação, manutenção, upgrade e pedido online) é confirmado
  **somente** quando a InfinitePay responde `paid: true` no `payment_check`
  com `amount` **e** `paid_amount` exatamente iguais ao valor cobrado.
  Webhook ou retorno do navegador sozinhos não ativam nada. Confirmação é
  idempotente (repetir não soma dias de novo) e estorno/chargeback revoga
  só o efeito daquele pagamento.

## Recursos

**Para o cliente (link público `/cardapio/:slug`, com `?mesa=CODIGO` no QR):**

- Cardápio com categorias, fotos/vídeo, adicionais (grupos obrigatórios e
  opcionais com mínimo/máximo), destaques, promoções e cupons.
- Pedido na mesa (identificado pelo QR), retirada ou delivery com taxa,
  pedido mínimo, horários de funcionamento e estimativa de tempo.
- Totais sempre calculados no servidor (adicionais, cupom, taxa) — o preço
  que o navegador manda é ignorado. Estoque e disponibilidade conferidos.
- Acompanhamento do pedido por código + token, sem cadastro.
- Ao **finalizar o pedido**, o cliente escolhe **Pagar online** (Pix/cartão
  no checkout InfinitePay, somente com handle próprio do restaurante),
  **Pagar com Pix manual** (chave de qualquer banco configurada pelo
  restaurante, QR/copia e cola BR Code com valor exato e txid) ou
  **Pagar no balcão**. No Pix manual, o cliente clica **Já paguei**, pode
  enviar o comprovante pelo WhatsApp e o pedido fica aguardando confirmação;
  só o restaurante, ao conferir o banco e confirmar no Kanban, marca como
  pago. Se falhar, expirar ou for recusado, o acompanhamento permite gerar
  novo Pix ou trocar para online/balcão sem perder o pedido. Modal pausado só aparece com pedidos desligados ou
  restaurante fechado com horários enforced — não por demonstração.
- Enterprise: agente de atendimento no WhatsApp respondendo com dados
  reais e link do cardápio/pedido; conversas e perguntas sem resposta
  ficam registradas. Domínio próprio, site profissional e SEO têm status
  de implantação no painel.

**Para o restaurante (painel):**

- Configurações: marca (logo, capa, cores), horários por dia da semana
  (inclui virada de madrugada e intervalo), taxa de entrega, pedido mínimo,
  textos das mensagens e automações.
- Catálogo: categorias, pratos (foto/vídeo validados, estoque, tempo de
  preparo), promoções/cupons com validade e limite de uso, mesas com link
  e QR Code para imprimir.
- Pedidos em kanban: `novo → aceito → preparando → pronto → entregue →
  finalizado` (ou `cancelado` com motivo, devolvendo estoque e cupom), com
  tempos de cada etapa e alerta de pedido parado.
- Mensagens prontas de WhatsApp por status (confirmação, aceito,
  preparando, pronto, entregue, cancelado) e sugestões de retorno,
  aniversário e cupom — **sempre com prévia e link `wa.me`; quem envia é a
  equipe, nada é disparado automaticamente**.
- Dashboard (vendas, ticket médio, mais vendidos, horários de pico, tempo
  médio de preparo, cancelamentos) e financeiro (receita por forma de
  pagamento, lançamentos de receita/despesa, a receber/a pagar, saldo e
  exportação CSV).
- Equipe com perfis **dono, gerente, atendimento e cozinha** (convite por
  link de uso único, válido por 7 dias). Só o dono mexe em plano, checkout
  e equipe; a cozinha move o kanban até "pronto"; atendimento não vê o
  financeiro.
- Demonstração (`POST /api/seed` com `{ "demo": true }`): carrega
  categorias, pratos, mesas, cupom e pedidos de exemplo, de forma
  idempotente.
- Enterprise: agente no WhatsApp com configuração/status de conexão,
  domínio próprio e SEO com status de implantação, e site oficial em
  `/site/:slug` com HTML semântico, meta tags, Open Graph e dados
  estruturados `schema.org/Restaurant`. O agente só envia/recebe pelo
  WhatsApp oficial depois da conexão com provedor na implantação; sem
  prometer envio automático antes disso.

**Segurança:** sessão em cookie `HttpOnly`, senhas com scrypt, códigos de
recuperação guardados só como hash, CSRF (mutação com cookie exige JSON e
Origin da mesma origem), isolamento total entre restaurantes em toda
leitura/escrita, rate limit em login/cadastro/pedidos/agente/webhook,
mídia validada por tipo e magic bytes (SVG recusado) e erros sempre em
português claro (`{ error, message }`), sem código técnico na tela.

## Arquitetura

Node.js (≥ 18) **sem framework**, pensado para rodar igual no computador e
na Netlify:

```
public/                 Frontend (HTML/CSS/JS puro, SPA)
lib/app.js              API JSON: createApp({ store, now, env, fetchImpl })
                        -> { handle(req), store }  (testável sem rede)
lib/store.js            Persistência: documento JSON versionado
                        (Postgres/Neon em produção, arquivo local no dev,
                        memória nos testes)
lib/security.js         Senhas (scrypt), tokens e códigos de recuperação
server.js               Servidor local: API + site + estáticos de public/
netlify/functions/api.js  Adaptador Netlify Function (mesma API)
netlify.toml            Build, redirects /api/* e /site/*, fallback da SPA
test/*.test.js          Testes de contrato com node:test (sem deps novas)
```

- **Banco:** todo o estado é um documento JSONB numa linha do Postgres
  (Neon). Cada requisição roda numa transação `SELECT ... FOR UPDATE`,
  então instâncias simultâneas da Function não perdem escrita uma da
  outra. Sem `DATABASE_URL`, usa arquivo local (`data.json`) — só para
  desenvolvimento. Rede (InfinitePay) nunca roda dentro da transação.
- **Checkout InfinitePay** sem chave de API: `POST /links` cria o link com
  `order_nsu` próprio, `webhook_url` e `redirect_url`; a confirmação vem
  do `POST /payment_check` com valor exato. O handle da plataforma é
  `arantedev` (variável `INFINITEPAY_HANDLE`) e é usado na ativação/
  manutenção dos planos. No pedido de comida de restaurante real, o
  checkout automático só libera com o handle InfinitePay próprio do
  restaurante configurado em Ajustes > Pagamento; sem ele, a opção fica
  indisponível com explicação e restam Pix manual/balcão. Na demonstração de 24h, o pagamento online é
  simulado no servidor e nunca abre checkout real nem usa handle algum.
- **API principal:** `GET /api/health`, `GET /api/plans`,
  `POST /api/register|login|logout|recover|recovery-codes`,
  `POST /api/checkout`, `GET /api/plan`, `GET /api/payment/status`,
  `POST /api/webhooks/infinitepay`,
  público `GET /api/public/:slug?mesa=`, `POST /api/public/:slug/orders`,
  `GET .../orders/:code?token=`, `POST .../orders/:code/pay`,
  `POST .../agent`; painel `settings`, `categories`, `products`,
  `promotions`, `tables`, `orders` (+ `PATCH .../status`), `dashboard`, `demo-copilot`,
  `finance` (+ `entries`, `export.csv`), `messages`, `customers`,
  `agent/questions`, `users` (+ convites) e `seed`.

## Variáveis de ambiente

Nenhum segredo vai para o código ou para o Git. Configure no painel da
Netlify (produção) ou no seu terminal (desenvolvimento):

| Variável | Para quê | Exemplo |
|---|---|---|
| `DATABASE_URL` | Connection string do Neon Postgres (obrigatória em produção; sem ela, arquivo local) | `postgresql://usuario:senha@host/neon.tech/banco?sslmode=require` |
| `INFINITEPAY_HANDLE` | Handle da plataforma no checkout InfinitePay | `arantedev` |
| `PUBLIC_URL` | URL pública do site (links de retorno, webhook, QR e convites) | `https://arante-softwere-cardapio-inteligente.netlify.app` |
| `NODE_ENV` | `production` em produção (cookie seguro por padrão) | `production` |
| `COOKIE_SECURE` | `1` força cookie de sessão só via HTTPS | `1` |
| `TZ_NAME` | Fuso do restaurante (horários, relatórios, vencimentos) | `America/Boa_Vista` |

Opcionais de desenvolvimento: `PORT` (padrão `3000`) e `DATA_FILE`
(arquivo de dados local quando não há `DATABASE_URL`).

## Como rodar e testar

Pré-requisito: Node.js 18 ou mais novo.

```bash
npm install        # dependências: pg e qrcode-generator
npm start          # http://localhost:3000  (sem DATABASE_URL, usa data.json)
npm test           # node --test test/*.test.js
```

Os testes usam store em memória, relógio injetado e mock da InfinitePay
(`fetchImpl`) — não precisam de banco, rede nem segredo. Eles cobrem
planos/valores, ativação/manutenção/upgrade/estorno com valor exato e
idempotência, pedidos e totais no servidor, kanban e tempos, gating
Enterprise, isolamento entre restaurantes, perfis, CSRF, mídia inválida,
dashboard/financeiro/CSV e o link/QR de mesa.

Para conferir se o servidor subiu de verdade (banco incluso):

```bash
curl http://localhost:3000/api/health
# {"ok":true,"database":"ok",...}
```

## Publicação: GitHub + Netlify + Neon (passo a passo)

1. **Neon (banco gratuito, sem cartão):** crie um projeto em
   [neon.tech](https://neon.tech), copie a **connection string com
   pooling** (a que tem `-pooler` no host). Guarde para o passo 4 — nunca
   cole essa string em código, commit, print ou conversa.
2. **GitHub:** crie o repositório e envie o código (sem `.env`, sem
   `data.json`, sem segredos):

   ```bash
   git init && git add . && git commit -m "Arante Cardápios"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/arante-cardapios.git
   git push -u origin main
   ```

3. **Netlify:** "Add new site → Import an existing project", escolha o
   repositório. O `netlify.toml` já define build (`public/` → `dist/`),
   Functions e redirects — não precisa mudar comando nem pasta.
4. **Variáveis na Netlify:** em *Site configuration → Environment
   variables*, cadastre `DATABASE_URL` (a string do Neon, colada direto no
   painel), `INFINITEPAY_HANDLE=arantedev`,
   `PUBLIC_URL=https://SEU-SITE.netlify.app`, `NODE_ENV=production`,
   `COOKIE_SECURE=1` e `TZ_NAME=America/Boa_Vista`. Aplique aos contextos
   de produção (e deploy previews, se for testar neles).
5. **Deploy:** dispare o deploy (ou faça um push). Depois confira, nesta
   ordem: `GET /api/health` retornando `database: "ok"`, a página inicial
   abrindo, cadastro de um restaurante de teste, ativação com uma compra
   real de teste e um pedido público de ponta a ponta. Só anuncie/venda
   depois dessa prova no site publicado — health verde sozinho não prova
   cadastro, login nem pagamento.
6. **Domínio próprio (opcional):** aponte o domínio na Netlify, ative o
   HTTPS automático e atualize `PUBLIC_URL` para o domínio final (os
   links de retorno/webhook/QR passam a usar ele).

Atenção aos limites dos planos gratuitos: deploys de produção e tráfego
consomem créditos na Netlify e o Neon gratuito tem teto de uso — junte
correções num deploy só e acompanhe o consumo antes de vender em volume.

## Limitações honestas

- **Sem split garantido.** O checkout InfinitePay usado aqui não promete
  divisão automática do valor entre plataforma e restaurante. No pagamento
  online automático do pedido, o dinheiro cai na conta do handle próprio
  do restaurante. Sem handle próprio, essa opção não é oferecida a
  restaurante real. No Pix manual, o dinheiro cai direto na chave/banco do
  restaurante, mas a confirmação é manual: o sistema não consulta o banco
  e não marca pago sozinho.
- **WhatsApp é manual.** O sistema gera a mensagem pronta com prévia e o
  link `wa.me`; quem clica e envia é a pessoa da equipe. Não há envio
  automático nem integração oficial com a API do WhatsApp.
- **SEO sem posição garantida.** O site oficial (Enterprise) entrega HTML
  rápido, meta tags e dados estruturados para o Google entender o
  restaurante — isso ajuda a ser encontrado, mas nenhuma posição no
  Google é prometida.
- **Agente dentro do cardápio.** O agente de atendimento (Enterprise)
  responde no próprio cardápio, só com os dados reais cadastrados
  (horários, taxa, pratos, cupons). Ele não atende no WhatsApp, não
  inventa informação e registra o que não sabe para a equipe responder.
- **Sem renovação automática e sem nota fiscal:** manutenção é paga
  manualmente a cada 30 dias e a emissão fiscal é responsabilidade do
  restaurante/plataforma fora do sistema.
- **Banco em documento único:** a arquitetura (JSONB + transação) é
  simples e barata para começar, mas tem teto de escala; com muitos
  restaurantes/pedidos simultâneos, o caminho é migrar para tabelas
  relacionais de verdade.
