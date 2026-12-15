import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { palette as TW } from '../../theme'
import type { GraphNode } from '../../types/graph'

const SVG_CLASS = {
  pointOverlay: 'cluster-graph-point-overlay',
  clusterCard: 'cluster-card',
  clusterBody: 'cluster-card-body',
  miniHeatmap: 'cluster-card-mini-heatmap',
  featureToken: 'feature-token',
} as const

interface LayoutItemLike {
  id: string
  name: string
  cx: number
  cy: number
  x: number
  y: number
  w: number
  h: number
  count: number
  hasChildren: boolean
  nodeIds: string[]
  miniHeatmap: Array<{ xNorm: number; yNorm: number; count: number }>
}

interface FeatureItemLike {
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

function ellipsis(text: unknown, maxChars: number): string {
  const s = String(text ?? '')
  return s.length > maxChars ? `${s.slice(0, Math.max(1, maxChars - 1))}...` : s
}

function normalizeType(type: unknown): string {
  const t = String(type || '').trim().toLowerCase()
  if (t === 'logit') return 'output'
  return t
}

function layerValue(node: GraphNode): number {
  const t = normalizeType(node.feature_type)
  if (t === 'embedding') return -1
  const n = Number(node.layer)
  return Number.isFinite(n) ? n : 0
}

export function ClusterPointPositions({
  item,
  nodes,
  allNodes,
  featureItems,
  width,
  height,
  selectedNodeId,
  onSelectNode,
}: {
  item: LayoutItemLike
  nodes: GraphNode[]
  allNodes: GraphNode[]
  featureItems: FeatureItemLike[]
  width: number
  height: number
  selectedNodeId?: string | null
  onSelectNode?: (nodeId: string) => void
}) {
  const padT = 26
  const inputFeatures = featureItems.filter(feature => feature.type === 'embedding')
  const inputXs = inputFeatures.map(feature => feature.cx).filter(Number.isFinite)
  const plotX = inputXs.length ? Math.min(...inputXs) : 44
  const plotMaxX = inputXs.length ? Math.max(...inputXs) : width - 24
  const plotY = padT
  const plotW = Math.max(80, plotMaxX - plotX)
  const tokenY = inputFeatures.length ? inputFeatures[0].cy - inputFeatures[0].h / 2 : height - 36
  const plotH = Math.max(80, tokenY - plotY - 10)
  const layerVals = allNodes.map(layerValue).filter(Number.isFinite)
  const layerMin = layerVals.length ? Math.min(...layerVals) : -1
  const layerMax = layerVals.length ? Math.max(...layerVals) : 1
  const maxInf = Math.max(1e-6, ...nodes.map(n => Math.abs(Number(n.influence) || 0)))
  const nodeById = new Map(allNodes.map(node => [String(node.node_id), node]))
  const featureByCtx = new Map<number, FeatureItemLike>()
  for (const feature of inputFeatures) {
    const node = nodeById.get(feature.nodeId)
    const ctx = Number(node?.ctx_idx)
    if (Number.isFinite(ctx)) featureByCtx.set(ctx, feature)
  }
  const ctxXs = [...featureByCtx.entries()].sort((a, b) => a[0] - b[0])
  const toX = (ctxRaw: unknown) => {
    const ctx = Number(ctxRaw)
    const exact = featureByCtx.get(ctx)
    if (exact) return exact.cx
    if (!ctxXs.length || !Number.isFinite(ctx)) return plotX + plotW / 2
    const before = [...ctxXs].reverse().find(([c]) => c <= ctx)
    const after = ctxXs.find(([c]) => c >= ctx)
    if (before && after && before[0] !== after[0]) {
      const t = (ctx - before[0]) / (after[0] - before[0])
      return before[1].cx + (after[1].cx - before[1].cx) * t
    }
    return (before ?? after)![1].cx
  }
  const toY = (node: GraphNode) => {
    const layer = layerValue(node)
    return plotY + (1 - ((layer - layerMin) / Math.max(1, layerMax - layerMin))) * plotH
  }

  return (
    <g className={SVG_CLASS.pointOverlay}>
      <title>{`${item.name}\n${nodes.length} point positions`}</title>
      <text x={plotX} y={16} dominantBaseline="middle" fontSize={10} fontWeight={700} fill={TW.slate[700]} pointerEvents="none">
        {ellipsis(item.name, Math.max(10, Math.floor((width - 140) / 7)))}
      </text>
      <text x={plotX + 120} y={16} dominantBaseline="middle" fontSize={8.5} fill={TW.slate[500]} pointerEvents="none">
        {nodes.length} nodes · horizontal token axis
      </text>
      {[...nodes].sort((a, b) => (String(a.node_id) === selectedNodeId ? 1 : 0) - (String(b.node_id) === selectedNodeId ? 1 : 0)).map((node, index) => {
        const x = toX(node.ctx_idx)
        const y = toY(node)
        const radius = 2.2 + (Math.abs(Number(node.influence) || 0) / maxInf) * 4.2
        const jitter = ((index % 5) - 2) * 1.8
        const type = normalizeType(node.feature_type)
        const selected = String(node.node_id) === selectedNodeId
        return (
          <g
            key={node.node_id}
            className="cluster-graph-node-point"
            cursor={onSelectNode ? 'pointer' : 'default'}
            onClick={event => {
              event.stopPropagation()
              onSelectNode?.(String(node.node_id))
            }}
          >
            {selected && (
              <circle
                cx={x + jitter}
                cy={y}
                r={radius + 3}
                fill="none"
                stroke={TW.slate[700]}
                strokeWidth={1.8}
              />
            )}
            <circle
              cx={x + jitter}
              cy={y}
              r={radius}
              fill={selected ? TW.slate[700] : type === 'embedding' ? TW.slate[500] : type === 'output' ? TW.slate[700] : TW.slate[400]}
              fillOpacity={selected ? 0.96 : 0.86}
              stroke={TW.white}
              strokeWidth={1.4}
            >
              <title>{`${node.node_id}\nlayer ${node.layer} · ctx ${node.ctx_idx}\n${String(node.clerp || '').slice(0, 160)}`}</title>
            </circle>
          </g>
        )
      })}
    </g>
  )
}

export function ClusterCard({
  item,
  selected,
  impact,
  title,
  opacity = 1,
  showMiniHeatmap = false,
  onClick,
  onDoubleClick,
  onContextMenu,
  onPointerDown,
}: {
  item: LayoutItemLike
  selected: boolean
  impact: number
  title: string
  opacity?: number
  showMiniHeatmap?: boolean
  onClick: () => void
  onDoubleClick: () => void
  onContextMenu: (event: ReactMouseEvent<SVGGElement>) => void
  onPointerDown: (event: ReactPointerEvent<SVGGElement>) => void
}) {
  const fill = selected ? TW.slate[100] : impact > 0.66 ? TW.slate[200] : impact > 0.25 ? TW.slate[100] : TW.white
  const stroke = selected ? TW.slate[600] : impact > 0.66 ? TW.slate[400] : TW.slate[300]
  const maxCh = Math.floor((item.w - 16) / 6.5)
  const titleY = showMiniHeatmap ? item.y + 11 : item.y + item.h / 2

  return (
    <g
      className={SVG_CLASS.clusterCard}
      opacity={opacity}
      cursor="pointer"
      onPointerDown={onPointerDown}
      onClick={event => { event.stopPropagation(); onClick() }}
      onDoubleClick={event => { event.stopPropagation(); onDoubleClick() }}
      onContextMenu={event => {
        event.preventDefault()
        event.stopPropagation()
        onContextMenu(event)
      }}
    >
      <rect
        className={SVG_CLASS.clusterBody}
        x={item.x}
        y={item.y}
        width={item.w}
        height={item.h}
        rx={3}
        fill={fill}
        stroke={stroke}
        strokeWidth={selected ? 1.8 : 1 + impact * 1.1}
      />
      {showMiniHeatmap && <MiniHeatmap item={item} selected={selected} />}
      <text x={item.x + 8} y={titleY} dominantBaseline="middle" fontSize={10.5} fontWeight={500} fill={TW.slate[800]} fillOpacity={0.78 + impact * 0.22} pointerEvents="none">
        {ellipsis(item.name, maxCh)}
      </text>
      {showMiniHeatmap && (
        <text x={item.x + 8} y={item.y + 22} dominantBaseline="middle" fontSize={8.8} fill={TW.slate[500]} fillOpacity={0.6 + impact * 0.35} pointerEvents="none">
          {item.count} nodes{item.hasChildren ? ' · +' : ''}
        </text>
      )}
      <title>{title}</title>
    </g>
  )
}

function MiniHeatmap({ item, selected }: { item: LayoutItemLike; selected: boolean }) {
  const padX = 5
  const topY = item.cy - item.h / 2 + 25
  const baseY = item.cy + item.h / 2 - 3
  const traceW = Math.max(16, item.w - padX * 2)
  const traceH = Math.max(8, baseY - topY)
  const cols = Math.max(3, Math.round(traceW / 8))
  const rows = Math.max(3, Math.round(traceH / 4.5))
  const cellW = traceW / cols
  const cellH = traceH / rows
  const leftX = item.cx - item.w / 2 + padX
  const grid = new Map<string, number>()
  for (const p of item.miniHeatmap) {
    const xi = Math.max(0, Math.min(cols - 1, Math.floor(Math.max(0, Math.min(1, p.xNorm)) * cols)))
    const yi = Math.max(0, Math.min(rows - 1, rows - 1 - Math.floor(Math.max(0, Math.min(1, p.yNorm)) * rows)))
    const key = `${xi}|${yi}`
    grid.set(key, (grid.get(key) ?? 0) + Math.max(1, Number(p.count) || 1))
  }
  const max = Math.max(1, ...grid.values())

  return (
    <g className={SVG_CLASS.miniHeatmap} pointerEvents="none">
      <rect x={leftX} y={topY} width={traceW} height={traceH} rx={3} fill={selected ? TW.slate[200] : TW.slate[200]} fillOpacity={selected ? 0.6 : 0.45} />
      {[...grid.entries()].map(([key, value]) => {
        const [xi, yi] = key.split('|').map(Number)
        const norm = Math.log1p(value) / Math.log1p(max)
        return (
          <rect
            key={key}
            x={leftX + xi * cellW + 0.35}
            y={topY + yi * cellH + 0.35}
            width={Math.max(0.8, cellW - 0.7)}
            height={Math.max(0.8, cellH - 0.7)}
            rx={0.7}
            fill={selected ? TW.slate[700] : TW.slate[600]}
            fillOpacity={(selected ? 0.18 : 0.12) + norm * (selected ? 0.78 : 0.64)}
          />
        )
      })}
    </g>
  )
}

export function FeatureToken({ item, selected, opacity = 1, onClick }: { item: FeatureItemLike; selected: boolean; opacity?: number; onClick: () => void }) {
  return (
    <g className={SVG_CLASS.featureToken} opacity={opacity} cursor="pointer" onClick={event => { event.stopPropagation(); onClick() }}>
      <rect
        x={item.cx - item.w / 2}
        y={item.cy - item.h / 2}
        width={item.w}
        height={item.h}
        rx={3}
        fill={selected ? TW.slate[100] : TW.white}
        stroke={selected ? TW.slate[600] : item.transient ? TW.slate[400] : TW.slate[300]}
        strokeWidth={selected ? 1.8 : 1}
        strokeDasharray={item.transient && !selected ? '5 3' : undefined}
      />
      <text x={item.cx} y={item.cy} textAnchor="middle" dominantBaseline="middle" fontSize={9.5} fontFamily="monospace" fill={selected ? TW.slate[800] : TW.slate[600]} pointerEvents="none">
        {ellipsis(item.label, Math.floor((item.w - 10) / 6.2))}
      </text>
      <title>{`${item.type} · ${item.nodeId}\nsupport: ${item.clusterWeights.size} clusters`}</title>
    </g>
  )
}
