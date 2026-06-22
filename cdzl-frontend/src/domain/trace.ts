/** Trace domain types & constants — PlotPilot debug/tracing */

/** Trace record */
export interface TraceRecord {
  id: string
  novelId: string
  chapter?: number
  step: string
  input: any
  output: any
  durationMs: number
  status: 'success' | 'error' | 'warning'
  error?: string
  metadata?: Record<string, any>
  createdAt?: string
}

/** Trace step types */
export type TraceStep =
  | 'generation_chapter'
  | 'generation_outline'
  | 'autopilot_evaluate'
  | 'autopilot_decide'
  | 'engine_evolution'
  | 'engine_governance'
  | 'engine_memory_recall'
  | 'style_check'
  | 'quality_check'
  | 'llm_call'

/** Trace filter */
export interface TraceFilter {
  step?: TraceStep
  status?: 'success' | 'error' | 'warning'
  chapter?: number
  limit?: number
  offset?: number
}

/** Trace summary statistics */
export interface TraceSummary {
  totalCalls: number
  successCount: number
  errorCount: number
  avgDurationMs: number
  byStep: Record<string, { count: number; avgMs: number }>
}

/** Trace step display options */
export const TRACE_STEP_OPTIONS: { label: string; value: TraceStep }[] = [
  { label: '章节生成', value: 'generation_chapter' },
  { label: '大纲生成', value: 'generation_outline' },
  { label: '自动评估', value: 'autopilot_evaluate' },
  { label: '自动决策', value: 'autopilot_decide' },
  { label: '世界演化', value: 'engine_evolution' },
  { label: '叙事治理', value: 'engine_governance' },
  { label: '记忆召回', value: 'engine_memory_recall' },
  { label: '风格检查', value: 'style_check' },
  { label: '质量检查', value: 'quality_check' },
  { label: 'LLM调用', value: 'llm_call' },
]
