<!--
  通知铃铛 — 「信差」（挂 App.vue，仅在首页 / 显示）

  只报与用户自己的活儿有关的事件：原著拆解完成/失败/中断等后台任务动态。
  每条带深链，点击直达事发地（如 /drama/abc?tab=source）；
  实时推送走 socket.io（后端按用户房间投递），到达即弹 toast。

  未登录不显示 —— 这里只装用户自己的事，没有登录就没有可说的。
-->
<template>
  <div v-if="authStore.isLoggedIn" class="notification-bell">
    <el-popover
      placement="bottom-end"
      :width="380"
      trigger="click"
      :visible="popVisible"
      :popper-class="popClass"
      @update:visible="onVisibleChange"
    >
      <template #reference>
        <el-badge :value="taskUnread" :hidden="taskUnread === 0" :max="99">
          <el-button :icon="Bell" circle class="bell-btn" />
        </el-badge>
      </template>

      <div class="notification-panel">
        <div class="panel-header">
          <div class="panel-title">
            <span class="title-text">任务动态</span>
            <span v-if="taskUnread > 0" class="unread-badge">{{ taskUnread }} 条未读</span>
          </div>
          <el-button
            v-if="taskUnread > 0"
            link
            type="primary"
            size="small"
            class="mark-all-btn"
            @click="markAllTasksRead"
          >
            全部已读
          </el-button>
        </div>

        <div class="notify-list">
          <div v-if="syncFailed" role="alert">
            通知同步失败，当前内容可能不是最新的。
            <el-button link type="primary" @click="fetchTasks">重新同步</el-button>
          </div>
          <div v-if="!syncFailed && tasks.length === 0" class="empty-state">
            <el-icon :size="32"><Bell /></el-icon>
            <div class="empty-text">暂无任务动态</div>
          </div>
          <template v-else>
            <div
              v-for="item in tasks"
              :key="item.id"
              class="notify-item"
              :class="{ unread: !item.readAt }"
              @click="openTask(item)"
            >
              <span class="level-dot" :class="item.level"></span>
              <div class="item-main">
                <div class="item-title">{{ item.title }}</div>
                <div v-if="item.body" class="item-preview">{{ item.body }}</div>
                <div class="item-footer">
                  <span class="item-time">{{ formatTime(item.createdAt) }}</span>
                  <span v-if="item.link" class="read-more">去看看 →</span>
                </div>
              </div>
              <button class="del-btn" title="删除这条" @click.stop="removeTask(item)">✕</button>
            </div>
          </template>
        </div>
      </div>
    </el-popover>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElNotification } from 'element-plus'
import { Bell } from '@element-plus/icons-vue'
import type { Socket } from 'socket.io-client'
import { useAuthStore } from '@/stores/auth'
import { wsManager } from '@/utils/websocket'
import {
  fetchNotifications,
  fetchUnreadCount,
  markRead,
  markAllRead,
  removeNotification,
  type NotificationItem,
} from '@/api/notifications'

const props = defineProps<{ theme?: 'dark' | 'light' }>()
const popClass = computed(() =>
  props.theme === 'light' ? 'notification-popover notification-popover-light' : 'notification-popover'
)

const router = useRouter()
const authStore = useAuthStore()

// ── 状态 ──
const popVisible = ref(false)
const tasks = ref<NotificationItem[]>([])
const taskUnread = ref(0)
const syncFailed = ref(false)
const owner = computed(() => authStore.isLoggedIn ? authStore.user?.id : undefined)
let session = 0
let revision = 0

// ── 任务 ──
async function fetchTasks() {
  if (!owner.value) return
  const request = ++revision
  try {
    const [{ items }, count] = await Promise.all([
      fetchNotifications({ pageSize: 30 }), fetchUnreadCount(),
    ])
    if (request !== revision) return
    tasks.value = items
    taskUnread.value = count
    syncFailed.value = false
  } catch {
    if (request === revision) syncFailed.value = true
  }
}

async function openTask(item: NotificationItem) {
  const active = session
  if (!item.readAt) {
    revision++
    item.readAt = new Date().toISOString()
    taskUnread.value = Math.max(0, taskUnread.value - 1)
    markRead(item.id).catch(() => { if (active === session) void fetchTasks() })
  }
  popVisible.value = false
  if (item.link) router.push(item.link)
}

async function removeTask(item: NotificationItem) {
  const active = session
  try {
    await removeNotification(item.id)
    if (active !== session) return
    revision++
    tasks.value = tasks.value.filter((t) => t.id !== item.id)
    void fetchTasks()
  } catch {
    if (active === session) ElMessage.error('删除失败')
  }
}

