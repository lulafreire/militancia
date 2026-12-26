# Changelog

Todas as mudanças relevantes deste projeto são registradas neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o
versionamento segue [SemVer](https://semver.org/lang/pt-BR/).

A partir da C4, as novas versões são geradas pelo **release-please**: PRs `feat`/`fix`
mesclados em `main` alimentam automaticamente o próximo release (PR de release com
CHANGELOG + version do `package.json`; ao mesclar, tag e GitHub Release).

## [0.6.0](https://github.com/lulafreire/militancia/compare/v0.5.2...v0.6.0) (2026-12-26)


### Adicionado

* **feed,events:** C7 — fila offline nas mutacoes (publicar, editar, comentar, RSVP) ([#96](https://github.com/lulafreire/militancia/issues/96)) ([96370a6](https://github.com/lulafreire/militancia/commit/96370a662cac5b3dc19fc084a7c7e32df2074755))
* **ui,api,db:** preparativos do piloto — marca neutra, geocodificação, limpeza do banco, links clicáveis e versão no loginFeat/preparacao piloto ([#100](https://github.com/lulafreire/militancia/issues/100)) ([e80ce38](https://github.com/lulafreire/militancia/commit/e80ce387f04620805eec4f657746078db5168c68))
* **ui,api:** busca por palavra-chave no feed (contrato v1.6.0) ([#102](https://github.com/lulafreire/militancia/issues/102)) ([5a7ae32](https://github.com/lulafreire/militancia/commit/5a7ae328208bc843909e6f2d03bc7298f262e6de))
* **ui,api:** E4 níveis de engajamento visíveis só para admin + E5 estorno de pontuação na exclusão ([#85](https://github.com/lulafreire/militancia/issues/85)) ([dccc329](https://github.com/lulafreire/militancia/commit/dccc3294bfffd6cdb1e56a05f14c89f4785ca5d0))
* **ui,api:** E6 — mascaramento 'district' no ponto real + geocodificação reversa no onboarding ([#87](https://github.com/lulafreire/militancia/issues/87)) ([8f4d53e](https://github.com/lulafreire/militancia/commit/8f4d53edcefd07cfb703b57db75781636fe31a47))
* **ui,api:** F1 — redes sociais no perfil (Instagram, Facebook, X, LinkedIn) ([#91](https://github.com/lulafreire/militancia/issues/91)) ([319e744](https://github.com/lulafreire/militancia/commit/319e74459285ef6d86361fb9b684fa0c5e6f4692))
* **ui,api:** F2 — areas de interesse com notificacao de eventos (contrato v1.2.0) ([#93](https://github.com/lulafreire/militancia/issues/93)) ([21d9c97](https://github.com/lulafreire/militancia/commit/21d9c97401d0a95f50102909852a2092563791d3))
* **ui,api:** F3 — interacoes do admin com militantes (contrato v1.3.0) ([#94](https://github.com/lulafreire/militancia/issues/94)) ([54aeed2](https://github.com/lulafreire/militancia/commit/54aeed2ae4db034cdaa6ef694e24e165d53a61ba))
* **ui,api:** F4 — chat assincrono militante ↔ secretaria (contrato v1.4.0) ([#95](https://github.com/lulafreire/militancia/issues/95)) ([eb0da23](https://github.com/lulafreire/militancia/commit/eb0da2372c443e894728f63044bc8487e49776b1))
* **ui,api:** F5 — área de notificações da plataforma (a base da Trilha F) ([#90](https://github.com/lulafreire/militancia/issues/90)) ([d2beff9](https://github.com/lulafreire/militancia/commit/d2beff91d7c143290bc6f018af02172815121a59))
* **ui,api:** papel dirigente — renomeia coordenador (contrato v1.7.0) ([#104](https://github.com/lulafreire/militancia/issues/104)) ([7ba8468](https://github.com/lulafreire/militancia/commit/7ba8468a4d0e8b2740acab4cded7f46d1d5620a0))
* **ui,api:** portoes de permissao — mapa e perfil completo restritos a dirigente/admin (contrato v1.8.0) ([#105](https://github.com/lulafreire/militancia/issues/105)) ([29a1abd](https://github.com/lulafreire/militancia/commit/29a1abd6218383455c54eadfe561cfeb0f64170c))
* **ui:** E7 remove a simulação de 500 pontos do mapa + E8 rebranding para Partido Comunista do Brasil ([#86](https://github.com/lulafreire/militancia/issues/86)) ([39f58a5](https://github.com/lulafreire/militancia/commit/39f58a575b3b3347fd92c9caf3732fd05181e0dd))
* **ui:** F1 — campos por conta com prefixo + icones no perfil de terceiros ([#92](https://github.com/lulafreire/militancia/issues/92)) ([120c1a1](https://github.com/lulafreire/militancia/commit/120c1a1b430d3897c03134decf9e5d452f154224))
* **ui:** LoginPage exibe o ambiente em execução (API real vs demonstração) ([#81](https://github.com/lulafreire/militancia/issues/81)) ([4e334dc](https://github.com/lulafreire/militancia/commit/4e334dc2cf425507728937d982172722974627cb))
* **ui:** Trilha E — E1 prompt de atualização global + E2/E9/E3 no feed ([#84](https://github.com/lulafreire/militancia/issues/84)) ([f581dee](https://github.com/lulafreire/militancia/commit/f581deec607d225b2acdc985417bdba0c2c1ed30))


### Corrigido

* **build:** produção usa a API real (.env.production versionado) ([#79](https://github.com/lulafreire/militancia/issues/79)) ([4ae34aa](https://github.com/lulafreire/militancia/commit/4ae34aaf20c13262d3f366201ad91aece46f52fe))
* **chat:** ORDER BY com alias dentro de expressao quebrava a listagem (500) ([#98](https://github.com/lulafreire/militancia/issues/98)) ([6f5882c](https://github.com/lulafreire/militancia/commit/6f5882c69ec68169154d87a42b27ea832ed41e93))
* **chat:** previa da caixa de entrada, push nos dois sentidos e menu 'Fale conosco' ([#99](https://github.com/lulafreire/militancia/issues/99)) ([d156ca6](https://github.com/lulafreire/militancia/commit/d156ca64e85cd27c1d005f1e6e4628999c039b4a))
* **pwa:** atualizacao automatica silenciosa (fim do loop) + captura global do beforeinstallprompt ([#97](https://github.com/lulafreire/militancia/issues/97)) ([dd163e8](https://github.com/lulafreire/militancia/commit/dd163e886527ae7c2ca99b4d6f2be539ccbe6bc4))
* **ui,api:** busca no feed — SQL valido no Postgres + busca acima do quadro de publicacao ([#103](https://github.com/lulafreire/militancia/issues/103)) ([0051d31](https://github.com/lulafreire/militancia/commit/0051d31ef7c857e942c0871961b48b79da8c6c52))
* **ui:** aviso de demonstração e atalhos mock só no modo mock (LoginPage) ([#80](https://github.com/lulafreire/militancia/issues/80)) ([224d132](https://github.com/lulafreire/militancia/commit/224d1328e279db17cd53fa5f2b418ac5297263d7))


### Documentação

* acesso, e-mail e push provados em produção pelo titular (histórico) ([#82](https://github.com/lulafreire/militancia/issues/82)) ([e1323f5](https://github.com/lulafreire/militancia/commit/e1323f56eeff5be460004aa72ad6fbbe27ad967e))
* próxima sprint C7 (fila offline) e Trilha C encerrada no backlog ([#72](https://github.com/lulafreire/militancia/issues/72)) ([a3541f0](https://github.com/lulafreire/militancia/commit/a3541f0ca6175f34e48d0455e11bb5978ea646e1))
* Trilha E — ajustes do produto com prioridade máxima (E1–E9, antes da C7) ([#83](https://github.com/lulafreire/militancia/issues/83)) ([4a2cdfd](https://github.com/lulafreire/militancia/commit/4a2cdfdbec49b9bbec7703417ebe2141c7171e73))
* Trilha E entregue (E1–E9) no histórico e backlog ([#88](https://github.com/lulafreire/militancia/issues/88)) ([b19f6d9](https://github.com/lulafreire/militancia/commit/b19f6d90d949b93c527116707363a1b2b959a9e2))
* Trilha F — engajamento e comunicação (F1–F5, prioridade máxima) ([#89](https://github.com/lulafreire/militancia/issues/89)) ([492b586](https://github.com/lulafreire/militancia/commit/492b58684149728e5bbe87a7fd0f500b86d0e8e9))

## [0.5.2](https://github.com/lulafreire/militancia/compare/v0.5.1...v0.5.2) (2026-12-08)


### Documentação

* C4 provada em produção (v0.5.0/v0.5.1) e fix do POST /events (histórico) ([#69](https://github.com/lulafreire/militancia/issues/69)) ([3def8f2](https://github.com/lulafreire/militancia/commit/3def8f215ba79e65302a3d9552b40e2e37f02243))


### Testes

* **e2e:** C5 — E2E com injeção de falhas contra a API real (Playwright) ([#71](https://github.com/lulafreire/militancia/issues/71)) ([e18f7d4](https://github.com/lulafreire/militancia/commit/e18f7d41c718158736b90d1f7500018b4f2e6639))

## [0.5.1](https://github.com/lulafreire/militancia/compare/v0.5.0...v0.5.1) (2026-12-08)


### Corrigido

* **api:** POST /events devolve o Event completo do contrato (waitlistCount/hasWaitlist) ([#67](https://github.com/lulafreire/militancia/issues/67)) ([3f8eba2](https://github.com/lulafreire/militancia/commit/3f8eba2bbea9b5dc8b5c698c1beb08fc96d9f741))

## [0.5.0](https://github.com/lulafreire/militancia/compare/v0.4.0...v0.5.0) (2026-12-08)


### Adicionado

* **api,ui:** C2.3 — fila de espera FIFO no RSVP (contrato + servidor + front) ([#62](https://github.com/lulafreire/militancia/issues/62)) ([bece0db](https://github.com/lulafreire/militancia/commit/bece0dbbc06215eb473f1f52c1a8712a3151c892))
* **api:** autorização por papel e trilha de auditoria no servidor (sprint B6) ([#46](https://github.com/lulafreire/militancia/issues/46)) ([6bd134b](https://github.com/lulafreire/militancia/commit/6bd134bcfe1d7d848f4aa59f222aee569aa1ca73))
* **api:** B7.2 — leitura P0 (diretório, feed e eventos) ([#48](https://github.com/lulafreire/militancia/issues/48)) ([6820546](https://github.com/lulafreire/militancia/commit/6820546a68c31e27643321ff1909f918593365d1))
* **api:** B7.3 — escrita P0 (posts e eventos) ([#49](https://github.com/lulafreire/militancia/issues/49)) ([#49](https://github.com/lulafreire/militancia/issues/49)) ([a7a14bf](https://github.com/lulafreire/militancia/commit/a7a14bfa51f8d86e6af1b76514641bc4b969f827))
* **api:** B7.4 — perfil e LGPD (avatar, senha, export, push, exclusao) ([#50](https://github.com/lulafreire/militancia/issues/50)) ([def53b1](https://github.com/lulafreire/militancia/commit/def53b12106b36dc5653456ae9e5869628285563))
* **api:** B7.5 — RSVP público (sem login) ([#52](https://github.com/lulafreire/militancia/issues/52)) ([17258ea](https://github.com/lulafreire/militancia/commit/17258ea3d3c6f8204819cbb4d404ff8fddcb9f7f))
* **api:** C1 — upload real de mídia com persistência (POST /media + GET /media/:id) ([#56](https://github.com/lulafreire/militancia/issues/56)) ([20e5822](https://github.com/lulafreire/militancia/commit/20e58223c5881fe6a626c90d0268794202b84fc4))
* **api:** C2.2 — confirmação de RSVP por e-mail (Resend REST, no-op sem chave) ([#61](https://github.com/lulafreire/militancia/issues/61)) ([2a3d337](https://github.com/lulafreire/militancia/commit/2a3d337f9c57d2b8864fa4cc92e3486357c8091c))
* **api:** C3.1 — registro de assinaturas Web Push (POST/DELETE /push/subscriptions) ([#57](https://github.com/lulafreire/militancia/issues/57)) ([630e466](https://github.com/lulafreire/militancia/commit/630e4662a0ebab4180be965ed7b6e97ab927d8f4))
* **api:** C3.2 — envio Web Push assinado (VAPID) com gatilho de comentário ([#58](https://github.com/lulafreire/militancia/issues/58)) ([4d50088](https://github.com/lulafreire/militancia/commit/4d5008886705393a998e5d2b7934825999fe8efa))
* **api:** C6 — proxy de geocodificação com cache compartilhado e rate limit (Nominatim) ([#59](https://github.com/lulafreire/militancia/issues/59)) ([bc3b32a](https://github.com/lulafreire/militancia/commit/bc3b32af45cd4a06174e4a6edaaf56e3456fed66))
* **api:** regras de negócio no servidor — engajamento, RSVP, check-in, mapa ([71d31fd](https://github.com/lulafreire/militancia/commit/71d31fd48ccf09c5026523b8c9df8970681ad231))
* **api:** sobe a API no dev server e habilita login nas contas demo ([#47](https://github.com/lulafreire/militancia/issues/47)) ([ba57192](https://github.com/lulafreire/militancia/commit/ba57192bf06f744f1ff6235ff0341203ba360a7f))
* **auth:** recuperação de senha, confirmação de e-mail e rate limit (sprint B5) ([2910d72](https://github.com/lulafreire/militancia/commit/2910d72fb2c202b827445e7f57da1cfe6f7f9313))
* **auth:** sessão real — login, refresh, logout, me, registro ([2910d72](https://github.com/lulafreire/militancia/commit/2910d72fb2c202b827445e7f57da1cfe6f7f9313))
* **auth:** sessão real — login, refresh, logout, me, registro ([71d31fd](https://github.com/lulafreire/militancia/commit/71d31fd48ccf09c5026523b8c9df8970681ad231))
* **auth:** sessão real — login, refresh, logout, me, registro ([0aca21f](https://github.com/lulafreire/militancia/commit/0aca21f5bffc03629e4c0229a04929e67f09985c))
* **auth:** sessão real — login, refresh, logout, me, registro ([0aca21f](https://github.com/lulafreire/militancia/commit/0aca21f5bffc03629e4c0229a04929e67f09985c))
* **ops:** C4 — x-request-id + memberId nos logs, runbook e release-please ([#65](https://github.com/lulafreire/militancia/issues/65)) ([7d4cd94](https://github.com/lulafreire/militancia/commit/7d4cd94192d16fb309e9fc4d0c4b3313d8bea3b4))


### Corrigido

* **api:** C2.1 — capacidade do RSVP de membros atômica (transação + SELECT FOR UPDATE) ([#60](https://github.com/lulafreire/militancia/issues/60)) ([2a3e787](https://github.com/lulafreire/militancia/commit/2a3e7879acb6db2d6d12e11252b2f50980b6f28b))
* **api:** contagem de capacidade do RSVP de membros inclui RSVPs públicos ([#63](https://github.com/lulafreire/militancia/issues/63)) ([f49537e](https://github.com/lulafreire/militancia/commit/f49537e09bdea9da67539440abe5f79aaea7e09a))
* **api:** GET /auth/me devolve Member (contrato) em vez de Session ([#55](https://github.com/lulafreire/militancia/issues/55)) ([4b61429](https://github.com/lulafreire/militancia/commit/4b61429246f9c0e53eb1d62cb52a1e6e6c30f005))
* **api:** mensagem do servidor no HttpError, city vazia aceita e Event no RSVP/check-in ([#53](https://github.com/lulafreire/militancia/issues/53)) ([2992091](https://github.com/lulafreire/militancia/commit/29920910a92e7157a258bf1bd6e32b3693a4b4e0))
* **api:** omite opcionais nulos do Member (contrato e zod do front) ([#51](https://github.com/lulafreire/militancia/issues/51)) ([a840b44](https://github.com/lulafreire/militancia/commit/a840b449bd13e881f5110992730294739ba10557))


### Documentação

* **email:** fecha o MX de entrada do apex no Forward Email ([51cc040](https://github.com/lulafreire/militancia/commit/51cc0402f80f1315742fbf3886d7da492cad0a88))
* **email:** fecha o MX de entrada do apex no Forward Email ([51cc040](https://github.com/lulafreire/militancia/commit/51cc0402f80f1315742fbf3886d7da492cad0a88))
* histórico da validação em produção da C2 e do fix de contagem ([#64](https://github.com/lulafreire/militancia/issues/64)) ([418c8bb](https://github.com/lulafreire/militancia/commit/418c8bbf543646ffe0f6221569a13cb36d90d25a))


### Testes

* **integracao:** B7.6 — suíte front ↔ API real (opt-in por DATABASE_URL) ([#54](https://github.com/lulafreire/militancia/issues/54)) ([5961a65](https://github.com/lulafreire/militancia/commit/5961a655c99559d72ac69dc699fffce32ba1c2ec))


### Diversos

* **deps-dev:** bump @playwright/test from 1.65.1 to 1.65.2 ([#45](https://github.com/lulafreire/militancia/issues/45)) ([20cc9cd](https://github.com/lulafreire/militancia/commit/20cc9cd9310b5d72b9a297bc6dc754d48dd48670))
* **deps-dev:** bump @testing-library/user-event ([#42](https://github.com/lulafreire/militancia/issues/42)) ([cb38a73](https://github.com/lulafreire/militancia/commit/cb38a73ec43ffddab576751389a2dbf7b6ca25e2))
* **deps-dev:** bump @types/node from 22.20.5 to 22.20.7 ([#43](https://github.com/lulafreire/militancia/issues/43)) ([5de1535](https://github.com/lulafreire/militancia/commit/5de15351365196966bc3fc336e4cd42a1df4554b))
* **deps-dev:** bump eslint-config-prettier from 10.1.8 to 10.1.9 ([#41](https://github.com/lulafreire/militancia/issues/41)) ([81d2a9d](https://github.com/lulafreire/militancia/commit/81d2a9df888191563823f1bd14ec8fad35c35873))
* **deps:** bump maplibre-gl from 6.19.0 to 6.20.0 ([#44](https://github.com/lulafreire/militancia/issues/44)) ([c884dcc](https://github.com/lulafreire/militancia/commit/c884dcca47ba3a2b2fca8e0ffe03f3bfca0a4db7))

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
