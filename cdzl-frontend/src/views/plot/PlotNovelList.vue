<template>
  <div class="plot-novel-list">
    <!-- 星空背景 -->
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>

    <!-- 顶部导航栏 -->
    <header class="plot-header">
      <button class="back-btn" @click="goHome">
        <span class="back-arrow">←</span>
        <span class="back-text">返回星际</span>
      </button>

      <div class="header-title-area">
        <span class="header-icon">📖</span>
        <h1 class="header-title">墨枢</h1>
        <span class="header-subtitle">PlotPilot · 叙事引擎</span>
      </div>

      <div class="spacer"></div>
    </header>

    <!-- 主体内容 -->
    <div class="plot-body">
      <!-- 左侧说明区 -->
      <aside class="plot-sidebar">
        <div class="sidebar-card">
          <div class="sidebar-icon">📖</div>
          <h3 class="sidebar-name">墨枢 · 叙事引擎</h3>
          <p class="sidebar-desc">持久记忆、知识图谱、自动推进——长篇 AI 创作的基础设施基石。</p>
          <div class="sidebar-tags">
            <n-tag v-for="tag in sidebarTags" :key="tag" size="small" :bordered="false" type="info">
              {{ tag }}
            </n-tag>
          </div>
        </div>
      </aside>

      <!-- 右侧内容区 -->
      <main class="plot-content">
        <div class="content-toolbar">
          <h2 class="section-title">我的小说</h2>
          <el-button type="primary" @click="showCreateDialog = true">
            <el-icon class="mr-5"><Plus /></el-icon>
            创建小说
          </el-button>
        </div>

        <!-- 加载状态 -->
        <div v-if="loading" class="loading-area">
          <el-icon class="loading-icon" :size="32"><Loading /></el-icon>
          <span>加载中...</span>
        </div>

        <!-- 空状态 -->
        <div v-else-if="novels.length === 0" class="empty-area">
          <div class="empty-icon">📚</div>
          <p class="empty-text">还没有小说，开始创作你的第一部作品吧</p>
          <el-button type="primary" @click="showCreateDialog = true">创建第一部小说</el-button>
        </div>

        <!-- 小说卡片列表 -->
        <div v-else class="novel-grid">
          <div
            v-for="novel in novels"
            :key="novel.id"
            class="novel-card"
            @click="goToNovel(novel.id)"
          >
            <div class="card-header">
              <h3 class="card-title">{{ novel.title }}</h3>
              <n-tag :type="novel.currentStage === 'completed' ? 'success' : novel.currentStage === 'writing' ? 'warning' : 'info'" size="small" :bordered="false">
                {{ statusLabel(novel.currentStage) }}
              </n-tag>
            </div>
            <p class="card-desc">{{ novel.premise || '暂无简介' }}</p>
            <div class="card-meta">
              <span class="meta-item">
                <el-icon><Document /></el-icon>
                {{ novel.chapterCount ?? novel._count?.chapters ?? 0 }} 章
              </span>
              <span class="meta-item">
                <el-icon><Clock /></el-icon>
                {{ formatTime(novel.updatedAt || novel.updated_at) }}
              </span>
            </div>
            <div class="card-actions">
              <el-button
                type="danger"
                size="small"
                text
                @click.stop="confirmDelete(novel)"
              >
                <el-icon><Delete /></el-icon>
                删除
              </el-button>
            </div>
          </div>
        </div>
      </main>
    </div>

    <!-- 创建小说弹窗 -->
    <el-dialog
      v-model="showCreateDialog"
      title="创建小说"
      width="480px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form
        ref="createFormRef"
        :model="createForm"
        :rules="createRules"
        label-width="80px"
        @submit.prevent="handleCreate"
      >
        <el-form-item label="标题" prop="title">
          <el-input v-model="createForm.title" placeholder="请输入小说标题" maxlength="100" show-word-limit />
        </el-form-item>
        <el-form-item label="简介" prop="premise">
          <el-input
            v-model="createForm.premise"
            type="textarea"
            :rows="4"
            placeholder="请输入小说简介（可选）"
            maxlength="500"
            show-word-limit
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCreateDialog = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="handleCreate">确定创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Loading, Document, Clock, Delete } from '@element-plus/icons-vue'
import { NTag } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'

