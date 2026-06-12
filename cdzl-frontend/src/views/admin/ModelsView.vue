<!--
  AI 模型管理
  包含：数据看板、渠道管理、令牌管理、模型列表、使用日志、绘图日志、任务日志
-->
<template>
  <div class="models-page">
    <!-- 页面标题 -->
    <div class="page-header">
      <h2>
        <el-icon><Monitor /></el-icon>
        AI 模型管理
      </h2>
      <p class="subtitle">管理模型渠道、令牌和使用日志</p>
    </div>

    <!-- Tab 切换 -->
    <el-tabs v-model="activeTab" class="models-tabs">
      <!-- 数据看板 -->
      <el-tab-pane label="数据看板" name="dashboard">
        <DashboardView />
      </el-tab-pane>

      <!-- 渠道管理 -->
      <el-tab-pane label="渠道管理" name="channels">
        <ChannelsView />
      </el-tab-pane>

      <!-- 令牌管理 -->
      <el-tab-pane label="令牌管理" name="tokens">
        <TokensView />
      </el-tab-pane>

      <!-- 模型列表 -->
      <el-tab-pane label="模型列表" name="models">
        <ModelsListView />
      </el-tab-pane>

      <!-- 使用日志 -->
      <el-tab-pane label="使用日志" name="usage">
        <UsageLogsView />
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
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { Monitor } from '@element-plus/icons-vue'

// 子页面组件
import DashboardView from './models/DashboardView.vue'
import ChannelsView from './models/ChannelsView.vue'
import TokensView from './models/TokensView.vue'
import ModelsListView from './models/ModelsListView.vue'
import UsageLogsView from './models/UsageLogsView.vue'
import DrawLogsView from './models/DrawLogsView.vue'
import TaskLogsView from './models/TaskLogsView.vue'
import QuotaView from './models/QuotaView.vue'
import CouponsView from './models/CouponsView.vue'
import InvitesView from './models/InvitesView.vue'
import ApiDocsView from './models/ApiDocsView.vue'

const activeTab = ref('dashboard')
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
