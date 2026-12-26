# Análise do Projeto e Backlog de Pendências

> Documento de referência para as próximas implementações do **Militância Conectada**.
> Consolida o diagnóstico do código, as lacunas encontradas e uma proposta de priorização.
>
> - **Última atualização:** 05/12/2026
> - **Baseline verificado:** build/lint/coverage/E2E aprovados; 1004 testes Vitest em 119
>   arquivos, 14 testes E2E em 2 arquivos e cobertura mínima de 70% verificada no CI
>   (90,55% statements / 80,04% branches / 91,81% functions / 92,04% lines).
> - **Escopo:** front-end React/Vite/PWA, mocks locais e integração prevista com API real.
>
> **Como usar:** marque os checkboxes conforme os itens forem concluídos, atualize a coluna
> **Status** e registre a data no histórico ao final do documento.

---

## 1. Resumo executivo

O projeto está em nível de **MVP front-end demonstrável e bem estruturado**. A arquitetura
feature-first, os schemas Zod, os serviços com branch `useMocks`, o PWA e o mapa com clustering
estão maduros. Todo o backlog de front-end P1/P2 foi implementado; o que falta é o **backend**:

1. **Backend real** — o contrato OpenAPI está publicado e versionado, mas os dados ainda vivem
   em memória e resetam ao recarregar; faltam servidor, banco, e-mail, push e moderação.
2. **Endurecimento de autenticação** — o front já trata `401`, renova a sessão e revalida ao
   abrir o app; falta o backend emitir cookie `httpOnly`, aplicar rate limiting e cadastro.
3. **Regras de engajamento no backend** — no mock, interações, teto diário e no-show já
   funcionam; falta aplicar as mesmas regras na API real.
4. **Privacidade do mapa no backend** — o frontend foi corrigido, mas o mascaramento continua
   sendo responsabilidade da API antes de expor coordenadas.
5. **Storage de mídia** — fotos e avatares ficam em memória/data URL no mock; falta o upload real
   (`POST /media`) com persistência.
6. **Observabilidade de servidor** — o front já envia erros e Web Vitals ao Sentry; faltam logs
   estruturados, dashboards e pipeline de publicação contínua.

**Conclusão:** o front-end está completo e demonstrável; o gargalo agora é a implementação do
servidor. A prioridade deve ser fechar os itens **P0** antes de ampliar funcionalidades.

**Decisões registradas (29/11/2026):** o backend será implementado como **funções serverless
na Vercel com Postgres gerenciado**, sem Docker
([`docs/adr/0001-backend-na-vercel-com-postgres.md`](./docs/adr/0001-backend-na-vercel-com-postgres.md)),
e o domínio canônico será **`https://militancia.lulafreire.com.br`**
([`docs/adr/0002-dominio-canonico-lulafreire.md`](./docs/adr/0002-dominio-canonico-lulafreire.md)).
O mapa de execução por trilhas está na **seção 6**.

---

## 2. Baseline verificado

| Verificação                 | Comando                 | Resultado                                                                |
| --------------------------- | ----------------------- | ------------------------------------------------------------------------ |
| Build de produção           | `npm run build`         | ✅ TypeScript + Vite + PWA; bundle inicial em 220,3 kB gzip              |
| Lint                        | `npm run lint`          | ✅ Sem erros, incluindo regras `jsx-a11y`                                |
| Testes unitários/componente | `npm test`              | ✅ 1004 testes em 119 arquivos, todos passando                        |
| Cobertura                   | `npm run test:coverage` | ✅ 90,55% statements / 80,04% branches / 91,81% functions / 92,04% lines |
| Orçamento de bundle         | `npm run check:bundle`  | ✅ 220,3 kB gzip (limite de 230 kB)                                      |
| E2E + acessibilidade        | `npm run test:e2e`      | ✅ 14 testes em 2 arquivos, usando Edge/Chromium                         |
| Auditoria de dependências   | `npm audit`             | ✅ 0 vulnerabilidades conhecidas                                         |
| Backend                     | —                       | ✅ API real em produção (Postgres/Neon); o front ainda usa mocks          |

Para rodar o E2E:

```bash
npx playwright install chromium
npm run test:e2e
```

No Windows, também é possível usar o Edge instalado com
`$env:PLAYWRIGHT_CHANNEL='msedge'; npm run test:e2e`.

---

## 3. O que já está implementado

- Login com contas demo, sessão persistida, cadastro, recuperação de senha e proteção de rotas.
- Feed paginado com publicação, edição, exclusão, denúncia, curtidas, comentários e fotos
  (mock/UI; upload real pendente).
- Eventos com lista filtrada, detalhe, RSVP, check-in por QR code, lista de inscritos com CSV,
  `.ics` e link público de RSVP.
- Diretório paginado com busca/filtros, facetas de cidades e página pública do militante.
- Mapa com MapLibre, supercluster, filtros, geocodificação e precisão de localização.
- Onboarding com mapa compacto e escolha de privacidade.
- Perfil com avatar, troca de senha, exportação de dados, exclusão de conta, push e precisão
  do mapa.
- Painel admin operacional: papéis, moderação, CRUD de eventos, métricas por período e auditoria.
- PWA com manifest, ícones, Service Worker sob controle do usuário, fila offline, banner de
  instalação, prompt de atualização e página offline.
- Tema claro/escuro, i18n pt-BR/en com seletor de idioma e SEO (`robots.txt`, sitemap, Open Graph).
- Observabilidade com Sentry (sob demanda) e Web Vitals.
- CI com lint, auditoria de dependências, cobertura (70%), build, orçamento de bundle e E2E.
- Deploy configurado para Vercel (provedor adotado), Firebase Hosting, Netlify, servidor próprio
  com nginx e pacote de release (sem Docker).
- **API real** (`api/index.ts` + `server/`): 50 operações do contrato OpenAPI com tabela de rotas
  1:1 (as ainda não implementadas respondem `501`), validação de ambiente e *health check*.
- **Persistência** (`server/lib/db.ts`): pool Postgres, transações, migrações versionadas
  (`npm run db:migrate`) e *seed* (`npm run db:seed`), com schema de 19 tabelas aplicado no Neon
  de São Paulo e `GET /api/health` consultando o banco de verdade.
- **Autorização e auditoria no servidor** (`server/lib/authorization.ts`, `server/lib/audit.ts`):
  o papel é conferido no banco a cada requisição (`401` sem sessão válida, `403` com papel
  insuficiente) e as ações administrativas são gravadas em `audit_log` na mesma transação da
  alteração — as 8 operações de `/admin` já respondem no backend real.

---

## 4. Legenda

### Prioridade

| Sigla  | Significado                                                                       |
| ------ | --------------------------------------------------------------------------------- |
| **P0** | Bloqueador para produção, segurança, privacidade ou correção de regra de negócio. |
| **P1** | Funcionalidade de produto relevante para operação real.                           |
| **P2** | Qualidade, consistência, acessibilidade, performance e documentação.              |

### Status

| Ícone | Significado                       |
| ----- | --------------------------------- |
| ❌    | Não iniciado                      |
| 🟡    | Parcialmente implementado         |
| ✅    | Concluído                         |
| ⛔    | Bloqueado por dependência externa |

---

## 5. Backlog priorizado

## P0 — Bloqueadores para produção

### P0-01 — Backend e contrato de API

- **Status:** 🟠 Contrato e API publicados; uploads e push pendentes
- **Impacto:** o contrato da API está publicado e versionado (`openapi/openapi.json`), e um teste
  impede que o front e o contrato divirjam. O servidor já roda com banco persistente, sessão
  real e autorização por papel; faltam storage de mídia, Web Push e os testes de integração
  do front contra a API real.
- **Evidências:**
  - `openapi/openapi.json` — OpenAPI 3.1.0 (`info.version: 1.1.0`) com auth, membros, mapa,
    posts, eventos, RSVP público, admin e push.
  - `src/core/api/openapi.contract.test.ts` — varre o front e valida que todo endpoint usado
    existe no contrato, com parâmetros, segurança e schemas resolvidos.
  - `src/core/services/api.client.ts` — consome exatamente os endpoints do contrato.
  - `server/routes/contract.test.ts` — a tabela de rotas do servidor e o contrato OpenAPI
    correspondem 1:1 (50 operações).
- **O que foi feito:**
  - Contrato versionado com esquemas (`Member`, `Post`, `Event`, `PublicRsvp`, `Session`,
    `AdminSummary`, `EngagementEvent`), esquemas de segurança (`bearerAuth` + `refreshCookie`) e
    respostas de erro padronizadas (`{ message, code? }`).
  - Regras de backend documentadas no contrato: mascaramento do mapa, unicidade de e-mail no
    RSVP público, capacidade atômica, rate limit, check-in com RSVP e janela do evento.
- **O que falta (backend):**
  - Testes de integração do front contra a API real (`useMocks=false`).
  - Upload de imagens em storage real (`POST /media`) e envio de push (Trilha C).
- **Decisão de stack (29/11/2026):** API como **funções serverless na Vercel** + **Postgres
  gerenciado**, sem Docker — registrada em
  [`docs/adr/0001-backend-na-vercel-com-postgres.md`](./docs/adr/0001-backend-na-vercel-com-postgres.md).
  O provedor concreto do Postgres (Neon/Supabase) e do e-mail transacional ainda será escolhido,
  considerando residência de dados (LGPD), custo no plano gratuito e ease de exportação.
- **Critérios de aceite:**
  - [x] Contrato OpenAPI publicado e versionado.
  - [x] API rodando com autenticação real e banco persistente.
  - [ ] Todos os serviços do front com branch `useMocks=false` validados contra a API.
  - [ ] Testes de integração cobrindo os fluxos principais.

---

### P0-02 — Endurecimento de sessão e autenticação

- **Status:** 🟠 Front-end corrigido, backend pendente
- **Impacto:** no front, `401` encerra a sessão (com tentativa de refresh), a sessão é revalidada
  ao abrir o app e os erros de API são traduzidos centralmente. Emissão de refresh token/cookie
  httpOnly, rate limiting e cadastro/recuperação de senha dependem do backend.
- **Evidências:**
  - `src/core/services/api.client.ts` — interceptor de `401` (refresh único + `endSession()`).
  - `src/core/services/tokenRefresh.ts` — renovação de token (`POST /auth/refresh`).
  - `src/core/services/apiError.ts` — tradução centralizada de erros de API/rede.
  - `src/core/components/SessionRevalidation.tsx` — revalidação no carregamento inicial.
  - `src/core/stores/auth.store.ts` — `sessionExpired` e `isValidating`.
  - `src/core/components/ProtectedRoute.tsx` — rota protegida fica em carregamento durante a
    revalidação.
  - Testes: `api.client.test.ts`, `httpFetch.test.ts`, `tokenRefresh.test.ts`, `apiError.test.ts`,
    `auth.store.test.ts`, `SessionRevalidation.test.tsx`.
- **O que foi feito:**
  - `401` em qualquer chamada tenta renovar a sessão uma única vez; sem sucesso, encerra a
    sessão, limpa o cache do React Query e leva ao login com aviso.
  - Sessão persistida é revalidada em `GET /auth/me` ao abrir o app; erro de rede **não** desloga
    (apenas 401/403 invalidam a sessão local).
  - `credentials: 'include'` no cliente HTTP (camada `fetch` nativa), preparado para cookie
    `httpOnly` do backend.
  - Mensagens de erro centralizadas: usa `message`/`detail` do backend ou tradução por status.
- **Estratégia de sessão (documentada):** access token de curta duração + refresh token em
  cookie `httpOnly`/`Secure`/`SameSite=Lax`. Enquanto o backend não existe, o front usa
  `Bearer` + `localStorage` apenas para demonstração.
- **O que falta (backend):**
  - Emissão/rotação de refresh token e cookie `httpOnly`.
  - Rate limiting e bloqueio por tentativas.
  - Cadastro, recuperação de senha e verificação de e-mail.
- **Critérios de aceite:**
  - [x] Token não fica acessível a JavaScript (cookie `httpOnly`) ou há estratégia documentada
        (estratégia documentada; implementação no backend pendente).
  - [x] `401` em qualquer chamada encerra a sessão e leva ao login.
  - [x] Sessão é revalidada no carregamento inicial.
  - [ ] Fluxos de cadastro e recuperação de senha implementados.
  - [ ] Rate limiting e bloqueio por tentativas no backend.

---

### P0-03 — Regras de engajamento incompletas

- **Status:** ✅ Implementado
- **Impacto:** resolvido no mock. Curtir/comentar pontua, o teto diário vale no registro e
  no-show é aplicado após o fim do evento; o backend real precisa replicar as mesmas regras.
- **Evidências:**
  - `src/mocks/db.ts` — `recordInteraction` e `applyNoShowsForEndedEvents`.
  - `src/core/services/engagementCalculator.ts` — `countDailyInteractions` e
    `hasDailyInteractionQuota`.
  - `src/mocks/db.test.ts` — interação, teto, no-show, check-in e cancelamento.
  - `README.md` — regras de engajamento atualizadas.
- **O que foi feito:**
  - Curtir (só ao adicionar) e comentar registram `interaction`; descurtir não estorna.
  - O teto de +10/dia é verificado antes de gravar o evento (`hasDailyInteractionQuota`).
  - No-show (-5) é registrado para quem confirmou presença e não fez check-in quando o evento
    termina; processado nas leituras e via `mockDb.processEndedEvents(now)` para testes.
  - Cancelar RSVP continua sem estornar pontos (agora coberto por teste).
- **Critérios de aceite:**
  - [x] Curtir/comentar gera evento `interaction` e pontos.
  - [x] Teto de +10/dia é aplicado no momento do registro (não só no cálculo).
  - [x] No-show é registrado automaticamente após o evento.
  - [x] Testes cobrem interação, teto diário, no-show e cancelamento.

---

### P0-04 — Privacidade do mapa (LGPD)

- **Status:** ✅ Implementado
- **Impacto:** resolvido. "approx" desloca ~1 km ao redor do ponto real e "district" nunca
  retorna a coordenada exata, mesmo com cidade desconhecida.
- **Evidências:**
  - `src/core/services/locationPrivacy.ts` — deslocamento esférico determinístico e fallback
    cidade → estado → país.
  - `src/core/services/locationPrivacy.test.ts` — cobre cidade/estado desconhecidos e vazamento.
  - `README.md` — regra de privacidade atualizada.
- **O que foi feito:**
  - `approx`: deslocamento determinístico de 0,9–1,1 km ao redor do ponto real.
  - `district`: centroide da cidade; sem cidade, centroide do estado; sem estado, centroide do
    país. Sempre há um deslocamento mínimo para não coincidir com o ponto original.
  - Hash FNV-1a por militante mantém a posição estável entre recargas.
- **Critérios de aceite:**
  - [x] Nenhum modo diferente de `exact` retorna a coordenada original.
  - [x] "approx" desloca no raio documentado (~1 km).
  - [x] "district" usa centroide conhecido ou fallback seguro.
  - [x] Teste cobre cidade desconhecida e garante que não há vazamento.

---

### P0-05 — Configuração de ambiente

- **Status:** ✅ Implementado
- **Impacto:** resolvido. O `.env.development` não força mais mocks, então a configuração local
  (`.env.development.local`/`.env.local`) pode apontar para a API real.
- **Evidências:**
  - `.env.development` — removido `VITE_USE_MOCKS=true`.
  - `src/core/config/appConfig.ts` — `parseEnv` valida as variáveis com Zod no startup.
  - `README.md` — seção “Precedência dos arquivos de ambiente” e instruções da API real.
  - `src/core/config/appConfig.test.ts` — cobre mocks, API real e erros de configuração.
- **O que foi feito:**
  - `VITE_USE_MOCKS=true` força mocks; `false` força API real em dev/produção; sem valor,
    mocks são o padrão quando não há API configurada. Testes sempre usam mocks.
  - Variáveis vazias são tratadas como ausentes; valores inválidos geram erro com o nome da
    variável (ex.: `VITE_USE_MOCKS`, `VITE_API_BASE_URL`, `VITE_TILE_PROVIDER`).
  - `VITE_TILE_PROVIDER=maptiler` exige `VITE_MAPTILER_KEY`.
