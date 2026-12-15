/**
 * Filter types and logic for the circuit explorer.
 *
 * Two filtering stages:
 *   1. Global metric filters (density and influence)
 *   2. Treemap-only relation and position filters
 */

import { activationDensity, isCrossLayerTranscoder } from '@/lib/utils'
import type { GraphData, GraphLink, GraphNode } from '@/types/graph'

// ---------------------------------------------------------------------------
// Relation filter types
// ---------------------------------------------------------------------------

export type RelationType = 'parent-of' | 'direct-parent-of' | 'child-of' | 'direct-child-of'
export type Quantifier = 'at-least-one' | 'all'

/** A single feature target for a relation filter. */
export interface RelationFilterTarget {
  nodeId: string
  label: string
}

/**
 * Relation-based filter: selects features by their relationship to one or
 * more target features.
 */
export interface RelationFilter {
  id: string
  relation: RelationType
  quantifier: Quantifier
  targets: RelationFilterTarget[]
  /** When targets come from a cluster, store the cluster name for display. */
  clusterName?: string
}

// ---------------------------------------------------------------------------
// Position filter types
// ---------------------------------------------------------------------------

export interface PositionFilter {
  id: string
  /** Layer index string (e.g. "3"). */
  layer?: string
  /** Token ctx_idx. */
  token?: number
  /** Display label for the token. */
  tokenLabel?: string
}

// ---------------------------------------------------------------------------
// Relation helpers: human-readable label
// ---------------------------------------------------------------------------

export const RELATION_LABELS: Record<RelationType, string> = {
  'parent-of': 'input features of',
  'direct-parent-of': 'direct input features of',
  'child-of': 'output features of',
  'direct-child-of': 'direct output features of',
}

export const QUANTIFIER_LABELS: Record<Quantifier, string> = {
  'at-least-one': 'at least one',
  'all': 'all',
}

// ---------------------------------------------------------------------------
// Graph traversal utilities
// ---------------------------------------------------------------------------

export interface GraphAdjacency {
  parentsOf: Map<string, GraphLink[]>
  childrenOf: Map<string, GraphLink[]>
}

/**
 * Build adjacency maps for fast lookup.
 * A link goes from `source` → `target`.
 * "parent" of a node = nodes that are sources of edges going *into* that node.
 * "child" of a node = nodes that are targets of edges going *out of* that node.
 */
export function buildAdjacency(links: GraphLink[]): GraphAdjacency {
  /** parent-of: for a given target, which sources feed into it? */
  const parentsOf = new Map<string, GraphLink[]>()
  /** child-of: for a given source, which targets does it feed? */
  const childrenOf = new Map<string, GraphLink[]>()

  for (const link of links) {
    const src = String(link.source)
    const tgt = String(link.target)
    if (!parentsOf.has(tgt)) parentsOf.set(tgt, [])
    parentsOf.get(tgt)!.push(link)
    if (!childrenOf.has(src)) childrenOf.set(src, [])
    childrenOf.get(src)!.push(link)
  }

  return { parentsOf, childrenOf }
}

/**
 * Find all nodes reachable via BFS, using the provided endpoint from each link.
 */
export function bfsReachable(
  start: string,
  adjacency: Map<string, GraphLink[]>,
  nextNodeId: (link: GraphLink) => string,
): Set<string> {
  const visited = new Set<string>()
  const queue = [start]
  while (queue.length) {
    const current = queue.shift()!
    if (visited.has(current)) continue
    visited.add(current)
    for (const link of adjacency.get(current) ?? []) {
      const next = nextNodeId(link)
      if (!visited.has(next)) queue.push(next)
    }
  }
  visited.delete(start) // don't include the start node itself
  return visited
}

