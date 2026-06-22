/** Foreshadow domain types & constants — PlotPilot planting/payoff system */

/** Foreshadow entry — a planted clue awaiting payoff */
export interface ForeshadowEntry {
  id: string
  novelId: string
  title: string
  description: string
  plantChapter: number
  payoffChapter?: number
  status: ForeshadowStatus
  importance: ForeshadowImportance
  type: ForeshadowType
  tags?: string[]
  payoffDescription?: string
  autoDetected?: boolean
  confidence?: number
  createdAt?: string
  updatedAt?: string
  payoffAt?: string
}

export type ForeshadowStatus = 'planted' | 'partially_fulfilled' | 'fulfilled' | 'abandoned'
export type ForeshadowImportance = 'major' | 'minor' | 'texture'
export type ForeshadowType = 'character_backstory' | 'object_clue' | 'mystery_hook' | 'relationship_hint' | 'world_rule' | 'other'

/** Foreshadow status options */
export const FORESHADOW_STATUS_OPTIONS: { label: string; value: ForeshadowStatus }[] = [
  { label: '已埋设', value: 'planted' },
  { label: '部分回收', value: 'partially_fulfilled' },
  { label: '已回收', value: 'fulfilled' },
  { label: '已废弃', value: 'abandoned' },
]

/** Foreshadow importance options */
export const FORESHADOW_IMPORTANCE_OPTIONS: { label: string; value: ForeshadowImportance }[] = [
  { label: '重大伏笔', value: 'major' },
  { label: '次要伏笔', value: 'minor' },
  { label: '氛围铺设', value: 'texture' },
]

/** Foreshadow type options */
export const FORESHADOW_TYPE_OPTIONS: { label: string; value: ForeshadowType }[] = [
  { label: '角色背景', value: 'character_backstory' },
  { label: '物品线索', value: 'object_clue' },
  { label: '谜题钩子', value: 'mystery_hook' },
  { label: '关系暗示', value: 'relationship_hint' },
  { label: '世界规则', value: 'world_rule' },
  { label: '其他', value: 'other' },
]

/** Foreshadow register — aggregated view for a novel */
export interface ForeshadowRegister {
  novelId: string
  totalPlanted: number
  totalFulfilled: number
  totalAbandoned: number
  entries: ForeshadowEntry[]
  unfulfilledCount: number
  fulfillmentRate: number
}
