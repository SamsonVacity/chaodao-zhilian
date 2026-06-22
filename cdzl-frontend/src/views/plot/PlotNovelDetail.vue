<template>
  <div class="plot-novel-detail">
    <!-- 星空背景 -->
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>

    <!-- 顶部导航栏 -->
    <header class="plot-header">
      <button class="back-btn" @click="goToList">
        <span class="back-arrow">←</span>
        <span class="back-text">返回列表</span>
      </button>

      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList">
            <span class="breadcrumb-link">墨枢</span>
          </n-breadcrumb-item>
          <n-breadcrumb-item>
            <span class="breadcrumb-current">{{ novel?.title || '加载中...' }}</span>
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

        <template v-else-if="novel">
          <!-- 小说信息卡片 -->
          <div class="novel-info-card">
            <div class="info-main">
              <h2 class="info-title">{{ novel.title }}</h2>
              <n-tag
                :type="novel.currentStage === 'completed' ? 'success' : novel.currentStage === 'writing' ? 'warning' : 'info'"
                size="small"
                :bordered="false"
              >
                {{ statusLabel(novel.currentStage) }}
              </n-tag>
            </div>
            <p class="info-desc">{{ novel.premise || '暂无简介' }}</p>
            <div class="info-meta">
              <span>创建于 {{ formatTime(novel.createdAt || novel.created_at) }}</span>
              <span class="meta-divider">|</span>
              <span>最后更新 {{ formatTime(novel.updatedAt || novel.updated_at) }}</span>
            </div>
          </div>

          <!-- 子导航栏 -->
          <div class="subnav-bar">
            <button
              v-for="tab in subnavTabs"
              :key="tab.key"
              class="subnav-tab"
              :class="{ active: route.path === `/plot/novel/${novelId}/${tab.key}` }"
              @click="goToSubPage(`/plot/novel/${novelId}/${tab.key}`)"
            >
              <span class="tab-icon">{{ tab.icon }}</span>
              <span class="tab-label">{{ tab.label }}</span>
            </button>
          </div>

          <!-- 章节工具栏 -->
          <div class="chapter-toolbar">
            <h3 class="section-title">
              章节列表
              <span class="chapter-count">（共 {{ chapters.length }} 章）</span>
            </h3>
            <div class="toolbar-actions">
              <el-button type="default" plain @click="showExportDialog = true">
                📤 导出小说
              </el-button>
              <el-button type="primary" @click="goToChapterEdit('new')">
                <el-icon class="mr-5"><Plus /></el-icon>
                生成新章节
              </el-button>
            </div>
          </div>

          <!-- 章节列表 -->
          <div v-if="chapters.length === 0" class="empty-area">
            <div class="empty-icon">📝</div>
            <p class="empty-text">还没有章节，开始创作第一章吧</p>
          </div>

          <div v-else class="chapter-table-wrapper">
            <table class="chapter-table">
              <thead>
                <tr>
                  <th class="col-index">序号</th>
                  <th class="col-title">标题</th>
                  <th class="col-status">状态</th>
                  <th class="col-words">字数</th>
                  <th class="col-time">更新时间</th>
                  <th class="col-actions">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(chapter, index) in chapters"
                  :key="chapter.id"
                  class="chapter-row"
                >
                  <td class="col-index">
                    <span class="index-badge">{{ chapter.number ?? index + 1 }}</span>
                  </td>
                  <td class="col-title">
                    <span class="chapter-title-text">{{ chapter.title || '未命名章节' }}</span>
                  </td>
                  <td class="col-status">
                    <n-tag
                      :type="chapter.status === 'published' ? 'success' : chapter.status === 'draft' ? 'warning' : 'info'"
                      size="tiny"
                      :bordered="false"
                    >
                      {{ chapterStatusLabel(chapter.status) }}
                    </n-tag>
                  </td>
                  <td class="col-words">
                    {{ formatWordCount(chapter.content) }}
                  </td>
                  <td class="col-time">
                    {{ formatTime(chapter.updatedAt || chapter.updated_at) }}
                  </td>
                  <td class="col-actions">
                    <el-button size="small" text type="primary" @click="goToChapterEdit(chapter.id)">
                      编辑
                    </el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 小说不存在 -->
        <div v-else class="empty-area">
          <div class="empty-icon">📖</div>
          <p class="empty-text">小说不存在或已被删除</p>
          <el-button type="primary" @click="goToList">返回列表</el-button>
        </div>
      </main>
    </div>

    <!-- 导出对话框 -->
    <ExportDialog
      v-model="showExportDialog"
      :novel-id="novelId"
      :novel-title="novel?.title || ''"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Loading, Plus } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi, plotChaptersApi } from '@/api/plot'
