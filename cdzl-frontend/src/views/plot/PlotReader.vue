<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>

    <header class="plot-header">
      <button class="back-btn" @click="goBack">
        <span class="back-arrow">←</span>
        <span class="back-text">返回详情</span>
      </button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">读者模拟</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">👥 读者模拟</h2>
        <p class="page-desc">模拟三种读者人设对你的章节进行评分反馈，发现叙事盲区。</p>

        <!-- 触发区域 -->
        <div class="trigger-panel">
          <div class="trigger-left">
            <el-input v-model="targetChapterId" placeholder="章节ID（如 3 或最新章）" style="width:200px" />
            <el-button type="primary" :loading="simulating" @click="runSimulation">
              <el-icon><VideoPlay /></el-icon>运行读者模拟
            </el-button>
          </div>
          <div class="trigger-right">
            <span class="persona-hint">人设：硬核读者 · 休闲读者 · 挑剔读者</span>
          </div>
        </div>

        <!-- 模拟结果卡片 -->
        <div v-if="simulating" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon><p>AI 正在以三种读者视角审阅...</p></div>

        <div v-if="latestResults.length > 0 && !simulating" class="results-section">
          <h3 class="section-title">最新模拟结果</h3>
          <div class="result-grid">
            <div v-for="r in latestResults" :key="r.persona" :class="['result-card', r.persona]">
              <div class="result-header">
                <span class="persona-icon">{{ personaIcon(r.persona) }}</span>
                <div>
                  <h4 class="persona-name">{{ personaName(r.persona) }}</h4>
                  <p class="persona-desc">{{ personaDesc(r.persona) }}</p>
                </div>
              </div>
              <div class="scores-row">
                <div class="score-item">
                  <span class="score-label">悬疑</span>
                  <span class="score-value" :style="{ color: scoreColor(r.suspense) }">{{ r.suspense ?? '--' }}</span>
                </div>
                <div class="score-item">
                  <span class="score-label">爽感</span>
                  <span class="score-value" :style="{ color: scoreColor(r.thrill) }">{{ r.thrill ?? '--' }}</span>
                </div>
                <div class="score-item">
                  <span class="score-label">翻页欲</span>
                  <span class="score-value" :style="{ color: scoreColor(r.churn) }">{{ r.churn ?? '--' }}</span>
                </div>
                <div class="score-item">
                  <span class="score-label">共情</span>
                  <span class="score-value" :style="{ color: scoreColor(r.emotionalResonance) }">{{ r.emotionalResonance ?? '--' }}</span>
                </div>
              </div>
              <div v-if="r.comment" class="result-comment">{{ r.comment }}</div>
            </div>
          </div>
        </div>

        <!-- 历史记录 -->
        <div class="toolbar" style="margin-top:28px">
          <span class="toolbar-title">历史模拟记录（共 {{ feedbacks.length }} 条）</span>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="feedbacks.length === 0" class="empty-area">
          <div class="empty-icon">👥</div>
          <p>暂无读者反馈记录</p>
          <p style="font-size:12px;color:rgba(255,255,255,0.3)">输入章节ID并点击"运行读者模拟"</p>
        </div>
        <div v-else class="feedback-list">
          <div v-for="f in feedbacks" :key="f.id" class="feedback-card" @click="showFeedbackDetail(f)">
            <div class="fb-left">
              <span class="fb-chapter">第 {{ f.chapterId || '?' }} 章</span>
              <span class="fb-persona">{{ personaIcon(f.persona) }} {{ personaName(f.persona) }}</span>
            </div>
            <div class="fb-scores">
              <span>悬疑 {{ f.suspense ?? '--' }}</span>
              <span>爽感 {{ f.thrill ?? '--' }}</span>
              <span>翻页 {{ f.churn ?? '--' }}</span>
              <span>共情 {{ f.emotionalResonance ?? '--' }}</span>
            </div>
            <span class="fb-time">{{ formatTime(f.createdAt) }}</span>
          </div>
        </div>

        <!-- 详情弹窗 -->
        <el-dialog v-model="showDetailDialog" title="反馈详情" width="500px" destroy-on-close class="dark-dialog">
          <div v-if="detailFeedback" class="detail-content">
            <div class="detail-meta">
              <span>{{ personaIcon(detailFeedback.persona) }} {{ personaName(detailFeedback.persona) }}</span>
              <span class="detail-info">第 {{ detailFeedback.chapterId || '?' }} 章</span>
              <span class="detail-time">{{ formatTime(detailFeedback.createdAt) }}</span>
            </div>
            <div class="detail-scores">
              <div class="ds-item"><span class="ds-label">悬疑</span><span class="ds-val">{{ detailFeedback.suspense ?? '--' }}</span></div>
              <div class="ds-item"><span class="ds-label">爽感</span><span class="ds-val">{{ detailFeedback.thrill ?? '--' }}</span></div>
              <div class="ds-item"><span class="ds-label">翻页欲</span><span class="ds-val">{{ detailFeedback.churn ?? '--' }}</span></div>
              <div class="ds-item"><span class="ds-label">情感共鸣</span><span class="ds-val">{{ detailFeedback.emotionalResonance ?? '--' }}</span></div>
            </div>
            <div v-if="detailFeedback.comment" class="detail-body">{{ detailFeedback.comment }}</div>
          </div>
        </el-dialog>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Loading, VideoPlay } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'
