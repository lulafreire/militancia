# Análise do Projeto e Backlog de Pendências

> Documento de referência para as próximas implementações do **Militância Conectada**.
> Consolida o diagnóstico do código, as lacunas encontradas e uma proposta de priorização.
>
> - **Última atualização:** 21/11/2026
> - **Baseline verificado:** `npm run build` OK, `npm run lint` OK, `npm test` com 49 testes passando.
> - **Escopo:** front-end React/Vite/PWA, mocks locais e integração prevista com API real.
>
> **Como usar:** marque os checkboxes conforme os itens forem concluídos, atualize a coluna
> **Status** e registre a data no histórico ao final do documento.

---

## 1. Resumo executivo

O projeto está em nível de **MVP front-end demonstrável e bem estruturado**. A arquitetura
feature-first, os schemas Zod, os serviços com branch `useMocks`, o PWA e o mapa com clustering
estão maduros. O que falta é principalmente:

1. **Backend real** — o contrato OpenAPI está publicado e versionado, mas os dados ainda vivem
   em memória e resetam ao recarregar; faltam servidor, banco, e-mail, push e moderação.
2. **Endurecimento de autenticação** — o front já trata `401`, renova a sessão e revalida ao
   abrir o app; falta o backend emitir cookie `httpOnly`, aplicar rate limiting e cadastro.
3. **Regras de engajamento no backend** — no mock, interações, teto diário e no-show já
   funcionam; falta aplicar as mesmas regras na API real.
4. **Privacidade do mapa no backend** — o frontend foi corrigido, mas o mascaramento continua
   sendo responsabilidade da API antes de expor coordenadas.
5. **CRUDs e operação** — feed, eventos, admin, perfil e diretório ainda são somente leitura
   ou têm funcionalidades parciais.
6. **Qualidade contínua** — cobertura de testes limitada; E2E com 3 fluxos e CI mínimo de
   lint/testes/build, mas ainda sem threshold de cobertura.

**Conclusão:** não é um projeto “quase pronto para produção”; é um excelente MVP de demonstração.
A prioridade deve ser fechar os itens **P0** antes de ampliar funcionalidades.

---

## 2. Baseline verificado

| Verificação                 | Comando            | Resultado                                                       |
| --------------------------- | ------------------ | --------------------------------------------------------------- |
| Build de produção           | `npm run build`    | ✅ OK — TypeScript + Vite + PWA (`sw.js` e manifest gerados)    |
| Lint                        | `npm run lint`     | ✅ OK — sem erros                                               |
| Testes unitários/componente | `npm test`         | ✅ 49 testes em 7 arquivos, todos passando                      |
| E2E                         | `npm run test:e2e` | ⚠️ Bloqueado no ambiente: navegador do Playwright não instalado |
| Backend                     | —                  | ❌ Não existe neste repositório; tudo roda com mocks em memória |

Para rodar o E2E:

```bash
npx playwright install chromium
npm run test:e2e
```

---

## 3. O que já está implementado

- Login com contas demo, sessão persistida e proteção de rotas.
- Feed com publicação, curtidas, comentários e fotos (mock/UI; upload real pendente).
- Eventos com lista, detalhe, RSVP, check-in e link público de RSVP.
- Diretório com busca e filtros por cidade/papel.
- Mapa com MapLibre, supercluster, filtros, geocodificação e precisão de localização.
- Onboarding com mapa compacto e escolha de privacidade.
- Perfil com nível de engajamento e histórico.
- Painel admin com ranking, gráficos e mapa.
- PWA com manifest, ícones, Service Worker, banner de instalação e página offline.
- Tema claro/escuro, i18n pt-BR e testes unitários dos cálculos principais.
- Deploy configurado para Vercel, Firebase Hosting e Netlify (arquivos de configuração inclusos).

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

- **Status:** 🟠 Contrato publicado, backend pendente
- **Impacto:** o contrato da API está publicado e versionado (`openapi/openapi.json`), e um teste
  impede que o front e o contrato divirjam. Falta o servidor com banco persistente, e-mail,
  push, upload e moderação.
- **Evidências:**
  - `openapi/openapi.json` — OpenAPI 3.1.0 (`info.version: 1.0.0`) com auth, membros, mapa,
    posts, eventos, RSVP público, admin e push.
  - `src/core/api/openapi.contract.test.ts` — varre o front e valida que todo endpoint usado
    existe no contrato, com parâmetros, segurança e schemas resolvidos.
  - `src/core/services/api.client.ts` — consome exatamente os endpoints do contrato.