export function applyRelationFilterWithAdjacency(
  filter: RelationFilter,
  adjacency: GraphAdjacency,
): Set<string> {
  const { parentsOf, childrenOf } = adjacency
  const targetIds = filter.targets.map(t => String(t.nodeId))

  /**
   * For a single target node, return the set of node IDs matching the
   * specified relation.
   */
  function matchesForTarget(targetId: string): Set<string> {
    switch (filter.relation) {
      case 'direct-parent-of':
        // Direct parents of targetId = nodes that have a direct edge *to* targetId
        return new Set(parentsOf.get(targetId)?.map(link => String(link.source)) ?? [])
      case 'parent-of':
        // All ancestors (any path) that eventually reach targetId
        return bfsReachable(targetId, parentsOf, link => String(link.source))
      case 'direct-child-of':
        // Direct children of targetId = nodes that targetId has a direct edge *to*
        return new Set(childrenOf.get(targetId)?.map(link => String(link.target)) ?? [])
      case 'child-of':
        // All descendants (any path) reachable from targetId
        return bfsReachable(targetId, childrenOf, link => String(link.target))
    }
  }

  if (filter.quantifier === 'at-least-one') {
    const result = new Set<string>()
    for (const tid of targetIds) {
      for (const id of matchesForTarget(tid)) result.add(id)
    }
    if (filter.clusterName) {
      for (const tid of targetIds) result.delete(tid)
    }
    return result
  }

  // quantifier === 'all': intersection
  let result: Set<string> | null = null
  for (const tid of targetIds) {
    const matches = matchesForTarget(tid)
    if (result === null) {
      result = new Set(matches)
    } else {
      for (const id of result) {
        if (!matches.has(id)) result.delete(id)
      }
    }
  }
  const finalResult = result ?? new Set<string>()
  if (filter.clusterName) {
    for (const tid of targetIds) finalResult.delete(tid)
  }
  return finalResult
}

/**
 * Compute the set of node IDs that pass a single relation filter.
 *
 * "Parent of X" means the feature has an edge *to* X (i.e. X is the output
 * end). In graph terms source→target, the feature is the source, X is the
 * target.
 *
 * "Child of X" means X feeds *into* the feature. X is the source, the feature
 * is the target.
 */
// ---------------------------------------------------------------------------
// Position filter logic
// ---------------------------------------------------------------------------

export function applyPositionFilter(filter: PositionFilter, nodes: GraphNode[]): Set<string> {
  const result = new Set<string>()
  for (const node of nodes) {
    const matchLayer = filter.layer == null || String(node.layer) === filter.layer
    const matchToken = filter.token == null || node.ctx_idx === filter.token
    if (matchLayer && matchToken) result.add(node.node_id)
  }
  return result
}

// ---------------------------------------------------------------------------
// Combined filter application
// ---------------------------------------------------------------------------

/**
 * Apply all active relation and position filters to produce a set of
 * node IDs to keep. Filters are intersected (AND logic).
 * Returns `null` when no filters are active (show everything).
 */
export function computeFilteredNodeIds(
  relationFilters: RelationFilter[],
  positionFilters: PositionFilter[],
  nodes: GraphNode[],
  links: GraphLink[],
): Set<string> | null {
  if (relationFilters.length === 0 && positionFilters.length === 0) return null

  let result: Set<string> | null = null
  const adjacency = buildAdjacency(links)

  const intersect = (ids: Set<string>) => {
    if (result === null) {
      result = new Set(ids)
    } else {
      for (const id of result) {
        if (!ids.has(id)) result.delete(id)
      }
    }
  }

  for (const filter of relationFilters) {
    intersect(applyRelationFilterWithAdjacency(filter, adjacency))
  }

  for (const filter of positionFilters) {
    intersect(applyPositionFilter(filter, nodes))
  }

  return result
}

// ---------------------------------------------------------------------------
// Complete graph-filter pipeline
// ---------------------------------------------------------------------------

export interface GraphFilterParams {
  relationFilters: RelationFilter[]
  positionFilters: PositionFilter[]
  densityFilterEnabled: boolean
  densityKeepPct: number
  influenceFilterEnabled: boolean
  influenceKeepPct: number
}

export type GlobalGraphFilterParams = Pick<
  GraphFilterParams,
  | 'densityFilterEnabled'
  | 'densityKeepPct'
  | 'influenceFilterEnabled'
  | 'influenceKeepPct'
> & {
  edgeFilterPct: number
}

