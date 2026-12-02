# ADR 0004 — API no mesmo domínio (same-origin)

- **Status:** Aceita
- **Data:** 02/12/2026
- **Decisores:** manutenção do projeto
- **Substitui/ajusta:** [ADR 0001](0001-backend-na-vercel-com-postgres.md)

## Contexto

O [ADR 0001](0001-backend-na-vercel-com-postgres.md) definiu a API como funções serverless na
Vercel com Postgres gerenciado, mas assumiu que a API responderia em **domínio próprio** (por
exemplo `api.militancia.lulafreire.com.br`). Essa premissa tem consequências relevantes:

- **CORS com credenciais**: o front enviaria `Authorization`/cookies para outra origem,
  exigindo `Access-Control-Allow-Origin` exato, `Access-Control-Allow-Credentials: true` e
  `SameSite=None; Secure` no cookie de sessão.
- **Cookie `httpOnly`**: com `SameSite=Lax` (o padrão seguro), o cookie **não** seria enviado
  em requisições entre origens diferentes — ou seja, o refresh de sessão falharia.
- **Dois domínios no mesmo certificado**: mais um domínio para emitir, renovar e monitorar.
- **Plano Hobby da Vercel**: limite de 12 funções por deploy, o que restringe o desenho das
  rotas.

Além disso, o projeto já tem o domínio canônico funcionando
(`https://militancia.lulafreire.com.br`, ver [ADR 0002](0002-dominio-canonico-lulafreire.md)),
com DNS externo (nameservers `apollo/athena.dns-parking.com`) e certificado emitido
automaticamente.

## Decisão

A API será publicada **no mesmo domínio do front**, sob o prefixo **`/api`**:

```
https://militancia.lulafreire.com.br/api/...   →  função serverless (Vercel)
https://militancia.lulafreire.com.br/...        →  SPA (Vite, rewrite para index.html)
```

Regras:

- **Uma única função** (`api/index.ts`) com **roteamento interno** por método e caminho. Isso
  mantém o consumo em **1 função** (limite de 12 do plano Hobby) e evita uma função por rota —
  o contrato tem 41 caminhos e 50 operações.
