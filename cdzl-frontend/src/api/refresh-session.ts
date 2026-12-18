import axios from 'axios'

export interface RefreshedSession {
  accessToken: string
  refreshToken: string
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1'
let inFlight: Promise<RefreshedSession> | null = null

async function performRefresh(refreshToken: string): Promise<RefreshedSession> {
  const response = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken })
  const payload = response.data?.data ?? response.data
  const tokens = payload as Partial<RefreshedSession> | undefined
  if (!tokens?.accessToken || !tokens.refreshToken) throw new Error('refresh failed')

  localStorage.setItem('token', tokens.accessToken)
  localStorage.setItem('refreshToken', tokens.refreshToken)
  return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }
}

function refreshOnce(refreshToken: string): Promise<RefreshedSession> {
  if (inFlight) return inFlight

  const current = performRefresh(refreshToken)
  inFlight = current
  void current.finally(() => {
    if (inFlight === current) inFlight = null
  }).catch(() => {})
  return current
}

/** Shares refresh work across API clients and browser tabs where Web Locks is supported. */
export function refreshSessionToken(refreshToken: string): Promise<RefreshedSession> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (!locks) return refreshOnce(refreshToken)

  return locks.request('cdzl-refresh-token', async () => {
    const latestRefreshToken = localStorage.getItem('refreshToken')
    if (latestRefreshToken && latestRefreshToken !== refreshToken) {
      const latestAccessToken = localStorage.getItem('token')
      if (latestAccessToken) {
        return { accessToken: latestAccessToken, refreshToken: latestRefreshToken }
      }
    }
    return refreshOnce(latestRefreshToken || refreshToken)
  })
}
