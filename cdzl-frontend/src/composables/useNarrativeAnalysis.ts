/**
 * useNarrativeAnalysis — PlotPilot narrative analysis composable
 * Polls and displays narrative structure, pacing, and voice analysis
 */
import { ref, computed, onUnmounted } from 'vue'
import { useAdaptivePolling } from './use-adaptive-polling'

export interface UseNarrativeAnalysisOptions {
  novelId: string
  chapter?: number
  pollInterval?: number
  autoStart?: boolean
}

export interface AnalysisData {
  structure: {
    arcPhase: string
    sceneCount: number
    beatBreakdown: Array<{
      label: string
      type: string
      startParagraph: number
      endParagraph: number
      wordCount: number
      purpose: string
    }>
    structureConfidence: number
  }
  pacing: {
    overallPace: string
    sceneLengths: number[]
    avgSceneWords: number
    paceVariance: number
    dialogueRatio: number
    actionRatio: number
  }
  voice: {
    dominantTense: string
    dominantPOV: string
    sentenceLengthMean: number
    sentenceLengthStdDev: number
    lexicalDiversity: number
    readabilityScore: number
    toneProfile: Record<string, number>
  }
  tension: {
    points: Array<{ chapter: number; position: number; value: number; label?: string }>
    peakChapter: number
    peakValue: number
    avgTension: number
  }
  summary: string
}

export function useNarrativeAnalysis(options: UseNarrativeAnalysisOptions) {
  const data = ref<AnalysisData | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const currentChapter = ref(options.chapter || 1)

  const arcPhase = computed(() => data.value?.structure?.arcPhase || 'unknown')
  const overallPace = computed(() => data.value?.pacing?.overallPace || 'unknown')
  const dialogueRatio = computed(() => data.value?.pacing?.dialogueRatio ?? 0)
  const readabilityScore = computed(() => data.value?.voice?.readabilityScore ?? 0)
  const avgTension = computed(() => data.value?.tension?.avgTension ?? 0)
  const summary = computed(() => data.value?.summary || '')

  const beatCountByType = computed(() => {
    const beats = data.value?.structure?.beatBreakdown || []
    const map: Record<string, number> = {}
    beats.forEach(b => { map[b.type] = (map[b.type] || 0) + 1 })
    return map
  })

  const toneEntries = computed(() => {
    const profile = data.value?.voice?.toneProfile || {}
    return Object.entries(profile)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
  })

  async function fetch() {
    loading.value = true
    error.value = null
    try {
      const { default: request } = await import('@/api/request')
      const res = await request.get(`/plot/narrative/analysis/${options.novelId}/${currentChapter.value}`)
      data.value = res?.data || res
    } catch (e: any) {
      error.value = e.message || 'Failed to fetch narrative analysis'
    } finally {
      loading.value = false
    }
  }

  function goToChapter(chapter: number) {
    currentChapter.value = chapter
    fetch()
  }

  let poller: ReturnType<typeof useAdaptivePolling> | null = null

  function startPolling() {
    if (poller) return
    poller = useAdaptivePolling(
      fetch,
      options.pollInterval || 5000,
      { autoStart: true, immediate: true }
    )
  }

  function stopPolling() {
    poller?.stop()
    poller = null
  }

  if (options.autoStart) {
    startPolling()
  }

  onUnmounted(() => {
    stopPolling()
  })

  return {
    data, loading, error, currentChapter,
    arcPhase, overallPace, dialogueRatio, readabilityScore, avgTension, summary,
    beatCountByType, toneEntries,
    fetch, goToChapter, startPolling, stopPolling,
  }
}
