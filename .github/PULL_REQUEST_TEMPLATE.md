## O que este PR muda

<!-- Resuma em 1–3 frases. -->

## Contexto

<!-- Problema, requisito ou link para a issue. Use "Closes #123" quando fechar uma issue. -->

## Tipo de mudança

- [ ] `feat` — nova funcionalidade
- [ ] `fix` — correção de defeito
- [ ] `perf` — desempenho
- [ ] `refactor` — reorganização sem mudança de comportamento
- [ ] `docs` — documentação
- [ ] `build`/`ci` — pipeline, build ou dependências
- [ ] `chore` — manutenção

## Como foi validado

<!-- Marque o que rodou localmente. -->

- [ ] `npm run lint`
- [ ] `npm run test:coverage`
- [ ] `npm run build`
- [ ] `npm run check:bundle`
- [ ] `npm run test:e2e`
- [ ] Teste manual (descreva abaixo)

<!-- Descreva o teste manual, se houver. -->

## Checklist de revisão

- [ ] a mudança tem cobertura de teste
- [ ] nenhum texto fixo novo (tudo via i18n)
- [ ] nenhuma chamada ao `apiClient` fora de `src/core/services/api.client.ts`
- [ ] se o contrato mudou, `openapi/openapi.json` foi atualizado
- [ ] acessibilidade conferida (teclado, foco, leitor de tela)
- [ ] documentação atualizada (`README.md`, `PENDENCIAS.md`, `CHANGELOG.md`)
- [ ] não há segredos, dados pessoais ou arquivos gerados no diff

## Riscos e rollback

<!-- O que pode quebrar e como reverter. -->

## Capturas de tela

<!-- Antes/depois, quando houver mudança visual. -->
