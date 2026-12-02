// Parser e achatamento de paths SVG.
//
// Implementa a gramática do atributo `d` (SVG 1.1/2) e converte os segmentos
// em polilinhas, para que o rasterizador possa preencher a forma com a regra
// `nonzero` (padrão do SVG).
//
// Sem dependências externas: apenas JavaScript puro.

/**
 * @typedef {[number, number]} Point
 * @typedef {Point[]} Polygon
 * @typedef {{ x: number, y: number, width: number, height: number }} Bounds
 */

/** Número de segmentos usados para achatar cada curva. */
const DEFAULT_CURVE_STEPS = 24

/**
 * Lê o `viewBox` e os atributos `d` de um arquivo SVG.
 *
 * @param {string} svg Conteúdo do arquivo SVG.
 * @returns {{ viewBox: Bounds, paths: string[] }}
 */
export function readSvgPaths(svg) {
  const viewBoxMatch = svg.match(/viewBox\s*=\s*["']([^"']+)["']/i)
  if (!viewBoxMatch) {
    throw new Error('SVG sem viewBox: a marca precisa de um viewBox para ser rasterizada.')
  }

  const [minX, minY, width, height] = viewBoxMatch[1]
    .trim()
    .split(/[\s,]+/)
    .map((value) => Number(value))

  if (
    ![minX, minY, width, height].every((value) => Number.isFinite(value)) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new Error(`viewBox inválido: ${viewBoxMatch[1]}`)
  }

  const paths = [...svg.matchAll(/<path\b[^>]*?\bd\s*=\s*["']([^"']*)["']/gi)].map(
    (match) => match[1],
  )
  if (paths.length === 0) {
    throw new Error('SVG sem <path>: a marca precisa de ao menos um path.')
  }

  return { viewBox: { x: minX, y: minY, width, height }, paths }
}

/**
 * Converte o atributo `d` em uma lista de segmentos com coordenadas absolutas.
 *
 * Comandos suportados: M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, A/a e Z/z.
 * Comandos relativos são resolvidos aqui (a partir do ponto corrente), de modo
 * que o achatamento possa trabalhar apenas com coordenadas absolutas.
 *
 * @param {string} data Atributo `d` do path.
 * @returns {Array<Record<string, number | boolean | string>>}
 */
