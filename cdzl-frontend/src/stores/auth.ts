/**
 * 认证状态管理
 * 管理用户登录态、Token、用户信息的持久化
 * 提供登录/注册/登出/获取用户信息等方法
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { register as apiRegister, type RegisterParams, type UserProfile } from '@/api/auth'
import adminRequest from '@/api/admin'

export const useAuthStore = defineStore('auth', () => {
  // 初始化时从 localStorage 恢复用户信息
  const savedUser = localStorage.getItem('user')
  let initialUser: UserProfile | null = null
  if (savedUser) {
    try {
      initialUser = JSON.parse(savedUser)
    } catch {
      // ignore
    }
  }

  const user = ref<UserProfile | null>(initialUser)
  const token = ref<string | null>(localStorage.getItem('token'))
  const refreshToken = ref<string | null>(localStorage.getItem('refreshToken'))

  const isLoggedIn = computed(() => !!token.value && !!user.value)

  const login = async (username: string, password: string): Promise<boolean> => {
    try {
      const res: any = await adminRequest.post('/auth/login', { username, password })
      // adminRequest 响应拦截器解包了一层 response.data
      // 后端返回格式: { code, message, data: { accessToken, user, refreshToken }, timestamp }
      const inner = res?.data || res
      const accessToken = inner?.accessToken
      const userData = inner?.user
      
      if (!accessToken || !userData) {
        console.error('[AuthStore] 登录响应格式异常:', res)
        return false
      }
      
      token.value = accessToken
      refreshToken.value = inner.refreshToken || null
      user.value = userData
      
      localStorage.setItem('token', accessToken)
      if (inner.refreshToken) localStorage.setItem('refreshToken', inner.refreshToken)
      localStorage.setItem('user', JSON.stringify(userData))
      
      return true
    } catch (error) {
      console.error('[AuthStore] 登录失败:', error)
      return false
    }
  }

  const register = async (username: string, email: string, password: string, inviteCode: string): Promise<boolean> => {
    try {
      const params: RegisterParams = { username, password, inviteCode }
      if (email) params.email = email
      await apiRegister(params)
      return true
    } catch (error) {
      console.error('Register failed:', error)
      return false
    }
  }

  const fetchProfile = async () => {
    try {
      const res: any = await adminRequest.get('/auth/profile', { silentError: true } as any)
      // adminRequest 响应拦截器已解包 response.data，res 就是后端返回的数据体
      // 后端可能返回 { data: {...} } 或直接返回用户对象
      const profileData = res?.data || res
      if (profileData && typeof profileData === 'object' && profileData.id) {
        user.value = profileData
        localStorage.setItem('user', JSON.stringify(profileData))
      }
    } catch (error) {
      // 静默失败：登录时已存储 user 数据，fetchProfile 只是刷新补充字段
      // 网络异常或后端暂不可用时不影响页面展示
      console.warn('[AuthStore] Fetch profile failed, using cached user data:', error)
    }
  }

  const logout = () => {
    user.value = null
    token.value = null
    refreshToken.value = null
    localStorage.removeItem('token')
    localStorage.removeItem('refreshToken')
    localStorage.removeItem('user')
  }

  const init = () => {
    const savedToken = localStorage.getItem('token')
    const savedRefreshToken = localStorage.getItem('refreshToken')
    const savedUser = localStorage.getItem('user')
    
    if (savedToken) {
      token.value = savedToken
      refreshToken.value = savedRefreshToken
    }
    
    if (savedUser) {
      try {
        user.value = JSON.parse(savedUser)
      } catch {
        // ignore
      }
    }
  }

  return {
    user,
    token,
    refreshToken,
    isLoggedIn,
    isAuthenticated: isLoggedIn,  // 别名，兼容旧用法
    login,
    register,
    fetchProfile,
    logout,
    init
  }
})