- **O que foi feito:**
  - Contrato versionado com esquemas (`Member`, `Post`, `Event`, `PublicRsvp`, `Session`,
    `AdminSummary`, `EngagementEvent`), esquemas de segurança (`bearerAuth` + `refreshCookie`) e
    respostas de erro padronizadas (`{ message, code? }`).
  - Regras de backend documentadas no contrato: mascaramento do mapa, unicidade de e-mail no
    RSVP público, capacidade atômica, rate limit, check-in com RSVP e janela do evento.
- **O que falta (backend):**
  - Implementar servidor com banco de dados, migrações e seeds.
  - Garantir RSVP atômico (capacidade), unicidade de e-mail por evento e autorização por papel.
  - Implementar envio de e-mail, Web Push, upload de imagens e moderação.
  - Testes de integração do front contra a API real (`useMocks=false`).
- **Critérios de aceite:**
  - [x] Contrato OpenAPI publicado e versionado.
  - [ ] API rodando com autenticação real e banco persistente.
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
  - Testes: `api.client.test.ts`, `apiError.test.ts`, `auth.store.test.ts`,
    `SessionRevalidation.test.tsx`.
- **O que foi feito:**
  - `401` em qualquer chamada tenta renovar a sessão uma única vez; sem sucesso, encerra a
    sessão, limpa o cache do React Query e leva ao login com aviso.
  - Sessão persistida é revalidada em `GET /auth/me` ao abrir o app; erro de rede **não** desloga
    (apenas 401/403 invalidam a sessão local).
  - `withCredentials: true` no cliente HTTP, preparado para cookie `httpOnly` do backend.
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

- **Status:** 🟠 Mock/UI corrigido, backend pendente
- **Impacto:** o check-in agora exige RSVP confirmado e respeita a janela do evento; a
  autorização admin e a auditoria continuam sendo responsabilidade do backend.
- **Evidências:**
  - `src/core/services/checkInWindow.ts` — janela: 1h antes do início até o fim do evento
    (ou +3h quando não há encerramento informado).
  - `src/mocks/db.ts` — `checkIn` valida RSVP e janela antes de pontuar.
  - `src/features/events/EventDetailPage.tsx` — botão desabilitado fora da janela, com aviso.
  - `src/mocks/db.test.ts` — check-in sem RSVP, antes, durante e depois da janela.
- **O que foi feito:**
  - Check-in sem RSVP é rejeitado com mensagem clara.
  - Janela de check-in definida, validada no mock e refletida na UI.
  - Erros do check-in aparecem no toast (antes só o erro genérico).
- **O que falta (backend):**
  - Replicar a checagem de papel em todas as rotas admin (retornar `403`).
  - Registrar auditoria de ações administrativas.
- **Critérios de aceite:**
  - [ ] Rota admin retorna `403` para não-admin no backend.
  - [x] Check-in sem RSVP é rejeitado.
  - [x] Janela de check-in é validada.
  - [ ] Ações administrativas geram log de auditoria.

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

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Paginação/infinite scroll (hoje `fetchFeed` retorna tudo).
  - Upload real das fotos para storage/backend (no mock elas ficam como data URL em memória).
  - Editar/excluir/reportar publicação.
  - Moderação e denúncias.
  - Atualização otimista para curtidas/comentários.
  - Notificações in-app de curtidas/comentários.
- **Evidências:** `src/features/feed/`, `src/features/feed/utils/images.ts`,
  `src/core/types/domain.ts:37-46`.
- **Critérios de aceite:**
  - [ ] Feed paginado com `useInfiniteQuery`.
  - [x] Fotos no mock/UI com validação de tipo/tamanho, preview e visualização ampliada
        (até 4 por publicação; compressão no navegador).
  - [ ] Upload real para storage/backend com persistência entre sessões.
  - [ ] Autor pode editar/excluir; usuários podem reportar.
  - [ ] Likes/comentários atualizam sem recarregar a lista inteira.

---

### P1-02 — Gestão de eventos

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - CRUD de eventos no admin (a chave `admin.createEvent` existe, mas não há UI).
  - Filtros de próximos/passados, cidade, período e busca.
  - Lista de inscritos e exportação CSV.
  - Lista de espera, prazo de RSVP e cancelamento em massa.
  - “Adicionar ao calendário” (.ics), QR code de check-in e recorrência.
  - Exibir `endsAt` e mapa do local do evento.
- **Evidências:** `src/features/events/`, `src/core/i18n/index.ts:127`.
- **Critérios de aceite:**
  - [ ] Admin cria/edita/cancela evento.
  - [ ] Lista tem filtros e busca.
  - [ ] Organizador exporta inscritos em CSV.
  - [ ] Participante adiciona evento ao calendário.
  - [ ] Check-in por QR code funciona.

