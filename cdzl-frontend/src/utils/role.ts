/**
 * 角色相关工具函数
 * 消除各页面重复定义的 roleLabels, getRoleColor 等函数
 */

/** 角色显示名称映射 */
export const roleLabels: Record<string, string> = {
  admin: '管理员',
  maintainer: '维护者',
  editor: '编辑者',
  senior: '高级用户',
  user: '普通用户',
  guest: '访客',
  vip: 'VIP',
}

/** 角色颜色映射 */
export const roleColors: Record<string, string> = {
  admin: '#818CF8',
  maintainer: '#F472B6',
  editor: '#FBBF24',
  senior: '#34D399',
  user: '#60A5FA',
  guest: '#94A3B8',
  vip: '#F59E0B',
}

/** 角色背景色映射 */
export const roleBgColors: Record<string, string> = {
  admin: 'rgba(99,102,241,0.12)',
  maintainer: 'rgba(236,72,153,0.12)',
  editor: 'rgba(245,158,11,0.12)',
  senior: 'rgba(16,185,129,0.12)',
  user: 'rgba(59,130,246,0.12)',
  guest: 'rgba(148,163,184,0.12)',
  vip: 'rgba(245,158,11,0.12)',
}

/**
 * 获取角色显示名称
 * @param role 角色标识
 */
export function getRoleLabel(role: string | null | undefined): string {
  if (!role) return '未知'
  return roleLabels[role] || role
}

/**
 * 获取角色颜色
 * @param role 角色标识
 */
export function getRoleColor(role: string | null | undefined): string {
  if (!role) return '#94A3B8'
  return roleColors[role] || '#94A3B8'
}

/**
 * 获取角色背景色
 * @param role 角色标识
 */
export function getRoleBgColor(role: string | null | undefined): string {
  if (!role) return 'rgba(148,163,184,0.12)'
  return roleBgColors[role] || 'rgba(148,163,184,0.12)'
}
