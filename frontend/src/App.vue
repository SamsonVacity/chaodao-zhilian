<!--
  App 根组件
  仅负责路由出口和全局初始化（主题、登录态）
-->
<template>
  <router-view />
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useAppStore } from './stores/app'
import { useAuthStore } from './stores/auth'

const appStore = useAppStore()
const authStore = useAuthStore()

onMounted(() => {
  appStore.init()
  authStore.init()
})
</script>

<style>
#app {
  min-height: 100vh;
}
</style>
