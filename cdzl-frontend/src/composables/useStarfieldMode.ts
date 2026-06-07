/**
 * Starfield 2D / 3D 模式切换
 *
 * 功能：管理显示模式、持久化到 localStorage
 */
import { ref, watch } from 'vue'

export type StarfieldMode = '2d' | '3d'

const STORAGE_KEY = 'starfield-mode'

const currentMode = ref<StarfieldMode>(
  (localStorage.getItem(STORAGE_KEY) as StarfieldMode) || '2d'
)

export function useStarfieldMode() {
  watch(currentMode, (val) => {
    localStorage.setItem(STORAGE_KEY, val)
  })

  function toggleMode() {
    currentMode.value = currentMode.value === '2d' ? '3d' : '2d'
  }

  function setMode(mode: StarfieldMode) {
    currentMode.value = mode
  }

  return {
    currentMode,
    toggleMode,
    setMode,
  }
}
