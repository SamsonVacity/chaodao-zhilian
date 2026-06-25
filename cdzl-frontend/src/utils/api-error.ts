/**
 * 后端错误消息翻译与解析工具
 */
import { ElMessage } from 'element-plus'

const MSG_MAP: Record<string, string> = {
  'Invalid credentials': '用户名或密码错误',
  'User not found': '用户不存在',
  'Token expired': '登录已过期，请重新登录',
  'Token invalid': '无效的认证令牌',
  'Access denied': '没有权限执行此操作',
  'Validation failed': '数据验证失败，请检查输入',
  'Resource not found': '请求的资源不存在',
  'Duplicate entry': '数据已存在，请勿重复提交',
  'Rate limit exceeded': '请求过于频繁，请稍后重试',
  'Internal server error': '服务器内部错误，请稍后重试',
}

/**
 * 将后端返回的英文错误消息翻译为中文
 */
export function translateBackendMessage(message?: string): string | null {
  if (!message) return null
  for (const [key, value] of Object.entries(MSG_MAP)) {
    if (message.toLowerCase().includes(key.toLowerCase())) {
      return value
    }
  }
  return null
}

/**
 * 从各类错误对象中提取友好的错误消息字符串
 * 支持 AxiosError、普通 Error、字符串等
 */
export function parseApiError(err: unknown): string | null {
  if (!err) return null
  if (typeof err === 'string') return err
  const e = err as Record<string, unknown>
  const axiosData = e?.response as Record<string, unknown> | undefined
  const data = axiosData?.data as Record<string, unknown> | undefined
  const backendMsg = (data?.message as string) || (data?.error as string)
  if (backendMsg) {
    const translated = translateBackendMessage(backendMsg)
    if (translated) return translated
    return backendMsg
  }
  const msg = e?.message as string | undefined
  if (msg) return msg
  return null
}

/**
 * 统一的 API 错误处理：显示 ElMessage 错误提示
 */
export function handleApiError(error: unknown, defaultMsg = '操作失败'): void {
  const msg = parseApiError(error) || defaultMsg
  ElMessage.error(msg)
}
