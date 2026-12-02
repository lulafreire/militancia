export type Point = [number, number]
export type Polygon = Point[]
export type Bounds = { x: number; y: number; width: number; height: number }

export type PathSegment =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'H'; x: number }
  | { type: 'V'; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: 'S'; x2: number; y2: number; x: number; y: number }
  | { type: 'Q'; x1: number; y1: number; x: number; y: number }
  | { type: 'T'; x: number; y: number }
  | {
      type: 'A'
      rx: number
      ry: number
      rotation: number
      largeArc: boolean
      sweep: boolean
      x: number
      y: number
    }
  | { type: 'Z' }

/** Lê o `viewBox` e os atributos `d` de um arquivo SVG. */
export function readSvgPaths(svg: string): { viewBox: Bounds; paths: string[] }

/** Converte o atributo `d` em uma lista de segmentos com coordenadas absolutas. */
export function parsePathData(data: string): PathSegment[]

/** Converte os segmentos em polilinhas (uma por subpath). */
export function flattenPathSegments(
  segments: PathSegment[],
  options?: { curveSteps?: number },
): Polygon[]

/** Calcula os limites (bounding box) de um conjunto de polilinhas. */
export function computeBounds(polygons: Polygon[]): Bounds
