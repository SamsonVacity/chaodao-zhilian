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
  const user = ref<UserProfile | null>(null)
  const token = ref<string | null>(localStorage.getItem('token'))
  const refreshToken = ref<string | null>(localStorage.getItem('refreshToken'))

  const isLoggedIn = computed(() => !!token.value && !!user.value)

  const login = async (username: string, password: string): Promise<boolean> => {
    try {
      const response = await adminRequest.post('/admin/auth/login', { username, password }) as any
      console.log('[AuthStore] login response:', JSON.stringify(response))
      const data = response.data || response
      console.log('[AuthStore] login data:', JSON.stringify(data))
      
      token.value = data.accessToken
      refreshToken.value = data.refreshToken
      user.value = data.user
      
      localStorage.setItem('token', data.accessToken)
      localStorage.setItem('refreshToken', data.refreshToken)
      localStorage.setItem('user', JSON.stringify(data.user))
      
      console.log('[AuthStore] token set:', token.value)
      console.log('[AuthStore] user set:', JSON.stringify(user.value))
      
      return true
    } catch (error) {
      console.error('Login failed:', error)
      return false
    }
  }

  const register = async (username: string, email: string, password: string): Promise<boolean> => {
    try {
      const params: RegisterParams = { username, email, password }
      await apiRegister(params)
      return true
    } catch (error) {
      console.error('Register failed:', error)
      return false
    }
  }

  const fetchProfile = async () => {
    try {
      const response = await adminRequest.get('/admin/auth/profile') as any
      user.value = response.data || response
      localStorage.setItem('user', JSON.stringify(user.value))
    } catch (error) {
      console.error('Fetch profile failed:', error)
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
    login,
    register,
    fetchProfile,
    logout,
    init
  }
})
