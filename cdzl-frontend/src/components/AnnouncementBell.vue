<template>
  <div class="announcement-bell">
    <el-popover
      placement="top-end"
      :width="360"
      trigger="click"
      :visible="popVisible"
      @update:visible="onVisibleChange"
      popper-class="announcement-popover"
    >
      <template #reference>
        <el-badge :value="unreadCount" :hidden="unreadCount === 0" :max="99">
          <el-button :icon="Bell" circle class="bell-btn" />
        </el-badge>
      </template>

      <div class="announcement-panel">
        <div class="panel-header">
          <div class="panel-title">
            <span class="title-text">系统公告</span>
            <span v-if="unreadCount > 0" class="unread-badge">{{ unreadCount }} 条未读</span>
          </div>
          <el-button
            v-if="unreadCount > 0"
            link
            type="primary"
            size="small"
            class="mark-all-btn"
            @click="markAllRead"
          >
            全部已读
          </el-button>
        </div>

        <div class="announce-list">
          <div v-if="announcements.length === 0" class="empty-state">
            <el-icon :size="32"><Bell /></el-icon>
            <div class="empty-text">暂无公告</div>
          </div>

          <div
            v-for="item in announcements"
            :key="item.id"
            class="announce-item"
            :class="{ unread: !item.read, pinned: item.isPinned }"
            @click="openDetail(item)"
          >
            <div class="item-main">
              <div class="item-meta">
                <span class="type-badge" :class="item.type">{{ typeLabel(item.type) }}</span>
                <span v-if="item.version" class="version-tag">v{{ item.version }}</span>
                <span v-if="item.isPinned" class="pin-tag">置顶</span>
              </div>
              <div class="item-title">{{ item.title }}</div>
              <div class="item-preview" :title="item.plainContent">{{ item.preview }}</div>
              <div class="item-footer">
                <span class="item-time">{{ item.time }}</span>
                <span class="read-more">查看详情</span>
              </div>
            </div>
            <div v-if="!item.read" class="unread-dot"></div>
          </div>
        </div>
      </div>
    </el-popover>

    <!-- 详情抽屉 -->
    <el-drawer
      v-model="detailVisible"
      title="公告详情"
      :size="520"
      direction="rtl"
      class="announcement-drawer"
      :with-header="true"
    >
      <div v-if="currentItem" class="detail-content">
        <div class="detail-header">
          <div class="detail-meta">
            <span class="type-badge" :class="currentItem.type">{{ typeLabel(currentItem.type) }}</span>
            <span v-if="currentItem.version" class="version-tag">v{{ currentItem.version }}</span>
            <span v-if="currentItem.isPinned" class="pin-tag">置顶</span>
          </div>
          <h3 class="detail-title">{{ currentItem.title }}</h3>
          <div class="detail-time">{{ formatFullTime(currentItem.createdAt) }}</div>
        </div>
        <div class="detail-body markdown-body" v-html="renderedContent"></div>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { Bell } from '@element-plus/icons-vue'
import { marked } from 'marked'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'

interface Announcement {
  id: number
  title: string
  content: string
  plainContent: string
  preview: string
  type: 'update' | 'notice' | 'maintenance' | string
  version: string
  isPinned: boolean
  isPublished: boolean
  read: boolean
  createdAt: string
  time: string
}

const authStore = useAuthStore()
const popVisible = ref(false)
const detailVisible = ref(false)
const announcements = ref<Announcement[]>([])
const unreadCount = ref(0)
const currentItem = ref<Announcement | null>(null)

const renderedContent = computed(() => {
  if (!currentItem.value?.content) return ''
  return marked.parse(currentItem.value.content, { async: false }) as string
})

function onVisibleChange(visible: boolean) {
  popVisible.value = visible
}

function typeLabel(type: string): string {
  const map: Record<string, string> = {
    update: '更新',
    notice: '通知',
    maintenance: '维护',
  }
  return map[type] || '公告'
}