---

### P1-03 — Painel administrativo operacional

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Aprovação de cadastros e gestão de papéis.
  - Moderação de posts/comentários.
  - CRUD de eventos e envio de push.
  - Filtros por período e exportação.
  - Log de auditoria e métricas temporais (RSVP por dia, crescimento etc.).
- **Evidências:** `src/features/admin/AdminPage.tsx`, `src/features/admin/services/admin.service.ts`.
- **Critérios de aceite:**
  - [ ] Admin altera papel de militante.
  - [ ] Admin modera conteúdo.
  - [ ] Admin gerencia eventos.
  - [ ] Métricas têm filtro de período.
  - [ ] Ações críticas ficam auditadas.

---

### P1-04 — Perfil e direitos LGPD

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Upload de avatar (hoje só URL).
  - Troca de senha.
  - Exclusão de conta e exportação dos próprios dados.
  - Preferências/status de notificações e cancelamento de inscrição push.
  - Atalho para alterar a precisão do mapa sem voltar ao onboarding.
- **Evidências:** `src/features/profile/ProfilePage.tsx`, `src/core/services/push.service.ts`.
- **Critérios de aceite:**
  - [ ] Avatar pode ser enviado e removido.
  - [ ] Usuário troca a senha com validação.
  - [ ] Usuário exporta e exclui seus dados.
  - [ ] Inscrição push pode ser ativada/desativada com status visível.

---

### P1-05 — Diretório escalável

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Página de detalhe do militante e contato.
  - Paginação e exportação.
  - Filtros server-side para grandes volumes.
- **Evidências:** `src/features/directory/`.
- **Critérios de aceite:**
  - [ ] Diretório tem detalhe do membro.
  - [ ] Lista é paginada.
  - [ ] Busca/filtros funcionam via API.

---

### P1-06 — Mapa em escala

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Endpoint por bounding box e clustering no servidor.
  - Link do popup para o perfil do militante.
  - Feedback quando a geolocalização falha.
  - Uso do filtro `query` do `mapFilters.store`.
- **Evidências:** `src/features/map/`, `src/core/stores/mapFilters.store.ts`.
- **Critérios de aceite:**
  - [ ] Mapa carrega apenas pontos da viewport.
  - [ ] Popup permite abrir o perfil.
  - [ ] Falha de geolocalização mostra mensagem.
  - [ ] Busca textual filtra marcadores.

---

### P1-07 — Fluxos de autenticação

- **Status:** ❌ Não iniciado
- **O que falta:**
  - Cadastro de novos militantes.
  - “Esqueci minha senha”.
  - Verificação de e-mail.
  - MFA (opcional, conforme risco).
  - Rate limiting e bloqueio por tentativas.
- **Evidências:** `src/features/auth/LoginPage.tsx`.
- **Critérios de aceite:**
  - [ ] Novo usuário consegue se cadastrar e confirmar e-mail.
  - [ ] Recuperação de senha funciona com token de uso único.
  - [ ] Tentativas abusivas são bloqueadas.

---

### P1-08 — Compartilhamento e SEO de eventos

- **Status:** ❌ Não iniciado
- **O que falta:**
  - Meta tags Open Graph/Twitter por evento público.
  - Prerender/SSR ou função de edge para preview em WhatsApp/redes.
  - `robots.txt` e sitemap.
- **Evidências:** `index.html`, `src/features/events/PublicRsvpPage.tsx`.
- **Critérios de aceite:**
  - [ ] Link público exibe título, descrição e imagem do evento no preview.
  - [ ] `robots.txt` e sitemap publicados.
  - [ ] Página pública é indexável quando fizer sentido.

---

### P1-09 — PWA avançado

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Prompt de “nova versão disponível” (chaves `pwa.updateAvailable` e `pwa.offlineReady`
    existem, mas não são usadas).
  - Fila de mutations offline/background sync.
  - Handler de clique em notificação push.
  - Fallback offline dedicado no Service Worker.
- **Evidências:** `vite.config.ts:12`, `src/main.tsx:8`, `src/core/i18n/index.ts:142-143`.
- **Critérios de aceite:**
  - [ ] Atualização do SW pede confirmação do usuário.
  - [ ] Ações offline entram em fila e sincronizam ao voltar a rede.
  - [ ] Clique em push abre a tela correta.
  - [ ] Offline fallback funciona sem depender da SPA.

---

### P1-10 — Internacionalização completa

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Remover textos hardcoded de `AdminPage`, `ProfilePage`, `DirectoryPage`,
    `PublicRsvpPage`, `EventDetailPage` e `MapFilters`.
  - Seletor de idioma.
  - Revisar chaves sem uso e traduções ausentes.
