/**
 * 工作台跨组件叙事/章节同步事件
 * 原版 PlotPilot 4.6.0 移植
 */
export const WORKBENCH_CHAPTER_DESK_CHANGE_EVENT =
  'plotpilot:workbench:chapter-desk-change' as const

export const WORKBENCH_GENERATION_PREFS_UPDATED_EVENT =
  'plotpilot:workbench:generation-prefs-updated' as const

export const WORKBENCH_SETTINGS_PANEL_NAMES = [
  'bible',
  'worldbuilding',
  'knowledge',
  'props',
  'story-evolution',
  'sandbox',
  'foreshadow',
] as const

export type WorkbenchSettingsPanelName = (typeof WORKBENCH_SETTINGS_PANEL_NAMES)[number]

export const WORKBENCH_OPEN_SETTINGS_PANEL_EVENT =
  'plotpilot:workbench:open-settings-panel' as const

export function isWorkbenchSettingsPanelName(
  v: string,
): v is WorkbenchSettingsPanelName {
  return (WORKBENCH_SETTINGS_PANEL_NAMES as readonly string[]).includes(v)
}
