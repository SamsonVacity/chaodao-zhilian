/**
 * 后端错误消息翻译工具
 */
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
