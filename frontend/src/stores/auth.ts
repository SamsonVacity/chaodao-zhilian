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
      const res: any = await adminRequest.post('/admin/auth/login', { username, password })
      // adminRequest 响应拦截器已解包 response.data，res 就是后端返回的数据体
      // 后端返回格式: { accessToken, user, expiresIn }
      const accessToken = res?.accessToken
      const userData = res?.user
      
      if (!accessToken || !userData) {
        console.error('[AuthStore] 登录响应格式异常:', res)
        return false
      }
      
      token.value = accessToken
      refreshToken.value = res.refreshToken || null
      user.value = userData
      
      localStorage.setItem('token', accessToken)
      if (res.refreshToken) localStorage.setItem('refreshToken', res.refreshToken)
      localStorage.setItem('user', JSON.stringify(userData))
      
      return true
    } catch (error) {
      console.error('[AuthStore] 登录失败:', error)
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
      const res: any = await adminRequest.get('/admin/auth/profile')
      // 响应拦截器已解包，res 就是用户数据
      user.value = res?.data || res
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
