<script setup lang="ts">
/**
 * PlotPilot 统计侧边栏
 * 原版 StatsSidebar 的 1:1 复刻 — 使用 Naive UI + 暗色星空主题
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import {
  NIcon, NButton, NTag, NDivider, NPopover, NSpin, useMessage
} from 'naive-ui'
import {
  BookOutline, RefreshOutline, AddOutline, TelescopeOutline,
  FlashOutline, SettingsOutline, DocumentTextOutline, LibraryOutline
} from '@vicons/ionicons5'
import { novelApi, type NovelStats } from '@/api/plot-novel'

const router = useRouter()
const message = useMessage()

const collapsed = ref(false)
const loading = ref(false)
const stats = ref<NovelStats>({ totalNovels: 0, totalChapters: 0, totalWords: 0, stages: {} })

const StageLabels: Record<string, string> = {
  draft: '草稿',
  planning: '规划中',
  outlining: '大纲期',
  writing: '写作中',
  revising: '修订中',
  completed: '已完成',
  paused: '已暂停'
}

const StageColors: Record<string, string> = {
  draft: 'default',
  planning: 'info',
  outlining: 'info',
  writing: 'warning',
  revising: 'warning',
  completed: 'success',
  paused: 'default'
}

const toggleCollapse = () => {
  collapsed.value = !collapsed.value
}

const fetchStats = async () => {
  loading.value = true
  try {
    stats.value = await novelApi.stats()
  } catch {
    // silently fail
  } finally {
    loading.value = false
  }
}

const handleQuickAction = (action: string) => {
  switch (action) {
    case 'new-novel':
      // 触发创建弹窗
      break
    case 'refresh':
      fetchStats()
      message.success('已刷新')
      break
    case 'back-home':
      router.push('/')
      break
  }
}

onMounted(() => fetchStats())
</script>

<template>
  <aside
    class="stats-sidebar"
    :class="{ collapsed }"
  >
    <!-- 折叠按钮 -->
    <button class="sidebar-toggle" @click="toggleCollapse">
      <NIcon size="18">
        <BookOutline />
      </NIcon>
    </button>

    <!-- 品牌区 -->
    <div class="sidebar-brand" v-if="!collapsed">
      <div class="brand-icon">
        <NIcon size="28" color="#fff"><BookOutline /></NIcon>
      </div>
      <div class="brand-text">
        <div class="brand-name">墨枢</div>
        <div class="brand-sub">作者的领航员</div>
      </div>
    </div>

    <NDivider style="margin: 0; border-color: rgba(255,255,255,0.06)" />

    <!-- 数据概览 -->
    <div class="sidebar-section" v-if="!collapsed">
      <NSpin :show="loading" size="small">
        <div class="stats-grid">
          <div class="stat-item">
            <span class="stat-value">{{ stats.totalNovels }}</span>
            <span class="stat-label">总书籍</span>
          </div>
          <div class="stat-item">
            <span class="stat-value">{{ stats.totalChapters }}</span>
            <span class="stat-label">总章节</span>
          </div>
          <div class="stat-item">
            <span class="stat-value">{{ formatWordCount(stats.totalWords) }}</span>
            <span class="stat-label">总字数</span>
          </div>
        </div>
      </NSpin>
    </div>

    <NDivider style="margin: 0; border-color: rgba(255,255,255,0.06)" />

    <!-- 阶段分布 -->
    <div class="sidebar-section scrollable" v-if="!collapsed">
      <div class="section-title">各阶段</div>
      <div class="stage-list" v-if="Object.keys(stats.stages).length">
        <div
          v-for="(count, stage) in stats.stages"
          :key="stage"
          class="stage-row"
        >
          <NTag
            :type="(StageColors[stage] || 'default') as any"
            size="small"
            :bordered="false"
          >
            {{ StageLabels[stage] || stage }}
          </NTag>
          <span class="stage-count">{{ count }}</span>
        </div>
      </div>
      <div v-else class="empty-hint">暂无数据</div>
    </div>

    <div class="sidebar-spacer" />

    <!-- 快捷操作 -->
    <div class="sidebar-actions" v-if="!collapsed">
      <NButton
        quaternary
        size="small"
        block
        @click="handleQuickAction('new-novel')"
      >
        <template #icon><NIcon><AddOutline /></NIcon></template>
        新建书目
      </NButton>
      <NButton
        quaternary
        size="small"
        block
        @click="handleQuickAction('refresh')"
      >
        <template #icon><NIcon><RefreshOutline /></NIcon></template>
        刷新列表
      </NButton>
      <NButton
        quaternary
        size="small"
        block
        @click="handleQuickAction('back-home')"
      >
        <template #icon><NIcon><FlashOutline /></NIcon></template>
        返回星际
      </NButton>
    </div>

    <!-- 底部信息 -->
    <div class="sidebar-footer" v-if="!collapsed">
      <span class="footer-text">PlotPilot v1.0</span>
    </div>
  </aside>
</template>

<script lang="ts">
function formatWordCount(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1) + '万'
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k'
  return String(n)
}
</script>

<style scoped>
.stats-sidebar {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  width: 280px;
  background: linear-gradient(180deg, rgba(10, 10, 30, 0.98) 0%, rgba(10, 10, 26, 0.96) 100%);
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  z-index: 100;
  transition: width 0.25s ease;
  backdrop-filter: blur(16px);
}
.stats-sidebar.collapsed {
  width: 56px;
}

/* 折叠按钮 */
.sidebar-toggle {
  position: absolute;
  top: 12px;
  right: -14px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid rgba(255,255,255,0.1);
  background: rgba(15, 15, 35, 0.95);
  color: rgba(255,255,255,0.5);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  z-index: 101;
}
.sidebar-toggle:hover {
  color: #06b6d4;
  border-color: #06b6d4;
  box-shadow: 0 0 8px rgba(6, 182, 212, 0.2);
}

