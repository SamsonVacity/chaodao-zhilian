/**
 * Chapter Store — PlotPilot chapter writing state
 * Manages chapter drafts, auto-save, and writing sessions
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface ChapterWritingState {
  novelId: string
  chapterId: string
  title: string
  content: string
  chapterNumber: number
  wordCount: number
  isDirty: boolean
  lastSaved: number
  autoSaveInterval: number  // ms
  status: 'draft' | 'writing' | 'reviewing' | 'completed'
}

export interface AutoSaveSlot {
  novelId: string
  chapterId: string
  content: string
  timestamp: number
  version: number
}

export const useChapterStore = defineStore('plot-chapter-writing', () => {
  const current = ref<ChapterWritingState | null>(null)
  const autoSaveSlots = ref<Map<string, AutoSaveSlot[]>>(new Map())  // keyed by chapterId
  const wordCountGoal = ref(3000)

  const isWriting = computed(() => current.value?.status === 'writing')
  const currentWordCount = computed(() => current.value?.wordCount ?? 0)
  const wordCountProgress = computed(() =>
    wordCountGoal.value > 0
      ? Math.min(100, Math.round((currentWordCount.value / wordCountGoal.value) * 100))
      : 0
  )

  function startChapter(novelId: string, chapterId: string, chapterNumber: number, title: string, content = '') {
    current.value = {
      novelId,
      chapterId,
      title,
      content,
      chapterNumber,
      wordCount: content.length,
      isDirty: false,
      lastSaved: Date.now(),
      autoSaveInterval: 15000,
      status: 'writing',
    }
  }

  function updateContent(content: string) {
    if (!current.value) return
    current.value.content = content
    current.value.wordCount = content.length
    current.value.isDirty = true
  }

  function setClean() {
    if (!current.value) return
    current.value.isDirty = false
    current.value.lastSaved = Date.now()
  }

  function saveAutoVersion() {
    if (!current.value) return
    const key = current.value.chapterId
    const slots = autoSaveSlots.value.get(key) || []
    slots.push({
      novelId: current.value.novelId,
      chapterId: current.value.chapterId,
      content: current.value.content,
      timestamp: Date.now(),
      version: slots.length + 1,
    })
    // Keep max 10 versions
    if (slots.length > 10) slots.shift()
    autoSaveSlots.value.set(key, slots)
  }

  function getAutoVersions(chapterId: string): AutoSaveSlot[] {
    return autoSaveSlots.value.get(chapterId) || []
  }

  function restoreAutoVersion(chapterId: string, version: number): AutoSaveSlot | null {
    const slots = autoSaveSlots.value.get(chapterId) || []
    return slots.find(s => s.version === version) || null
  }

  function closeChapter() {
    current.value = null
  }

  function setWordCountGoal(count: number) {
    wordCountGoal.value = count
  }

  function clearAutoSaves(chapterId?: string) {
    if (chapterId) {
      autoSaveSlots.value.delete(chapterId)
    } else {
      autoSaveSlots.value.clear()
    }
  }

  return {
    current, autoSaveSlots, wordCountGoal,
    isWriting, currentWordCount, wordCountProgress,
    startChapter, updateContent, setClean, saveAutoVersion,
    getAutoVersions, restoreAutoVersion, closeChapter,
    setWordCountGoal, clearAutoSaves,
  }
})