import ExportDialog from '@/components/plot/ExportDialog.vue'

const router = useRouter()
const route = useRoute()
const novelId = computed(() => route.params.id as string)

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

// ============ 数据 ============
interface Novel {
  id: string
  title: string
  premise?: string
  currentStage: string
  slug?: string
  createdAt?: string
  created_at?: string
  updatedAt?: string
  updated_at?: string
}

interface Chapter {
  id: string
  title?: string
  number: number
  status: string
  content?: string
  tensionScore?: number
  updatedAt?: string
  updated_at?: string
}

const novel = ref<Novel | null>(null)
const chapters = ref<Chapter[]>([])
const loading = ref(true)
const showExportDialog = ref(false)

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

const chapterStatusLabel = (status: string) => {
  const map: Record<string, string> = {
    draft: '草稿',
    writing: '写作中',
    completed: '已完成',
    published: '已发布',
  }
  return map[status] || status
}

const formatTime = (dateStr?: string) => {
  if (!dateStr) return '--'
  const d = new Date(dateStr)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const formatWordCount = (content?: string) => {
  if (!content) return '--'
  const count = content.replace(/\s/g, '').length
  if (count >= 10000) {
    return `${(count / 10000).toFixed(1)}万字`
  }
  return `${count}字`
}

const fetchData = async () => {
  loading.value = true
  try {
    const [novelRes, chaptersRes] = await Promise.all([
      plotNovelsApi.get(novelId.value),
      plotChaptersApi.list(novelId.value),
    ])
    novel.value = (novelRes as any)?.data || novelRes || null
    const chapterData: any = chaptersRes
    chapters.value = Array.isArray(chapterData) ? chapterData : (chapterData?.data || [])
  } catch {
    ElMessage.error('加载小说信息失败')
    novel.value = null
  } finally {
    loading.value = false
  }
}

// ============ 子导航 ============
const subnavTabs = [
  { key: 'bible', label: '世界观', icon: '🌍' },
  { key: 'planning', label: '规划', icon: '📋' },
  { key: 'generation', label: '生成', icon: '🤖' },
  { key: 'autopilot', label: '自动', icon: '🚀' },
  { key: 'knowledge', label: '知识', icon: '🧠' },
  { key: 'vector', label: '向量', icon: '🔍' },
  { key: 'llm-config', label: 'LLM', icon: '⚙️' },
  { key: 'checkpoint', label: '检查点', icon: '💾' },
  { key: 'props', label: '道具', icon: '🎒' },
  { key: 'evolution', label: '演化', icon: '🌳' },
  { key: 'workflows', label: '工作流', icon: '⚙️' },
  { key: 'governance', label: '治理', icon: '⚖️' },
  { key: 'memory', label: '记忆', icon: '🧠' },
  { key: 'onboarding', label: '向导', icon: '🚀' },
  { key: 'codex', label: '法典', icon: '📖' },
  { key: 'manuscript', label: '索引', icon: '📜' },
  { key: 'narrative', label: '分析', icon: '📊' },
  { key: 'analyst', label: '分析师', icon: '🔍' },
  { key: 'reader', label: '读者', icon: '👥' },
  { key: 'snapshots', label: '快照', icon: '📸' },
  { key: 'workbench', label: '工作台', icon: '🛠️' },
  { key: 'taxonomy', label: '分类', icon: '🗂️' },
  { key: 'narrative-facts', label: '叙事', icon: '📋' },
  { key: 'guardrails', label: '护栏', icon: '🛡️' },
  { key: 'blueprint', label: '蓝图', icon: '🗺️' },
  { key: 'audit', label: '审计', icon: '🔍' },
  { key: 'world', label: '世界', icon: '🌏' },
  { key: 'autopilot', label: '自动驾驶', icon: '🤖' },
  { key: 'stats', label: '统计', icon: '📊' },
]

const goToSubPage = (path: string) => {
  router.push(path)
}

// ============ 导航 ============
const goToList = () => {
  router.push('/plot')
}

const goToChapterEdit = (chapterId: string) => {
  router.push(`/plot/novel/${novelId.value}/chapter/${chapterId}`)
}

// ============ 生命周期 ============
onMounted(() => {
  initBg()
  animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', handleResize)
  fetchData()
})

onUnmounted(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', handleResize)
})
</script>

