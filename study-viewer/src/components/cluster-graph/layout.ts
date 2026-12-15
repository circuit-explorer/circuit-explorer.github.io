import { getOutputLabelFromClerp } from '@/lib/utils'
import type { Category, GraphData, GraphLink, GraphNode } from '@/types'
import { Graph as DagreGraph, layout as runDagreLayout } from '@dagrejs/dagre'

const CARD_AREA = 150 * 52
const FORCE_PAD = 10
const FORCE_ITERS = 120
const FEATURE_W = 86
const FEATURE_H = 22

export type LayoutMode = 'token-layer' | 'causal-flow'

export interface LayoutItem {
  id: string
  name: string
  cx: number
  cy: number
  ax: number
  ay: number
  x: number
  y: number
  w: number
  h: number
  count: number
  hasChildren: boolean
  depth: number
  nodeIds: string[]
  miniHeatmap: Array<{ xNorm: number; yNorm: number; count: number }>
}

export interface FeatureItem {
  id: string
  nodeId: string
  type: 'embedding' | 'output'
  label: string
  cx: number
  cy: number
  w: number
  h: number
  transient?: boolean
  clusterWeights: Map<string, { count: number; weightSum: number; type: 'embedding' | 'output' }>
}

export interface AggregatedEdge {
  source: string
  target: string
  count: number
  weightSum: number
  absWeightSum: number
}

export interface VisibleCluster {
  id: string
  name: string
  hasChildren: boolean
  depth: number
  nodeIds: string[]
}

export function nodeCategoryId(node: GraphNode): string | null {
  return String(node.category_id ?? '').trim() || null
}

export function normalizeType(type: unknown): string {
  const t = String(type || '').trim().toLowerCase()
  if (t === 'logit') return 'output'
  return t
}

export function layerValue(node: GraphNode): number {
  const t = normalizeType(node.feature_type)
  if (t === 'embedding') return -1
  const n = Number(node.layer)
  return Number.isFinite(n) ? n : 0
}

export function findCatById(categories: Category[] | undefined, id: string): Category | null {
  for (const cat of categories ?? []) {
    if (cat.id === id) return cat
    const hit = findCatById(cat.children, id)
    if (hit) return hit
  }
  return null
}

export function getAllCatIds(cat?: Category | null): string[] {
  if (!cat) return []
  return [cat.id, ...(cat.children ?? []).flatMap(getAllCatIds)]
}

export function rectPorts(src: { cx: number; cy: number; w: number; h: number }, tgt: { cx: number; cy: number; w: number; h: number }) {
  const sw = Math.max(1, src.w) / 2
  const sh = Math.max(1, src.h) / 2
  const tw = Math.max(1, tgt.w) / 2
  const th = Math.max(1, tgt.h) / 2
  const dx = (tgt.cx - src.cx) || 1e-6
  const dy = (tgt.cy - src.cy) || 1e-6
  const ss = Math.min(sw / Math.abs(dx), sh / Math.abs(dy))
  const ts = Math.min(tw / Math.abs(dx), th / Math.abs(dy))
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const ux = dx / len
  const uy = dy / len
  return {
    sx: src.cx + dx * ss + ux * 1.6,
    sy: src.cy + dy * ss + uy * 1.6,
    tx: tgt.cx - dx * ts - ux * 1.6,
    ty: tgt.cy - dy * ts - uy * 1.6,
  }
}

export function curvedPath(source: string, target: string, p: { sx: number; sy: number; tx: number; ty: number }, s: LayoutItem, t: LayoutItem) {
  const a = source < target ? s : t
  const b = source < target ? t : s
  const cdx = (b.cx - a.cx) || 1e-6
  const cdy = (b.cy - a.cy) || 1e-6
  const len = Math.sqrt(cdx * cdx + cdy * cdy) || 1
  const nx = -cdy / len
  const ny = cdx / len
  const sign = source < target ? 1 : -1
  const lane = Math.min(16, Math.max(9, len * 0.08))
  const bend = Math.min(46, Math.max(22, len * 0.22))
  const sx = p.sx + nx * lane * sign
  const sy = p.sy + ny * lane * sign
  const tx = p.tx + nx * lane * sign
  const ty = p.ty + ny * lane * sign
  return `M ${sx} ${sy} Q ${(sx + tx) / 2 + nx * bend * sign} ${(sy + ty) / 2 + ny * bend * sign} ${tx} ${ty}`
}

