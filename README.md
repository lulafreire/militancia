# Militância Conectada

Aplicativo web progressivo (PWA) de mobilização política: feed da militância com fotos, eventos
com RSVP e check-in, diretório, mapa interativo com privacidade de localização e painel
administrativo.
Front-end em **React 18 + Vite + TypeScript**, com **mocks locais** para rodar sem backend.

> **Rodar em 1 minuto:** `npm install` e `npm run dev` (sem API configurada, o app usa mocks
> automaticamente). Abra `http://localhost:5173`, use o chip **Ana (militante)** e clique
> **Entrar**.
>
> 📋 **Backlog e análise de pendências:** [`PENDENCIAS.md`](./PENDENCIAS.md)

---

## Stack

| Camada    | Escolha                                                              |
| --------- | -------------------------------------------------------------------- |
| UI        | React 18, Vite 7, TypeScript 5.9, MUI 7 (tema claro/escuro)          |
| Estado    | Zustand (sessão, tema, filtros) + TanStack Query (dados de servidor) |
| Validação | Zod (formulários + contratos)                                        |
| Mapa      | react-map-gl 8 + MapLibre GL + supercluster (OSM, sem API key)       |
| Gráficos  | Recharts                                                             |
| i18n      | i18next / react-i18next (pt-BR)                                      |
| PWA       | vite-plugin-pwa + Workbox                                            |
| Testes    | Vitest + Testing Library (unidade/componente) e Playwright (E2E)     |
| Qualidade | ESLint 9 (flat) + Prettier                                           |

## Início rápido

```bash
# Node >= 20.19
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
`VITE_USE_MOCKS=false` e `VITE_API_BASE_URL=http://localhost:8080/api`. O `.env.development`
não força mocks, então a configuração local tem precedência.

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

| Script             | Descrição                                          |
| ------------------ | -------------------------------------------------- |
| `npm run dev`      | servidor de desenvolvimento (mocks por padrão)     |
| `npm run build`    | typecheck (`tsc -b`) + build de produção + SW      |
| `npm run preview`  | serve o build localmente (teste do PWA)            |
| `npm run lint`     | ESLint em todo o projeto                           |
| `npm run format`   | Prettier                                           |
| `npm test`         | testes de unidade/componente (Vitest)              |
| `npm run test:e2e` | E2E com Playwright (requer navegadores instalados) |
| `npm run icons`    | regenera os ícones PNG do PWA                      |

### Variáveis de ambiente

| Variável                | Padrão                        | Descrição                                         |
| ----------------------- | ----------------------------- | ------------------------------------------------- |
| `VITE_USE_MOCKS`        | mocks quando não há API       | `true`/`false` em dev/produção; testes usam mocks |
| `VITE_API_BASE_URL`     | `http://localhost:8080/api`   | URL absoluta da API real                          |
| `VITE_PARTY_NAME`       | Partido da Militância Popular | nome exibido no app                               |
| `VITE_TILE_PROVIDER`    | `osm`                         | `osm` (sem chave) ou `maptiler`                   |
| `VITE_MAPTILER_KEY`     | —                             | chave pública do MapTiler (opcional)              |
| `VITE_VAPID_PUBLIC_KEY` | —                             | chave pública para Web Push (API real)            |

> **Windows/PowerShell:** para forçar mocks em um build mesmo com API configurada:
> `$env:VITE_USE_MOCKS='true'; npm run build`. Para desligar: `$env:VITE_USE_MOCKS='false'`.
> Se o preview mostrar uma versão antiga, faça um hard refresh (Ctrl+Shift+R) para o
> Service Worker buscar os novos arquivos.

## Arquitetura (feature-first)

```
src/
  app/router.tsx            rotas (mapa e admin em lazy loading)
  core/
    config/appConfig.ts     configuração central (partido, mapa, API, mocks)
    theme/theme.ts          tema MUI (claro/escuro, pt-BR)
    i18n/                   traduções pt-BR
    types/domain.ts         tipos de domínio
    schemas/                schemas Zod (contratos e formulários)
    services/               api.client, auth, share, geocoding, push,
                            engagementCalculator, locationPrivacy, checkInWindow
    stores/                 auth, ui, mapFilters (Zustand)
    hooks/                  online status, install prompt, debounce
    components/             layout, rotas protegidas, PWA banners, states
    utils/format.ts         datas/números pt-BR
  features/
    auth/ onboarding/ profile/
    feed/        services + hooks + components + página
    events/      lista, detalhe, RSVP público (/eventos/:token/publico)
    legal/       política de privacidade (/privacidade)
    directory/   diretório com busca
    map/         serviço, hooks, MapView (supercluster), filtros, MiniMap
    admin/       painel (ranking, gráficos, mapa)
    offline/ errors/
  mocks/
    data/        20 militantes, 12 posts, 8 eventos, histórico de engajamento
    db.ts        "banco" em memória (login, posts, eventos, RSVP, admin)
  test/setup.ts
openapi/openapi.json         contrato OpenAPI 3.1 da API (versionado)
e2e/map-flow.spec.ts
```