- **Evidências:** `src/core/i18n/index.ts`, páginas citadas.
- **Critérios de aceite:**
  - [ ] Nenhum texto de UI hardcoded.
  - [ ] Idioma pode ser alterado e é persistido.
  - [ ] Chaves sem uso removidas.

---

### P1-11 — Observabilidade e DevOps

- **Status:** ❌ Não iniciado
- **O que falta:**
  - CI/CD (build, lint, testes, E2E) em `.github/workflows`.
  - Monitoramento de erros (Sentry ou equivalente).
  - Analytics e Web Vitals.
  - Logs estruturados no backend.
  - Docker/compose e scripts de deploy.
  - Changelog e licença.
- **Critérios de aceite:**
  - [ ] PR roda build + lint + testes automaticamente.
  - [ ] Erros de produção chegam a um painel.
  - [ ] Web Vitals são coletados.
  - [ ] Deploy é reproduzível e documentado.

---

## P2 — Qualidade, consistência e experiência

### P2-01 — Testes e cobertura

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Testes de serviços (feed, eventos, perfil, admin, diretório, mapa).
  - Testes de hooks e páginas principais.
  - Testes de `MapView`, PWA/offline e acessibilidade.
  - Ampliação do E2E (onboarding, admin, feed, erros).
  - Threshold de cobertura e execução no CI.
- **Evidências:** 15 arquivos de teste (110 testes); `e2e/map-flow.spec.ts` com 3 fluxos.
- **Critérios de aceite:**
  - [ ] Serviços e hooks principais têm testes.
  - [ ] E2E cobre os fluxos críticos.
  - [ ] Cobertura mínima definida e verificada no CI.

---

### P2-02 — Acessibilidade

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Marcadores do mapa acessíveis por teclado (`tabIndex`, `onKeyDown`).
  - Corrigir `aria-label` do botão de menu (`nav.feed` em `AppLayout.tsx:83`).
  - Skip link, gerenciamento de foco em popups/modais e revisão de contraste.
- **Critérios de aceite:**
  - [ ] Navegação completa por teclado no mapa e nos menus.
  - [ ] Rótulos ARIA corretos.
  - [ ] Auditoria automatizada (axe) sem erros críticos.

---

### P2-03 — Experiência do usuário

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Skeletons em vez de `LoadingState` genérico.
  - Confirmação para ações destrutivas (ex.: cancelar RSVP).
  - Atualização otimista e toasts de retry.
  - Proteção contra sair com formulário sujo.
  - Tratamento consistente de erros de geolocalização/clipboard.
- **Critérios de aceite:**
  - [ ] Ações destrutivas pedem confirmação.
  - [ ] Feed responde de forma otimista.
  - [ ] Erros têm mensagem e ação de retry.
  - [ ] Formulários avisam sobre alterações não salvas.

---

### P2-04 — Performance

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Reduzir bundle `vendor` (~828 kB) e `map` (~825 kB).
  - Revisar imports do MUI/icons e code splitting.
  - Otimizar imagens e cache.
- **Evidências:** saída de `npm run build`.
- **Critérios de aceite:**
  - [ ] Bundle inicial reduzido e medido no CI.
  - [ ] Mapa/admin continuam lazy.
  - [ ] Web Vitals dentro das metas definidas.

---

### P2-05 — Modelo de dados

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Usar ou remover `Rsvp` (existe em `domain.ts`, mas não é usado).
  - Metadados de paginação, `updatedAt` e soft delete.
  - Campos de evento: organizador, categoria, imagem, fuso horário, recorrência.
  - Status de moderação em posts/comentários.
  - Exibir/usar `Member.joinedAt`, `supportEmail` e links oficiais.
- **Critérios de aceite:**
  - [ ] Modelo cobre os fluxos de produto.
  - [ ] Campos órfãos removidos ou utilizados.
  - [ ] Contratos de API e tipos do front alinhados.

---

### P2-06 — Geocodificação em produção

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - Cache, abort de requisição anterior, rate limit e User-Agent explícito.
  - Proxy ou provedor dedicado para produção.
- **Evidências:** `src/core/services/geocoding.service.ts:14-38`.
- **Critérios de aceite:**
  - [ ] Busca cancela requisições antigas.
  - [ ] Cache reduz chamadas repetidas.
  - [ ] Uso do Nominatim segue a política do serviço ou há proxy.

---

### P2-07 — Consistência da documentação