<style lang="scss" scoped>
.plot-novel-detail {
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

// ---- 小说信息卡片 ----
.novel-info-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 14px;
  padding: 28px;
  margin-bottom: 32px;

  .info-main {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-bottom: 12px;

    .info-title {
      font-size: 24px;
      font-weight: 500;
      color: #fff;
      letter-spacing: 1px;
    }
  }

  .info-desc {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.5);
    line-height: 1.7;
    margin-bottom: 16px;
  }

  .info-meta {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.3);

    .meta-divider {
      margin: 0 10px;
      color: rgba(255, 255, 255, 0.15);
    }
  }
}

// ---- 子导航栏 ----
.subnav-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 28px;
  padding: 6px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 14px;
  flex-wrap: wrap;

  .subnav-tab {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 18px;
    border: none;
    border-radius: 10px;
    background: transparent;
    color: rgba(255, 255, 255, 0.5);
    cursor: pointer;
    font-size: 13px;
    font-weight: 500;
    transition: all 0.25s ease;
    white-space: nowrap;

    &:hover {
      background: rgba(255, 255, 255, 0.06);
      color: rgba(255, 255, 255, 0.8);
    }

    &.active {
      background: rgba(6, 182, 212, 0.15);
      color: #06b6d4;
      box-shadow: 0 0 12px rgba(6, 182, 212, 0.2);

      .tab-icon {
        transform: scale(1.1);
      }
    }

    .tab-icon {
      font-size: 16px;
      transition: transform 0.25s ease;
    }

    .tab-label {
      letter-spacing: 0.5px;
    }
  }
}

// ---- 章节工具栏 ----
.chapter-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  flex-wrap: wrap;
  gap: 12px;

  .section-title {
    font-size: 18px;
    font-weight: 500;
    color: #fff;
    letter-spacing: 1px;

    .chapter-count {
      font-size: 13px;
      font-weight: 400;
      color: rgba(255, 255, 255, 0.35);
    }
  }

  .toolbar-actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }
}

// ---- 章节表格 ----
.chapter-table-wrapper {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  overflow: hidden;
}

.chapter-table {
  width: 100%;
  border-collapse: collapse;

  thead {
    background: rgba(255, 255, 255, 0.04);

    th {
      padding: 14px 20px;
      font-size: 12px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.4);
      text-align: left;
      text-transform: uppercase;
      letter-spacing: 1px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    }
  }

  tbody {
    .chapter-row {
      transition: background 0.2s;
      border-bottom: 1px solid rgba(255, 255, 255, 0.04);

      &:last-child {
        border-bottom: none;
      }

      &:hover {
        background: rgba(255, 255, 255, 0.04);
      }

      td {
        padding: 16px 20px;
        font-size: 14px;
        color: rgba(255, 255, 255, 0.7);
        vertical-align: middle;
      }
    }
  }

  .col-index {
    width: 80px;

    .index-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      background: rgba(6, 182, 212, 0.12);
      color: rgba(6, 182, 212, 0.8);
      font-size: 13px;
      font-weight: 500;
    }
  }

  .col-title {
    .chapter-title-text {
      color: rgba(255, 255, 255, 0.85);
      font-weight: 500;
    }
  }

  .col-status {
    width: 100px;
  }

  .col-words {
    width: 100px;
    color: rgba(255, 255, 255, 0.35);
    font-size: 13px;
  }

  .col-time {
    width: 170px;
    color: rgba(255, 255, 255, 0.3);
    font-size: 13px;
  }

  .col-actions {
    width: 100px;
    text-align: right;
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
    padding: 20px 16px;
  }

  .novel-info-card {
    padding: 20px;

    .info-main {
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }
  }

  .chapter-table {
    .col-words,
    .col-time {
      display: none;
    }
  }
}
</style>
