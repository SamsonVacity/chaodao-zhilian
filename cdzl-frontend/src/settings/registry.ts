export const DEFAULT_SETTINGS_SECTION_ID = 'appearance'
const sections = [
  { id: 'appearance', label: '外观', description: '调整主题和界面字号', component: () => import('@/components/settings/sections/ThemeAppearanceSection.vue') },
]
export function getAppSettingsSections() { return sections }
export function isRegisteredSettingsSectionId(id: string) { return sections.some(section => section.id === id) }
