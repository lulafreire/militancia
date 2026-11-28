import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const assetsDir = new URL('../dist/assets/', import.meta.url)
const indexHtmlPath = new URL('../dist/index.html', import.meta.url)

const html = readFileSync(indexHtmlPath, 'utf8')
const entryMatch = html.match(/src="\/assets\/(index-[^"]+\.js)"/)

if (!entryMatch) {
  console.error('Não foi possível identificar o chunk de entrada em dist/index.html.')
  process.exit(1)
}

const entryName = entryMatch[1]
const preloadedModules = [
  ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="\/assets\/([^"]+)"/g),
].map((match) => match[1])
const initialStylesheets = [
  ...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="\/assets\/([^"]+\.css)"/g),
].map((match) => match[1])
const initialAssets = [...new Set([entryName, ...preloadedModules, ...initialStylesheets])]
const assetsPath = fileURLToPath(assetsDir)
const availableAssets = readdirSync(assetsDir)

for (const asset of initialAssets) {
  if (!availableAssets.includes(asset)) {
    console.error(`O asset inicial ${asset} não existe em dist/assets.`)
    process.exit(1)
  }
}

const rawBytes = initialAssets.reduce(
  (total, asset) => total + readFileSync(join(assetsPath, asset)).byteLength,
  0,
)
const gzipBytes = initialAssets.reduce(
  (total, asset) => total + gzipSync(readFileSync(join(assetsPath, asset))).byteLength,
  0,
)
const gzipKilobytes = gzipBytes / 1024
const limitKilobytes = 230

console.log(
  `Bundle inicial: ${initialAssets.length} asset(s) — ${(rawBytes / 1024).toFixed(1)} kB raw, ` +
    `${gzipKilobytes.toFixed(1)} kB gzip (limite: ${limitKilobytes} kB).`,
)

if (gzipBytes > limitKilobytes * 1024) {
  console.error('O bundle inicial excedeu o limite de gzip definido.')
  process.exit(1)
}