import { plotReaderFeedbackApi } from '@/api/plot/reader'

const router = useRouter()
const route = useRoute()
const novelId = computed(() => route.params.novelId as string)
const novelTitle = ref('')

// ===== 星空背景 =====
const bgCanvas = ref<HTMLCanvasElement | null>(null)
let animFrame: number | null = null
let W = 0, H = 0
interface BgStar { x: number; y: number; r: number; alpha: number; speed: number; phase: number }
const bgStars: BgStar[] = []
const initBg = () => {
  const c = bgCanvas.value; if (!c) return; W = c.width = window.innerWidth; H = c.height = window.innerHeight
  bgStars.length = 0
  for (let i = 0; i < 100; i++) bgStars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.5 + 0.3, alpha: Math.random() * 0.5 + 0.2, speed: Math.random() * 0.0003 + 0.0001, phase: Math.random() * Math.PI * 2 })
}
const drawBg = (t: number) => {
  const c = bgCanvas.value; if (!c) return
  const ctx = c.getContext('2d'); if (!ctx) return; ctx.clearRect(0, 0, W, H)
  const cx = W / 2, cy = H / 2, pulse = 1 + 0.1 * Math.sin(t * 0.0005), glowR = Math.min(W, H) * 0.12 * pulse
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR)
  glow.addColorStop(0, 'rgba(6, 182, 212, 0.08)'); glow.addColorStop(0.5, 'rgba(6, 182, 212, 0.04)'); glow.addColorStop(1, 'transparent')
  ctx.beginPath(); ctx.arc(cx, cy, glowR, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill()
  bgStars.forEach(s => { const a = s.alpha * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase)); ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill() })
}
const animate = (t: number) => { drawBg(t); animFrame = requestAnimationFrame(animate) }

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

const personaIcon = (p: string) => ({ hardcore: '🧐', casual: '😊', nitpicker: '🔍' } as any)[p] || '👤'
const personaName = (p: string) => ({ hardcore: '硬核读者', casual: '休闲读者', nitpicker: '挑剔读者' } as any)[p] || p
const personaDesc = (p: string) => ({ hardcore: '逻辑严密，注重合理性', casual: '追求爽感，看重节奏', nitpicker: '细节控，挑剔漏洞' } as any)[p] || ''

const scoreColor = (v: number) => {
  if (v == null) return 'rgba(255,255,255,0.3)'
  if (v >= 8) return '#10b981'
  if (v >= 6) return '#f59e0b'
  return '#ef4444'
}

// ===== 数据 =====
const targetChapterId = ref('')
const simulating = ref(false)
const loading = ref(false)
const latestResults = ref<any[]>([])
const feedbacks = ref<any[]>([])

interface FeedbackItem {
  id: string; persona: string; chapterId?: string; suspense?: number; thrill?: number; churn?: number;
  emotionalResonance?: number; comment?: string; createdAt?: string;
}

