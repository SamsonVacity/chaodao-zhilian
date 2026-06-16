/**
 * 操作审计日志工具
 * 记录关键操作到 localStorage，供前端查看
 */

export interface AuditLogEntry {
  id: string
  timestamp: number
  module: string       // 'models' | 'channels' | 'tokens'
  action: string       // 'create' | 'update' | 'delete' | 'toggle' | 'import' | 'export'
  targetName: string
  targetId?: number | string
  detail?: string
  user?: string
}

const STORAGE_KEY = 'cdzl_audit_logs'
const MAX_LOGS = 500

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * 记录一条审计日志
 */
export function logAudit(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>) {
  const logs = getAuditLogs()
  logs.unshift({
    ...entry,
    id: generateId(),
    timestamp: Date.now(),
  })
  // 只保留最近 MAX_LOGS 条
  if (logs.length > MAX_LOGS) logs.length = MAX_LOGS
  localStorage.setItem(STORAGE_KEY, JSON.stringify(logs))
}

/**
 * 获取审计日志列表
 */
export function getAuditLogs(filter?: { module?: string; action?: string }): AuditLogEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    let logs: AuditLogEntry[] = raw ? JSON.parse(raw) : []
    if (filter?.module) logs = logs.filter(l => l.module === filter.module)
    if (filter?.action) logs = logs.filter(l => l.action === filter.action)
    return logs
  } catch {
    return []
  }
}

/**
 * 清空审计日志
 */
export function clearAuditLogs() {
  localStorage.removeItem(STORAGE_KEY)
}

/**
 * 格式化操作类型
 */
export function formatAction(action: string): string {
  const map: Record<string, string> = {
    create: '创建',
    update: '更新',
    delete: '删除',
    toggle: '状态切换',
    import: '导入',
    export: '导出',
  }
  return map[action] || action
}

/**
 * 格式化模块名
 */
export function formatModule(module: string): string {
  const map: Record<string, string> = {
    models: '模型管理',
    channels: '渠道管理',
    tokens: '令牌管理',
  }
  return map[module] || module
}
