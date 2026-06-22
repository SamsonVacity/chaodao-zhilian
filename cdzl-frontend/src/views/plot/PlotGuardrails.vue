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
          <n-breadcrumb-item><span class="breadcrumb-current">质量护栏</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🛡️ 质量护栏</h2>
        <p class="page-desc">七维质量检测，确保每个章节符合叙事品质标准。</p>

        <!-- 触发区域 -->
        <div class="trigger-section">
          <div class="trigger-row">
            <el-select v-model="checkChapter" placeholder="选择章节" style="width:240px" filterable>
              <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order ?? ch.chapterNumber}章 ${ch.title || ''}`" :value="ch.id" />
            </el-select>
            <el-button type="primary" :loading="checking" @click="runCheck" :disabled="!checkChapter">
              <el-icon><CaretRight /></el-icon>执行质量检查
            </el-button>
          </div>
          <p v-if="lastCheckTime" class="last-check-time">上次检查：{{ lastCheckTime }}</p>
        </div>

        <!-- 加载状态 -->
        <div v-if="checking" class="loading-area">
          <el-icon class="loading-icon" :size="32"><Loading /></el-icon>
          <span>正在执行七维质量检查...</span>
        </div>

        <!-- 检查结果 -->
        <template v-if="checkResult && !checking">
          <!-- 总览区域 -->
          <div class="overview-section">
            <h3 class="section-title">📊 质量总览</h3>
            <div class="overview-layout">
              <!-- 环形总进度 -->
              <div class="score-circle-container">
                <svg viewBox="0 0 160 160" class="score-circle">
                  <circle cx="80" cy="80" r="68" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="10" />
                  <circle cx="80" cy="80" r="68" fill="none" :stroke="scoreColor" stroke-width="10"
                    stroke-linecap="round" :stroke-dasharray="circumference"
                    :stroke-dashoffset="scoreOffset" class="score-arc" />
                </svg>
                <div class="score-inner">
                  <span class="score-value" :style="{ color: scoreColor }">{{ weightedScore }}</span>
                  <span class="score-unit">分</span>
                  <span class="score-grade" :style="{ color: scoreColor }">{{ scoreGrade }}</span>
                </div>
              </div>
              <!-- 总览统计 -->
              <div class="overview-stats">
                <div class="overview-stat pass">
                  <span class="stat-val">{{ passCount }}</span>
                  <span class="stat-label">通过</span>
                </div>
                <div class="overview-stat warn">
                  <span class="stat-val">{{ warnCount }}</span>
                  <span class="stat-label">警告</span>
                </div>
                <div class="overview-stat fail">
                  <span class="stat-val">{{ failCount }}</span>
                  <span class="stat-label">未通过</span>
                </div>
                <div class="overview-stat">
                  <span class="stat-val">{{ totalIssues }}</span>
                  <span class="stat-label">总问题</span>
                </div>
              </div>
            </div>
          </div>

          <!-- 七维护栏卡片 -->
          <div class="guardrails-section">
            <h3 class="section-title">🛡️ 七维护栏详情</h3>
            <div class="guardrails-grid">
              <div v-for="item in guardrailItems" :key="item.key" class="guardrail-card" :class="item.status">
                <div class="card-header">
                  <span class="card-icon">{{ item.icon }}</span>
                  <div class="card-title-area">
                    <span class="card-title">{{ item.label }}</span>
                    <span class="card-weight">权重 {{ item.weight }}%</span>
                  </div>
                  <div class="card-score" :class="item.status">
                    {{ item.score }}
                  </div>
                </div>
                <div class="card-progress">
                  <div class="progress-bar-bg">
                    <div class="progress-bar-fill" :class="item.status" :style="{ width: item.score + '%' }"></div>
                  </div>
                </div>
                <div v-if="item.issues && item.issues.length" class="card-issues">
                  <div v-for="(issue, i) in item.issues" :key="i" class="issue-row">
                    <span class="issue-severity" :class="issue.severity">{{ issue.severity === 'error' ? '❌' : issue.severity === 'warning' ? '⚠️' : '💡' }}</span>
                    <span class="issue-text">{{ issue.message || issue.description || issue }}</span>
                  </div>
                </div>
                <div v-else class="card-no-issues">
                  <span>✅ 未发现问题</span>
                </div>
              </div>
            </div>
          </div>

          <!-- 所有问题汇总面板 -->
          <div class="issues-panel" v-if="allIssues.length > 0">
            <h3 class="section-title">🔍 问题详情（{{ allIssues.length }}）</h3>
            <el-collapse accordion>
              <el-collapse-item v-for="(issue, idx) in allIssues" :key="idx"
                :title="`${idx + 1}. [${issue.guardrail}] ${issue.message || issue.description}`">
                <div class="issue-detail">
                  <div class="issue-meta">
                    <n-tag size="tiny" :bordered="false"
                      :type="issue.severity === 'error' ? 'error' : issue.severity === 'warning' ? 'warning' : 'info'">
                      {{ issue.severity === 'error' ? '严重' : issue.severity === 'warning' ? '警告' : '建议' }}
                    </n-tag>
                    <span class="issue-guardrail">{{ issue.guardrailLabel }}</span>
                    <span class="issue-position" v-if="issue.position">位置：{{ issue.position }}</span>
                  </div>
                  <div class="issue-description">
                    <p>{{ issue.message || issue.description }}</p>
                    <div v-if="issue.suggestion" class="issue-suggestion">
                      <strong>建议：</strong>{{ issue.suggestion }}
                    </div>
                  </div>
                </div>
              </el-collapse-item>
            </el-collapse>
          </div>
        </template>

        <!-- 空状态：未检查 -->
        <div v-if="!checking && !checkResult" class="empty-area">
          <div class="empty-icon">🛡️</div>
          <p>尚未执行质量检查</p>
          <p style="font-size:12px;color:rgba(255,255,255,0.3)">选择章节后点击"执行质量检查"开始</p>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Loading, CaretRight } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi, plotChaptersApi } from '@/api/plot'
import { plotGuardrailsApi, GUARDRAIL_WEIGHTS, GUARDRAIL_LABELS } from '@/api/plot/guardrails'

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

// ===== 工具函数 =====
const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

// ===== 数据 =====
const chapters = ref<any[]>([])
const checkChapter = ref('')
const checking = ref(false)
const checkResult = ref<any>(null)
const lastCheckTime = ref('')

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch { }
}
const fetchChapters = async () => {
  try { const res: any = await plotChaptersApi.list(novelId.value); chapters.value = Array.isArray(res) ? res : (res?.data || []) } catch { }
}

// ===== 执行检查 =====
const runCheck = async () => {
  if (!checkChapter.value) { ElMessage.warning('请选择章节'); return }
  checking.value = true
  checkResult.value = null
  try {
    const res: any = await plotGuardrailsApi.check(novelId.value, {
      chapterId: checkChapter.value,
    })
    checkResult.value = res?.data || res
    lastCheckTime.value = formatTime(new Date().toISOString())
    ElMessage.success('质量检查完成')
  } catch {
    ElMessage.error('质量检查执行失败')
  } finally {
    checking.value = false
  }
}

// ===== 计算属性 =====
const guardrailKeys = Object.keys(GUARDRAIL_WEIGHTS) as Array<keyof typeof GUARDRAIL_WEIGHTS>

const guardrailIcons: Record<string, string> = {
  language_style: '✍️',
  character_consistency: '👤',
  plot_density: '📊',
  rhythm: '🎵',
  viewpoint: '👁️',
  macro_pacing: '⏱️',
  naming: '🏷️',
}

const guardrailItems = computed(() => {
  if (!checkResult.value) return []
  const results = checkResult.value.results || checkResult.value.guardrails || {}
  return guardrailKeys.map(key => {
    const data = results[key] || {}
    const score = data.score ?? data.overall ?? 0
    const issues = data.issues || []
    let status = 'good'
    if (score < 60) status = 'bad'
    else if (score < 80) status = 'warn'
    return {
      key,
      label: GUARDRAIL_LABELS[key] || key,
      weight: GUARDRAIL_WEIGHTS[key],
      icon: guardrailIcons[key] || '📋',
      score,
      status,
      issues: Array.isArray(issues) ? issues : [],
    }
  })
})

const weightedScore = computed(() => {
  if (!guardrailItems.value.length) return '--'
  let total = 0
  guardrailItems.value.forEach(item => {
    total += (item.score * item.weight) / 100
  })
  return Math.round(total)
})

const scoreColor = computed(() => {
  const s = weightedScore.value
  if (typeof s !== 'number') return 'rgba(255,255,255,0.3)'
  if (s >= 80) return '#10b981'
  if (s >= 60) return '#f59e0b'
  return '#ef4444'
})

const scoreGrade = computed(() => {
  const s = weightedScore.value
  if (typeof s !== 'number') return '--'
  if (s >= 80) return '优秀'
  if (s >= 60) return '良好'
  return '需改进'
})

const circumference = 2 * Math.PI * 68
const scoreOffset = computed(() => {
  const s = weightedScore.value
  if (typeof s !== 'number') return circumference
  return circumference - (s / 100) * circumference
})

const passCount = computed(() => guardrailItems.value.filter(i => i.score >= 80).length)
const warnCount = computed(() => guardrailItems.value.filter(i => i.score >= 60 && i.score < 80).length)
const failCount = computed(() => guardrailItems.value.filter(i => i.score < 60).length)

const totalIssues = computed(() => {
  return guardrailItems.value.reduce((sum, item) => sum + item.issues.length, 0)
})

const allIssues = computed(() => {
  const list: any[] = []
  guardrailItems.value.forEach(item => {
    item.issues.forEach((issue: any) => {
      list.push({
        ...issue,
        guardrail: item.key,
        guardrailLabel: item.label,
        severity: issue.severity || (item.score < 60 ? 'error' : item.score < 80 ? 'warning' : 'info'),
      })
    })
  })
  return list
})

// ===== 导航 =====
const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchChapters()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.page-desc { font-size: 14px; color: rgba(255,255,255,0.45); margin-bottom: 24px; }

// ===== 触发区域 =====
.trigger-section {
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06);
  border-radius: 14px; padding: 20px 24px; margin-bottom: 24px;
}
.trigger-row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.last-check-time { font-size: 12px; color: rgba(255,255,255,0.25); margin-top: 10px; }

// ===== 总览区域 =====
.overview-section { margin-bottom: 32px; }
.section-title { font-size: 16px; font-weight: 500; color: #fff; margin-bottom: 16px; }
.overview-layout { display: flex; gap: 40px; align-items: center; flex-wrap: wrap; }

// 环形进度
.score-circle-container { position: relative; width: 160px; height: 160px; flex-shrink: 0; }
.score-circle { width: 160px; height: 160px; transform: rotate(-90deg); }
.score-arc { transition: stroke-dashoffset 0.8s ease, stroke 0.5s; }
.score-inner {
  position: absolute; top: 0; left: 0; width: 100%; height: 100%;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
}
.score-value { font-size: 36px; font-weight: 700; }
.score-unit { font-size: 14px; color: rgba(255,255,255,0.4); margin-top: -2px; }
.score-grade { font-size: 13px; font-weight: 500; margin-top: 2px; }

// 统计
.overview-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.overview-stat {
  text-align: center; padding: 16px 24px; background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.06); border-radius: 10px;
  &.pass { border-left: 3px solid #10b981; }
  &.warn { border-left: 3px solid #f59e0b; }
  &.fail { border-left: 3px solid #ef4444; }
}
.stat-val { font-size: 24px; font-weight: 700; color: #fff; display: block; }
.stat-label { font-size: 12px; color: rgba(255,255,255,0.4); margin-top: 4px; display: block; }

// ===== 七维卡片网格 =====
.guardrails-section { margin-bottom: 32px; }
.guardrails-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 16px; }

.guardrail-card {
  background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06);
  border-radius: 14px; padding: 20px; transition: all 0.3s;
  &.good { border-left: 3px solid #10b981; }
  &.warn { border-left: 3px solid #f59e0b; }
  &.bad { border-left: 3px solid #ef4444; }
  &:hover { background: rgba(255,255,255,0.06); transform: translateY(-1px); }
}

.card-header { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.card-icon { font-size: 22px; flex-shrink: 0; }
.card-title-area { flex: 1; min-width: 0; }
.card-title { font-size: 14px; font-weight: 500; color: #fff; display: block; }
.card-weight { font-size: 11px; color: rgba(255,255,255,0.3); }
.card-score {
  font-size: 24px; font-weight: 700; padding: 4px 12px; border-radius: 8px; flex-shrink: 0;
  &.good { color: #10b981; background: rgba(16,185,129,0.1); }
  &.warn { color: #f59e0b; background: rgba(245,158,11,0.1); }
  &.bad { color: #ef4444; background: rgba(239,68,68,0.1); }
}

// 进度条
.card-progress { margin-bottom: 12px; }
.progress-bar-bg { height: 6px; border-radius: 3px; background: rgba(255,255,255,0.08); overflow: hidden; }
.progress-bar-fill { height: 100%; border-radius: 3px; transition: width 0.8s ease;
  &.good { background: linear-gradient(90deg, #10b981, #34d399); }
  &.warn { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
  &.bad { background: linear-gradient(90deg, #ef4444, #f87171); }
}

// 问题行
.card-issues { display: flex; flex-direction: column; gap: 6px; }
.issue-row { display: flex; gap: 6px; align-items: flex-start; font-size: 12px; }
.issue-severity { flex-shrink: 0; margin-top: 1px; }
.issue-text { color: rgba(255,255,255,0.5); line-height: 1.5; }
.card-no-issues { font-size: 12px; color: rgba(16,185,129,0.6); }

// ===== 问题汇总面板 =====
.issues-panel { margin-top: 24px; }

// Element Plus 折叠面板暗色覆盖
::deep(.el-collapse) {
  border: none;
  --el-collapse-header-bg-color: rgba(255,255,255,0.04);
  --el-collapse-content-bg-color: rgba(255,255,255,0.02);
}
::deep(.el-collapse-item) {
  border: 1px solid rgba(255,255,255,0.06); border-radius: 10px; margin-bottom: 8px; overflow: hidden;
}
::deep(.el-collapse-item__header) {
  color: rgba(255,255,255,0.75); padding: 14px 16px; font-size: 13px; border: none;
  background: rgba(255,255,255,0.04);
}
::deep(.el-collapse-item__wrap) { border: none; background: rgba(255,255,255,0.02); }
::deep(.el-collapse-item__content) { padding: 16px; }

.issue-detail { color: rgba(255,255,255,0.6); }
.issue-meta { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.issue-guardrail { font-size: 12px; color: rgba(255,255,255,0.35); }
.issue-position { font-size: 12px; color: rgba(255,255,255,0.3); }
.issue-description {
  p { font-size: 14px; line-height: 1.7; color: rgba(255,255,255,0.55); }
  .issue-suggestion { margin-top: 10px; padding: 10px 14px; background: rgba(6,182,212,0.08); border-radius: 8px; font-size: 13px; color: rgba(6,182,212,0.8); line-height: 1.6;
    strong { color: #06b6d4; }
  }
}

// Element 暗色覆盖
::deep(.el-select .el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow: none; }
::deep(.el-select .el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow: none; }
::deep(.el-input__inner) { color: rgba(255,255,255,0.85); }

@media (max-width: 768px) {
  .overview-layout { flex-direction: column; align-items: center; gap: 20px; }
  .overview-stats { grid-template-columns: 1fr 1fr; }
  .guardrails-grid { grid-template-columns: 1fr; }
}
</style>
