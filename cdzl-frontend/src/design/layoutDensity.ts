/**
 * 工作台与全局 UI 密度常量
 * 从原版 PlotPilot 4.6.0 移植
 */
export const WORKBENCH_SPLIT = {
  /** 左栏：章节列表 / 叙事树 */
  sidebarDefault: 0.165,
  sidebarMin: 0.12,
  sidebarMax: 0.28,
  /** 中栏：主编辑区所占「中+右」区域的比例 */
  mainDefault: 0.615,
  mainMin: 0.42,
  mainMax: 0.78,
} as const

export const NAIVE_DENSITY_BASE = {
  borderRadius: 9,
  borderRadiusSmall: 7,
  fontSize: 13,
  fontSizeMedium: 14,
  lineHeight: '1.5',
  heightMedium: 32,
  cardBorderRadius: 12,
  cardPaddingMedium: 14,
  scrollbarWidth: 6,
} as const
