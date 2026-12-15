import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { featureColors } from '@/theme'
import type { Category } from '@/types/category'
import type { GraphNode } from '@/types/graph'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function ellipsis(text: unknown, maxChars: number): string {
  const s = String(text ?? '')
  return s.length > maxChars ? `${s.slice(0, Math.max(1, maxChars - 1))}...` : s
}

export function truncateByWidth(text: string, cellW: number): string {
  return ellipsis(text, Math.max(3, Math.floor(cellW / 7)))
}

export function getCatPath(categories: Category[] | undefined, id: string): string {
  const walk = (list: Category[] | undefined, acc: string[]): string[] | null => {
    for (const cat of list ?? []) {
      const next = [...acc, cat.name || cat.id]
      if (cat.id === id) return next
      const hit = walk(cat.children, next)
      if (hit) return hit
    }
    return null
  }
  return walk(categories, [])?.join(' / ') ?? id
}

export function getCatPathIds(categories: Category[] | undefined, id: string): string[] {
  const walk = (list: Category[] | undefined, acc: string[]): string[] | null => {
    for (const cat of list ?? []) {
      const next = [...acc, cat.id]
      if (cat.id === id) return next
      const hit = walk(cat.children, next)
      if (hit) return hit
    }
    return null
  }
  return walk(categories, []) ?? []
}

export function activationDensity(node: GraphNode): number | null {
  const n = Number(node.activation_density)
  return Number.isFinite(n) ? n : null
}

export function isCrossLayerTranscoder(node: GraphNode): boolean {
  return String(node.feature_type || '').trim().toLowerCase() === 'cross layer transcoder'
}

export function getOutputLabelFromClerp(clerp: unknown): string | null {
  const s = String(clerp || '').trim()
  if (!s) return null
  const bracket = s.match(/【([^】]+)】/)
  if (bracket) return formatOutputTokenLabel(bracket[1])
  const outputQuoted = s.match(/output\s*["“]([\s\S]*?)["”]/i)
  if (outputQuoted) return formatOutputTokenLabel(outputQuoted[1])
  const quoted = s.match(/["“]([\s\S]*?)["”]/)
  if (quoted) return formatOutputTokenLabel(quoted[1])
  return null
}

export function formatOutputTokenLabel(token: unknown): string {
  const text = String(token ?? '')
  if (!text.length) return '∅'
  return text
    .replace(/\n/g, '↵')
    .replace(/\t/g, '→')
    .replace(/\r/g, '␍')
}

export function getNodeIndexLabel(nodeId: string): string {
  const parts = String(nodeId || '').split('_')
  return parts.length > 1 ? parts[parts.length - 2] : String(nodeId || '-')
}

export function featureColor(node: GraphNode): string {
  const ft = String(node.feature_type || '').toLowerCase()
  if (ft === 'embedding' || ft === 'cross layer transcoder') return featureColors.embedding
  if (ft === 'logit' || ft === 'output') return featureColors.logit
  return featureColors.default
}

export function datasetAbbrev(datasetId?: string): string {
  const low = String(datasetId || '').toLowerCase()
  if (!low) return 'act'
  if (low.includes('github')) return 'code'
  if (low.includes('wikipedia')) return 'wiki'
  if (low.includes('arxiv')) return 'arXiv'
  if (low.includes('hackernews')) return 'hn'
  if (low.includes('math')) return 'math'
  if (low.includes('pile')) return 'pile'
  return low.slice(0, 5)
}

export function getLayerValue(layer: unknown): number {
  if (String(layer) === 'E') return -1
  const n = Number(layer)
  return Number.isFinite(n) ? n : 0
}

export function getNodeDescription(node: GraphNode | { description?: unknown; clerp?: string; node_id?: string }): string {
  const clean = (value: unknown) => {
    return String(value ?? '')
      .replace(/\s*Method.*$/is, '')
      .trim()
  }
  const raw = (node as GraphNode & { description?: unknown }).description
  if (Array.isArray(raw)) {
    const first = raw.find(d => String(d?.description ?? '').trim())
    return clean(first?.description ?? node.clerp ?? node.node_id) || '(no description)'
  }
  if (raw && typeof raw === 'object') {
    return clean((raw as { description?: unknown }).description ?? node.clerp ?? node.node_id) || '(no description)'
  }
  return clean(raw ?? node.clerp ?? node.node_id) || '(no description)'
}

export function getNodeFeatureIndex(node: Pick<GraphNode, 'node_id'>): number {
  return Number(node.node_id.split('_')[1])
}
