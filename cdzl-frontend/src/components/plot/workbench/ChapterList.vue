<script setup lang="ts">
/**
 * PlotPilot 章节列表 — 左侧面板
 * 支持平铺视图与树形视图切换
 */
import { ref, computed } from 'vue'
import { NButton, NIcon, NSpin, NEmpty, NTag } from 'naive-ui'
import {
  ListOutline, GitBranchOutline, AddOutline,
  CheckmarkCircleOutline, DocumentTextOutline
} from '@vicons/ionicons5'

export interface ChapterItem {
  id: string
  chapterNumber: number
  title: string
  status?: string
  wordCount?: number
}

const props = defineProps<{
  chapters: ChapterItem[]
  activeChapterId?: string
  loading?: boolean
  novelId: string
}>()

const emit = defineEmits<{
  (e: 'select', chapter: ChapterItem): void
  (e: 'create'): void
}>()

const viewMode = ref<'list' | 'tree'>('list')
const pageSize = 20
const showCount = ref(pageSize)

const displayedChapters = computed(() =>
  props.chapters.slice(0, showCount.value)
)

const hasMore = computed(() =>
  showCount.value < props.chapters.length
)

const loadMore = () => {
  showCount.value += pageSize
}

const statusLabel = (s?: string) => {
  const m: Record<string, string> = {
    draft: '草稿', writing: '写作中',
    reviewing: '评审中', completed: '已完成'
  }
  return m[s || ''] || s || '草稿'
}

const statusType = (s?: string) => {
  const m: Record<string, any> = {
    completed: 'success', writing: 'warning',
    reviewing: 'info'
  }
  return m[s || ''] || 'default'
}
</script>

<template>
  <aside class="chapter-list-panel">
    <!-- 面板头 -->
    <div class="panel-header">
      <span class="panel-title">章节列表（{{ chapters.length }}）</span>
      <div class="header-actions">
        <NButton quaternary size="tiny" @click="viewMode = 'list'" :type="viewMode === 'list' ? 'primary' : 'default'">
          <template #icon><NIcon size="14"><ListOutline /></NIcon></template>
        </NButton>
        <NButton quaternary size="tiny" @click="viewMode = 'tree'" :type="viewMode === 'tree' ? 'primary' : 'default'">
          <template #icon><NIcon size="14"><GitBranchOutline /></NIcon></template>
        </NButton>
        <NButton quaternary size="tiny" @click="emit('create')">
          <template #icon><NIcon size="14"><AddOutline /></NIcon></template>
        </NButton>
      </div>
    </div>

    <!-- 章节列表 -->
    <div class="panel-body">
      <NSpin :show="loading" size="small">
        <!-- 平铺视图 -->
        <div v-if="viewMode === 'list'" class="chapter-items">
          <div
            v-for="ch in displayedChapters"
            :key="ch.id"
            class="chapter-item"
            :class="{ active: ch.id === activeChapterId }"
            @click="emit('select', ch)"
          >
            <span class="ch-num">{{ ch.chapterNumber }}</span>
            <div class="ch-info">
              <span class="ch-title">{{ ch.title || `第 ${ch.chapterNumber} 章` }}</span>
              <span class="ch-meta">
                <NTag :type="statusType(ch.status) as any" size="tiny" :bordered="false">
                  {{ statusLabel(ch.status) }}
                </NTag>
                <span v-if="ch.wordCount" class="ch-words">{{ ch.wordCount }} 字</span>
              </span>
            </div>
            <CheckmarkCircleOutline v-if="ch.status === 'completed'" class="ch-done-icon" />
          </div>

          <!-- 加载更多 -->
          <div v-if="hasMore" class="load-more" @click="loadMore">
            加载更多（+{{ Math.min(pageSize, chapters.length - showCount) }}）...
          </div>
        </div>

        <!-- 树形视图（后续实现 StoryStructureTree） -->
        <div v-else class="tree-placeholder">
          <NEmpty description="叙事结构树即将上线" size="small" />
        </div>
      </NSpin>
    </div>
  </aside>
</template>

<style scoped>
.chapter-list-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: transparent;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  flex-shrink: 0;
}
.panel-title {
  font-size: 12px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.4);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.panel-body {
  flex: 1;
  overflow-y: auto;
  padding: 4px 0;
}

/* 章节列表项 */
.chapter-items {
  display: flex;
  flex-direction: column;
}

.chapter-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  cursor: pointer;
  transition: all 0.15s;
  border-left: 2px solid transparent;
  user-select: none;
}
.chapter-item:hover {
  background: rgba(255, 255, 255, 0.03);
}
.chapter-item.active {
  background: rgba(6, 182, 212, 0.06);
  border-left-color: #06b6d4;
}

.ch-num {
  font-size: 11px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.25);
  min-width: 24px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.ch-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.ch-title {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.75);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chapter-item.active .ch-title {
  color: #06b6d4;
}

.ch-meta {
  display: flex;
  align-items: center;
  gap: 6px;
}
.ch-words {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.25);
}

.ch-done-icon {
  width: 14px;
  height: 14px;
  color: #10b981;
  flex-shrink: 0;
}

/* 加载更多 */
.load-more {
  text-align: center;
  padding: 12px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.3);
  cursor: pointer;
  transition: color 0.15s;
}
.load-more:hover {
  color: #06b6d4;
}

/* 树形占位 */
.tree-placeholder {
  padding: 32px 16px;
}
</style>
