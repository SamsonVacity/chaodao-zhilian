<script setup lang="ts">
/**
 * 短剧工坊 · 明暗主题切换按钮
 *
 * 三个页面各放一个，共享 useDramaTheme 的状态：
 * 任意一页切换，其它页立即跟随，刷新后保持。
 */
import { useDramaTheme } from '@/composables/useDramaTheme'

const { isDark, toggle } = useDramaTheme()
</script>

<template>
  <button
    class="drama-theme-btn"
    :title="isDark ? '切到浅色模式' : '切到深色模式'"
    :aria-label="isDark ? '切到浅色模式' : '切到深色模式'"
    @click="toggle"
  >
    <!-- 深色模式：显示太阳（点一下变亮） -->
    <svg v-if="isDark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
    <!-- 浅色模式：显示月亮（点一下变暗） -->
    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
    <span>{{ isDark ? '深色' : '浅色' }}</span>
  </button>
</template>
