<template>
  <div class="recovery-page">
    <el-card class="recovery-card" shadow="never">
      <template #header>邮箱验证</template>
      <p v-if="!token" class="hint" role="alert">验证链接不完整，请回到个人中心重新发送。</p>
      <template v-else>
        <p v-if="!done && !error" class="hint">正在验证你的邮箱…</p>
        <p v-if="done" class="sent" role="status">邮箱已验证，现在可以返回个人中心了。</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <el-button v-if="done || error" type="primary" @click="$router.push('/profile')">前往个人中心</el-button>
      </template>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import request from '@/api/request'
import { parseApiError } from '@/utils/api-error'

const route = useRoute()
const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))
const done = ref(false)
const error = ref('')

onMounted(async () => {
  if (!token.value) return
  try {
    await request.post('/auth/email/verify', { token: token.value })
    done.value = true
  } catch (err: any) {
    error.value = parseApiError(err) || '验证失败，链接可能已过期'
  }
})
</script>

<style scoped>
.recovery-page { min-height: 60vh; display: flex; align-items: center; justify-content: center; padding: 32px 16px; }
.recovery-card { width: 100%; max-width: 460px; }
.hint { font-size: 13px; line-height: 1.7; color: var(--text-regular); margin: 0 0 16px; }
.sent { font-size: 13px; color: var(--el-color-success); margin: 0 0 16px; }
.error { font-size: 13px; color: var(--el-color-danger); margin: 0 0 16px; }
</style>
