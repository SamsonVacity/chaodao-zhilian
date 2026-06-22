/** Narrative domain types & constants — PlotPilot narrative analysis */

/** Narrative analysis result */
export interface NarrativeAnalysis {
  id: string
  novelId: string
  chapter: number
  structure: NarrativeStructure
  pacing: PacingMetrics
  voice: VoiceAnalysis
  tension: TensionCurve
  summary: string
  createdAt?: string
}

/** Narrative structure */
export interface NarrativeStructure {
  arcPhase: 'exposition' | 'rising' | 'climax' | 'falling' | 'resolution'
  sceneCount: number
  beatBreakdown: NarrativeBeat[]
  structureConfidence: number
}

/** Narrative beat */
export interface NarrativeBeat {
  label: string
  type: 'action' | 'dialogue' | 'description' | 'introspection' | 'transition'
  startParagraph: number
  endParagraph: number
  wordCount: number
  purpose: string
}

/** Pacing metrics */
export interface PacingMetrics {
  overallPace: 'fast' | 'moderate' | 'slow'
  sceneLengths: number[]
  avgSceneWords: number
  paceVariance: number
  dialogueRatio: number
  actionRatio: number
}

/** Voice analysis */
export interface VoiceAnalysis {
  dominantTense: string
  dominantPOV: string
  sentenceLengthMean: number
  sentenceLengthStdDev: number
  lexicalDiversity: number
  readabilityScore: number
  toneProfile: Record<string, number>
}

/** Tension curve data point */
export interface TensionPoint {
  chapter: number
  position: number  // 0-1 within chapter
  value: number     // 0-100 tension value
  label?: string
}

export interface TensionCurve {
  points: TensionPoint[]
  peakChapter: number
  peakValue: number
  avgTension: number
}

/** Manuscript section view */
export interface ManuscriptSection {
  chapter: number
  title: string
  content: string
  wordCount: number
  status: string
  analysis: NarrativeAnalysis | null
}

/** Anti-AI detection metadata */
export interface AntiAIMetadata {
  perplexity: number
  burstiness: number
  repetitiveness: number
  predictabilityScore: number
  isSuspicious: boolean
  confidence: number
}

/** Circuit breaker status */
export interface CircuitBreakerState {
  isOpen: boolean
  failureCount: number
  threshold: number
  cooldownUntil?: string
  lastFailure?: string
  lastError?: string
}

/** Beat type options */
export const BEAT_TYPE_OPTIONS = [
  { label: '动作', value: 'action' },
  { label: '对话', value: 'dialogue' },
  { label: '描写', value: 'description' },
  { label: '内心', value: 'introspection' },
  { label: '过渡', value: 'transition' },
] as const