export function cardImpact(item: LayoutItem, selectedId: string | null, selectedFeatureId: string | null, edges: AggregatedEdge[], featureById: Map<string, FeatureItem>): number {
  if (selectedFeatureId) {
    const feature = featureById.get(selectedFeatureId)
    if (!feature) return 0
    const weights = [...feature.clusterWeights.values()].map(v => v.weightSum)
    const max = Math.max(1, ...weights)
    const w = feature.clusterWeights.get(item.id)?.weightSum ?? 0
    return w ? Math.log1p(w) / Math.log1p(max) : 0
  }
  if (!selectedId) return 0
  if (selectedId === item.id) return 1
  const connected = edges.filter(e => e.source === selectedId || e.target === selectedId)
  const max = Math.max(1, ...connected.map(e => e.absWeightSum))
  const edge = connected.find(e => e.source === item.id || e.target === item.id)
  return edge ? Math.log1p(edge.absWeightSum) / Math.log1p(max) : 0
}

export function buildClusterGraphLayout({
  data,
  visibleClusters,
  size,
  edgeKeepPct,
  layoutMode,
  overrides,
  heatmapVisibleClusterIds,
  showEmbedding,
  showOutput,
  effectiveOutputNodeId,
  extraOutputNodeIds,
  focusNodeIds,
}: {
  data: GraphData
  visibleClusters: VisibleCluster[]
  size: { w: number; h: number }
  edgeKeepPct: number
  layoutMode: LayoutMode
  overrides: Record<string, { cx: number; cy: number }>
  heatmapVisibleClusterIds: Set<string>
  showEmbedding: boolean
  showOutput: boolean
  effectiveOutputNodeId: string | null
  extraOutputNodeIds?: Set<string>
  focusNodeIds?: Set<string>
}) {
  const width = size.w
  const height = size.h
  const margin = { top: showOutput ? 54 : 34, bottom: showEmbedding ? 54 : 36, left: 32, right: 32 }
  const card = cardSizeForViewport(width, height)
  const nodeById = new Map(data.nodes.map(n => [String(n.node_id), n]))
  const allCtx = data.nodes.map(n => Number(n.ctx_idx)).filter(Number.isFinite)
  const minCtx = allCtx.length ? Math.min(...allCtx) : 0
  const maxCtx = allCtx.length ? Math.max(...allCtx) : 1
  const allLayers = data.nodes.map(layerValue).filter(Number.isFinite)
  const heatmapMinLayer = allLayers.length ? Math.min(...allLayers) : -1
  const heatmapMaxLayer = allLayers.length ? Math.max(...allLayers) : 1
  const byVisibleNode = new Map<string, string>()
  for (const c of visibleClusters) for (const id of c.nodeIds) byVisibleNode.set(id, c.id)

  const xForCtx = (ctx: number) => {
    const minX = margin.left + card.w / 2
    const maxX = width - margin.right - card.w / 2
    if (maxCtx <= minCtx) return (minX + maxX) / 2
    return minX + Math.max(0, Math.min(1, (ctx - minCtx) / (maxCtx - minCtx))) * (maxX - minX)
  }
  const means = new Map<string, { layer: number; ctx: number; nodes: GraphNode[] }>()
  for (const c of visibleClusters) {
    const nodes = c.nodeIds.map(id => nodeById.get(id)).filter((n): n is GraphNode => !!n)
    const positionNodes = focusNodeIds?.size
      ? nodes.filter(node => focusNodeIds.has(String(node.node_id)))
      : nodes
    const meanNodes = positionNodes.length ? positionNodes : nodes
    const ctxs = meanNodes.map(n => Number(n.ctx_idx)).filter(Number.isFinite)
    const layers = meanNodes.map(layerValue).filter(Number.isFinite)
    means.set(c.id, {
      nodes,
      ctx: ctxs.length ? ctxs.reduce((a, b) => a + b, 0) / ctxs.length : (minCtx + maxCtx) / 2,
      layer: layers.length ? layers.reduce((a, b) => a + b, 0) / layers.length : heatmapMinLayer,
    })
  }
  const semanticLayers = visibleClusters.map(c => Math.round(means.get(c.id)?.layer ?? 0)).filter(Number.isFinite)
  const layoutMinLayer = semanticLayers.length ? Math.min(...semanticLayers) : heatmapMinLayer
  const layoutMaxLayer = semanticLayers.length ? Math.max(...semanticLayers) : heatmapMaxLayer
  const yForLayer = (layer: number) => {
    const minY = margin.top + card.h / 2
    const maxY = height - margin.bottom - card.h / 2
    if (layoutMaxLayer <= layoutMinLayer) return (minY + maxY) / 2
    return maxY - Math.max(0, Math.min(1, (layer - layoutMinLayer) / (layoutMaxLayer - layoutMinLayer))) * (maxY - minY)
  }

  const edges = aggregateEdges(data.links, byVisibleNode, edgeKeepPct)
  const pos = new Map<string, { x: number; y: number }>()
  if (layoutMode === 'token-layer') {
    const bins = new Map<number, string[]>()
    for (const c of visibleClusters) {
      const key = Math.round(means.get(c.id)?.layer ?? 0)
      if (!bins.has(key)) bins.set(key, [])
      bins.get(key)!.push(c.id)
    }
    for (const [bin, ids] of bins.entries()) {
      for (const p of layoutXInBin(ids, yForLayer(bin), width, margin, card.w, id => xForCtx(means.get(id)?.ctx ?? 0))) {
        pos.set(p.id, { x: p.x, y: p.y })
      }
    }
  }

  const items: LayoutItem[] = visibleClusters.map(c => {
    const p = pos.get(c.id) ?? { x: width / 2, y: height / 2 }
    const ov = overrides[c.id]
    const nodes = means.get(c.id)?.nodes ?? []
    const heatmap = buildMiniHeatmap(nodes, minCtx, maxCtx, heatmapMinLayer, heatmapMaxLayer)
    const expanded = heatmapVisibleClusterIds.has(c.id)
    const itemSize = {
      w: expanded ? card.w : FEATURE_W,
      h: expanded ? card.h : FEATURE_H,
    }
    return {
      id: c.id,
      name: c.name,
      cx: ov?.cx ?? p.x,
      cy: ov?.cy ?? p.y,
      ax: ov?.cx ?? p.x,
      ay: ov?.cy ?? p.y,
      x: (ov?.cx ?? p.x) - itemSize.w / 2,
      y: (ov?.cy ?? p.y) - itemSize.h / 2,
      w: itemSize.w,
      h: itemSize.h,
      count: nodes.length,
      hasChildren: c.hasChildren,
      depth: c.depth,
      nodeIds: c.nodeIds,
      miniHeatmap: heatmap.length ? heatmap : [{ xNorm: 0.5, yNorm: 0.5, count: Math.max(1, nodes.length) }],
    }
  })
  if (layoutMode === 'token-layer') applyForce(items, width, height, margin)
  if (layoutMode === 'causal-flow') applyDagre(items, edges, width, height, margin)
  for (const item of items) {
    const override = overrides[item.id]
    if (!override) continue
    item.cx = override.cx
    item.cy = override.cy
    item.x = override.cx - item.w / 2
    item.y = override.cy - item.h / 2
  }
  const featureItems = buildFeatureItems(data.nodes, data.links, byVisibleNode, items, width, height, margin, data.metadata?.prompt_tokens ?? [], showEmbedding, showOutput, layoutMode === 'causal-flow', effectiveOutputNodeId, extraOutputNodeIds)
  return { items, edges, featureItems, width, height, margin }
}

