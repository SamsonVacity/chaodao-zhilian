/** Memory domain types & constants — PlotPilot context memory system */

/** Memory entry */
export interface MemoryEntry {
  id: string
  novelId: string
  type: MemoryType
  key: string
  content: string
  embedding?: number[]
  importance: number
  chapter: number
  metadata?: Record<string, any>
  createdAt?: string
  expiresAt?: string
}

export type MemoryType =
  | 'character_fact'
  | 'event'
  | 'location_detail'
  | 'relationship'
  | 'world_rule'
  | 'dialogue_snippet'
  | 'plot_summary'
  | 'style_pattern'

/** Memory recall result */
export interface MemoryRecallResult {
  query: string
  results: MemoryEntry[]
  totalFound: number
  elapsedMs: number
  threshold: number
}

/** Memory stats */
export interface MemoryStats {
  novelId: string
  totalEntries: number
  byType: Record<string, number>
  totalTokens: number
  oldestEntry?: string
  newestEntry?: string
}

/** Memory cleanup result */
export interface MemoryCleanupResult {
  removed: number
  kept: number
  freedTokens: number
  removedIds: string[]
}

/** Memory type options */
export const MEMORY_TYPE_OPTIONS: { label: string; value: MemoryType }[] = [
  { label: '角色事实', value: 'character_fact' },
  { label: '事件', value: 'event' },
  { label: '地点细节', value: 'location_detail' },
  { label: '关系', value: 'relationship' },
  { label: '世界规则', value: 'world_rule' },
  { label: '对话片段', value: 'dialogue_snippet' },
  { label: '情节摘要', value: 'plot_summary' },
  { label: '风格模式', value: 'style_pattern' },
]