export function parsePathData(data) {
  /** @type {Array<Record<string, number | boolean | string>>} */
  const segments = []
  let index = 0
  const length = data.length

  const isSeparator = (char) =>
    char === ' ' || char === '\t' || char === '\n' || char === '\r' || char === '\f' || char === ','

  function skipSeparators() {
    while (index < length && isSeparator(data[index])) index += 1
  }

  function readNumber() {
    skipSeparators()
    const start = index
    if (data[index] === '+' || data[index] === '-') index += 1
    while (index < length && data[index] >= '0' && data[index] <= '9') index += 1
    if (data[index] === '.') {
      index += 1
      while (index < length && data[index] >= '0' && data[index] <= '9') index += 1
    }
    if (data[index] === 'e' || data[index] === 'E') {
      index += 1
      if (data[index] === '+' || data[index] === '-') index += 1
      while (index < length && data[index] >= '0' && data[index] <= '9') index += 1
    }
    if (index === start) {
      throw new Error(`Número inválido na posição ${start} do path SVG.`)
    }
    const value = Number(data.slice(start, index))
    if (!Number.isFinite(value)) {
      throw new Error(`Número inválido na posição ${start} do path SVG.`)
    }
    return value
  }

  function readFlag() {
    skipSeparators()
    const char = data[index]
    if (char !== '0' && char !== '1') {
      throw new Error(`Flag inválido na posição ${index} do path SVG.`)
    }
    index += 1
    return char === '1'
  }

  function readCommand() {
    skipSeparators()
    const char = data[index]
    if (char && /[a-zA-Z]/.test(char)) {
      index += 1
      return char
    }
    return null
  }

  /** @type {string | null} */
  let command = null
  let currentX = 0
  let currentY = 0
  let subpathX = 0
  let subpathY = 0

  while (index < length) {
    const next = readCommand()
    if (next) {
      command = next
    } else if (!command) {
      throw new Error(`Path SVG inválido: comando ausente na posição ${index}.`)
    }

    const relative = command !== command.toUpperCase()

    /** Resolve um par de coordenadas respeitando o comando relativo. */
    const resolvePoint = (x, y) => (relative ? [currentX + x, currentY + y] : [x, y])

    switch (command.toUpperCase()) {
      case 'M': {
        const [x, y] = resolvePoint(readNumber(), readNumber())
        segments.push({ type: 'M', x, y })
        currentX = x
        currentY = y
        subpathX = x
        subpathY = y
        // Pares extras após um moveto são linhas retas (regra do SVG).
        command = relative ? 'l' : 'L'
        break
      }
      case 'L': {
        const [x, y] = resolvePoint(readNumber(), readNumber())
        segments.push({ type: 'L', x, y })
        currentX = x
        currentY = y
        break
      }
      case 'H': {
        const x = relative ? currentX + readNumber() : readNumber()
        segments.push({ type: 'H', x })
        currentX = x
        break
      }
      case 'V': {
        const y = relative ? currentY + readNumber() : readNumber()
        segments.push({ type: 'V', y })
        currentY = y
        break
      }
      case 'C': {
        const [x1, y1] = resolvePoint(readNumber(), readNumber())
        const [x2, y2] = resolvePoint(readNumber(), readNumber())
        const [x, y] = resolvePoint(readNumber(), readNumber())
        segments.push({ type: 'C', x1, y1, x2, y2, x, y })
        currentX = x
        currentY = y
        break
      }
      case 'S': {
        const [x2, y2] = resolvePoint(readNumber(), readNumber())
        const [x, y] = resolvePoint(readNumber(), readNumber())
        segments.push({ type: 'S', x2, y2, x, y })
        currentX = x
        currentY = y
        break
      }
      case 'Q': {
        const [x1, y1] = resolvePoint(readNumber(), readNumber())
        const [x, y] = resolvePoint(readNumber(), readNumber())
        segments.push({ type: 'Q', x1, y1, x, y })
        currentX = x
        currentY = y
        break
      }
      case 'T': {
        const [x, y] = resolvePoint(readNumber(), readNumber())
        segments.push({ type: 'T', x, y })
        currentX = x
        currentY = y
        break
      }
      case 'A': {
        // Em arcos, apenas o ponto final pode ser relativo.
        const rx = readNumber()
        const ry = readNumber()
        const rotation = readNumber()
        const largeArc = readFlag()
        const sweep = readFlag()
        const [x, y] = resolvePoint(readNumber(), readNumber())
        segments.push({ type: 'A', rx, ry, rotation, largeArc, sweep, x, y })
        currentX = x
        currentY = y
        break
      }
      case 'Z': {
        segments.push({ type: 'Z' })
        currentX = subpathX
        currentY = subpathY
        // Depois de um closepath o próximo comando precisa ser explícito.
        command = null
        break
      }
      default:
        throw new Error(`Comando SVG desconhecido: ${command}`)
    }
  }

  return segments
}

/**
 * Converte os segmentos em polilinhas (uma por subpath).
 *
 * @param {Array<Record<string, number | boolean | string>>} segments
 * @param {{ curveSteps?: number }} [options]
 * @returns {Polygon[]}
 */
