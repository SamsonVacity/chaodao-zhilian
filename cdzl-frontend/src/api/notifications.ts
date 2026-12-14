/**
 * 个人通知 API — 铃铛「任务」页签的数据源
 *
 * 通知由后端 notifications 模块管理：任务事件（如原著拆解完成/失败）由
 * sidecar 回调落入，实时推送走 socket.io（见 NotificationBell.vue）。
 * 这里只负责 REST 部分：列表、未读数、已读、删除。
 */
import { get, post, del } from './request'

export interface NotificationItem {
  id: string
  category: string
  type: string
  level: 'info' | 'success' | 'warning' | 'error' | string
  title: string
  body: string | null
  link: string | null
  meta: Record<string, any> | null
  readAt: string | null
  createdAt: string
}

interface NotificationsBody {
  code: number
  message: string
  data: any
}

/** 我的通知列表（倒序） */
export async function fetchNotifications(opts: {
  page?: number
  pageSize?: number
  unreadOnly?: boolean
} = {}): Promise<{ items: NotificationItem[]; total: number }> {
  const res = (await get('/notifications', {
    page: opts.page ?? 1,
    pageSize: opts.pageSize ?? 30,
    unreadOnly: opts.unreadOnly ? 'true' : undefined,
  })) as unknown as NotificationsBody
  const payload = res?.data ?? {}
  return { items: payload.items ?? [], total: payload.total ?? 0 }
}

/** 未读通知数 */
export async function fetchUnreadCount(): Promise<number> {
  const res = (await get('/notifications/unread-count')) as unknown as NotificationsBody
  return Number(res?.data?.count ?? 0) || 0
}

/** 单条标记已读 */
export async function markRead(id: string): Promise<void> {
  await post(`/notifications/${id}/read`)
}

/** 全部标记已读 */
export async function markAllRead(): Promise<number> {
  const res = (await post('/notifications/read-all')) as unknown as NotificationsBody
  return Number(res?.data?.updated ?? 0) || 0
}

/** 删除一条 */
export async function removeNotification(id: string): Promise<void> {
  await del(`/notifications/${id}`)
}