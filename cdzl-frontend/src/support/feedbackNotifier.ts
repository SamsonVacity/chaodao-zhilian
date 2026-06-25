/**
 * 全局反馈通知器 - 将错误/警告统一路由到 UI 反馈层
 */
import type { AxiosError } from 'axios'

type FeedbackHandler = (summary: string, error?: AxiosError) => void

let handler: FeedbackHandler | null = null

/** 注册全局反馈处理函数（如 Element Plus 的 ElNotification） */
export function registerFeedbackHandler(fn: FeedbackHandler): void {
  handler = fn
}

/** 触发 Axios 错误反馈事件 */
export function emitAxiosFeedbackIncident(summary: string, error?: AxiosError): void {
  if (handler) {
    handler(summary, error)
  } else {
    console.warn(`[Feedback] ${summary}`, error)
  }
}
