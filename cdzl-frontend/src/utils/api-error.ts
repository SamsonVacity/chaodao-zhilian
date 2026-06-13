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
      error?: string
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

/**
 * 解析后端错误信息
 * @param error 错误对象
 * @returns 用户友好的错误消息
 */
export function parseApiError(error: any): string {
  // 优先使用后端返回的错误信息
  const backendMessage = error?.response?.data?.message 
    || error?.response?.data?.error 
    || error?.response?.data?.detail

  if (backendMessage) {
    // 检查是否有友好映射
    return friendlyMessages[backendMessage] || backendMessage
  }

  // 使用 axios 错误信息
  const axiosMessage = error?.message || '请求失败'
  return friendlyMessages[axiosMessage] || axiosMessage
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
      window.location.href = '/login'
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
