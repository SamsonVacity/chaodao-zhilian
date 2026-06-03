/**
 * 应用全局状态
 * 管理主题（明/暗）的切换和持久化
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { ThemeMode } from '@/types'

export const useAppStore = defineStore('app', () => {
  // 主题
  const theme = ref<ThemeMode>('light')

  const setTheme = (newTheme: ThemeMode) => {
    theme.value = newTheme
    document.documentElement.setAttribute('data-theme', newTheme)
    localStorage.setItem('theme', newTheme)
  }

  const toggleTheme = () => {
    setTheme(theme.value === 'light' ? 'dark' : 'light')
  }

  // 初始化
  const init = () => {
    const savedTheme = localStorage.getItem('theme') as ThemeMode | null
    if (savedTheme) {
      theme.value = savedTheme
      document.documentElement.setAttribute('data-theme', savedTheme)
    }
  }

  return {
    theme,
    setTheme,
    toggleTheme,
    init
  }
})
