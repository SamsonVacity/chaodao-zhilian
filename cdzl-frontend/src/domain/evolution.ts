/** Evolution domain types & constants — PlotPilot worldline evolution */

/** Evolution branch */
export interface EvolutionBranch {
  id: string
  novelId: string
  label: string
  description?: string
  isActive: boolean
  parentId?: string
  rootChapter: number
  createdAt?: string
  updatedAt?: string
}

/** Evolution node — a point in the story state timeline */
export interface EvolutionNode {
  id: string
  evolutionId: string
  chapter: number
  label: string
  data: EvolutionStateSnapshot
  createdAt?: string
}

/** Evolution state snapshot */
export interface EvolutionStateSnapshot {
  timeAnchor?: string
  location?: string
  presentCharacters: string[]
  atmosphere?: string
  emotionalResidue?: Record<string, EmotionalState>
  completedEventsCount: number
  recentEvents: EvolutionEvent[]
}

/** Emotional state */
export interface EmotionalState {
  type: string
  intensity: number
}

/** Evolution event */
export interface EvolutionEvent {
  id: string
  title?: string
  name?: string
  type: 'major' | 'minor' | 'event'
}

/** Evolution action log entry */
export interface EvolutionAction {
  id: string
  novelId: string
  chapter: number
  actionType: 'SET_SCENE_STATE' | 'SET_EMOTIONAL_RESIDUE' | 'COMPLETE_EVENT'
  payload: any
  confidence?: number
  createdAt?: string
}

/** Gate check result */
export interface GateCheckResult {
  blocked: boolean
  violations: GateViolation[]
  fixPlan?: string
}

/** Gate violation */
export interface GateViolation {
  rule: string
  severity: 'critical' | 'warning' | 'info'
  description?: string
  message?: string
}

/** Evolution patch */
export interface EvolutionPatch {
  id: string
  novelId: string
  patches: Record<string, any>
  note?: string
  createdAt?: string
}

/** Evolution action type options */
export const EVOLUTION_ACTION_TYPE_OPTIONS = [
  { label: '场景状态', value: 'SET_SCENE_STATE' },
  { label: '情感残留', value: 'SET_EMOTIONAL_RESIDUE' },
  { label: '完成事件', value: 'COMPLETE_EVENT' },
] as const