async function markAllTasksRead() {
  const active = session
  try {
    await markAllRead()
    if (active !== session) return
    void fetchTasks()
    ElMessage.success('已全部标记为已读')
  } catch {
    if (active === session) ElMessage.error('操作失败')
  }
}

// ── 实时推送（socket.io，后端按用户房间投递） ──
let detach: (() => void) | undefined
const notices = new Set<{ close: () => void }>()

function notifType(level: string): 'success' | 'warning' | 'error' | 'info' {
  if (level === 'success' || level === 'warning' || level === 'error') return level
  return 'info'
}

function connectSocket() {
  if (detach || !owner.value || !authStore.token) return
  const active = session
  const s: Socket = wsManager.connect('', authStore.token)
  const sync = () => { if (active === session) void fetchTasks() }
  const receive = (item: NotificationItem) => {
    if (active !== session || !item || item.id == null) return
    // 可能刚刚拉过列表已经拿到同一条，去重
    if (tasks.value.some((t) => t.id === item.id)) return
    tasks.value.unshift(item)
    if (!item.readAt) taskUnread.value += 1
    sync()
    // 到达即弹 toast；点 toast 直接跳到事发地
    const notice = ElNotification({
      title: item.title,
      message: item.body || '',
      type: notifType(item.level),
      duration: 6000,
      onClose: () => { notices.delete(notice) },
      onClick: () => {
        if (active === session && item.link) router.push(item.link)
      },
    })
    notices.add(notice)
  }
  // While disconnected, refresh only in the foreground; reconnect restores push-only delivery.
  let fallback: ReturnType<typeof setInterval> | undefined
  const refreshVisible = () => { if (document.visibilityState === 'visible') sync() }
  const stop = () => { clearInterval(fallback); fallback = undefined }
  const offline = () => {
    if (active === session && fallback === undefined) fallback = setInterval(refreshVisible, 60000)
  }
  const connected = () => { stop(); sync() }
  document.addEventListener('visibilitychange', refreshVisible)
  window.addEventListener('online', refreshVisible)
  s.on('disconnect', offline)
  s.on('connect_error', offline)
  s.on('notification', receive)
  s.on('connect', connected)
  detach = () => {
    stop()
    document.removeEventListener('visibilitychange', refreshVisible)
    window.removeEventListener('online', refreshVisible)
    s.off('disconnect', offline)
    s.off('connect_error', offline)
    s.off('notification', receive)
    s.off('connect', connected)
    wsManager.disconnect('')
  }
}

function formatTime(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  const now = new Date()
  const diff = now.getTime() - d.getTime()
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  if (hours < 24) return `${hours} 小时前`
  if (days < 7) return `${days} 天前`
  return d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
}

function onVisibleChange(visible: boolean) {
  popVisible.value = visible
  if (visible) fetchTasks()
}

// ── 生命周期：登录态变化时接/断推送 ──
function resetSession() {
  session++
  revision++
  detach?.()
  detach = undefined
  for (const notice of notices) notice.close()
  notices.clear()
  syncFailed.value = false
  popVisible.value = false
  tasks.value = []
  taskUnread.value = 0
}

watch([owner, () => authStore.token], ([id, token]) => {
  resetSession()
  if (!id || !token) return
  connectSocket()
  void fetchTasks()
}, { immediate: true })

onBeforeUnmount(resetSession)
</script>

<style scoped>
/* 首页顶栏内嵌：不再固定左下角，跟随首页顶栏配色（--hv-* 由 HomeView 提供，缺省回退暗色） */
.notification-bell {
  display: inline-flex;
  align-items: center;
  flex: none;
}
.bell-btn {
  width: 38px !important;
  height: 38px !important;
  background: transparent !important;
  border: 1px solid transparent !important;
  color: var(--hv-t2, #a8b2d1) !important;
  box-shadow: none !important;
  transition: background 0.14s, color 0.14s, border-color 0.14s;
}
.bell-btn:hover {
  background: var(--hv-surface-2, rgba(255, 255, 255, 0.065)) !important;
  color: var(--hv-t1, #f2f4fb) !important;
  border-color: var(--hv-border, rgba(255, 255, 255, 0.085)) !important;
}
@media (max-width: 720px) {
  .bell-btn {
    width: 42px !important;
    height: 42px !important;
  }
}

.notification-panel {
  display: flex;
  flex-direction: column;
  max-height: 460px;
}
.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.title-text {
  font-size: 15px;
  font-weight: 500;
  color: #e0e6ff;
}
.unread-badge {
  font-size: 11px;
  color: #7c58ed;
  background: rgba(124, 58, 237, 0.12);
  padding: 2px 6px;
  border-radius: 10px;
}
.mark-all-btn {
  font-size: 12px;
  padding: 0;
  height: auto;
}

.notify-list {
  overflow-y: auto;
  padding: 8px 12px;
  max-height: 380px;
}
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 16px;
  color: #5a6080;
  gap: 10px;
}
.empty-text {
  font-size: 13px;
}

.notify-item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  margin-bottom: 8px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.05);
  cursor: pointer;
  transition: all 0.2s ease;
}
.notify-item:hover {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(124, 58, 237, 0.25);
  transform: translateY(-1px);
}
.notify-item.unread {
  background: rgba(124, 58, 237, 0.06);
}

