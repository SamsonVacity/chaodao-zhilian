<!--
  App 根组件
  仅负责路由出口和全局初始化（主题、登录态）
-->
<template>
  <router-view />
  <MobileTabBar />
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useAppStore } from './stores/app'
import { useAuthStore } from './stores/auth'
import { useThemeStore } from './stores/theme'
import MobileTabBar from './components/MobileTabBar.vue'

const appStore = useAppStore()
const authStore = useAuthStore()
const themeStore = useThemeStore()

onMounted(() => {
  themeStore.init()
  appStore.init()
  authStore.init()
})
</script>

<style>
#app {
  min-height: 100vh;
}
</style>