/** Activation-density samples used to derive the global density threshold. */
export function densityValues(nodes: GraphNode[]): number[] {
  return nodes
    .filter(isCrossLayerTranscoder)
    .map(activationDensity)
    .filter((value): value is number => value != null)
}

/** Absolute positive influence samples used to derive the global threshold. */
export function influenceValues(nodes: GraphNode[]): number[] {
  return nodes
    .filter(isCrossLayerTranscoder)
    .map(node => Math.abs(Number(node.influence) || 0))
    .filter(value => value > 0)
}

/** Threshold that keeps the lowest `keepPct%` of values. */
export function keepLowThreshold(values: number[], keepPct: number): number {
  if (!values.length) return Infinity
  const pct = Number.isFinite(keepPct) ? keepPct : 100
  return Math.max(0, Math.min(100, pct)) / 100
}

/** Threshold that keeps the highest `keepPct%` of values. */
export function keepTopThreshold(values: number[], keepPct: number): number {
  if (!values.length) return Infinity
  const pct = Number.isFinite(keepPct) ? keepPct : 100
  return 1 - Math.max(0, Math.min(100, pct)) / 100
}

interface IndexedEdgeWeight {
  index: number
  weight: number
}

/**
 * For each endpoint, sort its edges by absolute weight and record the fraction
 * accumulated by stronger edges before the current edge.
 */
function accumulatedFractionsBeforeEdge(
  links: GraphLink[],
  endpoint: 'source' | 'target',
): Float64Array {
  const groups = new Map<string, IndexedEdgeWeight[]>()
  links.forEach((link, index) => {
    const key = String(link[endpoint])
    const group = groups.get(key) ?? []
    group.push({ index, weight: Math.abs(Number(link.weight) || 0) })
    groups.set(key, group)
  })

  const fractions = new Float64Array(links.length)
  for (const group of groups.values()) {
    group.sort((left, right) => right.weight - left.weight || left.index - right.index)
    const totalWeight = group.reduce((sum, edge) => sum + edge.weight, 0)
    let accumulatedWeight = 0
    for (const edge of group) {
      fractions[edge.index] = totalWeight > 0 ? accumulatedWeight / totalWeight : 0
      accumulatedWeight += edge.weight
    }
  }
  return fractions
}

/**
 * Filter links after node filtering. A link is removed only when the stronger
 * edge weight accumulated at both endpoints exceeds the selected threshold.
 * At 100% no link is removed; at 0% only endpoint-leading edges survive.
 */
export function filterLinksByCumulativeCoverage(
  links: GraphLink[],
  thresholdPct: number,
): GraphLink[] {
  const threshold = Math.max(0, Math.min(100, thresholdPct)) / 100
  const sourceFractions = accumulatedFractionsBeforeEdge(links, 'source')
  const targetFractions = accumulatedFractionsBeforeEdge(links, 'target')

  return links.filter((_, index) =>
    sourceFractions[index] <= threshold || targetFractions[index] <= threshold,
  )
}

/**
 * Apply filters in one explicit pipeline:
 * relation/position nodes → density/influence nodes → dangling-link removal.
 */
export function filterGraphData(graph: GraphData, params: GraphFilterParams): GraphData {
  const {
    relationFilters,
    positionFilters,
    densityFilterEnabled,
    densityKeepPct,
    influenceFilterEnabled,
    influenceKeepPct,
  } = params

  const allowedNodeIds = computeFilteredNodeIds(
    relationFilters,
    positionFilters,
    graph.nodes,
    graph.links,
  )
  const relationPositionNodes = allowedNodeIds
    ? graph.nodes.filter(node => allowedNodeIds.has(String(node.node_id)))
    : graph.nodes

  const densitySamples = densityValues(graph.nodes)
  const densityThreshold = keepLowThreshold(densitySamples, densityKeepPct)
  const influenceSamples = influenceValues(graph.nodes)
  const influenceThreshold = keepTopThreshold(influenceSamples, influenceKeepPct)

  const nodes = relationPositionNodes.filter(node => {
    if (!isCrossLayerTranscoder(node)) return true

    const density = activationDensity(node)
    if (density === 0) return false
    if (
      densityFilterEnabled
      && densitySamples.length
      && density != null
      && density > densityThreshold
    ) return false

    const influence = Math.abs(Number(node.influence) || 0)
    if (
      influenceFilterEnabled
      && influenceSamples.length
      && influence < influenceThreshold
    ) return false

    return true
  })

  const nodeIds = new Set(nodes.map(node => String(node.node_id)))
  const links = graph.links.filter(link =>
    nodeIds.has(String(link.source)) && nodeIds.has(String(link.target)),
  )

  return { ...graph, nodes, links }
}

