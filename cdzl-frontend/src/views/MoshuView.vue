<template>
  <div class="moshu-frame">
    <iframe
      src="http://localhost:8005/"
      frameborder="0"
      title="墨枢 PlotPilot"
    />
  </div>
</template>

<script setup lang="ts">
// 墨枢页面 — iframe 嵌入 PlotPilot（localhost:8005）
// 登录限制由前端路由 /moshu 的 requiresAuth 控制
</script>

<style scoped>
.moshu-frame {
  width: 100%;
  height: calc(100vh - 60px);
  margin-top: 60px;
}
.moshu-frame iframe {
  width: 100%;
  height: 100%;
  border: none;
}
</style>
