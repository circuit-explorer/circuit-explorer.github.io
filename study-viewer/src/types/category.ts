// The types for categories (i.e., cluster information)

import type { GraphNode } from "./graph"

export interface Category {
  id: string
  name: string
  parentId?: string | null
  children?: Category[]
}

export interface CategoryData extends Category {
  nodes: GraphNode[]
}

export interface CategoryStat extends CategoryData {
  count: number
  totalInfluence: number
  directInfluence: number
}

export interface CategorizedGraphNode extends GraphNode {
  category_id: string
}