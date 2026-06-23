<!--
  App 根组件
  路由出口 + 全局初始化（主题、登录态）+ 页面过渡动画
-->
<template>
  <n-message-provider>
    <GlobalStarfieldBg />
    <router-view v-slot="{ Component }">
      <Transition name="page-fade" mode="out-in">
        <component :is="Component" />
      </Transition>
    </router-view>
    <MobileTabBar />
  </n-message-provider>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { NMessageProvider } from 'naive-ui'
import { useAppStore } from './stores/app'
import { useAuthStore } from './stores/auth'
import { useThemeStore } from './stores/theme'
import GlobalStarfieldBg from './components/GlobalStarfieldBg.vue'
import MobileTabBar from './components/MobileTabBar.vue'
import { applyPerformanceDowngrade } from './utils/performance'

const appStore = useAppStore()
const authStore = useAuthStore()
const themeStore = useThemeStore()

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

/* 主过渡：淡入淡出 + 微缩放 */
.page-fade-enter-active {
  transition: opacity 0.35s cubic-bezier(0.16, 1, 0.3, 1),
              transform 0.35s cubic-bezier(0.16, 1, 0.3, 1);
}

.page-fade-leave-active {
  transition: opacity 0.2s cubic-bezier(0.4, 0, 1, 1),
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

/* 淡入 */
.page-fade-enter-to {
  opacity: 1;
  transform: translateY(0) scale(1);
}

.page-fade-leave-from {
  opacity: 1;
  transform: translateY(0) scale(1);
}
</style>
