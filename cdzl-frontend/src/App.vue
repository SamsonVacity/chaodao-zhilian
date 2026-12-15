<!--
  App 根组件
  超导智联主站 — 路由出口 + 全局初始化 + 页面过渡动画
-->
<template>
  <GlobalStarfieldBg />
  <router-view v-slot="{ Component }">
    <Transition name="page-fade" mode="out-in">
      <component :is="Component" />
    </Transition>
  </router-view>
  <!-- 全局通知铃铛：仅首页显示 -->
  <NotificationBell v-if="isHome" />
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useAppStore } from './stores/app'
import { useAuthStore } from './stores/auth'
import GlobalStarfieldBg from './components/GlobalStarfieldBg.vue'
import NotificationBell from './components/NotificationBell.vue'
import { applyPerformanceDowngrade } from './utils/performance'

const route = useRoute()
const appStore = useAppStore()
const authStore = useAuthStore()
// 通知铃铛只在首页（/）显示
const isHome = computed(() => route.path === '/')

onMounted(() => {
  applyPerformanceDowngrade()
  appStore.init()
  authStore.init()

  // 【进站主动校验】localStorage 里有 token 就立刻向后端确认一次。
  // 此前登录态是「乐观渲染」：令牌过期后右上角照样显示已登录，
  // 直到某次请求 401 才被纠正。现在进站即校验：
  //   accessToken 有效       → 顺带刷新用户资料，无感；
  //   accessToken 过期       → 401 → 拦截器用 refreshToken 静默续期，登录态无缝恢复；
  //   refreshToken 也失效    → 刷新失败 → 自动登出并回登录页，右上角如实显示「登录」。
  // 走 silentError 的 fetchProfile：失败不弹错误 toast（刷新失败分支的
  // 「登录已过期」提示由拦截器负责，那是预期提示而非误报）。
  if (localStorage.getItem('token')) {
    authStore.fetchProfile()
  }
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

