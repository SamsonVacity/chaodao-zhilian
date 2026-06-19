<script setup lang="ts">
// PlotPilotLayout.vue — 墨枢集成布局
// 提供原版需要的 store 初始化和全局上下文
import { useRouter } from 'vue-router'
import { useThemeStore } from '@/plotpilot/stores/themeStore'
import { useFontSizeStore } from '@/plotpilot/stores/fontSizeStore'

const router = useRouter()
// 初始化 plotpilot stores（主题、字体大小）
const themeStore = useThemeStore()
const fontSizeStore = useFontSizeStore()

function goBack() {
  router.push('/')
}
</script>

<template>
  <div class="plotpilot-root">
    <router-view />
  </div>
</template>

<style>
.plotpilot-root {
  width: 100%;
  height: 100vh;
  overflow: hidden;
}
</style>