- **Critérios de aceite:**
  - [x] É possível rodar `npm run dev` contra a API real seguindo apenas o README.
  - [x] Variáveis inválidas geram erro claro no startup.
  - [x] README explica a precedência dos arquivos de ambiente.

---

### P0-06 — Integridade e LGPD do RSVP público

- **Status:** 🟠 Mock/UI corrigido, backend pendente
- **Impacto:** no mock/UI já há consentimento LGPD explícito e bloqueio de e-mail duplicado;
  rate limit, confirmação por e-mail e capacidade atômica continuam pendentes no backend.
- **Evidências:**
  - `src/mocks/db.ts` — `addPublicRsvp` valida consentimento e unicidade de e-mail por evento.
  - `src/features/events/PublicRsvpPage.tsx` — checkbox de consentimento com link para `/privacidade`.
  - `src/features/legal/PrivacyPage.tsx` — política de privacidade pública.
  - `src/core/schemas/index.ts` — `publicRsvpFormSchema` exige consentimento; `publicRsvpSchema`
    valida `consentGivenAt`/`consentVersion`.
  - `src/mocks/db.test.ts` — duplicidade, consentimento e capacidade.
- **O que foi feito:**
  - Unicidade de e-mail por evento com mensagem clara; o mesmo e-mail pode confirmar em outro
    evento.
  - Consentimento registrado com data/hora e versão do termo (`2026-11-01`).
  - Página `/privacidade` como destino do link do consentimento.
- **O que falta (backend):**
  - Rate limit/captcha no endpoint público.
  - Confirmação por e-mail e opção de cancelamento.
  - Garantia atômica de capacidade no banco (transação/lock).
- **Critérios de aceite:**
  - [x] E-mail duplicado é tratado com mensagem clara.
  - [x] Consentimento é registrado com data/hora e versão do termo.
  - [ ] Endpoint tem rate limit e proteção contra abuso (backend).
  - [ ] Capacidade nunca é ultrapassada em concorrência (backend).

---

### P0-07 — Autorização e check-in

- **Status:** ✅ Implementado
- **Impacto:** resolvido. O check-in exige RSVP confirmado e respeita a janela do evento; o
  front e o mock registram auditoria das ações administrativas e, desde a sprint **B6**, o
  **servidor** também: o papel é conferido no banco a cada requisição (`403` para não-admin)
  e as ações sensíveis são gravadas na tabela `audit_log` na mesma transação da alteração.
- **Evidências:**
  - `src/core/services/checkInWindow.ts` — janela: 1h antes do início até o fim do evento
    (ou +3h quando não há encerramento informado).
  - `src/mocks/db.ts` — `checkIn` valida RSVP e janela antes de pontuar; `audit()` registra
    moderação, troca de papel e resolução de denúncias.
  - `src/features/events/EventDetailPage.tsx` — botão desabilitado fora da janela, com aviso.
  - `src/features/admin/components/AuditTab.tsx` — log de auditoria exibido no painel admin.
  - `src/mocks/db.test.ts` — check-in sem RSVP, antes, durante e depois da janela.
  - `server/lib/authorization.ts` — `requireAdmin`: `401` sem sessão válida, `403` com papel
    insuficiente; o papel é lido de `members.role` (não do token).
  - `server/lib/audit.ts` — `recordAudit`/`listAuditEntries`: trilha persistida em `audit_log`.
  - `server/routes/admin.ts` — as 8 operações de `/admin` com auditoria transacional.
  - `server/routes/admin.test.ts`, `server/lib/authorization.test.ts`, `server/lib/audit.test.ts`
    — 46 testes cobrindo `401`/`403`, validação, `404` e a gravação da auditoria.
- **O que foi feito:**
  - Check-in sem RSVP é rejeitado com mensagem clara.
  - Janela de check-in definida, validada no mock e refletida na UI.
  - Erros do check-in aparecem no toast (antes só o erro genérico).
  - Auditoria das ações administrativas (papel, moderação, denúncia) no mock, exibida na aba
    “Auditoria” do painel admin.
  - **Servidor (B6):** as 8 rotas de `/admin` exigem papel `admin` e devolvem `403` para
    demais papéis; a troca de papel, a resolução de denúncia e a moderação de publicação
    gravam a entrada de auditoria junto com a alteração (mesma transação), com IP, user-agent
    e id da requisição.
- **Critérios de aceite:**
  - [x] Rota admin retorna `403` para não-admin no backend.
  - [x] Check-in sem RSVP é rejeitado.
  - [x] Janela de check-in é validada.
  - [x] Ações administrativas geram log de auditoria (mock e backend).

---

### P0-08 — Cabeçalhos de segurança e dependências

- **Status:** ✅ Implementado
- **Impacto:** resolvido. A aplicação entrega CSP e demais cabeçalhos de proteção em produção,
  com sincronização validada por teste, e o CI audita dependências.
- **Evidências:**
  - `src/core/config/securityHeaders.ts` — fonte única da CSP e dos cabeçalhos.
  - `vercel.json` e `firebase.json` — cabeçalhos em todas as rotas.
  - `vite.config.ts` (`preview.headers`) — mesmos cabeçalhos no `npm run preview`.
  - `src/core/config/securityHeaders.test.ts` — sincronização e diretrizes mínimas.
  - `scripts/verify-csp.mjs` — verificação em runtime (0 violações em login, mapa, eventos,
    RSVP público, política e service worker).
  - `.github/workflows/ci.yml` — `npm audit --audit-level=high`.
  - `.github/dependabot.yml` — atualizações semanais (npm) e mensais (actions).
