/**
 * 统一错误处理工具
 * 解析后端返回的错误信息，提供用户友好的提示
 */
import { ElMessage } from 'element-plus'

/** 后端错误响应格式 */
interface ApiError {
  response?: {
    status?: number
    data?: {
      message?: string
      error?: string | { message?: string }
      detail?: string
    }
  }
  message?: string
}

/** 用户友好错误消息映射 */
const friendlyMessages: Record<string, string> = {
  'Network Error': '网络连接失败，请检查网络',
  'timeout': '请求超时，请稍后重试',
  'Request failed with status code 401': '登录已过期，请重新登录',
  'Request failed with status code 403': '没有权限执行此操作',
  'Request failed with status code 404': '请求的资源不存在',
  'Request failed with status code 500': '服务器内部错误，请稍后重试',
  'Request failed with status code 502': '服务暂时不可用，请稍后重试',
  'Request failed with status code 503': '服务维护中，请稍后重试',
}

/** 后端英文消息 → 中文翻译 */
const backendTranslations: Record<string, string> = {
  'Connection successful': '连接测试成功',
  'Connection failed': '连接失败',
  'Authentication failed': '认证失败',
  'Host not found': '主机不存在',
  'Connection refused': '连接被拒绝',
  'Connection timed out': '连接超时',
  'No route to host': '无法到达主机',
  'Network is unreachable': '网络不可达',
  'Connection reset by peer': '连接被重置',
  'Broken pipe': '管道已断开',
  'No such file or directory': '文件或目录不存在',
  'Permission denied': '权限不足',
  'Operation not permitted': '操作不允许',
  'Key not found': '密钥未找到',
  'Invalid private key': '私钥无效',
  'Key authentication failed': '密钥认证失败',
  'Authentication Fails': '认证失败',
  'is invalid': '无效',
  'Your api key': '您的 API Key',
  'Missing valid authorization header': '缺少有效的授权头',
  'No authorization header': '缺少授权头',
  'invalid authorization header': '授权头格式无效',
}

/**
 * 翻译后端英文消息为中文
 * @param msg 后端返回的消息
 * @returns 翻译后的中文消息，若无匹配则原样返回
 */
export function translateBackendMessage(msg: string): string {
  if (!msg) return msg
  if (backendTranslations[msg]) return backendTranslations[msg]
  // 模糊匹配：包含关键词
  for (const [en, zh] of Object.entries(backendTranslations)) {
    if (msg.includes(en)) return zh
  }
  // 已经是中文则不处理
  if (/[\u4e00-\u9fa5]/.test(msg)) return msg
  // 纯英文消息且无匹配，包装为中文提示
  return `操作失败: ${msg}`
}

/**
 * 解析后端错误信息
 * 兼容 { message }, { error: { message } }, { error: string }, { detail } 等格式
 * @param error 错误对象
 * @returns 用户友好的错误消息
 */
export function parseApiError(error: any): string {
  const respData = error?.response?.data
  if (respData) {
    // 后端返回 { message: "..." }
    if (respData.message) return translateBackendMessage(respData.message)
    // 后端返回 { error: { message: "..." } }
    if (respData.error?.message) return translateBackendMessage(respData.error.message)
    // 后端返回 { error: "..." } (字符串)
    if (typeof respData.error === 'string') return translateBackendMessage(respData.error)
    // 后端返回 { detail: "..." }
    if (respData.detail) return translateBackendMessage(respData.detail)
    // 尝试 JSON 字符串解析
    if (typeof respData === 'string') {
      try {
        const parsed = JSON.parse(respData)
        if (parsed?.error?.message) return translateBackendMessage(parsed.error.message)
        if (parsed?.message) return translateBackendMessage(parsed.message)
      } catch {}
      return translateBackendMessage(respData)
    }
  }

  // axios 错误信息
  const axiosMessage = error?.message || '请求失败'
  return friendlyMessages[axiosMessage] || translateBackendMessage(axiosMessage)
}

/**
 * 统一错误处理
 * @param error 错误对象
 * @param customMessage 自定义错误消息（可选）
 * @param silent 是否静默处理（不弹出消息）
 */
export function handleApiError(
  error: any, 
  customMessage?: string, 
  silent = false
): string {
  const message = customMessage || parseApiError(error)
  
  if (!silent) {
    ElMessage.error(message)
  }
  
  // 401 自动跳转登录
  if (error?.response?.status === 401) {
    setTimeout(() => {
      import('@/router').then(({ default: router }) => router.push('/login'))
    }, 500)
  }
  
  return message
}

/**
 * 安全的异步操作包装器
 * 自动处理错误，返回 [data, error] 元组
 */
export async function safeAsync<T>(
  promise: Promise<T>,
  silent = false
): Promise<[T | null, Error | null]> {
  try {
    const data = await promise
    return [data, null]
  } catch (error: any) {
    if (!silent) {
      handleApiError(error)
    }
    return [null, error]
  }
}
