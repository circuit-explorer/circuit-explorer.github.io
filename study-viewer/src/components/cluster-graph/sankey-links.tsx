import { useId, useMemo } from 'react'
import { palette as TW } from '@/theme'
import type { GraphLink } from '@/types'

/** One directed edge after all node-level links for the same displayed pair are merged. */
interface SankeyEdge {
  source: string
  target: string
  count: number // Number of original node-level links in this edge.
  weightSum: number // Signed sum retained for inspection; geometry uses absolute weight.
  absWeightSum: number // Sum of |weight| for this displayed source-target pair.
  sourcePercentage: number // Pair weight / all outgoing |weight| from the source endpoint.
  targetPercentage: number // Pair weight / all incoming |weight| to the target endpoint.
}

/**
 * Project node-level links onto the currently displayed clusters/tokens.
 *
 * Links inside one displayed endpoint are omitted because they do not represent
 * visible flow. A link whose other endpoint is hidden still contributes to the
 * visible endpoint's denominator, so hiding a card does not inflate the shares
 * of the remaining ribbons.
 */
function buildSankeyEdges(links: GraphLink[], endpointByNode: ReadonlyMap<string, string>): SankeyEdge[] {
  const pairs = new Map<string, Omit<SankeyEdge, 'sourcePercentage' | 'targetPercentage'>>()
  const outgoing = new Map<string, number>()
  const incoming = new Map<string, number>()

  for (const link of links) {
    const source = endpointByNode.get(String(link.source))
    const target = endpointByNode.get(String(link.target))
    if (source && target && source === target) continue
    const weight = Number(link.weight) || 0
    const absoluteWeight = Math.abs(weight)
    if (source) outgoing.set(source, (outgoing.get(source) ?? 0) + absoluteWeight)
    if (target) incoming.set(target, (incoming.get(target) ?? 0) + absoluteWeight)
    if (!source || !target) continue

    const key = `${source}\u0000${target}`
    const edge = pairs.get(key) ?? { source, target, count: 0, weightSum: 0, absWeightSum: 0 }
    edge.count += 1
    edge.weightSum += weight
    edge.absWeightSum += absoluteWeight
    pairs.set(key, edge)
  }

  return [...pairs.values()]
    .map(edge => ({
      ...edge,
      sourcePercentage: ratio(edge.absWeightSum, outgoing.get(edge.source)),
      targetPercentage: ratio(edge.absWeightSum, incoming.get(edge.target)),
    }))
    .sort((a, b) => b.absWeightSum - a.absWeightSum)
}

export interface SankeyLinkNode {
  id: string
  name: string
  cx: number
  cy: number
  w: number
  h: number
  nodeIds: readonly string[]
}

interface Point { x: number; y: number }
interface Port { start: Point; end: Point; normal: Point }

/**
 * Render directed graph links as Sankey-style ribbons.
 *
 * The source width encodes the edge's share of all outgoing absolute weight;
 * the target width encodes its share of all incoming absolute weight. The
 * gradient applies the same two shares to opacity, while dark/light port caps
 * distinguish source from target without adding arrowheads.
 */