- **O que foi feito:**
  - CSP com `script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'` e origens
    externas limitadas a tiles OSM/MapTiler e Nominatim.
  - `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (geolocalização
    permitida para o app; câmera/microfone bloqueados) e `X-Frame-Options`.
  - Política de atualização de dependências documentada no README.
- **Observação:** `Netlify` não é usado no projeto (apenas Vercel/Firebase).
- **Critérios de aceite:**
  - [x] Cabeçalhos aplicados em produção (Vercel/Firebase).
  - [x] CSP testada e sem quebra do mapa/PWA.
  - [x] `npm audit` roda no CI com limite documentado (high/critical).

---

## P1 — Funcionalidades de produto

### P1-01 — Feed completo

- **Status:** ✅ Implementado no escopo do front-end (mock/UI)
- **O que foi feito:**
  - Feed paginado com `useInfiniteQuery` e scroll infinito (`IntersectionObserver`), com
    `fetchFeedPage` no serviço e envelope paginado no contrato.
  - CRUD de publicação: criar (até 4 fotos com preview, validação de tipo/tamanho e compressão no
    navegador), editar e excluir (soft delete com `status: 'removed'`).
  - Denúncia de publicação (`useReportPost`) com motivo e detalhes, alimentando o fluxo de
    moderação do admin.
  - Curtidas e comentários otimistas com rollback em caso de erro; nada de recarregar a lista.
  - Remoção de conteúdo pelo admin (`status` alterna entre `published` e `removed`).
- **O que falta (backend):**
  - Upload real das fotos para storage (`POST /media`) com persistência entre sessões.
  - Notificações in-app de curtidas/comentários.
  - Moderação automatizada e auditoria de conteúdo no servidor.
- **Evidências:** `src/features/feed/FeedPage.tsx`, `src/features/feed/hooks/useFeed.ts`,
  `src/features/feed/services/feed.service.ts`, `src/features/feed/components/PostComposer.tsx`,
  `src/features/feed/components/PostCard.tsx`, `src/mocks/db.ts` (CRUD e denúncias),
  `src/features/feed/**/*.test.{ts,tsx}`.
- **Critérios de aceite:**
  - [x] Feed paginado com `useInfiniteQuery`.
  - [x] Fotos no mock/UI com validação de tipo/tamanho, preview e visualização ampliada
        (até 4 por publicação; compressão no navegador).
  - [ ] Upload real para storage/backend com persistência entre sessões.
  - [x] Autor pode editar/excluir; usuários podem reportar.
  - [x] Likes/comentários atualizam sem recarregar a lista inteira.

---

### P1-02 — Gestão de eventos

- **Status:** ✅ Implementado no escopo do front-end (mock/UI)
- **O que foi feito:**
  - CRUD de eventos no admin: `EventFormDialog` cria, edita e cancela eventos
    (`useCreateEvent`, `useUpdateEvent`, `useCancelEvent`), com categoria, imagem, fuso horário,
    recorrência e capacidade.
  - Lista de eventos com filtros de período (próximos/passados/todos), busca, cidade e categoria,
    paginada (`fetchEventsPage`).
  - Lista de inscritos (`EventAttendee`) com filtro por situação/origem e exportação CSV.
  - “Adicionar ao calendário” gera `.ics`; QR code de check-in com leitura pela câmera e entrada
    manual do código.
  - Detalhe do evento exibe `endsAt`, local no mapa, recorrência e link público de RSVP.
- **O que falta (backend):**
  - Lista de espera, prazo de RSVP e cancelamento em massa.
  - Envio de e-mail/convocação aos inscritos.
- **Evidências:** `src/features/events/EventsPage.tsx`, `src/features/events/EventDetailPage.tsx`
  (lista de inscritos e exportação CSV), `src/features/admin/components/EventFormDialog.tsx`,
  `src/core/services/calendar.service.ts`, `src/core/services/qrcode.service.ts`,
  `src/features/admin/components/EventsTab.tsx`.
- **Critérios de aceite:**
  - [x] Admin cria/edita/cancela evento.
  - [x] Lista tem filtros e busca.
  - [x] Organizador exporta inscritos em CSV.
  - [x] Participante adiciona evento ao calendário.
  - [x] Check-in por QR code funciona.

---

### P1-03 — Painel administrativo operacional

- **Status:** ✅ Implementado no escopo do front-end (mock/UI)
- **O que foi feito:**
  - Gestão de papéis com filtro de busca/papel (`MembersTab`, `useUpdateMemberRole`) e invalidação
    de diretório/membros após a alteração.
  - Moderação de posts e comentários (`ModerationTab`): remover conteúdo, resolver ou descartar
    denúncia.
  - Gestão de eventos pelo admin (`EventsTab`: criar, editar, cancelar).
  - Métricas por período (`MetricsTab`: filtro de data, totais e séries de RSVP, crescimento de
    militantes e publicações).
  - Log de auditoria (`AuditTab`) com responsável, ação, alvo e detalhes.
  - Abas do painel carregadas sob demanda e queries com chaves estáveis (`adminKeys`).
- **O que falta (backend):**
  - Aprovação de cadastros (fila de espera por aprovação).
  - Envio de push a partir do painel.
- **Evidências:** `src/features/admin/AdminPage.tsx`,
  `src/features/admin/components/{MembersTab,ModerationTab,EventsTab,MetricsTab,AuditTab}.tsx`,
  `src/features/admin/hooks/useAdminSummary.ts`, `src/features/admin/services/admin.service.ts`,
  `src/mocks/db.ts` (auditoria e moderação),
  `server/routes/admin.ts` (painel no servidor, com `403` por papel — sprint B6).
- **Critérios de aceite:**
  - [x] Admin altera papel de militante.
  - [x] Admin modera conteúdo.
  - [x] Admin gerencia eventos.
  - [x] Métricas têm filtro de período.
  - [x] Ações críticas ficam auditadas (mock e backend).

---

### P1-04 — Perfil e direitos LGPD

- **Status:** ✅ Implementado no escopo do front-end (mock/UI)
- **O que foi feito:**
  - Upload de avatar (envio de arquivo com preview/validação) e remoção da foto.
  - Troca de senha com validação da senha atual e requisito mínimo de 8 caracteres.
  - Exportação dos próprios dados (portabilidade LGPD) em JSON e exclusão de conta com
    confirmação explícita.
  - Preferências de notificação push com status visível e cancelamento da inscrição.
  - Precisão do mapa ajustável direto no perfil (atalho ao onboarding).
- **O que falta (backend):**
  - Persistência real do avatar (endpoint `/media`) e execução da exclusão no servidor.
  - Envio de e-mail de confirmação das trocas de dados.
- **Evidências:** `src/features/profile/ProfilePage.tsx`,
  `src/features/profile/components/{AvatarSection,PasswordSection,PrivacySection}.tsx`,
  `src/features/profile/services/profile.service.ts`, `src/core/services/push.service.ts`,
  `src/core/services/csvExport.service.ts`.
- **Critérios de aceite:**
  - [x] Avatar pode ser enviado e removido.
  - [x] Usuário troca a senha com validação.
  - [x] Usuário exporta e exclui seus dados.
  - [x] Inscrição push pode ser ativada/desativada com status visível.

---

### P1-05 — Diretório escalável

- **Status:** ✅ Implementado no escopo do front-end (mock/UI)
- **O que foi feito:**
  - Página de detalhe do militante (`MemberProfilePage`) com papel, cidade, nível e bio.
  - Lista paginada com busca textual e filtros (cidade, papel, precisão) e facetas de cidades.
  - Filtros server-side: o serviço envia `q`, `city`, `role`, `precision`, `page` e `pageSize`
    para a API.
- **O que falta (backend):**
  - Endpoint de exportação em lote (CSV) para listas grandes.
  - Cache/otimização de consultas de facetas em grandes volumes.
- **Evidências:** `src/features/directory/DirectoryPage.tsx`,
  `src/features/directory/MemberProfilePage.tsx`, `src/features/directory/hooks/useDirectory.ts`,
  `src/features/directory/services/directory.service.ts`.
- **Critérios de aceite:**
  - [x] Diretório tem detalhe do membro.
  - [x] Lista é paginada.
  - [x] Busca/filtros funcionam via API.

---

### P1-06 — Mapa em escala

- **Status:** ✅ Implementado no escopo do front-end (mock/UI)
- **O que foi feito:**
  - Cluster com `supercluster` e requisição por bounding box (`fetchMapMembers(bounds)`).
  - Popup do marcador com link para o perfil do militante.
  - Feedback específico quando a geolocalização falha (negada, timeout ou sem suporte).
  - Busca textual no mapa via `mapFilters.store` (query compartilhada com os filtros).
- **O que falta (backend):**
  - Clustering server-side para volumes muito altos.
  - Cache compartilhado de tiles/geocodificação.
- **Evidências:** `src/features/map/MapPage.tsx`, `src/features/map/components/MapView.tsx`,
  `src/features/map/components/MapFilters.tsx`, `src/features/map/components/MiniMap.tsx`,
  `src/features/map/services/memberMap.service.ts`, `src/core/stores/mapFilters.store.ts`.
- **Critérios de aceite:**
  - [x] Mapa carrega apenas pontos da viewport.
  - [x] Popup permite abrir o perfil.
  - [x] Falha de geolocalização mostra mensagem.
  - [x] Busca textual filtra marcadores.

---

### P1-07 — Fluxos de autenticação

- **Status:** 🟡 Front-end completo; backend pendente
- **O que foi feito:**
  - Cadastro (`RegisterPage`), recuperação de senha (`ForgotPasswordPage`), redefinição com token
    de uso único (`ResetPasswordPage`) e verificação de e-mail (`VerifyEmailPage`), todos com
    validação Zod, estados de carregamento/erro e integração com o contrato da API.
  - Bloqueio por tentativas no mock (`MAX_LOGIN_ATTEMPTS`: 5 falhas em 15 minutos) e aviso na UI.
  - Testes dos fluxos (`AuthFlows.test.tsx`, `auth.service.api.test.ts`).
- **O que falta (backend):**
  - Envio real do e-mail de confirmação/recuperação.
  - Rate limiting e bloqueio por tentativas no servidor.
  - MFA (opcional, conforme risco).
- **Evidências:** `src/features/auth/`, `src/core/services/auth.service.ts`,
  `src/mocks/db.ts` (tentativas e tokens), `openapi/openapi.json`.
- **Critérios de aceite:**
  - [ ] Novo usuário consegue se cadastrar e confirmar e-mail (tela pronta; envio depende do
        backend).
  - [x] Recuperação de senha funciona com token de uso único (tela pronta; envio depende do
        backend).
  - [ ] Tentativas abusivas são bloqueadas (implementado no mock; falta no backend).

---

### P1-08 — Compartilhamento e SEO de eventos

- **Status:** ✅ Implementado no escopo do front-end
- **O que foi feito:**
  - Metadados Open Graph/Twitter por evento público (`applyPageMeta` em
    `src/core/services/seo.service.ts`), com título, descrição, imagem e URL canônica.
  - `robots.txt` e `sitemap.xml` gerados no build a partir de `VITE_SITE_URL`, com as rotas
    indexáveis centralizadas em `src/core/config/seoFiles.ts` (eventos públicos inclusos).
  - Página pública de RSVP indexável; rotas privadas (perfil, admin, onboarding) fora do sitemap.
  - Teste de regressão que garante que as chaves usadas no código existem nos dois idiomas.
- **O que falta (backend/edge):**
  - Prerender/SSR ou função de edge para prévias mais ricas (imagem renderizada) em WhatsApp.
- **Evidências:** `src/core/services/seo.service.ts`, `src/core/config/seoFiles.ts`,
  `vite.config.ts` (plugin `seoFilesPlugin`), `public/robots.txt`, `public/sitemap.xml`.
- **Critérios de aceite:**
  - [x] Link público exibe título, descrição e imagem do evento no preview.
  - [x] `robots.txt` e sitemap publicados.
  - [x] Página pública é indexável quando fizer sentido.

---

### P1-09 — PWA avançado

- **Status:** ✅ Implementado no escopo do front-end
- **O que foi feito:**
  - Prompt de “nova versão disponível”: `registerType: 'prompt'` com `UpdatePrompt` perguntando ao
    usuário antes de ativar o novo Service Worker.
  - Fila de mutações offline persistida (`offlineQueue.store` + `offlineQueue.service`) com
    reenvio automático ao voltar a rede e aviso de ações pendentes.
  - Handler de clique em notificação push, roteando para feed, evento ou painel.
  - Fallback offline dedicado (`/offline` e `public/offline.html`), sem depender da SPA.
  - Service Worker próprio (`src/sw.ts`) com Workbox, com respostas autenticadas da API sempre
    bloqueadas no cache.
- **O que falta (backend):**
  - Web Push real (chave VAPID e envio pelo servidor).
- **Evidências:** `src/sw.ts`, `src/core/components/UpdatePrompt.tsx`,
  `src/core/components/OfflineBanner.tsx`, `src/core/hooks/useServiceWorkerUpdate.ts`,
  `src/core/stores/offlineQueue.store.ts`, `src/core/services/offlineQueue.service.ts`,
  `src/features/offline/OfflinePage.tsx`, `vite.config.ts` (PWA `injectManifest`).
- **Critérios de aceite:**
  - [x] Atualização do SW pede confirmação do usuário.
  - [x] Ações offline entram em fila e sincronizam ao voltar a rede.
  - [x] Clique em push abre a tela correta.
  - [x] Offline fallback funciona sem depender da SPA.

---

### P1-10 — Internacionalização completa

- **Status:** ✅ Implementado no escopo do front-end
- **O que foi feito:**
  - Textos de UI padronizados em `pt-BR` e `en` (`src/core/i18n/resources/`), com placeholder
    `{{var}}` validado por teste.
  - Seletor de idioma (`LanguageSelector`) com persistência da escolha.
  - Teste de regressão que garante que **toda chave usada no código existe nos dois idiomas**
    (`translations.test.ts`).
  - Carga do pacote `en` sob demanda, fora do bundle inicial.
- **O que falta:** revisar periodicamente novas chaves e textos fixos remanescentes.
- **Evidências:** `src/core/i18n/`, `src/core/components/LanguageSelector.tsx`,
  `src/core/i18n/resources/translations.test.ts`.
- **Critérios de aceite:**
  - [x] Nenhum texto de UI hardcoded.
  - [x] Idioma pode ser alterado e é persistido.
  - [x] Chaves sem uso removidas.

---

### P1-11 — Observabilidade e DevOps

- **Status:** ✅ Implementado no escopo do front-end
- **Implementado:**
  - CI com lint, auditoria de dependências, cobertura (threshold de 70%), build, orçamento de
    bundle e E2E.
  - Erros de produção no Sentry com SDK carregado sob demanda (`VITE_SENTRY_DSN`), sem PII.
  - Web Vitals (LCP, CLS, INP, FCP, TTFB) coletados e enviados ao painel de erros.
  - Logs estruturados no front (`errorReporter`, breadcrumbs de navegação, fila offline e erros).
  - `scripts/prepare-deploy.mjs`, que valida ambiente, build, orçamento e artefatos do PWA e gera
    `release/*.tar.gz` com checksum SHA-256; configs de publicação para Vercel, Firebase Hosting e
    Netlify, mais `deploy/nginx.conf` para servidor próprio.
  - `CHANGELOG.md` e `LICENSE` (MIT) no repositório.
- **O que falta (backend/infra):**
  - Logs estruturados e traces do servidor, dashboards e política de retenção.
  - Pipeline de publicação contínua (o pacote de release é gerado, não publicado).
- **Evidências:** `src/core/services/errorReporter.ts`, `src/core/services/webVitals.ts`,
  `src/core/config/appConfig.ts`, `deploy/nginx.conf`, `vercel.json`, `firebase.json`,
  `scripts/prepare-deploy.mjs`, `.github/workflows/ci.yml`, `CHANGELOG.md`, `LICENSE`.
- **Critérios de aceite:**
  - [x] PR roda build + lint + testes automaticamente.
  - [x] Erros de produção chegam a um painel (Sentry, quando o DSN é configurado).
  - [x] Web Vitals são coletados.
  - [x] Deploy é reproduzível e documentado (hospedagem estática + pacote de release).

---

## P2 — Qualidade, consistência e experiência

### P2-01 — Testes e cobertura

- **Status:** ✅ Implementado no escopo do front-end
- **Implementado:**
  - Cobertura V8 com threshold global de 70% para statements, branches, functions e lines.
  - Testes dos serviços de feed, eventos, perfil, admin, diretório, mapa e autenticação.
  - Testes de hooks/mutations relevantes, schemas, mocks, RSVP idempotente e geocodificação.
  - Testes de componente do diretório paginado, `MapView`, onboarding, admin, página offline e
    prompt de instalação do PWA, sem depender de WebGL no jsdom.
  - Testes das cinco abas do painel admin (membros, moderação, eventos, métricas e auditoria), dos
    hooks `useAdminSummary` e do serviço admin nos dois caminhos (mock e API real).
  - Testes da camada HTTP (`httpFetch`, `httpError`, `apiClient`, `tokenRefresh`) e dos serviços
    com branch `useMocks=false` (auth, feed, eventos, perfil, admin).
  - Teste de regressão de i18n que garante que toda chave usada no código existe em `pt-BR` e `en`.
  - Onboarding cobre validação, normalização, descarte, geocodificação e geolocalização indisponível.
  - Admin e os mapas continuam lazy; o E2E cobre os fluxos críticos e as rotas principais.
  - CI com lint, auditoria de dependências, cobertura, build, orçamento de bundle e E2E.
- **Melhorias futuras:**
  - E2E com injeção de falhas de API quando houver ambiente de integração.
  - Teste do Service Worker real contra `dist`/preview; o modo dev mantém o SW desativado.
- **Evidências:** 99 arquivos de teste (772 testes Vitest) e 2 arquivos E2E (14 testes);
  cobertura atual de 91,10% statements / 80,54% branches / 91,03% functions / 92,68% lines;
  `src/features/admin/**/*.{test.ts,test.tsx}`, `src/core/services/httpFetch.test.ts`,
  `src/core/i18n/resources/translations.test.ts`, `e2e/accessibility.spec.ts`.
- **Critérios de aceite:**
  - [x] Serviços e hooks principais têm testes.
  - [x] E2E cobre os fluxos críticos.
  - [x] Cobertura mínima definida e verificada no CI.
  - [x] Páginas prioritárias e comportamento offline/instalação têm cobertura.

---

### P2-02 — Acessibilidade

- **Status:** ✅ Implementado no escopo automatizado do front-end
- **Implementado:**
  - Skip link, landmarks e navegação móvel com rótulos/estado expandido acessíveis.
  - Marcadores e clusters do mapa são botões focáveis, acionáveis por Enter/Espaço e têm nome.
  - Labels ARIA revisadas nos formulários, diálogos, snackbars, estados de carregamento e
    indicadores de progresso.
  - Setores do gráfico administrativo e link de atribuição do MapLibre têm texto acessível.
  - `eslint-plugin-jsx-a11y` no lint e auditorias Axe sem violações `serious`/`critical` em login,
    feed, diretório, lista/detalhe de evento, onboarding, admin, mapa, offline e menu móvel.
  - Contraste do chip de engajamento e da atribuição do mapa corrigido após as auditorias.
- **Melhorias futuras:** revisão visual manual nos temas claro/escuro e refinamento do foco ao
  abrir/fechar o popup do mapa.
- **Critérios de aceite:**
  - [x] Navegação por teclado no mapa e nos menus.
  - [x] Rótulos ARIA corretos.
  - [x] Auditoria automatizada (Axe) sem erros críticos ou graves nas rotas principais.

---

### P2-03 — Experiência do usuário

- **Status:** ✅ Implementado no escopo do front-end
- **Implementado:**
  - Skeletons específicos para feed, cards, detalhe e mapa.
  - Confirmação antes de cancelar RSVP e feedback por snackbar.
  - Curtidas/comentários otimistas com rollback em caso de erro.
  - Mensagens de erro com retry para feed, geocodificação e falhas de rede.
  - Proteção contra descarte de onboarding com alterações não salvas.
  - Erros específicos de geolocalização e clipboard.
- **O que falta:** validação final do fluxo em produção e ajuste das mensagens para o backend real.
- **Critérios de aceite:**
  - [x] Ações destrutivas pedem confirmação.
  - [x] Feed responde de forma otimista.
  - [x] Erros têm mensagem e ação de retry.
  - [x] Formulários avisam sobre alterações não salvas.

---

### P2-04 — Performance

- **Status:** ✅ Implementado no escopo do front-end
- **Implementado:**
  - Todas as rotas usam lazy loading; MapLibre e Recharts não são pré-carregados na entrada.
  - Chunking automático do Rollup sem chunks circulares e consolidação de microchunks.
  - Camada HTTP reescrita sobre `fetch` nativo, removendo o **axios** do bundle.
  - Banco de mocks e pacote de tradução `en` carregados sob demanda.
  - Bundle inicial medido em **220,2 kB gzip** (688,6 kB raw); baseline anterior era 238,3 kB gzip.
  - Orçamento de 230 kB gzip validado no CI por `npm run check:bundle`.
  - Coleta de Web Vitals (LCP, CLS, INP, FCP, TTFB) habilitada para medir o ambiente real.
- **O que falta:**
  - Definir metas por dispositivo/rede com base nos dados coletados e otimizar o vendor isolado
    do MapLibre.
  - Avaliar compressão/CDN de imagens.
- **Evidências:** `npm run build`, `npm run check:bundle`, `scripts/check-bundle-size.mjs`,
  `src/core/services/webVitals.ts`, `src/core/services/httpFetch.ts`.
- **Critérios de aceite:**
  - [x] Bundle inicial reduzido e medido no CI.
  - [x] Mapa/admin continuam lazy.
  - [ ] Web Vitals dentro das metas definidas (coleta pronta; metas dependem de produção).

---

### P2-05 — Modelo de dados

- **Status:** ✅ Implementado no escopo do front-end
- **Implementado:**
  - `Rsvp` passou a ser auditável, com status, confirmação/cancelamento e timestamps; o RSVP público
    mantém os metadados de consentimento LGPD.
  - Confirmação/cancelamento de RSVP são idempotentes e o cancelamento preserva o histórico.
  - `Post` e `Event` têm timestamps de atualização; datas usam ISO date-time validado por Zod.
  - `Member.joinedAt`, e-mail de suporte e links oficiais são exibidos/utilizados.
  - O diretório usa a projeção pública `MemberSummary`, sem e-mail, onboarding ou coordenadas, com
    paginação, busca/filtros no servidor e facetas de cidades.
  - O feed resolve autores pela mesma projeção leve; tipos e `openapi/openapi.json` estão alinhados.
  - Campos operacionais do evento: organizador, categoria, imagem, fuso horário e recorrência.
  - Moderação/soft delete de posts e comentários (`Post.status`), com restauração pelo admin.
  - Envelope paginado aplicado a posts, eventos, diretório e membros do admin.
- **O que falta (backend):**
  - Persistir os envelopes paginados e os campos operacionais no banco real.
  - Versionamento de migrações do schema.
- **Evidências:** `src/core/types/domain.ts`, `src/core/schemas/index.ts`,
  `openapi/openapi.json`, `src/core/api/openapi.contract.test.ts`.
- **Critérios de aceite:**
  - [x] Modelo cobre todos os fluxos de produto do front.
  - [x] Campos órfãos removidos ou utilizados.
  - [x] Contratos de API e tipos do front alinhados.
  - [x] Projeção e paginação do diretório implementadas.

---

### P2-06 — Geocodificação em produção

- **Status:** ✅ Completo (sprint C6, 06/12/2026)
- **Implementado:**
  - Busca explícita no endpoint same-origin `GET /geocode/search`; Nominatim direto saiu da CSP.
  - Cache em memória, throttle e cancelamento de requisições anteriores com `AbortSignal`.
  - Contrato OpenAPI e hook de busca com cancelamento/estado de erro.
- **O que falta:**
  - Backend/proxy com cache compartilhado, rate limit, `User-Agent` e política do provedor.
  - E2E de geocodificação real; o mock local cobre o comportamento do front, não o serviço externo.
- **Evidências:** `src/core/services/geocoding.service.ts`, `src/core/hooks/useGeocodeSearch.ts`,
  `openapi/openapi.json`.
- **Critérios de aceite:**
  - [x] Busca cancela requisições antigas.
  - [x] Cache reduz chamadas repetidas.
  - [x] Uso do Nominatim segue a política do serviço ou há proxy em produção (proxy autenticado em produção: cache compartilhado, rate limit, `User-Agent` e pacing de 1 req/s).

---

### P2-07 — Consistência da documentação

- **Status:** ✅ Implementado
- **Implementado:**
  - README atualizado com baseline de testes/cobertura, E2E/Axe, CI, bundle e acessibilidade.
  - Arquitetura de geocodificação, limitações de backend e comportamento dos mocks documentados.
  - Papel da conta Ana corrigido para `coordenador`; números de testes e regras foram revisados.
- **Critérios de aceite:**
  - [x] Números e regras do README conferem com o código.
  - [x] Rótulos de contas demo corretos.
  - [x] Limitações atualizadas a cada release.

---

## 6. Roadmap sugerido

O front-end já cumpriu os sprints 1 a 3 (itens de front). O roadmap restante é de **backend e
operação**, com a **Trilha A (go-live)** como condição de partida.

### Visão geral das trilhas

| Trilha | Objetivo | Janela | Depende de |
| ------ | -------- | ------ | ---------- |
| **A — Go-live** | Publicar o app no domínio real com a Vercel operacional | 1–2 dias | ações do titular no painel Vercel e no DNS |
| **B — Backend (P0)** | API real na Vercel + Postgres, fechando P0-01/02/06/07 | 3–4 semanas | ADR 0001 |
| **C — Operação (P1/P2)** | Mídia, RSVP com capacidade, push, observabilidade, testes de integração | 4–6 semanas | Trilha B |
| **D — Governança** | `SECURITY.md`, `CONTRIBUTING.md`, templates, `CODEOWNERS`, ADRs | contínua, sem bloqueio | — |

> **Regra de ouro:** enquanto o backend não existir, **não abrir novas features de front** — o
> backlog de interface já está completo e o gargalo é servidor. Novas funcionalidades entram
> depois da B7 (o front falando com a API real).

### Trilha A — Go-live (1–2 dias)

**Status (04/12/2026):** ✅ A1–A5 e A7 concluídos — o domínio canônico
`https://militancia.lulafreire.com.br` responde **200** com TLS válido, e `robots.txt`,
`sitemap.xml`, RSVP público, manifest e Service Worker respondem **200** (os cabeçalhos de
segurança também foram conferidos). ⏳ A6 segue pendente: o titular do MIT foi mantido
provisoriamente até os dados reais do copyright.

