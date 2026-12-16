<!--
  管理中心 — 整合仪表盘/用户/角色/服务/审计
  顶部标签切换，用户Tab内含邀请码子视图
  接收仪表盘导航事件
-->
<template>
  <div class="admin-center">
    <div class="ac-tabs">
      <div
        v-for="tab in viewTabs"
        :key="tab.key"
        class="ac-tab"
        :class="{ active: activeView === tab.key }"
        @click="switchView(tab.key)"
      >
        <el-icon><component :is="tab.icon" /></el-icon>
        <span>{{ tab.label }}</span>
      </div>
    </div>

    <div class="ac-content">
      <AdminDashboard
        v-if="activeView === 'dashboard'"
        @navigate="handleDashboardNavigate"
      />
      <AdminUserList
        v-if="activeView === 'users'"
        ref="userListRef"
        :initial-action="userAction"
      />
      <RoleManagement v-if="activeView === 'roles'" />
      <ServiceManagement v-if="activeView === 'services'" />
      <AuditLog v-if="activeView === 'audit'" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Odometer, User, UserFilled, Monitor, Document } from '@element-plus/icons-vue'
import AdminDashboard from './AdminDashboard.vue'
import AdminUserList from './AdminUserList.vue'
import RoleManagement from './RoleManagement.vue'
import ServiceManagement from './ServiceManagement.vue'
import AuditLog from './AuditLog.vue'

const route = useRoute()
const router = useRouter()

const viewTabs = [
  { key: 'dashboard', label: '总览', icon: Odometer },
  { key: 'users', label: '用户', icon: User },
  { key: 'roles', label: '角色', icon: UserFilled },
  { key: 'services', label: '服务', icon: Monitor },
  { key: 'audit', label: '审计', icon: Document },
]

const activeView = ref('dashboard')
const userAction = ref<string | null>(null)
const userListRef = ref<InstanceType<typeof AdminUserList> | null>(null)

const switchView = (key: string) => {
  activeView.value = key
  userAction.value = null
  router.replace({ query: { tab: key } })
}

// 处理仪表盘导航事件
const handleDashboardNavigate = (target: string, payload?: Record<string, string>) => {
  if (target === 'users') {
    activeView.value = 'users'
    userAction.value = payload?.action || null
    router.replace({ query: { tab: 'users' } })
  } else if (target === 'audit' || target === 'services') {
    activeView.value = target
    router.replace({ query: { tab: target } })
  }
}

onMounted(() => {
  const tab = route.query.tab as string
  if (tab && viewTabs.some(t => t.key === tab)) {
    activeView.value = tab
    const action = route.query.action as string
    if (action) userAction.value = action
  }
})
</script>

<style lang="scss" scoped>
.admin-center {
  display: flex;
  flex-direction: column;
  /* 贴满管理中心外壳的可用高度（顶栏 56px）。以前写 height:100% 是相对
     .admin-content 的自动高度，长页面（如审计）会把外壳一起撑高、整页滚动、
     标签栏被滚走；固定成视口高度后，滚动统一落在 .ac-content 内部。 */
  height: calc(100vh - 56px);
  margin: -24px;
}

.ac-tabs {
  display: flex;
  gap: 0;
  background: rgba(0, 0, 0, 0.3);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
  /* 与 .ac-content 的 24px 左右内边距对齐，标签文字不再比页面内容偏左 */
  padding: 0 24px;
}

.ac-tab {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 12px 20px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.45);
  border-bottom: 2px solid transparent;
  transition: all 0.2s;

  &:hover {
    color: rgba(255, 255, 255, 0.7);
    background: rgba(255, 255, 255, 0.03);
  }

  &.active {
    color: #A5B4FC;
    border-bottom-color: #6366F1;
  }
}

.ac-content {
  flex: 1;
  min-height: 0;
  overflow: auto;
  /* 统一成和模型管理/终端/用户详情一样的 24px 外边距 */
  padding: 24px;
}
</style>
