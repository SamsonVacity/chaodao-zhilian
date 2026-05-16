import { get, post } from './request'

// 服务器指标类型
export interface ServerMetric {
  id: string
  serverId: string
  cpu: number
  memory: number
  disk: number
  network: number
  uptime: string
  timestamp: string
}

// 服务器信息
export interface Server {
  id: string
  name: string
  ip: string
  status: 'online' | 'offline' | 'warning'
  lastSeen: string
}

// 上报指标数据
export interface RecordMetricParams {
  serverId: string
  cpu: number
  memory: number
  disk: number
  network: number
  uptime: string
}

export const recordMetric = (data: RecordMetricParams) => {
  return post<{ message: string }>('/metrics/record', data)
}

// 获取服务器列表
export const getServers = () => {
  return get<Server[]>('/metrics/servers')
}

// 获取服务器最新指标
export const getLatestMetric = (serverId: string) => {
  return get<ServerMetric>(`/metrics/latest/${serverId}`)
}

// 获取服务器历史指标
export interface HistoryMetricParams {
  start?: string
  end?: string
  limit?: number
}

export const getHistoryMetric = (serverId: string, params?: HistoryMetricParams) => {
  return get<ServerMetric[]>(`/metrics/history/${serverId}`, params)
}

// 获取服务器统计
export interface MetricStats {
  serverId: string
  period: '1h' | '24h' | '7d'
  avgCpu: number
  avgMemory: number
  avgDisk: number
  avgNetwork: number
  maxCpu: number
  maxMemory: number
  maxDisk: number
  maxNetwork: number
}

export const getMetricStats = (serverId: string, period: '1h' | '24h' | '7d' = '24h') => {
  return get<MetricStats>(`/metrics/stats/${serverId}`, { period })
}
