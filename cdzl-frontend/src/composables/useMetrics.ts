/**
 * 服务器指标数据轮询 composable
 * - 5 秒轮询 /metrics-api/v1/summary
 * - 离线检测 + 自动重试
 */
import { ref, onMounted, onUnmounted } from 'vue'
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
export interface CloudInfo {
  status: string; note?: string
  cpu?: CpuInfo; memory?: MemoryInfo; disk?: DiskInfo
  network?: NetworkInfo; docker?: DockerInfo; databases?: DatabaseInfo[]
}
export interface NasInfo {
  status: string; note?: string
  cpu?: CpuInfo; memory?: MemoryInfo; disk?: DiskInfo
  network?: NetworkInfo; docker?: DockerInfo; databases?: DatabaseInfo[]
}
export interface ServerInfo {
  status: string; cpu: CpuInfo; memory: MemoryInfo; disk: DiskInfo
  network: NetworkInfo; docker?: DockerInfo
}
export interface MetricsData {
  local: ServerInfo; cloud: CloudInfo; nas: NasInfo
}

const MAX_HISTORY = 30

export function useMetrics(intervalMs = 5000) {
  const data = ref<MetricsData | null>(null)
  const isOnline = ref(true)
  const loading = ref(true)
  const lastUpdate = ref<Date | null>(null)

  // sparkline 历史数据
  const history = ref({
    local: { cpu: [] as number[], memory: [] as number[], disk: [] as number[] },
    cloud: { cpu: [] as number[], memory: [] as number[], disk: [] as number[] },
    nas:   { cpu: [] as number[], memory: [] as number[], disk: [] as number[] },
  })

  let timer: ReturnType<typeof setInterval> | null = null
  let retryCount = 0
  const MAX_RETRY = 6

  function pushHistory(server: 'local' | 'cloud' | 'nas', info: { cpu?: { usage: number }; memory?: { percent: number }; disk?: { percent: number } }) {
    if (!info) return
    const h = history.value[server]
    if (info.cpu)   { h.cpu.push(info.cpu.usage);    if (h.cpu.length    > MAX_HISTORY) h.cpu.shift() }
    if (info.memory){ h.memory.push(info.memory.percent); if (h.memory.length > MAX_HISTORY) h.memory.shift() }
    if (info.disk)  { h.disk.push(info.disk.percent);  if (h.disk.length   > MAX_HISTORY) h.disk.shift() }
  }

  async function fetchData() {
    try {
      const resp = await metricsRequest.get<MetricsData>('/v1/summary')
      data.value = resp.data
      isOnline.value = true
      loading.value = false
      lastUpdate.value = new Date()
      retryCount = 0
      // 记录 sparkline 历史
      pushHistory('local', resp.data.local)
      pushHistory('cloud', resp.data.cloud)
      pushHistory('nas', resp.data.nas)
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

  onUnmounted(stop)

  return { data, isOnline, loading, lastUpdate, history, retry, start, stop }
}
