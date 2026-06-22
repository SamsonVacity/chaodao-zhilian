/**
 * AI Invocation Store — PlotPilot AI call audit & analytics
 * Tracks LLM call history, costs, and performance metrics
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface AIInvocationRecord {
  id: string
  novelId?: string
  chapter?: number
  step: string
  model: string
  provider: string
  inputTokens: number
  outputTokens: number
  durationMs: number
  status: 'success' | 'error' | 'timeout'
  error?: string
  cost?: number
  createdAt?: string
}

export interface AICostSummary {
  totalCalls: number
  totalInputTokens: number
  totalOutputTokens: number
  totalCost: number
  avgDurationMs: number
  errorRate: number
}

export const useAiInvocationStore = defineStore('plot-ai-invocation', () => {
  const records = ref<AIInvocationRecord[]>([])
  const loading = ref(false)
  const novelFilter = ref<string | null>(null)

  const filteredRecords = computed(() => {
    if (!novelFilter.value) return records.value
    return records.value.filter(r => r.novelId === novelFilter.value)
  })

  const costSummary = computed<AICostSummary>(() => {
    const list = filteredRecords.value
    const successCalls = list.filter(r => r.status === 'success')
    return {
      totalCalls: list.length,
      totalInputTokens: list.reduce((s, r) => s + r.inputTokens, 0),
      totalOutputTokens: list.reduce((s, r) => s + r.outputTokens, 0),
      totalCost: list.reduce((s, r) => s + (r.cost || 0), 0),
      avgDurationMs: list.length
        ? Math.round(list.reduce((s, r) => s + r.durationMs, 0) / list.length)
        : 0,
      errorRate: list.length
        ? Math.round((list.filter(r => r.status === 'error').length / list.length) * 100)
        : 0,
    }
  })

  const recentCalls = computed(() =>
    records.value.slice(-50).reverse()
  )

  const callsByModel = computed(() => {
    const map: Record<string, number> = {}
    filteredRecords.value.forEach(r => {
      map[r.model] = (map[r.model] || 0) + 1
    })
    return Object.entries(map).sort(([, a], [, b]) => b - a)
  })

  const callsByStep = computed(() => {
    const map: Record<string, number> = {}
    filteredRecords.value.forEach(r => {
      map[r.step] = (map[r.step] || 0) + 1
    })
    return Object.entries(map).sort(([, a], [, b]) => b - a)
  })

  function setRecords(data: AIInvocationRecord[]) {
    records.value = data
  }

  function addRecord(record: AIInvocationRecord) {
    records.value.push(record)
  }

  function setNovelFilter(novelId: string | null) {
    novelFilter.value = novelId
  }

  function clear() {
    records.value = []
    novelFilter.value = null
  }

  return {
    records, loading, novelFilter,
    filteredRecords, costSummary, recentCalls, callsByModel, callsByStep,
    setRecords, addRecord, setNovelFilter, clear,
  }
})