| # | Ação | Critério de saída | Responsável | Status |
| - | ---- | ----------------- | ----------- | ------ |
| A1 | Diagnóstico do projeto na Vercel | deployment respondendo | manutenção | ✅ |
| A2 | Garantir que só o subdomínio está no projeto | o projeto tem 1 domínio | manutenção | ✅ |
| A3 | DNS no host do apex: `CNAME militancia → <Recommended Value da Vercel>` | o subdomínio resolve para a Vercel | titular | ✅ |
| A4 | Variáveis `VITE_*` no painel (Production/Preview/Development) | build da Vercel idêntico ao local | manutenção | ✅ |
| A5 | Validar o domínio real: TLS, `robots.txt`, `sitemap.xml`, Open Graph e RSVP público | checagem automatizada a cada mudança | manutenção | ✅ |
| A6 | Confirmar o titular do MIT no `LICENSE` | copyright real | titular | ⏳ |
| A7 | `npm ci` local no Node 26.x | sem aviso `EBADENGINE` | manutenção | ✅ |

**Diagnóstico na Vercel (01/12/2026):**

- O projeto é `militancia` (`prj_XAAFxiyKtS2Zuiirbfrua6Cev8ym`), na equipe
  `nordeste-tecnologia-ne-ti`, plano **Hobby**, com GitHub conectado (cada push em `main` publica
  uma nova versão).
- **O deployment nunca esteve desabilitado.** O `451 DEPLOYMENT_DISABLED` observado em
  `militancia.vercel.app` é de **outra conta**: os domínios `*.vercel.app` são distribuídos por
  ordem de chegada e o nome `militancia` já estava ocupado. O projeto real responde **200** em
  `https://militancia-kappa.vercel.app` — **é essa a URL pública de referência**. Os demais
  aliases (`militancia-nordeste-tecnologia-ne-ti.vercel.app`, `militancia-git-main-…`) exigem
  login da Vercel por causa da proteção de deployment (`all_except_custom_domains`); o domínio
  canônico fica público. **Não use `militancia.vercel.app` como endereço de referência.**
- O projeto tem **apenas dois domínios**: `militancia.lulafreire.com.br` (adicionado em
  01/12/2026, já atribuído ao deploy de produção) e `militancia-kappa.vercel.app`. O apex
  `lulafreire.com.br` e o `www` **nunca** foram adicionados ao projeto — o site principal
  continua no servidor próprio (LiteSpeed, `82.180.153.77`).
- O apex `lulafreire.com.br` pertence à equipe na Vercel, mas o DNS é externo (nameservers
  `apollo/athena.dns-parking.com`), então o registro do subdomínio é criado no painel do
  provedor de DNS atual.
- Variáveis configuradas: `VITE_USE_MOCKS=true`, `VITE_SITE_URL`, `VITE_PARTY_NAME`,
  `VITE_TILE_PROVIDER=osm` (production/preview/development) e `VITE_SENTRY_ENVIRONMENT` por
  ambiente. Runtime do projeto fixado em **Node 26.x**, igual ao CI (`package.json` →
  `engines.node = 26.x`).
- Validação feita no alias `.vercel.app`: raiz **200**, rota pública de RSVP **200**,
  `robots.txt` e `sitemap.xml` com a URL canônica, `manifest.webmanifest` e `sw.js` **200**, CSP e
  demais headers de segurança presentes.

**Registros DNS criados no provedor atual (Hostinger/dns-parking):**

| Tipo | Nome | Valor | Estado |
| ---- | ---- | ----- | ------ |
| `CNAME` | `militancia` | `cname.vercel-dns.com` (ou o *Recommended Value* exibido em *Settings → Domains*) | ✅ propagado |
| `TXT` | `_vercel` | `vc-domain-verify=lulafreire.com.br,0c7483659409a47dbad2` | ✅ propagado |

O TXT é a verificação de posse do apex (o registro tem validade limitada e pode ser reemitido pela
Vercel). Depois que os registros propagarem, a Vercel emite o TLS automaticamente e o alias
`militancia.lulafreire.com.br` passa a servir o último deploy de produção.

**Registros DNS do e-mail (Resend) — criados e verificados em 03/12/2026:**

