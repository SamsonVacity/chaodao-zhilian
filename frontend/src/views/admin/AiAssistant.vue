<!--
  AI 助手页面 — 全屏 iframe 加载 OpenClaw Web UI
  从 URL query 参数读取 token，自动带入 iframe
  nginx 反代 /admin/ai-assistant/ → OpenClaw Web UI
-->
<template>
  <div class="ai-assistant-container">
    <div v-if="!token" class="ai-unauthorized">
      <el-empty description="未授权，请从管理后台重新进入">
        <el-button type="primary" @click="$router.push('/admin')">返回管理后台</el-button>
      </el-empty>
    </div>
    <iframe
      v-else
      :src="iframeSrc"
      class="ai-iframe"
      frameborder="0"
      allow="clipboard-write"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()

// 用 ref 保存 token，避免 router.replace 后丢失
const savedToken = ref<string>('')

const token = computed(() => savedToken.value || (route.query.token as string) || '')

const iframeSrc = computed(() => {
  if (!token.value) return ''
  return `https://www.cdzl.cloud/admin/ai-assistant/?token=${encodeURIComponent(token.value)}`
})

onMounted(() => {
  // 先保存 token
  if (route.query.token) {
    savedToken.value = route.query.token as string
  }
  // 从 URL 中清除 token 参数，避免暴露在浏览器历史记录中
  if (route.query.token) {
    const { token: _, ...query } = route.query
    router.replace({ query })
  }
})
</script>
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

.ai-unauthorized {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}
</style>