export function SankeyLinks({
  links,
  itemById,
  selectedId,
  focusedId,
}: {
  links: GraphLink[]
  itemById: Map<string, SankeyLinkNode>
  selectedId: string | null
  focusedId?: string | null
}) {
  const edges = useMemo(() => {
    // A displayed cluster represents every node in nodeIds; a token represents one node.
    const endpoints = new Map<string, string>()
    for (const item of itemById.values()) for (const nodeId of item.nodeIds) endpoints.set(nodeId, item.id)
    return buildSankeyEdges(links, endpoints)
  }, [itemById, links])
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const ribbons = useMemo(() => buildRibbons(edges, itemById), [edges, itemById])
  // Raise the label threshold on dense graphs; selected links always keep a label.
  const threshold = edges.length <= 15 ? 0.08 : edges.length <= 40 ? 0.15 : 0.25

  return (
    <g className="cluster-graph-sankey-links">
      {ribbons.map(({ edge, source, target, sourcePort, targetPort }, index) => {
        const selected = Boolean(selectedId && (edge.source === selectedId || edge.target === selectedId))
        const dimmed = Boolean(focusedId && edge.source !== focusedId && edge.target !== focusedId)
        const sourceOpacity = dimmed ? 0.018 : selected ? 0.5 : opacity(edge.sourcePercentage)
        const targetOpacity = dimmed ? 0.018 : selected ? 0.5 : opacity(edge.targetPercentage)
        const gradientId = `${prefix}-link-${index}`
        const sourceCenter = center(sourcePort)
        const targetCenter = center(targetPort)
        const label = formatPercentages(edge)
        const midpoint = curvePoint(sourcePort, targetPort, 0.5)
        const showLabel = !dimmed && (selected || Math.max(edge.sourcePercentage, edge.targetPercentage) >= threshold)

        return (
          <g key={`${edge.source}\u0000${edge.target}`}>
            <defs>
              <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={sourceCenter.x} y1={sourceCenter.y} x2={targetCenter.x} y2={targetCenter.y}>
                <stop offset="0%" stopColor={TW.slate[500]} stopOpacity={sourceOpacity} />
                <stop offset="100%" stopColor={TW.slate[500]} stopOpacity={targetOpacity} />
              </linearGradient>
            </defs>
            <path d={ribbonPath(sourcePort, targetPort)} fill={`url(#${gradientId})`} stroke={`url(#${gradientId})`} strokeWidth={selected ? 1.1 : 0.55} pointerEvents="fill">
              <title>{`${source.name} → ${target.name}\n${percent(edge.sourcePercentage)} of source outgoing direct links\n${percent(edge.targetPercentage)} of target incoming direct links\n${edge.count} links · abs weight ${edge.absWeightSum.toFixed(2)}`}</title>
            </path>
            <PortCap port={sourcePort} color={TW.slate[700]} />
            <PortCap port={targetPort} color={TW.slate[500]} />
            {showLabel && (
              <g pointerEvents="none">
                <rect x={midpoint.x - labelWidth(label) / 2} y={midpoint.y - 9} width={labelWidth(label)} height={17} rx={5} fill={TW.white} fillOpacity={0.92} stroke={TW.slate[200]} />
                <text x={midpoint.x} y={midpoint.y + 2.5} textAnchor="middle" fontSize={9} fontWeight={600} fill={TW.slate[700]}>{label}</text>
              </g>
            )}
          </g>
        )
      })}
    </g>
  )
}

function PortCap({ port, color }: { port: Port; color: string }) {
  return <line x1={port.start.x} y1={port.start.y} x2={port.end.x} y2={port.end.y} stroke={color} strokeWidth={3.2} pointerEvents="none" />
}

/**
 * Resolve each edge to two visible cards and choose their facing vertical sides.
 * Source and target ports are allocated separately because their percentages
 * have different denominators and therefore different widths.
 */
function buildRibbons(edges: SankeyEdge[], items: Map<string, SankeyLinkNode>) {
  const valid = edges.flatMap(edge => {
    const source = items.get(edge.source)
    const target = items.get(edge.target)
    if (!source || !target) return []
    return [{ edge, source, target, sourceSide: target.cy < source.cy ? 'top' as const : 'bottom' as const, targetSide: target.cy < source.cy ? 'bottom' as const : 'top' as const }]
  })
  const sourcePorts = allocate(valid.map(({ edge, source, target, sourceSide }) => ({ key: edgeKey(edge), node: source, side: sourceSide, share: edge.sourcePercentage, order: target.cx })))
  const targetPorts = allocate(valid.map(({ edge, source, target, targetSide }) => ({ key: edgeKey(edge), node: target, side: targetSide, share: edge.targetPercentage, order: source.cx })))
  return valid.flatMap(item => {
    const sourcePort = sourcePorts.get(edgeKey(item.edge))
    const targetPort = targetPorts.get(edgeKey(item.edge))
    return sourcePort && targetPort ? [{ ...item, sourcePort, targetPort }] : []
  })
}

/**
 * Stack non-overlapping port segments along each card side. Ordering by the
 * opposite card's x position reduces crossings between neighbouring ribbons.
 */
