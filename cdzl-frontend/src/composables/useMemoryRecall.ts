/**
 * useMemoryRecall — PlotPilot memory recall composable
 * Handles semantic memory search and recall for context injection
 */
import { ref, computed } from 'vue'
import { useAdaptivePolling } from './use-adaptive-polling'

export interface MemoryRecallOptions {
  novelId: string
  autoRefresh?: boolean
  refreshInterval?: number
}

export interface RecallResult {
  id: string
  type: string
  key: string
  content: string
  importance: number
  score: number
  chapter: number
}

export function useMemoryRecall(options: MemoryRecallOptions) {
  const query = ref('')
  const results = ref<RecallResult[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const threshold = ref(0.6)

  const hasResults = computed(() => results.value.length > 0)
  const resultCount = computed(() => results.value.length)
  const topResult = computed(() => results.value[0] || null)

  const highImportanceResults = computed(() =>
    results.value.filter(r => r.importance >= 0.7)
  )

  async function search(text: string) {
    if (!text.trim()) return
    loading.value = true
    error.value = null
    try {
      const { default: request } = await import('@/api/request')
      const res = await request.post('/plot/memory/recall', {
        novelId: options.novelId,
        query: text.trim(),
        threshold: threshold.value,
        limit: 20,
      })
      results.value = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : [])
    } catch (e: any) {
      error.value = e.message || 'Memory recall failed'
      results.value = []
    } finally {
      loading.value = false
    }
  }

  async function recallForChapter(chapter: number) {
    loading.value = true
    error.value = null
    try {
      const { default: request } = await import('@/api/request')
      const res = await request.post('/plot/memory/recall', {
        novelId: options.novelId,
        chapter,
        threshold: threshold.value,
        limit: 30,
      })
      results.value = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : [])
    } catch (e: any) {
      error.value = e.message || 'Chapter memory recall failed'
      results.value = []
    } finally {
      loading.value = false
    }
  }

  function clear() {
    results.value = []
    query.value = ''
    error.value = null
  }

  function setThreshold(t: number) {
    threshold.value = Math.max(0, Math.min(1, t))
  }

  return {
    query, results, loading, error, threshold,
    hasResults, resultCount, topResult, highImportanceResults,
    search, recallForChapter, clear, setThreshold,
  }
}