/* 品牌区 */
.sidebar-brand {
  padding: 24px 20px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
}
.brand-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: linear-gradient(135deg, #06b6d4, #6366f1);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 4px 12px rgba(6, 182, 212, 0.3);
}
.brand-text {
  overflow: hidden;
}
.brand-name {
  font-size: 18px;
  font-weight: 700;
  color: #fff;
  letter-spacing: 1px;
}
.brand-sub {
  font-size: 11px;
  color: rgba(255,255,255,0.35);
  margin-top: 2px;
}

/* 数据概览 */
.sidebar-section {
  padding: 12px 16px;
}
.sidebar-section.scrollable {
  flex: 1;
  overflow-y: auto;
}
.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}
.stat-item {
  text-align: center;
  padding: 8px 4px;
}
.stat-value {
  display: block;
  font-size: 16px;
  font-weight: 700;
  color: #06b6d4;
  font-variant-numeric: tabular-nums;
}
.stat-label {
  display: block;
  font-size: 10px;
  color: rgba(255,255,255,0.35);
  margin-top: 2px;
}

/* 阶段分布 */
.section-title {
  font-size: 11px;
  font-weight: 600;
  color: rgba(255,255,255,0.35);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 8px;
  padding: 0 4px;
}
.stage-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.stage-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 3px 4px;
  border-radius: 4px;
  transition: background 0.15s;
}
.stage-row:hover {
  background: rgba(255,255,255,0.03);
}
.stage-count {
  font-size: 12px;
  color: rgba(255,255,255,0.45);
  font-variant-numeric: tabular-nums;
}
.empty-hint {
  text-align: center;
  font-size: 12px;
  color: rgba(255,255,255,0.2);
  padding: 16px 0;
}

/* 快捷操作 */
.sidebar-actions {
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.sidebar-actions :deep(.n-button) {
  justify-content: flex-start;
  color: rgba(255,255,255,0.55);
}
.sidebar-actions :deep(.n-button:hover) {
  color: #06b6d4;
  background: rgba(6, 182, 212, 0.06);
}

/* 底部 */
.sidebar-spacer {
  flex: 0 0 auto;
}
.sidebar-footer {
  padding: 12px 16px;
  border-top: 1px solid rgba(255,255,255,0.06);
}
.footer-text {
  font-size: 10px;
  color: rgba(255,255,255,0.2);
}

/* 折叠态 */
.collapsed .sidebar-brand,
.collapsed .sidebar-section,
.collapsed .sidebar-actions,
.collapsed .sidebar-footer,
.collapsed .sidebar-spacer {
  display: none;
}
</style>
