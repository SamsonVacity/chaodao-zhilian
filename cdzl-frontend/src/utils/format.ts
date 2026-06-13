/**
 * 公共格式化工具函数
 * 消除各页面重复定义的 formatTime, formatNumber, formatQuota 等函数
 */

/**
 * 格式化时间为友好显示
 * @param time ISO 时间字符串或 Date 对象
 * @param format 格式类型：'full' | 'short' | 'relative'
 */
export function formatTime(time: string | Date | null | undefined, format: 'full' | 'short' | 'relative' = 'full'): string {
  if (!time) return '—'
  
  const date = typeof time === 'string' ? new Date(time) : time
  if (isNaN(date.getTime())) return '—'

  if (format === 'relative') {
    const now = Date.now()
    const diff = now - date.getTime()
    if (diff < 60000) return '刚刚'
    if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`
    if (diff < 604800000) return `${Math.floor(diff / 86400000)}天前`
  }

  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const h = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  const s = String(date.getSeconds()).padStart(2, '0')

  if (format === 'short') {
    return `${m}-${d} ${h}:${min}`
  }
  return `${y}-${m}-${d} ${h}:${min}:${s}`
}

/**
 * 格式化数字（支持 K/M/B 缩写）
 * @param num 数字
 * @param decimals 小数位数
 */
export function formatNumber(num: number | null | undefined, decimals = 0): string {
  if (num === null || num === undefined) return '0'
  if (num >= 1000000000) return (num / 1000000000).toFixed(decimals) + 'B'
  if (num >= 1000000) return (num / 1000000).toFixed(decimals) + 'M'
  if (num >= 1000) return (num / 1000).toFixed(decimals) + 'K'
  return num.toFixed(decimals)
}

/**
 * 格式化配额/余额
 * @param quota 配额数值
 */
export function formatQuota(quota: number | null | undefined): string {
  if (quota === null || quota === undefined) return '0'
  if (quota === -1) return '无限'
  if (quota >= 1000000) return (quota / 1000000).toFixed(1) + 'M'
  if (quota >= 1000) return (quota / 1000).toFixed(1) + 'K'
  return String(quota)
}

/**
 * 格式化余额（USD）
 * @param balance 余额数值
 */
export function formatBalance(balance: number | null | undefined): string {
  if (balance === null || balance === undefined) return '$0.00'
  return `$${balance.toFixed(2)}`
}

/**
 * 格式化百分比
 * @param value 数值
 * @param total 总数
 */
export function formatPercent(value: number, total: number): string {
  if (total === 0) return '0%'
  return `${((value / total) * 100).toFixed(1)}%`
}
