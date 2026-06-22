/**
 * PlotPilot 主题状态管理
 * 暗色星空主题（与首页星辰宇宙风格统一）
 */
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

const STORAGE_KEY = 'plotpilot-theme-mode'

export type PlotThemeMode = 'dark'

export const usePlotThemeStore = defineStore('plotTheme', () => {
  const mode = ref<PlotThemeMode>(
    (localStorage.getItem(STORAGE_KEY) as PlotThemeMode) || 'dark'
  )

  const isDark = ref(true)

  function setTheme(m: PlotThemeMode) {
    mode.value = m
    localStorage.setItem(STORAGE_KEY, m)
  }

  watch(mode, (m) => {
    document.documentElement.setAttribute('data-plot-theme', m)
    isDark.value = m === 'dark'
  }, { immediate: true })

  return { mode, isDark, setTheme }
})