function cardSizeForViewport(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { w: 150, h: 52 }
  }
  const ratio = width / height
  return {
    w: Math.round(Math.sqrt(CARD_AREA * ratio) * 100) / 100,
    h: Math.round(Math.sqrt(CARD_AREA / ratio) * 100) / 100,
  }
}

function layoutXInBin(ids: string[], cy: number, width: number, margin: { left: number; right: number }, cardW: number, preferredX: (id: string) => number) {
  const minX = margin.left + cardW / 2
  const maxX = width - margin.right - cardW / 2
  const minGap = cardW + 24
  const sorted = ids.map(id => ({ id, px: preferredX(id) })).sort((a, b) => a.px - b.px)
  if (sorted.length <= 1) return sorted.map(d => ({ id: d.id, x: Math.max(minX, Math.min(maxX, d.px)), y: cy }))

  if (maxX - minX < (sorted.length - 1) * minGap) {
    const step = (maxX - minX) / Math.max(1, sorted.length - 1)
    return sorted.map((d, i) => ({ id: d.id, x: minX + i * step, y: cy }))
  }

  const xs = sorted.map(d => Math.max(minX, Math.min(maxX, d.px)))
  for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + minGap)
  for (let i = xs.length - 2; i >= 0; i--) xs[i] = Math.min(xs[i], xs[i + 1] - minGap)
  if (xs[0] < minX) for (let i = 0, d = minX - xs[0]; i < xs.length; i++) xs[i] += d
  if (xs[xs.length - 1] > maxX) for (let i = 0, d = xs[xs.length - 1] - maxX; i < xs.length; i++) xs[i] -= d
  return sorted.map((d, i) => ({ id: d.id, x: xs[i], y: cy }))
}

