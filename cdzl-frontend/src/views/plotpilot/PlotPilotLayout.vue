<script setup lang="ts">
// PlotPilotLayout.vue — 叙事工作台布局壳
// 提供 store 初始化 + 返回超导智联入口
import { computed, h } from 'vue'
import { useRoute } from 'vue-router'
import { useThemeStore } from '@/plotpilot/stores/themeStore'
import { useFontSizeStore } from '@/plotpilot/stores/fontSizeStore'
import AppSettingsModal from '@/plotpilot/components/settings/AppSettingsModal.vue'

const route = useRoute()
// 初始化 plotpilot stores（主题、字体大小）
const themeStore = useThemeStore()
const fontSizeStore = useFontSizeStore()

// 导航回超导智联首页（星辰宇宙）
function goToSuperlinkHome() {
  window.location.href = '/'
}

// 仅在首页显示返回按钮
const showBackBtn = computed(() => route.name === 'PlotPilotHome')

// SVG 图标：左箭头
const IconArrowLeft = () =>
  h('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', width: '16', height: '16' },
    h('path', {
      fill: 'currentColor',
      d: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
    }),
  )
</script>

<template>
  <div class="plotpilot-root">
    <!-- 返回超导智联 — 仅首页显示 -->
    <button
      v-if="showBackBtn"
      class="back-btn"
      aria-label="返回超导智联首页"
      title="返回超导智联首页"
      @click="goToSuperlinkHome"
    >
      <IconArrowLeft />
      <span>返回超导智联</span>
    </button>

    <router-view />
    <AppSettingsModal />
  </div>
</template>

<style>
.plotpilot-root {
  width: 100%;
  height: 100vh;
  overflow: hidden;
  position: relative;
}

/* 返回超导智联 — 浮动按钮，右上角 */
.back-btn {
  position: absolute;
  top: 12px;
  right: 16px;
  z-index: 300;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border: 1px solid var(--app-border, rgba(15, 23, 42, 0.08));
  background: var(--app-surface, rgba(255, 255, 255, 0.92));
  backdrop-filter: blur(8px);
  border-radius: 8px;
  cursor: pointer;
  color: var(--app-text-secondary, #64748b);
  font-size: 13px;
  font-weight: 500;
  font-family: inherit;
  transition: all 0.2s ease;
  user-select: none;
}

.back-btn:hover {
  color: var(--color-brand, #4f46e5);
  border-color: var(--color-brand, #4f46e5);
  background: var(--color-brand-light, rgba(79, 70, 229, 0.06));
}
</style>
