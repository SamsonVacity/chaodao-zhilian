import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export type ThemeMode = 'dark' | 'light' | 'auto'

export const useThemeStore = defineStore('theme', () => {
  const mode = ref<ThemeMode>((localStorage.getItem('theme') as ThemeMode) || 'dark')

  const setMode = (m: ThemeMode) => {
    mode.value = m
    localStorage.setItem('theme', m)
    applyTheme(m)
  }

  const toggle = () => {
    setMode(mode.value === 'dark' ? 'light' : 'dark')
  }

  const applyTheme = (m: ThemeMode) => {
    const resolved = m === 'auto' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : m
    document.documentElement.setAttribute('data-theme', resolved)
  }

  const init = () => {
    applyTheme(mode.value)
  }

  const isDark = computed(() => mode.value === 'dark' || (mode.value === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true))
  const isAnchor = computed(() => false)
  return { mode, isDark, isAnchor, setMode, setTheme: setMode, toggle, init }
})