function applyForce(items: LayoutItem[], width: number, height: number, margin: { top: number; bottom: number; left: number; right: number }) {
  if (!items.length) return
  for (let iter = 0; iter < FORCE_ITERS; iter++) {
    for (const it of items) {
      it.cx += (it.ax - it.cx) * 0.06
      it.cy += (it.ay - it.cy) * 0.06
    }
    for (let i = 0; i < items.length; i++) {
      const a = items[i]
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j]
        const dx = b.cx - a.cx
        const dy = b.cy - a.cy
        const ox = (a.w + b.w) / 2 + FORCE_PAD - Math.abs(dx)
        const oy = (a.h + b.h) / 2 + FORCE_PAD - Math.abs(dy)
        if (ox <= 0 || oy <= 0) continue
        if (ox < oy) {
          const push = (ox / 2) * (dx >= 0 ? 1 : -1)
          a.cx -= push
          b.cx += push
        } else {
          const push = (oy / 2) * (dy >= 0 ? 1 : -1)
          a.cy -= push
          b.cy += push
        }
      }
    }
    for (const it of items) placeItem(it, it.cx, it.cy, width, height, margin)
  }
}

function placeItem(item: LayoutItem, cx: number, cy: number, width: number, height: number, margin: { top: number; bottom: number; left: number; right: number }) {
  item.cx = Math.max(margin.left + item.w / 2, Math.min(width - margin.right - item.w / 2, cx))
  item.cy = Math.max(margin.top + item.h / 2, Math.min(height - margin.bottom - item.h / 2, cy))
  item.x = item.cx - item.w / 2
  item.y = item.cy - item.h / 2
}

