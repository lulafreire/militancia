// Gera os ícones do PWA em PNG a partir de assets/logo/flag-fill.svg,
// usando apenas módulos nativos do Node (sem dependências de rasterização).
//
// Uso: npm run icons
import { deflateSync } from 'node:zlib'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeBounds, flattenPathSegments, parsePathData, readSvgPaths } from './lib/svg-path.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const iconsDir = join(root, 'public', 'icons')
const publicDir = join(root, 'public')
const markPath = join(root, 'assets', 'logo', 'flag-fill.svg')

// Identidade visual: fundo vermelho do partido + marca branca.
const BACKGROUND = [198, 40, 40]
const MARK = [255, 255, 255]

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const stride = width * 4
  // Filtro 0 (None) em todas as linhas: mantém o arquivo legível por qualquer
  // decodificador e o teste pode ler os pixels sem reconstruir filtros.
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

/**
 * Converte as polilinhas em arestas para o preenchimento por scanline.
 *
 * @param {Array<Array<[number, number]>>} polygons
 * @returns {Array<{ x1: number, y1: number, x2: number, y2: number, direction: number }>}
 */
function buildEdgeTable(polygons) {
  const edges = []
  for (const polygon of polygons) {
    for (let index = 0; index < polygon.length; index += 1) {
      const [x1, y1] = polygon[index]
      const [x2, y2] = polygon[(index + 1) % polygon.length]
      if (y1 === y2) continue
      edges.push({ x1, y1, x2, y2, direction: y2 > y1 ? 1 : -1 })
    }
  }
  return edges
}

/**
 * Intervalos preenchidos em uma linha horizontal (regra `nonzero`).
 *
 * @param {ReturnType<typeof buildEdgeTable>} edges
 * @param {number} y
 * @returns {Array<[number, number]>}
 */
function scanlineSpans(edges, y) {
  const crossings = []
  for (const edge of edges) {
    const lower = Math.min(edge.y1, edge.y2)
    const upper = Math.max(edge.y1, edge.y2)
    // Regra semiaberta: evita contar duas vezes os vértices.
    if (y < lower || y >= upper) continue
    const t = (y - edge.y1) / (edge.y2 - edge.y1)
    crossings.push({ x: edge.x1 + t * (edge.x2 - edge.x1), direction: edge.direction })
  }
  crossings.sort((a, b) => a.x - b.x)

  const spans = []
  let winding = 0
  let start = 0
  for (const crossing of crossings) {
    const previous = winding
    winding += crossing.direction
    if (previous === 0 && winding !== 0) {
      start = crossing.x
    } else if (previous !== 0 && winding === 0) {
      spans.push([start, crossing.x])
    }
  }
  return spans
}

/**
 * Acumula a cobertura horizontal de um intervalo em uma linha de pixels.
 *
 * @param {Float32Array} coverage
 * @param {number} x0
 * @param {number} x1
 * @param {number} weight
 */
function addSpan(coverage, x0, x1, weight) {
  if (x1 <= x0) return
  const first = Math.max(0, Math.floor(x0))
  const last = Math.min(coverage.length - 1, Math.ceil(x1) - 1)
  for (let pixel = first; pixel <= last; pixel += 1) {
    const left = Math.max(x0, pixel)
    const right = Math.min(x1, pixel + 1)
    if (right > left) coverage[pixel] += (right - left) * weight
  }
}

/**
 * Cobertura da marca em cada pixel (0 a 1).
 *
 * @param {ReturnType<typeof buildEdgeTable>} edges
 * @param {number} size
 * @param {number} samples
 * @returns {Float32Array[]}
 */
