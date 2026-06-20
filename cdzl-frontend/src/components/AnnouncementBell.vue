<!--
  公告通知铃铛
  固定在首页左下角，显示未读公告数
  点击展开左下角小面板，点击公告后中间弹出详情
-->
<template>
  <div class="announcement-bell" v-if="announcements.length > 0 || unreadCount > 0">
    <!-- 铃铛图标 -->
    <div class="bell-icon" @click="togglePanel" :class="{ 'has-unread': unreadCount > 0 }">
      <el-icon :size="20"><Bell /></el-icon>
      <span v-if="unreadCount > 0" class="unread-badge">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
    </div>

    <!-- 左下角公告小面板 -->
    <Transition name="panel-slide">
      <div v-if="visible" class="announcement-panel">
        <div class="panel-header">
          <span class="panel-title">系统公告</span>
          <el-icon class="panel-close" @click="visible = false"><Close /></el-icon>
        </div>
        <div class="panel-body" v-loading="loading">
          <div v-if="announcements.length === 0" class="empty-state">
            <el-icon :size="32" color="rgba(255,255,255,0.2)"><Bell /></el-icon>
            <p>暂无公告</p>
          </div>
          <div v-for="item in announcements" :key="item.id" class="announcement-item" @click="openDetail(item)">
            <div class="item-header">
              <el-tag v-if="item.type === 'update'" type="primary" size="small" effect="dark">更新</el-tag>
              <el-tag v-else-if="item.type === 'notice'" type="warning" size="small" effect="dark">通知</el-tag>
              <el-tag v-else type="info" size="small" effect="dark">维护</el-tag>
              <span class="item-time">{{ formatTime(item.createdAt) }}</span>
            </div>
            <h4 class="item-title">{{ item.title }}</h4>
            <div v-if="!isRead(item)" class="unread-dot"></div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 公告详情弹窗（页面中间） -->
    <el-dialog
      v-model="detailVisible"
      :title="currentAnnouncement?.title"
      width="640px"
      class="announcement-detail-dialog"
      destroy-on-close
    >
      <div v-if="currentAnnouncement" class="announcement-detail">
        <div class="detail-meta">
          <el-tag v-if="currentAnnouncement.type === 'update'" type="primary" size="small" effect="dark">更新</el-tag>
          <el-tag v-else-if="currentAnnouncement.type === 'notice'" type="warning" size="small" effect="dark">通知</el-tag>
          <el-tag v-else type="info" size="small" effect="dark">维护</el-tag>
          <span v-if="currentAnnouncement.version" class="detail-version">v{{ currentAnnouncement.version }}</span>
          <span class="detail-time">{{ formatTime(currentAnnouncement.createdAt) }}</span>
        </div>
        <div class="detail-content" v-html="renderMarkdown(currentAnnouncement.content)"></div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { Bell, Close } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import request from '@/api/request'

interface Announcement {
  id: number
  title: string
  content: string
  version?: string
  type: string
  isPublished: boolean
  isPinned: boolean
  readBy: string
  createdAt: string
}

const authStore = useAuthStore()
const visible = ref(false)
const detailVisible = ref(false)
const loading = ref(false)
const announcements = ref<Announcement[]>([])
const unreadCount = ref(0)
const currentAnnouncement = ref<Announcement | null>(null)

const togglePanel = () => {
  visible.value = !visible.value
}

const handleClickOutside = (e: MouseEvent) => {
  const target = e.target as HTMLElement
  if (!target.closest('.announcement-bell')) {
    visible.value = false
  }
}

const fetchAnnouncements = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/announcements/published', { silentError: true } as any)
    announcements.value = Array.isArray(res) ? res : (res?.data || [])
  } catch {
    // 静默失败
  } finally {
    loading.value = false
  }
}

const fetchUnreadCount = async () => {
  if (!authStore.isLoggedIn) return
  try {
    const res: any = await request.get('/announcements/unread-count', { silentError: true } as any)
    unreadCount.value = res?.count || 0
  } catch {
    // 静默失败
  }
}

const openDetail = async (item: Announcement) => {
  currentAnnouncement.value = item
  detailVisible.value = true
  visible.value = false
  // 标记已读
  if (!isRead(item) && authStore.isLoggedIn) {
    try {
      await request.post(`/announcements/${item.id}/read`)
      item.readBy = JSON.stringify([...getReadList(item), authStore.user?.id])
      unreadCount.value = Math.max(0, unreadCount.value - 1)
    } catch {
      // 静默失败
    }
  }
}