/** Apply only filters that define globally visible graph data. */
export function filterGlobalGraphData(
  graph: GraphData,
  params: GlobalGraphFilterParams,
): GraphData {
  const { edgeFilterPct, ...nodeFilterParams } = params
  const filteredGraph = filterGraphData(graph, {
    ...nodeFilterParams,
    relationFilters: [],
    positionFilters: [],
  })

  return {
    ...filteredGraph,
    links: filterLinksByCumulativeCoverage(filteredGraph.links, edgeFilterPct),
  }
}

/** Apply treemap-only relation and position filters to globally visible data. */
export function filterTreemapGraphData(
  graph: GraphData,
  relationFilters: RelationFilter[],
  positionFilters: PositionFilter[],
): GraphData {
  return filterGraphData(graph, {
    relationFilters,
    positionFilters,
    densityFilterEnabled: false,
    densityKeepPct: 100,
    influenceFilterEnabled: false,
    influenceKeepPct: 100,
  })
}

// ---------------------------------------------------------------------------
// Feature selection types
// ---------------------------------------------------------------------------

/** Represents a user selection of features from the TreeView or Heatmap. */
export type FeatureSelection =
  | { type: 'cluster'; clusterId: string }
  | { type: 'pair'; sourceId: string; targetId: string; }
  | { type: 'heatmap'; layer?: string; token?: number; tokenLabel?: string }

/** A pair of nodes selected via the drag interaction. */
export interface FeaturePair {
  source: import('@/types/graph').GraphNode
  target: import('@/types/graph').GraphNode
}

/** Build a human-readable description of a feature selection. */
export function selectionDescription(sel: FeatureSelection): string {
  switch (sel.type) {
    case 'cluster':
      return `Features within cluster ${sel.clusterId}`
    case 'pair':
      return `Feature pairs from cluster ${sel.sourceId} to cluster ${sel.targetId}`
    case 'heatmap': {
      const hasLayer = sel.layer != null
      const hasToken = sel.token != null
      if (hasLayer && hasToken) return `Features in (L${sel.layer}, "${sel.tokenLabel ?? sel.token}")`
      if (hasLayer) return `Features in L${sel.layer}`
      if (hasToken) return `Features in "${sel.tokenLabel ?? sel.token}"`
      return 'Features'
    }
  }
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

let _filterId = 0
export function nextFilterId(): string {
  return `filter-${++_filterId}`
}

/** Build a human-readable label for a relation filter tag. */
export function relationFilterLabel(filter: RelationFilter): string {
  const rel = RELATION_LABELS[filter.relation]
  if (filter.targets.length === 1) {
    const t = filter.targets[0]
    return `${rel} feature ${t.label}`
  }
  if (filter.clusterName) {
    const q = QUANTIFIER_LABELS[filter.quantifier]
    return `${rel} ${q} feature in cluster ${filter.clusterName}`
  }
  const q = QUANTIFIER_LABELS[filter.quantifier]
  return `${rel} ${q} ${filter.targets.length} selected features`
}

/** Build a human-readable label for a position filter tag. */
export function positionFilterLabel(filter: PositionFilter): string {
  const parts: string[] = []
  if (filter.layer != null) parts.push(`L${filter.layer}`)
  if (filter.token != null) parts.push(`"${filter.tokenLabel ?? filter.token}"`)
  if (parts.length === 2) return `in (${parts.join(', ')})`
  return `in ${parts[0]}`
}
