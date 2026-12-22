import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import request from '@/api/request'

export type ThemeMode = 'dark' | 'light' | 'auto'

const PREF_KEY = 'theme'
/** 已经从服务端同步过的账号；换账号登录时要重新同步。 */
let syncedUser: string | null = null

const currentUserId = (): string => {
  try {
    return String(JSON.parse(localStorage.getItem('user') || '{}')?.id || '')
  } catch {
    return ''
  }
}

export const useThemeStore = defineStore('theme', () => {
  const mode = ref<ThemeMode>((localStorage.getItem(PREF_KEY) as ThemeMode) || 'dark')

  // 服务端保存失败不打断切换：本地值仍然生效，下次切换会重试。
  const pushToServer = () => {
    if (!localStorage.getItem('token')) return
    void request.put('/preferences', { key: PREF_KEY, value: mode.value })
      .catch(() => { /* 网络或权限问题：保留本地值 */ })
  }

  const setMode = (m: ThemeMode, options: { persist?: boolean } = {}) => {
    mode.value = m
    localStorage.setItem(PREF_KEY, m)
    applyTheme(m)
    if (options.persist !== false) pushToServer()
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

  /**
   * 登录后把服务端偏好同步到本地；服务端还没有这项偏好时，把本地值推上去，
   * 完成从「只存本地」到「云端同步」的迁移。失败时保持本地值，下次再试。
   */
  const syncFromServer = async () => {
    const userId = currentUserId()
    if (!userId || syncedUser === userId || !localStorage.getItem('token')) return
    try {
      const response: any = await request.get('/preferences')
      const data = response?.data ?? response
      const server = data?.preferences?.[PREF_KEY]
      syncedUser = userId
      if (typeof server === 'string' && server) {
        if (server !== mode.value) setMode(server as ThemeMode, { persist: false })
      } else {
        pushToServer()
      }
    } catch {
      syncedUser = null
    }
  }

  const isDark = computed(() => mode.value === 'dark' || (mode.value === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true))
  const isAnchor = computed(() => false)
  return { mode, isDark, isAnchor, setMode, setTheme: setMode, toggle, init, syncFromServer }
})
