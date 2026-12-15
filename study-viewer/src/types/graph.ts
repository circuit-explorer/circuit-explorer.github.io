import type { Category } from "./category"

export interface GenerateGraphResponse {
  message: string
  s3url: string
  url: string
  numNodes: number
  numLinks: number
}

export interface GraphNode {
  node_id: string
  layer: string
  ctx_idx: number
  feature_type: string
  token_prob: number
  is_target_logit: boolean
  run_idx: number
  reverse_ctx_idx: number
  jsNodeId: string
  clerp: string
  influence: number | null
  activation: number | null
  category_id?: string | null
  category_path?: string | null
  activation_density?: number | null
  max_activation?: number | null
  top_positive_tokens?: Array<[string, number]>
  top_negative_tokens?: Array<[string, number]>
}

export interface GraphLink {
  source: string
  target: string
  weight: number
}

export interface GraphData {
  nodes: GraphNode[]
  links: GraphLink[]
  influence_data?: GraphLink[]
  categories?: Category[]
  metadata?: {
    prompt_tokens?: string[]
    scan?: string
  }
  classification_metadata?: {
    model?: string
    prompt_version?: string
    timestamp?: string
    user_prompt?: string | null
    target_feature_type?: string
    confidence_threshold?: number
    node_counts?: Record<string, number>
  }
}

export interface Explanation {
  id: string
  description: string
  explanationModelName: string
  typeName: string
}

export interface Activation {
  id: string
  tokens: string[]
  values: number[]
  maxValue: number
  maxValueTokenIndex: number
  binMin: number
  binMax: number
  binContains: number
  qualifyingTokenIndex: number
}

export interface FeatureDetail {
  modelId: string
  layer: string
  index: string
  neg_str: string[]
  neg_values: number[]
  pos_str: string[]
  pos_values: number[]
  frac_nonzero: number
  explanations: Explanation[]
  activations: Activation[]
  maxActApprox: number
  hookName: string
}

export interface NodeWithFeature {
  node: GraphNode
  feature: FeatureDetail | null
  error?: string
}

export interface Logit {
  nodeId: string
  label: string
  probability: number
}