function applyDagre(
  clusters: LayoutItem[],
  edges: AggregatedEdge[],
  width: number,
  height: number,
  margin: { top: number; bottom: number; left: number; right: number },
) {
  if (!clusters.length) return
  const graph = new DagreGraph({ directed: true })
  graph.setGraph({ rankdir: 'BT', ranker: 'tight-tree', nodesep: 12, ranksep: 40 })
  graph.setDefaultEdgeLabel(() => ({}))
  for (const cluster of clusters) graph.setNode(cluster.id, { width: cluster.w, height: cluster.h })
  for (const edge of edges) graph.setEdge(edge.source, edge.target)
  runDagreLayout(graph)

  const bounds = graph.graph()
  const availableW = width - margin.left - margin.right
  const availableH = height - margin.top - margin.bottom
  const graphWidth = Number(bounds.width) || availableW
  const graphHeight = Number(bounds.height) || availableH
  const scaleX = Math.min(1, availableW / graphWidth)
  const scaleY = Math.min(1, availableH / graphHeight)
  const offsetX = margin.left + (availableW - graphWidth * scaleX) / 2
  const offsetY = margin.top + (availableH - graphHeight * scaleY) / 2
  for (const item of clusters) {
    const node = graph.node(item.id)
    placeItem(item, node.x * scaleX + offsetX, node.y * scaleY + offsetY, width, height, margin)
  }
}

function buildMiniHeatmap(nodes: GraphNode[], minCtx: number, maxCtx: number, minLayer: number, maxLayer: number) {
  const byCell = new Map<string, { ctx: number; layer: number; count: number }>()
  for (const node of nodes) {
    const ctx = Number(node.ctx_idx)
    const layer = layerValue(node)
    if (!Number.isFinite(ctx) || !Number.isFinite(layer)) continue
    const key = `${ctx}|${layer}`
    const prev = byCell.get(key) ?? { ctx, layer, count: 0 }
    prev.count += 1
    byCell.set(key, prev)
  }
  return [...byCell.values()].map(v => ({
    xNorm: maxCtx > minCtx ? (v.ctx - minCtx) / (maxCtx - minCtx) : 0.5,
    yNorm: maxLayer > minLayer ? (v.layer - minLayer) / (maxLayer - minLayer) : 0.5,
    count: v.count,
  }))
}

function aggregateEdges(links: GraphLink[], byVisibleNode: Map<string, string>, keepPct: number): AggregatedEdge[] {
  const byPair = new Map<string, AggregatedEdge>()
  for (const link of links) {
    const source = byVisibleNode.get(String(link.source))
    const target = byVisibleNode.get(String(link.target))
    if (!source || !target || source === target) continue
    const key = `${source}|${target}`
    const prev = byPair.get(key) ?? { source, target, count: 0, weightSum: 0, absWeightSum: 0 }
    const weight = Number(link.weight) || 0
    prev.count += 1
    prev.weightSum += weight
    prev.absWeightSum += Math.abs(weight)
    byPair.set(key, prev)
  }
  const sorted = [...byPair.values()].sort((a, b) => b.absWeightSum - a.absWeightSum)
  return sorted.slice(0, Math.max(1, Math.ceil(sorted.length * keepPct / 100))).slice(0, 150)
}

