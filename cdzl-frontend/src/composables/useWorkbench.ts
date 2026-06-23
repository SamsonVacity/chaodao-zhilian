/**
 * 工作台核心状态管理器
 * 原版 PlotPilot 4.6.0 useWorkbench 移植
 *
 * 管理：书名、章节列表、当前章节、加载状态、右栏面板
 */
import { ref, computed, shallowRef } from 'vue'
import type { Ref, ComputedRef } from 'vue'
import { novelApi, type Novel } from '@/api/plot-novel'
import { chapterApi, type Chapter } from '@/api/plot-chapter'
import { useWorkbenchRefreshStore } from '@/stores/workbenchRefreshStore'
import { WORKBENCH_CHAPTER_DESK_CHANGE_EVENT } from '@/workbench/deskEvents'

export interface ChapterItem {
  id: string
  chapterNumber: number
  title: string
  status?: string
  wordCount?: number
}

export interface UseWorkbenchReturn {
  // 状态
  bookTitle: ComputedRef<string>
  chapters: Ref<ChapterItem[]>
  currentChapterId: Ref<string | null>
  currentChapterNumber: Ref<number | null>
  chapterContent: Ref<string>
  chapterLoading: Ref<boolean>
  pageLoading: Ref<boolean>
  rightPanel: Ref<string>
  rightCollapsed: Ref<boolean>
  bookMeta: Ref<{ has_bible: boolean; has_outline: boolean }>

  // 方法
  loadDesk: () => Promise<void>
  goToChapter: (id: string, chapterNumber?: number) => Promise<void>
  handleChapterSelect: (item: ChapterItem) => Promise<void>
  createChapter: () => Promise<void>
  setRightPanel: (panel: string) => void
  toggleRight: () => void
  refreshChapters: () => Promise<void>
}

export function useWorkbench(novelId: Ref<string>): UseWorkbenchReturn {
  const novel = shallowRef<Novel | null>(null)
  const chapters = ref<ChapterItem[]>([])
  const currentChapterId = ref<string | null>(null)
  const currentChapterNumber = ref<number | null>(null)
  const chapterContent = ref('')
  const chapterLoading = ref(false)
  const pageLoading = ref(true)
  const rightPanel = ref('context')
  const rightCollapsed = ref(
    localStorage.getItem('plotpilot.rightPanel.collapsed') === 'true',
  )
  const bookMeta = ref({ has_bible: false, has_outline: false })

  const bookTitle = computed(() => novel.value?.title || '')

  const refreshStore = useWorkbenchRefreshStore()

  async function loadDesk() {
    pageLoading.value = true
    try {
      const [novelData, chapterList] = await Promise.all([
        novelApi.get(novelId.value),
        chapterApi.list(novelId.value),
      ])
      novel.value = novelData
      bookMeta.value = {
        has_bible: !!(novelData as any).has_bible,
        has_outline: !!(novelData as any).has_outline,
      }

      chapters.value = chapterList.map(ch => ({
        id: ch.id,
        chapterNumber: ch.chapterNumber,
        title: ch.title,
        status: ch.status,
        wordCount: ch.wordCount,
      }))

      refreshStore.bumpAfterChapterDeskChange()
    } catch {
      console.error('Failed to load desk')
    } finally {
      pageLoading.value = false
    }
  }

  async function goToChapter(id: string, chapterNumber?: number) {
    chapterLoading.value = true
    currentChapterId.value = id
    if (chapterNumber !== undefined) currentChapterNumber.value = chapterNumber

    try {
      const ch = await chapterApi.get(novelId.value, id)
      chapterContent.value = ch.content || ''
      if (chapterNumber === undefined) {
        currentChapterNumber.value = ch.chapterNumber
      }
    } catch {
      // 404: 自动创建空章节
      try {
        const ensured = await chapterApi.ensure(
          novelId.value,
          chapterNumber || 1,
          { title: `第 ${chapterNumber || 1} 章` },
        )
        if (ensured) {
          currentChapterId.value = ensured.id
          chapterContent.value = ensured.content || ''
          currentChapterNumber.value = ensured.chapterNumber
          await refreshChapters()
        }
      } catch {
        chapterContent.value = ''
      }
    } finally {
      chapterLoading.value = false
    }
  }

  async function handleChapterSelect(item: ChapterItem) {
    await goToChapter(item.id, item.chapterNumber)
  }

  async function createChapter() {
    const nextNum =
      chapters.value.length > 0
        ? Math.max(...chapters.value.map(c => c.chapterNumber)) + 1
        : 1
    try {
      const ch = await chapterApi.create(novelId.value, {
        title: `第 ${nextNum} 章`,
        chapterNumber: nextNum,
      })
      await refreshChapters()
      await handleChapterSelect({
        id: ch.id,
        chapterNumber: ch.chapterNumber,
        title: ch.title,
      })
    } catch {
      console.error('Failed to create chapter')
    }
  }

  function setRightPanel(panel: string) {
    rightPanel.value = panel
  }

  function toggleRight() {
    rightCollapsed.value = !rightCollapsed.value
    localStorage.setItem(
      'plotpilot.rightPanel.collapsed',
      String(rightCollapsed.value),
    )
  }

  async function refreshChapters() {
    try {
      const list = await chapterApi.list(novelId.value)
      chapters.value = list.map(ch => ({
        id: ch.id,
        chapterNumber: ch.chapterNumber,
        title: ch.title,
        status: ch.status,
        wordCount: ch.wordCount,
      }))

      // 触发软刷新
      refreshStore.bumpAfterChapterDeskChange()

      // 广播桌面变更事件
      window.dispatchEvent(
        new CustomEvent(WORKBENCH_CHAPTER_DESK_CHANGE_EVENT),
      )
    } catch {
      console.error('Failed to refresh chapters')
    }
  }

  return {
    bookTitle,
    chapters,
    currentChapterId,
    currentChapterNumber,
    chapterContent,
    chapterLoading,
    pageLoading,
    rightPanel,
    rightCollapsed,
    bookMeta,

    loadDesk,
    goToChapter,
    handleChapterSelect,
    createChapter,
    setRightPanel,
    toggleRight,
    refreshChapters,
  }
}