function allocate(requests: Array<{ key: string; node: SankeyLinkNode; side: 'top' | 'bottom'; share: number; order: number }>) {
  const groups = new Map<string, typeof requests>()
  for (const request of requests) {
    const key = `${request.node.id}:${request.side}`
    groups.set(key, [...(groups.get(key) ?? []), request])
  }
  const ports = new Map<string, Port>()
  for (const group of groups.values()) {
    group.sort((a, b) => a.order - b.order || a.key.localeCompare(b.key, undefined, { numeric: true }))
    let offset = 0
    for (const request of group) {
      const share = Math.min(request.share, Math.max(0, 1 - offset))
      ports.set(request.key, port(request.node, request.side, offset, share))
      offset += share
    }
  }
  return ports
}

function port(node: SankeyLinkNode, side: 'top' | 'bottom', offset: number, share: number): Port {
  // Leave two pixels of horizontal padding at each side of the card.
  const span = Math.max(12, node.w - 4)
  const start = -span / 2 + offset * span
  // A 1.5 px floor keeps very small non-zero flows visible and hoverable.
  const end = -span / 2 + Math.min(1, Math.max(offset + share, offset + 1.5 / span)) * span
  const y = node.cy + (side === 'top' ? -node.h / 2 - 1 : node.h / 2 + 1)
  return {
    start: { x: node.cx + start, y },
    end: { x: node.cx + end, y },
    normal: { x: 0, y: side === 'top' ? -1 : 1 },
  }
}

/**
 * Join the two endpoint segments with opposing cubic Bezier curves, then close
 * the shape. Different segment widths let a ribbon expand or contract in flow.
 */
function ribbonPath(source: Port, target: Port) {
  const bend = Math.min(Math.abs(center(target).y - center(source).y) * 0.42, 48)
  const control = (point: Point, normal: Point) => ({ x: point.x + normal.x * bend, y: point.y + normal.y * bend })
  const ss = control(source.start, source.normal)
  const se = control(source.end, source.normal)
  const ts = control(target.start, target.normal)
  const te = control(target.end, target.normal)
  return `M ${source.start.x} ${source.start.y} C ${ss.x} ${ss.y}, ${ts.x} ${ts.y}, ${target.start.x} ${target.start.y} L ${target.end.x} ${target.end.y} C ${te.x} ${te.y}, ${se.x} ${se.y}, ${source.end.x} ${source.end.y} Z`
}

/** Sample the same cubic curve at t so a label sits on the ribbon centerline. */
function curvePoint(source: Port, target: Port, t: number): Point {
  const start = center(source)
  const end = center(target)
  const bend = Math.min(Math.abs(end.y - start.y) * 0.42, 48)
  const a = { x: start.x + source.normal.x * bend, y: start.y + source.normal.y * bend }
  const b = { x: end.x + target.normal.x * bend, y: end.y + target.normal.y * bend }
  const u = 1 - t
  return { x: u ** 3 * start.x + 3 * u ** 2 * t * a.x + 3 * u * t ** 2 * b.x + t ** 3 * end.x, y: u ** 3 * start.y + 3 * u ** 2 * t * a.y + 3 * u * t ** 2 * b.y + t ** 3 * end.y }
}

function center(port: Port): Point { return { x: (port.start.x + port.end.x) / 2, y: (port.start.y + port.end.y) / 2 } }
function edgeKey(edge: Pick<SankeyEdge, 'source' | 'target'>) { return `${edge.source}\u0000${edge.target}` }
function ratio(value: number, total?: number) { return total ? Math.max(0, Math.min(1, value / total)) : 0 }
// Saturation keeps weak links distinguishable without making strong links opaque.
function opacity(value: number) { return 0.03 + (value / (value + 0.3)) * 0.52 }
function percent(value: number) { const n = value * 100; return n >= 10 ? `${n.toFixed(0)}%` : `${n.toFixed(1)}%` }
function formatPercentages(edge: SankeyEdge) { const source = percent(edge.sourcePercentage); const target = percent(edge.targetPercentage); return Math.abs(edge.sourcePercentage - edge.targetPercentage) < 0.015 ? source : `${source}→${target}` }
function labelWidth(label: string) { return Math.max(38, 10 + label.length * 5.5) }
