import type { GraphLink, GraphNode } from '../../types/graph'
import { buildTopNLinks } from './top-links-utils'

export interface TopLinkLayoutItem {
  id: string
  cx: number
  cy: number
  w: number
  h: number
  nodeIds: string[]
}

export interface TopLinkFeatureItem {
  id: string
  nodeId: string
  type: 'embedding' | 'output'
  cx: number
  cy: number
}

interface TopNLinkOverlayProps {
  nodes: GraphNode[]
  links: GraphLink[]
  layoutItems: TopLinkLayoutItem[]
  featureItems: TopLinkFeatureItem[]
  selectedFeatureId: string | null
  selectedOutputNodeId: string | null
  topN: number
  minCtx: number
  maxCtx: number
  minLayer: number
  maxLayer: number
}

interface Point {
  x: number
  y: number
}

function rawType(node: GraphNode | undefined): string {
  return String(node?.feature_type || '').trim().toLowerCase()
}

function layerValue(node: GraphNode): number {
  if (rawType(node) === 'embedding') return -1
  const n = Number(node.layer)
  return Number.isFinite(n) ? n : 0
}

function tracePoint(node: GraphNode, item: TopLinkLayoutItem, minCtx: number, maxCtx: number, minLayer: number, maxLayer: number): Point | null {
  const ctx = Number(node.ctx_idx)
  const layer = layerValue(node)
  if (!Number.isFinite(ctx) || !Number.isFinite(layer)) return null

  const xNorm = maxCtx > minCtx ? (ctx - minCtx) / (maxCtx - minCtx) : 0.5
  const yNorm = maxLayer > minLayer ? (layer - minLayer) / (maxLayer - minLayer) : 0.5
  const padX = 5
  const topY = item.cy - item.h / 2 + 25
  const baseY = item.cy + item.h / 2 - 3
  const traceW = Math.max(16, item.w - padX * 2)
  const traceH = Math.max(8, baseY - topY)

  return {
    x: item.cx - item.w / 2 + padX + Math.max(0, Math.min(1, xNorm)) * traceW,
    y: baseY - Math.max(0, Math.min(1, yNorm)) * traceH,
  }
}

function nodeCardPoint(
  nodeId: string,
  nodeMap: Map<string, GraphNode>,
  layoutItems: TopLinkLayoutItem[],
  featureItems: TopLinkFeatureItem[],
  minCtx: number,
  maxCtx: number,
  minLayer: number,
  maxLayer: number,
): Point | null {
  const node = nodeMap.get(String(nodeId))
  if (!node) return null
  const type = rawType(node)

  if (type === 'embedding') {
    const feature = featureItems.find(item => item.type === 'embedding' && String(item.nodeId) === String(nodeId))
    if (feature) return { x: feature.cx, y: feature.cy }
  }
  if (type === 'logit' || type === 'output') {
    const feature = featureItems.find(item => item.type === 'output' && String(item.nodeId) === String(nodeId))
    if (feature) return { x: feature.cx, y: feature.cy }
  }

  const item = layoutItems.find(candidate => candidate.nodeIds.some(id => String(id) === String(nodeId)))
  if (!item) return null
  return tracePoint(node, item, minCtx, maxCtx, minLayer, maxLayer) ?? { x: item.cx, y: item.cy }
}

function arcPath(a: Point, b: Point): string {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const nx = -dy / len
  const ny = dx / len
  const bow = Math.min(Math.max(len * 0.2, 16), 56)
  return `M ${a.x} ${a.y} Q ${(a.x + b.x) / 2 + nx * bow} ${(a.y + b.y) / 2 + ny * bow} ${b.x} ${b.y}`
}

export function ClusterGraphTopLinks({
  nodes,
  links,
  layoutItems,
  featureItems,
  selectedFeatureId,
  selectedOutputNodeId,
  topN,
  minCtx,
  maxCtx,
  minLayer,
  maxLayer,
}: TopNLinkOverlayProps) {
  const selectedFeature = selectedFeatureId
    ? featureItems.find(item => item.id === selectedFeatureId)
    : null
  const direction = selectedFeature?.type === 'embedding' ? 'forward' : 'backward'
  const startNodeId = selectedFeature?.type === 'embedding'
    ? selectedFeature.nodeId
    : selectedOutputNodeId
  const { edges, nodeIds, errorNodeIds } = buildTopNLinks(startNodeId, direction, nodes, links, topN)
  if (!edges.length) return null

  const nodeMap = new Map(nodes.map(node => [String(node.node_id), node]))
  const fanOutNodeIds = new Set(edges.map(edge => edge.from))
  const startId = startNodeId ? String(startNodeId) : null

  return (
    <g pointerEvents="none">
      {edges.map((edge, index) => {
        const a = nodeCardPoint(edge.from, nodeMap, layoutItems, featureItems, minCtx, maxCtx, minLayer, maxLayer)
        const b = nodeCardPoint(edge.to, nodeMap, layoutItems, featureItems, minCtx, maxCtx, minLayer, maxLayer)
        if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 4) return null
        return (
          <path
            key={`${edge.from}->${edge.to}:${index}`}
            d={arcPath(a, b)}
            fill="none"
            stroke="#ff3d9a"
            strokeWidth={1.15}
            strokeDasharray="8 5"
            strokeLinecap="round"
            strokeOpacity={0.94}
            filter="drop-shadow(0 0 4px rgba(255,61,154,0.55))"
          >
            <title>{`${edge.from} -> ${edge.to}\nweight ${edge.weight.toFixed(4)}\nTop-${topN} ${direction}`}</title>
          </path>
        )
      })}

      {[...nodeIds].map(nodeId => {
        const point = nodeCardPoint(nodeId, nodeMap, layoutItems, featureItems, minCtx, maxCtx, minLayer, maxLayer)
        if (!point) return null
        const endpoint = nodeId === startId || !fanOutNodeIds.has(nodeId)
        const r = endpoint ? 2.8 : 2.2
        return (
          <g key={nodeId}>
            <circle cx={point.x} cy={point.y} r={r + 1.5} fill="rgba(255,255,255,0.55)" />
            <circle cx={point.x} cy={point.y} r={r} fill="#ff3d9a" stroke="#fff" strokeWidth={1.5} />
            {endpoint && <circle cx={point.x} cy={point.y} r={r + 4} fill="none" stroke="#ff3d9a" strokeWidth={1.2} strokeOpacity={0.45} />}
          </g>
        )
      })}

      {[...errorNodeIds].map(nodeId => {
        const point = nodeCardPoint(nodeId, nodeMap, layoutItems, featureItems, minCtx, maxCtx, minLayer, maxLayer)
        if (!point) return null
        return (
          <g key={`error:${nodeId}`}>
            <circle cx={point.x} cy={point.y} r={2.5} fill="rgba(229,57,53,0.12)" stroke="#e53935" strokeWidth={2} strokeOpacity={0.9} />
            <path
              d={`M ${point.x - 1.3} ${point.y - 1.3} L ${point.x + 1.3} ${point.y + 1.3} M ${point.x + 1.3} ${point.y - 1.3} L ${point.x - 1.3} ${point.y + 1.3}`}
              stroke="#e53935"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeOpacity={0.88}
            />
          </g>
        )
      })}
    </g>
  )
}
