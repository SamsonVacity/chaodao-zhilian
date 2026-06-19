<template>
  <div class="plotpilot-layout">
    <header class="plotpilot-header">
      <div class="header-left">
        <el-button text @click="$router.push('/plotpilot')" class="back-btn">
          <el-icon><ArrowLeft /></el-icon>
        </el-button>
        <h1 class="app-title">
          <span class="title-icon">📖</span> 墨枢
        </h1>
      </div>
      <div class="header-right">
        <slot name="header-actions" />
      </div>
    </header>
    <main class="plotpilot-main">
      <router-view />
    </main>
  </div>
</template>

<script setup lang="ts">
import { ArrowLeft } from '@element-plus/icons-vue'
</script>

<style scoped>
.plotpilot-layout {
  min-height: 100vh;
  background: var(--el-bg-color-page, #0a0a1a);
  color: var(--el-text-color-primary);
}

.plotpilot-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 24px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);
  position: sticky;
  top: 0;
  z-index: 100;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.app-title {
  font-size: 20px;
  font-weight: 600;
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}

.title-icon {
  font-size: 24px;
}

.plotpilot-main {
  padding: 24px;
  max-width: 1400px;
  margin: 0 auto;
}
</style>
