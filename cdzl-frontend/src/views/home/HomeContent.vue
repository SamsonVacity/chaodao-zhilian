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

    <!-- 最近活动 — 右下角悬浮按钮 + 抽屉 -->
    <template v-if="isAdmin && recentActivities.length > 0">
      <!-- 折叠状态：悬浮按钮 -->
      <button
        v-if="!activityOpen"
        class="activity-fab"
        @click="activityOpen = true"
        title="最近活动"
      >
        <span class="fab-icon">📋</span>
        <span class="fab-badge">{{ recentActivities.length }}</span>
      </button>

      <!-- 展开状态：抽屉面板 -->
      <Transition name="activity-drawer">
        <div v-if="activityOpen" class="activity-section">
          <div class="activity-header">
            <h3 class="section-title">最近活动</h3>
            <button class="activity-close" @click="activityOpen = false">✕</button>
          </div>
          <div class="activity-timeline">
            <div v-for="(act, i) in recentActivities" :key="i" class="activity-item">
              <div class="activity-dot" :style="{ background: act.color }"></div>
              <div class="activity-text">
                <span class="activity-action">{{ act.label }}</span>
                <span class="activity-time">{{ act.timeAgo }}</span>
              </div>
            </div>
          </div>
          <div class="activity-footer">
            <router-link to="/admin/audit" class="view-all-link">查看更多 →</router-link>
          </div>
        </div>
      </Transition>
    </template>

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
const activityOpen = ref(false)
let auditSocket: Socket | null = null

const actionLabels: Record<string, { label: string; color: string }> = {
  login: { label: '登录系统', color: '#67C23A' },
  logout: { label: '退出登录', color: '#909399' },
  create: { label: '创建资源', color: '#409EFF' },
  update: { label: '更新信息', color: '#E6A23C' },
  delete: { label: '删除资源', color: '#F56C6C' },
  updateRole: { label: '变更角色', color: '#E6A23C' },
  updateStatus: { label: '变更状态', color: '#E6A23C' },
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

const handleNewLog = (log: any) => {
  const newActivity = formatActivity(log)
  recentActivities.value.unshift(newActivity)
  if (recentActivities.value.length > 5) {
    recentActivities.value = recentActivities.value.slice(0, 5)
  }
}

const setupWebSocket = () => {
  if (!isLoggedIn.value || !isAdmin.value) return
  
  const token = authStore.token || localStorage.getItem('token') || undefined
  auditSocket = wsManager.connect('/', token)
  auditSocket.on('newLog', handleNewLog)
}



onMounted(() => {
  fetchActivities()
  setupWebSocket()
})

onUnmounted(() => {
  if (auditSocket) {
    auditSocket.off('newLog', handleNewLog)
    wsManager.disconnect('/')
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
  top: 20px;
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

// 悬浮按钮
.activity-fab {
  position: fixed;
  bottom: 32px;
  right: 32px;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(20, 20, 40, 0.7);
  backdrop-filter: blur(12px);
  cursor: pointer;
  z-index: 10;
  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.3);

  &:hover {
    background: rgba(99, 102, 241, 0.25);
    border-color: rgba(99, 102, 241, 0.4);
    transform: scale(1.1);
    box-shadow: 0 6px 32px rgba(99, 102, 241, 0.2);
  }

  .fab-icon {
    font-size: 20px;
    line-height: 1;
  }

  .fab-badge {
    position: absolute;
    top: -4px;
    right: -4px;
    min-width: 18px;
    height: 18px;
    border-radius: 9px;
    background: #6366f1;
    color: #fff;
    font-size: 11px;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 4px;
  }
}

// 抽屉面板
.activity-section {
  position: fixed;
  bottom: 32px;
  right: 32px;
  width: 320px;
  max-height: 50vh;
  overflow-y: auto;
  z-index: 11;
  pointer-events: auto;
  padding: 20px;
  border-radius: 16px;
  background: rgba(15, 15, 35, 0.85);
  backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 8px 40px rgba(0, 0, 0, 0.4);

  .activity-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
  }

  .section-title {
    font-size: 16px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.7);
    margin: 0;
    letter-spacing: 1px;
  }

  .activity-close {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    border: none;
    background: rgba(255, 255, 255, 0.06);
    color: rgba(255, 255, 255, 0.5);
    font-size: 14px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.2s;

    &:hover {
      background: rgba(255, 255, 255, 0.12);
      color: rgba(255, 255, 255, 0.8);
    }
  }

  .activity-footer {
    padding: 12px 20px;
    text-align: center;
    border-top: 1px solid rgba(255, 255, 255, 0.06);

    .view-all-link {
      color: #818cf8;
      font-size: 13px;
      text-decoration: none;
      transition: color 0.2s;

      &:hover {
        color: #a5b4fc;
      }
    }
  }
}

// 抽屉动画
.activity-drawer-enter-active,
.activity-drawer-leave-active {
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}

.activity-drawer-enter-from,
.activity-drawer-leave-to {
  opacity: 0;
  transform: translateY(20px) scale(0.95);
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
    top: 16px;

    .welcome-text {
      font-size: 22px;
    }
  }

  .activity-fab {
    right: 16px;
    bottom: 80px;
    width: 42px;
    height: 42px;

    .fab-icon {
      font-size: 18px;
    }

    .fab-badge {
      min-width: 16px;
      height: 16px;
      font-size: 10px;
    }
  }

  .activity-section {
    // 移动端：底部抽屉，不铺满全屏
    left: 16px;
    right: 16px;
    bottom: 80px;
    width: auto;
    max-height: 45vh;
  }
}
</style>
