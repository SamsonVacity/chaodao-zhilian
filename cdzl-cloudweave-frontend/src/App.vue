<!--
  云织梦前端 App 根组件
  仅负责路由出口和全局初始化
-->
<template>
  <router-view />
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useAuthStore } from './stores/auth'
import { useThemeStore } from './stores/theme'

const authStore = useAuthStore()
const themeStore = useThemeStore()

onMounted(() => {
  themeStore.init()
  authStore.init()
})
</script>

<style>
#app {
  min-height: 100vh;
}
</style>