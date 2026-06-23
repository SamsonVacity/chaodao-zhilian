/**
 * 工作台右栏 Tab 元数据
 * 原版 PlotPilot 4.6.0 移植 — 简化版（保留核心分组逻辑）
 */

export interface TabMeta {
  name: string
  label: string
  icon: string
  group: 'writing' | 'reference'
}

export const WRITING_TABS: TabMeta[] = [
  { name: 'narrative-brief', label: '叙事简报', icon: 'DocumentText', group: 'writing' },
  { name: 'context', label: '当前语境', icon: 'Eye', group: 'writing' },
  { name: 'foreshadow', label: '伏笔账本', icon: 'GitBranch', group: 'writing' },
  { name: 'story-evolution', label: '故事演进', icon: 'TrendingUp', group: 'writing' },
]

export const REFERENCE_TABS: TabMeta[] = [
  { name: 'bible', label: '作品设定', icon: 'Book', group: 'reference' },
  { name: 'worldbuilding', label: '世界观', icon: 'Globe', group: 'reference' },
  { name: 'knowledge', label: '知识库', icon: 'Library', group: 'reference' },
  { name: 'sandbox', label: '角色档案', icon: 'People', group: 'reference' },
  { name: 'props', label: '手稿道具', icon: 'Cube', group: 'reference' },
]

export const ALL_TABS: TabMeta[] = [...WRITING_TABS, ...REFERENCE_TABS]

const TAB_MAP = new Map<string, TabMeta>()
ALL_TABS.forEach(t => TAB_MAP.set(t.name, t))

export function resolveTabMeta(name: string): TabMeta | undefined {
  return TAB_MAP.get(name)
}

export function tabGroup(name: string): 'writing' | 'reference' {
  return TAB_MAP.get(name)?.group || 'writing'
}
