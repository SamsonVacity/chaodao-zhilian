<template>
  <div class="recovery-page">
    <el-card class="recovery-card" shadow="never">
      <template #header>设置新密码</template>
      <template v-if="!token">
        <p class="hint" role="alert">重置链接不完整，请重新申请。</p>
        <el-button type="primary" @click="$router.push('/forgot-password')">重新申请重置邮件</el-button>
      </template>
      <template v-else>
        <p class="hint">链接只可使用一次。设置新密码后，该账号在所有设备上的登录状态都会失效。</p>
        <el-form @submit.prevent="submit">
          <el-form-item label="新密码">
            <el-input
              v-model="password"
              type="password"
              show-password
              autocomplete="new-password"
              placeholder="至少 6 位，含大写字母"
            />
          </el-form-item>
          <el-form-item label="确认密码">
            <el-input
              v-model="confirm"
              type="password"
              show-password
              autocomplete="new-password"
              placeholder="再次输入新密码"
              @keyup.enter="submit"
            />
          </el-form-item>
          <el-button type="primary" native-type="submit" :loading="loading">设置新密码</el-button>
        </el-form>
        <p v-if="done" class="sent" role="status">密码已重置，请用新密码登录。</p>
        <p class="back"><router-link to="/login">返回登录</router-link></p>
      </template>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import request from '@/api/request'
import { parseApiError } from '@/utils/api-error'

const route = useRoute()
const router = useRouter()
const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))
const password = ref('')
const confirm = ref('')
const loading = ref(false)
const done = ref(false)

const submit = async () => {
  if (!password.value) {
    ElMessage.warning('请输入新密码')
    return
  }
  if (password.value !== confirm.value) {
    ElMessage.warning('两次输入的密码不一致')
    return
  }
  loading.value = true
  try {
    await request.post('/auth/password/reset', { token: token.value, newPassword: password.value })
    done.value = true
    ElMessage.success('密码已重置')
    setTimeout(() => router.push('/login'), 800)
  } catch (err: any) {
    ElMessage.error(`重置失败：${parseApiError(err) || '链接可能已过期，请重新申请'}`)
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
