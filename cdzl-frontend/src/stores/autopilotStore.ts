/**
 * Autopilot Store — PlotPilot automatic writing state management
 * Tracks autopilot task state, lifecycle, and execution status
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export type AutopilotStatus = 'idle' | 'writing' | 'paused' | 'completed' | 'error'

export interface AutopilotState {
  novelId: string
  status: AutopilotStatus
  currentChapter: number
  totalChapters: number
  lastError: string
  lastUpdate: number
  lifecycle?: AutopilotLifecycle
  phase?: string
  startedAt?: string
}

export interface AutopilotLifecycle {
  state: string
  chapter: number
  phase: string
  startedAt?: string
}

export interface AutopilotTask {
  id: string
  novelId: string
  type: string
  status: string
  chapter: number
  config?: Record<string, any>
  result?: any
  error?: string
  createdAt?: string
  executedAt?: string
}

export interface AutopilotSchedule {
  id: string
  novelId: string
  name: string
  cronExpression?: string
  isActive: boolean
  config?: Record<string, any>
  lastRun?: string
  nextRun?: string
}

export interface AutopilotLog {
  id: string
  taskId: string
  level: 'info' | 'warn' | 'error' | 'debug'
  message: string
  data?: any
  createdAt?: string
}

export const useAutopilotStore = defineStore('plot-autopilot', () => {
  const state = ref<AutopilotState>({
    novelId: '',
    status: 'idle',
    currentChapter: 0,
    totalChapters: 50,
    lastError: '',
    lastUpdate: 0,
  })

  const tasks = ref<AutopilotTask[]>([])
  const schedules = ref<AutopilotSchedule[]>([])
  const logs = ref<AutopilotLog[]>([])

  const isWriting = computed(() => state.value.status === 'writing')
  const isPaused = computed(() => state.value.status === 'paused')
  const isIdle = computed(() => state.value.status === 'idle')
  const isCompleted = computed(() => state.value.status === 'completed')
  const hasError = computed(() => state.value.status === 'error')

  const progressPct = computed(() =>
    state.value.totalChapters > 0
      ? Math.round((state.value.currentChapter / state.value.totalChapters) * 100)
      : 0
  )

  const lastUpdateText = computed(() =>
    state.value.lastUpdate
      ? new Date(state.value.lastUpdate * 1000).toLocaleTimeString()
      : '--'
  )

  function setState(s: Partial<AutopilotState>) {
    state.value = { ...state.value, ...s }
  }

  function setTasks(t: AutopilotTask[]) {
    tasks.value = t
  }

  function setSchedules(s: AutopilotSchedule[]) {
    schedules.value = s
  }

  function addLog(log: AutopilotLog) {
    logs.value.push(log)
    if (logs.value.length > 500) {
      logs.value = logs.value.slice(-500)
    }
  }

  function clearLogs() {
    logs.value = []
  }

  function reset() {
    state.value = {
      novelId: '',
      status: 'idle',
      currentChapter: 0,
      totalChapters: 50,
      lastError: '',
      lastUpdate: 0,
    }
    tasks.value = []
    schedules.value = []
    logs.value = []
  }

  return {
    state, tasks, schedules, logs,
    isWriting, isPaused, isIdle, isCompleted, hasError,
    progressPct, lastUpdateText,
    setState, setTasks, setSchedules, addLog, clearLogs, reset,
  }
})
