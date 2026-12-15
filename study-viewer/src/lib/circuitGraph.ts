/**
 * CircuitGraph
 * ============
 *
 * A concrete wrapper around the raw {@link GraphData} payload that centralizes
 * common graph traversal, category, influence, and logit operations used by
 * the Circuit Explorer visualizations.
 *
 * The class is intentionally a thin, side-effect-free facade: it owns the
 * source-of-truth logic for graph traversal and aggregation. The filtering
 * pipeline lives in `filters.ts`.
 *
 * Usage:
 * ```ts
 * const graph = CircuitGraph.from(graphData) // null when graphData is null
 * const logits = graph?.logits()
 * ```
 */

import type {
  CategorizedGraphNode,
  Category,
  CategoryData,
  CategoryStat,
  GraphData,
  GraphLink,
  GraphNode,
  Logit,
} from '@/types'
import type { GraphAdjacency } from '@/lib/filters'
import { bfsReachable, buildAdjacency } from '@/lib/filters'
import { getOutputLabelFromClerp } from '@/lib/utils'
import { normalizeType } from '@/components/cluster-graph/layout'

export class CircuitGraph {
  // ── Per-instance derivation caches ────────────────────────────────────────
  private _nodeById?: Map<string, CategorizedGraphNode>
  private _adjacency?: GraphAdjacency

  private _categoryById?: Map<string, CategoryData>
  private _rootCategoryIds?: string[]

  private _categoryStats?: Map<string, CategoryStat>
  private readonly data: GraphData

  constructor(data: GraphData) {
    this.data = data
    this.ensureCateoryAssignment()
    this.ensureCategoryIndexes()
    this.categoryStats()
  }

  /** Build a wrapper, or `null` when there is no graph data. */
  static from(data: GraphData | CircuitGraph | null | undefined): CircuitGraph | null {
    if (data instanceof CircuitGraph) return data
    return data ? new CircuitGraph(data) : null
  }

  // ── Basic accessors ───────────────────────────────────────────────────────

  /** The underlying raw graph payload. */
  get raw(): GraphData {
    return this.data
  }

  get nodes(): GraphNode[] {
    return this.data.nodes
  }

  get links(): GraphLink[] {
    return this.data.links
  }

  get categories(): Category[] | undefined {
    return this.data.categories
  }

  get metadata(): GraphData['metadata'] {
    return this.data.metadata
  }

  get classificationMetadata(): GraphData['classification_metadata'] {
    return this.data.classification_metadata
  }

  /** True when the graph has no nodes. */
  get isEmpty(): boolean {
    return this.data.nodes.length === 0
  }

  // ── Node lookup & adjacency ───────────────────────────────────────────────

  /** Map of node ID → node (cached). */
  private nodeById(): Map<string, CategorizedGraphNode> {
    if (!this._nodeById) {
      this.ensureCateoryAssignment()
    }
    return this._nodeById!
  }

  /** Look up a single node by its ID. */
  getNode(nodeId: string): CategorizedGraphNode | undefined {
    return this.nodeById().get(String(nodeId))
  }

  /**
   * Adjacency maps for the graph (cached). A link goes `source → target`, so
   * `parentsOf` maps a target to its sources and `childrenOf` maps a source to
   * its targets.
   */
  adjacency(): GraphAdjacency {
    if (!this._adjacency) {
      this._adjacency = buildAdjacency(this.data.links)
    }
    return this._adjacency
  }

  /** Direct parents (immediate sources) of a node. */
  directParentsOf(nodeId: string): Set<string> {
    return new Set(this.adjacency().parentsOf.get(String(nodeId))?.map(link => String(link.source)) ?? [])
  }

  /** Direct children (immediate targets) of a node. */
  directChildrenOf(nodeId: string): Set<string> {
    return new Set(this.adjacency().childrenOf.get(String(nodeId))?.map(link => String(link.target)) ?? [])
  }

  /** All ancestors reachable (any path) upstream of a node. */
  ancestorsOf(nodeId: string): Set<string> {
    return bfsReachable(String(nodeId), this.adjacency().parentsOf, link => String(link.source))
  }

  /** All descendants reachable (any path) downstream of a node. */
  descendantsOf(nodeId: string): Set<string> {
    return bfsReachable(String(nodeId), this.adjacency().childrenOf, link => String(link.target))
  }

  // ── Category lookup ──────────────────────────────────────────────────────

  private ensureCateoryAssignment(): void {
    if (this._nodeById) return

    this._nodeById = new Map(
      this.data.nodes.map(node => [String(node.category_id).trim(), node as CategorizedGraphNode]),
    )
  }

