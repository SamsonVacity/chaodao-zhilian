/**
 * 服务器指标数据轮询 composable
 * - 5 秒轮询 /metrics-api/v1/summary
 * - 离线检测 + 自动重试
 * - sparkline 历史数据保留
 */
import { ref, onMounted, onUnmounted, type Ref } from 'vue'
import metricsRequest from '@/api/metrics'

export interface CpuInfo {
  usage: number; load1: number; load5: number; load15: number; cores: number
}
export interface MemoryInfo { total: number; used: number; percent: number }
export interface DiskInfo { total: number; used: number; percent: number }
export interface NetworkInfo { bytes_sent: number; bytes_recv: number; up_speed: number; down_speed: number }
export interface ContainerInfo {
  name: string; status: string; ports: string; image: string; uptime: string
}
export interface DockerInfo {
  total: number; running: number; stopped: number; containers: ContainerInfo[]
}
export interface DatabaseInfo {
  type: string; host: string; port: number; status: string
  connections?: number; dbs?: string[]; error?: string
}
export interface NasInfo {
  status: string; databases: DatabaseInfo[]
  storage: { total: number; used: number; percent: number }
}
export interface ServerInfo {
  status: string; cpu: CpuInfo; memory: MemoryInfo; disk: DiskInfo
  network: NetworkInfo; services?: DockerInfo; docker?: DockerInfo
}
export interface MetricsData {
  cloud: ServerInfo; local: ServerInfo; nas: NasInfo
}

// Sparkline 历史（CPU 使用率）
const MAX_HISTORY = 30
const cpuHistory = ref<number[]>([])

export function useMetrics(intervalMs = 5000) {
  const data = ref<MetricsData | null>(null)
  const isOnline = ref(true)
  const loading = ref(true)
  const lastUpdate = ref<Date | null>(null)

  let timer: ReturnType<typeof setInterval> | null = null
  let retryCount = 0
  const MAX_RETRY = 6 // 30秒后停止重试

  async function fetchData() {
    try {
      const resp = await metricsRequest.get<MetricsData>('/v1/summary')
      data.value = resp.data
      isOnline.value = true
      loading.value = false
      lastUpdate.value = new Date()
      retryCount = 0

      // 记录 CPU 历史
      if (resp.data.cloud?.cpu?.usage != null) {
        cpuHistory.value.push(resp.data.cloud.cpu.usage)
        if (cpuHistory.value.length > MAX_HISTORY) cpuHistory.value.shift()
      }
    } catch {
      retryCount++
      if (retryCount >= MAX_RETRY) {
        isOnline.value = false
        loading.value = false
        stop()
      }
    }
  }

  function start() {
    stop()
    fetchData()
    timer = setInterval(fetchData, intervalMs)
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null }
  }

  function retry() {
    retryCount = 0
    isOnline.value = true
    loading.value = true
    start()
  }

  onMounted(start)
  onUnmounted(stop)

  return { data, isOnline, loading, lastUpdate, cpuHistory, retry }
}
