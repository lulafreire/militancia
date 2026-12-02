# ADR 0001 — Backend na Vercel com Postgres gerenciado

- **Status:** Aceita
- **Data:** 29/11/2026
- **Decisores:** manutenção do projeto

## Contexto

O front-end está completo e demonstrável, mas todos os dados vivem em memória
(`src/mocks/db.ts`): publicações, eventos, RSVP, diretório e auditoria resetam a cada
recarregamento. Os itens **P0-01, P0-02, P0-06 e P0-07** dependem de um servidor real.

Restrições já existentes no projeto:

- **sem Docker** (decisão do titular, ver [ADR 0003](0003-deploy-sem-docker.md));
- front-end publicado na **Vercel** (`https://militancia.lulafreire.com.br`);
- contrato OpenAPI **3.1.0 v1.1.0** já publicado e versionado (`openapi/openapi.json`),
  com teste de contrato que impede o front e o contrato de divergirem;
- preciso de Postgres, e-mail transacional, storage de mídia, push e auditoria.

## Decisão

A API será implementada como **funções serverless na Vercel**, com **Postgres gerenciado**
(Neon, Supabase ou equivalente), no mesmo projeto/repositório GitHub.

Decisões já fixadas:

- **API na Vercel** — um único pipeline (GitHub → CI → Vercel), sem servidor para manter,
  sem Docker, sem operação de TLS, backup ou hardening de host.
- **Postgres gerenciado** — sem DBA na equipe; backups e point-in-time recovery inclusos;
  conexão por pooling (PgBouncer/Neon pooler) para não exhausting as conexões do plano
  serverless.
- **O contrato OpenAPI é a fonte da verdade** — a API é implementada a partir de
  `openapi/openapi.json`; o teste `src/core/api/openapi.contract.test.ts` continua valendo.
- **`VITE_USE_MOCKS=false` + `VITE_API_BASE_URL`** ligam o front à API real; o modo mock
  permanece como modo de demonstração e de desenvolvimento offline.
- **Migrações versionadas** no repositório, aplicadas no deploy (sem alteração manual de schema).

Sub-decisão **resolvida em 02/12/2026** (ver [ADR 0004](0004-api-no-mesmo-dominio.md) para a
topologia de URLs):

- **Postgres: Neon** — Postgres serverless com pooling nativo (compatível com funções
  serverless), *branching* para testar migrações sem tocar na produção, região
  **`aws-sa-east-1`** (São Paulo — residência de dados no Brasil, requisito de LGPD), plano
  gratuito suficiente para a campanha e exportação trivial via `pg_dump`. Sem SDK
  proprietário: acesso por `DATABASE_URL` padrão.
- **E-mail transacional: Resend** — API simples, plano gratuito e entrega por SMTP/API.
  O envio fica encapsulado atrás de um adaptador próprio, para que Postmark ou SES possam
  entrar sem tocar nas regras de negócio.

Sub-decisão **resolvida em 02/12/2026** — alinhamento de região:

- A **função** roda em `gru1` (São Paulo), declarado em `vercel.json` (`"regions": ["gru1"]`).
  Por padrão a Vercel executa funções em `iad1` (Washington, D.C.), o que obrigaria cada
  consulta ao banco a cruzar o oceano.
- O **banco** fica em `aws-sa-east-1` (São Paulo). A região do Neon é **fixada na criação do
  projeto e não pode ser alterada depois** — por isso a escolha é feita antes de criar o
  projeto, e não depois.
- Resultado: função e banco na mesma região (São Paulo), latência de banco sem travessia
  internacional e dados residindo no Brasil. O front estático continua servido pela CDN
  global da Vercel, então a escolha da região **não** prejudica o acesso de quem está fora
  do Brasil — só a API (que é onde há consulta ao banco) deixa de cruzar o oceano.

Sub-decisão **resolvida em 02/12/2026** — domínio de envio do e-mail:

