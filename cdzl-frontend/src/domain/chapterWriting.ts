/** Chapter writing domain types & constants — PlotPilot workbench */

/** Chapter draft state */
export interface ChapterDraft {
  novelId: string
  chapterId: string
  title: string
  content: string
  chapterNumber: number
  wordCount: number
  status: 'draft' | 'outline' | 'writing' | 'reviewing' | 'completed'
  outline?: string
  notes?: string
  lastSaved?: string
  autoSaveVersion?: number
}

/** Writing session state */
export interface WritingSession {
  novelId: string
  chapterId: string
  startTime: string
  elapsedMs: number
  wordCountStart: number
  wordCountCurrent: number
  isPaused: boolean
}

/** Chapter metadata for list display */
export interface ChapterMeta {
  id: string
  novelId: string
  chapterNumber: number
  title: string
  status: ChapterStatus
  wordCount: number
  createdAt?: string
  updatedAt?: string
}

export type ChapterStatus = 'draft' | 'outline' | 'writing' | 'reviewing' | 'completed'

/** Chapter status display options */
export const CHAPTER_STATUS_OPTIONS: { label: string; value: ChapterStatus; color: string }[] = [
  { label: '草稿', value: 'draft', color: '#6b7280' },
  { label: '大纲', value: 'outline', color: '#6366f1' },
  { label: '写作中', value: 'writing', color: '#06b6d4' },
  { label: '审阅中', value: 'reviewing', color: '#f59e0b' },
  { label: '已完成', value: 'completed', color: '#10b981' },
]

/** LLM generation preset for chapter writing */
export interface GenerationPreset {
  id: string
  novelId: string
  name: string
  modelId: string
  temperature: number
  maxTokens: number
  topP: number
  systemPrompt?: string
  styleNotes?: string
  isDefault?: boolean
}

/** Generation run record */
export interface GenerationRun {
  id: string
  novelId: string
  presetId?: string
  prompt: string
  output?: string
  status: 'running' | 'completed' | 'failed'
  tokensUsed?: number
  error?: string
  createdAt?: string
  completedAt?: string
}

/** Default generation preset */
export const DEFAULT_GENERATION_TEMPERATURE = 0.8
export const DEFAULT_GENERATION_MAX_TOKENS = 4096
export const DEFAULT_GENERATION_TOP_P = 0.95
