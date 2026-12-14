<!--
  模型管理
  包含：数据看板、渠道管理、令牌管理、模型列表、使用日志、绘图日志、任务日志
  使用懒加载优化首屏性能
-->
<template>
  <div class="models-page">
    <!-- 页面标题 -->
    <div class="page-header">
      <h2>
        <el-icon><Monitor /></el-icon>
        模型管理
      </h2>
      <p class="subtitle">管理模型渠道、令牌和使用日志</p>
    </div>

    <!-- Tab 切换 -->
    <el-tabs v-model="activeTab" class="models-tabs">
      <!-- 数据看板 -->
      <el-tab-pane label="数据看板" name="dashboard">
        <DashboardView ref="dashboardRef" />
      </el-tab-pane>

      <!-- 模型列表 -->
      <el-tab-pane label="模型列表" name="models">
        <ModelsListView ref="modelsRef" />
      </el-tab-pane>

      <!-- 渠道管理 -->
      <el-tab-pane label="渠道管理" name="channels">
        <ChannelsView ref="channelsRef" />
      </el-tab-pane>

      <!-- 令牌管理 -->
      <el-tab-pane label="令牌管理" name="tokens">
        <TokensView ref="tokensRef" />
      </el-tab-pane>

      <!-- 使用日志 -->
      <el-tab-pane label="使用日志" name="usage">
        <UsageLogsView />
      </el-tab-pane>

      <!-- 用量归账：按来源标签（应用 / 项目 / 阶段）汇总 -->
      <el-tab-pane label="用量归账" name="by-tag">
        <UsageByTagView />
      </el-tab-pane>

      <!-- 绘图日志 -->
      <el-tab-pane label="绘图日志" name="draw">
        <DrawLogsView />
      </el-tab-pane>

      <!-- 任务日志 -->
      <el-tab-pane label="任务日志" name="task">
        <TaskLogsView />
      </el-tab-pane>

      <!-- 额度中心 -->
      <el-tab-pane label="额度中心" name="quota">
        <QuotaView />
      </el-tab-pane>

      <!-- 优惠券管理 -->
      <el-tab-pane label="优惠券" name="coupons">
        <CouponsView />
      </el-tab-pane>

      <!-- 邀请管理 -->
      <el-tab-pane label="邀请管理" name="invites">
        <InvitesView />
      </el-tab-pane>

      <!-- API 文档 -->
      <el-tab-pane label="API 文档" name="apidocs">
        <ApiDocsView />
      </el-tab-pane>

      <!-- 费率管理 -->
      <el-tab-pane label="费率管理" name="rates">
        <RatesView />
      </el-tab-pane>

      <!-- Webhook 管理 -->
      <el-tab-pane label="Webhook" name="webhooks">
        <WebhooksView />
      </el-tab-pane>

    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref, defineAsyncComponent, provide, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Monitor } from '@element-plus/icons-vue'

// 懒加载子页面组件（按需加载，减少首屏体积）
const DashboardView = defineAsyncComponent(() => import('./models/DashboardView.vue'))
const ChannelsView = defineAsyncComponent(() => import('./models/ChannelsView.vue'))
const TokensView = defineAsyncComponent(() => import('./models/TokensView.vue'))
const ModelsListView = defineAsyncComponent(() => import('./models/ModelsListView.vue'))
const UsageLogsView = defineAsyncComponent(() => import('./models/UsageLogsView.vue'))
const UsageByTagView = defineAsyncComponent(() => import('./models/UsageByTagView.vue'))
const DrawLogsView = defineAsyncComponent(() => import('./models/DrawLogsView.vue'))
const TaskLogsView = defineAsyncComponent(() => import('./models/TaskLogsView.vue'))
const QuotaView = defineAsyncComponent(() => import('./models/QuotaView.vue'))
const CouponsView = defineAsyncComponent(() => import('./models/CouponsView.vue'))
const InvitesView = defineAsyncComponent(() => import('./models/InvitesView.vue'))
const ApiDocsView = defineAsyncComponent(() => import('./models/ApiDocsView.vue'))
const RatesView = defineAsyncComponent(() => import('./models/RatesView.vue'))
const WebhooksView = defineAsyncComponent(() => import('./models/WebhooksView.vue'))

const route = useRoute()
const TABS = ['dashboard', 'channels', 'tokens', 'models', 'usage', 'by-tag', 'draw', 'task', 'quota', 'coupons', 'invites', 'apidocs', 'rates', 'webhooks']

/**
 * 标签能通过 ?tab= 直接指定。
 *
 * 为什么加：短剧工坊那边「换模型 / 重新授权」要能深链到「令牌管理」，
 * 光跳 /admin/models 会落在数据看板，用户还得自己找标签。
 * 非法值一律回落到数据看板，不用 404 或者空白页惩罚手写 URL 的人。
 */
const tabFromQuery = () => {
  const q = String(route.query.tab || '')
  return TABS.includes(q) ? q : 'dashboard'
}
const activeTab = ref(tabFromQuery())

// 页签切回时重新取数（各视图 defineExpose refresh，保留各自的筛选/分页）
const dashboardRef = ref<any>(null)
const modelsRef = ref<any>(null)
const channelsRef = ref<any>(null)
const tokensRef = ref<any>(null)
watch(activeTab, (tab) => {
  const refs: Record<string, any> = {
    dashboard: dashboardRef,
    models: modelsRef,
    channels: channelsRef,
    tokens: tokensRef,
  }
  refs[tab]?.value?.refresh?.()
})
watch(
  () => route.query.tab,
  () => {
    const t = tabFromQuery()
    if (t !== activeTab.value) activeTab.value = t
  },
)

// 跨 Tab 跳转函数 — 子组件 inject 后可直接切换 Tab
const switchTab = (tabName: string) => {
  activeTab.value = tabName
}
provide('modelsSwitchTab', switchTab)
</script>

<style lang="scss" scoped>
.models-page {
  max-width: 1400px;
  margin: 0 auto;
}

.page-header {
  margin-bottom: 24px;

  h2 {
    font-size: 20px;
    font-weight: 600;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
  }

  .subtitle {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.45);
    margin: 0;
  }
}

// Tab 样式
.models-tabs {
  :deep(.el-tabs__header) {
    margin-bottom: 20px;
  }

  :deep(.el-tabs__nav-wrap) {
    &::after {
      background: rgba(255, 255, 255, 0.06);
    }
  }

  :deep(.el-tabs__item) {
    color: rgba(255, 255, 255, 0.55);
    font-size: 14px;
    height: 44px;
    line-height: 44px;

    &.is-active {
      color: #A5B4FC;
      font-weight: 500;
    }

    &:hover {
      color: rgba(255, 255, 255, 0.75);
    }
  }

  :deep(.el-tabs__active-bar) {
    background: linear-gradient(90deg, #6366F1, #818CF8);
    height: 3px;
    border-radius: 2px;
  }
}

// 移动端适配
@media (max-width: 767px) {
  .page-header h2 {
    font-size: 18px;
  }

  .models-tabs {
    :deep(.el-tabs__item) {
      font-size: 13px;
      padding: 0 12px;
    }
  }
}
</style>
