/** Storyline domain types & constants — PlotPilot story planning */

/** Story node — chapter-level planning unit */
export interface StoryNode {
  id: string
  novelId: string
  title: string
  chapterNumber: number
  summary?: string
  status: 'planned' | 'writing' | 'completed'
  createdAt?: string
  updatedAt?: string
}

/** Storyline — character/theme arc through nodes */
export interface Storyline {
  id: string
  novelId: string
  label: string
  description?: string
  color?: string
  nodeIds: string[]
  createdAt?: string
  updatedAt?: string
}

/** Plot arc — structural curve (e.g. 起承转合) */
export interface PlotArc {
  id: string
  novelId: string
  label: string
  description?: string
  phase: 'exposition' | 'rising' | 'climax' | 'falling' | 'resolution'
  startChapter: number
  endChapter: number
  createdAt?: string
  updatedAt?: string
}

/** Plot point — key event milestone */
export interface PlotPoint {
  id: string
  novelId: string
  arcId?: string
  title: string
  chapterNumber?: number
  description?: string
  type: 'inciting_incident' | 'turning_point' | 'crisis' | 'climax' | 'resolution'
  createdAt?: string
  updatedAt?: string
}

/** Combined planning tree node */
export interface PlanningTreeNode {
  id: string
  title: string
  type: 'storyline' | 'plot_arc' | 'story_node' | 'plot_point' | 'chapter'
  children?: PlanningTreeNode[]
  meta?: Record<string, any>
}

/** Story node status options */
export const STORY_NODE_STATUS_OPTIONS = [
  { label: '已规划', value: 'planned' },
  { label: '写作中', value: 'writing' },
  { label: '已完成', value: 'completed' },
] as const

/** Plot arc phase options */
export const PLOT_ARC_PHASE_OPTIONS = [
  { label: '开端', value: 'exposition' },
  { label: '发展', value: 'rising' },
  { label: '高潮', value: 'climax' },
  { label: '下降', value: 'falling' },
  { label: '结局', value: 'resolution' },
] as const

/** Plot point type options */
export const PLOT_POINT_TYPE_OPTIONS = [
  { label: '激励事件', value: 'inciting_incident' },
  { label: '转折点', value: 'turning_point' },
  { label: '危机', value: 'crisis' },
  { label: '高潮', value: 'climax' },
  { label: '结局', value: 'resolution' },
] as const
