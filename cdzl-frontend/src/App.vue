﻿<!--
  App 根组件
  超导智联主站 + 墨枢 PlotPilot 子服务共用
  路由出口 + 全局初始化（主题、登录态）+ 页面过渡动画
-->
<template>
  <n-config-provider :theme="naiveTheme" :locale="zhCN" :date-locale="dateZhCN" :theme-overrides="themeOverrides">
    <n-message-provider>
      <n-dialog-provider>
        <GlobalStarfieldBg />
        <router-view v-slot="{ Component }">
          <Transition name="page-fade" mode="out-in">
            <component :is="Component" />
          </Transition>
        </router-view>
        <MobileTabBar />
        <AppSettingsModal />
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { NConfigProvider, NMessageProvider, NDialogProvider, zhCN, dateZhCN, darkTheme } from 'naive-ui'
import type { GlobalThemeOverrides } from 'naive-ui'
import { useAppStore } from './stores/app'
import { useAuthStore } from './stores/auth'
import { useThemeStore } from './stores/theme'
import GlobalStarfieldBg from './components/GlobalStarfieldBg.vue'
import MobileTabBar from './components/MobileTabBar.vue'
import AppSettingsModal from './components/settings/AppSettingsModal.vue'
import { applyPerformanceDowngrade } from './utils/performance'

const appStore = useAppStore()
const authStore = useAuthStore()
const themeStore = useThemeStore()

const naiveTheme = computed(() =>
  themeStore.mode === 'dark' ? darkTheme : undefined
)

// 调色板（适配超导智联暗色星空风格）
const LIGHT_PALETTE: GlobalThemeOverrides = {
  common: {
    primaryColor: '#4f46e5',
    primaryColorHover: '#6366f1',
    primaryColorPressed: '#4338ca',
    primaryColorSuppl: '#818cf8',
  },
}
const DARK_PALETTE: GlobalThemeOverrides = {
  common: {
    primaryColor: '#818cf8',
    primaryColorHover: '#a5b4fc',
    primaryColorPressed: '#6366f1',
    primaryColorSuppl: '#6366f1',
  },
}

const themeOverrides = computed(() =>
  themeStore.mode === 'dark' ? DARK_PALETTE : LIGHT_PALETTE
)

onMounted(() => {
  applyPerformanceDowngrade()
  themeStore.init()
  appStore.init()
  authStore.init()
})
</script>

<style>
#app {
  min-height: 100vh;
  background: #050510;
  position: relative;
}

/* ========================================
   页面过渡动画 - 宇宙科技风
   ======================================== */

.page-fade-enter-active {
  transition:
    opacity 0.35s cubic-bezier(0.16, 1, 0.3, 1),
    transform 0.35s cubic-bezier(0.16, 1, 0.3, 1);
}

.page-fade-leave-active {
  transition:
    opacity 0.2s cubic-bezier(0.4, 0, 1, 1),
    transform 0.2s cubic-bezier(0.4, 0, 1, 1);
}

.page-fade-enter-from {
  opacity: 0;
  transform: translateY(8px) scale(0.99);
}

.page-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.995);
}

.page-fade-enter-to {
  opacity: 1;
  transform: translateY(0) scale(1);
}

.page-fade-leave-from {
  opacity: 1;
  transform: translateY(0) scale(1);
}
</style>

