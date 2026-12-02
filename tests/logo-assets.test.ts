// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  computeBounds,
  flattenPathSegments,
  parsePathData,
  readSvgPaths,
} from '../scripts/lib/svg-path.mjs'

const root = join(fileURLToPath(new URL('..', import.meta.url)))

/** Vermelho do partido (`appConfig.colors.primary`). */
const PARTY_RED = { r: 198, g: 40, b: 40 }
const WHITE = { r: 255, g: 255, b: 255 }

interface DecodedPng {
  width: number
  height: number
  pixels: Uint8Array
}

/**
 * Decodifica um PNG gerado por `scripts/generate-icons.mjs`.
 *
 * O gerador grava todas as linhas com o filtro `None` (0), então basta inflar
 * o bloco `IDAT` para ler os pixels diretamente — sem reconstruir filtros.
 */
function decodePng(buffer: Buffer): DecodedPng {
  expect(Array.from(buffer.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10])

  let offset = 8
  let width = 0
  let height = 0
  const idat: Buffer[] = []

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('ascii', offset + 4, offset + 8)
    const data = buffer.subarray(offset + 8, offset + 8 + length)

    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      expect(data[8]).toBe(8) // profundidade de 8 bits
      expect(data[9]).toBe(6) // RGBA
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }

    offset += 12 + length
  }

  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * 4
  const pixels = new Uint8Array(stride * height)

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1)
    expect(raw[rowStart]).toBe(0) // filtro None
    raw.copy(pixels, y * stride, rowStart + 1, rowStart + 1 + stride)
  }

  return { width, height, pixels }
}

function pixelAt(image: DecodedPng, x: number, y: number) {
  const offset = (y * image.width + x) * 4
  return {
    r: image.pixels[offset],
    g: image.pixels[offset + 1],
    b: image.pixels[offset + 2],
    a: image.pixels[offset + 3],
  }
}

const icons = [
  { file: 'public/favicon.png', size: 32, rounded: true },
  { file: 'public/icons/icon-192.png', size: 192, rounded: true },
  { file: 'public/icons/icon-512.png', size: 512, rounded: true },
  { file: 'public/icons/maskable-192.png', size: 192, rounded: false },
  { file: 'public/icons/maskable-512.png', size: 512, rounded: false },
  { file: 'public/icons/apple-touch-icon.png', size: 180, rounded: false },
] as const

describe('marca e ícones do app', () => {
  it('mantém a fonte da marca no repositório, com atribuição ao Bootstrap Icons', () => {
    const svg = readFileSync(join(root, 'assets', 'logo', 'flag-fill.svg'), 'utf8')

    expect(svg).toContain('Bootstrap Icons')
    expect(svg).toContain('MIT')
    expect(svg).toContain('flag-fill')

    const { viewBox, paths } = readSvgPaths(svg)
    expect(viewBox).toEqual({ x: 0, y: 0, width: 16, height: 16 })
    expect(paths).toHaveLength(1)
  })

  it('resolve coordenadas relativas e absolutas do path', () => {
    const segments = parsePathData('M10 10 l5 0 h2 v3 Z')
    expect(segments).toEqual([
      { type: 'M', x: 10, y: 10 },
      { type: 'L', x: 15, y: 10 },
      { type: 'H', x: 17 },
      { type: 'V', y: 13 },
      { type: 'Z' },
    ])
  })

  it('achata a bandeira dentro dos limites esperados', () => {
    const svg = readFileSync(join(root, 'assets', 'logo', 'flag-fill.svg'), 'utf8')
    const { paths } = readSvgPaths(svg)
    const polygons = paths.flatMap((path) => flattenPathSegments(parsePathData(path)))
    const bounds = computeBounds(polygons)

    expect(polygons).toHaveLength(1)
    expect(bounds.x).toBeCloseTo(2, 3)
    expect(bounds.y).toBeCloseTo(0, 3)
    expect(bounds.width).toBeCloseTo(13, 3)
    expect(bounds.height).toBeCloseTo(16, 3)
  })

  it.each(icons)('gera $file com as dimensões esperadas', ({ file, size }) => {
    const image = decodePng(readFileSync(join(root, file)))
    expect(image.width).toBe(size)
    expect(image.height).toBe(size)
  })

  it.each(icons)('desenha a bandeira branca sobre o fundo vermelho em $file', ({ file, size }) => {
    const image = decodePng(readFileSync(join(root, file)))

    // Fundo: vermelho do partido, opaco.
    expect(pixelAt(image, Math.floor(size / 2), 3)).toEqual({ ...PARTY_RED, a: 255 })

    // Marca: o mastro e a bandeira branca ocupam o centro do ícone.
    const center = pixelAt(image, Math.floor(size / 2), Math.floor(size / 2))
    expect(center).toEqual({ ...WHITE, a: 255 })
  })

  it.each(icons.filter((icon) => icon.rounded))(
    'mantém o canto arredondado em $file',
    ({ file }) => {
      const image = decodePng(readFileSync(join(root, file)))
      expect(pixelAt(image, 0, 0).a).toBe(0)
    },
  )

  it.each(icons.filter((icon) => !icon.rounded))('usa fundo cheio em $file', ({ file }) => {
    const image = decodePng(readFileSync(join(root, file)))
    expect(pixelAt(image, 0, 0)).toEqual({ ...PARTY_RED, a: 255 })
  })
})
