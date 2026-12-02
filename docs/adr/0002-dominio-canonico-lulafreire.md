# ADR 0002 — Domínio canônico `militancia.lulafreire.com.br`

- **Status:** Aceita
- **Data:** 29/11/2026
- **Decisores:** titular do projeto

## Contexto

O projeto usava o placeholder `militancia.example.org` como URL canônica em vários pontos:
plugin de SEO do Vite, `appConfig.ts`, serviço de calendário (UID dos eventos `.ics`), script
de release, contrato OpenAPI, `public/robots.txt` e `public/sitemap.xml`.

O domínio próprio do titular é `lulafreire.com.br`, hospedado em um servidor próprio
(LiteSpeed, `82.180.153.77`). O **apex** e o **`www`** já são servidos por esse host e **não**
devem ser movidos para a Vercel.

A URL canônica alimenta `robots.txt`, `sitemap.xml`, as tags Open Graph/Twitter, o link
canônico das páginas públicas de RSVP e o `User-Agent` do compartilhamento.

## Decisão

O domínio canônico do aplicativo é **`https://militancia.lulafreire.com.br`** — subdomínio do
domínio do titular —, hospedado na Vercel junto com o front-end.

Regras:

- **apenas o subdomínio** é adicionado ao projeto Vercel; `lulafreire.com.br` e
  `www.lulafreire.com.br` permanecem no host atual;
- o subdomínio resolve por **CNAME** para o alvo recomendado pela Vercel, criado no painel
  de DNS do servidor do apex — o apex não precisa ser alterado;
- o valor é o **padrão no código** (`vite.config.ts`, `src/core/config/appConfig.ts`,
  `scripts/prepare-deploy.mjs`, `openapi/openapi.json`, `public/robots.txt`,
  `public/sitemap.xml`), com `VITE_SITE_URL` apenas para sobrescrever em outro ambiente;
- e-mail de contato: **`contato@lulafreire.com.br`** — no **apex**, e não no subdomínio. Um
  registro `CNAME` não pode coexistir com `MX` no mesmo nome (a RFC 1912 §2.5 exige que o
  CNAME seja o único registro), e o subdomínio `militancia` já é CNAME para a Vercel: o
  endereço `contato@militancia.lulafreire.com.br` não receberia e-mail algum. O apex tem
  MX próprio e é o domínio verificável no Resend.

O domínio é **provisório**: se houver mudança, o procedimento é o mesmo do ADR 0002 aplicado
de novo — trocar o valor padrão, publicar release e reinstalar o certificado.

## Consequências

**Positivas**

- Endereço definitivo e confiável, sem placeholder em produção.
- SEO, compartilhamento e RSVP público coerentes com o domínio real.
- O apex continua no servidor do titular, sem risco de indisponibilidade do site principal.

**Negativas / riscos**

- Depende de o painel de DNS do host permitir **CNAME em subdomínio**; alguns provedores
  brasileiros não permitem e exigem registro `A` com os IPs da Vercel ou `ALIAS`.
- O certificado TLS é emitido pela Vercel automaticamente; a propagação pode levar de minutos
  a algumas horas.
- O e-mail de contato fica no **apex**, que precisa de registro `MX` e de SPF/DKIM no provedor
  de DNS. Sem esses registros, o endereço existe mas não entrega — e o formulário de contato
  do app (e a política de privacidade, que o publica) ficariam sem canal funcional.
- Enquanto o subdomínio não estiver propagado, o alias `.vercel.app` do projeto continua sendo a
  URL de fallback. **Atenção:** os domínios `*.vercel.app` são distribuídos por ordem de chegada
  e o nome `militancia` já estava ocupado por outra conta — o projeto real responde em
  `https://militancia-kappa.vercel.app`. `militancia.vercel.app` pertence a outro dono e
  responde `451 DEPLOYMENT_DISABLED`. Os aliases do time (`militancia-nordeste-tecnologia-ne-ti
  .vercel.app` e `militancia-git-main-…`) exigem login da Vercel por causa da proteção de
  deployment; o domínio canônico fica público.

## Alternativas consideradas

| Alternativa                                          | Por que não escolhida                                                                                                                    |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Mover o apex para a Vercel**                       | Derrubaria o site já hospedado no servidor do titular e exigiria reconfigurar e-mail e demais serviços do domínio.                       |
| **Manter `militancia.example.org` como placeholder** | Não é um domínio real: quebra SEO, Open Graph e o link canônico do RSVP público.                                                         |
| **Usar o caminho `lulafreire.com.br/militancia`**    | Não é mais um subdomínio: coexistiria com o site atual no mesmo host, exigindo rewrite no servidor e disputando o SEO do site principal. |
