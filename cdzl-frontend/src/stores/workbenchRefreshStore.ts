import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * 工作台「软刷新」信号存储
 * 不触发整页 remount，只驱动各面板重新拉取数据。
 * 原版 PlotPilot 4.6.0 移植
 */
export const useWorkbenchRefreshStore = defineStore('workbenchRefresh', () => {
  const foreshadowTick = ref(0)
  const chroniclesTick = ref(0)
  /** 通用刷新信号：知识库、故事线、宏观提示等统一监听 */
  const deskTick = ref(0)

  function bumpForeshadowLedger() { foreshadowTick.value += 1 }
  function bumpChronicles() { chroniclesTick.value += 1 }
  function bumpDesk() { deskTick.value += 1 }

  /** 章节落库或结构变化后：伏笔、编年史、知识库、故事线等同源刷新 */
  function bumpAfterChapterDeskChange() {
    bumpForeshadowLedger()
    bumpChronicles()
    bumpDesk()
  }

  return {
    foreshadowTick,
    chroniclesTick,
    deskTick,
    bumpForeshadowLedger,
    bumpChronicles,
    bumpDesk,
    bumpAfterChapterDeskChange,
  }
})
