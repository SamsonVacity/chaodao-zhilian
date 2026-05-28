<!--
  AI 助手页面 — 全屏 iframe 加载 OpenClaw Web UI
  nginx 反代 /admin/ai-assistant/ → OpenClaw Web UI
-->
<template>
  <div class="ai-assistant-container">
    <iframe
      src="/admin/ai-assistant/"
      class="ai-iframe"
      frameborder="0"
      allow="clipboard-write"
    />
  </div>
</template>

<script setup lang="ts">
// 全屏 iframe，无需额外逻辑
</script>

<style lang="scss" scoped>
.ai-assistant-container {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  z-index: 9999;
}

.ai-iframe {
  width: 100%;
  height: 100%;
  border: none;
}
</style>
