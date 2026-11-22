// Gera os ícones do PWA em PNG usando apenas módulos nativos do Node.
// Uso: npm run icons
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const iconsDir = join(root, 'public', 'icons')
const publicDir = join(root, 'public')

const RED = [198, 40, 40]
const WHITE = [255, 255, 255]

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

function starPolygon(cx, cy, outerRadius, innerRadius) {
  const points = []
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? outerRadius : innerRadius
    const angle = -Math.PI / 2 + (index * Math.PI) / 5
    points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)])
  }
  return points
}

function pointInPolygon(x, y, polygon) {
  let inside = false
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const [xi, yi] = polygon[index]
    const [xj, yj] = polygon[previous]
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    if (intersects) inside = !inside
  }
  return inside
}

function inRoundedSquare(x, y, size, radius) {
  if (x < 0 || y < 0 || x >= size || y >= size) return false
  const clampX = Math.min(Math.max(x, radius), size - radius)
  const clampY = Math.min(Math.max(y, radius), size - radius)
  const dx = x - clampX
  const dy = y - clampY
  return dx * dx + dy * dy <= radius * radius
}

function drawIcon(size, { rounded, starScale }) {
  const rgba = Buffer.alloc(size * size * 4)
  const star = starPolygon(size / 2, size / 2, size * starScale, size * starScale * 0.42)
  const radius = rounded ? size * 0.22 : 0
  const samples = 3

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let red = 0
      let green = 0
      let blue = 0
      let alpha = 0
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = x + (sx + 0.5) / samples
          const py = y + (sy + 0.5) / samples
          if (!inRoundedSquare(px, py, size, radius)) continue
          const isStar = pointInPolygon(px, py, star)
          const color = isStar ? WHITE : RED
          red += color[0]
          green += color[1]
          blue += color[2]
          alpha += 255
        }
      }
      const total = samples * samples
      const offset = (y * size + x) * 4
      if (alpha === 0) {
        rgba[offset + 3] = 0
      } else {
        const coverage = alpha / (total * 255)
        rgba[offset] = Math.round(red / (coverage * total))
        rgba[offset + 1] = Math.round(green / (coverage * total))
        rgba[offset + 2] = Math.round(blue / (coverage * total))
        rgba[offset + 3] = Math.round(coverage * 255)
      }
    }
  }

  return encodePng(size, size, rgba)
}

mkdirSync(iconsDir, { recursive: true })

const outputs = [
  { path: join(publicDir, 'favicon.png'), size: 32, rounded: true, starScale: 0.34 },
  { path: join(iconsDir, 'icon-192.png'), size: 192, rounded: true, starScale: 0.34 },
  { path: join(iconsDir, 'icon-512.png'), size: 512, rounded: true, starScale: 0.34 },
  { path: join(iconsDir, 'maskable-192.png'), size: 192, rounded: false, starScale: 0.26 },
  { path: join(iconsDir, 'maskable-512.png'), size: 512, rounded: false, starScale: 0.26 },
  {
    path: join(iconsDir, 'apple-touch-icon.png'),
    size: 180,
    rounded: false,
    starScale: 0.3,
  },
]

for (const output of outputs) {
  writeFileSync(output.path, drawIcon(output.size, output))
  console.log(`gerado: ${output.path}`)
}
