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

// Sparkline 历史
const MAX_HISTORY = 30
const cpuHistory = ref<number[]>([])
const cloudNetUpHistory = ref<number[]>([])
const cloudNetDownHistory = ref<number[]>([])
const localNetUpHistory = ref<number[]>([])
const localNetDownHistory = ref<number[]>([])
const nasNetUpHistory = ref<number[]>([])
const nasNetDownHistory = ref<number[]>([])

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

      // 记录网络速度历史
      function pushHistory(arr: Ref<number[]>, val: number) {
        arr.value.push(val)
        if (arr.value.length > MAX_HISTORY) arr.value.shift()
      }
      if (resp.data.cloud?.network) {
        pushHistory(cloudNetUpHistory, resp.data.cloud.network.up_speed)
        pushHistory(cloudNetDownHistory, resp.data.cloud.network.down_speed)
      }
      if (resp.data.local?.network) {
        pushHistory(localNetUpHistory, resp.data.local.network.up_speed)
        pushHistory(localNetDownHistory, resp.data.local.network.down_speed)
      }
      if (resp.data.nas?.storage) {
        // NAS 没有实时网络，用存储使用率代替波形
        pushHistory(nasNetUpHistory, 0)
        pushHistory(nasNetDownHistory, 0)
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

  return { data, isOnline, loading, lastUpdate, cpuHistory, cloudNetUpHistory, cloudNetDownHistory, localNetUpHistory, localNetDownHistory, nasNetUpHistory, nasNetDownHistory, retry }
}