Cada feature expõe `services/` (acesso a dados, com branch `useMocks`), `hooks/` (queries e
mutations) e a página/componentes. Serviços não são importados diretamente pela UI.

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
- Agrupamento com **supercluster**; filtros por cidade, papel e precisão; busca de endereço via
  Nominatim (OSM) e geolocalização do dispositivo.
- Para validar performance, há um switch **“Simular 500 pontos (teste de performance)”** na
  página do mapa (20 reais + 480 sintéticos).

## Sessão e autenticação

- O cliente HTTP (`src/core/services/api.client.ts`) envia `withCredentials` e renova a sessão uma
  única vez em respostas `401` (`POST /auth/refresh`); sem sucesso, a sessão é encerrada, o cache
  do React Query é limpo e o usuário volta ao login com aviso.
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
- `npm audit --audit-level=high` roda no CI (falha apenas em vulnerabilidades high/critical) e
  o Dependabot abre PRs semanais de dependências (`.github/dependabot.yml`).
- Verificação em runtime da CSP: com `npm run preview` rodando, `node scripts/verify-csp.mjs`
  percorre login, mapa, eventos, RSVP público, política e service worker, falhando se houver
  qualquer violação de CSP.

## PWA e offline

- Manifest (pt-BR, standalone) e ícones PNG gerados por `scripts/generate-icons.mjs`
  (maskable incluído).
- Service Worker (Workbox) com precache da casca e runtime cache **somente** para tiles do mapa
  e imagens estáticas.
- **Respostas autenticadas da API nunca entram no cache do Service Worker** (segurança/LGPD);
  rotas `/api/*` estão bloqueadas no `navigateFallback`.
- Banner de instalação (`beforeinstallprompt`), tela `/offline` explicando o que funciona sem
  rede e banner global de conexão.

## Testes

```bash
npm test                       # 43 testes (unidade + componente de login)
npx playwright install chromium # uma vez
npm run test:e2e               # login → mapa (marcadores) → RSVP + RSVP público
```

Cobertura: cálculo de engajamento (teto diário, no-show, níveis), compartilhamento com
fallbacks (Web Share/Clipboard/WhatsApp), schemas × seeds, privacidade do mapa, formatação e
integração da tela de login.

## Deploy

`npm run build` gera `dist/` com `sw.js` e `manifest.webmanifest`.

- **Vercel:** `vercel.json` incluso (SPA rewrite + `sw.js` sem cache).
- **Firebase Hosting:** `firebase.json` incluso (rewrite + headers de cache).
- **Netlify:** `public/_redirects` incluso (`/* /index.html 200`).

Lembre-se de configurar as variáveis de ambiente no provedor e de servir a API em HTTPS
(obrigatório para Service Worker e push).

## Limitações conhecidas

- Não há backend neste repositório: os mocks vivem em memória e resetam ao recarregar. O
  **contrato da API está publicado e versionado** em `openapi/openapi.json` (OpenAPI 3.1.0) e
  um teste (`src/core/api/openapi.contract.test.ts`) garante que todo endpoint usado pelo front
  exista no contrato — a implementação do servidor, com banco, e-mail, push e moderação, ainda
  está pendente (ver `PENDENCIAS.md`, P0-01).
- Web Push é simulado no modo mock; o fluxo real depende de chave VAPID e endpoint no backend.
- Painel admin é somente leitura (ranking, gráficos e mapa); CRUD de eventos fica na API.
- Fotos no feed funcionam no modo mock (até 4 por publicação, com validação e compressão no
  navegador). O upload real para storage/backend, a moderação de conteúdo e a aprovação de
  cadastros ainda estão fora do escopo.
- A busca de endereço usa Nominatim público (limites de uso); em produção, considere um proxy
  ou provedor dedicado.
