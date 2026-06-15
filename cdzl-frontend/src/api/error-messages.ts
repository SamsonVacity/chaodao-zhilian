/**
 * 公共错误消息映射
 * request.ts 和 admin.ts 共用
 */
import { translateBackendMessage } from '@/utils/api-error'

/** 用户友好错误消息映射 */
export const friendlyMessages: Record<string, string> = {
  'Network Error': '网络连接失败，请检查网络',
  'timeout': '请求超时，请稍后重试',
  'Request failed with status code 401': '登录已过期，请重新登录',
  'Request failed with status code 403': '没有权限执行此操作',
  'Request failed with status code 404': '请求的资源不存在',
  'Request failed with status code 409': '数据冲突，请刷新后重试',
  'Request failed with status code 422': '请求参数有误，请检查输入',
  'Request failed with status code 429': '请求过于频繁，请稍后重试',
  'Request failed with status code 500': '服务器内部错误，请稍后重试',
  'Request failed with status code 502': '服务暂时不可用，请稍后重试',
  'Request failed with status code 503': '服务维护中，请稍后重试',
  'Request failed with status code 504': '服务响应超时，请稍后重试',
}

/**
 * 从错误响应中提取用户友好的错误消息
 */
export function getFriendlyMessage(error: any): string {
  const rawMessage = error.response?.data?.message || error.message || '请求失败'
  const respData = error.response?.data as any
  const backendMessage = respData?.error?.message || respData?.message
  return translateBackendMessage(backendMessage) || friendlyMessages[rawMessage] || rawMessage
}
