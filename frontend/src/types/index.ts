// 产品类型
export interface Product {
  id: string
  name: string
  icon: string
  description: string
  url?: string
  externalLink?: string
  children?: Product[]
}

// 服务器监控数据
export interface ServerStats {
  cpu: number
  memory: number
  disk: number
  network: number
  uptime: string
  timestamp: number
}

// 用户信息
export interface User {
  id: string
  username: string
  email: string
  avatar?: string
  token?: string
}

// 主题类型
export type ThemeMode = 'light' | 'dark'
