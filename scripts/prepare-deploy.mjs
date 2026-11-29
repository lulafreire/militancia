#!/usr/bin/env node
/**
 * Prepara um artefato de deploy reproduzível.
 *
 *   node scripts/prepare-deploy.mjs [--skip-build] [--outdir release]
 *
 * Passos:
 *  1. valida as variáveis de ambiente obrigatórias;
 *  2. roda o build de produção (typecheck + Vite + Service Worker);
 *  3. confere o orçamento de gzip do bundle inicial;
 *  4. valida os artefatos obrigatórios em `dist/`;
 *  5. empacota `dist/` em um `.tar.gz` e grava o checksum SHA-256.
 *
 * O script não publica nada por conta própria: ele prepara o pacote e imprime
 * as instruções de publicação para cada provedor suportado.
 */

import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const distDir = join(rootDir, 'dist')

const args = process.argv.slice(2)
const skipBuild = args.includes('--skip-build')
const outDirIndex = args.indexOf('--outdir')
const outDir = join(rootDir, outDirIndex >= 0 ? args[outDirIndex + 1] : 'release')

const pkg = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf8'))

function fail(message) {
  console.error(`✖ ${message}`)
  process.exit(1)
}

function step(message) {
  console.log(`\n▸ ${message}`)
}

function run(command, commandArgs) {
  execFileSync(command, commandArgs, { cwd: rootDir, stdio: 'inherit' })
}

/** Executa um script Node local sem depender do shell (portável no Windows). */
function runNode(scriptPath, scriptArgs = []) {
  run(process.execPath, [join(rootDir, scriptPath), ...scriptArgs])
}

/** Reproduz `npm run build` (typecheck + Vite + Service Worker). */
function buildProject() {
  runNode('node_modules/typescript/bin/tsc', ['-b'])
  runNode('node_modules/vite/bin/vite.js', ['build'])
}

// ---------------------------------------------------------------------------
// 1. Variáveis de ambiente
// ---------------------------------------------------------------------------
step('Validando configuração de ambiente')

const siteUrl = (process.env.VITE_SITE_URL ?? 'https://militancia.lulafreire.com.br').trim()
if (!/^https?:\/\//.test(siteUrl)) {
  fail(`VITE_SITE_URL inválida: "${siteUrl}". Use uma URL absoluta (https://...).`)
}

const useMocks = process.env.VITE_USE_MOCKS
if (useMocks !== undefined && !['true', 'false'].includes(useMocks)) {
  fail(`VITE_USE_MOCKS inválido: "${useMocks}". Use "true" ou "false".`)
}
if (useMocks === 'false' && !process.env.VITE_API_BASE_URL) {
  fail('VITE_USE_MOCKS=false exige VITE_API_BASE_URL apontando para a API real.')
}
if (process.env.VITE_TILE_PROVIDER === 'maptiler' && !process.env.VITE_MAPTILER_KEY) {
  fail('VITE_TILE_PROVIDER=maptiler exige VITE_MAPTILER_KEY.')
}

console.log(`   site: ${siteUrl}`)
console.log(`   mocks: ${useMocks ?? 'false (padrão do container)'}`)

// ---------------------------------------------------------------------------
// 2. Build
// ---------------------------------------------------------------------------
if (skipBuild) {
  step('Build ignorado (--skip-build)')
} else {
  step('Gerando build de produção')
  buildProject()
}

// ---------------------------------------------------------------------------
// 3. Orçamento de bundle
// ---------------------------------------------------------------------------
step('Conferindo orçamento de bundle')
runNode('scripts/check-bundle-size.mjs')

// ---------------------------------------------------------------------------
// 4. Artefatos obrigatórios
// ---------------------------------------------------------------------------
step('Validando artefatos do PWA')

if (!existsSync(distDir)) {
  fail('A pasta dist/ não existe. Rode o build antes (remova --skip-build).')
}

const requiredFiles = [
  'index.html',
  'sw.js',
  'manifest.webmanifest',
  'robots.txt',
  'sitemap.xml',
  'offline.html',
]

for (const file of requiredFiles) {
  if (!existsSync(join(distDir, file))) {
    fail(`Artefato ausente em dist/: ${file}`)
  }
}

const assetsDir = join(distDir, 'assets')
if (!existsSync(assetsDir) || readdirSync(assetsDir).length === 0) {
  fail('dist/assets está vazio: o build não gerou os assets.')
}

const indexHtml = readFileSync(join(distDir, 'index.html'), 'utf8')
if (!indexHtml.includes('rel="manifest"')) {
  fail('dist/index.html não referencia o manifest do PWA.')
}

console.log(`   ${requiredFiles.length} artefatos obrigatórios presentes.`)

// ---------------------------------------------------------------------------
// 5. Pacote de release
// ---------------------------------------------------------------------------
step('Empacotando release')

mkdirSync(outDir, { recursive: true })
const packageName = `${pkg.name}-${pkg.version}`
const tarball = join(outDir, `${packageName}.tar.gz`)

try {
  run('tar', ['-czf', tarball, '-C', distDir, '.'])
} catch {
  fail('Não foi possível gerar o tar.gz (ferramenta "tar" indisponível).')
}

const checksum = createHash('sha256').update(readFileSync(tarball)).digest('hex')
writeFileSync(`${tarball}.sha256`, `${checksum}  ${packageName}.tar.gz\n`, 'utf8')

const sizeKb = (statSync(tarball).size / 1024).toFixed(1)
console.log(`   ${packageName}.tar.gz (${sizeKb} kB)`)
console.log(`   sha256: ${checksum}`)

// ---------------------------------------------------------------------------
// 6. Instruções de publicação
// ---------------------------------------------------------------------------
step('Publicação')

console.log(
  [
    '',
    '   Vercel:',
    '     vercel --prod            (usa vercel.json; defina as variáveis VITE_* no painel)',
    '',
    '   Firebase Hosting:',
    '     firebase deploy --only hosting   (usa firebase.json)',
    '',
    '   Netlify:',
    '     netlify deploy --prod --dir=dist  (usa public/_redirects)',
    '',
    '   Servidor próprio com nginx:',
    '     copie dist/ para o diretório do site e use deploy/nginx.conf',
    '     (ajuste `root` e o nome do servidor).',
    '',
    '   Qualquer servidor estático:',
    '     sirva dist/ com fallback de SPA para index.html e os cabeçalhos de',
    '     src/core/config/securityHeaders.ts.',
    '',
  ].join('\n'),
)
