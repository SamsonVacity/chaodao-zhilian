/**
 * 认证状态管理
 * 管理用户登录态、Token、用户信息的持久化
 * 提供登录/注册/登出/获取用户信息等方法
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import axios from 'axios'
import { register as apiRegister, type RegisterParams, type UserProfile } from '@/api/auth'
import adminRequest from '@/api/admin'

/** 登录第一步的结果：要么成功，要么要求继续两步验证 */
export interface LoginOutcome {
  ok: boolean
  mfaRequired?: boolean
  mfaToken?: string
}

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

  /**
   * 从 JWT 里解出 exp（秒级 Unix 时间戳）。纯本地计算，不发请求。
   * 解析失败（非标准 JWT / 没有 exp 字段）返回 null —— 调用方按
   * 「无法判断」处理并保守放行，避免后端换了令牌格式把全员误杀下线。
   */
  const getTokenExp = (jwt: string | null | undefined): number | null => {
    if (!jwt) return null
    const parts = jwt.split('.')
    if (parts.length !== 3) return null
    try {
      // JWT payload 是 base64url：把 -/_ 换回标准 base64 字符并补齐 padding
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
      const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : ''
      const payload = JSON.parse(atob(b64 + pad))
      return typeof payload.exp === 'number' ? payload.exp : null
    } catch {
      return null
    }
  }

  /** exp 是否还没过期（留 30s 时钟偏移余量）。
   *  连 JWT 三段式格式都不是的串必然无效（真伪由后端 401 兜底）；
   *  但「标准格式却解不出 exp」按有效处理 —— 那是后端令牌格式变更的
   *  合理形态，宁可放行也不能把全员误杀下线。 */
  const isJwtUsable = (jwt: string | null | undefined): boolean => {
    if (!jwt) return false
    if (jwt.split('.').length !== 3) return false
    const exp = getTokenExp(jwt)
    return exp === null || exp * 1000 > Date.now() - 30_000
  }

  /**
   * 登录态判断 —— 判据是「会话是否真的还能继续」，而不是「localStorage 里有没有存过」。
   *
   * 以前这里只看 token/user 是否存在，令牌过期后右上角照样显示已登录，
   * 要等某次请求 401 才被纠正。现在分三层：
   *   1. accessToken 有效                 → 正常登录态；
   *   2. accessToken 过期但 refreshToken 有效（30 天滑动会话）→ 仍算登录，
   *      下一次请求或进站校验会静默换新 token，用户无感；
   *   3. 两个令牌都失效/不存在             → 未登录，UI 如实展示。
   * 判据 2 很重要：路由守卫也用这个 computed，若把「accessToken 过期」直接判为
   * 未登录，守卫会把本可静默续期的用户误踢到登录页，滑动会话就名存实亡了。
   */
  const isLoggedIn = computed(() => {
    if (!user.value) return false
    if (isJwtUsable(token.value)) return true
    return isJwtUsable(refreshToken.value)
  })

  /** 把后端返回的会话写进 store 与 localStorage */
  const applySession = (inner: any): boolean => {
    const accessToken = inner?.accessToken
    const userData = inner?.user
    if (!accessToken || !userData) return false

    token.value = accessToken
    refreshToken.value = inner.refreshToken || null
    user.value = userData

    localStorage.setItem('token', accessToken)
    if (inner.refreshToken) localStorage.setItem('refreshToken', inner.refreshToken)
    localStorage.setItem('user', JSON.stringify(userData))
    return true
  }

  /**
   * 登录第一步。
   * 【两步验证 2026-11-29】开了 MFA 的账号，这一步只拿到 5 分钟临时票据，
   * 必须再调 verifyMfa 才算真正登录完成。
   */
  const login = async (username: string, password: string): Promise<LoginOutcome> => {
    try {
      const res: any = await adminRequest.post('/auth/login', { username, password })
      // adminRequest 响应拦截器解包了一层 response.data
      // 后端返回格式: { code, message, data: { accessToken, user, refreshToken }, timestamp }
      const inner = res?.data || res
      if (inner?.mfaRequired) {
        return { ok: false, mfaRequired: true, mfaToken: inner.mfaToken }
      }
      const ok = applySession(inner)
      if (!ok) console.error('[AuthStore] 登录响应格式异常:', res)
      return { ok }
    } catch (error) {
      console.error('[AuthStore] 登录失败:', error)
      return { ok: false }
    }
  }

  /**
   * 登录第二步：临时票据 + 动态码/备用码 → 正式会话。
   * 这里刻意用裸 axios：项目里的拦截器遇到 401 会清登录态并跳转，
   * 但「动态码输错」只是普通失败，不能把用户踢回登录页。
   */
  const verifyMfa = async (mfaToken: string, code: string): Promise<boolean> => {
    try {
      const res = await axios.post('/api/v1/auth/mfa/verify', { mfaToken, code })
      return applySession((res?.data as any)?.data)
    } catch (error) {
      console.error('[AuthStore] 两步验证失败:', error)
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
    verifyMfa,
    register,
    fetchProfile,
    logout,
    init
  }
})