  private ensureCategoryIndexes(): void {
    if (this._categoryById) return

    const categoryById = new Map<string, CategoryData>()
    const rootCategoryIds: string[] = []

    const walk = (cat: Category, parentId: string | null) => {
      const catData: CategoryData = { ...cat, parentId, nodes: [] }
      categoryById.set(cat.id, catData)
      if (parentId === null) rootCategoryIds.push(cat.id)
      for (const child of cat.children ?? []) walk(child, cat.id)
    }

    for (const cat of this.data.categories ?? []) walk(cat, null)

    for (const node of this.data.nodes) {
      const categoryId = node.category_id
      if (!categoryId) continue
      const catData = categoryById.get(categoryId)
      if (!catData) continue
      catData.nodes.push(node)
    }

    this._categoryById = categoryById
    this._rootCategoryIds = rootCategoryIds
  }

  /** Map of category ID → category (cached). */
  categoryById(): Map<string, CategoryData> {
    return this._categoryById!
  }

  /** Look up a single category by its ID. */
  getCategory(categoryId: string): CategoryData | undefined {
    return this.categoryById().get(String(categoryId))
  }

  /** Look up a single category statistics by its ID. */
  getCategoryStat(categoryId: string): CategoryStat | undefined {
    return this.categoryStats().get(String(categoryId))
  }

  /** Root category IDs in source order. */
  rootCategoryIds(): string[] {
    return this._rootCategoryIds!
  }

  /** Parent category ID, or null for a root/unknown category. */
  categoryParentId(categoryId: string): string | null {
    return this.getCategory(categoryId)?.parentId ?? null
  }

  /** Parent category object, or undefined for a root/unknown category. */
  categoryParent(categoryId: string): CategoryData | undefined {
    const parentId = this.categoryParentId(categoryId)
    return parentId ? this.getCategory(parentId) : undefined
  }

  /** Direct child categories for the given category ID. */
  categoryChildrenIds(categoryId: string): string[] {
    return this.getCategory(categoryId)?.children?.map(c => c.id) ?? []
  }

  /** Category ID plus all descendant category IDs. */
  categorySubtreeIds(categoryId: string): string[] {
    const ids: string[] = []
    const walk = (catId: string) => {
      const cat = this.getCategory(catId)
      if (!cat) return
      ids.push(cat.id)
      cat.children?.forEach(child => walk(child.id))
    }
    walk(categoryId)
    return ids
  }

  /** Root-to-category path of category IDs. */
  categoryPathIds(categoryId: string): string[] {
    const ids: string[] = []
    let current = this.getCategory(categoryId)
    while (current) {
      ids.unshift(current.id)
      const parentId = current.parentId
      current = parentId ? this.getCategory(parentId) : undefined
    }
    return ids
  }

  /** Node IDs belonging to a category subtree. */
  categoryNodeIds(categoryId: string): Set<string> {
    const nodeIds = new Set<string>()
    const catDict = this.categoryById()
    const walk = (catId: string) => {
      const cat = catDict.get(catId)
      if (!cat) return
      cat.nodes.forEach(node => nodeIds.add(String(node.node_id)))
      cat.children?.forEach(child => walk(child.id))
    }
    walk(categoryId)
    return nodeIds
  }

  // ── Logits (output candidates) ────────────────────────────────────────────

  /** Output-logit candidates for the toolbar selector, sorted by probability. */
  logits(): Logit[] {
    return this.data.nodes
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

  // ── Cluster visibility & category statistics ──────────────────────────────

  /**
   * Per-category aggregate stats: node count and total influence.
   */
  categoryStats(): Map<string, CategoryStat> {
    if (this._categoryStats) return this._categoryStats
    const categoryStats = new Map<string, CategoryStat>()

    const buildOneCategoryStat = (rootId: string) => {
      if (categoryStats.has(rootId)) return categoryStats.get(rootId)!

      const catData = this.getCategory(rootId)

      const stat: CategoryStat = {
        ...catData!,
        count: catData?.nodes.length!,
        totalInfluence: catData!.nodes.map(d => Math.abs(d.influence ?? 0)).reduce((a, b) => a + b, 0),
        directInfluence: 0,
      }

      for (const child of catData!.children ?? []) {
        const childStat = buildOneCategoryStat(child.id)
        stat.count += childStat.count
        stat.totalInfluence += childStat.totalInfluence
        stat.directInfluence += childStat.directInfluence
      }

      categoryStats.set(rootId, stat)
      return stat
    }

    this.categories?.forEach(cat => buildOneCategoryStat(cat.id))
    this._categoryStats = categoryStats
    this.categories

    return this._categoryStats
  }
}