export function flattenPathSegments(segments, options = {}) {
  const curveSteps = options.curveSteps ?? DEFAULT_CURVE_STEPS
  /** @type {Polygon[]} */
  const polygons = []
  /** @type {Polygon} */
  let points = []
  let current = [0, 0]
  let subpathStart = [0, 0]
  /** @type {Point | null} */
  let lastCubicControl = null
  /** @type {Point | null} */
  let lastQuadraticControl = null

  function closeSubpath(close) {
    if (points.length === 0) return
    if (close) points.push([subpathStart[0], subpathStart[1]])
    polygons.push(points)
    points = []
  }

  for (const segment of segments) {
    switch (segment.type) {
      case 'M': {
        closeSubpath(false)
        current = [Number(segment.x), Number(segment.y)]
        subpathStart = [current[0], current[1]]
        points = [[current[0], current[1]]]
        break
      }
      case 'L': {
        current = [Number(segment.x), Number(segment.y)]
        points.push([current[0], current[1]])
        break
      }
      case 'H': {
        current = [Number(segment.x), current[1]]
        points.push([current[0], current[1]])
        break
      }
      case 'V': {
        current = [current[0], Number(segment.y)]
        points.push([current[0], current[1]])
        break
      }
      case 'C': {
        const p0 = current
        const p1 = [Number(segment.x1), Number(segment.y1)]
        const p2 = [Number(segment.x2), Number(segment.y2)]
        const p3 = [Number(segment.x), Number(segment.y)]
        points.push(...flattenCubic(p0, p1, p2, p3, curveSteps))
        current = p3
        lastCubicControl = p2
        break
      }
      case 'S': {
        const p0 = current
        const p1 = lastCubicControl ? reflect(p0, lastCubicControl) : [p0[0], p0[1]]
        const p2 = [Number(segment.x2), Number(segment.y2)]
        const p3 = [Number(segment.x), Number(segment.y)]
        points.push(...flattenCubic(p0, p1, p2, p3, curveSteps))
        current = p3
        lastCubicControl = p2
        break
      }
      case 'Q': {
        const p0 = current
        const p1 = [Number(segment.x1), Number(segment.y1)]
        const p2 = [Number(segment.x), Number(segment.y)]
        points.push(...flattenQuadratic(p0, p1, p2, curveSteps))
        current = p2
        lastQuadraticControl = p1
        break
      }
      case 'T': {
        const p0 = current
        const p1 = lastQuadraticControl ? reflect(p0, lastQuadraticControl) : [p0[0], p0[1]]
        const p2 = [Number(segment.x), Number(segment.y)]
        points.push(...flattenQuadratic(p0, p1, p2, curveSteps))
        current = p2
        lastQuadraticControl = p1
        break
      }
      case 'A': {
        const p0 = current
        const p1 = [Number(segment.x), Number(segment.y)]
        const curves = arcToCubicCurves(
          p0,
          Number(segment.rx),
          Number(segment.ry),
          Number(segment.rotation),
          Boolean(segment.largeArc),
          Boolean(segment.sweep),
          p1,
        )
        for (const curve of curves) {
          points.push(...flattenCubic(curve[0], curve[1], curve[2], curve[3], curveSteps))
        }
        current = p1
        break
      }
      case 'Z': {
        closeSubpath(true)
        current = [subpathStart[0], subpathStart[1]]
        points = [[current[0], current[1]]]
        break
      }
      default:
        throw new Error(`Segmento SVG desconhecido: ${String(segment.type)}`)
    }

    if (segment.type !== 'C' && segment.type !== 'S') lastCubicControl = null
    if (segment.type !== 'Q' && segment.type !== 'T') lastQuadraticControl = null
  }

  closeSubpath(false)
  return polygons
}

/**
 * Calcula os limites (bounding box) de um conjunto de polilinhas.
 *
 * @param {Polygon[]} polygons
 * @returns {Bounds}
 */
export function computeBounds(polygons) {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const polygon of polygons) {
    for (const [x, y] of polygon) {
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }

  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 0, height: 0 }
  }

  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/**
 * @param {Point} point
 * @param {Point} control
 * @returns {Point}
 */
function reflect(point, control) {
  return [2 * point[0] - control[0], 2 * point[1] - control[1]]
}

/**
 * @param {Point} p0
 * @param {Point} p1
 * @param {Point} p2
 * @param {Point} p3
 * @param {number} steps
 * @returns {Point[]}
 */
function flattenCubic(p0, p1, p2, p3, steps) {
  /** @type {Point[]} */
  const result = []
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps
    const mt = 1 - t
    const a = mt * mt * mt
    const b = 3 * mt * mt * t
    const c = 3 * mt * t * t
    const d = t * t * t
    result.push([
      a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
      a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
    ])
  }
  return result
}

/**
 * @param {Point} p0
 * @param {Point} p1
 * @param {Point} p2
 * @param {number} steps
 * @returns {Point[]}
 */
function flattenQuadratic(p0, p1, p2, steps) {
  const c1 = [p0[0] + (2 / 3) * (p1[0] - p0[0]), p0[1] + (2 / 3) * (p1[1] - p0[1])]
  const c2 = [p2[0] + (2 / 3) * (p1[0] - p2[0]), p2[1] + (2 / 3) * (p1[1] - p2[1])]
  return flattenCubic(p0, c1, c2, p2, steps)
}

/**
 * Converte um arco elíptico em curvas cúbicas (algoritmo da especificação SVG).
 *
 * @param {Point} from
 * @param {number} rx
 * @param {number} ry
 * @param {number} rotationDegrees
 * @param {boolean} largeArc
 * @param {boolean} sweep
 * @param {Point} to
 * @returns {Array<[Point, Point, Point, Point]>}
 */
