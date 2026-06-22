/**
 * useChapterDeskLayout — PlotPilot chapter desk responsive layout composable
 * Manages split pane sizes, panel visibility, and responsive breakpoints
 */
import { ref, computed, onMounted, onUnmounted } from 'vue'

export type DeskLayoutMode = 'desktop' | 'tablet' | 'mobile'

export interface DeskLayoutConfig {
  /** Left panel width ratio */
  left: number
  /** Center panel width ratio */
  center: number
  /** Right panel width ratio (0 = collapsed) */
  right: number
  /** Whether right panel is collapsed */
  rightCollapsed: boolean
  /** Whether left panel is hidden (mobile) */
  leftHidden: boolean
}

export function useChapterDeskLayout() {
  const windowWidth = ref(window.innerWidth)
  const leftSize = ref(0.18)
  const centerSize = ref(0.60)
  const rightSize = ref(0.22)
  const rightCollapsed = ref(false)
  const leftHidden = ref(false)

  // Responsive breakpoints
  const BP_TABLET = 1024
  const BP_MOBILE = 768

  const mode = computed<DeskLayoutMode>(() => {
    if (windowWidth.value < BP_MOBILE) return 'mobile'
    if (windowWidth.value < BP_TABLET) return 'tablet'
    return 'desktop'
  })

  const isDesktop = computed(() => mode.value === 'desktop')
  const isTablet = computed(() => mode.value === 'tablet')
  const isMobile = computed(() => mode.value === 'mobile')

  const config = computed<DeskLayoutConfig>(() => ({
    left: leftSize.value,
    center: centerSize.value,
    right: rightSize.value,
    rightCollapsed: rightCollapsed.value,
    leftHidden: leftHidden.value,
  }))

  function toggleRightPanel() {
    rightCollapsed.value = !rightCollapsed.value
    if (rightCollapsed.value) {
      rightSize.value = 0.02
    } else {
      rightSize.value = isDesktop.value ? 0.22 : 0.30
    }
  }

  function toggleLeftPanel() {
    leftHidden.value = !leftHidden.value
    if (leftHidden.value) {
      leftSize.value = 0
    } else {
      leftSize.value = isMobile.value ? 0.30 : 0.18
    }
  }

  function handleResize() {
    windowWidth.value = window.innerWidth

    // Auto-collapse panels for smaller screens
    if (isMobile.value) {
      leftHidden.value = true
      leftSize.value = 0
      rightCollapsed.value = true
      rightSize.value = 0.02
    } else if (isTablet.value) {
      rightCollapsed.value = true
      rightSize.value = 0.02
    }
  }

  onMounted(() => {
    window.addEventListener('resize', handleResize)
    handleResize()
  })

  onUnmounted(() => {
    window.removeEventListener('resize', handleResize)
  })

  return {
    mode, isDesktop, isTablet, isMobile,
    leftSize, centerSize, rightSize,
    rightCollapsed, leftHidden,
    config,
    toggleRightPanel, toggleLeftPanel,
  }
}