const router = useRouter()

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

  // 中心光晕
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

  // 星星闪烁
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

// ============ 侧边栏标签 ============
const sidebarTags = ['叙事引擎', '知识图谱', 'AI创作', '开源']

// ============ 小说列表 ============
interface Novel {
  id: string
  title: string
  premise?: string
  currentStage: string
  slug?: string
  chapterCount?: number
  _count?: { chapters: number }
  updatedAt?: string
  updated_at?: string
  createdAt?: string
  created_at?: string
}

const novels = ref<Novel[]>([])
const loading = ref(true)

const statusLabel = (stage: string) => {
  const map: Record<string, string> = {
    planning: '规划中',
    drafting: '草稿中',
    writing: '连载中',
    revision: '修订中',
    completed: '已完结',
    stopped: '已停止',
  }
  return map[stage] || stage
}

const formatTime = (dateStr?: string) => {
  if (!dateStr) return '--'
  const d = new Date(dateStr)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const fetchNovels = async () => {
  loading.value = true
  try {
    const res: any = await plotNovelsApi.list()
    novels.value = Array.isArray(res) ? res : (res?.data || [])
  } catch {
    ElMessage.error('获取小说列表失败')
  } finally {
    loading.value = false
  }
}

// ============ 导航 ============
const goHome = () => {
  router.push('/')
}

const goToNovel = (id: string) => {
  router.push(`/plot/novel/${id}`)
}

// ============ 创建小说 ============
const showCreateDialog = ref(false)
const creating = ref(false)
const createFormRef = ref<any>(null)
const createForm = ref({
  title: '',
  premise: '',
})

const createRules = {
  title: [
    { required: true, message: '请输入小说标题', trigger: 'blur' },
    { min: 1, max: 100, message: '标题长度在 1 到 100 个字符之间', trigger: 'blur' },
  ],
}

const handleCreate = async () => {
  const valid = await createFormRef.value?.validate().catch(() => false)
  if (!valid) return

  creating.value = true
  try {
    const slug = createForm.value.title
      .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || `novel-${Date.now()}`
    await plotNovelsApi.create({
      title: createForm.value.title,
      slug,
      premise: createForm.value.premise || undefined,
    })
    ElMessage.success('小说创建成功')
    showCreateDialog.value = false
    createForm.value = { title: '', premise: '' }
    await fetchNovels()
  } catch {
    ElMessage.error('创建小说失败')
  } finally {
    creating.value = false
  }
}

// ============ 删除小说 ============
const confirmDelete = (novel: Novel) => {
  ElMessageBox.confirm(
    `确定要删除小说「${novel.title}」吗？此操作不可恢复。`,
    '删除确认',
    {
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
      type: 'warning',
    }
  ).then(async () => {
    try {
      await plotNovelsApi.delete(novel.id)
      ElMessage.success('小说已删除')
      await fetchNovels()
    } catch {
      ElMessage.error('删除失败')
    }
  }).catch(() => {
    // 取消删除
  })
}

// ============ 生命周期 ============
onMounted(() => {
  initBg()
  animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', handleResize)
  fetchNovels()
})

onUnmounted(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', handleResize)
})
</script>

<style lang="scss" scoped>
.plot-novel-list {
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
    gap: 12px;
    flex: 1;

    .header-icon {
      font-size: 32px;
      filter: drop-shadow(0 0 8px rgba(255, 255, 255, 0.3));
    }

    .header-title {
      font-size: 22px;
      font-weight: 500;
      letter-spacing: 2px;
      color: #fff;
    }

    .header-subtitle {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.35);
      letter-spacing: 1px;
      margin-left: 4px;
    }
  }

  .spacer {
    width: 120px;
  }
}

// ---- 主体布局 ----
.plot-body {
  position: relative;
  z-index: 10;
  display: flex;
  flex: 1;
  overflow: hidden;
}