function arcToCubicCurves(from, rx, ry, rotationDegrees, largeArc, sweep, to) {
  const [x1, y1] = from
  const [x2, y2] = to

  rx = Math.abs(rx)
  ry = Math.abs(ry)

  if (rx === 0 || ry === 0) {
    return [
      [
        [x1, y1],
        [x2, y2],
        [x2, y2],
        [x2, y2],
      ],
    ]
  }
  if (x1 === x2 && y1 === y2) return []

  const phi = (rotationDegrees * Math.PI) / 180
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)

  const dx = (x1 - x2) / 2
  const dy = (y1 - y2) / 2
  const x1p = cosPhi * dx + sinPhi * dy
  const y1p = -sinPhi * dx + cosPhi * dy

  // Ajusta os raios quando eles não são grandes o bastante para cobrir os pontos.
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
  if (lambda > 1) {
    const factor = Math.sqrt(lambda)
    rx *= factor
    ry *= factor
  }

  const sign = largeArc === sweep ? -1 : 1
  const numerator = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
  const denominator = rx * rx * y1p * y1p + ry * ry * x1p * x1p
  const coefficient = sign * Math.sqrt(Math.max(0, numerator / denominator))
  const cxp = (coefficient * rx * y1p) / ry
  const cyp = (-coefficient * ry * x1p) / rx
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2

  const startAngle = vectorAngle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
  let deltaAngle = vectorAngle(
    (x1p - cxp) / rx,
    (y1p - cyp) / ry,
    (-x1p - cxp) / rx,
    (-y1p - cyp) / ry,
  )
  if (!sweep && deltaAngle > 0) deltaAngle -= 2 * Math.PI
  else if (sweep && deltaAngle < 0) deltaAngle += 2 * Math.PI

  const segmentCount = Math.max(1, Math.ceil(Math.abs(deltaAngle) / (Math.PI / 2)))
  const delta = deltaAngle / segmentCount
  const factor = (4 / 3) * Math.tan(delta / 4)

  /** @type {Array<[Point, Point, Point, Point]>} */
  const curves = []
  let angle = startAngle

  for (let index = 0; index < segmentCount; index += 1) {
    const nextAngle = angle + delta
    const cosStart = Math.cos(angle)
    const sinStart = Math.sin(angle)
    const cosEnd = Math.cos(nextAngle)
    const sinEnd = Math.sin(nextAngle)

    const startPoint = ellipsePoint(cx, cy, rx, ry, cosPhi, sinPhi, cosStart, sinStart)
    const endPoint = ellipsePoint(cx, cy, rx, ry, cosPhi, sinPhi, cosEnd, sinEnd)
    const startDerivative = ellipseDerivative(rx, ry, cosPhi, sinPhi, cosStart, sinStart)
    const endDerivative = ellipseDerivative(rx, ry, cosPhi, sinPhi, cosEnd, sinEnd)

    curves.push([
      startPoint,
      [startPoint[0] + factor * startDerivative[0], startPoint[1] + factor * startDerivative[1]],
      [endPoint[0] - factor * endDerivative[0], endPoint[1] - factor * endDerivative[1]],
      endPoint,
    ])
    angle = nextAngle
  }

  return curves
}

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} rx
 * @param {number} ry
 * @param {number} cosPhi
 * @param {number} sinPhi
 * @param {number} cosAngle
 * @param {number} sinAngle
 * @returns {Point}
 */
function ellipsePoint(cx, cy, rx, ry, cosPhi, sinPhi, cosAngle, sinAngle) {
  return [
    cx + rx * cosPhi * cosAngle - ry * sinPhi * sinAngle,
    cy + rx * sinPhi * cosAngle + ry * cosPhi * sinAngle,
  ]
}

/**
 * @param {number} rx
 * @param {number} ry
 * @param {number} cosPhi
 * @param {number} sinPhi
 * @param {number} cosAngle
 * @param {number} sinAngle
 * @returns {Point}
 */
function ellipseDerivative(rx, ry, cosPhi, sinPhi, cosAngle, sinAngle) {
  return [
    -rx * cosPhi * sinAngle - ry * sinPhi * cosAngle,
    -rx * sinPhi * sinAngle + ry * cosPhi * cosAngle,
  ]
}

/**
 * @param {number} ux
 * @param {number} uy
 * @param {number} vx
 * @param {number} vy
 * @returns {number}
 */
function vectorAngle(ux, uy, vx, vy) {
  const dot = ux * vx + uy * vy
  const length = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy))
  if (length === 0) return 0
  const angle = Math.acos(Math.min(1, Math.max(-1, dot / length)))
  return ux * vy - uy * vx < 0 ? -angle : angle
}
