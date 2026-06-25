<template>
  <div class="moshu-home">
    <div class="moshu-container">
      <header class="moshu-header">
        <h1 class="moshu-title">✍️ 墨枢</h1>
        <p class="moshu-subtitle">PlotPilot Narrative Engine</p>
        <p class="moshu-desc">AI 叙事引擎——从大纲到完本，全自动长篇小说创作</p>
      </header>

      <div class="moshu-actions">
        <el-button type="primary" size="large" @click="enterPlotPilot" :loading="loading">
          进入墨枢
        </el-button>
        <el-button size="large" @click="goBack">返回星辰</el-button>
      </div>

      <div v-if="error" class="moshu-error">
        <el-alert :title="error" type="warning" :closable="false" />
      </div>

      <div class="moshu-features">
        <div class="feature-card" v-for="f in features" :key="f.title">
          <span class="feature-icon">{{ f.icon }}</span>
          <h3>{{ f.title }}</h3>
          <p>{{ f.desc }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import request from '@/api/request'

const router = useRouter()
const authStore = useAuthStore()
const loading = ref(false)
const error = ref('')

const features = [
  { icon: '📖', title: '长篇小说创作', desc: '从一句话创意到百万字完本，全自动规划与续写' },
  { icon: '🎯', title: '自动驾驶模式', desc: '全托管生成，伏笔自动闭合，张力曲线可控' },
  { icon: '🔐', title: '多用户隔离', desc: '管理员统管全局配置，普通用户数据独立' },
  { icon: '🧠', title: '知识图谱', desc: '角色/地点/事件三元组，语义检索增强上下文' },
]

async function enterPlotPilot() {
  loading.value = true
  error.value = ''
  try {
    // 验证 PlotPilot 服务是否可用（baseURL 已包含 /api/v1）
    await request.get('/plot/health', { timeout: 5000 })
    // 服务可用，跳转到 PlotPilot 原版前端（FastAPI 挂载的静态页面）
    window.location.href = '/api/v1/plot/'
  } catch (e: any) {
    error.value = '墨枢服务暂未启动，请稍后再试或联系管理员'
  } finally {
    loading.value = false
  }
}

function goBack() {
  router.push('/')
}

onMounted(() => {
  // 路由守卫已确保登录态，此处仅做冗余校验
  if (!authStore.isLoggedIn) {
    router.push({ path: '/login', query: { redirect: '/moshu' } })
  }
})
</script>

<style scoped>
.moshu-home {
  min-height: 100vh;
  background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem;
}

.moshu-container {
  max-width: 800px;
  width: 100%;
  text-align: center;
}

.moshu-header {
  margin-bottom: 3rem;
}

.moshu-title {
  font-size: 3.5rem;
  color: #8B5CF6;
  margin: 0 0 0.5rem;
  text-shadow: 0 0 30px rgba(139, 92, 246, 0.5);
}

.moshu-subtitle {
  font-size: 1.2rem;
  color: #6366F1;
  margin: 0 0 1rem;
  letter-spacing: 2px;
}

.moshu-desc {
  font-size: 1rem;
  color: #a0aec0;
  margin: 0;
}

.moshu-actions {
  display: flex;
  gap: 1rem;
  justify-content: center;
  margin-bottom: 2rem;
}

.moshu-error {
  margin-bottom: 2rem;
}

.moshu-features {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 1.5rem;
}

.feature-card {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(139, 92, 246, 0.2);
  border-radius: 12px;
  padding: 1.5rem;
  transition: all 0.3s;
}

.feature-card:hover {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(139, 92, 246, 0.5);
  transform: translateY(-4px);
}

.feature-icon {
  font-size: 2rem;
  display: block;
  margin-bottom: 0.5rem;
}

.feature-card h3 {
  color: #e0e0e0;
  margin: 0 0 0.5rem;
  font-size: 1.1rem;
}

.feature-card p {
  color: #a0aec0;
  font-size: 0.875rem;
  margin: 0;
  line-height: 1.5;
}
</style>
