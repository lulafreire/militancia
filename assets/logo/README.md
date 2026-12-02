# Marca (logomarca) e ícones

Esta pasta guarda a **fonte** da identidade visual do app. Os PNGs publicados
(`public/favicon.png` e `public/icons/*.png`) são **gerados** a partir daqui e
não devem ser editados à mão.

## Origem

| Item      | Valor                                                                                        |
| --------- | -------------------------------------------------------------------------------------------- |
| Arquivo   | `flag-fill.svg`                                                                              |
| Ícone     | Bootstrap Icons — [`flag-fill`](https://github.com/twbs/icons/blob/main/icons/flag-fill.svg) |
| Licença   | MIT — https://github.com/twbs/icons/blob/main/LICENSE.md                                     |
| Copyright | © 2019-2024 The Bootstrap Authors                                                            |

O arquivo foi copiado do repositório oficial **sem alterações no path**, com um
comentário de atribuição no cabeçalho. O Bootstrap Icons é distribuído sob MIT,
que permite o uso comercial e a redistribuição mantendo o aviso de copyright.

## Como a marca é usada

- **Fundo:** vermelho do partido (`#C62828`, `src/core/config/appConfig.ts`).
- **Glifo:** branco, sobre o fundo vermelho.
- **Ícones gerados:** `favicon.png` (32px, cantos arredondados), `icon-192.png`,
  `icon-512.png`, `maskable-192.png`, `maskable-512.png` (quadrado cheio, para o
  _maskable_ do Android) e `apple-touch-icon.png` (180px, quadrado cheio).
- **No app:** todos os pontos de uso referenciam `/icons/icon-192.png`
  (`appConfig.logoUrl`), portanto trocar a marca não exige alteração no front.

## Regenerar

```bash
npm run icons
```

O gerador (`scripts/generate-icons.mjs`) implementa, apenas com módulos nativos
do Node, a leitura do SVG, o _parsing_ do atributo `d`
(`scripts/lib/svg-path.mjs`), o achatamento das curvas e o preenchimento por
_scanline_ com antialiasing. Não há dependência de `sharp`, `canvas` ou
`resvg` — o build do projeto não ganha nenhum pacote novo.

## Trocar a marca

1. Substitua o conteúdo de `flag-fill.svg` por outro SVG com um `viewBox` e ao
   menos um `<path>` (o `viewBox` não precisa ser `0 0 16 16`).
2. Ajuste as proporções em `scripts/generate-icons.mjs` (`markScale` de cada
   variante), se necessário.
3. Rode `npm run icons` e confira o resultado.
4. `npm test` valida as dimensões e os pixels dos PNGs gerados.

> **Nota:** a marca é um ativo de marca. Atualizações do Bootstrap Icons **não**
> alteram os ícones deste projeto — o path fica versionado aqui.
