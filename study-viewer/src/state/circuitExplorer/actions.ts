import type {
  GenerateGraphResponse,
  GraphData,
} from '@/types/graph'
import type {
  FeatureInfo
} from '@/types/feature'
import type {
  FeatureSelection,
  PositionFilter,
  RelationFilter,
} from '@/lib/filters'
import type { RunProgress } from './state'

export type ExplorerAction =
  // ── Request inputs ────────────────────────────────────────────────────────
  | { type: 'SET_PROMPT'; prompt: string }
  | { type: 'SET_MODEL'; modelId: string; defaultSource: string }
  | { type: 'SET_SOURCE_SET_NAME'; sourceSetName: string }
  | { type: 'SET_AUTO_CLASSIFY'; autoClassify: boolean }
  | { type: 'SET_SUBMITTED'; prompt?: string; model?: string; source?: string }

  // ── Async lifecycle ───────────────────────────────────────────────────────
  | { type: 'SET_LOADING'; loading: boolean }
  | { type: 'SET_CLASSIFYING'; classifying: boolean }
  | { type: 'SET_RUN_PROGRESS'; runProgress: RunProgress | null }
  | { type: 'SET_ERROR'; error: string | null }
  | { type: 'SET_CLASSIFY_ERROR'; classifyError: string | null }
  | { type: 'SET_FROM_CACHE'; fromCache: boolean }

  // ── Graph ─────────────────────────────────────────────────────────────────
  | { type: 'SET_GRAPH_META'; graphMeta: GenerateGraphResponse | null }
  | { type: 'SET_GRAPH_DATA'; graphData: GraphData | null }

  // ── Generation flow ───────────────────────────────────────────────────────
  /** Resets transient graph state and snapshots the submitted request inputs. */
  | { type: 'GENERATE_START'; prompt: string; model: string; source: string }

  // ── Toolbar filters ───────────────────────────────────────────────────────
  | { type: 'SET_SELECTED_LOGIT'; nodeId: string | null }
  | { type: 'SET_DENSITY_FILTER_ENABLED'; enabled: boolean }
  | { type: 'SET_DENSITY_KEEP_PCT'; pct: number }
  | { type: 'SET_INFLUENCE_FILTER_ENABLED'; enabled: boolean }
  | { type: 'SET_INFLUENCE_KEEP_PCT'; pct: number }
  | { type: 'SET_EDGE_FILTER_PCT'; pct: number }

  // ── Advanced filters ──────────────────────────────────────────────────────
  | { type: 'ADD_RELATION_FILTER'; filter: RelationFilter }
  | { type: 'REMOVE_RELATION_FILTER'; id: string }
  | { type: 'ADD_POSITION_FILTER'; filter: PositionFilter }
  | { type: 'REMOVE_POSITION_FILTER'; id: string }

  // ── Workspace: primitive setters ──────────────────────────────────────────
  | { type: 'SET_FEATURE_SELECTION'; selection: FeatureSelection | null }
  | { type: 'SET_CLUSTER_DETAIL_ENTRY'; nodeId: string; detail: FeatureInfo | null }

  // ── Workspace: compound actions ───────────────────────────────────────────
  /** Resets workspace selection state when the active graph data changes. */
  | { type: 'WORKSPACE_RESET' }
  | { type: 'SELECT_CATEGORY'; id: string | null; nodeIds?: string[] }
  | { type: 'ADD_CLUSTER_TO_GRAPH'; id: string }
  | { type: 'ADD_NODES_TO_GRAPH'; id: string; nodeIds: string[] }
  | { type: 'FOCUS_NODE'; nodeId: string }
  | { type: 'CLEAR_GRAPH_CLUSTERS' }
  | { type: 'REMOVE_CLUSTER_FROM_GRAPH'; id: string }
