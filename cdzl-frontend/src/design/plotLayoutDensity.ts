/**
 * PlotPilot 布局密度常量
 * 基准设计稿宽度 1440px
 */

/** 工作台三栏分割比例 */
export const WORKBENCH_SPLIT = {
  leftDefault: 0.18,    // 章节列表
  centerDefault: 0.60,  // 主编辑区
  rightDefault: 0.22,   // 设置面板
  leftMin: 0.12,
  leftMax: 0.30,
  centerMin: 0.40,
  rightMin: 0.12,
  rightCollapsed: 32 / 1440,  // 折叠后宽度
} as const

/** Naive UI 形体基准 */
export const NAIVE_DENSITY_BASE = {
  borderRadius: 6,
  borderRadiusSmall: 4,
  cardBorderRadius: 8,
  fontSize: 14,
  fontSizeMedium: 16,
  lineHeight: 1.6,
  heightMedium: 34,
  cardPaddingMedium: '16px 20px',
  scrollbarWidth: 6,
  inputPaddingMedium: '0 12px',
  tagBorderRadius: 6,
} as const

/**
 * 按字号档位缩放像素
 */
export function scaledUiPx(base: number, _preset: string = 'medium'): string {
  return `${base}px`
}

/** 工作台视觉 Token */
export const PLOT_TOKEN = {
  topBarHeight: 52,
  sidebarWidth: 280,
  sidebarCollapsedWidth: 56,
  chapterHeaderHeight: 48,
  spaceXs: 4,
  spaceSm: 8,
  spaceMd: 16,
  spaceLg: 24,
  spaceXl: 32,
} as const
