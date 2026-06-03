import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

export type ThemeMode = 'dark' | 'light'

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
    document.documentElement.setAttribute('data-theme', m)
  }

  const init = () => {
    applyTheme(mode.value)
  }

  return { mode, setMode, toggle, init }
})
