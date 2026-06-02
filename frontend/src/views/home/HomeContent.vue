<!--
  首页内容层
  悬浮在 StarfieldUniverse 之上，包含：欢迎区、最近活动时间线（管理员可见）
-->
<template>
  <div class="home-content">
    <!-- 欢迎区 — 页面正顶端居中 -->
    <div class="welcome-section">
      <h2 class="welcome-text">{{ greeting }}，{{ user?.nickname || user?.username || '访客' }}</h2>
      <p class="welcome-sub">探索你的超级系统</p>
    </div>

    <!-- 最近活动时间线 — 右下角固定定位，仅管理员可见 -->
    <div class="activity-section" v-if="isAdmin && recentActivities.length > 0">
      <h3 class="section-title">最近活动</h3>
      <div class="activity-timeline">
        <div v-for="(act, i) in recentActivities" :key="i" class="activity-item">
          <div class="activity-dot" :style="{ background: act.color }"></div>
          <div class="activity-text">
            <span class="activity-action">{{ act.label }}</span>
            <span class="activity-time">{{ act.timeAgo }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 快速操作 FAB -->
    <div class="fab-container" v-if="isLoggedIn">
      <Transition name="fab-menu">
        <div v-if="fabOpen" class="fab-backdrop" @click="fabOpen = false"></div>
      </Transition>
      <div class="fab-wrapper">
        <Transition name="fab-item">
          <div v-if="fabOpen" class="fab-items">
            <button
              v-for="(item, i) in fabActions"
              :key="item.id"
              class="fab-item"
              :style="{ transitionDelay: `${i * 50}ms` }"
              @click="handleFabAction(item)"
            >
              <span class="fab-item-icon">{{ item.icon }}</span>
              <span class="fab-item-label">{{ item.name }}</span>
            </button>
          </div>
        </Transition>
        <button class="fab-btn" :class="{ open: fabOpen }" @click="fabOpen = !fabOpen">
          <span class="fab-plus">+</span>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { getAuditLogs } from '@/api/admin'
import { wsManager } from '@/utils/websocket'
import type { Socket } from 'socket.io-client'

const authStore = useAuthStore()

const isLoggedIn = computed(() => authStore.isLoggedIn)
const user = computed(() => authStore.user)
const isAdmin = computed(() => user.value?.role === 'admin')

// 问候语
const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 18) return '下午好'
  return '晚上好'
})

// 最近活动
interface ActivityItem {
  label: string
  timeAgo: string
  color: string
}

const recentActivities = ref<ActivityItem[]>([])
let auditSocket: Socket | null = null

const actionLabels: Record<string, { label: string; color: string }> = {
  login: { label: '登录系统', color: '#67C23A' },
  create: { label: '创建资源', color: '#409EFF' },
  update: { label: '更新信息', color: '#E6A23C' },
  delete: { label: '删除资源', color: '#F56C6C' },
}

const timeAgo = (dateStr: string): string => {
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return '刚刚'
  if (mins < 60) return `${mins} 分钟前`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} 天前`
  return new Date(dateStr).toLocaleDateString('zh-CN')
}

const formatActivity = (log: any): ActivityItem => {
  const meta = actionLabels[log.action] || { label: log.action, color: '#909399' }
  return {
    label: `${log.user?.nickname || log.user?.username || '用户'} ${meta.label}`,
    timeAgo: timeAgo(log.createdAt || log.timestamp),
    color: meta.color,
  }
}

const fetchActivities = async () => {
  if (!isLoggedIn.value || !isAdmin.value) return
  try {
    const res = await getAuditLogs({ page: 1, limit: 5 }) as any
    const logs = res?.data || res?.items || []
    recentActivities.value = logs.map(formatActivity)
  } catch {
    // 无权限或接口异常，静默处理
  }
}

const setupWebSocket = () => {
  if (!isLoggedIn.value || !isAdmin.value) return
  
  const token = authStore.token || localStorage.getItem('token')
  auditSocket = wsManager.connect('/audit', token)
  
  auditSocket.on('newLog', (log: any) => {
    // 将新日志添加到列表开头
    const newActivity = formatActivity(log)
    recentActivities.value.unshift(newActivity)
    // 只保留最近 5 条
    if (recentActivities.value.length > 5) {
      recentActivities.value = recentActivities.value.slice(0, 5)
    }
  })
}

// FAB 相关
const fabOpen = ref(false)
const fabActions = ref([
  { id: 'new-chat', name: '新建对话', icon: '💬' },
  { id: 'new-doc', name: '新建文档', icon: '📄' },
  { id: 'new-task', name: '新建任务', icon: '✅' },
])

const handleFabAction = (item: any) => {
  fabOpen.value = false
  // TODO: 处理 FAB 动作
}

onMounted(() => {
  fetchActivities()
  setupWebSocket()
})

onUnmounted(() => {
  if (auditSocket) {
    wsManager.disconnect('/audit')
    auditSocket = null
  }
})
</script>

<style lang="scss" scoped>
.home-content {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 10;
  pointer-events: none;
  overflow-y: auto;
  padding: 80px 32px 120px;

  > * {
    pointer-events: auto;
  }
}

// 欢迎区 — 固定在页面顶部居中
.welcome-section {
  position: fixed;
  top: 80px;
  left: 0;
  right: 0;
  text-align: center;
  z-index: 10;
  pointer-events: auto;

  .welcome-text {
    font-size: 28px;
    font-weight: 300;
    color: rgba(255, 255, 255, 0.9);
    letter-spacing: 4px;
    margin: 0;
  }

  .welcome-sub {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.4);
    margin-top: 8px;
    letter-spacing: 2px;
  }
}

// 最近活动 — 右下角固定定位
.activity-section {
  position: fixed;
  bottom: 32px;
  right: 32px;
  width: 320px;
  max-height: 40vh;
  overflow-y: auto;
  z-index: 10;
  pointer-events: auto;

  .section-title {
    font-size: 16px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.7);
    margin: 0 0 16px;
    letter-spacing: 1px;
  }
}

.activity-timeline {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.activity-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 12px;
  background: rgba(20, 20, 40, 0.6);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.06);

  .activity-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .activity-text {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex: 1;
    min-width: 0;

    .activity-action {
      font-size: 14px;
      color: rgba(255, 255, 255, 0.7);
    }

    .activity-time {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.3);
      flex-shrink: 0;
    }
  }
}

// 移动端适配
@media (max-width: 767px) {
  .home-content {
    padding: 68px 16px 100px;
  }

  .welcome-section {
    top: 68px;

    .welcome-text {
      font-size: 22px;
    }
  }

  .activity-section {
    right: 16px;
    bottom: 80px;
    width: 280px;
  }
}
</style>