const isRead = (item: Announcement) => {
  if (!authStore.isLoggedIn) return false
  return getReadList(item).includes(authStore.user?.id || '')
}

const getReadList = (item: Announcement): string[] => {
  try { return JSON.parse(item.readBy || '[]') } catch { return [] }
}

const renderMarkdown = (md: string) => {
  return md
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/✦\s*(.+)/g, '<div class="md-item">✦ $1</div>')
    .replace(/\n/g, '<br>')
}

const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - d.getTime()
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  if (diffHours < 1) return '刚刚'
  if (diffHours < 24) return `${diffHours} 小时前`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 7) return `${diffDays} 天前`
  return d.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
}

onMounted(() => {
  fetchAnnouncements()
  fetchUnreadCount()
  document.addEventListener('click', handleClickOutside)
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
})
</script>

<style lang="scss" scoped>
.announcement-bell {
  position: fixed;
  bottom: 24px;
  left: 24px;
  z-index: 1000;
}

.bell-icon {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(20, 20, 40, 0.8);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: rgba(255, 255, 255, 0.7);
  transition: all 0.3s;
  position: relative;

  &:hover {
    background: rgba(99, 102, 241, 0.2);
    border-color: rgba(99, 102, 241, 0.4);
    color: #A5B4FC;
    transform: scale(1.05);
  }

  &.has-unread {
    animation: bellPulse 2s ease-in-out infinite;
  }
}

.unread-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: #EF4444;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 8px rgba(239, 68, 68, 0.4);
}

@keyframes bellPulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.3); }
  50% { box-shadow: 0 0 0 8px rgba(239, 68, 68, 0); }
}

// 左下角公告小面板
.announcement-panel {
  position: absolute;
  bottom: 56px;
  left: 0;
  width: 280px;
  max-height: 50vh;
  background: rgba(15, 15, 35, 0.98);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 12px;
  backdrop-filter: blur(16px);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.panel-title {
  font-size: 14px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.9);
}

.panel-close {
  cursor: pointer;
  color: rgba(255, 255, 255, 0.4);
  transition: color 0.2s;

  &:hover {
    color: rgba(255, 255, 255, 0.8);
  }
}

.panel-body {
  max-height: calc(50vh - 48px);
  overflow-y: auto;
  padding: 8px;
}

.empty-state {
  text-align: center;
  padding: 24px;
  color: rgba(255, 255, 255, 0.4);
  p { margin-top: 8px; font-size: 13px; }
}

.announcement-item {
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.04);
  margin-bottom: 6px;
  cursor: pointer;
  transition: all 0.2s;
  position: relative;

  &:hover {
    background: rgba(99, 102, 241, 0.08);
    border-color: rgba(99, 102, 241, 0.2);
  }

  &:last-child { margin-bottom: 0; }
}

.item-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.item-time {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.3);
  margin-left: auto;
}

.item-title {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.85);
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.unread-dot {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #6366F1;
}

// 面板动画
.panel-slide-enter-active,
.panel-slide-leave-active {
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

.panel-slide-enter-from,
.panel-slide-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

// 公告详情弹窗
:deep(.announcement-detail-dialog) {
  .el-dialog {
    background: rgba(15, 15, 35, 0.98);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 16px;
  }
  .el-dialog__title { color: #fff; font-weight: 600; }
  .el-dialog__header { border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
}

.detail-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 20px;
}

.detail-version {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
  font-family: monospace;
}

.detail-time {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.4);
  margin-left: auto;
}

.detail-content {
  font-size: 14px;
  line-height: 1.8;
  color: rgba(255, 255, 255, 0.8);
}

:deep(.md-item) {
  padding: 4px 0;
  padding-left: 8px;
}

:deep(.md-item + .md-item) {
  margin-top: 2px;
}

// 移动端适配
@media (max-width: 767px) {
  .announcement-bell {
    bottom: 16px;
    left: 16px;
  }

  .bell-icon {
    width: 40px;
    height: 40px;
  }

  .announcement-panel {
    width: 240px;
  }

  :deep(.announcement-detail-dialog) {
    .el-dialog {
      width: 90% !important;
      margin: 0 auto;
    }
  }
}
</style>
