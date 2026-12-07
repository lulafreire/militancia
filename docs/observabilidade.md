# Observabilidade — logs estruturados e correlação

A API é uma única função serverless na Vercel; a observabilidade se apoia nos
**logs estruturados** que ela emite e nos identificadores de correlação. Não há
serviço externo de logs — o painel **Vercel → projeto → Logs** é o dashboard.

## O que cada requisição registra

Uma linha JSON por requisição (`api.request`, nível `info`):

```json
{
  "level": "info",
  "message": "api.request",
  "time": "2026-12-07T20:30:00.000Z",
  "requestId": "iad1::abc123",
  "method": "POST",
  "path": "/events/e1/rsvps",
  "status": 200,
  "durationMs": 42,
  "memberId": "m1"
}
```

| Campo      | Uso no dashboard                                                       |
| ---------- | ---------------------------------------------------------------------- |
| `path`     | tráfego por operação; abuso em endpoint específico                     |
| `status`   | taxas de erro (`status >= 400`); picos de `429` (rate limit)            |
| `durationMs` | latência (ordenar/limitar para achar requisições lentas)             |
| `memberId` | atividade por titular (auditoria, abuso, suporte)                      |
| `requestId` | correlação exata com a resposta HTTP (abaixo)                        |

Erros de handler (exceções não tratadas) viram `api.request.failed` no nível
`error`, com o mesmo `requestId`. Eventos de domínio relevantes também são
logados com prefixo por área: `auth.login.*`, `geocode.*`, `push.*`, `email.*`.

## Correlação com o usuário (x-request-id)

Toda resposta devolve o header **`x-request-id`** — o mesmo `requestId` da linha
de log (`x-vercel-id` na Vercel; UUID gerado fora dela). Em suporte, peça o valor
desse header e filtre os logs por ele: a linha exata da requisição aparece.

## Como filtrar no painel da Vercel

- **Erros**: `level = "error"` (ou `status >= 400` em `api.request`).
- **Um titular específico**: `message = "api.request" and memberId = "..."`.
- **Um endpoint lento**: `path = "/geocode/search" and durationMs > 1000`.
- **Suporte**: `requestId = "<valor do header x-request-id>"`.

## Níveis e configuração

- `LOG_LEVEL` (`debug|info|warn|error`, padrão `info`) controla o ruído.
- Em produção (`NODE_ENV=production`) cada linha é um JSON único; fora dele, o
  formato é texto legível para desenvolvimento.

## Dashboards de produto

As métricas de **produto** (militantes, publicações, eventos, RSVPs, engajamento,
top militantes) já são servidas pela própria API — `GET /admin/summary` e
`GET /admin/metrics` (sprint B6) — consumidas pelo painel administrativo do app.
Os logs respondem pela observabilidade **operacional** (erros, latência, abuso).
