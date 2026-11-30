import { computed, ref, watch } from 'vue'

/**
 * 短剧工坊 · 明暗主题
 *
 * 这三页（创作列表 / 工作台 / 进度看板）原本是硬编码浅色，
 * 放进暗色主站里像一块白板。现在抽成共享的一套语义变量
 * （见 assets/styles/drama-theme.css），由这里统一切换。
 *
 * 为什么独立于主站的 theme store：
 *   主站的 --text-primary 等全局变量在暗色下是白色，
 *   而这三页背景是自己画的，混用主站变量必然出现
 *   「白底白字」那类问题（已踩过一次，见 e76143b）。
 *   所以这里自成一套，用 data-drama-theme 属性挂在页面根节点上。
 *
 * 三个页面的按钮共享同一状态：任意一页切换，其它页立即跟随，
 * 刷新后保持（localStorage）。
 */

export type DramaTheme = 'light' | 'dark'

const STORAGE_KEY = 'drama-theme'

/** 读取用户上次的选择；没有则默认暗色（跟随主站默认主题） */
function initial(): DramaTheme {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v === 'light' || v === 'dark') return v
  } catch {
    /* localStorage 不可用（隐私模式等）→ 用默认值 */
  }
  return 'dark'
}

const theme = ref<DramaTheme>(initial())

watch(theme, (v) => {
  try {
    localStorage.setItem(STORAGE_KEY, v)
  } catch {
    /* 存不进去也不影响本次会话内的切换 */
  }
})

export function useDramaTheme() {
  const isDark = computed(() => theme.value === 'dark')

  const setTheme = (t: DramaTheme) => {
    theme.value = t
  }

  const toggle = () => {
    theme.value = theme.value === 'dark' ? 'light' : 'dark'
  }

  return { theme, isDark, setTheme, toggle }
}