- Os **módulos compartilhados ficam fora de `api/`**, na pasta `server/`. É o que a própria
  documentação da Vercel recomenda ("Keep shared utilities and route modules outside `api/`
  and import them from your function entry point") e evita que o detector de _builders_ da
  plataforma transforme cada arquivo em `api/` em uma função separada.
- `api/index.ts` usa o **export `fetch` da Web Platform** (`export default { fetch(request) }`),
  que atende todos os métodos HTTP em uma única função.
- O roteamento interno é derivado de `openapi/openapi.json` (fonte da verdade), com um teste
  que garante que **toda** operação do contrato tem rota registrada e vice-versa.
- O `vercel.json` tem um **rewrite da API antes do rewrite de SPA**:
  `{ "source": "/api/:path*", "destination": "/api" }`. A ordem importa: as _rewrites_ são
  aplicadas na ordem declarada e a primeira que casa vence — sem esse rewrite, `/api/members`
  cairia no catch-all da SPA e devolveria `index.html`.
- **Sem CORS**: as requisições são same-origin. O cookie de sessão pode ser `httpOnly` +
  `SameSite=Lax` + `Secure`, e o `fetch` do front usa `credentials: 'include'` sem
  configuração de origem cruzada.
- `VITE_API_BASE_URL` aponta para `/api` (mesma origem) em produção; o default do código
  (`http://localhost:8080/api`) continua servindo ao desenvolvimento local com API em outra
  porta. O schema de ambiente do front aceita os dois formatos (URL absoluta ou caminho
  relativo iniciado por `/`).
- A separação de responsabilidades entre front e API continua existindo no código: a pasta
  `server/` tem build, tipos e testes próprios (`tsconfig.server.json`), e o front nunca
  importa código do servidor.

### Resolução do caminho dentro da função

A função recebe a requisição em `/api` e precisa descobrir qual operação foi pedida. O
caminho é resolvido em duas etapas, para funcionar independentemente do formato que a borda
entregar:

1. o **pathname** original (`/api/members/me` → `/members/me`);
2. o parâmetro de query **`path`**, que a plataforma pode repassar quando o rewrite substitui
   o pathname (`/api?path=members/me`).

Nenhum parâmetro do contrato usa o nome `path`, então não há colisão com as query strings
enviadas pelo front.

### O que a plataforma entrega de fato

Validado em **deploy de preview** (a API real, respondendo no domínio do projeto):

| Requisição                         | Resposta                                          |
| ---------------------------------- | ------------------------------------------------- |
| `GET /api/health`                  | `503` com o payload de saúde (sem `DATABASE_URL`) |
| `GET /api/members`                 | `501` `listMembers`                               |
| `GET /api/members/m1`              | `501` `getMember` (parâmetro de caminho extraído) |
| `GET /api/members/me/avatar`       | `405` com `Allow: POST, DELETE`                   |
| `GET /api/members?page=2&limit=10` | `501` `listMembers` (query string preservada)     |
| `GET /api/nao-existe`              | `404` `not_found`                                 |
| `GET /qualquer/rota/spa`           | `200` `text/html` (a SPA continua servindo)       |

Ou seja: o rewrite entrega o caminho **inteiro** para a função, os parâmetros de caminho e
as query strings chegam intactos, e a SPA não engole `/api/*`.

O endpoint de health expõe `url` (o caminho como a plataforma o entregou) e `path` (o
caminho resolvido pela API), e a diferença entre os dois é informativa. O que o preview
mostrou é que a Vercel faz **as duas coisas**:

- o **pathname é preservado** (`/api/health`);
- e o parâmetro nomeado do rewrite é repassado na query string (`?path=health`), já
  **sobrescrevendo** um `?path=` enviado pelo cliente (testado: `/api/members?path=posts`
  continua resolvendo `listMembers`, e `?path=posts` some do `url` final).

Como nenhum parâmetro do contrato usa o nome `path`, não há colisão na prática. Ainda
assim, o handler prioriza a query string e só recorre ao pathname como fallback — e o
`path` fica **reservado**: um handler que leia `context.url.searchParams` deve ignorá-lo.

### Duas armadilhas do `@vercel/node`

Descobertas ao subir o primeiro preview:

1. **Todo arquivo em `api/` vira uma função.** Um arquivo de teste dentro de `api/` gera
   uma segunda lambda — sem handler, o que derruba o deploy. Por isso `api/` contém
   **apenas** `api/index.ts`; o teste do entry point mora em `tests/api-entry.test.ts`.
2. **A Vercel compila as funções com `moduleResolution: nodenext`** (por causa do
   `"type": "module"` do `package.json`) e com as opções do `tsconfig.json` **raiz**. Sem
   `compilerOptions` explícitos, a compilação sai sem `strict` e exige extensão `.js` em
   todos os imports relativos — e os erros `TS2835` derrubam a lambda inteira. Por isso o
   `tsconfig.json` raiz declara `strict`, `module` e `moduleResolution`, e o
   `tsconfig.server.json` usa `NodeNext` para que o typecheck local seja idêntico ao da
   plataforma.

## Consequências

**Positivas**

- Sessão com cookie `httpOnly` funciona com a configuração segura padrão, sem CORS e sem
  `SameSite=None`.
- Um único domínio, um único certificado, um único CSP e uma única origem para monitorar.
- Menos superfície de erro: nada de _preflight_, de cálculo de origem permitida ou de
  certificado extra.
- Menos funções no deploy (1 em vez de 41), folga para o plano gratuito.

**Negativas / riscos**

- O **rewrite de SPA** e as **rotas da API** dividem o mesmo namespace de URLs: uma rota de
  front chamada `/api` colidiria com a API. Mitigação: reserva explícita do prefixo `/api`
  (documentada no `CONTRIBUTING.md` e no ADR).
- Cache e CDN passam a servir front e API com as mesmas regras — a API precisa de
  `Cache-Control: no-store` nas respostas autenticadas.
- A resolução do caminho depende de um detalhe da borda (se o pathname original é preservado
  ou substituído pelo rewrite). Por isso o handler aceita os dois formatos e o comportamento
  é verificado em deploy de preview.
- Se um dia a API precisar de um domínio separado (ex.: consumed por um app móvel), a
  separação exigirá CORS de volta; o desenho do roteamento interno continua válido, muda
  apenas a URL base.

## Alternativas consideradas

| Alternativa                                                         | Por que não escolhida                                                                                                                                                                             |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Domínio próprio para a API** (`api.militancia.lulafreire.com.br`) | Exige CORS com credenciais, cookie `SameSite=None`, segundo certificado e segundo domínio no DNS — tudo sem ganho para um front web same-origin.                                                  |
| **API em outro provedor** (Railway, Fly, VPS)                       | Descartado na decisão do [ADR 0001](0001-backend-na-vercel-com-postgres.md): sem operação própria, sem Docker e com um único pipeline de publicação.                                              |
| **Uma função por rota** (`api/auth/login.ts`, …)                    | Mais idiomático no Vercel, mas o plano Hobby limita a 12 funções por deploy e o contrato tem 41 caminhos.                                                                                         |
| **Catch-all por nome de arquivo** (`api/[...path].ts`)              | Não funciona no preset "other": o detector de _builders_ da Vercel converte `[...path]` em `([^/]+)`, que casa **um único** segmento — `/api/members` passaria, mas `/api/members/me/avatar` não. |
| **GraphQL**                                                         | Regressão em clareza do contrato REST já publicado e versionado, sem ganho para o volume esperado.                                                                                                |
