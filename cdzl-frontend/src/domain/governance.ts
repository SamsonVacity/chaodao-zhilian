/** Governance domain types & constants — PlotPilot narrative governance */

/** Governance rule */
export interface GovernanceRule {
  id: string
  novelId: string
  name: string
  description: string
  category: GovernanceCategory
  severity: 'blocker' | 'warning' | 'suggestion'
  isActive: boolean
  config?: Record<string, any>
  createdAt?: string
  updatedAt?: string
}

export type GovernanceCategory =
  | 'consistency'
  | 'timeline'
  | 'character'
  | 'plot_logic'
  | 'world_rules'
  | 'style'
  | 'quality'

/** Governance check result */
export interface GovernanceCheckResult {
  id: string
  novelId: string
  chapter: number
  passed: boolean
  violations: GovernanceViolation[]
  summary: string
  checkedAt?: string
}

/** Governance violation */
export interface GovernanceViolation {
  ruleId: string
  ruleName: string
  severity: 'blocker' | 'warning' | 'suggestion'
  category: GovernanceCategory
  description: string
  suggestion?: string
  location?: { chapter: number; paragraph?: number }
}

/** Character psyche profile */
export interface CharacterPsyche {
  id: string
  novelId: string
  characterId: string
  characterName: string
  personalityTraits: string[]
  motivations: string[]
  fears: string[]
  arc: string
  consistencyScore: number
  chapter: number
  updatedAt?: string
}

/** Consistency report */
export interface ConsistencyReport {
  id: string
  novelId: string
  chapter: number
  score: number
  issues: ConsistencyIssue[]
  summary: string
  createdAt?: string
}

/** Consistency issue */
export interface ConsistencyIssue {
  type: 'character' | 'timeline' | 'location' | 'event' | 'rule'
  severity: 'critical' | 'warning' | 'info'
  description: string
  expectedValue?: string
  actualValue?: string
}

/** Governance category options */
export const GOVERNANCE_CATEGORY_OPTIONS: { label: string; value: GovernanceCategory }[] = [
  { label: '一致性', value: 'consistency' },
  { label: '时间线', value: 'timeline' },
  { label: '角色', value: 'character' },
  { label: '剧情逻辑', value: 'plot_logic' },
  { label: '世界规则', value: 'world_rules' },
  { label: '风格', value: 'style' },
  { label: '质量', value: 'quality' },
]

/** Quality guardrail thresholds */
export const QUALITY_THRESHOLDS = {
  sentimentVariance: { min: 0.1, max: 0.8 },
  dialogueRatio: { min: 0.1, max: 0.7 },
  descriptionRatio: { min: 0.1, max: 0.6 },
  avgSentenceLength: { min: 8, max: 35 },
  repetitionScore: { max: 0.15 },
  aiDetectionScore: { max: 0.3 },
} as const