function computeMarkCoverage(edges, size, samples) {
  const rows = []
  for (let y = 0; y < size; y += 1) {
    const coverage = new Float32Array(size)
    for (let sample = 0; sample < samples; sample += 1) {
      const py = y + (sample + 0.5) / samples
      for (const [x0, x1] of scanlineSpans(edges, py)) {
        addSpan(coverage, x0, x1, 1 / samples)
      }
    }
    rows.push(coverage)
  }
  return rows
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @param {number} radius
 * @returns {boolean}
 */
function inRoundedSquare(x, y, size, radius) {
  if (x < 0 || y < 0 || x >= size || y >= size) return false
  if (radius <= 0) return true
  const clampX = Math.min(Math.max(x, radius), size - radius)
  const clampY = Math.min(Math.max(y, radius), size - radius)
  const dx = x - clampX
  const dy = y - clampY
  return dx * dx + dy * dy <= radius * radius
}

/**
 * Lê a marca e devolve as polilinhas já transformadas para o tamanho do ícone.
 *
 * @param {number} size
 * @param {number} markScale Fração do ícone ocupada pela maior dimensão da marca.
 * @returns {Array<Array<[number, number]>>}
 */
function buildMarkPolygons(size, markScale) {
  const svg = readFileSync(markPath, 'utf8')
  const { paths } = readSvgPaths(svg)

  const polygons = paths.flatMap((path) => flattenPathSegments(parsePathData(path)))
  const bounds = computeBounds(polygons)
  const longestSide = Math.max(bounds.width, bounds.height)
  if (longestSide <= 0) {
    throw new Error('A marca não tem área visível.')
  }

  // Centraliza a marca pelo seu próprio bounding box (e não pelo viewBox),
  // para que marcas com origem assimétrica fiquem equilibradas no ícone.
  const scale = (size * markScale) / longestSide
  const offsetX = (size - bounds.width * scale) / 2 - bounds.x * scale
  const offsetY = (size - bounds.height * scale) / 2 - bounds.y * scale

  return polygons.map((polygon) =>
    polygon.map(([x, y]) => [x * scale + offsetX, y * scale + offsetY]),
  )
}

/**
 * @param {number} size
 * @param {{ rounded: boolean, markScale: number }} options
 * @returns {Buffer}
 */
function drawIcon(size, { rounded, markScale }) {
  const rgba = Buffer.alloc(size * size * 4)
  const radius = rounded ? size * 0.22 : 0
  const samples = 3

  const polygons = buildMarkPolygons(size, markScale)
  const edges = buildEdgeTable(polygons)
  const coverage = computeMarkCoverage(edges, size, samples)

  for (let y = 0; y < size; y += 1) {
    const rowCoverage = coverage[y]
    for (let x = 0; x < size; x += 1) {
      let opaqueSamples = 0
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = x + (sx + 0.5) / samples
          const py = y + (sy + 0.5) / samples
          if (inRoundedSquare(px, py, size, radius)) opaqueSamples += 1
        }
      }

      const offset = (y * size + x) * 4
      if (opaqueSamples === 0) {
        rgba[offset + 3] = 0
        continue
      }

      const backgroundCoverage = opaqueSamples / (samples * samples)
      const markCoverage = Math.min(1, rowCoverage[x])

      rgba[offset] = Math.round(BACKGROUND[0] + (MARK[0] - BACKGROUND[0]) * markCoverage)
      rgba[offset + 1] = Math.round(BACKGROUND[1] + (MARK[1] - BACKGROUND[1]) * markCoverage)
      rgba[offset + 2] = Math.round(BACKGROUND[2] + (MARK[2] - BACKGROUND[2]) * markCoverage)
      rgba[offset + 3] = Math.round(backgroundCoverage * 255)
    }
  }

  return encodePng(size, size, rgba)
}

mkdirSync(iconsDir, { recursive: true })

const outputs = [
  { path: join(publicDir, 'favicon.png'), size: 32, rounded: true, markScale: 0.62 },
  { path: join(iconsDir, 'icon-192.png'), size: 192, rounded: true, markScale: 0.62 },
  { path: join(iconsDir, 'icon-512.png'), size: 512, rounded: true, markScale: 0.62 },
  { path: join(iconsDir, 'maskable-192.png'), size: 192, rounded: false, markScale: 0.48 },
  { path: join(iconsDir, 'maskable-512.png'), size: 512, rounded: false, markScale: 0.48 },
  {
    path: join(iconsDir, 'apple-touch-icon.png'),
    size: 180,
    rounded: false,
    markScale: 0.58,
  },
]

for (const output of outputs) {
  writeFileSync(output.path, drawIcon(output.size, output))
  console.log(`gerado: ${output.path}`)
}
