<script setup lang="ts">
/**
 * PlotPilot 工作台 — 原版 Workbench.vue 1:1 复刻
 * 布局：StatsTopBar + n-split（章节目录 | 编辑区 | 工具面板）
 * 
 * v4.6.0 对齐增强：
 * - useWorkbench composable（提取状态逻辑）
 * - workbenchRefreshStore（软刷新信号）
 * - deskEvents（跨组件事件总线）
 * - layoutDensity 常量（分割比例）
 */
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NSplit, NSpin, useMessage } from 'naive-ui'
import StatsTopBar from '@/components/plot/stats/StatsTopBar.vue'
import ChapterList from '@/components/plot/workbench/ChapterList.vue'
import type { ChapterItem } from '@/components/plot/workbench/ChapterList.vue'
import WorkArea from '@/components/plot/workbench/WorkArea.vue'
import SettingsPanel from '@/components/plot/workbench/SettingsPanel.vue'
import { useWorkbench } from '@/composables/useWorkbench'
import { useWorkbenchRefreshStore } from '@/stores/workbenchRefreshStore'
import {
  WORKBENCH_CHAPTER_DESK_CHANGE_EVENT,
  WORKBENCH_OPEN_SETTINGS_PANEL_EVENT,
  isWorkbenchSettingsPanelName,
} from '@/workbench/deskEvents'

const route = useRoute()
const router = useRouter()
const message = useMessage()

const novelId = computed(() => route.params.novelId as string)

// 工作台核心状态
const wb = useWorkbench(novelId)
const refreshStore = useWorkbenchRefreshStore()

// 统计
const totalWords = computed(() =>
  wb.chapters.value.reduce((s, c) => s + (c.wordCount || 0), 0),
)
const completedChapters = computed(() =>
  wb.chapters.value.filter(c => c.status === 'completed').length,
)
const completionRate = computed(() =>
  wb.chapters.value.length
    ? Math.round((completedChapters.value / wb.chapters.value.length) * 100)
    : 0,
)
const avgWords = computed(() =>
  wb.chapters.value.length
    ? Math.round(totalWords.value / wb.chapters.value.length)
    : 0,
)

// 跨组件事件监听
const onChapterDeskChange = () => wb.refreshChapters()
const onOpenSettingsPanel = (e: Event) => {
  const panel = (e as CustomEvent).detail?.panel
  if (panel && isWorkbenchSettingsPanelName(panel)) {
    wb.setRightPanel(panel)
    if (wb.rightCollapsed.value) wb.toggleRight()
  }
}

onMounted(() => {
  wb.loadDesk()
  window.addEventListener(WORKBENCH_CHAPTER_DESK_CHANGE_EVENT, onChapterDeskChange)
  window.addEventListener(WORKBENCH_OPEN_SETTINGS_PANEL_EVENT, onOpenSettingsPanel)
})

onUnmounted(() => {
  window.removeEventListener(WORKBENCH_CHAPTER_DESK_CHANGE_EVENT, onChapterDeskChange)
  window.removeEventListener(WORKBENCH_OPEN_SETTINGS_PANEL_EVENT, onOpenSettingsPanel)
})

const handleBack = () => router.push('/plot')
</script>

<template>
  <div class="plot-workbench">
    <!-- 顶栏统计 -->
    <StatsTopBar
      v-if="wb.bookTitle.value"
      :novel-title="wb.bookTitle.value"
      :novel-id="novelId"
      :total-words="totalWords"
      :completed-chapters="completedChapters"
      :total-chapters="wb.chapters.value.length"
      :completion-rate="completionRate"
      :avg-words-per-chapter="avgWords"
      @back="handleBack"
      @export="message.info('导出功能即将上线')"
      @settings="message.info('设置即将上线')"
    />

    <!-- 加载遮罩 -->
    <NSpin :show="wb.pageLoading.value" class="wb-spin">
      <div class="workbench-body">
        <NSplit
          :default-size="0.165"
          :min="[0.12, 0.42]"
          :max="[0.28, 0.78]"
          style="height: 100%"
        >
          <!-- 左栏：章节列表 -->
          <template #1>
            <ChapterList
              :chapters="wb.chapters.value"
              :active-chapter-id="wb.currentChapterId.value"
              :loading="wb.pageLoading.value"
              :novel-id="novelId"
              @select="wb.handleChapterSelect"
              @create="wb.createChapter"
            />
          </template>

          <!-- 中栏：编辑区 -->
          <template #2>
            <NSpin :show="wb.chapterLoading.value">
              <WorkArea
                :novel-id="novelId"
                :chapter="{
                  id: wb.currentChapterId.value || '',
                  novelId: novelId,
                  chapterNumber: wb.currentChapterNumber.value || 0,
                  title: '',
                  content: wb.chapterContent.value,
                  createdAt: '',
                  updatedAt: '',
                }"
                @refresh="wb.refreshChapters"
              />
            </NSpin>
          </template>
        </NSplit>

        <!-- 右栏：工具面板（与左中分离以支持固定折叠） -->
        <SettingsPanel
          :novel-id="novelId"
          :collapsed="wb.rightCollapsed.value"
          @toggle-collapse="wb.toggleRight"
          @navigate="wb.setRightPanel"
        />
      </div>
    </NSpin>
  </div>
</template>

<style scoped>
.plot-workbench {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #0a0a1a;
}

.wb-spin {
  flex: 1;
  overflow: hidden;
}

.workbench-body {
  height: 100%;
  display: flex;
  overflow: hidden;
}

/* n-split 暗色覆盖 */
::deep(.n-split) {
  background: transparent !important;
  flex: 1;
}
::deep(.n-split__resize-trigger) {
  background: rgba(255, 255, 255, 0.03) !important;
}
::deep(.n-split__resize-trigger:hover) {
  background: rgba(6, 182, 212, 0.15) !important;
}
::deep(.n-split-pane) {
  background: transparent !important;
}
</style>
