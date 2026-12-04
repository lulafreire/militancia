# Como contribuir

Obrigado por querer ajudar no **Militância Conectada**. Este guia reúne o fluxo de trabalho,
as convenções de código e os comandos de verificação do projeto.

## Ambiente

Requisitos: **Node.js 26.x** (o LTS atual) e npm. `engines.node` está fixado em `26.x` porque
é o mecanismo que a Vercel usa para escolher a versão do build e da função: com o valor fixado,
build, CI e produção rodam na mesma versão e não derivam quando a Vercel publica uma nova major.

```bash
nvm install 22
nvm use 22
npm ci
npm run dev        # http://localhost:5173 (mocks automáticos)
```

Sem API configurada, o app roda com **mocks em memória** — não é preciso banco nem backend
para desenvolver o frontend. As contas de demonstração estão no
[README](./README.md#início-rápido).

> O projeto **não usa Docker**. A publicação é feita na Vercel ou em servidor próprio.

## Fluxo de trabalho

O `main` é **protegido**: nenhuma alteração entra direto. Todo PR precisa de um check
`Lint, testes e build` verde, histórico linear e squash merge.

```bash
git checkout main && git pull
git checkout -b feat/minha-mudanca
# ... trabalho ...
git commit -m "feat(feed): adiciona filtro por período"
git push -u origin feat/minha-mudanca
# abrir PR no GitHub
```

Regras da proteção:

- ❌ push direto no `main`;
- ❌ force push e ❌ exclusão de branch;
- ✅ squash merge (histórico linear, um commit por PR);
- ✅ resolução de conversa antes do merge;
- ⚙️ admins também passam pelo CI.

## Convenção de commits (Conventional Commits, em PT-BR)

```
<tipo>(<escopo>): <descrição curta no imperativo>
```

| Tipo         | Uso                                        |
| ------------ | ------------------------------------------ |
| `feat`       | nova funcionalidade                        |
| `fix`        | correção de defeito                        |
| `perf`       | melhoria de desempenho                     |
| `refactor`   | reorganização sem mudança de comportamento |
| `test`       | testes                                     |
| `docs`       | documentação                               |
| `build`/`ci` | build, pipeline, dependências              |
| `chore`      | manutenção                                 |

Escopos usuais: `feed`, `events`, `map`, `profile`, `admin`, `i18n`, `seo`, `pwa`, `api`, `deps`,
`repo`, `release`.

Exemplos:

```
feat(events): adiciona exportação CSV dos inscritos
fix(a11y): inclui a contagem no nome acessível do botão de curtir
chore(deps): bump @tanstack/react-query de 5.108.0 para 5.108.4
docs(repo): documenta a política de dependências
```

## Arquitetura

O projeto é **feature-first** — o código é organizado por domínio, não por camada:

```
src/
├── core/           # infra transversal (config, services, stores, hooks, components, i18n)
├── features/       # uma pasta por domínio (feed, events, map, profile, admin, …)
├── mocks/          # banco em memória usado no modo de demonstração
└── test/           # setup global dos testes
```

Convenções que o projeto segue:

- **tipagem estrita**: TypeScript sem `any` implícito; schemas **Zod** na borda dos serviços;
- **camada HTTP única**: `src/core/services/api.client.ts` sobre `fetch` nativo
  (`httpFetch.ts`); a superfície pública do `apiClient` não muda sem atualizar
  `openapi/openapi.json` (há teste de contrato que valida isso);
- **chaves de cache do React Query** centralizadas (`src/core/api/queries.ts` / `keys.ts`);
- **i18n pt-BR** com chaves em `src/core/i18n/resources/pt-BR.ts` e tradução `en` equivalente;
- **nada de texto fixo** na interface — tudo passa pelo i18n;
- **acessibilidade** é requisito, não extras: rótulos associados, foco visível, nomes
  acessíveis que incluam o texto visível (WCAG 2.5.3).

### Código da API (backend)

A API é publicada na Vercel como **uma única função serverless** (`api/index.ts`), com
roteamento interno em `server/` (fora de `api/`, conforme a documentação da Vercel). O
contrato `openapi/openapi.json` é a fonte da verdade: toda operação precisa de uma rota em
`server/routes/index.ts`, e o teste `server/routes/contract.test.ts` garante a
correspondência 1:1.

Regras específicas:

- **`api/` contém apenas o entry point.** A Vercel transforma *todo* arquivo em `api/` numa
  função serverless — um arquivo de teste ali vira uma segunda lambda sem handler e derruba
  o deploy. Testes do entry point ficam em `tests/`.
- **Imports relativos com extensão `.js`.** O `package.json` é ESM (`"type": "module"`) e a
  Vercel compila as funções com `moduleResolution: nodenext`; sem a extensão, o build falha
  com `TS2835`.
- **Typecheck em `NodeNext`.** O `tsconfig.server.json` (referenciado pelo
  `tsconfig.json`) cobre `server/`, `api/` e `tests/` — é ele que garante que o código
  compila do mesmo jeito localmente e na plataforma.
- **Variáveis do servidor** (`DATABASE_URL`, `RESEND_API_KEY`, `SESSION_SECRET`,
  `EMAIL_FROM`) nunca usam o prefixo `VITE_`: esse prefixo publica a variável no bundle do
  navegador.

## Verificação antes de abrir o PR

```bash
npm run lint            # ESLint 9 (flat) + jsx-a11y
npm run test:coverage   # Vitest + cobertura (gate de 70%)
npm run build           # TypeScript + Vite + Service Worker
npm run check:bundle    # orçamento de 230 kB gzip
npm run test:e2e        # Playwright + auditoria Axe
```

> No Windows, se o Chromium do Playwright não estiver disponível:
> `$env:PLAYWRIGHT_CHANNEL='chrome'; npm run test:e2e`.

O CI executa exatamente essa sequência; se o check `Lint, testes e build` ficar vermelho, o PR
não pode ser mergeado.

### O que revisar no seu PR

- [ ] a mudança é coberta por teste (unitário, de componente ou E2E);
- [ ] nenhum texto fixo novo (use i18n);
- [ ] nenhuma consulta ao `apiClient` fora de `api.client.ts`;
- [ ] se alterou o contrato, `openapi/openapi.json` foi atualizado junto;
- [ ] se alterou a tabela de rotas da API, o contrato continua 1:1 (rode os testes de
      `server/`);
- [ ] se alterou a interface, conferi teclado, foco e leitor de tela;
- [ ] documentação (`README.md`, `PENDENCIAS.md`, `CHANGELOG.md`) atualizada quando aplicável.

## Dependências

O **Dependabot** abre PRs automáticos apenas para atualizações _minor_ e _patch_. As _majors_
ficam bloqueadas em `.github/dependabot.yml` e são avaliadas manualmente — atualize o lockfile
com `npm install` e rode a verificação completa antes de propor a troca.

## Commits de release

- o `CHANGELOG.md` segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e SemVer;
- a seção `## [Não publicado]` acumula o que entrou desde a última release;
- o release é produzido por `npm run deploy:prepare`, que valida ambiente, build, orçamento de
  bundle, artefatos do PWA e gera o `.tar.gz` com checksum SHA-256.

## Reportar problemas

- **Bug ou funcionalidade**: issue comum, usando os templates em `.github/ISSUE_TEMPLATE/`.
- **Vulnerabilidade**: **não** abra issue — siga a [política de segurança](./SECURITY.md).
- **Ideia ou discussão**: use o Discussions do repositório.

## Código de conduta

Participe com respeito. Não há tolerância a discriminação, assédio ou discurso de ódio em
issues, PRs, revisões ou Discussions.
