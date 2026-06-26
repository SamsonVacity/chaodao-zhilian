<template>
  <div class="announcement-bell">
    <el-popover
      placement="bottom-end"
      :width="300"
      trigger="click"
      :visible="popVisible"
      @update:visible="onVisibleChange"
    >
      <template #reference>
        <el-badge :value="unreadCount" :hidden="unreadCount === 0" :max="99">
          <el-button :icon="Bell" circle class="bell-btn" />
        </el-badge>
      </template>
      <div class="announce-list">
        <div v-if="announcements.length === 0" class="empty">暂无公告</div>
        <div
          v-for="item in announcements"
          :key="item.id"
          class="announce-item"
        >
          <div class="announce-title">{{ item.title }}</div>
          <div class="announce-time">{{ item.time }}</div>
        </div>
      </div>
    </el-popover>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { Bell } from '@element-plus/icons-vue'

interface Announcement {
  id: number
  title: string
  time: string
}

const popVisible = ref(false)
const announcements = ref<Announcement[]>([])
const unreadCount = ref(0)

function onVisibleChange(visible: boolean) {
  popVisible.value = visible
}

async function fetchAnnouncements() {
  try {
    const res = await fetch('/api/v1/announcements/published')
    if (!res.ok) return
    const data = await res.json()
    announcements.value = (Array.isArray(data) ? data : data?.data || []).map(
      (item: any) => ({
        id: item.id,
        title: item.title,
        time: formatTime(item.createdAt),
      })
    )
  } catch {
    // 静默失败，保持「暂无公告」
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

onMounted(() => {
  fetchAnnouncements()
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
}
.bell-btn:hover {
  background: rgba(255, 255, 255, 0.15);
  color: #e0e6ff;
}
.announce-list {
  max-height: 300px;
  overflow-y: auto;
}
.announce-item {
  padding: 8px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.announce-item:last-child {
  border-bottom: none;
}
.announce-title {
  font-size: 13px;
  color: #ccd6f6;
}
.announce-time {
  font-size: 11px;
  color: #5a6080;
  margin-top: 2px;
}
.empty {
  text-align: center;
  color: #5a6080;
  padding: 16px 0;
  font-size: 13px;
}
</style>
