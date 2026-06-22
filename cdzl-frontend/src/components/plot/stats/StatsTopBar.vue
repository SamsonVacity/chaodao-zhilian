<script setup lang="ts">
/**
 * PlotPilot 工作台顶栏
 * 原版 StatsTopBar 的 1:1 复刻 — Naive UI + 暗色星空主题
 */
import { computed, h } from 'vue'
import { useRouter } from 'vue-router'
import {
  NIcon, NButton, NDropdown, NTag, NSpace
} from 'naive-ui'
import type { DropdownOption } from 'naive-ui'
import {
  ArrowBackOutline, FlashOutline, DownloadOutline,
  SettingsOutline, CodeSlashOutline, LibraryOutline,
  DocumentTextOutline, GitNetworkOutline,
  MapOutline
} from '@vicons/ionicons5'

const props = defineProps<{
  novelTitle: string
  novelId: string
  totalWords?: number
  completedChapters?: number
  totalChapters?: number
  completionRate?: number
  avgWordsPerChapter?: number
  lastUpdated?: string
}>()

const emit = defineEmits<{
  (e: 'back'): void
  (e: 'export'): void
  (e: 'settings'): void
  (e: 'ai-console'): void
  (e: 'prompt-plaza'): void
}>()

const router = useRouter()

const aiToolsOptions: DropdownOption[] = [
  {
    key: 'ai-console',
    label: 'AI 控制台',
    icon: () => h(NIcon, null, () => h(CodeSlashOutline))
  },
  {
    key: 'prompt-plaza',
    label: '提示词广场',
    icon: () => h(NIcon, null, () => h(LibraryOutline))
  }
]

const graphOptions: DropdownOption[] = [
  {
    key: 'character-graph',
    label: '人物关系图',
    icon: () => h(NIcon, null, () => h(GitNetworkOutline))
  },
  {
    key: 'location-graph',
    label: '地点关系图',
    icon: () => h(NIcon, null, () => h(MapOutline))
  }
]

const handleAiToolSelect = (key: string) => {
  if (key === 'ai-console') emit('ai-console')
  if (key === 'prompt-plaza') emit('prompt-plaza')
}

const handleGraphSelect = (key: string) => {
  router.push(`/plot/book/${props.novelId}/${key}`)
}

const completeness = computed(() => {
  if (!props.totalChapters || !props.completedChapters) return '0%'
  return Math.round((props.completedChapters / props.totalChapters) * 100) + '%'
})
</script>

<template>
  <header class="stats-topbar">
    <div class="topbar-left">
      <!-- 返回按钮 -->
      <NButton
        quaternary
        size="small"
        circle
        @click="emit('back')"
        class="back-btn"
      >
        <template #icon><NIcon><ArrowBackOutline /></NIcon></template>
      </NButton>

      <!-- 书籍标题 -->
      <span class="novel-title">{{ novelTitle }}</span>

      <!-- AI 工具下拉 -->
      <NDropdown
        trigger="click"
        :options="aiToolsOptions"
        @select="handleAiToolSelect"
      >
        <NButton quaternary size="small" class="ai-tools-btn">
          <template #icon><NIcon><FlashOutline /></NIcon></template>
          AI 工具
        </NButton>
      </NDropdown>
    </div>

    <!-- 中间统计栏 -->
    <div class="topbar-center">
      <div class="stat-chip">
        <DocumentTextOutline class="stat-icon" />
        <span class="stat-val">{{ (totalWords || 0).toLocaleString() }}</span>
        <span class="stat-lbl">总字数</span>
      </div>
      <div class="stat-chip">
        <span class="stat-val">{{ completedChapters || 0 }}/{{ totalChapters || 0 }}</span>
        <span class="stat-lbl">完成章节</span>
      </div>
      <div class="stat-chip">
        <span class="stat-val">{{ completeness }}</span>
        <span class="stat-lbl">完成率</span>
      </div>
      <div class="stat-chip">
        <span class="stat-val">{{ avgWordsPerChapter || 0 }}</span>
        <span class="stat-lbl">平均字数/章</span>
      </div>
      <div class="stat-chip" v-if="lastUpdated">
        <span class="stat-val">{{ lastUpdated }}</span>
        <span class="stat-lbl">最后更新</span>
      </div>
    </div>

    <!-- 右侧操作 -->
    <div class="topbar-right">
      <NDropdown trigger="click" :options="graphOptions" @select="handleGraphSelect">
        <NButton quaternary size="small">
          <template #icon><NIcon><GitNetworkOutline /></NIcon></template>
          图谱
        </NButton>
      </NDropdown>
      <NButton quaternary size="small" @click="emit('export')">
        <template #icon><NIcon><DownloadOutline /></NIcon></template>
        导出
      </NButton>
      <NButton quaternary size="small" circle @click="emit('settings')">
        <template #icon><NIcon><SettingsOutline /></NIcon></template>
      </NButton>
    </div>
  </header>
</template>

<style scoped>
.stats-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 52px;
  padding: 0 16px;
  background: linear-gradient(
    90deg,
    rgba(6, 182, 212, 0.04) 0%,
    rgba(99, 102, 241, 0.04) 50%,
    rgba(6, 182, 212, 0.04) 100%
  );
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(12px);
  flex-shrink: 0;
  gap: 16px;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.back-btn {
  color: rgba(255, 255, 255, 0.55) !important;
}
.back-btn:hover {
  color: #06b6d4 !important;
  background: rgba(6, 182, 212, 0.08) !important;
}

.novel-title {
  font-size: 15px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.85);
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-tools-btn {
  color: rgba(255, 255, 255, 0.45) !important;
  font-size: 12px;
}
.ai-tools-btn:hover {
  color: #06b6d4 !important;
}

/* 中间统计 */
.topbar-center {
  display: flex;
  align-items: center;
  gap: 24px;
  flex: 1;
  justify-content: center;
  overflow: hidden;
}

.stat-chip {
  display: flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.stat-icon {
  width: 14px;
  height: 14px;
  color: rgba(255, 255, 255, 0.3);
}
.stat-val {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.75);
  font-variant-numeric: tabular-nums;
}
.stat-lbl {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.3);
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

/* 右侧 */
.topbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.topbar-right :deep(.n-button) {
  color: rgba(255, 255, 255, 0.45) !important;
}
.topbar-right :deep(.n-button:hover) {
  color: rgba(255, 255, 255, 0.75) !important;
}

/* 响应式 — 缩小统计间距 */
@media (max-width: 1200px) {
  .topbar-center { gap: 16px; }
}
@media (max-width: 992px) {
  .topbar-center { display: none; }
  .novel-title { max-width: 120px; }
}
</style>
