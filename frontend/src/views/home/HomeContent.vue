<!--
  首页内容层
  悬浮在 StarfieldUniverse 之上，包含：服务入口卡片、快速操作 FAB、最近活动时间线
-->
<template>
  <div class="home-content">
    <!-- 欢迎区 -->
    <div class="welcome-section">
      <h2 class="welcome-text">{{ greeting }}，{{ user?.nickname || user?.username || '访客' }}</h2>
      <p class="welcome-sub">探索你的超级系统</p>
    </div>

    <!-- 服务入口卡片网格 -->
    <div class="service-grid">
      <div
        v-for="svc in visibleServices"
        :key="svc.id"
        class="service-card"
        :style="{ '--accent': svc.color }"
        @click="$router.push(svc.route)"
      >
        <div class="card-icon">{{ svc.icon }}</div>
        <div class="card-info">
          <h3>{{ svc.name }}</h3>
          <p>{{ svc.desc }}</p>
        </div>
        <div class="card-arrow">→</div>
      </div>
    </div>

    <!-- 最近活动时间线 -->
    <div class="activity-section" v-if="isLoggedIn && recentActivities.length > 0">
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
              <span class="fab-item-label">{{ item.label }}</span>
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
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { getAuditLogs } from '@/api/admin'

const router = useRouter()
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

// 服务入口
interface ServiceEntry {
  id: string
  name: string
  desc: string
  icon: string
  color: string
  route: string
  adminOnly?: boolean
}

const allServices: ServiceEntry[] = [
  { id: 'star', name: '星辰宇宙', desc: '探索产品星辰', icon: '✨', color: '#818CF8', route: '/star/quantum-core' },
  { id: 'cloudweave', name: '云织梦', desc: 'AI 辅助创作', icon: '🪄', color: '#A78BFA', route: '/cloudweave' },
  { id: 'profile', name: '个人中心', desc: '账户与设置', icon: '👤', color: '#60A5FA', route: '/profile' },
  { id: 'admin', name: '管理后台', desc: '用户与服务管理', icon: '⚙️', color: '#F472B6', route: '/admin', adminOnly: true },
]

const visibleServices = computed(() =>
  allServices.filter(s => !s.adminOnly || isAdmin.value)
)

// FAB
const fabOpen = ref(false)
const fabActions = [
  { id: 'new-cw', name: '新建云织梦项目', icon: '📝', route: '/cloudweave' },
  { id: 'stars', name: '浏览星辰', icon: '⭐', route: '/star/quantum-core' },
  { id: 'profile', name: '个人中心', icon: '👤', route: '/profile' },
]

const handleFabAction = (item: typeof fabActions[0]) => {
  fabOpen.value = false
  router.push(item.route)
}

// 最近活动
interface ActivityItem {
  label: string
  timeAgo: string
  color: string
}

const recentActivities = ref<ActivityItem[]>([])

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

const fetchActivities = async () => {
  if (!isLoggedIn.value) return
  try {
    const res = await getAuditLogs({ page: 1, limit: 5 }) as any
    const logs = res?.data || res?.items || []
    recentActivities.value = logs.map((log: any) => {
      const meta = actionLabels[log.action] || { label: log.action, color: '#909399' }
      return {
        label: `${log.user?.nickname || log.user?.username || '用户'} ${meta.label}`,
        timeAgo: timeAgo(log.createdAt),
        color: meta.color,
      }
    })
  } catch {
    // 无权限或接口异常，静默处理
  }
}

onMounted(fetchActivities)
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

// 欢迎区
.welcome-section {
  text-align: center;
  margin-bottom: 40px;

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

// 服务卡片网格
.service-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 16px;
  max-width: 1000px;
  margin: 0 auto 40px;
}

.service-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 24px;
  border-radius: 16px;
  background: rgba(20, 20, 40, 0.6);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.06);
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);

  &:hover {
    background: rgba(30, 30, 60, 0.8);
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    transform: translateY(-4px);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3), 0 0 20px color-mix(in srgb, var(--accent) 15%, transparent);
  }

  .card-icon {
    font-size: 32px;
    width: 48px;
    height: 48px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 12px;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    flex-shrink: 0;
  }

  .card-info {
    flex: 1;
    min-width: 0;

    h3 {
      font-size: 16px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.9);
      margin: 0 0 4px;
    }

    p {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.4);
      margin: 0;
    }
  }

  .card-arrow {
    font-size: 18px;
    color: rgba(255, 255, 255, 0.2);
    transition: all 0.3s;
  }

  &:hover .card-arrow {
    color: var(--accent);
    transform: translateX(4px);
  }
}

// 最近活动
.activity-section {
  max-width: 1000px;
  margin: 0 auto;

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
  background: rgba(20, 20, 40, 0.4);
  backdrop-filter: blur(4px);
  border: 1px solid rgba(255, 255, 255, 0.04);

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

// FAB
.fab-container {
  position: fixed;
  bottom: 32px;
  right: 32px;
  z-index: 100;
}

.fab-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.3);
  z-index: 99;
}

.fab-wrapper {
  position: relative;
  z-index: 101;
}

.fab-items {
  position: absolute;
  bottom: 64px;
  right: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: flex-end;
}

.fab-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  border-radius: 12px;
  background: rgba(30, 30, 60, 0.9);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.85);
  cursor: pointer;
  white-space: nowrap;
  font-size: 14px;
  transition: all 0.2s;

  &:hover {
    background: rgba(50, 50, 80, 0.95);
    border-color: rgba(129, 140, 248, 0.4);
    transform: translateX(-4px);
  }

  .fab-item-icon {
    font-size: 18px;
  }
}

.fab-btn {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: linear-gradient(135deg, #818CF8 0%, #A78BFA 100%);
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 20px rgba(129, 140, 248, 0.4);
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);

  .fab-plus {
    font-size: 28px;
    color: #fff;
    line-height: 1;
    transition: transform 0.3s;
  }

  &:hover {
    transform: scale(1.1);
    box-shadow: 0 6px 28px rgba(129, 140, 248, 0.5);
  }

  &.open .fab-plus {
    transform: rotate(45deg);
  }
}

// 过渡动画
.fab-menu-enter-active,
.fab-menu-leave-active {
  transition: opacity 0.2s;
}
.fab-menu-enter-from,
.fab-menu-leave-to {
  opacity: 0;
}

.fab-item-enter-active,
.fab-item-leave-active {
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}
.fab-item-enter-from,
.fab-item-leave-to {
  opacity: 0;
  transform: translateY(10px) scale(0.9);
}

// 移动端适配
@media (max-width: 767px) {
  .home-content {
    padding: 68px 16px 100px;
  }

  .welcome-section .welcome-text {
    font-size: 22px;
  }

  .service-grid {
    grid-template-columns: 1fr;
  }

  .fab-container {
    bottom: 80px;
    right: 20px;
  }
}
</style>
