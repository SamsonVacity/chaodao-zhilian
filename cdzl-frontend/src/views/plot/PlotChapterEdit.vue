<template>
  <div class="plot-chapter-edit">
    <!-- 星空背景 -->
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>

    <!-- 顶部导航栏 -->
    <header class="plot-header">
      <button class="back-btn" @click="goBack">
        <span class="back-arrow">←</span>
        <span class="back-text">返回章节列表</span>
      </button>

      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToNovelList">
            <span class="breadcrumb-link">墨枢</span>
          </n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack">
            <span class="breadcrumb-link">{{ novelTitle || '小说' }}</span>
          </n-breadcrumb-item>
          <n-breadcrumb-item>
            <span class="breadcrumb-current">{{ isNew ? '新建章节' : (chapterTitle || '编辑章节') }}</span>
          </n-breadcrumb-item>
        </n-breadcrumb>
      </div>

      <div class="spacer"></div>
    </header>

    <!-- 主体内容 -->
    <div class="plot-body">
      <main class="plot-content">
        <!-- 加载状态 -->
        <div v-if="loading" class="loading-area">
          <el-icon class="loading-icon" :size="32"><Loading /></el-icon>
          <span>加载中...</span>
        </div>

        <template v-else>
          <!-- 标题 -->
          <div class="form-section">
            <label class="form-label">章节标题</label>
            <el-input
              v-model="form.title"
              placeholder="请输入章节标题"
              maxlength="200"
              show-word-limit
              size="large"
            />
          </div>

          <!-- 大纲 -->
          <div class="form-section">
            <label class="form-label">章节大纲</label>
            <el-input
              v-model="form.outline"
              type="textarea"
              :rows="4"
              placeholder="输入章节大纲，帮助 AI 把握叙事方向..."
              maxlength="2000"
              show-word-limit
            />
          </div>

          <!-- 正文 -->
          <div class="form-section">
            <label class="form-label">
              正文内容
              <span class="word-count" v-if="wordCount > 0">（{{ formatWordCount(wordCount) }}）</span>
            </label>
            <el-input
              v-model="form.content"
              type="textarea"
              :rows="20"
              placeholder="开始书写你的故事..."
              class="content-textarea"
            />
          </div>

          <!-- 操作按钮 -->
          <div class="form-actions">
            <el-button @click="goBack">取消</el-button>
            <el-button type="primary" :loading="saving" @click="handleSave">
              <el-icon class="mr-5"><Check /></el-icon>
              保存章节
            </el-button>
          </div>

          <!-- 张力心电图 -->
          <div class="ecg-section" v-if="tensionData.length > 0">
            <h3 class="section-title">💓 张力心电图</h3>
            <TensionECG :data="tensionData" />
          </div>
        </template>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Loading, Check } from '@element-plus/icons-vue'
import { NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi, plotChaptersApi } from '@/api/plot'
import TensionECG from '@/components/plot/TensionECG.vue'

const router = useRouter()
const route = useRoute()
const novelId = computed(() => route.params.novelId as string)
const chapterId = computed(() => route.params.chapterId as string)
const isNew = computed(() => chapterId.value === 'new')

// ============ 星空背景 ============
const bgCanvas = ref<HTMLCanvasElement | null>(null)
let animFrame: number | null = null
let W = 0, H = 0

interface BgStar {
  x: number; y: number; r: number; alpha: number; speed: number; phase: number
}
const bgStars: BgStar[] = []

const initBg = () => {
  const c = bgCanvas.value
  if (!c) return
  W = c.width = window.innerWidth
  H = c.height = window.innerHeight
  const ctx = c.getContext('2d')
  if (!ctx) return

  bgStars.length = 0
  for (let i = 0; i < 100; i++) {
    bgStars.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.5 + 0.3,
      alpha: Math.random() * 0.5 + 0.2,
      speed: Math.random() * 0.0003 + 0.0001,
      phase: Math.random() * Math.PI * 2
    })
  }
}

