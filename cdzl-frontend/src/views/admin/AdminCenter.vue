<!--
  管理中心 — 整合仪表盘/用户/角色/服务/审计
  顶部标签切换，避免页面跳转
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
      <AdminDashboard v-if="activeView === 'dashboard'" />
      <AdminUserList v-if="activeView === 'users'" />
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

const switchView = (key: string) => {
  activeView.value = key
  router.replace({ query: { tab: key } })
}

onMounted(() => {
  const tab = route.query.tab as string
  if (tab && viewTabs.some(t => t.key === tab)) {
    activeView.value = tab
  }
})
</script>

<style lang="scss" scoped>
.admin-center {
  display: flex;
  flex-direction: column;
  height: 100%;
  margin: -24px;
}

.ac-tabs {
  display: flex;
  gap: 0;
  background: rgba(0, 0, 0, 0.3);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
  padding: 0 16px;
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
  overflow: auto;
  padding: 20px;
}
</style>
