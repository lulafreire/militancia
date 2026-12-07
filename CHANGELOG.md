# Changelog

Todas as mudanças relevantes deste projeto são registradas neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o
versionamento segue [SemVer](https://semver.org/lang/pt-BR/).

A partir da C4, as novas versões são geradas pelo **release-please**: PRs `feat`/`fix`
mesclados em `main` alimentam automaticamente o próximo release (PR de release com
CHANGELOG + version do `package.json`; ao mesclar, tag e GitHub Release).

## [0.4.0] - 2026-12-04

Release de **persistência real**: a API deixa de ser apenas um esqueleto. O Postgres entra em
produção — schema aplicado, migrações versionadas, *seed* idempotente e um *health check* que
consulta o banco de verdade — com função e banco na **mesma região (São Paulo)**. O runtime do
projeto passa a ser **fixado** no Node 26, alinhando build, CI e produção.

### Adicionado

- **Camada de persistência (Trilha B, B0b):** `server/lib/db.ts` encapsula o driver `pg`
  (pool de no máximo 2 conexões, limite de 10 s por instrução, `application_name` para
  identificar a aplicação no `pg_stat_activity`), com helpers de transação
  (`withTransaction`), consulta parametrizada (`query`) e verificação de saúde
  (`checkDatabase`). A URI é normalizada para `sslmode=verify-full`: o
  `pg-connection-string` trata `sslmode=require` como alias de `verify-full` e emite aviso
  de depreciação a cada conexão — escrever o valor explicitamente mantém a **mesma**
  verificação de certificado e de nome do host, sem o aviso. A normalização ficou em
  `server/lib/database-url.mjs`, compartilhada entre o runtime e os scripts de linha de
  comando (que também conectam direto e sofreriam com o mesmo aviso).
- **Runner de migrações (`npm run db:migrate`):** aplica `db/migrations/*.sql` em ordem,
  dentro de transação, registrando versão e SHA-256 em `schema_migrations`. É idempotente,
  tem `--dry-run`, `--status` e `--force`, e **detecta drift** (uma migração já aplicada
  cujo arquivo foi editado) em vez de alterar o schema silenciosamente.
- **Seed (`npm run db:seed`):** carrega no Postgres a mesma base de demonstração que o
  front usa em modo mock (`src/mocks/data/*`) — militantes, publicações, comentários,
  eventos e histórico de engajamento. O seed é idempotente (`upsert`).
- **`DATABASE_URL_DIRECT`:** conexão Postgres direta, usada por migrações e seed — o
  PgBouncer em modo transação (endpoint com *pooling*) não garante sessão contínua.
- **Testes:** `server/lib/db.test.ts` (normalização da URI, configuração do pool, health
  check com timeout, transação com *rollback*) e `tests/migrate-runner.test.ts` (leitura,
  checksum, idempotência e detecção de drift).

### Mudado

- **Node 26 no CI e em produção:** o CI passa a usar Node **26** (o LTS atual) e
  `engines.node` passa a ser `26.x` — que é o mecanismo **documentado** pela Vercel para fixar
  a versão do build e da função. Antes, `engines.node` era `>=22.12.0`: um intervalo, que a
  Vercel resolve para "a versão mais recente disponível" (26 na época), enquanto o CI validava
  em Node 22 — **produção ≠ CI**, e o runtime passaria a derivar sozinho quando a Vercel
  publicasse a próxima major. Com `26.x` nos dois lados (CI e `engines.node`), build, CI e
  produção ficam alinhados e a versão não muda mais em silêncio.
  - O pin via `vercel.json` → `functions["api/**"].runtime` foi **descartado**: o formato é
    documentado para runtimes de comunidade (ex.: `vercel-php@0.5.2`) e o *preview* da Vercel
    passou a falhar com essa configuração. `engines.node` é o caminho suportado.
- **`GET /api/health` verifica o banco:** quando `DATABASE_URL` está configurada, o endpoint
  executa um `select 1` (com limite de **10 s**, igual ao `connectionTimeoutMillis` do pool)
  e responde `503` se o banco estiver inacessível — passa a servir como *readiness probe* da
  API. Sem `DATABASE_URL`, segue respondendo `200` com `database: "not_configured"` (ambiente
  local e testes). O limite era de 3 s, o que dava **falso negativo no cold start**: o
  handshake TLS e a ativação do *pooler* do Neon levavam mais que isso e a primeira
  requisição de uma instância nova respondia `503` "timeout" com o banco saudável.
- **Logomarca e ícones do app:** a marca passa a ser o ícone `flag-fill` do
  [Bootstrap Icons](https://github.com/twbs/icons) (MIT), no lugar da estrela desenhada por
  código. A fonte da marca fica versionada em `assets/logo/flag-fill.svg`, com atribuição e
  licença no próprio arquivo, e `npm run icons` rasteriza o SVG para os PNGs do PWA
  (`favicon`, `icon-192`, `icon-512`, `maskable-192`, `maskable-512` e `apple-touch-icon`).
  Para isso, `scripts/lib/svg-path.mjs` implementa o *parsing* do atributo `d` (comandos
  relativos, curvas e arcos elípticos), o achatamento das curvas e o preenchimento por
  *scanline* com antialiasing — apenas com módulos nativos do Node, **sem** `sharp`, `canvas`
  ou `resvg`. O caminho de atualização de dependências do Dependabot não altera a marca:
  o path é versionado no repositório.
- **E-mail de contato no apex:** o endereço publicado pelo app (política de privacidade e
  `appConfig.supportEmail`) passa de `contato@militancia.lulafreire.com.br` para
  **`contato@lulafreire.com.br`**. O endereço antigo **nunca recebeu e-mail**: o subdomínio
  `militancia` é um `CNAME` para a Vercel e, pela RFC 1912 §2.5, um `CNAME` não pode
  coexistir com `MX`. O mesmo endereço é o remetente do Resend (`EMAIL_FROM`) e o domínio
  `lulafreire.com.br` foi **verificado no Resend** em 03/12/2026, com região de envio
  `sa-east-1` (São Paulo) — o envio transacional está liberado. O `README` documenta os
  registros DNS de envio (DKIM, SPF e *Return-Path* no subdomínio `send`) e o `MX` de
  **entrada** que o apex ainda precisa para receber.
- **Região da API:** a função serverless passa a executar em `gru1` (São Paulo), declarado em
  `vercel.json`. Por padrão a Vercel executa em `iad1` (Washington, D.C.), o que faria cada
  consulta ao banco atravessar o oceano. Com a função e o Neon em São Paulo
  (`aws-sa-east-1`), não há travessia internacional por consulta e os dados residem no
  Brasil. O front estático continua servido pela CDN global — a escolha afeta apenas a API.

### Corrigido

- **`localStorage` no ambiente de teste:** o Node 26 expõe `localStorage`/`sessionStorage`
  globais (Web Storage nativa) e, sem `--localstorage-file`, eles devolvem `undefined` — como
  já existem no ambiente, **sombreiam** o `Storage` do jsdom. O `persist` do zustand perdia o
  storage e quebrava com `Cannot read properties of undefined (reading 'setItem')`,
  derrubando **209 testes** de uma vez. `src/test/setup.ts` passa a instalar uma implementação
  em memória da API Web Storage (igual em qualquer versão do Node, sem depender do storage do
  ambiente), e `src/test/setup.test.ts` trava o contrato (o ambiente de teste precisa entregar
  um storage funcional).
- **ADR 0001:** o id da região do Neon estava como `sao-east`; o correto é `aws-sa-east-1`
  (São Paulo). O ADR passa a registrar também o alinhamento de região e o fato de que a
  região do Neon é **fixada na criação do projeto** e não pode ser alterada depois.

## [0.3.0] - 2026-12-02

Release de **fundação do backend**: a API passa a existir como código, publicada na Vercel no
mesmo domínio do front, com o schema do Postgres pronto. As regras de negócio ainda não —
as operações do contrato respondem `501` até a sprint que as implementa.

### Adicionado

- **Esqueleto da API (Trilha B, B0):** a API passa a existir como código. Uma **única função
  serverless** (`api/index.ts`, export `fetch` da Web Platform) atende o contrato inteiro por
  roteamento interno — o plano Hobby da Vercel limita a 12 funções por deploy e o contrato tem
  41 caminhos. Os módulos compartilhados ficam em `server/` (fora de `api/`, conforme a
  documentação da Vercel): `server/app.ts` (handler), `server/lib/` (tipos, respostas, roteador,
  ambiente, logger) e `server/routes/` (tabela de rotas + health check).
- **Roteamento interno completo:** as 50 operações do contrato OpenAPI estão registradas com o
  `operationId` correspondente. Operações ainda não implementadas respondem `501` com o
  `operationId`, o que torna o progresso visível e testável a cada sprint.
- **`GET /api/health`:** endpoint operacional (fora do contrato) que informa versão da API,
  ambiente e se o banco está configurado.
- **Testes do servidor:** `router`, `http`, `env`, `logger`, handler e um teste de contrato que
  garante a correspondência **1:1** entre `openapi/openapi.json` e a tabela de rotas — nenhuma
  operação sem rota e nenhuma rota sem operação.
- **Variáveis de ambiente do servidor** com validação por Zod (`DATABASE_URL`, `RESEND_API_KEY`,
  `SESSION_SECRET`, `EMAIL_FROM`, `LOG_LEVEL`): `DATABASE_URL` e `SESSION_SECRET` são obrigatórias
  em produção. Documentadas no novo `.env.example`.
- **Schema inicial do Postgres** em `db/migrations/001_init.sql`: 19 tabelas + `schema_migrations`,
  índices, *constraints* e *triggers* de `updated_at`, com rollback comentado na ordem inversa.
  O schema foi revisado contra o contrato OpenAPI e a LGPD: coordenadas opcionais (quem não
  tem endereço fica sem localização no mapa), `address_label` e consentimento do cadastro,
  anonimização em vez de exclusão para conteúdo publicado, comentários, denúncias e
  RSVP público, snapshots dos identificadores exigidos pelo contrato, rotação de refresh
  token com família, CHECKs de coerência e política de retenção documentada.
- **`operationId` em todas as 50 operações** de `openapi/openapi.json`, permitindo gerar
  clientes e testes a partir do contrato.
- **Governança do repositório:** `SECURITY.md` (canal privado de reporte de vulnerabilidades —
  GitHub Private Vulnerability Reporting habilitado no repositório), `CONTRIBUTING.md`
  (ambiente, fluxo de PR, convenções e verificações), `.github/PULL_REQUEST_TEMPLATE.md`,
  templates de issue (`bug`, `funcionalidade` e links) e `.github/CODEOWNERS`.
- **ADRs** em `docs/adr/`: 0001 backend na Vercel com Postgres gerenciado (Neon) e e-mail
  transacional (Resend), 0002 domínio canônico `militancia.lulafreire.com.br`, 0003 publicação
  sem Docker e 0004 API no mesmo domínio (same-origin).

### Alterado

- `PENDENCIAS.md` — roadmap reescrito como **mapa de 4 trilhas** (A go-live, B backend P0,
  C operação, D governança), com responsáveis, critérios de saída e dependências. A Trilha B
  ganhou o item **B0 (esqueleto da API)**, concluído.
- **Trilha A (go-live) — diagnóstico e ajustes na Vercel:** o domínio canônico
  `militancia.lulafreire.com.br` foi adicionado ao projeto, as variáveis `VITE_*` foram
  configuradas por ambiente e o runtime do projeto foi fixado em Node 22.x (igual ao CI). O
  `PENDENCIAS.md` e o `README.md` registram o diagnóstico, a URL real do projeto
  (`militancia-kappa.vercel.app` — o nome `militancia` já estava ocupado por outra conta) e os
  registros DNS que faltam no provedor atual do apex.
- **Topologia da API:** a API responde no **mesmo domínio** do front, sob o prefixo `/api`
  (ADR 0004). Isso dispensa CORS e permite cookie de sessão `httpOnly` + `SameSite=Lax` +
  `Secure`.
- `vercel.json` — a API ganhou um rewrite (`/api/:path*` → `/api`) **antes** do rewrite da SPA;
  sem ele, `/api/members` cairia no catch-all da SPA e devolveria `index.html`.
- **Front:** `VITE_API_BASE_URL` aceita agora um caminho relativo (`/api`) além de URL absoluta,
  que é o formato usado em produção.
- **TypeScript:** novo projeto `tsconfig.server.json` (referenciado por `tsconfig.json`) com
  `types: ["node"]`, para typecheckar `server/` e `api/` sem as libs do navegador. O
  `tsconfig.json` raiz passa a declarar `compilerOptions` explícitos (`strict`, `module` e
  `moduleResolution: NodeNext`) porque a Vercel compila as funções com essas opções — sem
  elas, os imports relativos sem extensão `.js` derrubam a lambda no deploy.
- **Importações da API:** todos os imports relativos de `server/`, `api/` e `tests/` passam a
  usar a extensão `.js` exigida pelo ESM (`NodeNext`), e `api/` passou a conter **apenas** o
  entry point — a Vercel transforma todo arquivo em `api/` numa função serverless, e um
  arquivo de teste ali gerava uma segunda lambda sem handler.
- **ESLint e Vitest:** `server/**` e `api/**` entram no typecheck, no lint (globals de Node) e
  na cobertura; os testes do servidor rodam no ambiente `node` via
  `// @vitest-environment node`.
- `README.md` — nova seção "API (backend)", tabela de variáveis do servidor e `.env.example`.

## [0.2.1] - 2026-11-29

### Adicionado

- Seção "Repositório e releases" no `README.md` com o link do repositório, da release vigente e do
  fluxo de trabalho adotado (branch + PR + CI verde em `main`).

### Alterado

- **Domínio canônico:** adotado `https://militancia.lulafreire.com.br` (subdomínio de
  `lulafreire.com.br`) no lugar do placeholder `militancia.example.org`. O valor é o padrão em
  `vite.config.ts`, `src/core/config/appConfig.ts` (URL canônica e e-mail de contato),
  `src/core/services/calendar.service.ts` (UID dos eventos .ics), `scripts/prepare-deploy.mjs`,
  `openapi/openapi.json`, `public/robots.txt` e `public/sitemap.xml`.
- **Node 22 LTS:** o CI passa a usar Node 22 e o `engines.node` exige `>=22.12.0`. A versão 20 do
  Node chegou ao fim da vida em abril de 2026 e o `@axe-core/playwright` 4.14 já exige Node 22.12+.
- `@axe-core/playwright` 4.13.0 → 4.14.1, com o `axe-core` 4.14.1 resolvido no nível superior (a
  versão 4.13.x ficava aninhada e não era usada pela auditoria de acessibilidade).
- `vercel.json` passa a declarar `installCommand`, `buildCommand` e `outputDirectory` explicitamente,
  para que a publicação não dependa da detecção automática do framework.
- `.github/dependabot.yml` ignora saltos de major incompatíveis (`@mui/icons-material` 9,
  `@testing-library/jest-dom` 8 e `eslint-plugin-react-hooks` 7), com a justificativa registrada no
  arquivo.
- Dependências atualizadas pelo Dependabot: `supercluster` 8.0.1 → 9.1.0, `globals` 16.5.0 → 17.14.0,
  `maplibre-gl` 6.15.0 → 6.19.0, `@sentry/browser` 10.17.0 → 10.78.0,
  `@tanstack/react-query` 5.90.2 → 5.108.4, `i18next` 26.3.4 → 26.7.2,
  `eslint-plugin-react-refresh` 0.4.20 → 0.5.8, `actions/setup-node` v4 → v7 e
  `actions/checkout` v4 → v7.
- **Política de dependências:** o Dependabot passa a abrir PRs automáticos apenas para *minor* e
  *patch*; as *majors* ficam bloqueadas e são avaliadas manualmente (as majors em circulation
  quebram o `npm ci` por conflito de peers ou exigem migração de código).
- Suíte com **772 testes** em 99 arquivos; cobertura **91,10% statements / 80,54% branches /
  91,03% functions / 92,68% lines** (gate de 70%).
- Bundle inicial em **220,2 kB gzip** (688,6 kB raw), dentro do orçamento de 230 kB.

### Corrigido

- **Acessibilidade — "Label in Name" (WCAG 2.5.3):** a regra `label-content-name-mismatch`, nova no
  axe-core 4.14, reprovava o E2E de acessibilidade porque o texto visível dos controles não estava
  no nome acessível. Ajustes: o botão de perfil do cabeçalho inclui as iniciais visíveis do avatar
  no `aria-label`, os botões de curtir/comentar incluem a contagem, e as iniciais do `InitialsAvatar`
  passaram a ser decorativas (`aria-hidden`) — a foto continua exposta com o nome da pessoa.
- **Ids duplicados nos mocks:** `createPost`, `createComment`, `createEvent`, `register` e o
  token público de RSVP usavam apenas `Date.now()`, que colide quando dois registros nascem no
  mesmo milissegundo (frequente em CI). Agora há uma sequência monotônica, e um teste de regressão
  trava o relógio para garantir ids únicos — sem isso, uma denúncia podia incrementar a publicação
  errada e derrubar a suíte.

## [0.2.0] - 2026-11-28

### Adicionado

- **Feed completo (P1-01):** paginação incremental com `useInfiniteQuery`, edição, exclusão e
  denúncia de publicações, busca textual e atualização otimista de curtidas e comentários.
- **Gestão de eventos (P1-02):** CRUD de eventos no painel admin, filtros por período/cidade e
  busca, lista de inscritos com exportação CSV, adicionar ao calendário (`.ics`), QR code de
  check-in e exibição de `endsAt`/local.
- **Painel administrativo operacional (P1-03):** gestão de papéis, moderação de conteúdo, CRUD de
  eventos, métricas com filtro de período e registro de auditoria.
- **Perfil e direitos LGPD (P1-04):** upload/remoção de avatar, troca de senha, exportação dos
  próprios dados, exclusão de conta, preferências de push e atalho de precisão do mapa.
- **Diretório escalável (P1-05):** página pública do militante, paginação, busca/filtros no
  servidor e facetas de cidades.
- **Mapa em escala (P1-06):** busca textual filtrando marcadores, link do popup para o perfil e
  feedback de falha de geolocalização.
- **Fluxos de autenticação (P1-07):** cadastro, recuperação/redefinição de senha e verificação de
  e-mail (o envio de e-mail depende do backend).
- **SEO (P1-08):** `robots.txt` e `sitemap.xml` gerados no build a partir de `VITE_SITE_URL`,
  Open Graph/Twitter por evento público e rotas indexáveis centralizadas.
- **PWA avançado (P1-09):** prompt de "nova versão disponível", fila de mutações offline com
  sincronização ao voltar a rede, handler de clique em push e fallback offline dedicado.
- **Internacionalização (P1-10):** pacote `en` carregado sob demanda, seletor de idioma
  persistido e remoção de textos fixos nas telas.
- **Observabilidade e DevOps (P1-11):** Sentry sob demanda, Web Vitals,
  `scripts/prepare-deploy.mjs`, configs de publicação para Vercel/Firebase/Netlify,
  `deploy/nginx.conf` (servidor próprio), `CHANGELOG.md` e `LICENSE`.
- Contrato OpenAPI elevado para `1.1.0`, cobrindo todos os endpoints usados pelo front, com teste
  de contrato que impede divergência.

### Alterado

- **Camada HTTP reescrita sobre `fetch` nativo:** `apiClient` mantém a mesma superfície
  (`get`/`post`/`put`/`patch`/`delete`/`request`, resposta `{ data }`), mas o axios foi removido do
  bundle inicial. Erros passam por `HttpError` (`src/core/services/httpError.ts`) e a requisição
  por `src/core/services/httpFetch.ts` (timeout, `credentials: 'include'`, query string, body JSON).
- **Bundle inicial:** 238,3 kB gzip → **217,9 kB gzip** (limite de 230 kB), com o orçamento
  validado no CI.
- `POST /posts` e `GET /events` passaram a devolver envelope paginado no contrato OpenAPI.
- Banco de mocks carregado sob demanda (`import()` dinâmico) e pacote de tradução `en` separado
  do `pt-BR` inicial.
- **Suíte de testes:** 267 → **771 testes** em 99 arquivos, com cobertura em
  **91,10% statements / 80,51% branches / 91,02% functions / 92,67% lines** (gate de 70%).
- Publicação documentada na **Vercel** (provedor adotado): variáveis de ambiente, `VITE_SITE_URL`
  e checklist de importação do repositório.
- Deploy sem Docker: `Dockerfile`, `docker-compose.yml` e o proxy de API foram removidos; o
  `deploy/nginx.conf` agora serve como referência para servidor próprio.

### Corrigido

- Sessões persistidas que não eram revalidadas ao abrir o app.
- Check-in aceito sem RSVP confirmado.
- No-show aplicado fora da janela do evento.
- Vazamento da coordenada exata quando a cidade/estado do militante era desconhecido.
- Textos fixos remanescentes em telas de admin, perfil, diretório, eventos e mapa.
- Placeholders de tradução com chave simples (`{email}`) que não eram interpolados pelo i18next
  (passaram a usar `{{email}}`/`{{name}}`/`{{event}}`).

### Removido

- Dependência `axios` (substituída pela API `fetch` nativa).
- Artefatos de container (`Dockerfile`, `docker-compose.yml`, `.dockerignore` e o proxy nginx de
  API): o projeto publica em hospedagem estática (Vercel) ou servidor próprio.

## [0.1.0] - 2026-11-22

- Primeira versão do MVP demonstrável: feed, eventos, diretório, mapa, onboarding, perfil,
  painel administrativo, PWA, i18n pt-BR, mocks em memória e contrato OpenAPI publicado.
