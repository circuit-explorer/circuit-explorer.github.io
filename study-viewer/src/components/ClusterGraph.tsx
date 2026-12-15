import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { ClusterCard, ClusterPointPositions, FeatureToken } from './cluster-graph/elements'
import {
  buildAssignments,
  buildOutputCandidates,
  buildTopLinkBounds,
  buildVisibleClusters,
  type OutputCandidate,
} from './cluster-graph/data'
import {
  buildClusterGraphLayout,
  cardImpact,
  normalizeType,
  type LayoutItem,
  type LayoutMode,
} from './cluster-graph/layout'
import { SankeyLinks, type SankeyLinkNode } from './cluster-graph/sankey-links'
import { ClusterGraphTopLinks } from './cluster-graph/top-links'
import { buildTopNLinks } from './cluster-graph/top-links-utils'
import type { GraphData } from '../types/graph'
import { getCatPath } from '@/lib/utils'
import { CircuitGraph } from '@/lib/circuitGraph'
import type { RelationType } from '@/lib/filters'

const UI = {
  root: 'flex h-full min-h-0 w-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-slate-50 shadow-sm',
  body: 'flex min-h-0 flex-1 overflow-hidden bg-slate-50',
  viewport: 'relative min-h-0 flex-1 overflow-hidden bg-slate-50',
  canvas: 'block h-full w-full cursor-grab select-none active:cursor-grabbing',
  floatingPanel: 'absolute right-3 top-3 max-w-sm rounded-md border border-slate-200 bg-white/95 px-3 py-2 text-xs text-slate-600 shadow-sm',
  selectedPanel: 'absolute bottom-3 left-3 max-w-sm rounded-md border border-slate-200 bg-white/95 px-3 py-2 text-xs text-slate-600 shadow-sm',
  contextMenu: 'absolute z-20 min-w-40 overflow-hidden rounded-md border border-slate-200 bg-white py-1 text-xs text-slate-700 shadow-lg',
  contextMenuItem: 'block w-full px-3 py-1.5 text-left hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-300',
  panelTitle: 'mb-1 font-semibold text-slate-800',
  panelButton: 'mt-2 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:border-accent-300 hover:text-accent-700',
  emptyState: 'pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400',
} as const

const SVG_CLASS = {
  scene: 'cluster-graph-scene',
  clusterCards: 'cluster-graph-cluster-cards',
  featureTokens: 'cluster-graph-feature-tokens',
  pointOverlay: 'cluster-graph-point-overlay',
  clusterCard: 'cluster-card',
  clusterBody: 'cluster-card-body',
  miniHeatmap: 'cluster-card-mini-heatmap',
  featureToken: 'feature-token',
} as const

interface ClusterGraphProps {
  data: GraphData
  onDeselectCluster?: (id: string) => void
  visibleNodeIdsByCluster?: ReadonlyMap<string, ReadonlySet<string>>
  selectedClusterId?: string | null
  onSelectCluster?: (id: string) => void
  onDoubleSelectCluster?: (id: string) => void
  showEdges?: boolean
  showEmbedding?: boolean
  showOutput?: boolean
  selectedOutputNodeId?: string | null
  selectedNodeId?: string | null
  onSelectNode?: (id: string) => void
  topLinkN?: number
  onTopLinkClusterIdsChange?: (ids: string[]) => void
  onInspectClusterRelations?: (id: string, relation: RelationType) => void
  layoutMode?: LayoutMode
}

