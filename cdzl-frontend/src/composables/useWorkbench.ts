/**
 * useWorkbench — PlotPilot unified workbench composable
 * Shared logic for the three-panel writing workbench
 */
import { ref, computed, watch, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAdaptivePolling } from './use-adaptive-polling'
import { chapterApi } from '@/api/plot-chapter'
import { novelApi } from '@/api/plot-novel'

export interface WorkbenchState {
  novelId: string
  chapters: any[]
  activeChapterId: string | null
  loading: boolean
  chapterLoading: boolean
}

export interface WorkbenchStats {
  totalWords: number
  completedChapters: number
  totalChapters: number
  completionRate: number
  avgWordsPerChapter: number
}

export function useWorkbench() {
  const route = useRoute()
  const router = useRouter()

  const novelId = computed(() => route.params.novelId as string)
  const novel = ref<any>(null)
  const chapters = ref<any[]>([])
  const activeChapter = ref<any>(null)
  const loading = ref(true)
  const chapterLoading = ref(false)

  // Split sizes
  const leftSize = ref(0.18)
  const centerSize = ref(0.60)
  const rightSize = ref(0.22)
  const rightCollapsed = ref(false)

  // Stats
  const stats = computed<WorkbenchStats>(() => {
    const totalWords = chapters.value.reduce((s: number, c: any) => s + (c.wordCount || 0), 0)
    const completed = chapters.value.filter((c: any) => c.status === 'completed').length
    const total = chapters.value.length
    return {
      totalWords,
      completedChapters: completed,
      totalChapters: total,
      completionRate: total ? Math.round((completed / total) * 100) : 0,
      avgWordsPerChapter: total ? Math.round(totalWords / total) : 0,
    }
  })

  // Navigation panel map
  const panelRoutes: Record<string, string> = {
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
  }

  async function fetchNovel() {
    try {
      novel.value = await novelApi.get(novelId.value)
    } catch {
      console.error('Failed to fetch novel info')
    }
  }

  async function fetchChapters() {
    loading.value = true
    try {
      const list = await chapterApi.list(novelId.value)
      chapters.value = list.map((ch: any) => ({
        id: ch.id,
        chapterNumber: ch.chapterNumber,
        title: ch.title,
        status: ch.status,
        wordCount: ch.wordCount,
      }))
    } catch {
      chapters.value = []
    } finally {
      loading.value = false
    }
  }

  async function selectChapter(item: any) {
    chapterLoading.value = true
    try {
      activeChapter.value = await chapterApi.get(novelId.value, item.id)
    } catch {
      console.error('Failed to load chapter')
    } finally {
      chapterLoading.value = false
    }
  }

  async function createChapter() {
    const nextNum = chapters.value.length + 1
    try {
      const ch = await chapterApi.create(novelId.value, {
        title: `第 ${nextNum} 章`,
        chapterNumber: nextNum,
      })
      await fetchChapters()
      await selectChapter({ id: ch.id })
    } catch {
      console.error('Failed to create chapter')
    }
  }

  function navigateTo(panel: string) {
    if (panelRoutes[panel]) {
      router.push(panelRoutes[panel])
    }
  }

  function goBack() {
    router.push('/plot')
  }

  function toggleRightPanel() {
    rightCollapsed.value = !rightCollapsed.value
    if (rightCollapsed.value) {
      rightSize.value = 0.02
    } else {
      rightSize.value = 0.22
    }
  }

  return {
    novelId, novel, chapters, activeChapter, loading, chapterLoading,
    leftSize, centerSize, rightSize, rightCollapsed,
    stats,
    fetchNovel, fetchChapters, selectChapter, createChapter,
    navigateTo, goBack, toggleRightPanel,
  }
}
