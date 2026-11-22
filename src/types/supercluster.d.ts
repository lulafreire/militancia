declare module 'supercluster' {
  export type BBox = [number, number, number, number]

  export interface PointFeature<P = Record<string, unknown>> {
    type: 'Feature'
    properties: P
    geometry: { type: 'Point'; coordinates: [number, number] }
  }

  export interface ClusterProperties {
    cluster: true
    cluster_id: number
    point_count: number
    point_count_abbreviated: string
  }

  export interface ClusterFeature<P = Record<string, unknown>> extends PointFeature<P> {
    properties: P & ClusterProperties
  }

  export interface SuperclusterOptions<P = Record<string, unknown>> {
    minZoom?: number
    maxZoom?: number
    minPoints?: number
    radius?: number
    extent?: number
    nodeSize?: number
    map?: (properties: P) => P
    reduce?: (accumulated: P, properties: P) => void
  }

  export default class Supercluster<P = Record<string, unknown>> {
    constructor(options?: SuperclusterOptions<P>)
    load(points: PointFeature<P>[]): this
    getClusters(bbox: BBox, zoom: number): Array<ClusterFeature<P> | PointFeature<P>>
    getClusterExpansionZoom(clusterId: number): number
    getLeaves(clusterId: number, limit?: number, offset?: number): PointFeature<P>[]
  }
}