| Tipo | Nome | Valor | Prioridade | Para quê | Estado |
| ---- | ---- | ----- | ---------- | -------- | ------ |
| `TXT` | `resend._domainkey` | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDrKCtBFRBSWpVTrmWZyb3YPy5EWKirigpWiEu8v+p75UHVpXs1hQQklfRYd+mgViRUyLP4GiYODmdX6olO/ezAMFyK+pBOgOOwe2MlTE9N7rUad5DUtJkB9DWdNZH+dYstu40BZHqa4lEkSIclv9Ik53oeQJ4BleMINXJvXQYtUwIDAQAB` | — | DKIM | ✅ verified |
| `MX` | `send` | `feedback-smtp.sa-east-1.amazonses.com` | `10` | *Return-Path* (bounces) | ✅ verified |
| `TXT` | `send` | `v=spf1 include:amazonses.com ~all` | — | SPF do *Return-Path* | ✅ verified |
| `CNAME` | `rsend` | `send.forge.rmta.net` | — | DKIM do SES | ✅ verified |
| `MX` | `@` (apex) | `0 mx1.forwardemail.net.` e `20 mx2.forwardemail.net.` | `0`/`20` | receber em `contato@lulafreire.com.br` | ✅ verificado |

Os quatro primeiros vêm do painel do Resend (domínio `lulafreire.com.br`, região de envio
`sa-east-1`, criado em 02/12/2026) e ficam no subdomínio `send`/prefixos — **não** ocupam o
`MX` do apex. foram conferidos nos dois servidores autoritativos da zona
(`athena`/`apollo.dns-parking.com`) e nos resolvers 8.8.8.8, 1.1.1.1 e 9.9.9.9: valores
idênticos aos gerados pelo Resend (DKIM comparado byte a byte). O domínio está **`verified`**
no painel do Resend — o envio está liberado.

O quinto é do provedor de e-mail de entrada (Forward Email, plano Free): os registros `MX` do
apex apontam para `mx1.forwardemail.net` e `mx2.forwardemail.net`, e o TXT
`forward-email=luizalbertofreire@gmail.com` (catch-all) encaminha qualquer endereço no domínio
— incluindo `contato@lulafreire.com.br` — para o Gmail pessoal. Confirmado com envio real de
teste e verificado nos resolvers 1.1.1.1, dns.google e 9.9.9.9.
(`v=spf1 include:spf.forwardemail.net include:amazonses.com ~all`).


### Trilha B — Backend mínimo (P0)

Sequência pensada para manter o front sempre verde: o contrato OpenAPI
(`openapi/openapi.json` v1.1.0) é a fonte da verdade e o teste
`src/core/api/openapi.contract.test.ts` impede divergência.

| # | Entrega | Escopo | Depende de | Status |
| - | ------- | ------ | ---------- | ------ |
| B0 | Esqueleto da API | função única (`api/index.ts`) + `server/` com roteamento interno; tabela de rotas 1:1 com o contrato; `GET /api/health`; env do servidor com validação | ADR 0004 | ✅ |
| B1 | Escolha do provedor | Postgres gerenciado (Neon) e e-mail transacional (Resend), com critério de residência de dados (LGPD) | ADR 0001 | ✅ |
| B2 | API base + banco | schema de `members`, `posts`, `events`, `rsvps`, `audit_log`; endpoints do contrato; seeds das contas demo; migrações versionadas | B1 | ✅ (schema, migrações, seed e endpoints entregues) |
| B3 | Sessão real | refresh token em cookie `httpOnly` + rotação, mantendo o interceptor `401` do front (`src/core/services/tokenRefresh.ts`) | B2 | ✅ |
| B4 | Regras de negócio no servidor | replicar engajamento (`engagementCalculator`), teto diário, no-show e mascaramento do mapa (`locationPrivacy.ts`) | B2 | ✅ |
| B5 | Cadastro, recuperação de senha, e-mail e rate limiting | provedor de e-mail transacional | B3, B4 | ✅ |
| B6 | Autorização e auditoria | papéis → `403`; log de ações administrativas | B2, B3 | ✅ |
| B7 | Chave de API real | `VITE_USE_MOCKS=false` + `VITE_API_BASE_URL`; suíte rodando contra a API | B3–B6 | em curso (subdividida abaixo) |

**A B7 foi subdividida** depois da análise de 05/12/2026: virar o front para a API real não é
uma entrega só — **27 operações do contrato ainda respondem `501`** e são exatamente as que o
front usa nos fluxos centrais (feed, eventos, diretório e perfil). Sem elas, o app não
renderiza em modo API. A subdivisão separa a *fundação* (o que destrava o trabalho) das
*operações* que fecham os fluxos:

| # | Entrega | Escopo | Depende de | Status |
| - | ------- | ------ | ---------- | ------ |
| B7.1 | Fundação da chave | API servida no mesmo dev server do front (`/api`, mesma origem) + senha das contas demo (`SEED_PASSWORD`) + documentação da chave | B6 | ✅ |
| B7.2 | Leitura P0 | `GET /members` (diretório), `GET /posts` (feed), `GET /events`, `GET /events/:eventId` | B7.1 | ✅ |
| B7.3 | Escrita P0 | posts (criar, editar, excluir, curtir, comentar, denunciar) e eventos (criar, editar, inscritos, cancelar) | B7.2 | ✅ |
| B7.4 | Perfil | avatar, troca de senha, exportação de dados (LGPD), preferências de push, exclusão de conta | B7.2 | ✅ |
| B7.5 | RSVP público | `GET /public/events/:publicToken` e `POST /public/events/:publicToken/rsvps` (sem login) | B7.2 | ✅ |
| B7.6 | Suíte de integração | testes de integração do front contra a API real (`useMocks=false`), com opt-in por `DATABASE_URL` | B7.2–B7.5 | ✅ |

> A B7.6 cobre a parte de **integração** da C5 (que segue como E2E com injeção de falhas).
> `POST /media`, `GET /geocode/search` e `POST /push/subscriptions` continuam na Trilha C
> (C1, C6 e C3): são serviços de infraestrutura, não de fluxo, e o front degrada com
> elegância enquanto eles não existem.


**Estado da trilha:**

- **B0 entregue** — a API sobe como uma única função serverless e atende o contrato inteiro
  por roteamento interno. As operações ainda não implementadas respondem `501` com o
  `operationId`, o que torna o progresso visível e testável a cada sprint. O roteamento foi
  validado em deploy de preview: caminhos com parâmetros, query strings, `404`/`405`/`501` e
  a coexistência com o rewrite da SPA.
- **B0b entregue** — camada de persistência (`server/lib/db.ts`), runner de migrações
  (`npm run db:migrate`) e *seed* (`npm run db:seed`). O schema foi **aplicado no Neon de
  São Paulo** (`aws-sa-east-1`) em 02/12/2026: 19 tabelas + `schema_migrations`, 65 índices,
  5 *triggers* e 215 *constraints*. O *seed* carregou 20 militantes, 12 publicações,
  4 comentários, 8 eventos e 433 eventos de engajamento; a decomposição de pontos confere
  exatamente com o total de cada membro (o mesmo invariante que o mock garante).
- **Produção com banco real** — `GET /api/health` responde `200` com `database: "ok"` e
  latência de 3–4 ms (função em `gru1`, banco em `aws-sa-east-1`: mesma região).
- **Dependências externas** — o **Neon** foi criado (região `aws-sa-east-1`) e as variáveis
  `DATABASE_URL`, `DATABASE_URL_DIRECT`, `RESEND_API_KEY`, `SESSION_SECRET` e `EMAIL_FROM`
  estão configuradas na Vercel. No **Resend**, o domínio `lulafreire.com.br` foi criado com
  região de envio `sa-east-1` e está **`verified`** (os 4 registros DNS de envio foram
  cadastrados e conferidos — o envio está liberado). Falta só o `MX` de **entrada** no apex,
  que depende do provedor de e-mail e da criação do canal `contato@lulafreire.com.br`.
- **Runtime alinhado (04/12/2026)** — `engines.node` passou de `>=22.12.0` para `26.x`. Com um
  intervalo, a Vercel resolve para "a versão mais recente disponível" (26 na época), de modo que
  **produção ≠ CI** (que rodava em Node 22) e o runtime derivaria sozinho na próxima major.
  Agora build, CI e produção rodam na mesma versão — o Node **26**, o LTS atual.
- **B3 entregue (sessão real)** — `server/lib/auth.ts` (hash de senha com scrypt + salt, tokens, access token assinado com `SESSION_SECRET`, cookies `httpOnly`/`Secure`/`SameSite=Lax`) e `server/routes/auth.ts` (login, logout, refresh com rotação, `me` e registro). As tabelas `refresh_sessions`, `login_attempts`, `password_reset_tokens` e `email_verification_tokens` já existiam no schema aplicado — a sprint não exigiu migração nova.
- **B4 entregue (regras de negócio)** — `server/lib/engagement.ts` e `server/lib/locationPrivacy.ts` replicam no servidor a pontuação, o teto diário de interações, o no-show e o mascaramento de coordenadas do mapa; `server/routes/events.ts` implementa RSVP, cancelamento e check-in com janela.
- **B5 entregue (cadastro, recuperação, e-mail e rate limit)** — registro, recuperação de senha, redefinição com token de uso único, verificação de e-mail e envio via Resend (domínio verificado). O rate limit de login (5 falhas / 15 min) usa a tabela `login_attempts`.
- **B6 entregue (autorização e auditoria)** — `server/lib/authorization.ts` confere o papel **no banco** e devolve `401` (sessão ausente/inválida) ou `403` (papel insuficiente) em todas as 8 rotas de `/admin`; `server/lib/audit.ts` grava as ações sensíveis na tabela `audit_log` **na mesma transação** da alteração, e `GET /admin/audit` expõe a trilha (mais recentes primeiro). As 8 operações do painel saíram do `501`: `getAdminSummary`, `listAdminMembers`, `updateMemberRole`, `listReports`, `updateReport`, `moderatePost`, `getAdminMetrics` e `listAuditEntries`. Tests: `server/routes/admin.test.ts` (28), `server/lib/authorization.test.ts` (10) e `server/lib/audit.test.ts` (8).
- **Criterio de papel replicado do front** — o front já restringe o painel a `role === 'admin'` (`RequireAdmin`), mas isso é apenas interface: a decisão final é do servidor, que consulta `members.role` a cada requisição (o token não carrega o papel, para que uma promoção passe a valer sem novo login).
- **B7.1 entregue (fundação da chave)** — o dev server do Vite agora monta a API em `/api`, na
  mesma origem do front (`server/dev/apiDevPlugin.ts`), reproduzindo a topologia de produção
  (ADR 0004): sem CORS e com o cookie `httpOnly`/`SameSite=Lax` do refresh token funcionando
  igual em dev e em produção. A ponte Node ↔ Web Platform ficou em `server/lib/httpAdapter.ts`
  (o handler já falava `Request`/`Response`, então roda igual na Vercel e no dev server).
  O segundo bloqueio — as contas demo **não tinham senha** (`password_hash` nunca era gravado
  pelo seed, então nenhum login funcionava contra a API real) — foi resolvido extraindo o
  hash scrypt para `server/lib/password.mjs` (módulo `.mjs`, como `database-url.mjs`, para o
  seed rodar direto no Node) e tornando a senha **opt-in** via `SEED_PASSWORD`: sem a
  variável o seed não toca em `password_hash`, e reexecutá-lo não apaga a senha existente.
  Verificado no dev local: `/api/health` → `200`, `/api/members/m1` → `401`,
  `/api/posts` → `501`, rota inexistente → `404`, front → `200`.
  Tests: `tests/http-adapter.test.ts` (9) e `tests/password.test.ts` (5).
- **B7.2 entregue (leitura P0)** — as 4 operações de leitura saíram do `501`:
  `GET /members` (diretório paginado com busca textual, filtro de cidade/papel e facetas
  de cidades), `GET /posts` (feed paginado, só com publicações **publicadas** — as
  removidas ficam no banco para moderação), `GET /events` (lista paginada com busca,
  cidade, categoria e período) e `GET /events/:eventId` (detalhe). O `server/lib/pagination.ts`
  centraliza a normalização de `page`/`pageSize` (o servidor não confia no cliente:
  valor absurdo vira padrão, e o teto é o mesmo do front). O feed carrega fotos,
  comentários e curtidas **em lote** (uma consulta por tipo, filtrando pelos ids da
  página), e não por publicação — `N+1` em um feed de 8 itens viraria 25 consultas.
  O termo de busca escapa os curingas do SQL (`%`, `_`, `\`), para que `%` não traga a
  lista inteira. Tests: `server/routes/posts.test.ts` (8), `server/lib/pagination.test.ts` (9),
  mais 7 em `members.test.ts` e 12 em `events.test.ts`. **Restam 23 operações** em `501`.
- **B7.3 entregue (escrita P0)** — as 10 operações de escrita saíram do `501`:
  `POST /posts`, `PUT /posts/:postId`, `DELETE /posts/:postId`,
  `POST /posts/:postId/likes`, `POST /posts/:postId/comments` e
  `POST /posts/:postId/reports`, mais `POST /events`, `PUT /events/:eventId`,
  `GET /events/:eventId/attendees` e `POST /events/:eventId/cancellation`.
  Regras replicadas do mock: a edição e a exclusão são **só do autor** (`403` para os
  demais), a exclusão é **lógica** (o conteúdo sai do feed e continua para a moderação),
  a curtida é um *toggle* e o comentário rendem **+1 ponto** de interação, e a
  publicação rende **+3 pontos** ao autor. A gestão de eventos é do grupo de
  **organização**: `server/lib/authorization.ts` ganhou `requireOrganizer`, que aceita
  `admin` e `coordenador` e devolve `403` para o `militante` — como o contrato
  ("organização/admin") prevê. Criar, editar e cancelar evento ficam registrados na
  trilha de auditoria, na mesma transação da gravação.
  `server/lib/engagement.ts` ganhou `recordEngagementEvent`, que grava o evento de
  engajamento **e** atualiza o total materializado `members.engagement_points` (o
  schema exige os dois na mesma transação, e sem isso o diretório em modo API
  mostraria o total do *seed*, congelado). O teto de **+10 interações por dia** é
  conferido no banco, em UTC.
  Tests: `server/routes/posts.test.ts` (27), `server/routes/events.test.ts` (36),
  `server/lib/engagement.test.ts` (22) e `server/lib/authorization.test.ts` (14).
  **Restam 13 operações** em `501` (perfil, RSVP público, mídia, geocodificação e push).
- **B7.4 entregue (perfil e LGPD)** — as 7 operações de perfil saíram do `501`:
  `POST /members/me/avatar`, `DELETE /members/me/avatar`, `POST /members/me/password`,
  `GET /members/me/export`, `GET`/`PUT /members/me/notification-preferences` e
  `DELETE /members/me`. O avatar entra como **data URL** em `members.avatar_url` (o
  mesmo formato que o mock persiste; o `storage` real da tabela `media` vem com a C1),
  com limite de **5 MB** espelhando o front (`MAX_IMAGE_BYTES`) — acima disso o
  contrato prevê `413`, e o tamanho é medido **decodificado**, não na string base64.
  A troca de senha confirma a atual com o mesmo `verifyPassword` do login (`401` quando
  não confere ou quando a conta não tem senha definida) e fica na trilha de auditoria
  (`member.password.change`), na mesma transação da gravação. A exportação monta o
  `PersonalDataExport` do contrato — perfil, publicações no formato do feed, eventos
  **organizados** pelo titular, inscrições e engajamento — reaproveitando `hydratePosts`,
  `toEvent` e `loadViewerEventState` (agora exportados) para o formato não divergir do
  feed. Preferências usam `notification_preferences` com *upsert* + `RETURNING`; sem
  linha gravada o default é push **desligado** (opt-in, como no mock).
  `DELETE /members/me` **anonimiza tudo na mesma transação**: o e-mail vira o sentinela
  previsto no schema (`deleted+<id>@anon.invalid`), o nome vira "Conta excluída" e sai
  avatar, bio, contato, endereço, coordenadas, senha e pontos; as publicações saem do
  feed (`status = 'removed'`) e perdem o autor (`author_id = NULL` — o snapshot preserva
  o id no contrato); comentários, denúncias, eventos organizados e a trilha de auditoria
  apontam para `NULL` no titular; sessões de refresh são **revogadas** e assinaturas
  push, preferências, tokens de reset/verificação, tentativas de login e mídia são
  apagados; o histórico de engajamento sai junto e o total materializado volta a 0.
  O access token é *stateless* e expira sozinho em 15 min — sem refresh, a sessão não
  se renova. Tests: `server/routes/members.test.ts` (46, **+30**).
  **Restam 4 operações** em `501` (mídia, geocodificação e push).
- **B7.5 entregue (RSVP público)** — `GET /public/events/:publicToken` e
  `POST /public/events/:publicToken/rsvps` funcionam **sem login**: a página de RSVP
  compartilhável renderiza contra a API real. O GET devolve o evento completo no formato
  do contrato (inclusive cancelado, com `status` para a página avisar) e sem observador
  (`hasRsvp`/`checkedIn` = `false`), com `rsvpCount` = base + membros confirmados +
  públicos (a mesma soma do mock — `loadEventRsvpCounts`, extraída de
  `loadViewerEventState`). O POST valida consentimento LGPD (`400`), e-mail único por
  evento (`409`), vagas esgotadas (`409`) e evento cancelado (`409`), e **garante a
  capacidade de forma atômica**: a checagem roda dentro de uma transação após
  `SELECT ... FOR UPDATE` na linha do evento (serializa confirmações concorrentes e
  também a checagem de duplicado), gravando `consent_given_at` + `consent_version`
  (`2026-11-01`). Rate limit por IP em memória (10 tentativas/10 min → `429`; janelas
  expiradas são varridas — a limitação global fica com o WAF da Vercel). Tests:
  `server/routes/public.test.ts` (14).
- **B7.6 entregue (suíte de integração)** — `tests/integration/front-api.itest.ts`
  sobe a **API real** (`createApiHandler` + `node:http`, porta 4318) e chama os
  **serviços reais do front** (`VITE_USE_MOCKS=false`): auth (registro, login, `/auth/me`,
  401 com mensagem do servidor), diretório, feed completo, eventos (criação, RSVP,
  inscritos, listagem), RSVP público (duplicado `409`, `rsvpCount` +1), perfil (bio,
  avatar data URL, preferências, exportação LGPD), troca de senha e logout — 9 testes
  com opt-in por `DATABASE_URL` (sem a variável tudo é pulado e o `npm test` nem enxerga
  o arquivo: o `include` do modo `integration` isola `tests/integration`). Rode com
  `npm run test:integration` (`vitest run --mode integration`) apontando para um banco
  **de teste migrado**; a suíte cria e apaga os próprios dados (posts, evento, RSVPs,
  auditoria, login_attempts e a conta) no `afterAll`. O `beforeAll` valida cedo
  `useMocks=false`/`apiBaseUrl`, o health do banco e o schema (mensagens acionáveis).
- **3 gaps de paridade achados e corrigidos pela B7.6** — (1) o `HttpError` do front
  não promovia `response.data.message` (gap registrado na B7.5): agora a UI mostra a
  mensagem do servidor (ex.: "Vagas esgotadas", "E-mail ou senha inválidos."); (2) o
  `memberSchema`/`memberCityFacetSchema` exigiam `city` ≥ 1–2 caracteres, mais estrito
  que o contrato (`Member.city: string`, sem `minLength`) e que o mock (`''` até o
  onboarding) — quebrava `register`/`login`/`/auth/me` e o diretório (que lista membros
  sem onboarding e agrega facetas com `city: ''`) em modo API; (3) `POST|DELETE
  /events/:eventId/rsvps` e `POST /events/:eventId/check-ins` devolviam
  `{message, code}` violando o contrato ("Evento atualizado." → `Event`) e o
  `eventSchema.parse` do front — todos os 200 agora passam por
  `eventUpdatedResponse` (relê o evento com `rsvpCount`/`hasRsvp`/`checkedIn`),
  incluindo os casos idempotentes. Tests: `server/routes/events.test.ts` (36, 6
  atualizados para o shape `Event`).

### Trilha F — Engajamento e comunicação (prioridade máxima — nova sprint, antes da C7)

Pedido do titular (13/12/2026): cinco funcionalidades que transformam a plataforma em ferramenta de **mobilização ativa**. A F5 (área de notificações) é a **base** — as F2/F3/F4 disparam notificações por ela. Plano por fases: F5 → F1 → F2 → F3 → F4 (C7 depois).

| # | Funcionalidade | Escopo técnico (migrações, contrato, front) | Fase |
| - | -------------- | -------------------------------------------- | ---- |
| F1 | **Redes sociais no perfil** (Instagram, Facebook, X e LinkedIn), clicáveis na área de perfil | Migration 006: colunas `instagram_url`/`facebook_url`/`x_url`/`linkedin_url` em `members` (validação https + domínio da rede). Contrato: `Member.socialLinks` opcional + aceito no `PUT /members/me`. Front: campos de edição no Perfil + ícones clicáveis no cabeçalho do perfil e no perfil de terceiros | F2 |
| F2 | **Áreas de interesse** (cultura, esportes, formação, movimento de mulheres, movimento negro, movimento sindical, juventude, lgbtqia+ e afins) no complemento do perfil → o militante é **notificado quando eventos forem cadastrados** na área dele | Migration 007: tabelas `interest_areas` (catálogo, seed) + `member_interests` (member_id, area). Contrato: `Member.interests`, aceito no `PUT /members/me`; `POST /events` ganha `area` (o admin marca a área ao criar). Disparo: na criação do evento, notificar os militantes com interesse na área (via F5) | F3 |
| F3 | **Registro de interações do admin** com cada militante (ligações, encontros, reuniões) — mobilização individualizada | Migration 008: tabela `member_interactions` (id, admin_id, member_id, tipo, notes, occurred_at). Contrato: `POST /members/{memberId}/interactions` + `GET` (histórico, admin). Front: no perfil do militante (visão admin) — registrar + histórico. O militante recebe notificação da interação (via F5) | F4 |
| F4 | **Chat assíncrono** militantes ↔ administradores — dispara **notificação aos admins quando aberto** | Migration 009: `chat_threads` (militante, status) + `chat_messages` (thread, sender, conteúdo). Contrato: `POST /chat/threads` (abre), `GET /chat/threads` (militante vê a sua; admin vê todas), `GET/POST /chat/threads/{id}/messages`. Front: página de chat (militante) + caixa de entrada (admin). Notifica via F5 | F5 |
| F5 | **Área de notificações da plataforma**: comentários nas publicações, curtidas, eventos na área de interesse ou nas imediações da localização (200 km) | Migration 005: tabela `notifications` (member_id, tipo, payload jsonb, read_at). Contrato: `GET /notifications` (paginação) + `POST /notifications/{id}/read` + contador não-lidas. Servidor: geração em comentário, curtida, evento novo (área de interesse OU raio de 200 km da localização). Front: sino com contador + página de notificações (marcar lida) | F1 |

| # | Funcionalidade | Critério de aceite |
| - | -------------- | ------------------ |
| F1 | Redes sociais | O titular edita as redes no Perfil, salve e os ícones abrem os perfis externos; os links aparecem no perfil de terceiros |
| F2 | Áreas de interesse | O militante escolhe áreas no onboarding/perfil; o admin cria evento com área; os militantes da área recebem notificação |
| F3 | Interações do admin | O admin registra ligação/encontro/reunião com um militante; o militante é notificado; o histórico fica visível |
| F4 | Chat | O militante abre o chat; **os admins são notificados**; o admin responde; o militante é notificado |
| F5 | Área de notificações | Comentário, curtida e evento de interesse/proximidade geram notificações listáveis, com contador e marcação de leitura |

### Trilha E — Ajustes do produto (prioridade máxima) — ✅ ENTREGUE (PRs #84, #85, #86, #87 — 13/12/2026)

E1 banner de atualização global/dispensável · E2 modal de perfil do autor · E3 edição com imagens · E4 níveis só para admin · E5 estorno de pontuação na exclusão · E6 mascaramento de bairro correto + geocodificação reversa · E7 simulação de 500 pontos removida · E8 rebranding para Partido Comunista do Brasil. Detalhes no Histórico abaixo.

### Trilha C — Operação (P1/P2)

| # | Entrega | Ganho |
| - | ------- | ----- |
| C7 | **✅ ENTREGUE (17/12/2026)** — fila offline consumida nas mutações do app: criar/editar publicação, comentários e RSVP offline são enfileirados (`navigator.onLine=false`) e sincronizam ao voltar, com invalidação de feed/eventos no flush. | sem rede, a ação é enfileirada e sincroniza ao voltar |

### Trilha D — Governança e comunidade

| # | Entrega | Status |
| - | ------- | ------ |
| D1 | `SECURITY.md` com canal privado de reporte (GitHub Private Vulnerability Reporting habilitado) | ✅ |
| D2 | `CONTRIBUTING.md` com ambiente, fluxo de PR, convenções e verificações | ✅ |
| D3 | `.github/PULL_REQUEST_TEMPLATE.md` e `.github/ISSUE_TEMPLATE/` (bug, funcionalidade, links) | ✅ |
| D4 | `.github/CODEOWNERS` com revisão obrigatória em núcleo, segurança, pipeline e docs | ✅ |
| D5 | `docs/adr/` com as decisões de arquitetura (backend, domínio, publicação sem Docker) | ✅ |
| D6 | `CHANGELOG.md` por release e `PENDENCIAS.md` como backlog canônico | ✅ |

---

## 7. Riscos e dependências

| Risco                             | Impacto                            | Mitigação                                                      |
| --------------------------------- | ---------------------------------- | -------------------------------------------------------------- |
| Backend atrasar                   | Bloqueia P0 e boa parte de P1      | Começar pelo contrato OpenAPI e usar mocks como referência.    |
| Token em `localStorage`           | XSS pode roubar sessão             | Migrar para cookie `httpOnly` ou reduzir vida do token + CSP.  |
| Privacidade do mapa               | Exposição de localização real      | Corrigir `applyMapPrecision` e testar cidades desconhecidas.   |
| Regras de engajamento divergentes | Ranking e pontuação inconsistentes | Centralizar regra no backend e cobrir com testes.              |
| Lacunas de observabilidade        | Erros de produção ficam invisíveis | Coletar Web Vitals e erros antes de ampliar o time.            |
| Geocodificação pública            | Bloqueio/limite de uso             | Proxy same-origin com cache/rate limit; contrato já publicado. |

---

## 8. Apêndice — índice de evidências

| Tema                | Arquivo(s)                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| Sessão/auth         | `src/core/stores/auth.store.ts`, `src/core/services/api.client.ts`, `src/core/services/auth.service.ts` |
| Camada HTTP         | `src/core/services/httpFetch.ts`, `src/core/services/httpError.ts`, `src/core/services/tokenRefresh.ts` |
| Engajamento         | `src/mocks/db.ts`, `src/core/services/engagementCalculator.ts`, `server/lib/engagement.ts`           |
| Privacidade do mapa | `src/core/services/locationPrivacy.ts`                                                                  |
| Ambiente            | `.env.development`, `.env.example`, `README.md`                                                         |
| RSVP público        | `src/features/events/PublicRsvpPage.tsx`, `src/mocks/db.ts`                                             |
| Autorização         | `src/core/components/RequireAdmin.tsx`, `src/mocks/db.ts`, `server/lib/authorization.ts`, `server/routes/admin.ts` |
| Feed                | `src/features/feed/`, `server/routes/posts.ts`                                                          |
| Eventos             | `src/features/events/`, `server/routes/events.ts`                                                       |
| Admin               | `src/features/admin/`                                                                                   |
| Perfil/push         | `src/features/profile/`, `src/core/services/push.service.ts`                                            |
| Diretório           | `src/features/directory/`                                                                               |
| Mapa                | `src/features/map/`                                                                                     |
| PWA                 | `vite.config.ts`, `src/sw.ts`, `src/core/services/offlineQueue.service.ts`                             |
| i18n                | `src/core/i18n/`, `src/core/components/LanguageSelector.tsx`                                            |
| SEO                 | `src/core/services/seo.service.ts`, `src/core/config/seoFiles.ts`                                       |
| Observabilidade     | `src/core/services/errorReporter.ts`, `src/core/services/webVitals.ts`                                  |
| Testes/qualidade    | `src/**/*.test.{ts,tsx}`, `e2e/*.spec.ts`, `vite.config.ts`, `scripts/check-bundle-size.mjs`            |
| Geocodificação      | `src/core/services/geocoding.service.ts`, `src/core/hooks/useGeocodeSearch.ts`                          |
| Deploy              | `vercel.json`, `firebase.json`, `public/_redirects`, `deploy/nginx.conf`, `scripts/prepare-deploy.mjs` |
| Backend/API         | `api/index.ts`, `server/app.ts`, `server/routes/`, `server/lib/router.ts`, `server/lib/env.ts`     |
| Autorização/auditoria | `server/lib/authorization.ts`, `server/lib/audit.ts`, `server/routes/admin.ts`                  |
| Banco e migrações   | `server/lib/db.ts`, `db/migrations/001_init.sql`, `scripts/migrate.mjs`, `scripts/seed.ts`          |
| Contrato da API     | `openapi/openapi.json`, `server/routes/contract.test.ts`                                           |
| E-mail transacional | `server/lib/`, `README.md` (registros DNS de envio e de entrada)                                  |
| Chave de API real   | `server/dev/apiDevPlugin.ts`, `server/lib/httpAdapter.ts`, `server/lib/password.mjs`, `scripts/seed.ts` |

> Os números de linha podem mudar com o tempo; use os nomes de arquivos e funções como
> referência principal.

---

## 9. Histórico do documento

| Data       | Alteração                                                                           |
| ---------- | ----------------------------------------------------------------------------------- |
| 18/12/2026 | **Ajustes do chat (relato do titular).** (1) A prévia da caixa de entrada estourava o quadro — agora com corte em 90 caracteres, quebra de linha (word-break) e conteimento CSS (line-clamp 2); a íntegra segue na conversa. (2) O ponto vermelho não surgia no militante porque a entrega dependia do ciclo de 60s do sino — o chat agora dispara **push** nos dois sentidos (abertura e mensagens, respeitando a preferência do usuário), entregando na hora; a contagem do servidor estava correta (sem filtro de tipo). (3) O item de menu do chat exibia a chave crua "nav.chat" (chave ausente no i18n) — agora "Fale conosco" / "Contact us".
| 26/12/2026 | **Portões de permissão da hierarquia (PR 2, contrato v1.8.0).** **Mapa** (GET /members/map): só admin/dirigente — militante recebe 403 no servidor; menu sem o item e rota com guarda nova (RequireGestor). **Perfil de terceiros**: o servidor OMITTE mapPrecision na visualização do militante (contrato: MemberProfile reestruturado com mapPrecision opcional) — o militante vê nome, foto, papel, cidade/UF, bio, áreas e redes, sem engajamento, sem botão de mapa, sem rótulo de precisão. **Engajamento**: chip visível para admin e dirigente (E4 ampliado). Testes novos: mapa 403 para militante, perfil sem/com mapPrecision por papel, visão reduzida no front, menu sem mapa para militante. Tests: npm test 1283/1283. (— decisões do titular: dirigente mantém eventos; localização respeita a precisão escolhida)
| 26/12/2026 | **Hierarquia de papéis — papel dirigente (renomeia coordenador, contrato v1.7.0).** Migration 010: UPDATE de `members.role` e dos snapshots `chat_messages.sender_role` + rebuild das 2 CHECKs. Contrato v1.7.0 (61 ops, enum MemberRole). Decisões do titular: dirigente mantém a gestão de eventos; localização no mapa respeita a precisão escolhida pelo militante (LGPD); diretório em visão reduzida para o militante. PR 2 (portões: mapa 403 para militante, engajamento para dirigente, perfil sem mapPrecision para militante) vem em seguida.
| 18/12/2026 | **Hotfix do chat (F4) — GET /chat/threads retornava 500 para todos.** O `ORDER BY COALESCE(last_message_at, t.updated_at)` usava **alias de SELECT dentro de expressão**, que o Postgres não aceita ("column does not exist" — reproduzido em produção com EXPLAIN; passou nos testes unitários porque o DB é mockado). Corrigido com subconsulta derivada (ordenação por `s.last_message_at`), validada com EXPLAIN nos dois caminhos (militante com filtro, organização sem).
| 17/12/2026 | **PWA corrigido — prompt de atualização em loop eliminado e instalação recuperada (relato do titular).** **Diagnóstico do loop**: (1) com 13 deploys da sprint, o navegador ficava N versões atrás e **cada clique em "Atualizar" avançava só uma** — o prompt reaparecia até alcançar a última (e a checagem do navegador após o reload já encontrava a próxima pendente); (2) o modo `prompt` tratava a versão do SW como versão do app, mas a casca é **network-first** com assets content-hashed — o app já rodava a versão nova em cada visita, tornando o prompt redundante. **Correção**: `registerType: 'autoUpdate'` + `skipWaiting()` no install — o SW novo ativa sozinho, **sem prompt e sem recarregar a página no meio de uma ação** (`onNeedReload` suprimido de propósito; a próxima visita já nasce na versão nova). `UpdatePrompt` removido (obsoleto); o registro do SW subiu para a raiz (`App.tsx`). **Instalação**: o `beforeinstallprompt` era capturado **dentro do AppLayout** (pós-login) — disparava cedo, antes de haver ouvinte, e se perdia; agora é capturado **na raiz** (`useInstallPromptListener` + store, sem `preventDefault` — o botão nativo do navegador segue disponível) e o `InstallBanner` montou-se no `App.tsx`. **iOS**: o evento não existe nessa plataforma — o banner mostra a instrução manual (Compartilhar → "Adicionar à Tela de Início"). Tests: `npm test` **1235/1235** · a11y 10/10 · bundle 227,3 kB gzip. |
| 17/12/2026 | **C7 entregue — fila offline consumida (fecha a Trilha C e as pendências técnicas da sprint).** As mutações de **criar/editar publicação, comentários e RSVP** agora enfileiram quando `navigator.onLine=false` (novo `isOffline()`/`queueMutation()` no `offlineQueue.service`); a fila é persistida e sobrevive a recargas. O **flush ao voltar a rede** (evento `online` ou pedido do Service Worker) invalida feed e eventos — o estado real aparece sem recarregar. Decisão de projeto: enfileirar **apenas offline de verdade** — erros 5xx continuam exibindo erro com retry manual (comportamento da C5, evita duplicar a publicação no reenvio). Feedback na UI: contador "{{count}} ações aguardando conexão" no cabeçalho, formulário limpo e comentário otimista permanece até sincronizar; RSVP offline mostra "sua confirmação foi anotada…". E2E `e2e-api/fila-offline.spec.ts` (opt-in `DATABASE_URL`, modelo C5) valida o ciclo completo com `context.setOffline(true/false)`. Tests: `npm test` **1236/1236** · a11y 10/10 · bundle 227,6 kB gzip. |
| 17/12/2026 | **F4 entregue — chat assíncrono militante ↔ secretaria (Trilha F).** Migration 009: `chat_threads` (UNIQUE em member_id — **um canal contínuo**, status open/closed) + `chat_messages` (snapshot de remetente: nome + papel; conteúdo ≤1000 com CHECK). Contrato **v1.4.0** (61 ops): `ChatThread`/`ChatMessage`/`ChatMessageInput` + `POST`/`GET /chat/threads` (militante vê a própria; organização vê todas, com nome e prévia da última mensagem) + `GET`/`POST /chat/threads/{threadId}/messages` (participante ou organização; 404 para terceiro; 409 se encerrada para militante). Servidor: abertura **idempotente** (200 se já existe), mensagem do militante notifica admin/coordenadores, resposta da organização notifica o militante (F5, tipo `chat`, url `/chat`). Front: página `/chat` no menu — militante abre/acompanha a conversa; organização tem **caixa de entrada** (lista por atividade recente + resposta); balões próprios alinhados à direita; notificação mostra "X abriu um chat" ou "X te enviou uma mensagem: …". Tests: `npm test` **1233/1233** (12 novos de chat no servidor + 2 da página) · a11y 10/10 · bundle 227,5 kB gzip. |
| 17/12/2026 | **F3 entregue — interações do admin com militantes (Trilha F).** Migration 008: `member_interactions` (id, `admin_id` FK SET NULL, **`admin_name` snapshot** — o histórico sobrevive à remoção do admin, padrão da 001, tipo `ligacao`/`encontro`/`reuniao` com CHECK, notes ≤1000, `occurred_at` com índice decrescente). Contrato **v1.3.0** (57 ops): `InteractionType`/`MemberInteraction`/`InteractionInput` + `POST`/`GET /members/{memberId}/interactions` (organização/admin, 403 para militante). Servidor: registro com auditoria (`member.interaction.create`), notificação ao militante via F5 (`interacao`, payload com tipo + trecho, url `/perfil`), histórico mais recente primeiro. Front: seção **"Mobilização individualizada"** no perfil de terceiros só para admin/coordenador (form com tipo, data `datetime-local` e anotações + histórico com chip do tipo, data e quem registrou); notificação mostra "A secretaria registrou uma ligação com você: …". Tests: `npm test` **1219/1219** · a11y 10/10 · bundle 227,0 kB gzip. |
| 16/12/2026 | **F2 entregue — áreas de interesse com notificação de eventos (Trilha F).** Migration 007: catálogo `interest_areas` (8 áreas: cultura, esportes, formação, movimento de mulheres, movimento negro, movimento sindical, juventude, lgbtqia+), `member_interests` (N:N com FK) e `events.area_slug`. Contrato **v1.2.0**: `InterestArea`/`SocialLinks` como schemas, `Member.interests`, `Event.area`, `OnboardingInput.interests` — e fechado o **gap da F1** (`socialLinks` não estava declarado no contrato). Servidor: `PUT /members/me` aceita interesses (troca total atômica; `undefined` mantém, array limpa), `login`/`register`/`/auth/me` devolvem interesses, `POST/PUT /events` validam `area` contra o catálogo (`server/lib/interestAreas.ts`). **Disparo** (`server/lib/eventNotifications.ts`, never-fail): ao criar evento com área, militantes interessados recebem `evento_interesse` e quem mora até **200 km** (haversine) recebe `evento_proximidade` — sem duplicar quem já foi notificado por área; organizador excluído. Front: seleção por chips no onboarding, chips nos dois perfis, seletor de área no formulário de eventos (admin) e chip no detalhe do evento. Tests: `npm test` **1212/1212** · a11y 10/10 · bundle 227,1 kB gzip. |
| 16/12/2026 | **Trilha F em andamento — F5 (base) e F1 entregues (PRs #90/#91/#92).** **F5**: migration 005 (`notifications`), contrato 55 ops (`GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`), gerador `server/lib/notifications.ts` (never-fail), disparos em comentário e curtida, sino com badge e página `/notificacoes` — aplicada em produção e **confirmada pelo titular**. **F1**: migration 006 (colunas `instagram_url`/`facebook_url`/`x_url`/`linkedin_url` em `members`), `Member.socialLinks` no contrato, validação https + domínio da rede no `PUT /members/me`, ícones clicáveis no perfil próprio e no de terceiros. **Refinamento do titular**: os campos passam a pedir **apenas a conta** (prefixo pré-preenchido `instagram.com/`, `facebook.com/`, `x.com/`, `linkedin.com/in/`; `@` descartado; utilitário `src/core/utils/social.ts` extrai/monta URLs) e o **perfil de terceiros** exibe os ícones. **Fix do sino**: "marcar todas como lidas" não zerava o ponto vermelho (a mutação invalidava só `['notifications']`, não a chave do sino `['notifications-unread']`). `login`/`register`/`/auth/me` passam a devolver `socialLinks` (senão os campos voltavam vazios ao recarregar). Tests: `npm test` 1202 → **1208/1208**, a11y E2E 10/10. |
| 13/12/2026 | **Trilha E entregue (E1–E9, PRs #84/#85/#86/#87) — ajustes pedidos pelo titular.** **E1**: prompt de atualização do PWA montado globalmente (inclusive no login, onde o usuário ficava preso com o SW antigo), botão "Depois" dispensa o aviso e `controllerchange` garante a efetivação do clique. **E2**: nome/foto do autor clicáveis no feed abrem modal com o perfil (`AuthorProfileModal` — foto em largura total no mobile, bio e localização abaixo, fallback para iniciais). **E3**: o diálogo de edição de publicação agora tem o mesmo fluxo de fotos da criação (adicionar/remover, upload via `POST /media`; o backend já aceitava `imageUrls`). **E4**: o nível de engajamento (bronze/prata/ouro) é exibido **apenas para administradores** — `EngagementChip` condicionado ao papel (6 pontos de uso corrigidos de uma vez) e o progresso de gamificação restrito ao admin; os pontos continuam no contrato. **E5**: `deletePostHandler` em transação **estorna a pontuação** da publicação excluída (remove os `engagement_events` do autor e decrementa o total materializado) — antes o autor mantinha os +3 (reproduzido pelo titular). **E6**: o mascaramento `district` **não substitui mais o ponto real pelo centroide da capital/estado** (que colocava o marcador a centenas de km para quem mora no interior — reproduzido: Irecê/BA aparecendo no centro da Bahia) — agora desloca o **ponto real** por 0,25–0,5 km; e o **"Minha localização" preenche o endereço automaticamente** via geocodificação reversa (nova operação `GET /geocode/reverse`, 52ª do contrato, com o mesmo proxy/cache/rate limit do /search). **E7**: a simulação "500 pontos (teste de performance)" foi removida do Mapa (ferramenta de desenvolvimento). **E8**: rebranding para **Partido Comunista do Brasil** (`appConfig`, `VITE_PARTY_NAME`, `openapi.json`, páginas legais e i18n). Tests: `npm test` **1196/1196** ✅ · locationPrivacy 7 · geocode 12 · a11y E2E 10/10 ✅. |
| 13/12/2026 | **Acesso, e-mail e push provados em produção pelo titular — entrega fechada.** A causa raiz do acesso em modo demonstração era a variável `VITE_USE_MOCKS=true` no painel do Vercel (que vence o `.env.production` no build) — removida pelo titular; o bundle passou a embutir `VITE_USE_MOCKS:"false"` + `VITE_API_BASE_URL:"/api"` (provado por inspeção do bundle). LoginPage: o aviso estático de demonstração e os atalhos mock agora só aparecem em modo mock (#80) e a página exibe o **ambiente resolvido em execução** ("API real (/api)" vs "demonstração") (#81). O titular criou conta real, recebeu o e-mail de boas-vindas (Resend ✅), publicou e **recebeu a notificação push real** disparada por comentário de outro usuário (web-push + VAPID ✅). Resíduos de teste do diagnóstico removidos. Pendências operacionais restantes do titular: nenhuma bloqueante (branch de teste do Neon permanente + o passo do CI no PR de release, documentados). Próxima sprint: **Trilha F — engajamento e comunicação (F5 → F1 → F2 → F3 → F4)**, antes da C7. |
| 08/12/2026 | **Trilha C encerrada (C1–C6 ✅) e próxima sprint definida: C7 — consumir a fila offline.** Com a C5, todas as operações e evoluções da trilha C estão em produção (v0.5.2). A C5 revelou que a fila offline (P1-09) existe como serviço (`runOrQueueMutation`) mas **nenhum fluxo do app a consome** — mutações sem rede falham com estado de erro em vez de enfileirar. Registrada como **C7** na Trilha C (próxima sprint): ligar `runOrQueueMutation` ao criar/editar publicação, RSVP e comentários, com E2E do ciclo offline → volta → sincronização. Linhas entregues (C2, C4, C5) removidas da tabela; pendências operacionais do titular (VAPID, Resend, branch permanente do Neon) documentadas fora do backlog técnico. |
| 08/12/2026 | **C5 entregue — E2E com injeção de falhas contra a API real (fecha a Trilha C).** Nova suíte Playwright (`playwright.api.config.ts` + `e2e-api/falhas.spec.ts`, script `npm run test:e2e:api`): o dev server sobe **front + API no mesmo domínio** (ADR 0004, `--mode integration`) contra uma branch de **teste** do Neon, e as falhas são **injetadas na borda do navegador** (`page.route`): 500 no feed (estado de erro + retry recupera), conexão abortada, **401 persistente inclusive no `/auth/refresh`** (o front renova a sessão, re-tenta e, sem recuperação, encerra a sessão — a LoginPage exibe o aviso de sessão expirada), 429 na publicação (mensagem exibida, rascunho preservado) e 5xx na publicação (erro exibido; o retry publica sem duplicar). O spec cria o próprio usuário pela API (o seed não define senha — opt-in `SEED_PASSWORD`) e conclui o onboarding antes dos fluxos. **Achado registrado**: a fila offline (`runOrQueueMutation`, P1-09) está implementada como serviço, mas **nenhum fluxo do app a consome** — mutações offline hoje falham com estado de erro; virou backlog (nova linha na Trilha C). Suíte roda **opt-in** por `DATABASE_URL` (o CI segue verde sem banco) e usa o Chrome/Edge local via `PLAYWRIGHT_CHANNEL=chrome`. Tests: `e2e-api/falhas.spec.ts` (5), `npm test` **1193/1193**. |
| 08/12/2026 | **C4 provada em produção — duas releases automáticas e mais um gap de contrato fechado.** O workflow `release-please` criou e, mesclados, publicaram **v0.5.0** (feat/fix da C2–C4) e **v0.5.1** (fix abaixo): changelog em pt-BR, version do `package.json`, tag e GitHub Release automáticos. Detalhe operacional: commits do `GITHUB_TOKEN` **não disparam CI**, então o PR de release nasce sem o check obrigatório — o fechamento usa um commit vazio na branch do release para disparar o CI antes de mesclar (repetir a cada release, ou trocar o token do release-please por um PAT em secret no futuro). A **nova branch de teste do Neon** (oferecida pelo titular) revalidou a suíte viva — **14/14**, incluindo os testes novos da C2 — e na primeira execução **pegou mais um gap de contrato**: `POST /events` montava a resposta à mão e não incluía `waitlistCount`/`hasWaitlist` (obrigatórios desde a C2.3) — o `eventSchema.parse` do front rejeitava toda criação de evento em modo API (PR #67). O handler agora responde pelo mesmo caminho dos demais mutantes (reler da gravação, com `201`). |
| 07/12/2026 | **C4 entregue — logs correlacionáveis, runbook de observabilidade e release contínuo (release-please).** **Logs**: toda resposta agora devolve **`x-request-id`** (ecoa o `x-vercel-id` da Vercel; fora dela é UUID gerado por requisição) — o mesmo id da linha `api.request` do log, fechando a correlação suporte ↔ log; o log ganhou **`memberId`** (decodificação best-effort do token, sem nunca falhar a requisição). **Dashboards**: `docs/observabilidade.md` documenta o uso do painel de Logs da Vercel como dashboard operacional (filtros por nível, endpoint, latência, titular e `requestId`) — as métricas de produto já são servidas pela API (`/admin/summary`, `/admin/metrics`, B6). **Release contínuo**: workflow `release-please` (ação oficial, `GITHUB_TOKEN`) — PRs `feat`/`fix` mesclados em `main` alimentam automaticamente o PR de release com `CHANGELOG.md` + `version` do `package.json` (seções em pt-BR, mesmo estilo do changelog manual); ao mesclar, tag `vX.Y.Z` + GitHub Release. Manifest parte de `0.4.0`; a versão do **contrato** permanece independente (acompana mudanças de contrato, guardada por teste). Tests: `server/app.test.ts` (22 — eco do header, geração de id, `memberId` no log, robustez com token quebrado). |
| 07/12/2026 | **Fix pós-validação: contagem de capacidade do RSVP de membros inclui os RSVPs públicos (PR #63).** A validação viva da C2 em produção achou um overbooking **entre fluxos** (bug pré-existente da B7.3): o fluxo de membros contava só `rsvps` confirmados + `base_rsvp_count` — um RSVP público ocupava a vaga e o membro seguinte era **confirmado por cima** (o fluxo público, que soma as duas fontes, estava certo). A contagem dentro do lock agora soma as mesmas fontes do fluxo público; com o evento lotado, o membro vai para a fila (C2.3). O teste de corrida da suíte foi reescrito para o novo espaço de desfechos (público vence → membro na fila; membro vence → público 409; no banco, 1 ocupação, nunca 2). **Validação em produção: 9/9** (evento de capacidade 1: público ocupa → membro na fila com `hasWaitlist`/`waitlistCount`/linha `waiting` no banco → sai da fila → resíduos limpos). |
| 07/12/2026 | **C2.3 — fila de espera FIFO no RSVP de membros (contrato + front + servidor).** Com vagas esgotadas, `POST /events/:eventId/rsvps` **não rejeita mais**: o membro entra na fila (`rsvps.status = 'waiting'`, migration `004` que estende o CHECK) e a resposta continua sendo o `Event`, agora com **`waitlistCount`** e **`hasWaitlist`** (novos campos obrigatórios no contrato). Ao cancelar uma presença **confirmada**, o primeiro da fila é **promovido na mesma transação** (lock da linha do evento, FIFO por `created_at`) — recebe os +5 de engajamento na promoção e o **e-mail de confirmação** ("vaga abriu para você"). Quem está na fila: não pontua, não aparece na lista de inscritos (`GET /events/:id/attendees` exclui `waiting` nos dois lados), não faz check-in. Sair da fila usa o mesmo `DELETE` (sem promoção). O fluxo **público** mantém `409 event_full` (sem fila para anônimos — documentado). Front: `EventDetailPage` com botão "Entrar na fila de espera"/"Sair da fila", chips "Na fila de espera", contador na barra de capacidade e avisos; `EventCard` idem; i18n pt/en; mocks com paridade total (fila, promoção e pontos). Suíte de integração **não executada nesta fatia**: a branch de teste do Neon expirou (auto-delete 24 h) — recriar para rodar (nunca contra produção). Tests: `server/routes/events.test.ts` (37 — fila no POST, promoção FIFO no DELETE com e-mail), `src/mocks/db.crud.test.ts` (21), `EventDetailPage.test.tsx` (27), `npm test` **1189/1189**. |
| 07/12/2026 | **C2.2 — confirmação de RSVP chega por e-mail (Resend).** Nova infra de e-mail transacional: `server/lib/email.ts` chama a **API REST do Resend direto com `fetch`** (sem SDK), com as mesmas regras do push (C3): sem `RESEND_API_KEY`/`EMAIL_FROM` no ambiente o envio fica **desligado com aviso** (dev/CI/suíte seguem verdes) e **falha nunca quebra a operação principal** (timeout de 5 s, erro logado). Os dois fluxos de RSVP mandam a confirmação — **membro** (`POST /events/:eventId/rsvps`) e **público** (`POST /public/events/:publicToken/rsvps`, que tem o e-mail do consentimento LGPD) — sempre **depois do commit** da transação (nunca dentro do lock) e apenas em confirmação nova (o caminho idempotente não reenvia). O modelo (`rsvpConfirmationEmail`) escapa HTML do input (nome/título), formata a data no fuso do evento e linka `/eventos/:id` com `APP_PUBLIC_URL` (padrão: domínio canônico do contrato). Para a entrega real em produção, o titular precisa garantir `RESEND_API_KEY` + `EMAIL_FROM` no Vercel (o domínio do remetente precisa estar verificado no Resend). Tests: `server/lib/email.test.ts` (5), `server/routes/events.test.ts` e `public.test.ts` (e-mail afirmado nos happy paths). |
| 07/12/2026 | **C2.1 — capacidade do RSVP de membros agora é atômica de verdade.** O comentário do schema (`001_init.sql`) já descrevia a técnica ("transação após `SELECT … FOR UPDATE` na linha do evento"), mas o handler de membros (`createRsvpHandler`) só fazia um `COUNT` solto fora de transação — duas confirmações concorrentes liam a mesma contagem e as duas inseriam (**janela de overbooking real**; o fluxo público da B7.5 já fazia certo). O handler agora roda na mesma técnica do fluxo público: transação + `SELECT … FOR UPDATE` na linha do evento + contagem + inserção + pontos de engajamento dentro do mesmo lock; revalidação autoritativa do evento dentro da transação (cancelamento concorrente entre a checagem inicial e o lock vira `404`, não vaga fantasma). Prova viva na suíte: evento de capacidade 1 com RSVP de membro e RSVP público correndo em `Promise.allSettled` — exatamente um vence (o outro leva `409 event_full`) e o banco termina com **1 ocupação, nunca 2**. Suíte viva: **13/13**. Tests: `server/routes/events.test.ts` (36 — lock + contagem + inserção afirmados no SQL). |
| 06/12/2026 | **Sprint C6 entregue — proxy de geocodificação com cache compartilhado e rate limit (P2-06 fechado).** `GET /geocode/search` deixa de ser `501` — o browser **nunca** fala com o Nominatim (a CSP nem permite): a busca vai autenticada ao proxy, que aplica, em ordem: **cache compartilhado** (tabela `geocode_cache`, migration `003`, comum a todas as instâncias serverless, TTL de 7 dias, higiene de expirados a cada gravação), **rate limit por membro** (janela deslizante de 30 req/min → `429 rate_limited`) e a **política do Nominatim** (`User-Agent` identificável `MilitanciaConectada/1.0 (+…; contato@…;)`, chamadas serializadas com no máximo 1 req/s por instância, `accept-language=pt-BR`, timeout de 8 s, falha → `503 geocoding_unavailable`). Provedor configurável por `GEOCODE_PROVIDER_URL` (padrão Nominatim; aceita mirror self-hosted com a mesma API). Resultados mapeados ao contrato (`{label, lat, lng}`), itens inválidos filtrados. Front e mocks intocados — o contrato já era cumprido pelo `geocoding.service.ts`. **Com a C6, o roadmap de operações do contrato está completo: não há mais nenhuma rota em `501`** (o teste de rotas pendentes agora afirma a ausência). Suíte viva: **12/12**. Tests: `server/routes/geocode.test.ts` (7), `npm test` **1181/1181**. |
| 06/12/2026 | **Sprint C3 entregue — Web Push real: assinaturas persistidas + envio assinado no servidor.** `POST /push/subscriptions` e `DELETE /push/subscriptions` saem do `501` (C3.1): a assinatura do navegador (`endpoint` + chaves `p256dh`/`auth`) é gravada com **upsert por `endpoint`** (UNIQUE — um navegador é uma assinatura) e a remoção é idempotente com guard de dono (LGPD: `ON DELETE CASCADE` com a conta). O **envio** fica em `server/lib/push.ts` com `web-push@4` (C3.2): par VAPID do ambiente (`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` — opcionais: sem o par o envio fica desligado com aviso e dev/CI/suíte seguem verdes), **opt-in** por `notification_preferences.push_enabled` (JOIN — sem linha, sem push), timeout de 5 s por entrega e higiene de assinaturas mortas (`404`/`410` do push service → remoção da fila). Primeiro gatilho real: **comentário na sua publicação** (`POST /posts/:postId/comments` notifica o autor; auto-comentário e autor excluído não notificam; falha de push nunca quebra a resposta). O front já estava pronto (`push.service.ts` assina o `PushManager` com `VITE_VAPID_PUBLIC_KEY`; o SW mostra `{title, body, url, tag}` e abre a rota no toque). Pendência do titular para ativar a entrega em produção: configurar as chaves VAPID no Vercel (`VITE_VAPID_PUBLIC_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`). Suíte viva: **11/11**. Tests: `server/lib/push.test.ts` (6), `server/routes/push.test.ts` (10), `server/routes/posts.test.ts` (+1), `npm test` **1174/1174**. |
| 06/12/2026 | **Sprint C1 entregue — upload real de mídia com persistência.** `POST /media` deixa de ser `501`: recebe a imagem como data URL base64 (formato do contrato, o mesmo que o front já comprime em WebP ≤ 5 MB), valida (`415` contentType não-imagem, `413` acima de 5 MB decodificados, `400` base64 inválido), grava os **bytes** na tabela `media` (migration `002_media_bytes.sql`, coluna `data bytea`) e devolve `{url}` pública. Nova operação no contrato: **`GET /media/{mediaId}`** (serviço de arquivo, pública e sem auth — o `<img>` carrega a URL sem cabeçalho; id aleatório não enumerável, `Cache-Control: public, immutable` + `X-Content-Type-Options: nosniff`). O avatar (`POST /members/me/avatar`) passa a gravar no storage e guardar a **URL** em `members.avatar_url` — as respostas de perfil deixam de carregar o base64 inteiro; o avatar anterior que veio do storage é removido na troca (data URLs antigas continuam válidas). Storage escolhido: **Postgres** (decisão do titular) — zero configuração nova e a suíte de integração segue rodando só com `DATABASE_URL`; a abstração `media.url` permite migrar para Vercel Blob depois sem tocar no front. Suíte viva: **10/10** (novo teste: upload → `GET` público devolve os bytes → a URL funciona como foto de publicação). Tests: `server/routes/media.test.ts` (11), `server/routes/members.test.ts` (48), contrato com 51 operações. |
| 06/12/2026 | **Fix de paridade (4º gap achado pela suíte viva): `GET /auth/me` devolvia `Session`
  em vez de `Member`.** A primeira execução da suíte B7.6 contra um banco de teste real
  falhou no teste de revalidação de sessão: o handler montava o corpo com
  `buildSessionBody()` (`{ token, member }`), mas o contrato define `Member` — o front
  (`fetchProfile`) faz `memberSchema.parse(data)` direto no corpo, então o
  `SessionRevalidation` falhava em silêncio (ZodError não é "unauthorized": não deslogava,
  mas o perfil nunca revalidava). Corrigido no servidor (retorna
  `mapMemberToSessionBody(row)`), com teste protegendo o shape (`body.id` e ausência de
  `token`); login/refresh seguem devolvendo `Session`. Suíte viva rodada contra a branch de
  teste do Neon: **9/9 testes** (as9 passaram após o fix; antes8/9). Tests:
  `server/routes/auth.test.ts` (25). |
| 06/12/2026 | **Seed aplicado em produção e E2E da B7.3 reexecutado — 0 falhas.** O seed idempotente
  (não-destrutivo) rodou no Neon de produção com `SEED_ADMIN_EMAIL=admin@militancia.org`:
  20 militantes, 12 publicações, 4 comentários, 8 eventos e 433 eventos de engajamento, e a
  conta `admin@militancia.org` foi promovida de `militante` para `admin`. Com isso o
  validador da B7.3 (`validate-b73-e2e.mjs`) cobriu o caminho feliz completo contra a API
  real: 19 verificações de posts (criar/editar/excluir/curtir/comentar/denunciar + guard de
  autoria 403) e 10 de gestão de eventos (criar, editar, inscritos, cancelar, auditoria) —
  **0 falhas e 0 avisos** (antes o guard 403 respondia por `militante`). O E2E deixou
  resíduo em produção (evento cancelado de validação, denúncia e entradas de auditoria),
  pendente da mesma limpeza decidida para os demais dados de teste. A suíte viva da B7.6
  segue aguardando um banco de **teste** (branch descartável do Neon) — nunca roda contra
  produção. |
| 06/12/2026 | **Sprint B7.6 entregue — suíte de integração front ↔ API real.** `tests/integration/
  front-api.itest.ts` (9 testes) sobe a API verdadeira (`createApiHandler` + `node:http`,
  porta 4318) e chama os serviços reais do front com `VITE_USE_MOCKS=false`: auth,
  diretório, feed, eventos, RSVP público, perfil/avatar/preferências/exportação LGPD,
  troca de senha e logout. Opt-in por `DATABASE_URL` (`describe.runIf`): sem a variável o
  `npm test` nem enxerga o arquivo (include isolado no modo `--mode integration`), e o CI
  segue verde sem banco. A camada `vite.config.ts`/`tsconfig.integration.json`/`.env.integration`
  força `useMocks=false` + `apiBaseUrl=http://127.0.0.1:4318/api` (validado em `beforeAll`).
  A suíte achou e corrigiu **3 gaps de paridade**: `HttpError` sem `response.data.message`
  (gap da B7.5), `city` mais estrito que o contrato/mock (quebrava registro, login,
  `/auth/me` e o diretório com `city: ''`) e RSVP/check-in devolvendo `{message, code}`
  em vez do `Event` do contrato (agora via `eventUpdatedResponse`, incluindo idempotentes).
  Tests: `server/routes/events.test.ts` (36, 6 atualizados). Próxima = C1/C6 (mídia,
  geocodificação) — restam 4 operações em `501`. |
| 06/12/2026 | **Sprint B7.5 entregue — RSVP público (sem login).** `GET /public/events/:publicToken`
  e `POST /public/events/:publicToken/rsvps` saíram do `501`: a página de RSVP
  compartilhável renderiza contra a API real. O GET devolve o `Event` completo do contrato
  (cancelado inclusive, com `status` para a página avisar) sem observador autenticado
  (`hasRsvp`/`checkedIn` = `false`), com `rsvpCount` = base + membros confirmados + públicos
  (`loadEventRsvpCounts`, extraída de `loadViewerEventState`). O POST valida input (`400`),
  token (`404`), evento cancelado (`409`), vagas esgotadas (`409`) e e-mail duplicado
  (`409`), com **capacidade atômica**: transação após `SELECT ... FOR UPDATE` na linha do
  evento (o lock serializa concorrência e a checagem de duplicado), gravando consentimento
  LGPD (`consent_given_at` + versão `2026-11-01`). Rate limit por IP em memória
  (10 tentativas/10 min → `429`). Registrado também o gap de UX em modo API (o `HttpError`
  não promove `response.data.message`) — resolvido junto com a B7.6. Tests:
  `server/routes/public.test.ts` (14, novo). **Restam 4 operações** em `501` (mídia,
  geocodificação e push); próxima = B7.6 (suíte de integração). |
| 06/12/2026 | **Fix de paridade: opcionais do `Member` omitidos em vez de `null`.** A validação E2E
  da B7.4 expôs que `GET /auth/me` (e login/register/refresh) devolviam `"avatarUrl": null`
  e `"bio": null`: o `memberSchema`/`sessionSchema` do front usam `z.string().optional()`
  (aceita a chave ausente, **rejeita `null`**) e o schema `Member` do contrato não inclui
  esses campos em `required` — só `type: string`. Login e revalidação de sessão de qualquer
  conta sem foto/bio (ex.: `admin@militancia.org`) quebrariam em modo API.
  `GET /members/:memberId` tinha o mesmo problema com `avatarUrl`/`bio`/`contact`
  (`mapToProfile`). Corrigido nos dois serializadores com `?? undefined`, que o
  `JSON.stringify` **omite** — paridade com o mock e com os demais serializers (feed,
  eventos, diretório, admin, audit e attendees já usavam spread condicional). Tests: +2 de
  regressão (`auth.test.ts` e `members.test.ts`, ambas as direções). |
| 06/12/2026 | **Sprint B7.4 entregue — perfil e direitos LGPD da API real.** As 7 operações de
  perfil saíram do `501`: `POST /members/me/avatar`, `DELETE /members/me/avatar`,
  `POST /members/me/password`, `GET /members/me/export`,
  `GET`/`PUT /members/me/notification-preferences` e `DELETE /members/me`. O avatar é
  gravado como data URL em `members.avatar_url` (formato do mock; storage real fica para
  a C1) com limite de 5 MB medido **decodificado** (`413` acima dele). A troca de senha
  confirma a atual com o `verifyPassword` do login (`401`) e audita
  `member.password.change` na mesma transação. A exportação monta o `PersonalDataExport`
  reaproveitando `hydratePosts`, `toEvent` e `loadViewerEventState` (exportados), para o
  formato não divergir do feed. `DELETE /members/me` anonimiza **na mesma transação**:
  e-mail sentinela `deleted+<id>@anon.invalid`, conteúdo publicado sai do feed e perde o
  autor (snapshot preserva o id), sessões revogadas, push/preferências/tokens/mídia/
  engajamento apagados e auditoria `member.delete` com o nome original. Sem migração
  nova: o schema já previa sentinela, `deleted_at`, `notification_preferences` e
  `ON DELETE SET NULL` nos snapshots. Tests: `server/routes/members.test.ts` (46, +30).
  **Restam 6 operações** em `501` (RSVP público, mídia, geocodificação e push). |
| 06/12/2026 | **Sprint B7.3 entregue — escrita P0 da API real.** As 10 operações de escrita saíram
  do `501`: `POST /posts`, `PUT /posts/:postId`, `DELETE /posts/:postId`,
  `POST /posts/:postId/likes`, `POST /posts/:postId/comments`, `POST /posts/:postId/reports`,
  `POST /events`, `PUT /events/:eventId`, `GET /events/:eventId/attendees` e
  `POST /events/:eventId/cancellation`. Edição e exclusão de publicação são **só do
  autor** (`403` para os demais) e a exclusão é **lógica** (o conteúdo sai do feed e
  continua disponível para a moderação). A gestão de eventos é do grupo de
  **organização**: `requireOrganizer` (novo em `server/lib/authorization.ts`) aceita
  `admin` e `coordenador` e devolve `403` para o `militante`; criar, editar e cancelar
  evento ficam na trilha de auditoria, na mesma transação da gravação.
  `server/lib/engagement.ts` ganhou `recordEngagementEvent`: grava o evento de
  engajamento e atualiza o total materializado `members.engagement_points` na mesma
  transação (sem isso o diretório em modo API mostraria o total do *seed*, congelado),
  com o teto de **+10 interações por dia** conferido no banco em UTC.
  Tests: `server/routes/posts.test.ts` (27), `server/routes/events.test.ts` (36),
  `server/lib/engagement.test.ts` (22) e `server/lib/authorization.test.ts` (14).
  **Restam 13 operações** em `501` (perfil, RSVP público, mídia, geocodificação e push). |
| 05/12/2026 | **Sprint B7.2 entregue — leitura P0 da API real.** As 4 operações de leitura
  saíram do `501`: `GET /members` (diretório paginado com busca, filtros e facetas de
  cidades), `GET /posts` (feed paginado, só com publicações publicadas), `GET /events`
  (lista com busca, cidade, categoria e período) e `GET /events/:eventId` (detalhe).
  `server/lib/pagination.ts` centraliza a normalização de `page`/`pageSize` — o servidor
  não confia no cliente. O feed carrega fotos, comentários e curtidas em lote (uma
  consulta por tipo), evitando `N+1`. O termo de busca escapa os curingas do SQL.
  Tests novos: `server/routes/posts.test.ts` (8) e `server/lib/pagination.test.ts` (9),
  mais 19 adicionados em `members.test.ts` e `events.test.ts`. **Restam 23 operações** em
  `501`. |
| 05/12/2026 | **Sprint B7.1 entregue — fundação da chave de API real.** O dev server do Vite passa a
  montar a API em `/api`, na mesma origem do front (`server/dev/apiDevPlugin.ts`), com a
  ponte Node ↔ Web Platform em `server/lib/httpAdapter.ts` — a mesma topologia de produção
  (ADR 0004), sem CORS e com o cookie `httpOnly`/`SameSite=Lax` funcionando igual em dev.
  Diagnosticados e resolvidos os dois bloqueios que impediam o login contra a API real:
  **(a)** o seed nunca gravava `password_hash`, então as contas demo não conseguiam entrar —
  o hash scrypt foi extraído para `server/lib/password.mjs` (`.mjs`, como `database-url.mjs`,
  para o seed rodar direto no Node) e a senha virou **opt-in** via `SEED_PASSWORD` (sem a
  variável o seed não toca em `password_hash`); **(b)** não havia como rodar a API fora da
  Vercel. A B7 foi **subdividida em B7.1–B7.6** depois de medir o gap real: **27 operações
  ainda respondem `501`** e são exatamente as que o front usa no feed, nos eventos, no
  diretório e no perfil. Tests novos: `tests/http-adapter.test.ts` (9) e
  `tests/password.test.ts` (5). |
| 05/12/2026 | **Sprint B6 entregue — autorização e auditoria no servidor.** `server/lib/authorization.ts`
  confere o papel **no banco** (`members.role`, não o token) e devolve `401` sem sessão
  válida ou `403` para papel insuficiente em todas as 8 rotas de `/admin`; `server/lib/audit.ts`
  grava as ações sensíveis na tabela `audit_log` **na mesma transação** da alteração (troca de
  papel, resolução de denúncia, moderação de publicação), com IP, user-agent e id da requisição,
  e `GET /admin/audit` expõe a trilha (mais recentes primeiro). As 8 operações do painel
  saíram do `501`: `getAdminSummary`, `listAdminMembers`, `updateMemberRole`, `listReports`,
  `updateReport`, `moderatePost`, `getAdminMetrics` e `listAuditEntries`. Tests novos:
  `server/routes/admin.test.ts` (28), `server/lib/authorization.test.ts` (10) e
  `server/lib/audit.test.ts` (8). Baseline: 1004 testes em 119 arquivos, cobertura 90,55% /
  80,04% / 91,81% / 92,04%, lint e build limpos, bundle em 220,3 kB gzip. B2–B5 concluídas;
  a próxima entrega é a **B7** (virar o front para a API real), que não depende de ação do
  titular. |
| 05/12/2026 | **E-mail de entrada resolvido** (Trilha A concluída): o apex `lulafreire.com.br` passou
  a ter os registros `MX 0 mx1.forwardemail.net` e `MX 20 mx2.forwardemail.net` mais o TXT
  `forward-email=luizalbertofreire@gmail.com` (catch-all, Forward Email plano Free) —
  `contato@lulafreire.com.br` agora recebe e encaminha para o Gmail pessoal. Confirmado com
  envio real de teste e verificado nos resolvers 1.1.1.1, dns.google e 9.9.9.9. |
| 04/12/2026 | Runtime **fixado no Node 26** (`engines.node = 26.x`), alinhando build, CI e produção: antes o CI rodava em Node 22 e a Vercel resolvia o intervalo `>=22.12.0` para "a versão mais recente" (26), então produção ≠ CI e o runtime derivaria sozinho na próxima major. O `localStorage` do ambiente de teste foi corrigido (o Node 26 expõe um global nativo que sombreia o `Storage` do jsdom e derrubava 209 testes de uma vez). Trilha A concluída (A1–A5, A7): domínio canônico no ar com TLS válido, `robots.txt`, `sitemap.xml`, RSVP público, manifest e Service Worker respondendo **200**. Release `v0.4.0`. |
| 03/12/2026 | Domínio `lulafreire.com.br` **verificado no Resend** (região de envio `sa-east-1`): os 4 registros de envio (DKIM, SPF e *Return-Path* no subdomínio `send`) foram cadastrados e conferidos nos dois autoritativos da zona e em três resolvers públicos (DKIM comparado byte a byte). E-mail de contato do app migrado para `contato@lulafreire.com.br` — o endereço anterior, no subdomínio `militancia`, nunca recebeu e-mail (um `CNAME` não pode coexistir com `MX`, RFC 1912 §2.5). |
| 02/12/2026 | **Persistência real:** camada de acesso ao Postgres (`server/lib/db.ts`), runner de migrações versionadas (`npm run db:migrate`) e *seed* idempotente (`npm run db:seed`). O schema foi aplicado no Neon de São Paulo (19 tabelas + `schema_migrations`, 65 índices, 5 *triggers*, 215 *constraints`) e `GET /api/health` passou a consultar o banco (respondendo `503` quando inacessível). Logomarca passa a ser o ícone `flag-fill` do Bootstrap Icons, rasterizado em Node puro a partir do SVG versionado (sem `sharp`/`canvas`/`resvg`). Função e banco alinhados na mesma região (São Paulo). |
| 29/11/2026 | Roadmap reescrito como **mapa de 4 trilhas** (A go-live, B backend P0, C operação, D governança), com a decisão de stack registrada: API serverless na **Vercel + Postgres gerenciado**, sem Docker (ADR 0001). Trilha D executada: `SECURITY.md`, `CONTRIBUTING.md`, templates de issue/PR, `CODEOWNERS` e `docs/adr/` (ADRs 0001–0003). Canal privado de vulnerabilidade habilitado no repositório. |
| 29/11/2026 | Domínio canônico adotado: `https://militancia.lulafreire.com.br` (placeholder `militancia.example.org` removido do código, do SEO, do contrato OpenAPI e dos artefatos). Release `v0.2.1` com o pacote de artefatos e checksum. |
| 29/11/2026 | Acessibilidade corrigida para a nova regra `label-content-name-mismatch` do axe-core 4.14 (WCAG 2.5.3 — Label in Name): nome acessível do botão de perfil passa a incluir as iniciais visíveis do avatar, os botões de curtir/comentar incluem a contagem e as iniciais do avatar ficaram decorativas (`aria-hidden`), mantendo a foto exposta com o nome da pessoa. |
| 29/11/2026 | CI e ambiente migrados para Node 22 LTS (`engines.node >=22.12.0`) — a versão 20 do Node encerrou o suporte em abril/2026 e o `@axe-core/playwright` 4.14 exige Node 22.12+. |
| 28/11/2026 | Publicação no GitHub (`lulafreire/militancia`): branch `main` protegida (CI obrigatório, sem force push), release `v0.2.0` com pacote de artefatos e checksum, Dependabot configurado e artefatos de Docker removidos do escopo. |
| 28/11/2026 | Lote P1/P2 do front concluído: feed paginado+CRUD, CRUD de eventos, painel admin operacional, perfil/LGPD, diretório, mapa, PWA avançado, i18n, SEO, observabilidade e DevOps; camada HTTP migrada para `fetch` nativo (bundle 217,9 kB gzip) e cobertura elevada a 91,10%/80,51%/91,02%/92,67% com 771 testes em 99 arquivos. |
| 28/11/2026 | Testes de página/PWA e auditoria Axe das rotas principais concluídos.               |
| 27/11/2026 | Lote P2 de qualidade/UX: cobertura, acessibilidade, UX, performance e documentação. |
| 21/11/2026 | Criação do documento com diagnóstico, backlog P0/P1/P2 e roadmap.                   |