- **Status:** 🟡 Parcialmente implementado
- **O que falta:**
  - README diz “43 testes”, mas o projeto tem 49.
  - README descreve “+1 por interação” e “~1 km”, mas o código não implementa exatamente.
  - `LoginPage` chama Ana de “militante”, mas o seed define Ana como `coordenador`.
  - Atualizar limitações conhecidas após cada entrega.
- **Evidências:** `README.md:157`, `README.md:121`, `README.md:132-134`,
  `src/features/auth/LoginPage.tsx:18`.
- **Critérios de aceite:**
  - [ ] Números e regras do README conferem com o código.
  - [ ] Rótulos de contas demo corretos.
  - [ ] Limitações atualizadas a cada release.

---

## 6. Roadmap sugerido

### Sprint 1 — Fundação (P0)

1. Contrato OpenAPI + backend mínimo (auth, membros, posts, eventos, RSVP).
2. Refresh token/cookie `httpOnly`, interceptor `401`, revalidação de sessão.
3. Corrigir engajamento (interação e no-show).
4. Corrigir privacidade do mapa (approx/district e fallback seguro).
5. Resolver conflito de `.env` e validar variáveis.
6. Cabeçalhos de segurança + CI (build, lint, test).

### Sprint 2 — Produto (P1)

1. Feed com paginação, upload de imagem, edição/exclusão e moderação.
2. CRUD de eventos, filtros, lista de inscritos, exportação e `.ics`.
3. Gestão de militantes/papéis e moderação no admin.
4. Perfil com upload de avatar, troca de senha e exclusão/exportação LGPD.
5. Metadados Open Graph para links públicos de evento.

### Sprint 3 — Qualidade (P2)

1. Testes de serviços/hooks/páginas e ampliação do E2E.
2. Acessibilidade do mapa, navegação e formulários.
3. Fila offline/background sync e prompt de atualização do PWA.
4. Observabilidade (Sentry/Web Vitals) e revisão de performance.
5. Completar i18n e corrigir inconsistências do README.

---

## 7. Riscos e dependências

| Risco                             | Impacto                            | Mitigação                                                     |
| --------------------------------- | ---------------------------------- | ------------------------------------------------------------- |
| Backend atrasar                   | Bloqueia P0 e boa parte de P1      | Começar pelo contrato OpenAPI e usar mocks como referência.   |
| Token em `localStorage`           | XSS pode roubar sessão             | Migrar para cookie `httpOnly` ou reduzir vida do token + CSP. |
| Privacidade do mapa               | Exposição de localização real      | Corrigir `applyMapPrecision` e testar cidades desconhecidas.  |
| Regras de engajamento divergentes | Ranking e pontuação inconsistentes | Centralizar regra no backend e cobrir com testes.             |
| Ausência de CI                    | Regressões entram em produção      | Configurar pipeline mínimo antes de novas features.           |
| Nominatim público                 | Bloqueio/limite de uso             | Proxy/cache ou provedor dedicado.                             |

---

## 8. Apêndice — índice de evidências

| Tema                | Arquivo(s)                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| Sessão/auth         | `src/core/stores/auth.store.ts`, `src/core/services/api.client.ts`, `src/core/services/auth.service.ts` |
| Engajamento         | `src/mocks/db.ts`, `src/core/services/engagementCalculator.ts`                                          |
| Privacidade do mapa | `src/core/services/locationPrivacy.ts`                                                                  |
| Ambiente            | `.env.development`, `.env.example`, `README.md`                                                         |
| RSVP público        | `src/features/events/PublicRsvpPage.tsx`, `src/mocks/db.ts`                                             |
| Autorização         | `src/core/components/RequireAdmin.tsx`, `src/mocks/db.ts`                                               |
| Feed                | `src/features/feed/`                                                                                    |
| Eventos             | `src/features/events/`                                                                                  |
| Admin               | `src/features/admin/`                                                                                   |
| Perfil/push         | `src/features/profile/`, `src/core/services/push.service.ts`                                            |
| Mapa                | `src/features/map/`                                                                                     |
| PWA                 | `vite.config.ts`, `src/main.tsx`, `src/core/i18n/index.ts`                                              |
| Testes              | `src/**/*.test.{ts,tsx}`, `e2e/map-flow.spec.ts`                                                        |
| Deploy              | `vercel.json`, `firebase.json`, `public/_redirects`                                                     |

> Os números de linha podem mudar com o tempo; use os nomes de arquivos e funções como
> referência principal.

---

## 9. Histórico do documento

| Data       | Alteração                                                         |
| ---------- | ----------------------------------------------------------------- |
| 21/11/2026 | Criação do documento com diagnóstico, backlog P0/P1/P2 e roadmap. |
