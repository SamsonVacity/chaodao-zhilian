<!--
  公告通知铃铛
  固定在首页左下角，显示未读公告数
  点击展开公告列表弹窗
-->
<template>
  <div class="announcement-bell" v-if="announcements.length > 0 || unreadCount > 0">
    <!-- 铃铛图标 -->
    <div class="bell-icon" @click="visible = true" :class="{ 'has-unread': unreadCount > 0 }">
      <el-icon :size="20"><Bell /></el-icon>
      <span v-if="unreadCount > 0" class="unread-badge">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
    </div>

    <!-- 公告弹窗 -->
    <el-dialog
      v-model="visible"
      title="系统公告"
      width="600px"
      class="announcement-dialog"
      destroy-on-close
    >
      <div class="announcement-list" v-loading="loading">
        <div v-if="announcements.length === 0" class="empty-state">
          <el-icon :size="40" color="rgba(255,255,255,0.2)"><Bell /></el-icon>
          <p>暂无公告</p>
        </div>
        <div v-for="item in announcements" :key="item.id" class="announcement-item" @click="openDetail(item)">
          <div class="item-header">
            <el-tag v-if="item.type === 'update'" type="primary" size="small" effect="dark">更新</el-tag>
            <el-tag v-else-if="item.type === 'notice'" type="warning" size="small" effect="dark">通知</el-tag>
            <el-tag v-else type="info" size="small" effect="dark">维护</el-tag>
            <span class="item-version" v-if="item.version">{{ item.version }}</span>
            <span class="item-time">{{ formatTime(item.createdAt) }}</span>
          </div>
          <h4 class="item-title">{{ item.title }}</h4>
          <p class="item-preview">{{ getPreview(item.content) }}</p>
          <div v-if="!isRead(item)" class="unread-dot"></div>
        </div>
      </div>
    </el-dialog>

    <!-- 公告详情弹窗 -->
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
import { ref, onMounted, watch } from 'vue'
import { Bell } from '@element-plus/icons-vue'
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

const getPreview = (content: string) => {
  return content.replace(/\*\*[^*]+\*\*/g, '').replace(/[✦\n]/g, ' ').substring(0, 80) + '...'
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

// 公告列表弹窗
:deep(.announcement-dialog) {
  .el-dialog {
    background: rgba(15, 15, 35, 0.98);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 16px;
  }
  .el-dialog__title { color: #fff; font-weight: 600; }
  .el-dialog__header { border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
}

.announcement-list {
  max-height: 500px;
  overflow-y: auto;
}

.empty-state {
  text-align: center;
  padding: 40px;
  color: rgba(255, 255, 255, 0.4);
  p { margin-top: 8px; font-size: 14px; }
}

.announcement-item {
  padding: 16px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.05);
  margin-bottom: 12px;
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
  gap: 8px;
  margin-bottom: 8px;
}

.item-version {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  font-family: monospace;
}

.item-time {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.3);
  margin-left: auto;
}

.item-title {
  font-size: 15px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.9);
  margin: 0 0 6px;
}

.item-preview {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
  margin: 0;
  line-height: 1.5;
}

.unread-dot {
  position: absolute;
  top: 16px;
  right: 16px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #6366F1;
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

  :deep(.announcement-dialog),
  :deep(.announcement-detail-dialog) {
    .el-dialog {
      width: 90% !important;
      margin: 0 auto;
    }
  }
}
</style>
