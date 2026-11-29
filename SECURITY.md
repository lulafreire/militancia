# Política de Segurança

O **Militância Conectada** é um aplicativo web (PWA) e um site público de campanha. Esta
política descreve como reportar uma vulnerabilidade e o que fazer enquanto ela é analisada.

## Versões com suporte

| Versão                 | Recebe correções de segurança       |
| ---------------------- | ----------------------------------- |
| `v0.2.x` (linha atual) | ✅                                  |
| `< 0.2.0`              | ❌ — atualize para a última release |

A linha `main` recebe correções assim que o PR for mergeado (fluxo **branch → PR → CI verde →
squash merge**). Quem usa o site protegido pelo domínio canônico recebe as correções
automaticamente, sem ação do usuário.

## Como reportar

**Não abra uma issue pública para uma vulnerabilidade.** Use o canal privado do GitHub:

👉 **[Reportar vulnerabilidade](https://github.com/lulafreire/militancia/security/advisories/new)**
(_Security → Report a vulnerability_), que abre um _private advisory_ visível só para a
manutenção do repositório.

Se preferir, use um e-mail ou o Discussions em caso de bloqueio no GitHub — nesse caso, **não
publique os detalhes técnicos até a confirmação de recebimento**.

Inclua, sempre que possível:

- tipo do problema (XSS, CSRF, SSRF, escalação de privilégio, exposição de dados/LGPD, …);
- passos para reproduzir e versão/commit afetado;
- impacto observável (quem é afetado e o que obtém);
- configuração necessária (mocks, API real, papel de usuário).

## O que está no escopo

- frontend publicado (`https://militancia.lulafreire.com.br`);
- código deste repositório (`src/`, `openapi/`, `scripts/`, `.github/`);
- configuração de CI, Dependabot e release;
- backend da API, quando existir (API na Vercel + Postgres).

## O que **não** está no escopo

- achados automatizados sem impacto demonstrável (scanners genéricos, sem PoC);
- ausência de headers que já estão aplicados (`vercel.json` + `src/core/config/securityHeaders.ts`);
- problemas de **UX** ou de conteúdo — reporte como issue comum;
- autoteste DoS em ambiente de produção (use ambiente local/mocks);
- vulnerabilidades em dependências já corrigidas a montante (o Dependabot abre PR automaticamente;
  ver `.github/dependabot.yml`).

> Para achados em dependências, prefira **não** reportar: o Dependabot já atualiza _minor_ e
> _patch_ automaticamente, e _majors_ ficam bloqueadas para avaliação manual.

## Prazos

| Etapa                               | Compromisso                                                        |
| ----------------------------------- | ------------------------------------------------------------------ |
| Confirmação de recebimento          | até 3 dias úteis                                                   |
| Avaliação inicial e severidade      | até 7 dias úteis                                                   |
| Correção publicada                  | até 14 dias para severidade alta/crítica; 30 dias para média/baixa |
| Comunicação (CVE, quando aplicável) | junto da correção, com crédito ao reportante (se desiderado)       |

Severidade alta/crítica com dados pessoais expostos ou execução remota sem autenticação são
tratadas como prioridade máxima e recebem release própria.

## O que já está implementado (contexto)

- CSP restritiva e demais headers em `src/core/config/securityHeaders.ts` e `vercel.json`;
- dependências auditadas no CI (`npm audit --audit-level=high`), sem vulnerabilidades conhecidas;
- sessão em memória, tokens de curta duração e renovação automática (`src/core/stores/auth.store.ts`,
  `src/core/services/tokenRefresh.ts`);
- privacidade do mapa com precisões `exact` / `approx` / `district`
  (`src/core/services/locationPrivacy.ts`);
- token de RSVP público de uso único e dados minimizados;
- direitos LGPD: exportação e exclusão de conta (`src/features/profile/`).

## Agradecimento

Reportes confirmados são creditados no advisory, salvo pedido de anonimato. A atribuição é
sempre opcional.
