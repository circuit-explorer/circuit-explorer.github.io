import type { Category, GraphData, GraphNode } from '@/types'
import {
  layerValue,
  normalizeType,
  type VisibleCluster,
} from './layout'
import { getOutputLabelFromClerp } from '@/lib/utils'
import type { ExplorerDispatch } from '@/state/circuitExplorer/store'
import { CircuitGraph } from '@/lib/circuitGraph'

export interface OutputCandidate {
  nodeId: string
  label: string
  probability: number
}

export interface TopLinkBounds {
  minCtx: number
  maxCtx: number
  minLayer: number
  maxLayer: number
}

export function addTopLinkClustersToGraph({
  ids,
  dispatch,
}: {
  ids: string[]
  dispatch: ExplorerDispatch
}): void {
  for (const id of new Set(ids)) {
    dispatch({ type: 'ADD_CLUSTER_TO_GRAPH', id })
  }
}

export function buildAssignments(data: GraphData): Map<string, string> {
  const graph = CircuitGraph.from(data)!
  const out = new Map<string, string>()
  for (const node of graph.nodes) {
    const cid = node.category_id
    if (cid) out.set(String(node.node_id), cid)
  }
  return out
}

export function buildOutputCandidates(nodes: GraphNode[]): OutputCandidate[] {
  return nodes
    .filter(node => normalizeType(node.feature_type) === 'output')
    .map(node => {
      const probability = Number(node.token_prob)
      return {
        nodeId: String(node.node_id),
        label: String(getOutputLabelFromClerp(node.clerp) ?? node.node_id),
        probability: Number.isFinite(probability) ? probability : -Infinity,
      }
    })
    .sort((a, b) => {
      if (a.probability !== b.probability) return b.probability - a.probability
      return a.nodeId.localeCompare(b.nodeId)
    })
}

export function buildVisibleClusters({
  data,
  assignments,
  expanded,
  visibleNodeIdsByCluster,
}: {
  data: GraphData
  assignments: Map<string, string>
  expanded: Set<string>
  visibleNodeIdsByCluster?: ReadonlyMap<string, ReadonlySet<string>>
}): VisibleCluster[] {
  const graph = CircuitGraph.from(data)!
  const cats = data.categories ?? []
  if (visibleNodeIdsByCluster && cats.length) {
    return [...visibleNodeIdsByCluster]
      .map(([id, nodeIds]) => visibleClusterFromId(id, graph, assignments, nodeIds))
      .filter((cluster): cluster is VisibleCluster => !!cluster && cluster.nodeIds.length > 0)
  }

  if (!cats.length) {
    const byType = new Map<string, GraphNode[]>()
    for (const node of data.nodes) {
      const type = normalizeType(node.feature_type)
      if (type === 'embedding' || type === 'output') continue
      const key = `layer:${layerValue(node)}`
      if (!byType.has(key)) byType.set(key, [])
      byType.get(key)!.push(node)
    }
    return [...byType.entries()]
      .filter(([id]) => !visibleNodeIdsByCluster || visibleNodeIdsByCluster.has(id))
      .map(([id, nodes]) => ({
        id,
        name: id.replace('layer:', 'Layer '),
        hasChildren: false,
        depth: 0,
        nodeIds: nodes
          .map(n => String(n.node_id))
          .filter(nodeId => visibleNodeIdsByCluster?.get(id)?.has(nodeId) ?? true),
      }))
  }

  const out: VisibleCluster[] = []
  const walk = (list: Category[], depth: number) => {
    for (const cat of list) {
      const kids = cat.children ?? []
      if (kids.length && expanded.has(cat.id)) {
        walk(kids, depth + 1)
        continue
      }
      const ids = new Set(graph.categorySubtreeIds(cat.id))
      out.push({
        id: cat.id,
        name: cat.name || cat.id,
        hasChildren: kids.length > 0,
        depth,
        nodeIds: data.nodes.filter(n => ids.has(assignments.get(String(n.node_id)) ?? '')).map(n => String(n.node_id)),
      })
    }
  }
  walk(cats, 0)
  return out.filter(cluster => cluster.nodeIds.length > 0 || cluster.hasChildren)
}

export function buildTopLinkBounds(nodes: GraphNode[]): TopLinkBounds {
  const ctxValues = nodes.map(node => Number(node.ctx_idx)).filter(Number.isFinite)
  const layerValues = nodes.map(layerValue).filter(Number.isFinite)
  return {
    minCtx: ctxValues.length ? Math.min(...ctxValues) : 0,
    maxCtx: ctxValues.length ? Math.max(...ctxValues) : 1,
    minLayer: layerValues.length ? Math.min(...layerValues) : -1,
    maxLayer: layerValues.length ? Math.max(...layerValues) : 1,
  }
}

function visibleClusterFromId(
  id: string,
  graph: CircuitGraph,
  assignments: Map<string, string>,
  visibleNodeIds?: ReadonlySet<string>,
): VisibleCluster | null {
  const cat = graph.getCategory(id)
  if (!cat) return null
  const ids = new Set(graph.categorySubtreeIds(id))
  return {
    id: cat.id,
    name: cat.name || cat.id,
    hasChildren: (cat.children ?? []).length > 0,
    depth: 0,
    nodeIds: graph.nodes
      .filter(n => ids.has(assignments.get(String(n.node_id)) ?? ''))
      .map(n => String(n.node_id))
      .filter(nodeId => !visibleNodeIds || visibleNodeIds.has(nodeId)),
  }
}
