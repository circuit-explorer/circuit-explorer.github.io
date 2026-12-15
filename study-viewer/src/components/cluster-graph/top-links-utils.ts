import type { GraphLink, GraphNode } from '../../types/graph'

interface TraversalEdge {
  from: string
  to: string
  weight: number
}

function rawType(node: GraphNode | undefined): string {
  return String(node?.feature_type || '').trim().toLowerCase()
}

function isOutputNode(node: GraphNode | undefined): boolean {
  const t = rawType(node)
  return t === 'logit' || t === 'output'
}

function isErrorNode(node: GraphNode | undefined): boolean {
  if (!node) return true
  return rawType(node).includes('error')
}

export function buildTopNLinks(
  startNodeId: string | null,
  direction: 'forward' | 'backward',
  nodes: GraphNode[],
  links: GraphLink[],
  topN: number,
  maxDepth = 60,
): { edges: TraversalEdge[]; nodeIds: Set<string>; errorNodeIds: Set<string> } {
  if (!startNodeId || topN <= 0) return { edges: [], nodeIds: new Set(), errorNodeIds: new Set() }
  const nodeMap = new Map(nodes.map(node => [String(node.node_id), node]))
  const edgeMap = new Map<string, Array<{ nodeId: string; weight: number }>>()

  for (const link of links) {
    const source = String(link.source)
    const target = String(link.target)
    const key = direction === 'forward' ? source : target
    const next = direction === 'forward' ? target : source
    if (!edgeMap.has(key)) edgeMap.set(key, [])
    edgeMap.get(key)!.push({ nodeId: next, weight: Number(link.weight ?? 1) || 0 })
  }

  const edges: TraversalEdge[] = []
  const nodeIds = new Set<string>([String(startNodeId)])
  const errorNodeIds = new Set<string>()
  const queue: Array<{ nodeId: string; depth: number; ancestors: Set<string> }> = [{
    nodeId: String(startNodeId),
    depth: 0,
    ancestors: new Set([String(startNodeId)]),
  }]

  while (queue.length) {
    const { nodeId, depth, ancestors } = queue.shift()!
    if (depth >= maxDepth) continue

    const node = nodeMap.get(nodeId)
    if (direction === 'forward' && isOutputNode(node)) continue
    if (direction === 'backward' && rawType(node) === 'embedding') continue

    const candidates = edgeMap.get(nodeId) ?? []
    const valid: Array<{ nodeId: string; weight: number }> = []
    for (const candidate of candidates) {
      const nextNode = nodeMap.get(candidate.nodeId)
      if (isErrorNode(nextNode)) {
        errorNodeIds.add(candidate.nodeId)
        continue
      }
      if (!ancestors.has(candidate.nodeId)) valid.push(candidate)
    }

    valid.sort((a, b) => b.weight - a.weight)
    for (const candidate of valid.slice(0, topN)) {
      const nextAncestors = new Set(ancestors)
      nextAncestors.add(candidate.nodeId)
      nodeIds.add(candidate.nodeId)
      edges.push({ from: nodeId, to: candidate.nodeId, weight: candidate.weight })
      queue.push({ nodeId: candidate.nodeId, depth: depth + 1, ancestors: nextAncestors })
    }
  }

  return { edges, nodeIds, errorNodeIds }
}
