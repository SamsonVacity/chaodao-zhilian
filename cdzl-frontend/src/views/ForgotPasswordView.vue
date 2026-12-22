<template>
  <div class="recovery-page">
    <el-card class="recovery-card" shadow="never">
      <template #header>找回密码</template>
      <p class="hint">
        填写注册时使用的邮箱，我们会发送一封重置链接邮件，链接 30 分钟内有效。
        为了不泄露账号是否存在，无论该邮箱是否注册过，页面都会显示同样的结果。
      </p>
      <el-form @submit.prevent="submit">
        <el-form-item label="邮箱">
          <el-input
            v-model="email"
            type="email"
            autocomplete="email"
            placeholder="you@example.com"
            @keyup.enter="submit"
          />
        </el-form-item>
        <el-button type="primary" native-type="submit" :loading="loading">发送重置邮件</el-button>
      </el-form>
      <p v-if="sent" class="sent" role="status">
        如果该邮箱已注册，重置邮件已经发出，请查收。
      </p>
      <p class="back"><router-link to="/login">返回登录</router-link></p>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'
import { parseApiError } from '@/utils/api-error'

const email = ref('')
const loading = ref(false)
const sent = ref(false)

const submit = async () => {
  if (!email.value.trim()) {
    ElMessage.warning('请输入邮箱')
    return
  }
  loading.value = true
  try {
    await request.post('/auth/password/forgot', { email: email.value.trim() })
    sent.value = true
  } catch (err: any) {
    ElMessage.error(parseApiError(err) || '发送失败，请稍后重试')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.recovery-page { min-height: 60vh; display: flex; align-items: center; justify-content: center; padding: 32px 16px; }
.recovery-card { width: 100%; max-width: 460px; }
.hint { font-size: 13px; line-height: 1.7; color: var(--text-regular); margin: 0 0 16px; }
.sent { font-size: 13px; color: var(--el-color-success); margin-top: 14px; }
.back { font-size: 13px; margin-top: 16px; }
</style>