function makePreview(content: string): string {
  if (!content) return ''
  // 移除 markdown 标记，取纯文本前 60 个字符
  const plain = content
    .replace(/!\[.*?\]\(.*?\)/g, '[图片]')
    .replace(/\[.*?\]\(.*?\)/g, '$1')
    .replace(/[#*`~\-]/g, '')
    .replace(/\n+/g, ' ')
    .trim()
  return plain.length > 60 ? plain.slice(0, 60) + '…' : plain
}

function makePlainContent(content: string): string {
  if (!content) return ''
  return content
    .replace(/!\[.*?\]\(.*?\)/g, '[图片]')
    .replace(/\[.*?\]\(.*?\)/g, '$1')
    .replace(/[#*`~]/g, '')
    .replace(/\n+/g, ' ')
    .trim()
}

async function fetchAnnouncements() {
  try {
    const res = await fetch('/api/v1/announcements/published')
    if (!res.ok) return
    const data = await res.json()
    const list = (Array.isArray(data) ? data : data?.data || []).map(
      (item: any) => {
        const content = item.content || ''
        return {
          id: item.id,
          title: item.title || '系统公告',
          content: content,
          plainContent: makePlainContent(content),
          preview: makePreview(content),
          type: item.type || 'notice',
          version: item.version || '',
          isPinned: !!item.isPinned,
          isPublished: !!item.isPublished,
          read: isReadByCurrentUser(item.readBy),
          createdAt: item.createdAt,
          time: formatTime(item.createdAt),
        }
      }
    )

    // 排序：置顶优先，然后按时间倒序
    announcements.value = list.sort((a: Announcement, b: Announcement) => {
      if (a.isPinned && !b.isPinned) return -1
      if (!a.isPinned && b.isPinned) return 1
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })
  } catch {
    // 静默失败，保持「暂无公告」
  }
}

async function fetchUnreadCount() {
  try {
    const token = authStore.token
    const headers: Record<string, string> = {}
    if (token) headers['Authorization'] = `Bearer ${token}`
    const res = await fetch('/api/v1/announcements/unread-count', { headers })
    if (!res.ok) return
    const data = await res.json()
    unreadCount.value = data?.count ?? data?.data ?? 0
  } catch {
    unreadCount.value = 0
  }
}

function isReadByCurrentUser(readBy: any): boolean {
  if (!readBy) return false
  try {
    const list = Array.isArray(readBy) ? readBy : JSON.parse(readBy)
    const userId = authStore.user?.id
    if (!userId) return false
    return list.includes(String(userId)) || list.includes(Number(userId))
  } catch {
    return false
  }
}

async function markRead(item: Announcement) {
  if (item.read || !authStore.token) return
  try {
    const res = await fetch(`/api/v1/announcements/${item.id}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authStore.token}` },
    })
    if (res.ok) {
      item.read = true
      await fetchUnreadCount()
    }
  } catch {
    // ignore
  }
}

async function markAllRead() {
  if (!authStore.token) {
    ElMessage.warning('请先登录')
    return
  }
  const unreadIds = announcements.value.filter((a) => !a.read).map((a) => a.id)
  if (unreadIds.length === 0) return

  try {
    await Promise.all(
      unreadIds.map((id) =>
        fetch(`/api/v1/announcements/${id}/read`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${authStore.token}` },
        })
      )
    )
    announcements.value.forEach((a) => (a.read = true))
    await fetchUnreadCount()
    ElMessage.success('已全部标记为已读')
  } catch {
    ElMessage.error('标记失败')
  }
}

async function openDetail(item: Announcement) {
  currentItem.value = item
  detailVisible.value = true
  popVisible.value = false
  await markRead(item)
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

function formatFullTime(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  return d.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

onMounted(() => {
  fetchAnnouncements()
  fetchUnreadCount()
})
</script>

<style scoped>
.announcement-bell {
  position: fixed;
  bottom: 24px;
  left: 32px;
  z-index: 1000;
}
.bell-btn {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: #a8b2d1;
  backdrop-filter: blur(8px);
  transition: all 0.3s ease;
}
.bell-btn:hover {
  background: rgba(255, 255, 255, 0.15);
  color: #e0e6ff;
  border-color: rgba(124, 58, 237, 0.4);
  box-shadow: 0 0 16px rgba(124, 58, 237, 0.25);
}

.announcement-panel {
  display: flex;
  flex-direction: column;
  max-height: 420px;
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

.announce-list {
  overflow-y: auto;
  padding: 8px 12px;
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

.announce-item {
  position: relative;
  padding: 12px 12px 12px 14px;
  margin-bottom: 8px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.05);
  cursor: pointer;
  transition: all 0.2s ease;
}
.announce-item:hover {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(124, 58, 237, 0.25);
  transform: translateY(-1px);
}
.announce-item.unread {
  background: rgba(124, 58, 237, 0.06);
  border-left: 3px solid #7c58ed;
  padding-left: 11px;
}
.announce-item.pinned {
  border-color: rgba(250, 204, 21, 0.3);
  background: rgba(250, 204, 21, 0.05);
}
.announce-item.pinned:hover {
  border-color: rgba(250, 204, 21, 0.5);
}

.item-main {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.item-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.type-badge {
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 500;
}
.type-badge.update {
  color: #1d9e75;
  background: rgba(29, 158, 117, 0.15);
}
.type-badge.notice {
  color: #378add;
  background: rgba(55, 138, 221, 0.15);
}
.type-badge.maintenance {
  color: #ef9f27;
  background: rgba(239, 159, 39, 0.15);
}
.type-badge.announcement {
  color: #7c58ed;
  background: rgba(124, 58, 237, 0.15);
}
.version-tag,
.pin-tag {
  font-size: 11px;
  color: #8b92b9;
  background: rgba(255, 255, 255, 0.08);
  padding: 2px 6px;
  border-radius: 4px;
}
.pin-tag {
  color: #facc15;
  background: rgba(250, 204, 21, 0.12);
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

.unread-dot {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #7c58ed;
  box-shadow: 0 0 6px rgba(124, 58, 237, 0.6);
}

/* 详情抽屉 */
.detail-content {
  padding: 0 4px;
}
.detail-header {
  margin-bottom: 20px;
  padding-bottom: 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.detail-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.detail-title {
  font-size: 18px;
  font-weight: 500;
  color: #e0e6ff;
  margin: 0 0 8px;
  line-height: 1.4;
}
.detail-time {
  font-size: 12px;
  color: #5a6080;
}

.detail-body {
  color: #c7cce6;
  font-size: 14px;
  line-height: 1.8;
}
.detail-body :deep(h1),
.detail-body :deep(h2),
.detail-body :deep(h3) {
  color: #e0e6ff;
  margin-top: 20px;
  margin-bottom: 12px;
}
.detail-body :deep(p) {
  margin: 0 0 12px;
}
.detail-body :deep(ul),
.detail-body :deep(ol) {
  padding-left: 20px;
  margin: 0 0 12px;
}
.detail-body :deep(li) {
  margin-bottom: 6px;
}
.detail-body :deep(code) {
  background: rgba(255, 255, 255, 0.08);
  padding: 2px 5px;
  border-radius: 4px;
  font-family: var(--font-mono);
  font-size: 13px;
}
.detail-body :deep(pre) {
  background: rgba(0, 0, 0, 0.3);
  padding: 12px;
  border-radius: 8px;
  overflow-x: auto;
  margin-bottom: 12px;
}
.detail-body :deep(pre code) {
  background: transparent;
  padding: 0;
}
.detail-body :deep(a) {
  color: #7c58ed;
  text-decoration: none;
}
.detail-body :deep(a:hover) {
  text-decoration: underline;
}
.detail-body :deep(blockquote) {
  border-left: 3px solid #7c58ed;
  margin: 0 0 12px;
  padding: 8px 12px;
  background: rgba(124, 58, 237, 0.06);
  color: #a8b2d1;
}
</style>