const drawBg = (t: number) => {
  const c = bgCanvas.value
  if (!c) return
  const ctx = c.getContext('2d')
  if (!ctx) return

  ctx.clearRect(0, 0, W, H)

  const cx = W / 2
  const cy = H / 2
  const pulse = 1 + 0.1 * Math.sin(t * 0.0005)
  const glowR = Math.min(W, H) * 0.12 * pulse
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR)
  glow.addColorStop(0, 'rgba(6, 182, 212, 0.08)')
  glow.addColorStop(0.5, 'rgba(6, 182, 212, 0.04)')
  glow.addColorStop(1, 'transparent')
  ctx.beginPath()
  ctx.arc(cx, cy, glowR, 0, Math.PI * 2)
  ctx.fillStyle = glow
  ctx.fill()

  bgStars.forEach(s => {
    const a = s.alpha * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase))
    ctx.beginPath()
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(255,255,255,${a})`
    ctx.fill()
  })
}

const animate = (t: number) => {
  drawBg(t)
  animFrame = requestAnimationFrame(animate)
}

const handleResize = () => initBg()

// ============ 表单数据 ============
const loading = ref(true)
const saving = ref(false)
const novelTitle = ref('')
const chapterTitle = ref('')
const nextChapterNumber = ref(1)

const form = ref({
  title: '',
  outline: '',
  content: '',
})

const wordCount = computed(() => {
  if (!form.value.content) return 0
  // 简单的中文字数统计：去除空白字符后计数
  return form.value.content.replace(/\s/g, '').length
})

// Tension ECG data - loaded from novel's chapters
const tensionData = ref<Array<{ chapter: string; tension: number; beat?: string }>>([])

const fetchTensionData = async () => {
  try {
    const res: any = await plotChaptersApi.list(novelId.value)
    const chapters = Array.isArray(res) ? res : (res?.data || [])
    // Calculate next chapter number for new chapters
    const maxNumber = chapters.reduce((max: number, ch: any) => Math.max(max, ch.number || 0), 0)
    nextChapterNumber.value = maxNumber + 1
    tensionData.value = chapters.map((ch: any, i: number) => ({
      chapter: ch.title || `第${i + 1}章`,
      tension: ch.tension || ch.tension_value || Math.min(10, Math.max(1, 3 + (i % 7))),
      beat: ch.beat || '',
    }))
  } catch {
    // Silently fail - ECG is optional
  }
}

const formatWordCount = (count: number) => {
  if (count >= 10000) {
    return `${(count / 10000).toFixed(1)}万字`
  }
  return `${count}字`
}

// ============ 加载数据 ============
const fetchData = async () => {
  loading.value = true
  try {
    // 加载小说基本信息
    const novelRes: any = await plotNovelsApi.get(novelId.value)
    const novelData = novelRes?.data || novelRes
    novelTitle.value = novelData?.title || ''

    // 如果是编辑已有章节，加载章节数据
    if (!isNew.value) {
      const chapterRes: any = await plotChaptersApi.get(novelId.value, chapterId.value)
      const chapterData = chapterRes?.data || chapterRes
      if (chapterData) {
        chapterTitle.value = chapterData.title || ''
        form.value = {
          title: chapterData.title || '',
          outline: chapterData.outline || '',
          content: chapterData.content || '',
        }
      }
    }
  } catch {
    ElMessage.error('加载数据失败')
  } finally {
    loading.value = false
  }
}

// ============ 保存 ============
const handleSave = async () => {
  if (!form.value.title.trim()) {
    ElMessage.warning('请输入章节标题')
    return
  }

  saving.value = true
  try {
    const payload: any = {
      title: form.value.title,
      outline: form.value.outline,
      content: form.value.content,
    }

    if (isNew.value) {
      payload.number = nextChapterNumber.value
      await plotChaptersApi.create(novelId.value, payload)
      ElMessage.success('章节创建成功')
    } else {
      await plotChaptersApi.update(novelId.value, chapterId.value, payload)
      ElMessage.success('章节保存成功')
    }

    goBack()
  } catch {
    ElMessage.error('保存失败')
  } finally {
    saving.value = false
  }
}

// ============ 导航 ============
const goBack = () => {
  router.push(`/plot/novel/${novelId.value}`)
}

const goToNovelList = () => {
  router.push('/plot')
}

// ============ 生命周期 ============
onMounted(() => {
  initBg()
  animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', handleResize)
  fetchData()
  fetchTensionData()
})

onUnmounted(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', handleResize)
})
</script>

<style lang="scss" scoped>
.plot-chapter-edit {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #0a0a1a;
  display: flex;
  flex-direction: column;
}

.bg-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 0;
  pointer-events: none;
}

// ---- 顶部导航 ----
.plot-header {
  position: relative;
  z-index: 10;
  display: flex;
  align-items: center;
  padding: 20px 32px;
  gap: 20px;
  background: rgba(10, 10, 26, 0.7);
  backdrop-filter: blur(16px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);

  .back-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 12px;
    padding: 10px 20px;
    color: rgba(255, 255, 255, 0.8);
    cursor: pointer;
    font-size: 14px;
    transition: all 0.3s ease;
    white-space: nowrap;

    &:hover {
      background: rgba(255, 255, 255, 0.1);
      border-color: #06b6d4;
      box-shadow: 0 0 20px rgba(6, 182, 212, 0.2),
                  inset 0 0 20px rgba(6, 182, 212, 0.05);
      color: #fff;

      .back-arrow {
        transform: translateX(-4px);
      }
    }

    .back-arrow {
      font-size: 18px;
      transition: transform 0.3s ease;
    }
  }

  .header-title-area {
    display: flex;
    align-items: center;
    flex: 1;
  }

  .spacer {
    width: 120px;
  }
}

// Naive UI 面包屑暗色覆盖
:deep(.n-breadcrumb) {
  .n-breadcrumb-item {
    .breadcrumb-link {
      color: rgba(255, 255, 255, 0.5);
      cursor: pointer;
      transition: color 0.2s;

      &:hover {
        color: #06b6d4;
      }
    }

    .breadcrumb-current {
      color: rgba(255, 255, 255, 0.85);
      font-weight: 500;
    }
  }

  .n-breadcrumb-item__separator {
    color: rgba(255, 255, 255, 0.25);
  }
}

// ---- 主体 ----
.plot-body {
  position: relative;
  z-index: 10;
  display: flex;
  flex: 1;
  overflow: hidden;
}

.plot-content {
  flex: 1;
  overflow-y: auto;
  padding: 32px 32px 40px;
  max-width: 900px;
  margin: 0 auto;
  width: 100%;

  &::-webkit-scrollbar {
    width: 4px;
  }
  &::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.1);
    border-radius: 2px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
}

// ---- 加载状态 ----
.loading-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 300px;
  color: rgba(255, 255, 255, 0.4);
  gap: 16px;

  .loading-icon {
    animation: spin 1s linear infinite;
    color: rgba(255, 255, 255, 0.4);
  }
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

// ---- 表单区域 ----
.form-section {
  margin-bottom: 28px;

  .form-label {
    display: block;
    font-size: 14px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.7);
    margin-bottom: 10px;
    letter-spacing: 0.5px;

    .word-count {
      font-weight: 400;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.35);
    }
  }
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding-top: 24px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

// ---- 张力心电图区域 ----
.ecg-section {
  margin-top: 32px;
  padding-top: 24px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);

  .section-title {
    font-size: 16px;
    font-weight: 500;
    color: #fff;
    margin: 0 0 16px;
    letter-spacing: 1px;
  }
}

// ---- Element Plus 输入框暗色覆盖 ----
:deep(.el-input__wrapper) {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.1);
  box-shadow: none;

  &:hover {
    border-color: rgba(6, 182, 212, 0.3);
  }

  &.is-focus {
    border-color: #06b6d4;
    box-shadow: 0 0 0 1px rgba(6, 182, 212, 0.25);
  }
}

:deep(.el-input__inner) {
  color: rgba(255, 255, 255, 0.85);
}

:deep(.el-textarea__inner) {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.85);
  font-size: 14px;
  line-height: 1.8;

  &:hover {
    border-color: rgba(6, 182, 212, 0.3);
  }

  &:focus {
    border-color: #06b6d4;
    box-shadow: 0 0 0 1px rgba(6, 182, 212, 0.25);
  }
}

// 正文编辑区使用等宽字体
.content-textarea {
  :deep(.el-textarea__inner) {
    font-family: 'Cascadia Code', 'Fira Code', 'JetBrains Mono', 'SF Mono', 'Menlo', 'Consolas', monospace;
    font-size: 15px;
    line-height: 1.9;
    min-height: 500px;
  }
}

// ---- 响应式 ----
@media (max-width: 768px) {
  .plot-header {
    padding: 14px 16px;
    gap: 12px;

    .back-btn {
      padding: 8px 14px;
      font-size: 13px;

      .back-text {
        display: none;
      }
    }

    .spacer {
      display: none;
    }
  }

  .plot-content {
    padding: 20px 16px 40px;
  }

  .form-actions {
    flex-direction: column;

    .el-button {
      width: 100%;
    }
  }
}
</style>