.level-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-top: 6px;
  flex-shrink: 0;
}
.level-dot.success {
  background: #22c55e;
  box-shadow: 0 0 6px rgba(34, 197, 94, 0.6);
}
.level-dot.error {
  background: #ef4444;
  box-shadow: 0 0 6px rgba(239, 68, 68, 0.6);
}
.level-dot.warning {
  background: #f59e0b;
  box-shadow: 0 0 6px rgba(245, 158, 11, 0.6);
}
.level-dot.info {
  background: #7c58ed;
  box-shadow: 0 0 6px rgba(124, 58, 237, 0.6);
}

.del-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: #5a6080;
  font-size: 11px;
  cursor: pointer;
  opacity: 0;
  transition: all 0.2s ease;
  display: flex;
  align-items: center;
  justify-content: center;
}
.notify-item:hover .del-btn {
  opacity: 1;
}
.del-btn:hover {
  background: rgba(239, 68, 68, 0.15);
  color: #ef4444;
}

.item-main {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.item-title {
  font-size: 14px;
  font-weight: 500;
  color: #e0e6ff;
  line-height: 1.4;
}
.item-preview {
  font-size: 12px;
  color: #8b92b9;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  max-height: 36px;
}
.item-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 2px;
}
.item-time {
  font-size: 11px;
  color: #5a6080;
}
.read-more {
  font-size: 11px;
  color: #7c58ed;
  font-weight: 500;
}
</style>
<style lang="scss">
/* el-popover 的内容会被 teleport 到 body，scoped 选择器命中不到容器 ——
   面板底色/边框只能写在全局样式里，否则暗色站点里会弹出一块白底白字的空板 */
.notification-popover.el-popover.el-popper {
  padding: 0;
  overflow: hidden;
  border-radius: 14px;
  background: rgba(12, 12, 24, 0.96);
  border: 1px solid rgba(255, 255, 255, 0.09);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(18px);
  color: rgba(255, 255, 255, 0.8);
}

.notification-popover .el-popper__arrow::before {
  background: rgba(12, 12, 24, 0.96);
  border-color: rgba(255, 255, 255, 0.09);
}

/* 首页浅色主题：弹出面板同样换成浅色，避免白底页面上弹出一块黑板 */
.notification-popover-light.el-popover.el-popper {
  background: #ffffff !important;
  border-color: rgba(15, 23, 42, 0.1) !important;
  box-shadow: 0 18px 42px -18px rgba(15, 23, 42, 0.28) !important;
  color: #334155 !important;
}
.notification-popover-light .el-popper__arrow::before {
  background: #ffffff !important;
  border-color: rgba(15, 23, 42, 0.1) !important;
}
.notification-popover-light .panel-header { border-bottom-color: rgba(15, 23, 42, 0.07); }
.notification-popover-light .title-text { color: #0f172a; }
.notification-popover-light .unread-badge { color: #6d28d9; background: rgba(109, 40, 217, 0.1); }
.notification-popover-light .notify-item {
  background: #f8fafc;
  border-color: rgba(15, 23, 42, 0.07);
}
.notification-popover-light .notify-item:hover {
  background: #f1f5f9;
  border-color: rgba(109, 40, 217, 0.25);
}
.notification-popover-light .notify-item.unread { background: rgba(109, 40, 217, 0.055); }
.notification-popover-light .item-title { color: #0f172a; }
.notification-popover-light .item-preview { color: #64748b; }
.notification-popover-light .item-time,
.notification-popover-light .empty-state { color: #94a3b8; }
.notification-popover-light .read-more { color: #6d28d9; }
.notification-popover-light .del-btn { color: #94a3b8; }
</style>
