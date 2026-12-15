import type {
  GenerateGraphResponse,
  GraphNode,
} from '@/types/graph'
import type {
  FeatureInfo
} from '@/types/feature'
import type {
  FeatureSelection,
  PositionFilter,
  RelationFilter,
} from '@/lib/filters'
import type { CircuitGraph } from '@/lib/circuitGraph'

export interface RunProgress {
  value: number
  label: string
}

/**
 * Centralized state for the Circuit Explorer.
 *
 * Organized into logical slices (request, lifecycle, graph, features,
 * toolbar filters, advanced filters, highlight filters, layout, workspace).
 * Derived data (visible treemap, thresholds, cluster items, …) is
 * NOT stored here — it is computed via selectors from this state.
 */
export interface ExplorerState {
  // ── Request inputs ────────────────────────────────────────────────────────
  /** Prompt text currently typed in the input (editable, pre-submit). */
  prompt: string
  /** Selected model id currently chosen in the dropdown. */
  modelId: string
  /** Selected feature source set (SAE/transcoder set) currently chosen. */
  sourceSetName: string
  /** Whether classification runs automatically after a graph is generated. */
  autoClassify: boolean
  /** Snapshot of the prompt at submit time (drives post-generation actions). */
  submittedPrompt: string
  /** Snapshot of the model at submit time. */
  submittedModel: string
  /** Snapshot of the source set at submit time. */
  submittedSource: string

  // ── Async lifecycle ───────────────────────────────────────────────────────
  /** True while the attribution graph is being generated/fetched. */
  loading: boolean
  /** True while the classification (clustering) request is streaming. */
  classifying: boolean
  /** Progress of the generate step (value 0–1 + a status label), or null when idle. */
  runProgress: RunProgress | null
  /** Last graph-generation error message, or null. */
  error: string | null
  /** Last classification error message, or null. */
  classifyError: string | null
  /** True when the displayed graph was served from cache rather than freshly generated. */
  fromCache: boolean

  // ── Graph ─────────────────────────────────────────────────────────────────
  /** Metadata returned by the generate endpoint (scan, cache key, etc.), or null. */
  graphMeta: GenerateGraphResponse | null
  /** The active attribution graph (nodes, links, influence, categories, metadata), or null. */
  graph: CircuitGraph | null

  // ── Node features (left panel interpretations) ────────────────────────────
  /** Node ids to highlight across views; undefined means "no active highlight". */
  highlightedNodeIds: string[] | undefined

  // ── Toolbar filters ───────────────────────────────────────────────────────
  /** Output (logit) node selected in the toolbar that scopes the treemap, or null. */
  selectedLogit: string | null
  /** Whether the density (backward-reachability) filter is applied. */
  densityFilterEnabled: boolean
  /** Density filter: percentage of links to keep (0–100). */
  densityKeepPct: number
  /** Whether the influence (top-influence) filter is applied. */
  influenceFilterEnabled: boolean
  /** Influence filter: percentage of nodes/links to keep (0–100). */
  influenceKeepPct: number
  /** Edge filter: cumulative source/target edge coverage threshold (0–100). */
  edgeFilterPct: number

  // ── Advanced filters (relation / position) ────────────────────────────────
  /** Active relation filters (keep nodes related to a given node/cluster). */
  relationFilters: RelationFilter[]
  /** Active position filters (keep nodes at given token positions). */
  positionFilters: PositionFilter[]

  // ── Workspace (ClusterWorkspace internals) ────────────────────────────────
  /** Currently selected category/cluster id in the treemap/tree, or null. */
  selectedCatId: string | null
  /** Node id focused within the detail panel, or null. */
  focusNodeId: string | null
  /** Active heatmap/feature selection in the detail panel, or null. */
  featureSelection: FeatureSelection | null
  /** Selected nodes grouped by their source cluster. */
  graphNodeIdsByCluster: Map<string, Set<string>>
  /** Cache of fetched node-detail payloads keyed by node id (null = fetched, empty). */
  clusterDetailCache: Record<string, FeatureInfo | null>
}

export interface RouteDefaults {
  prompt: string
  modelId: string
  sourceSetName: string
}

export function createInitialState(defaults: RouteDefaults): ExplorerState {
  return {
    prompt: defaults.prompt,
    modelId: defaults.modelId,
    sourceSetName: defaults.sourceSetName,
    autoClassify: true,
    submittedPrompt: defaults.prompt,
    submittedModel: defaults.modelId,
    submittedSource: defaults.sourceSetName,

    loading: false,
    classifying: false,
    runProgress: null,
    error: null,
    classifyError: null,
    fromCache: false,

    graphMeta: null,
    graph: null,

    highlightedNodeIds: undefined,

    selectedLogit: null,
    densityFilterEnabled: true,
    densityKeepPct: 99,
    influenceFilterEnabled: false,
    influenceKeepPct: 100,
    edgeFilterPct: 80,

    relationFilters: [],
    positionFilters: [],

    selectedCatId: null,
    focusNodeId: null,
    featureSelection: null,
    graphNodeIdsByCluster: new Map(),
    clusterDetailCache: {},
  }
}

/**
 * All transformed/derived data shared through the derived context. Add new
 * derived attributes here; filtering results are just one of them.
 */
export interface DerivedData {
  // ── Filtering ─────────────────────────────────────────────────────────────
  /** Graph after globally scoped density and influence filters. */
  globalGraph: CircuitGraph | null
  /** Treemap-filtered graph wrapper with cached graph/category lookups. */
  treemapGraph: CircuitGraph | null
  /** Node features to display in the FeatureSelectionView, or null if none. */
  featuresToInspect: GraphNode[]

  // ── Selection / highlight ─────────────────────────────────────────────────
  /** Effective focused node id for the current inspected feature list, or null. */
  selectedNodeId: string | null
  /** Cluster IDs in the current feature selection (drives pair/cluster highlights). */
  selectedClusterIds: Set<string>
}