function buildFeatureItems(
  nodes: GraphNode[],
  links: GraphLink[],
  byVisibleNode: Map<string, string>,
  clusters: LayoutItem[],
  width: number,
  height: number,
  margin: { top: number; bottom: number; left: number; right: number },
  promptTokens: string[],
  showEmbedding: boolean,
  showOutput: boolean,
  centerOutput: boolean,
  selectedOutputNodeId: string | null,
  extraOutputNodeIds?: Set<string>,
): FeatureItem[] {
  const clusterById = new Map(clusters.map(c => [c.id, c]))
  const nodeById = new Map(nodes.map(n => [String(n.node_id), n]))
  const candidates = nodes.filter(n => {
    const t = normalizeType(n.feature_type)
    if (t === 'output' && selectedOutputNodeId && String(n.node_id) !== selectedOutputNodeId && !extraOutputNodeIds?.has(String(n.node_id))) return false
    return (showEmbedding && t === 'embedding') || (showOutput && t === 'output')
  })
  const items = candidates.map(node => {
    const type = normalizeType(node.feature_type) === 'embedding' ? 'embedding' : 'output'
    const clusterWeights = new Map<string, { count: number; weightSum: number; type: 'embedding' | 'output' }>()
    for (const link of links) {
      const sourceId = String(link.source)
      const targetId = String(link.target)
      const source = nodeById.get(sourceId)
      const target = nodeById.get(targetId)
      if (!source || !target) continue
      let clusterId: string | undefined
      if (sourceId === node.node_id) clusterId = byVisibleNode.get(targetId)
      else if (targetId === node.node_id) clusterId = byVisibleNode.get(sourceId)
      if (!clusterId || !clusterById.has(clusterId)) continue
      const prev = clusterWeights.get(clusterId) ?? { count: 0, weightSum: 0, type }
      prev.count += 1
      prev.weightSum += Math.abs(Number(link.weight) || 0)
      clusterWeights.set(clusterId, prev)
    }
    const anchors = [...clusterWeights.keys()].map(id => clusterById.get(id)?.cx).filter((v): v is number => Number.isFinite(v))
    const anchorX = anchors.length ? anchors.reduce((a, b) => a + b, 0) / anchors.length : width / 2
    const extendedNode = node as GraphNode & { token?: unknown }
    const label = type === 'embedding'
      ? String(promptTokens[node.ctx_idx] ?? extendedNode.token ?? node.clerp ?? node.ctx_idx ?? node.node_id)
      : String(getOutputLabelFromClerp(node.clerp) ?? node.node_id)
    return {
      id: `feature:${node.node_id}`,
      nodeId: String(node.node_id),
      type,
      label,
      cx: Math.max(margin.left + FEATURE_W / 2, Math.min(width - margin.right - FEATURE_W / 2, anchorX)),
      cy: type === 'output' ? margin.top - 30 : height - margin.bottom + 30,
      w: FEATURE_W,
      h: FEATURE_H,
      transient: type === 'output' && extraOutputNodeIds?.has(String(node.node_id)),
      clusterWeights,
    } satisfies FeatureItem
  })

  const embeddings = items.filter(i => i.type === 'embedding').sort((a, b) => {
    const an = nodeById.get(a.nodeId)
    const bn = nodeById.get(b.nodeId)
    return (Number(an?.ctx_idx) || 0) - (Number(bn?.ctx_idx) || 0)
  })
  const outputs = items.filter(i => i.type === 'output').sort((a, b) => {
    const an = nodeById.get(a.nodeId)
    const bn = nodeById.get(b.nodeId)
    const ap = Number(an?.token_prob)
    const bp = Number(bn?.token_prob)
    const av = Number.isFinite(ap) ? ap : Number.NEGATIVE_INFINITY
    const bv = Number.isFinite(bp) ? bp : Number.NEGATIVE_INFINITY
    if (av !== bv) return bv - av
    return a.nodeId.localeCompare(b.nodeId)
  })
  placeFeatureTrack(embeddings, margin.left + 12, width - margin.right - 12)
  if (centerOutput) {
    const outputTrackWidth = Math.min(width - margin.left - margin.right - 24, outputs.length * (FEATURE_W + 4) - 4)
    placeFeatureTrack(outputs, (width - outputTrackWidth) / 2, (width + outputTrackWidth) / 2)
  } else {
    placeFeatureTrackRightAligned(outputs, width - margin.right - 16)
  }
  return [...embeddings, ...outputs.slice(0, 12)]
}

function placeFeatureTrack(items: FeatureItem[], minX: number, maxX: number) {
  if (!items.length) return
  const gap = 4
  const slotW = Math.max(30, (maxX - minX - gap * Math.max(0, items.length - 1)) / items.length)
  const itemW = Math.max(30, Math.min(FEATURE_W, slotW))
  if (items.length === 1) {
    items[0].w = itemW
    items[0].cx = Math.max(minX + itemW / 2, Math.min(maxX - itemW / 2, items[0].cx))
    return
  }
  items.forEach((item, i) => {
    item.w = itemW
    item.cx = minX + itemW / 2 + i * (itemW + gap)
  })
}

function placeFeatureTrackRightAligned(items: FeatureItem[], rightX: number) {
  const gap = 4
  items.forEach((item, i) => {
    item.w = FEATURE_W
    item.cx = rightX - FEATURE_W / 2 - (items.length - 1 - i) * (FEATURE_W + gap)
  })
}
