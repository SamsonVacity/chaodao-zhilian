/**
 * Stats Store — PlotPilot statistics aggregation
 * Centralized stats for novels, chapters, generation, and quality
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface NovelStats {
  novelId: string
  totalChapters: number
  completedChapters: number
  totalWords: number
  avgWordsPerChapter: number
  completionRate: number
  totalCharacters: number
  totalLocations: number
  totalTriples: number
  totalForeshadows: number
  fulfilledForeshadows: number
}

export interface GenerationStats {
  novelId: string
  totalRuns: number
  successRuns: number
  failedRuns: number
  totalTokens: number
  avgTokensPerRun: number
  avgDurationMs: number
}

export interface QualityStats {
  novelId: string
  consistencyScore: number
  governancePassRate: number
  styleDriftScore: number
  aiDetectionScore: number
  lastCheckedAt?: string
}

export interface DashboardStats {
  totalNovels: number
  totalChapters: number
  totalWords: number
  activeWritings: number
  todayGenerated: number
  todayTokens: number
  systemHealth: 'healthy' | 'degraded' | 'unhealthy'
}

export const useStatsStore = defineStore('plot-stats', () => {
  const dashboard = ref<DashboardStats>({
    totalNovels: 0,
    totalChapters: 0,
    totalWords: 0,
    activeWritings: 0,
    todayGenerated: 0,
    todayTokens: 0,
    systemHealth: 'healthy',
  })

  const novelStats = ref<Map<string, NovelStats>>(new Map())
  const generationStats = ref<Map<string, GenerationStats>>(new Map())
  const qualityStats = ref<Map<string, QualityStats>>(new Map())

  const overallCompletionRate = computed(() => {
    const stats = Array.from(novelStats.value.values())
    if (stats.length === 0) return 0
    return Math.round(stats.reduce((s, n) => s + n.completionRate, 0) / stats.length)
  })

  const overallSuccessRate = computed(() => {
    const stats = Array.from(generationStats.value.values())
    if (stats.length === 0) return 100
    const total = stats.reduce((s, g) => s + g.totalRuns, 0)
    const success = stats.reduce((s, g) => s + g.successRuns, 0)
    return total > 0 ? Math.round((success / total) * 100) : 100
  })

  function setDashboard(s: DashboardStats) {
    dashboard.value = s
  }

  function setNovelStats(novelId: string, stats: NovelStats) {
    novelStats.value.set(novelId, stats)
  }

  function setGenerationStats(novelId: string, stats: GenerationStats) {
    generationStats.value.set(novelId, stats)
  }

  function setQualityStats(novelId: string, stats: QualityStats) {
    qualityStats.value.set(novelId, stats)
  }

  function getNovelStats(novelId: string): NovelStats | undefined {
    return novelStats.value.get(novelId)
  }

  function clearNovel(novelId: string) {
    novelStats.value.delete(novelId)
    generationStats.value.delete(novelId)
    qualityStats.value.delete(novelId)
  }

  function reset() {
    dashboard.value = {
      totalNovels: 0, totalChapters: 0, totalWords: 0,
      activeWritings: 0, todayGenerated: 0, todayTokens: 0,
      systemHealth: 'healthy',
    }
    novelStats.value.clear()
    generationStats.value.clear()
    qualityStats.value.clear()
  }

  return {
    dashboard, novelStats, generationStats, qualityStats,
    overallCompletionRate, overallSuccessRate,
    setDashboard, setNovelStats, setGenerationStats, setQualityStats,
    getNovelStats, clearNovel, reset,
  }
})
