<!--
  管理中心 — 整合仪表盘/用户/角色/服务/审计
  顶部标签切换，用户Tab内含邀请码子视图
  接收仪表盘导航事件
-->
<template>
  <div class="admin-center">
    <nav class="ac-tabs" aria-label="管理模块">
      <button
        type="button"
        :aria-current="activeView === tab.key ? 'page' : undefined"
        v-for="tab in viewTabs"
        :key="tab.key"
        class="ac-tab"
        :class="{ active: activeView === tab.key }"
        @click="switchView(tab.key)"
      >
        <el-icon><component :is="tab.icon" /></el-icon>
        <span>{{ tab.label }}</span>
      </button>
    </nav>

    <div class="ac-content">
      <AdminDashboard
        v-if="activeView === 'dashboard'"
        @navigate="handleDashboardNavigate"
      />
      <AdminUserList
        v-if="activeView === 'users'"
        :key="userAction || 'list'"
        :initial-action="userAction"
      />
      <RoleManagement v-if="activeView === 'roles'" />
      <ServiceManagement v-if="activeView === 'services'" />
      <AuditLog v-if="activeView === 'audit'" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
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

const activeView = computed(() => viewTabs.find(t => t.key === route.query.tab)?.key ?? 'dashboard')
const userAction = computed(() => activeView.value === 'users' && typeof route.query.action === 'string'
  ? route.query.action : null)

function switchView(key: string, action?: string) {
  if (!viewTabs.some(t => t.key === key)) return
  void router.push({ query: { ...route.query, tab: key, action: key === 'users' ? action : undefined } })
}

function handleDashboardNavigate(target: string, payload?: Record<string, string>) {
  switchView(target, payload?.action)
}
</script>

<style lang="scss" scoped>
.admin-center {
  display: flex;
  flex-direction: column;
  /* 贴满管理中心外壳的可用高度（顶栏 56px）。以前写 height:100% 是相对
     .admin-content 的自动高度，长页面（如审计）会把外壳一起撑高、整页滚动、
     标签栏被滚走；固定成视口高度后，滚动统一落在 .ac-content 内部。 */
  height: calc(100vh - 56px);
  margin-block: -24px;
  min-width: 0;
}

.ac-tabs {
  display: flex;
  overflow-x: auto;
  scrollbar-width: thin;
  gap: 0;
  background: rgba(0, 0, 0, 0.3);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
  /* 与 .ac-content 的 24px 左右内边距对齐，标签文字不再比页面内容偏左 */
  padding: 0 24px;
}

.ac-tab {
  flex: none;
  background: transparent;
  border: 0;
  font-family: inherit;
  &:focus-visible { outline: 2px solid #a5b4fc; outline-offset: -3px; }
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 12px 20px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.72);
  border-bottom: 2px solid transparent;
  transition: all 0.2s;

  &:hover {
    color: rgba(255, 255, 255, 0.7);
    background: rgba(255, 255, 255, 0.03);
  }

  &.active {
    background: linear-gradient(0deg, #7860ec26, transparent);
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

/* 由外壳控制宽度，不再用固定负边距抵消随屏宽变化的内边距。 */
:global(.admin-content:has(> .admin-center)) { padding-inline: 0; }
/* 窄屏五个等宽入口，深链与历史导航无需手动横滑。 */
@media (max-width: 600px) {
  .ac-tabs {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    padding: 0 4px;
  }
  .ac-tab {
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    padding: 8px 0;
    min-height: 52px;
    font-size: 12px;
    line-height: 1.25;
  }
  .ac-tab .el-icon { font-size: 16px; }
  .ac-content { padding: 14px 12px; }
}
</style>
