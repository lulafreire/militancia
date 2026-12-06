# Militância Conectada

Aplicativo web progressivo (PWA) de mobilização política: feed da militância com fotos, eventos
com RSVP e check-in, diretório, mapa interativo com privacidade de localização e painel
administrativo.
Front-end em **React 18 + Vite + TypeScript**, com **mocks locais** para rodar sem backend.

> **Rodar em 1 minuto:** `npm install` e `npm run dev` (sem API configurada, o app usa mocks
> automaticamente). Abra `http://localhost:5173`, use o chip **Ana (coordenador)** e clique
> **Entrar**.
>
> 📋 **Backlog e análise de pendências:** [`PENDENCIAS.md`](./PENDENCIAS.md)

### Repositório e releases

| Item                | Valor                                                                    |
| ------------------- | ------------------------------------------------------------------------ |
| Repositório        | <https://github.com/lulafreire/militancia> (público)                     |
| Última release      | [`v0.4.0`](https://github.com/lulafreire/militancia/releases/tag/v0.4.0)  |
| Branch padrão      | `main` (protegida: exige PR com CI verde, sem force push)                |
| CI                 | GitHub Actions (lint, auditoria, cobertura, build, bundle, E2E)         |
| Dependências       | Dependabot (semanal no npm, mensal nas Actions)                          |

Fluxo de trabalho adotado: toda alteração passa por **branch + Pull Request**; o `main` só
aceita merge com o check `Lint, testes e build` verde, histórico linear e sem force push.

**Política de dependências:** o Dependabot abre PRs automáticos para atualizações *minor* e *patch*.
As *majors* ficam bloqueadas (`.github/dependabot.yml`) e são avaliadas manualmente — no estado
atual, as majors em circulation quebram o `npm ci` por conflito de peers ou exigem migração de
código (MUI 9, Vitest 5, React 19, TypeScript 7, `eslint-plugin-react-hooks` 7).

---

## Stack

| Camada    | Escolha                                                              |
| --------- | -------------------------------------------------------------------- |
| UI        | React 18, Vite 7, TypeScript 5.9, MUI 7 (tema claro/escuro)          |
| Estado    | Zustand (sessão, tema, filtros) + TanStack Query (dados de servidor) |
| Validação | Zod (formulários + contratos)                                        |
| Mapa      | react-map-gl 8 + MapLibre GL + supercluster (OSM, sem API key)       |
| Gráficos  | Recharts                                                             |
| i18n      | i18next / react-i18next (pt-BR e en sob demanda)                        |
| PWA       | vite-plugin-pwa + Workbox (`injectManifest`, atualização sob demanda) |
| Testes    | Vitest + Testing Library + cobertura V8 e Playwright/Axe (E2E)       |
| Qualidade | ESLint 9 (flat), `jsx-a11y`, Prettier e orçamento de bundle          |
| Observ.   | Sentry (SDK sob demanda) + Web Vitals                                 |
| HTTP      | `fetch` nativo com camada própria (`apiClient`) — sem axios           |

## Início rápido

```bash
# Node 26.x (LTS atual — mesma versão do CI e da Vercel)
npm install
npm run dev          # http://localhost:5173 (mocks automáticos sem API configurada)
```

Contas de demonstração (qualquer senha com 6+ caracteres):

| Conta                           | Papel       | Observação                  |
| ------------------------------- | ----------- | --------------------------- |
| `ana.souza@militancia.org`      | coordenador | fluxo completo, feed e mapa |
| `elisa.rocha@militancia.org`    | admin       | libera o painel `/admin`    |
| `diego.ferreira@militancia.org` | militante   | onboarding incompleto       |

Para usar a API real em desenvolvimento, crie `.env.development.local` (ou `.env.local`) com
`VITE_USE_MOCKS=false` e `VITE_API_BASE_URL=/api`. O `.env.development`
não força mocks, então a configuração local tem precedência.

> **`npm run dev` sobe a API junto.** O dev server do Vite monta a API em `/api`, na mesma
> origem do front — a mesma topologia de produção (ADR 0004). Isso dispensa CORS e faz o
> cookie `httpOnly`/`SameSite=Lax` do refresh token funcionar igual em dev e em produção.
> A API precisa de `DATABASE_URL` (e `SESSION_SECRET`) para as rotas que usam o banco;
> sem elas, `GET /api/health` responde `200` com `database: "not_configured"` e as rotas
> que dependem do banco respondem `503`.

Build/preview também funciona sem backend: se `VITE_USE_MOCKS` e `VITE_API_BASE_URL`
não estiverem definidas, o app assume mocks automaticamente
(`npm run build && npm run preview` → http://localhost:4173).

### Precedência dos arquivos de ambiente

O Vite carrega os arquivos na seguinte ordem, do menor para o maior prioridade:

1. `.env`
2. `.env.local`
3. `.env.[mode]` (ex.: `.env.development`)
4. `.env.[mode].local` (ex.: `.env.development.local`)

O `mode` é `development` em `npm run dev`, `production` no build e `test` nos testes.
`.env.local` e `.env.[mode].local` são ignorados pelo Git (`*.local`); use-os para
configurações pessoais. Variáveis inválidas (por exemplo, `VITE_USE_MOCKS=yes` ou uma URL
malformada) interrompem o startup com uma mensagem de erro clara.

### Scripts

| Script                  | Descrição                                            |
| ----------------------- | ---------------------------------------------------- |
| `npm run dev`           | servidor de desenvolvimento (mocks por padrão)       |
| `npm run build`         | typecheck (`tsc -b`) + build de produção + SW        |
| `npm run preview`       | serve o build localmente (teste do PWA)              |
| `npm run lint`          | ESLint + regras `jsx-a11y` em todo o projeto         |
| `npm run format`        | Prettier                                             |
| `npm test`              | testes de unidade/componente (Vitest)                |
| `npm run test:coverage` | suíte com cobertura V8 e threshold de 70%            |
| `npm run test:e2e`      | E2E + auditoria Axe (requer navegador instalado)     |
| `npm run check:bundle`  | valida o orçamento gzip do bundle inicial após build |
| `npm run icons`         | regenera os ícones PNG do PWA a partir de `assets/logo/` |
| `npm run db:migrate`    | aplica as migrações do Postgres (`--dry-run`, `--status`) |
| `npm run db:seed`       | carrega a base de demonstração no Postgres              |
| `npm run deploy:prepare` | build + orçamento + pacote `release/*.tar.gz` com checksum |

### Variáveis de ambiente

| Variável                | Padrão                        | Descrição                                         |
| ----------------------- | ----------------------------- | ------------------------------------------------- |
| `VITE_USE_MOCKS`        | mocks quando não há API       | `true`/`false` em dev/produção; testes usam mocks |
| `VITE_API_BASE_URL`     | `/api`                        | URL da API real: `/api` (mesmo domínio, dev e produção) ou absoluta se a API estiver em outra origem |
| `VITE_PARTY_NAME`       | Partido da Militância Popular | nome exibido no app                               |
| `VITE_TILE_PROVIDER`    | `osm`                         | `osm` (sem chave) ou `maptiler`                   |
| `VITE_MAPTILER_KEY`     | —                             | chave pública do MapTiler (opcional)              |
| `VITE_VAPID_PUBLIC_KEY` | —                             | chave pública para Web Push (API real)            |
| `VITE_SITE_URL`         | `https://militancia.lulafreire.com.br` | URL canônica: `robots.txt`, `sitemap.xml` e Open Graph. Use o domínio publicado na Vercel |
| `VITE_SENTRY_DSN`       | —                             | DSN do Sentry; vazio desliga o envio de erros     |
| `VITE_SENTRY_ENVIRONMENT` | `production`                | ambiente exibido no painel de erros                |
| `VITE_SENTRY_TRACES_SAMPLE_RATE` | `0`                  | fração de traces coletados (0–1)                  |

> **Windows/PowerShell:** para forçar mocks em um build mesmo com API configurada:
> `$env:VITE_USE_MOCKS='true'; npm run build`. Para desligar: `$env:VITE_USE_MOCKS='false'`.
> Se o preview mostrar uma versão antiga, faça um hard refresh (Ctrl+Shift+R) para o
> Service Worker buscar os novos arquivos.

O arquivo `.env.example` documenta todas as variáveis (front e servidor).

### Variáveis de ambiente do servidor (API)

A API lê variáveis **sem** o prefixo `VITE_` — elas nunca são embutidas no bundle do
navegador. Configure-as no ambiente da Vercel (Production/Preview/Development), nunca em
arquivo versionado.

| Variável         | Obrigatória         | Descrição                                                  |
| ---------------- | ------------------- | ---------------------------------------------------------- |
| `DATABASE_URL`   | em produção         | conexão Postgres (Neon) — use o endpoint com *pooling*     |
| `DATABASE_URL_DIRECT` | não             | conexão Postgres **direta** — usada por `db:migrate` e `db:seed` |
| `SESSION_SECRET` | em produção         | segredo de assinatura das sessões (mínimo de 32 caracteres) |
| `RESEND_API_KEY` | para envio de e-mail | chave da API do Resend (e-mail transacional)              |
| `EMAIL_FROM`     | para envio de e-mail | remetente dos e-mails transacionais                        |
| `LOG_LEVEL`      | não                 | `debug` \| `info` \| `warn` \| `error`                     |
| `SEED_PASSWORD`  | não                 | senha das contas de demonstração gravada pelo `db:seed` — **sem valor padrão**, para não deixar uma credencial conhecida no repositório |
| `SEED_ADMIN_EMAIL` | não               | e-mail da conta que o `db:seed` promove a `admin` — **sem valor padrão**, para não criar um administrador conhecido |

## Arquitetura (feature-first)

```
src/
  app/router.tsx            todas as rotas em lazy loading
  core/
    config/appConfig.ts     configuração central (partido, mapa, API, mocks)
    config/seoFiles.ts      robots.txt/sitemap gerados no build
    config/securityHeaders.ts  fonte única da CSP e dos cabeçalhos
    theme/theme.ts          tema MUI (claro/escuro, pt-BR)
    i18n/                   traduções pt-BR + en (carregado sob demanda)
    types/domain.ts         tipos de domínio
    schemas/                schemas Zod (contratos e formulários)
    services/               api.client (+ httpFetch/httpError), auth, tokenRefresh,
                            share, seo, calendar, csvExport, qrcode, geocoding, push,
                            engagementCalculator, locationPrivacy, checkInWindow,
                            errorReporter, webVitals, mediaStorage, offlineQueue
    stores/                 auth, ui, mapFilters, offlineQueue (Zustand)
    hooks/                  online status, install prompt, service worker update,
                            geocode search, media url, offline queue, debounce
    components/             layout, rotas protegidas, PWA banners, states
    utils/format.ts         datas/números pt-BR
  features/
    auth/         login, cadastro, recuperação e verificação de e-mail
    onboarding/   perfil inicial com mapa compacto e privacidade
    profile/      perfil, avatar, senha, dados LGPD, privacidade e push
    feed/         feed paginado + CRUD, services + hooks + components + página
    events/       lista, detalhe, RSVP público (/eventos/:token/publico), .ics, QR
    legal/        política de privacidade (/privacidade)
    directory/    diretório paginado com busca/filtros + perfil público do militante
    map/          serviço, hooks, MapView (supercluster), filtros, MiniMap
    admin/        painel operacional: membros, moderação, eventos, métricas, auditoria
    offline/ errors/
  mocks/
    data/        20 militantes, 12 posts, 8 eventos, histórico de engajamento
    db.ts        "banco" em memória (login, posts, eventos, RSVP, admin)
    loadMockDb.ts  carregamento sob demanda do banco de mocks
  test/setup.ts
api/
  index.ts              única função serverless da API (entry point na Vercel)
server/                 código do servidor — fica fora de `api/`, conforme a doc da Vercel
  app.ts                handler HTTP (resolve caminho, corpo, erros e log)
  dev/                  plugin do Vite que sobe a API em /api no desenvolvimento
  lib/                  types, http (respostas do contrato), router, env, logger, db,
                        authorization, audit, engagement, locationPrivacy, httpAdapter
  routes/               tabela de rotas do contrato OpenAPI + health
  password.mjs          hash de senha (scrypt) compartilhado entre a API e o seed
tests/                  testes que precisam ficar fora de `api/` (a Vercel transforma
                        todo arquivo em `api/` numa função serverless)
db/migrations/          migrações versionadas do Postgres
scripts/                ferramentas do repositório: ícones, migrações e seed
  migrate.mjs           runner das migrações (idempotente, detecta drift)
  seed.ts               seed da base de demonstração
openapi/openapi.json         contrato OpenAPI 3.1 da API (versionado)
e2e/map-flow.spec.ts         fluxos críticos (login, mapa, feed e RSVP público)
e2e/accessibility.spec.ts    auditorias Axe das rotas principais e do menu móvel
deploy/nginx.conf             nginx para servidor próprio (SPA + cabeçalhos de segurança)
```

Cada feature expõe `services/` (acesso a dados, com branch `useMocks`), `hooks/` (queries e
mutations) e a página/componentes. Serviços não são importados diretamente pela UI.

## API (backend)

A API roda como **uma única função serverless** na Vercel, no mesmo domínio do front
(`https://militancia.lulafreire.com.br/api/...`), com Postgres gerenciado (Neon) e e-mail
transacional (Resend). Ver `docs/adr/0001-backend-na-vercel-com-postgres.md` e
`docs/adr/0004-api-no-mesmo-dominio.md`.

- **Roteamento interno:** o contrato `openapi/openapi.json` (41 caminhos, 50 operações) é
  servido por um único handler (`server/app.ts`), que resolve caminho, método, corpo e
  erros. O `vercel.json` reescreve `/api/*` para essa função **antes** do rewrite da SPA.
- **Uma função, não 41:** o plano Hobby da Vercel limita a 12 funções por deploy.
- **Mesma topologia em dev e em produção:** o handler fala `Request`/`Response` (Web
  Platform), então roda igual na Vercel e no dev server do Vite — lá ele é montado em
  `/api` pelo plugin `server/dev/apiDevPlugin.ts`, com a ponte Node ↔ Web em
  `server/lib/httpAdapter.ts`. Sem isso, o dev local apontaria para outra porta e o front
  não poderia ser desenvolvido contra o backend em edição.
- **Módulos fora de `api/`:** o entry point (`api/index.ts`) importa `server/`, conforme a
  documentação da Vercel ("keep shared utilities outside `api/`").
- **Contrato como fonte da verdade:** `server/routes/contract.test.ts` garante a
  correspondência 1:1 entre o OpenAPI e a tabela de rotas — nenhuma operação sem rota e
  nenhuma rota sem operação.
- **Estado atual:** as operações ainda não implementadas respondem `501` com o `operationId`
  do contrato. `GET /api/health` é operacional e informa versão, ambiente, **se o banco
  responde** e como a plataforma entregou o caminho (`url` × `path`).
- **Sem CORS:** a API é same-origin, então o cookie de sessão pode ser `httpOnly` +
  `SameSite=Lax` + `Secure` e o front usa `VITE_API_BASE_URL=/api`.
- **Schema do banco:** `db/migrations/001_init.sql` (19 tabelas + `schema_migrations`,
  índices, *constraints* e *triggers*).

### Banco de dados (migrações e seed)

```bash
# 1. variáveis de ambiente
DATABASE_URL=...          # endpoint com pooling (runtime)
DATABASE_URL_DIRECT=...   # endpoint direto (migrações e seed)

# 2. aplicar o schema (idempotente; registra a versão em schema_migrations)
npm run db:migrate

# 3. conferir o estado do banco
npm run db:migrate -- --status

# 4. carregar a base de demonstração (a mesma dos mocks)
#    SEED_PASSWORD define a senha das contas de exemplo (sem ela, elas não conseguem entrar)
#    SEED_ADMIN_EMAIL promove a conta indicada a `admin` (ela precisa existir)
SEED_PASSWORD=... npm run db:seed
```

- O runner é **idempotente** e grava o SHA-256 de cada arquivo aplicado: se uma migração já
  aplicada for editada, ele acusa *drift* e exige uma nova migração (`--force` reaplica).
- Migrações e seed usam a conexão **direta**: o PgBouncer em modo transação (endpoint com
  *pooling*) não garante sessão contínua.
- O `seed` é idempotente (`upsert`): pode rodar quantas vezes for preciso, sem duplicar.
- A senha das contas de demonstração é **opt-in** (`SEED_PASSWORD`): sem a variável o seed
  não toca em `password_hash`, e reexecutá-lo não apaga a senha que já estava no banco.
- A promoção a `admin` também é **opt-in** (`SEED_ADMIN_EMAIL`): sem a variável o seed não
  altera nenhum papel.

## Funcionalidades

| Área       | O que o front entrega                                                                   |
| ---------- | --------------------------------------------------------------------------------------- |
| Feed       | Paginação incremental, criação com até 4 fotos, edição, exclusão, denúncia, curtidas e comentários otimistas com rollback |
| Eventos    | Lista com filtros/busca, detalhe, RSVP, check-in por QR code, lista de inscritos com CSV, adicionar ao calendário (`.ics`), link público e cancelamento |
| Admin      | Resumo, gestão de papéis, moderação de conteúdo, CRUD de eventos, métricas por período e log de auditoria |
| Perfil     | Avatar, troca de senha, exportação dos próprios dados, exclusão de conta, preferências de push e precisão do mapa |
| Diretório  | Lista paginada com busca/filtros no servidor, facetas de cidades e página pública do militante |
| Mapa       | Clustering, filtros, busca textual, link para o perfil, geolocalização e minimapa no onboarding |
| Auth       | Login, cadastro, recuperação/redefinição de senha e verificação de e-mail (envio depende do backend) |
| PWA        | Prompt de atualização, fila offline, push com clique roteado e fallback offline dedicado |
| SEO        | `robots.txt`, `sitemap.xml`, Open Graph/Twitter por evento público e rotas indexáveis centralizadas |
| Observ.    | Erros no Sentry, Web Vitals, breadcrumbs e tela de diagnóstico                       |

> Todos esses fluxos funcionam com os **mocks locais**. O que ainda depende do backend real está
> listado em [Limitações conhecidas](#limitações-conhecidas) e em `PENDENCIAS.md`.

## Regras de engajamento

| Ação                        | Pontos                     |
| --------------------------- | -------------------------- |
| Check-in em evento          | **+10**                    |
| RSVP em evento              | **+5**                     |
| Publicação no feed          | **+3**                     |
| Interação (curtir/comentar) | **+1**, máximo **+10/dia** |
| No-show                     | **-5**                     |

Níveis: Bronze (0), Prata (100), Ouro (250), Platina (500), Líder (1000).
A pontuação é calculada a partir do histórico de eventos
(`computeEngagementPoints`), nunca é confiada ao cliente no modo real.
No modo mock, o histórico inicial de cada militante soma exatamente a pontuação exibida
(validado por teste). Curtir/comentar registra `interaction` no momento da ação, com o teto de
+10/dia aplicado já no registro; no-show é aplicado automaticamente quando o evento termina e
quem confirmou presença não fez check-in; cancelar um RSVP não estorna pontos.

## RSVP público e check-in

- O RSVP público (sem login) exige **consentimento LGPD**: checkbox com link para a política
  de privacidade em `/privacidade`. O registro guarda data/hora e versão do termo aceito.
- **E-mail duplicado** no mesmo evento é recusado com mensagem clara; o mesmo e-mail pode
  confirmar presença em outro evento.
- Check-in exige **RSVP confirmado** e só funciona dentro da janela do evento: de 1h antes do
  início até o fim do evento (ou 3h após o início, quando não há encerramento informado).
- Rate limit, confirmação por e-mail e capacidade atômica dependem do backend
  (ver `PENDENCIAS.md`).

## Mapa e privacidade (LGPD)

- Cada militante escolhe a precisão exibida: **exata**, **aproximada** (~1 km de deslocamento
  determinístico ao redor do ponto real) ou **bairro** (centroide da cidade, com fallback para
  estado/país e deslocamento mínimo para nunca expor o ponto exato).
- **O backend é a fonte da verdade** do mascaramento. O frontend aplica
  `applyMapPrecision` apenas no modo mock e como defesa em profundidade.
- O mapa usa tiles públicos do OpenStreetMap (sem chave) ou MapTiler opcional. Nenhum dado
  pessoal é enviado ao provedor de tiles.
- Agrupamento com **supercluster**; filtros por cidade, papel e precisão; busca de endereço pelo
  endpoint same-origin `GET /geocode/search` e geolocalização do dispositivo. O cliente usa cache
  em memória, throttle e cancelamento (`AbortSignal`) de buscas antigas; nos mocks, a busca é local.
- Para validar performance, há um switch **“Simular 500 pontos (teste de performance)”** na
  página do mapa (20 reais + 480 sintéticos).

## Sessão e autenticação

- O cliente HTTP (`src/core/services/api.client.ts`) é escrito sobre a **API `fetch` nativa**, sem
  axios, e mantém a mesma superfície usada pelo front (`get`/`post`/`put`/`patch`/`delete`/
  `request`, sempre devolvendo `{ data }`). A implementação está em
  `src/core/services/httpFetch.ts` (URL, query string, body JSON, timeout de 15 s,
  `credentials: 'include'`) e os erros são normalizados em `src/core/services/httpError.ts`
  (`HttpError`, com `error.response.status` e `error.response.data`).
- O cliente envia o cookie de sessão e renova a sessão uma única vez em respostas `401`
  (`POST /auth/refresh`); sem sucesso, a sessão é encerrada, o cache do React Query é limpo e o
  usuário volta ao login com aviso.
- A sessão persistida é revalidada em `GET /auth/me` ao abrir o app; erros de rede **não**
  deslogam (apenas 401/403 invalidam a sessão local).
- Erros de API e de rede passam por `src/core/services/apiError.ts`, que usa a mensagem do
  backend (`message`/`detail`) ou uma tradução por status HTTP.
- **Estratégia de token (backend):** access token de curta duração + refresh token em cookie
  `httpOnly`/`Secure`/`SameSite=Lax`. Enquanto o backend não existe, o front usa `Bearer` +
  `localStorage` apenas para demonstração (ver `PENDENCIAS.md`, P0-02).

## Segurança

- Cabeçalhos de segurança aplicados em produção via `vercel.json` e `firebase.json` (e no
  `npm run preview` via `vite.config.ts`): **CSP**, `X-Content-Type-Options`,
  `Referrer-Policy`, `Permissions-Policy` e `X-Frame-Options`.
- A CSP tem fonte única em `src/core/config/securityHeaders.ts`; um teste de regressão garante
  que os arquivos de hospedagem fiquem sincronizados. `script-src` é apenas `'self'`; `img-src`
  inclui `https:` por causa de avatares com URL externa.
  - Ao publicar com a **API real em outra origem**, adicione a origem em `connect-src` nos
    arquivos de hospedagem e no `vite.config.ts`.
- `npm audit --audit-level=high` roda no CI; o baseline atual não possui vulnerabilidades
  conhecidas. O Dependabot abre PRs semanais de dependências (`.github/dependabot.yml`).
- Verificação em runtime da CSP: com `npm run preview` rodando, `node scripts/verify-csp.mjs`
  percorre login, mapa, eventos, RSVP público, política e service worker, falhando se houver
  qualquer violação de CSP.

## PWA e offline

- Manifest (pt-BR, standalone) e ícones PNG gerados por `scripts/generate-icons.mjs`
  (maskable incluído), a partir da marca versionada em `assets/logo/flag-fill.svg`
  (Bootstrap Icons, MIT). O gerador rasteriza o SVG com módulos nativos do Node
  — sem `sharp`, `canvas` ou `resvg`.
- Service Worker (Workbox) com precache da casca e runtime cache **somente** para tiles do mapa
  e imagens estáticas.
- **Respostas autenticadas da API nunca entram no cache do Service Worker** (segurança/LGPD);
  rotas `/api/*` estão bloqueadas no `navigateFallback`.
- Banner de instalação (`beforeinstallprompt`), tela `/offline` explicando o que funciona sem
  rede e banner global de conexão.
- Estratégia `injectManifest` com `registerType: 'prompt'`: quando uma nova versão é publicada,
  o app **pede confirmação** do usuário antes de ativar o novo Service Worker.
- **Fila offline:** mutações (curtir, comentar, publicar, confirmar presença) executadas sem rede
  ficam em uma fila persistida (`src/core/stores/offlineQueue.store.ts`) e são reenviadas
  automaticamente quando a conexão volta (`src/core/services/offlineQueue.service.ts`).
- Clique em notificação push abre a tela correspondente (feed, evento ou painel).

## SEO e compartilhamento

- `robots.txt` e `sitemap.xml` são **gerados no build** pelo plugin `seoFilesPlugin`
  (`vite.config.ts`) a partir de `VITE_SITE_URL`, com as rotas indexáveis centralizadas em
  `src/core/config/seoFiles.ts` (eventos públicos inclusos). Existem fallbacks estáticos em
  `public/`.
- Eventos públicos têm metadados **Open Graph/Twitter** (título, descrição, imagem) para o
  preview em WhatsApp e redes sociais.
- A página pública de RSVP é indexável quando fizer sentido; rotas privadas (perfil, admin,
  onboarding) não entram no sitemap.

## Observabilidade

- **Erros:** com `VITE_SENTRY_DSN` configurado, o SDK do Sentry é carregado **sob demanda**
  (`import()` dinâmico) e inicializado no bootstrap. Sem DSN, o app funciona normalmente e apenas
  registra os erros no console em desenvolvimento.
- **Web Vitals:** `src/core/services/webVitals.ts` coleta LCP, CLS, INP, FCP e TTFB via
  `PerformanceObserver` e os envia para o painel de erros.
- **Breadcrumbs:** ações relevantes (navegação, fila offline, erros) viram trilhas no relatório.
- **Diagnóstico:** a tela de configurações mostra se o relatório de erros está ativo.
- Nenhum dado pessoal é enviado nos relatórios (`sendDefaultPii: false`).

## Performance e orçamento de bundle

- Todas as páginas são carregadas sob demanda. O chunking automático do Rollup mantém MapLibre,
  Recharts e o restante das rotas fora do bundle inicial, sem dependências circulares.
- O bundle inicial medido pelo CI tem **688,6 kB raw / 220,2 kB gzip**. O orçamento máximo é
  **230 kB gzip** e `npm run check:bundle` falha o pipeline se ele for ultrapassado.
- Ganhos recentes: remoção do **axios** (camada HTTP reescrita sobre `fetch` nativo), banco de
  mocks carregado sob demanda e pacote de tradução `en` separado do `pt-BR` inicial.
- O vendor do MapLibre é o maior chunk (cerca de 1,07 MiB raw), mas não é executado no
  carregamento inicial; permanece isolado e é precacheado pelo Service Worker para funcionar
  offline. A atualização de segurança para MapLibre 6 justifica o tamanho desse chunk isolado.
- O cache do Service Worker continua restrito a tiles e imagens públicas; respostas autenticadas
  nunca são armazenadas.

## Testar no celular na mesma rede

```bash
npm run dev -- --host 0.0.0.0 --port 5173 --strictPort
```

Abra no celular `http://<IP-do-computador>:5173` (por exemplo, `http://192.168.0.115:5173`) e
permita o acesso no firewall do Windows. O endereço IP pode mudar. Os mocks continuam em memória:
eles são reiniciados ao recarregar e não são compartilhados entre celular e computador.

## Testes

```bash
npm test                         # 772 testes em 99 arquivos (Vitest)
npm run test:coverage            # cobertura V8 com threshold de 70% em todas as métricas
npx playwright install chromium  # uma vez, se o Chromium não estiver instalado
npm run test:e2e                 # 14 testes em 2 arquivos, incluindo auditoria Axe
```

A suíte cobre serviços, hooks, schemas, mocks, RSVP idempotente, geocodificação, privacidade,
formatação, login, feed otimista, onboarding, admin, página offline, prompt de instalação e
`MapView` sem WebGL. O E2E valida login → mapa → RSVP, publicação no feed, paginação do diretório,
RSVP público, menu móvel e auditoria Axe de login, feed, diretório, eventos, onboarding, admin,
mapa e offline (sem violações `serious` ou `critical`).

O coverage report fica em `coverage/` e o baseline atual é **91,10% statements, 80,54% branches,
91,03% functions e 92,68% lines**. O CI executa lint, auditoria de dependências, cobertura,
build, orçamento de bundle e E2E com Chromium.

## Deploy

`npm run build` gera `dist/` com `sw.js` e `manifest.webmanifest`.

- **Vercel (provedor adotado):** `vercel.json` incluso (SPA rewrite + `sw.js` sem cache).
- **Firebase Hosting:** `firebase.json` incluso (rewrite + headers de cache).
- **Netlify:** `public/_redirects` incluso (`/* /index.html 200`).
- **Servidor próprio (nginx):** `deploy/nginx.conf` reproduz o rewrite de SPA e os cabeçalhos de
  segurança (mesma CSP de `src/core/config/securityHeaders.ts`). Ajuste `root` e o nome do
  servidor antes de copiar para `/etc/nginx/conf.d/`.

> O projeto **não usa Docker**: a publicação é feita diretamente nos provedores de hospedagem
> estática acima ou em um servidor próprio.

### Publicar na Vercel

Domínio canônico adotado: **https://militancia.lulafreire.com.br** (subdomínio de
`lulafreire.com.br`).

1. Importe o repositório `lulafreire/militancia` na Vercel (Framework Preset: **Vite**,
   Build Command: `npm run build`, Output Directory: `dist`).
2. Aponte o domínio `militancia.lulafreire.com.br` para o projeto
   (**Settings → Domains → Add**). A Vercel emite o certificado TLS automaticamente.
3. Crie os registros DNS no provedor atual do apex (`lulafreire.com.br` usa os nameservers
   `apollo/athena.dns-parking.com`):

   | Tipo | Nome | Valor |
   | ---- | ---- | ----- |
   | `CNAME` | `militancia` | `cname.vercel-dns.com` (ou o *Recommended Value* exibido em *Settings → Domains*) |
   | `TXT` | `_vercel` | valor de verificação exibido pela Vercel (`vc-domain-verify=…`) |

   > O apex `lulafreire.com.br` e o `www` **permanecem no servidor próprio** — não os mova para a
   > Vercel. Só o subdomínio `militancia` aponta para a Vercel.

4. Defina as variáveis de ambiente do projeto (**Production**, **Preview** e **Development**):

   | Variável | Valor |
   | -------- | ----- |
   | `VITE_USE_MOCKS` | `true` enquanto não houver API real |
   | `VITE_SITE_URL` | `https://militancia.lulafreire.com.br` |
   | `VITE_PARTY_NAME` | nome exibido no app |
   | `VITE_TILE_PROVIDER` | `osm` (sem chave) ou `maptiler` |
   | `VITE_SENTRY_ENVIRONMENT` | `production`, `preview` ou `development` |
   | `VITE_SENTRY_DSN` | DSN do Sentry (opcional; vazio desliga o envio de erros) |

5. A cada push em `main` a Vercel publica uma nova versão (a branch `main` exige o CI verde).
   O `vercel.json` já aplica o rewrite de SPA e mantém `sw.js` sem cache.

> **URL do projeto na Vercel:** os domínios `*.vercel.app` são distribuídos por ordem de chegada
> e o nome `militancia` já estava ocupado por outra conta. O projeto real responde em
> `https://militancia-kappa.vercel.app` — `militancia.vercel.app` pertence a outro dono e
> responde `451 DEPLOYMENT_DISABLED`. Os aliases do time (`militancia-nordeste-tecnologia-ne-ti
> .vercel.app` e `militancia-git-main-…`) exigem login da Vercel por causa da proteção de
> deployment; o domínio canônico fica público.

> `VITE_SITE_URL` alimenta `robots.txt`, `sitemap.xml`, as tags Open Graph/Twitter e o link
> canônico das páginas públicas de RSVP. O mesmo valor já é o padrão em `vite.config.ts`,
> `src/core/config/appConfig.ts` e `.env.example`, então o site funciona mesmo sem configurar a
> variável no painel.

### E-mail transacional (Resend)

O remetente e o endereço de contato do app são **`contato@lulafreire.com.br`** — no **apex**,
não no subdomínio `militancia.lulafreire.com.br`. O subdomínio é um `CNAME` para a Vercel e,
pela RFC 1912 §2.5, um `CNAME` não pode coexistir com `MX`: o endereço
`contato@militancia.lulafreire.com.br` não receberia e-mail algum.

**1. Adicione o domínio no Resend** (*Domains → Add Domain*): nome `lulafreire.com.br` e
região de envio **`sa-east-1`** (São Paulo). O Resend devolve os registros abaixo — copie os
valores **exatamente** como aparecem no painel (a chave DKIM é pública por natureza).

**2. Cadastre esses registros no DNS do apex** (`lulafreire.com.br`, nameservers
`athena/apollo.dns-parking.com` da Hostinger):

| Tipo | Nome | Valor | Prioridade |
| ---- | ---- | ----- | ---------- |
| `TXT` | `resend._domainkey` | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDrKCtBFRBSWpVTrmWZyb3YPy5EWKirigpWiEu8v+p75UHVpXs1hQQklfRYd+mgViRUyLP4GiYODmdX6olO/ezAMFyK+pBOgOOwe2MlTE9N7rUad5DUtJkB9DWdNZH+dYstu40BZHqa4lEkSIclv9Ik53oeQJ4BleMINXJvXQYtUwIDAQAB` | — |
| `MX` | `send` | `feedback-smtp.sa-east-1.amazonses.com` | `10` |
| `TXT` | `send` | `v=spf1 include:amazonses.com ~all` | — |
| `CNAME` | `rsend` | `send.forge.rmta.net` | — |

> O `MX` e o `SPF` ficam no subdomínio `send` (é o *Return-Path*, que trata bounces) — **não**
> no apex. Ou seja: o Resend **não** ocupa o `MX` do domínio e não interfere no e-mail de
> entrada. Depois de cadastrar os registros, clique em **Verify DNS Records** na página do
> domínio para disparar a checagem: ela costuma concluir em ~15 min, e cada registro aparece
> como `verified` na aba *Records*. Se a mensagem persistir, clique em **Restart
> verification** — o painel às vezes exibe o resultado de uma checagem antiga.

**3. Garanta que o apex recebe e-mail.** Os registros acima resolvem apenas o **envio**. Para
que `contato@lulafreire.com.br` receba mensagens, cadastre os registros abaixo no DNS do apex:

| Tipo | Nome | Valor | Prioridade |
| ---- | ---- | ----- | ---------- |
| `MX` | `@` | `mx1.forwardemail.net` | `0` |
| `MX` | `@` | `mx2.forwardemail.net` | `20` |
| `TXT` | `@` | `forward-email=luizalbertofreire@gmail.com` | — |

> No plano **Free** do Forward Email não há mailbox próprio — apenas aliases de encaminhamento
> (ilimitados e grátis), gerenciados via registros DNS TXT. O TXT acima é um *catch-all*: qualquer
> endereço no domínio (incluindo `contato@lulafreire.com.br`) é encaminhado para o Gmail
> pessoal (`luizalbertofreire@gmail.com`). Sem o passo 3, o endereço existe e o app o publica
> (política de privacidade), mas nenhuma mensagem chega — e a política de privacidade precisa de
> um canal real (LGPD).

**4. Configure a variável** `EMAIL_FROM=contato@lulafreire.com.br` na Vercel
(*Settings → Environment Variables*, alvos **Production**, **Preview** e **Development**) e
`RESEND_API_KEY` com a chave da API. Sem `EMAIL_FROM`, o envio usa o endereço padrão do
Resend e é rejeitado para domínios não verificados.

### Preparar o release

```bash
npm run deploy:prepare
```

O script valida as variáveis de ambiente, roda o build, confere o orçamento de bundle, valida os
artefatos do PWA (`sw.js`, `manifest.webmanifest`, `robots.txt`, `sitemap.xml`, `offline.html`) e
gera `release/militancia-conectada-<versão>.tar.gz` com checksum SHA-256. Ele **não publica** nada:
ao final imprime as instruções de publicação de cada provedor suportado.

Lembre-se de configurar as variáveis de ambiente no provedor e de servir a API em HTTPS
(obrigatório para Service Worker e push).

## Observabilidade em produção

Defina `VITE_SENTRY_DSN`, `VITE_SENTRY_ENVIRONMENT` e `VITE_SITE_URL` no ambiente de build.
Sem DSN, o app segue funcionando e apenas registra os erros no console em desenvolvimento.

## Documentação do projeto

- `PENDENCIAS.md` — diagnóstico, backlog P0/P1/P2 e roadmap.
- `CHANGELOG.md` — histórico de versões e das mudanças relevantes.
- `CONTRIBUTING.md` — como contribuir: ambiente, fluxo de PR, convenções e verificações.
- `SECURITY.md` — política de segurança e canal privado de reporte de vulnerabilidades.
- `docs/adr/` — decisões de arquitetura (backend na Vercel, domínio canônico, publicação sem
  Docker e API no mesmo domínio).
- `LICENSE` — licença MIT.

## Limitações conhecidas

- **A API existe, mas parte das regras de negócio ainda não.** As operações do contrato que
  ainda não foram implementadas respondem `501` com o `operationId` — hoje são **23**
  (escrita de posts e eventos, perfil, RSVP público, mídia, geocodificação e push). O front
  continua em modo mock (`VITE_USE_MOCKS=true`); o corte para a API real é a sprint B7 do
  `PENDENCIAS.md`, que está subdividida em B7.1–B7.6. O **contrato da API está publicado e
  versionado** em `openapi/openapi.json` (OpenAPI 3.1.0, `info.version: 1.1.0`) e dois
  testes garantem a coerência: `src/core/api/openapi.contract.test.ts` (todo endpoint usado
  pelo front existe no contrato) e `server/routes/contract.test.ts` (toda operação do
  contrato tem rota, e vice-versa).
- Web Push é simulado no modo mock; o fluxo real depende de chave VAPID e endpoint no backend.
- Cadastro, recuperação de senha e verificação de e-mail **existem no front** (validação,
  estados de carregamento/erro e integração com o contrato), mas o envio do e-mail depende do
  backend.
- A moderação de conteúdo, a aprovação de cadastros e o log de auditoria são implementados no
  front e no mock; a **autorização** (quem pode moderar/excluir) precisa ser replicada pela API.
- O upload de fotos e avatares no modo real depende do endpoint `/media` do backend; no mock, as
  imagens ficam em IndexedDB/data URL.
- A geocodificação real depende de um backend que implemente `GET /geocode/search`, aplique cache
  compartilhado, rate limit, `User-Agent` e a política do provedor. A CSP não permite acesso direto
  do navegador ao Nominatim; o front já consome esse contrato.
- O preview de link público em redes sociais usa metadados Open Graph no HTML; para prévias
  richer (imagem renderizada) seria necessária uma função de edge ou SSR.