// ---- 左侧说明区 ----
.plot-sidebar {
  width: 260px;
  padding: 24px 16px;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(10, 10, 26, 0.5);
  backdrop-filter: blur(12px);
  overflow-y: auto;
  flex-shrink: 0;

  .sidebar-card {
    padding: 20px 16px;
    border-radius: 12px;
    background: rgba(6, 182, 212, 0.06);
    border: 1px solid rgba(6, 182, 212, 0.12);
    text-align: center;

    .sidebar-icon {
      font-size: 48px;
      margin-bottom: 12px;
      filter: drop-shadow(0 0 12px rgba(6, 182, 212, 0.3));
    }

    .sidebar-name {
      font-size: 18px;
      font-weight: 500;
      color: #fff;
      margin-bottom: 8px;
    }

    .sidebar-desc {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.5);
      line-height: 1.6;
      margin-bottom: 16px;
    }

    .sidebar-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      justify-content: center;
    }
  }
}

// ---- 右侧内容区 ----
.plot-content {
  flex: 1;
  overflow-y: auto;
  padding: 32px;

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

.content-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24px;

  .section-title {
    font-size: 20px;
    font-weight: 500;
    color: #fff;
    letter-spacing: 1px;
  }
}

// ---- 加载 / 空状态 ----
.loading-area,
.empty-area {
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

  .empty-icon {
    font-size: 64px;
    filter: drop-shadow(0 0 16px rgba(6, 182, 212, 0.2));
  }

  .empty-text {
    font-size: 15px;
    color: rgba(255, 255, 255, 0.4);
  }
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

// ---- 小说卡片 ----
.novel-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 20px;
}

.novel-card {
  position: relative;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 14px;
  padding: 24px;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);

  &:hover {
    background: rgba(255, 255, 255, 0.07);
    border-color: rgba(6, 182, 212, 0.3);
    box-shadow: 0 8px 32px rgba(6, 182, 212, 0.1);
    transform: translateY(-2px);
  }

  .card-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;

    .card-title {
      font-size: 18px;
      font-weight: 500;
      color: #fff;
      line-height: 1.4;
      flex: 1;
    }
  }

  .card-desc {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.45);
    line-height: 1.6;
    margin-bottom: 16px;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .card-meta {
    display: flex;
    gap: 20px;
    margin-bottom: 12px;

    .meta-item {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.35);

      .el-icon {
        font-size: 14px;
      }
    }
  }

  .card-actions {
    display: flex;
    justify-content: flex-end;
    border-top: 1px solid rgba(255, 255, 255, 0.05);
    padding-top: 12px;
  }
}

// ---- Element Plus 弹窗暗色适配 ----
:deep(.el-dialog) {
  --el-dialog-bg-color: #12122a;
  --el-dialog-border-radius: 16px;

  .el-dialog__header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    padding: 20px 24px;

    .el-dialog__title {
      color: #fff;
      font-size: 18px;
      font-weight: 500;
    }
  }

  .el-dialog__body {
    padding: 24px;
  }

  .el-dialog__footer {
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    padding: 16px 24px;
  }
}

:deep(.el-form-item__label) {
  color: rgba(255, 255, 255, 0.7);
}

:deep(.el-input__wrapper) {
  background: rgba(255, 255, 255, 0.06);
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
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.85);

  &:hover {
    border-color: rgba(6, 182, 212, 0.3);
  }

  &:focus {
    border-color: #06b6d4;
    box-shadow: 0 0 0 1px rgba(6, 182, 212, 0.25);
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

    .header-title-area {
      .header-icon {
        font-size: 24px;
      }
      .header-title {
        font-size: 18px;
      }
      .header-subtitle {
        display: none;
      }
    }

    .spacer {
      display: none;
    }
  }

  .plot-body {
    flex-direction: column;
  }

  .plot-sidebar {
    width: 100%;
    padding: 12px 16px;
    border-right: none;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);

    .sidebar-card {
      padding: 16px;
    }
  }

  .plot-content {
    padding: 20px 16px;
  }

  .novel-grid {
    grid-template-columns: 1fr;
  }
}
</style>
