<script setup lang="ts">
/**
 * PlotPilot 工作台 — 原版 Workbench.vue 的 1:1 复刻
 * 布局：StatsTopBar + n-split（章节目录 | 编辑区 | 工具面板）
 */
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NSplit, NButton, NIcon, NSpin, NEmpty, useMessage } from 'naive-ui'
import { AddOutline } from '@vicons/ionicons5'
import StatsTopBar from '@/components/plot/stats/StatsTopBar.vue'
import ChapterList from '@/components/plot/workbench/ChapterList.vue'
import type { ChapterItem } from '@/components/plot/workbench/ChapterList.vue'
import WorkArea from '@/components/plot/workbench/WorkArea.vue'
import SettingsPanel from '@/components/plot/workbench/SettingsPanel.vue'
import { novelApi, type Novel } from '@/api/plot-novel'
import { chapterApi, type Chapter } from '@/api/plot-chapter'

const route = useRoute()
const router = useRouter()
const message = useMessage()

const novelId = computed(() => route.params.novelId as string)

const novel = ref<Novel | null>(null)
const chapters = ref<ChapterItem[]>([])
const activeChapter = ref<Chapter | null>(null)
const loading = ref(true)
const chapterLoading = ref(false)

// 面板折叠
const rightCollapsed = ref(false)
const splitSizes = ref([0.18, 0.60, 0.22])

// 加载小说信息
const fetchNovel = async () => {
  try {
    novel.value = await novelApi.get(novelId.value)
  } catch {
    message.error('获取小说信息失败')
  }
}

// 加载章节列表
const fetchChapters = async () => {
  loading.value = true
  try {
    const list = await chapterApi.list(novelId.value)
    chapters.value = list.map(ch => ({
      id: ch.id,
      chapterNumber: ch.chapterNumber,
      title: ch.title,
      status: ch.status,
      wordCount: ch.wordCount
    }))
  } catch {
    message.error('获取章节列表失败')
    chapters.value = []
  } finally {
    loading.value = false
  }
}

// 选择章节
const handleSelectChapter = async (item: ChapterItem) => {
  chapterLoading.value = true
  try {
    activeChapter.value = await chapterApi.get(novelId.value, item.id)
  } catch {
    message.error('获取章节内容失败')
  } finally {
    chapterLoading.value = false
  }
}

// 创建新章节
const handleCreateChapter = async () => {
  if (!novelId.value) return
  const nextNum = chapters.value.length + 1
  try {
    const ch = await chapterApi.create(novelId.value, {
      title: `第 ${nextNum} 章`,
      chapterNumber: nextNum
    })
    message.success(`第 ${nextNum} 章已创建`)
    await fetchChapters()
    await handleSelectChapter({ id: ch.id, chapterNumber: ch.chapterNumber, title: ch.title })
  } catch {
    message.error('创建章节失败')
  }
}

// 导航
const handleNavigate = (panel: string) => {
  const rMap: Record<string, string> = {
    bible: `/plot/novel/${novelId.value}/bible`,
    world: `/plot/novel/${novelId.value}/world`,
    knowledge: `/plot/novel/${novelId.value}/knowledge`,
    characters: `/plot/novel/${novelId.value}/bible`,
    props: `/plot/novel/${novelId.value}/props`,
    generation: `/plot/novel/${novelId.value}/generation`,
    autopilot: `/plot/novel/${novelId.value}/autopilot`,
    guardrails: `/plot/novel/${novelId.value}/guardrails`,
    manuscript: `/plot/novel/${novelId.value}/manuscript`,
    foreshadow: `/plot/novel/${novelId.value}/planning`,
    evolution: `/plot/novel/${novelId.value}/evolution`,
    context: `/plot/novel/${novelId.value}/workbench`,
    dashboard: `/plot/novel/${novelId.value}/planning`,
  }
  if (rMap[panel]) router.push(rMap[panel])
}

// 统计计算
const totalWords = computed(() =>
  chapters.value.reduce((s, c) => s + (c.wordCount || 0), 0)
)
const completedChapters = computed(() =>
  chapters.value.filter(c => c.status === 'completed').length
)
const completionRate = computed(() =>
  chapters.value.length
    ? Math.round((completedChapters.value / chapters.value.length) * 100)
    : 0
)
const avgWords = computed(() =>
  chapters.value.length
    ? Math.round(totalWords.value / chapters.value.length)
    : 0
)

const handleBack = () => router.push('/plot')

onMounted(() => {
  fetchNovel()
  fetchChapters()
})
</script>

<template>
  <div class="plot-workbench">
    <!-- 顶栏 -->
    <StatsTopBar
      v-if="novel"
      :novel-title="novel.title"
      :novel-id="novelId"
      :total-words="totalWords"
      :completed-chapters="completedChapters"
      :total-chapters="chapters.length"
      :completion-rate="completionRate"
      :avg-words-per-chapter="avgWords"
      @back="handleBack"
      @export="message.info('导出功能即将上线')"
      @settings="message.info('设置即将上线')"
    />

    <!-- 三栏分割 -->
    <div class="workbench-body">
      <NSplit
        v-model:size="splitSizes"
        :min="[0.08, 0.35, rightCollapsed ? 0.02 : 0.12]"
        :max="[0.30, 0.70, 0.35]"
        style="height: 100%"
      >
        <!-- 左：章节列表 -->
        <template #0>
          <ChapterList
            :chapters="chapters"
            :active-chapter-id="activeChapter?.id"
            :loading="loading"
            :novel-id="novelId"
            @select="handleSelectChapter"
            @create="handleCreateChapter"
          />
        </template>

        <!-- 中：编辑区 -->
        <template #1>
          <NSpin :show="chapterLoading">
            <WorkArea
              :novel-id="novelId"
              :chapter="activeChapter"
              @refresh="fetchChapters"
            />
          </NSpin>
        </template>

        <!-- 右：工具面板 -->
        <template #2>
          <SettingsPanel
            :novel-id="novelId"
            :collapsed="rightCollapsed"
            @toggle-collapse="rightCollapsed = !rightCollapsed"
            @navigate="handleNavigate"
          />
        </template>
      </NSplit>
    </div>
  </div>
</template>

<style scoped>
.plot-workbench {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #0a0a1a;
}

.workbench-body {
  flex: 1;
  overflow: hidden;
}

/* n-split 暗色覆盖 */
:deep(.n-split) {
  background: transparent !important;
}
:deep(.n-split__resize-trigger) {
  background: rgba(255, 255, 255, 0.03) !important;
}
:deep(.n-split__resize-trigger:hover) {
  background: rgba(6, 182, 212, 0.15) !important;
}
:deep(.n-split-pane) {
  background: transparent !important;
}
</style>