- O remetente é **`contato@lulafreire.com.br`**, no **apex** do titular, e não no subdomínio
  `militancia.lulafreire.com.br`. O subdomínio é um `CNAME` para a Vercel: pela RFC 1912
  §2.5 um `CNAME` não pode coexistir com `MX`, então o Resend **não consegue verificar** esse
  subdomínio (ele exige registros MX/SPF/DKIM no domínio verificado) e o endereço
  `contato@militancia…` não receberia e-mail.
- A consequence é que o apex precisa de **MX + SPF + DKIM** no provedor de DNS
  (`lulafreire.com.br`, nameservers `athena/apollo.dns-parking.com` da Hostinger). Os
  registros os são publicados pelo Resend na tela de verificação do domínio.
- A **região de envio** é `sa-east-1` (São Paulo), coerente com a residência de dados.
- O **mesmo endereço** é o de contato publicado no app (política de privacidade e
  `appConfig.supportEmail`) e o de remetente (`EMAIL_FROM`): um único endereço para a
  organização, sem aliases que ninguém configura.

## Consequências

**Positivas**

- Roadmap de backend deixa de depender de infraestrutura própria: o Sprint 4 começa pelo
  código, não por servidores.
- Um único repositório, um único pipeline e um único lugar onde a release é publicada.
- Custo inicial próximo de zero nos planos gratuitos, com limite claro de uso.
- Sem Docker, respeitando a restrição do titular.
- **Sem CORS**: a API responde no mesmo domínio do front (ver
  [ADR 0004](0004-api-no-mesmo-dominio.md)), então o cookie de sessão `httpOnly` funciona com
  `SameSite=Lax` e não existe configuração de `Access-Control-Allow-Credentials`.

**Negativas / riscos**

- _Cold start_ das funções: endpoints de baixa latência (feed, mapa) podem sentir os
  primeiros milissegundos; a mitigação é manter as funções leves e o cache no Postgres.
- **Cota do plano gratuito**: funções, bandwidth e tempo de execução têm limite; um pico
  de uso (campanha, evento) pode exigir plano pago. O plano Hobby da Vercel limita também o
  **número de funções** (12 por deploy) — por isso a API será **uma única função** com
  roteamento interno, não uma função por rota (ver [ADR 0004](0004-api-no-mesmo-dominio.md)).
- **Dependência de um único fornecedor**: a API fica presa ao modelo de execução da Vercel e,
  para o banco, à Neon. O acesso por `DATABASE_URL` e o SQL padrão mantêm a porta de saída
  aberta (custo de migração: revisar as funções da Vercel).
- Migração para outra hospedagem exigiria reescrever a camada de invocação (o restante do
  código HTTP é portável).
- Sessão: o fluxo atual usa token em memória no cliente; a API deverá emitir cookie
  `httpOnly` + refresh rotativo.

**Mitigações**

- Manter o `apiClient` como única superfície de HTTP, para que trocar a hospedagem da API
  não afete as features.
- Cache e paginação no banco já previstos no contrato (`useInfiniteQuery`).
- Testes de integração contra a API real (`useMocks=false`) antes do cutover.

## Alternativas consideradas

| Alternativa                                                   | Por que não escolhida                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Node no VPS próprio (LiteSpeed) + Postgres**                | Controle total e menor custo em escala, mas exige operação contínua (backup, TLS, hardening, systemd/PM2, monitoramento) — exatamente o que a equipe quer evitar agora. Fica como plano B se a cota da Vercel for um problema. |
| **Supabase como BaaS** (auth + Postgres + storage + realtime) | Entrega mais rápido, mas acopla a autenticação ao SDK do Supabase e o fluxo de sessão atual precisaria ser reescrito por completo. Pode ser reavaliado para a parte de storage e realtime.                                     |
| **Docker Compose / Kubernetes**                               | Descartado pela decisão explícita de não usar Docker.                                                                                                                                                                          |
| **Firebase**                                                  | O front já é agnóstico ao provedor, mas o modelo de dados e as regras de segurança do Firebase não modelam o feed, os eventos e a auditoria administrativa sem retrabalho.                                                     |
