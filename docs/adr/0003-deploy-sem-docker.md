# ADR 0003 — Publicação sem Docker

- **Status:** Aceita
- **Data:** 28/11/2026
- **Decisores:** titular do projeto

## Contexto

O repositório nasceu com artefatos de container (`Dockerfile`, `docker-compose.yml`,
`.dockerignore` e um proxy nginx de API) que sugeriam uma implantação em container. Na
prática, o front-end é uma aplicação estática (Vite + PWA) que pode ser publicada
diretamente em hospedagem de estáticos, e o projeto **não deve usar Docker**.

## Decisão

O projeto **não usa Docker**. A publicação é feita:

- na **Vercel** (provedor adotado) — build a partir do repositório, `vercel.json` com
  `installCommand`, `buildCommand`, `outputDirectory`, rewrite de SPA e headers de segurança;
- em **Firebase Hosting** ou **Netlify**, com os arquivos de configuração já versionados;
- em **servidor próprio**, usando `deploy/nginx.conf` como referência (ajustando `root` e o
  nome do servidor).

Removidos do repositório: `Dockerfile`, `docker-compose.yml`, `.dockerignore`,
`deploy/nginx-api.conf` e os scripts npm `docker:*`. O pacote de release é gerado por
`npm run deploy:prepare`, que produz `release/militancia-conectada-<versão>.tar.gz` com
checksum SHA-256 — um artefato de site estático, não uma imagem.

## Consequências

**Positivas**

- Repositório enxuto: nenhuma imagem de container para construir, versionar ou auditar.
- Nenhuma exigência de runtime de container no servidor de destino.
- `deploy:prepare` valida o artefato antes de publicar (ambiente, build, orçamento de bundle,
  artefatos do PWA e checksum), o que dá um gate real de release.

**Negativas / riscos**

- O backend, quando existir, também seguirá a regra: funções serverless na Vercel ou
  processo gerenciado por `systemd` no servidor próprio — **sem** `docker-compose`.
- Quem clona o repositório não encontra um `docker compose up` como ponto de partida; o
  `README.md` documenta o caminho por npm.

## Alternativas consideradas

| Alternativa                      | Por que não escolhida                                                                                                            |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Manter Docker para o backend** | Contraria a decisão explícita do titular e adiciona uma camada de orquestração sem necessidade no cenário de funções serverless. |
| **Contêiner para o front**       | Static hosting e Vercel já cobrem o caso, com menos peças e menos custo.                                                         |
