import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { storageKeys } from '@/config/storageKeys'
import { readStorageString, writeStorageString } from '@/utils/storage'

export type ThemeMode = 'light' | 'dark' | 'anchor' | 'cosmic'

function getStoredTheme(): ThemeMode {
  const stored = readStorageString(storageKeys.themeMode)
  if (stored === 'light' || stored === 'dark' || stored === 'anchor' || stored === 'cosmic') return stored
  // 默认使用超导智联宇宙紫（星辉）主题，与主站配色一致
  return 'cosmic'
}

export const useThemeStore = defineStore('theme', () => {
  const mode = ref<ThemeMode>(getStoredTheme())

  /** 星辉（超导智联）主题也是暗色基底 */
  const isDark = computed(() => {
    return mode.value === 'dark' || mode.value === 'anchor' || mode.value === 'cosmic'
  })

  /** 是否为黑金（主播限定色）模式 */
  const isAnchor = computed(() => mode.value === 'anchor')

  /** 是否为星辉（超导智联宇宙紫）模式 */
  const isCosmic = computed(() => mode.value === 'cosmic')

  /** 实际生效的主题名，供 naive-ui / CSS 使用 */
  const effectiveTheme = computed<'light' | 'dark'>(() =>
    isDark.value ? 'dark' : 'light'
  )

  function setTheme(newMode: ThemeMode) {
    mode.value = newMode
    writeStorageString(storageKeys.themeMode, newMode)
  }

  function applyThemeToDOM() {
    const root = document.documentElement
    if (isDark.value) {
      root.classList.add('dark')
      root.setAttribute('data-theme',
        isAnchor.value ? 'anchor' : isCosmic.value ? 'cosmic' : 'dark')
    } else {
      root.classList.remove('dark')
      root.setAttribute('data-theme', 'light')
    }
  }

  // 监听 isDark + mode，覆盖所有变化路径
  watch([isDark, mode], applyThemeToDOM, { immediate: true })

  return { mode, isDark, isAnchor, isCosmic, effectiveTheme, setTheme }
})