export function ClusterGraph({
  data,
  onDeselectCluster,
  visibleNodeIdsByCluster,
  selectedClusterId,
  onSelectCluster,
  onDoubleSelectCluster,
  showEdges: controlledShowEdges,
  showEmbedding: controlledShowEmbedding,
  showOutput: controlledShowOutput,
  selectedOutputNodeId: controlledSelectedOutputNodeId,
  selectedNodeId,
  onSelectNode,
  topLinkN: controlledTopLinkN,
  onTopLinkClusterIdsChange,
  onInspectClusterRelations,
  layoutMode = 'token-layer',
}: ClusterGraphProps) {
  const graph = useMemo(() => CircuitGraph.from(data)!, [data])
  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null)
  const didDragRef = useRef(false)
  const panRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null)
  const [size, setSize] = useState({ w: 900, h: 620 })
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [heatmapVisibleClusterIds, setHeatmapVisibleClusterIds] = useState<Set<string>>(new Set())
  const [localSelectedId, setLocalSelectedId] = useState<string | null>(null)
  const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(null)
  const [view, setView] = useState({ tx: 0, ty: 0, k: 1 })
  const [overrides, setOverrides] = useState<Record<string, { cx: number; cy: number }>>({})
  const [overrideLayoutMode, setOverrideLayoutMode] = useState(layoutMode)
  const [pointFocusClusterId, setPointFocusClusterId] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<{ itemId: string; x: number; y: number } | null>(null)
  const edgeKeepPct = 80

  if (overrideLayoutMode !== layoutMode) {
    setOverrideLayoutMode(layoutMode)
    setOverrides({})
  }

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const obs = new ResizeObserver(entries => {
      const r = entries[0]?.contentRect
      if (r) setSize({ w: Math.max(240, r.width), h: Math.max(180, r.height) })
    })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const assignments = useMemo(() => buildAssignments(data), [data])
  const outputCandidates = useMemo<OutputCandidate[]>(() => buildOutputCandidates(data.nodes), [data.nodes])

  const showEdges = controlledShowEdges ?? true
  const showEmbedding = controlledShowEmbedding ?? true
  const showOutput = controlledShowOutput ?? true
  const selectedOutputNodeId = controlledSelectedOutputNodeId ?? null
  const topLinkN = controlledTopLinkN ?? 1
  const selectedId = selectedClusterId !== undefined ? selectedClusterId : localSelectedId
  const hasEmptyCompactSelection = visibleNodeIdsByCluster?.size === 0
  const effectiveOutputNodeId = showOutput
    ? (outputCandidates.some(candidate => candidate.nodeId === selectedOutputNodeId)
      ? selectedOutputNodeId
      : outputCandidates[0]?.nodeId ?? null)
    : null

  const setSelectedIdValue = (id: string | null) => {
    if (selectedClusterId === undefined) setLocalSelectedId(id)
  }

  const removeClusterFromGraph = (id: string) => {
    onDeselectCluster?.(id)

    if (selectedId === id) setSelectedIdValue(null)
    if (pointFocusClusterId === id) setPointFocusClusterId(null)
    setHeatmapVisibleClusterIds(previous => {
      if (!previous.has(id)) return previous
      const next = new Set(previous)
      next.delete(id)
      return next
    })
  }

  const visibleClusters = useMemo(() => buildVisibleClusters({
    data,
    assignments,
    expanded,
    visibleNodeIdsByCluster,
  }), [assignments, data, expanded, visibleNodeIdsByCluster])

  const topLinkBounds = useMemo(() => buildTopLinkBounds(data.nodes), [data.nodes])
  const topLinkSelectedNodeId = selectedFeatureId?.replace(/^feature:/, '') ?? null
  const topLinkSelectedNode = topLinkSelectedNodeId
    ? data.nodes.find(node => String(node.node_id) === topLinkSelectedNodeId)
    : null
  const topLinkSelectedType = topLinkSelectedNode ? normalizeType(topLinkSelectedNode.feature_type) : null
  const topLinkDirection = topLinkSelectedType === 'embedding' ? 'forward' : 'backward'
  const topLinkStartNodeId = topLinkSelectedType === 'embedding'
    ? topLinkSelectedNodeId
    : topLinkSelectedType === 'output'
      ? topLinkSelectedNodeId
      : effectiveOutputNodeId
  const topLinkTraversal = useMemo(() => {
    return buildTopNLinks(topLinkStartNodeId, topLinkDirection, data.nodes, data.links, topLinkN)
  }, [data.links, data.nodes, topLinkDirection, topLinkN, topLinkStartNodeId])
  const topLinkExtraOutputNodeIds = useMemo(() => {
    if (!selectedFeatureId) return new Set<string>()
    const nodesById = new Map(data.nodes.map(node => [String(node.node_id), node]))
    return new Set([...topLinkTraversal.nodeIds].filter(nodeId => {
      if (String(nodeId) === String(effectiveOutputNodeId)) return false
      return normalizeType(nodesById.get(String(nodeId))?.feature_type) === 'output'
    }))
  }, [data.nodes, effectiveOutputNodeId, selectedFeatureId, topLinkTraversal.nodeIds])

  const layout = useMemo(() => {
    return buildClusterGraphLayout({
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
      extraOutputNodeIds: topLinkExtraOutputNodeIds,
      focusNodeIds: topLinkTraversal.nodeIds,
    })
  }, [data, edgeKeepPct, effectiveOutputNodeId, heatmapVisibleClusterIds, layoutMode, overrides, showEmbedding, showOutput, size, topLinkExtraOutputNodeIds, topLinkTraversal.nodeIds, visibleClusters])

  const itemById = useMemo(() => new Map(layout.items.map(item => [item.id, item])), [layout.items])
  const featureById = useMemo(() => new Map(layout.featureItems.map(item => [item.id, item])), [layout.featureItems])
  const sankeyItemById = useMemo(() => new Map<string, SankeyLinkNode>([
    ...layout.items.map(item => [item.id, item] as const),
    ...layout.featureItems.map(item => [item.id, { ...item, name: item.label, nodeIds: [item.nodeId] }] as const),
  ]), [layout.featureItems, layout.items])
  const hasFeatureTrack = layout.featureItems.length > 0
  const pointFocusItem = pointFocusClusterId ? itemById.get(pointFocusClusterId) : null
  const pointFocusNodes = useMemo(() => {
    if (!pointFocusItem) return []
    const nodeIds = new Set(pointFocusItem.nodeIds)
    return data.nodes.filter(node => nodeIds.has(String(node.node_id)))
  }, [data.nodes, pointFocusItem])

  useEffect(() => {
    if (!onTopLinkClusterIdsChange) return
    const ids = [...topLinkTraversal.nodeIds]
      .map(nodeId => assignments.get(String(nodeId)))
      .filter((id): id is string => Boolean(id))
    onTopLinkClusterIdsChange([...new Set(ids)])
  }, [assignments, onTopLinkClusterIdsChange, topLinkTraversal.nodeIds])

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || event.target !== svgRef.current) return
    setContextMenu(null)
    panRef.current = { x: event.clientX, y: event.clientY, tx: view.tx, ty: view.ty }
    setSelectedIdValue(null)
  }

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    if (drag) {
      const rect = svgRef.current?.getBoundingClientRect()
      if (!rect) return
      const gx = (event.clientX - rect.left - view.tx) / view.k
      const gy = (event.clientY - rect.top - view.ty) / view.k
      setOverrides(prev => ({ ...prev, [drag.id]: { cx: gx - drag.dx, cy: gy - drag.dy } }))
      didDragRef.current = true
      return
    }
    const pan = panRef.current
    if (!pan) return
    setView(v => ({ ...v, tx: pan.tx + event.clientX - pan.x, ty: pan.ty + event.clientY - pan.y }))
  }

  const stopPointerAction = () => {
    dragRef.current = null
    panRef.current = null
    // Reset didDragRef asynchronously so the click event (which fires
    // synchronously after pointerup) can still read the flag.
    setTimeout(() => { didDragRef.current = false }, 0)
  }

  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      setContextMenu(null)
      const rect = el.getBoundingClientRect()
      const f = event.deltaY < 0 ? 1.12 : 0.89
      const mx = event.clientX - rect.left
      const my = event.clientY - rect.top
      setView(v => ({
        tx: mx - (mx - v.tx) * f,
        ty: my - (my - v.ty) * f,
        k: Math.max(0.25, Math.min(4, v.k * f)),
      }))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [setContextMenu])

  const startDrag = (event: ReactPointerEvent<SVGGElement>, item: LayoutItem) => {
    if (event.button !== 0) return
    event.stopPropagation()
    setContextMenu(null)
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    const gx = (event.clientX - rect.left - view.tx) / view.k
    const gy = (event.clientY - rect.top - view.ty) / view.k
    dragRef.current = { id: item.id, dx: gx - item.cx, dy: gy - item.cy }
  }

  const selectCluster = (id: string) => {
    setSelectedIdValue(id)
    onSelectCluster?.(id)
  }

  const toggleExpand = (item: LayoutItem) => {
    if (!item.hasChildren) return
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(item.id)) {
        for (const id of graph.categorySubtreeIds(item.id)) next.delete(id)
      } else {
        next.add(item.id)
      }
      return next
    })
    setSelectedIdValue(item.id)
  }

  const showClusterPoints = (id: string) => {
    setPointFocusClusterId(id)
    setSelectedIdValue(id)
  }

  const toggleClusterPoints = (id: string) => {
    if (pointFocusClusterId === id) {
      setPointFocusClusterId(null)
      return
    }
    showClusterPoints(id)
  }

  const toggleCardHeatmap = (id: string) => {
    setHeatmapVisibleClusterIds(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const openClusterMenu = (item: LayoutItem, event: ReactMouseEvent<SVGGElement>) => {
    const rect = wrapRef.current?.getBoundingClientRect()
    setSelectedIdValue(item.id)
    setContextMenu({
      itemId: item.id,
      x: Math.max(6, event.clientX - (rect?.left ?? 0)),
      y: Math.max(6, event.clientY - (rect?.top ?? 0)),
    })
  }

  const contextItem = contextMenu ? itemById.get(contextMenu.itemId) : null

  return (
    <div className={UI.root}>

      <div className={UI.body}>
        <div ref={wrapRef} className={UI.viewport}>
        <svg
          ref={svgRef}
          className={UI.canvas}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={stopPointerAction}
          onPointerLeave={stopPointerAction}
        >
          <g className={SVG_CLASS.scene} transform={`translate(${view.tx},${view.ty}) scale(${view.k})`}>
            {showEdges && (
              <SankeyLinks
                links={data.links}
                itemById={sankeyItemById}
                selectedId={selectedFeatureId ?? selectedId}
                focusedId={pointFocusItem?.id}
              />
            )}

            <g className={SVG_CLASS.clusterCards}>
              {layout.items.map(item => (
                <ClusterCard
                  key={item.id}
                  item={item}
                  selected={selectedId === item.id}
                  impact={cardImpact(item, selectedId, selectedFeatureId, layout.edges, featureById)}
                  opacity={pointFocusItem ? (item.id === pointFocusItem.id ? 0.32 : 0.055) : 1}
                  showMiniHeatmap={heatmapVisibleClusterIds.has(item.id)}
                  onPointerDown={event => startDrag(event, item)}
                  onClick={() => {
                    if (didDragRef.current) {
                      didDragRef.current = false
                      return
                    }
                    selectCluster(item.id)
                  }}
                  onDoubleClick={() => {
                    if (onDoubleSelectCluster) {
                      onDoubleSelectCluster(item.id)
                    } else {
                      toggleClusterPoints(item.id)
                    }
                  }}
                  onContextMenu={event => openClusterMenu(item, event)}
                  title={`${getCatPath(data.categories, item.id)}\n${item.count} nodes · right-click for actions`}
                />
              ))}
            </g>

            {(showEmbedding || showOutput) && (
            <g className={SVG_CLASS.featureTokens}>
              {layout.featureItems.map(item => (
                <FeatureToken
                  key={item.id}
                  item={item}
                  selected={selectedFeatureId === item.id}
                  opacity={pointFocusItem ? 0.78 : 1}
                  onClick={() => { setSelectedFeatureId(selectedFeatureId === item.id ? null : item.id); setSelectedIdValue(null) }}
                />
              ))}
            </g>
            )}

            {pointFocusItem && (
              <ClusterPointPositions
                item={pointFocusItem}
                nodes={pointFocusNodes}
                allNodes={data.nodes}
                featureItems={layout.featureItems}
                width={layout.width}
                height={layout.height}
                selectedNodeId={selectedNodeId}
                onSelectNode={onSelectNode}
              />
            )}

            {topLinkN > 0 && (
              <ClusterGraphTopLinks
                nodes={data.nodes}
                links={data.links}
                layoutItems={layout.items}
                featureItems={layout.featureItems}
                selectedFeatureId={selectedFeatureId}
                selectedOutputNodeId={effectiveOutputNodeId}
                topN={topLinkN}
                minCtx={topLinkBounds.minCtx}
                maxCtx={topLinkBounds.maxCtx}
                minLayer={topLinkBounds.minLayer}
                maxLayer={topLinkBounds.maxLayer}
              />
            )}
          </g>
        </svg>

        {contextMenu && contextItem && (
          <div
            className={UI.contextMenu}
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onPointerDown={event => event.stopPropagation()}
          >
            <button
              className={UI.contextMenuItem}
              disabled={contextItem.count === 0 || !onInspectClusterRelations}
              onClick={() => {
                onInspectClusterRelations?.(contextItem.id, 'direct-parent-of')
                setContextMenu(null)
              }}
            >
              Inspect direct incoming features
            </button>
            <button
              className={UI.contextMenuItem}
              disabled={contextItem.count === 0 || !onInspectClusterRelations}
              onClick={() => {
                onInspectClusterRelations?.(contextItem.id, 'direct-child-of')
                setContextMenu(null)
              }}
            >
              Inspect direct outgoing features
            </button>
            <button
              className={UI.contextMenuItem}
              onClick={() => {
                selectCluster(contextItem.id)
                setContextMenu(null)
              }}
            >
              Select in treemap
            </button>
            <button
              className={UI.contextMenuItem}
              onClick={() => {
                toggleClusterPoints(contextItem.id)
                setContextMenu(null)
              }}
            >
              {pointFocusClusterId === contextItem.id ? 'Hide points' : 'Show points'}
            </button>
            <button
              className={UI.contextMenuItem}
              disabled={!contextItem.hasChildren}
              onClick={() => {
                toggleExpand(contextItem)
                setContextMenu(null)
              }}
            >
              {expanded.has(contextItem.id) ? 'Collapse cluster' : 'Expand cluster'}
            </button>
            <button
              className={UI.contextMenuItem}
              onClick={() => {
                toggleCardHeatmap(contextItem.id)
                setContextMenu(null)
              }}
            >
              {heatmapVisibleClusterIds.has(contextItem.id) ? 'Hide card heatmap' : 'Show card heatmap'}
            </button>
            <button
              className={UI.contextMenuItem}
              onClick={() => {
                removeClusterFromGraph(contextItem.id)
                setContextMenu(null)
              }}
            >
              Remove from graph
            </button>
          </div>
        )}
        {hasEmptyCompactSelection && !hasFeatureTrack && (
          <div className={UI.emptyState}>
            Select clusters from the treemap.
          </div>
        )}
        </div>
      </div>
    </div>
  )
}
