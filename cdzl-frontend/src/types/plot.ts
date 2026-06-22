/**
 * PlotPilot Global Types
 * Central re-export of all plot domain types for convenience
 */

// Re-export all domain types
export type {
  StoryNode, Storyline, PlotArc, PlotPoint, PlanningTreeNode,
} from '@/domain/storyline'

export type {
  ChapterDraft, WritingSession, ChapterMeta, ChapterStatus,
  GenerationPreset, GenerationRun,
} from '@/domain/chapterWriting'

export type {
  ForeshadowEntry, ForeshadowStatus, ForeshadowImportance,
  ForeshadowType, ForeshadowRegister,
} from '@/domain/foreshadow'

export type {
  EvolutionBranch, EvolutionNode, EvolutionStateSnapshot,
  EmotionalState, EvolutionEvent, EvolutionAction,
  GateCheckResult, GateViolation, EvolutionPatch,
} from '@/domain/evolution'

export type {
  TraceRecord, TraceStep, TraceFilter, TraceSummary,
} from '@/domain/trace'

export type {
  GovernanceRule, GovernanceCategory,
  GovernanceCheckResult, GovernanceViolation,
  CharacterPsyche, ConsistencyReport, ConsistencyIssue,
} from '@/domain/governance'

export type {
  NarrativeAnalysis, NarrativeStructure, NarrativeBeat,
  PacingMetrics, VoiceAnalysis, TensionPoint, TensionCurve,
  ManuscriptSection, AntiAIMetadata, CircuitBreakerState,
} from '@/domain/narrative'

export type {
  MemoryEntry, MemoryType, MemoryRecallResult,
  MemoryStats, MemoryCleanupResult,
} from '@/domain/memory'

// Re-export store types
export type { DAGNode, DAGEdge, DAGRun } from '@/stores/dagStore'
export type { AutopilotState, AutopilotTask, AutopilotSchedule, AutopilotLog } from '@/stores/autopilotStore'
export type { NovelStats, GenerationStats, QualityStats, DashboardStats } from '@/stores/statsStore'
export type { ChapterWritingState, AutoSaveSlot } from '@/stores/chapterStore'
export type { EditorNode, EditorConnection, EditorState } from '@/stores/nodeEditorStore'
export type { AIInvocationRecord, AICostSummary } from '@/stores/aiInvocationStore'
export type { WorldSetting, TimelineEvent, LocationDetail, WorldStats } from '@/stores/worldbuildingStore'
export type { CastCharacter, CastRelation, RelationType, CastStats } from '@/stores/castStore'