const runSimulation = async () => {
  if (!targetChapterId.value.trim()) { ElMessage.warning('请输入章节ID'); return }
  simulating.value = true; latestResults.value = []
  try {
    const res: any = await plotReaderFeedbackApi.simulate(novelId.value, { chapterId: targetChapterId.value.trim() })
    const data = Array.isArray(res) ? res : (res?.data || res?.results || [])
    latestResults.value = data
    ElMessage.success('读者模拟完成')
    await fetchFeedbacks()
  } catch { ElMessage.error('模拟失败') }
  finally { simulating.value = false }
}

const fetchFeedbacks = async () => {
  loading.value = true
  try { const res: any = await plotReaderFeedbackApi.list(novelId.value); feedbacks.value = Array.isArray(res) ? res : (res?.data || []) }
  catch { feedbacks.value = [] }
  finally { loading.value = false }
}

const showDetailDialog = ref(false)
const detailFeedback = ref<FeedbackItem | null>(null)
const showFeedbackDetail = (f: FeedbackItem) => { detailFeedback.value = f; showDetailDialog.value = true }

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchFeedbacks()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.page-desc { font-size: 14px; color: rgba(255,255,255,0.45); margin-bottom: 20px; }

.trigger-panel {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;
  padding: 20px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px; margin-bottom: 24px;
}
.trigger-left { display: flex; align-items: center; gap: 10px; }
.trigger-right { .persona-hint { font-size: 13px; color: rgba(255,255,255,0.35); } }

.results-section { margin-bottom: 8px; }
.section-title { font-size: 16px; font-weight: 600; color: #fff; margin-bottom: 14px; }

.result-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
.result-card {
  background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px; padding: 20px;
  transition: all 0.3s;
  &.hardcore { border-left: 3px solid #6366f1; }
  &.casual { border-left: 3px solid #10b981; }
  &.nitpicker { border-left: 3px solid #f59e0b; }
}
.result-header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
.persona-icon { font-size: 28px; }
.persona-name { font-size: 15px; font-weight: 600; color: #fff; }
.persona-desc { font-size: 12px; color: rgba(255,255,255,0.35); }

.scores-row { display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap: 8px; margin-bottom: 14px; }
.score-item { text-align: center; padding: 10px 4px; background: rgba(0,0,0,0.2); border-radius: 8px; }
.score-label { font-size: 11px; color: rgba(255,255,255,0.35); display: block; margin-bottom: 4px; }
.score-value { font-size: 22px; font-weight: 700; }

.result-comment { font-size: 13px; color: rgba(255,255,255,0.55); line-height: 1.6; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.06); }

// 历史记录列表
.feedback-list { display: flex; flex-direction: column; gap: 8px; }
.feedback-card {
  display: flex; align-items: center; gap: 16px; padding: 14px 18px;
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.05); border-radius: 10px;
  cursor: pointer; transition: all 0.2s; flex-wrap: wrap;
  &:hover { border-color: rgba(6,182,212,0.2); background: rgba(255,255,255,0.05); }
}
.fb-left { display: flex; align-items: center; gap: 10px; min-width: 160px; }
.fb-chapter { font-size: 13px; color: #06b6d4; font-weight: 500; }
.fb-persona { font-size: 13px; color: rgba(255,255,255,0.6); }
.fb-scores { display: flex; gap: 16px; flex: 1; font-size: 12px; color: rgba(255,255,255,0.4); }
.fb-time { font-size: 11px; color: rgba(255,255,255,0.25); white-space: nowrap; }

// 详情弹窗
.detail-content { color: rgba(255,255,255,0.7); }
.detail-meta { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; font-size: 14px; }
.detail-info { color: rgba(255,255,255,0.35); font-size: 12px; }
.detail-time { color: rgba(255,255,255,0.25); font-size: 12px; margin-left: auto; }
.detail-scores { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
.ds-item { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: rgba(0,0,0,0.2); border-radius: 8px; }
.ds-label { font-size: 13px; color: rgba(255,255,255,0.45); }
.ds-val { font-size: 18px; font-weight: 700; color: #06b6d4; }
.detail-body { background: rgba(255,255,255,0.03); border-radius: 10px; padding: 16px; line-height: 1.8; font-size: 14px; color: rgba(255,255,255,0.6); }
</style>
