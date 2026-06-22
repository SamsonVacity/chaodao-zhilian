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
          <n-breadcrumb-item><span class="breadcrumb-current">新书向导</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🚀 新书向导</h2>

        <!-- 进度条 -->
        <div class="progress-section">
          <el-progress :percentage="overallProgress" :color="'#06b6d4'" :stroke-width="10" />
          <span class="progress-label">{{ completedStages }}/{{ stages.length }} 阶段完成</span>
        </div>

        <!-- 阶段步骤条 -->
        <div class="stage-stepper">
          <div
            v-for="(stage, i) in stages"
            :key="stage.stageKey"
            class="step-item"
            :class="{
              completed: stage.isCompleted,
              active: currentStageIndex === i,
              skipped: stage.isSkipped,
            }"
            @click="selectStage(i)"
          >
            <div class="step-circle">
              <span v-if="stage.isCompleted">✓</span>
              <span v-else-if="stage.isSkipped">−</span>
              <span v-else>{{ i + 1 }}</span>
            </div>
            <span class="step-label">{{ stage.stageName }}</span>
            <n-tag v-if="stage.isCompleted" size="tiny" :bordered="false" type="success">完成</n-tag>
            <n-tag v-else-if="stage.isSkipped" size="tiny" :bordered="false" type="warning">跳过</n-tag>
          </div>
        </div>

        <!-- 当前阶段内容 -->
        <div v-if="currentStage" class="stage-content">
          <div class="stage-header">
            <h3>阶段 {{ currentStage.stageOrder || currentStageIndex + 1 }}：{{ currentStage.stageName }}</h3>
            <p class="stage-desc">{{ stageDescription(currentStage.stageKey) }}</p>
          </div>

          <!-- 输入表单 -->
          <div v-if="!currentStage.isCompleted && !currentStage.isSkipped" class="stage-form">
            <div class="stage-input-area">
              <component :is="stageInputComponent" :stage="currentStage" v-model="stageInputData" />
            </div>
            <div class="stage-actions">
              <el-button @click="skipStage">跳过</el-button>
              <el-button type="primary" :loading="generating" @click="generateStage">
                🤖 AI 生成
              </el-button>
              <el-button type="success" @click="completeStage" :disabled="!stageInputData || Object.keys(stageInputData).length === 0">
                完成阶段
              </el-button>
            </div>
          </div>

          <!-- 已完成阶段的预览 -->
          <div v-if="currentStage.isCompleted || currentStage.isSkipped" class="stage-preview">
            <div v-if="currentStage.isSkipped" class="skipped-notice">此阶段已跳过</div>
            <div v-else-if="currentStage.outputData" class="preview-content">
              <h4>生成内容预览</h4>
              <pre>{{ JSON.stringify(currentStage.outputData, null, 2) }}</pre>
            </div>
            <div v-if="currentStage.inputData && Object.keys(currentStage.inputData).length" class="preview-input">
              <h5>输入数据</h5>
              <pre>{{ JSON.stringify(currentStage.inputData, null, 2) }}</pre>
            </div>
            <el-button v-if="currentStage.isSkipped" size="small" type="primary" @click="resumeStage">恢复此阶段</el-button>
          </div>
        </div>

        <div v-if="!stages.length && !loading" class="empty-area">
          <div class="empty-icon">🚀</div>
          <p>尚未初始化新书向导</p>
          <el-button type="primary" @click="initOnboarding">初始化向导</el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, h } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Loading } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'
import { plotOnboardingApi } from '@/api/plot/onboarding'

const router = useRouter()
const route = useRoute()
const novelId = computed(() => route.params.novelId as string)
const novelTitle = ref('')

// 星空背景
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

// 阶段定义
const STAGE_DEFS = [
  { stageKey: 'concept', stageName: '故事概念', stageOrder: 0 },
  { stageKey: 'genre', stageName: '类型设定', stageOrder: 1 },
  { stageKey: 'world_setting', stageName: '世界设定', stageOrder: 2 },
  { stageKey: 'characters', stageName: '角色创建', stageOrder: 3 },
  { stageKey: 'plot_outline', stageName: '情节大纲', stageOrder: 4 },
  { stageKey: 'chapter_one', stageName: '第一章', stageOrder: 5 },
]
const stageDescriptions: Record<string, string> = {
  concept: '定义故事的核心概念、主题和基调。一句话概括你想讲的故事。',
  genre: '确定小说的类型（奇幻、科幻、悬疑等）和目标读者群体。',
  world_setting: '构建故事发生的世界观，包括时代背景、社会结构、魔法/科技体系。',
  characters: '创建主要角色，包括主角、反派和重要配角的基本信息。',
  plot_outline: '规划故事的主要情节线，确定关键转折点和结局方向。',
  chapter_one: '为第一章生成初步内容，建立开篇基调。',
}

interface StageItem { id: string; stageKey: string; stageName: string; stageOrder: number; isCompleted: boolean; isSkipped: boolean; inputData?: any; outputData?: any }
const stages = ref<StageItem[]>([])
const loading = ref(true)
const currentStageIndex = ref(0)
const currentStage = computed(() => stages.value[currentStageIndex.value] || null)

const completedStages = computed(() => stages.value.filter(s => s.isCompleted).length)
const overallProgress = computed(() => stages.value.length ? Math.round((completedStages.value / stages.value.length) * 100) : 0)

// 阶段输入数据
const stageInputData = ref<any>({})
const generating = ref(false)

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}

const fetchStages = async () => {
  loading.value = true
  try {
    const res: any = await plotOnboardingApi.getStages(novelId.value)
    const data = Array.isArray(res) ? res : (res?.data || [])
    if (data.length) {
      stages.value = data.sort((a: any, b: any) => (a.stageOrder || 0) - (b.stageOrder || 0))
    }
  } catch { /* stages may not exist yet */ }
  finally { loading.value = false }
}

const initOnboarding = async () => {
  loading.value = true
  try {
    await plotOnboardingApi.initStages(novelId.value)
    await fetchStages()
    ElMessage.success('向导已初始化')
  } catch { ElMessage.error('初始化失败') }
  finally { loading.value = false }
}

const selectStage = (i: number) => {
  currentStageIndex.value = i
  stageInputData.value = stages.value[i]?.inputData ? { ...stages.value[i].inputData } : {}
}

const generateStage = async () => {
  if (!currentStage.value) return
  generating.value = true
  try {
    const res: any = await plotOnboardingApi.generateStage(currentStage.value.id, stageInputData.value)
    const result = res?.data || res
    if (result?.outputData) {
      // Update stage with generated data
      const idx = currentStageIndex.value
      stages.value[idx].outputData = result.outputData
    }
    ElMessage.success('AI 内容已生成')
  } catch { ElMessage.error('生成失败') }
  finally { generating.value = false }
}

const completeStage = async () => {
  if (!currentStage.value) return
  try {
    await plotOnboardingApi.completeStage(currentStage.value.id, stageInputData.value)
    const idx = currentStageIndex.value
    stages.value[idx].isCompleted = true
    stages.value[idx].inputData = { ...stageInputData.value }
    ElMessage.success('阶段已完成')
    // Auto-advance
    if (idx < stages.value.length - 1) currentStageIndex.value = idx + 1
  } catch { ElMessage.error('完成阶段失败') }
}

const skipStage = async () => {
  if (!currentStage.value) return
  try {
    await plotOnboardingApi.skipStage(currentStage.value.id)
    const idx = currentStageIndex.value
    stages.value[idx].isSkipped = true
    ElMessage.info('阶段已跳过')
    if (idx < stages.value.length - 1) currentStageIndex.value = idx + 1
  } catch { ElMessage.error('操作失败') }
}

const resumeStage = async () => {
  if (!currentStage.value) return
  try {
    await plotOnboardingApi.skipStage(currentStage.value.id) // toggle skip off
    const idx = currentStageIndex.value
    stages.value[idx].isSkipped = false
  } catch { ElMessage.error('操作失败') }
}

// 动态输入组件
const stageInputComponent = computed(() => {
  const key = currentStage.value?.stageKey
  const components: Record<string, any> = {
    concept: { render() { return h('div', [
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin-bottom:8px' }, '核心概念'),
      h('el-input', { modelValue: stageInputData.value.concept, 'onUpdate:modelValue': (v: string) => stageInputData.value.concept = v, type: 'textarea', rows: 4, placeholder: '一句话描述你的故事...', style: 'width:100%' }),
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin:12px 0 8px' }, '主题'),
      h('el-input', { modelValue: stageInputData.value.theme, 'onUpdate:modelValue': (v: string) => stageInputData.value.theme = v, placeholder: '故事主题', style: 'width:100%' }),
    ]) }},
    genre: { render() { return h('div', [
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin-bottom:8px' }, '主要类型'),
      h('el-select', { modelValue: stageInputData.value.genre, 'onUpdate:modelValue': (v: string) => stageInputData.value.genre = v, placeholder: '选择类型', style: 'width:100%' }, () => [
        h('el-option', { label: '奇幻', value: 'fantasy' }), h('el-option', { label: '科幻', value: 'scifi' }),
        h('el-option', { label: '悬疑', value: 'mystery' }), h('el-option', { label: '爱情', value: 'romance' }),
        h('el-option', { label: '恐怖', value: 'horror' }), h('el-option', { label: '历史', value: 'historical' }),
        h('el-option', { label: '都市', value: 'urban' }), h('el-option', { label: '武侠', value: 'wuxia' }),
      ]),
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin:12px 0 8px' }, '目标读者'),
      h('el-input', { modelValue: stageInputData.value.targetAudience, 'onUpdate:modelValue': (v: string) => stageInputData.value.targetAudience = v, placeholder: '如：青少年、成人...', style: 'width:100%' }),
    ]) }},
    world_setting: { render() { return h('div', [
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin-bottom:8px' }, '时代背景'),
      h('el-input', { modelValue: stageInputData.value.era, 'onUpdate:modelValue': (v: string) => stageInputData.value.era = v, placeholder: '如：中世纪、近未来...', style: 'width:100%' }),
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin:12px 0 8px' }, '世界观描述'),
      h('el-input', { modelValue: stageInputData.value.worldDescription, 'onUpdate:modelValue': (v: string) => stageInputData.value.worldDescription = v, type: 'textarea', rows: 4, placeholder: '描述你的世界...', style: 'width:100%' }),
    ]) }},
    characters: { render() { return h('div', [
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin-bottom:8px' }, '主角名称'),
      h('el-input', { modelValue: stageInputData.value.protagonistName, 'onUpdate:modelValue': (v: string) => stageInputData.value.protagonistName = v, placeholder: '主角姓名', style: 'width:100%' }),
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin:12px 0 8px' }, '主角描述'),
      h('el-input', { modelValue: stageInputData.value.protagonistDescription, 'onUpdate:modelValue': (v: string) => stageInputData.value.protagonistDescription = v, type: 'textarea', rows: 3, placeholder: '主角性格、外貌、背景...', style: 'width:100%' }),
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin:12px 0 8px' }, '反派名称'),
      h('el-input', { modelValue: stageInputData.value.antagonistName, 'onUpdate:modelValue': (v: string) => stageInputData.value.antagonistName = v, placeholder: '反派姓名', style: 'width:100%' }),
    ]) }},
    plot_outline: { render() { return h('div', [
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin-bottom:8px' }, '情节大纲'),
      h('el-input', { modelValue: stageInputData.value.outline, 'onUpdate:modelValue': (v: string) => stageInputData.value.outline = v, type: 'textarea', rows: 6, placeholder: '描述故事的主要情节线...', style: 'width:100%' }),
    ]) }},
    chapter_one: { render() { return h('div', [
      h('label', { style: 'display:block;color:rgba(255,255,255,0.5);font-size:13px;margin-bottom:8px' }, '第一章开头'),
      h('el-input', { modelValue: stageInputData.value.openingScene, 'onUpdate:modelValue': (v: string) => stageInputData.value.openingScene = v, type: 'textarea', rows: 6, placeholder: '描述开篇场景...', style: 'width:100%' }),
    ]) }},
  }
  return components[key] || null
})

const stageDescription = (key: string) => stageDescriptions[key] || ''

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchStages()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.progress-section { margin-bottom: 24px; display: flex; align-items: center; gap: 16px; }
.progress-label { font-size: 13px; color: rgba(255,255,255,0.4); white-space: nowrap; }

.stage-stepper { display: flex; gap: 8px; margin-bottom: 32px; overflow-x: auto; padding-bottom: 8px; }
.step-item { display: flex; align-items: center; gap: 8px; padding: 10px 18px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; cursor: pointer; transition: all 0.3s; white-space: nowrap;
  &:hover { border-color: rgba(6,182,212,0.3); }
  &.active { border-color: #06b6d4; background: rgba(6,182,212,0.1); }
  &.completed { border-color: #10b981; opacity: 0.8; }
  &.skipped { border-color: rgba(255,255,255,0.06); opacity: 0.5; }
}
.step-circle { width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600; background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.4);
  .completed & { background: #10b981; color: #fff; }
  .active & { background: #06b6d4; color: #fff; }
}
.step-label { font-size: 13px; color: rgba(255,255,255,0.6); }

.stage-content { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px; padding: 28px; }
.stage-header { margin-bottom: 24px; h3 { font-size: 18px; color: #fff; font-weight: 500; margin-bottom: 8px; } }
.stage-desc { font-size: 13px; color: rgba(255,255,255,0.4); line-height: 1.6; }
.stage-input-area { margin-bottom: 20px; min-height: 100px; }
.stage-actions { display: flex; gap: 10px; justify-content: flex-end; }

.stage-preview { .skipped-notice { color: rgba(255,255,255,0.3); font-size: 14px; text-align: center; padding: 40px 0; } }
.preview-content { margin-bottom: 16px; h4 { color: #10b981; font-size: 14px; margin-bottom: 8px; } pre { font-size: 12px; color: rgba(255,255,255,0.5); background: rgba(0,0,0,0.2); padding: 12px; border-radius: 8px; max-height: 300px; overflow-y: auto; white-space: pre-wrap; } }
.preview-input { h5 { color: rgba(255,255,255,0.4); font-size: 13px; margin-bottom: 8px; } pre { font-size: 12px; color: rgba(255,255,255,0.35); background: rgba(0,0,0,0.2); padding: 12px; border-radius: 8px; } }

::deep(.el-progress-bar__outer) { background: rgba(255,255,255,0.06); }
::deep(.el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow:none; &:hover { border-color: rgba(6,182,212,0.3); } &.is-focus { border-color:#06b6d4; box-shadow:0 0 0 1px rgba(6,182,212,0.25); } }
::deep(.el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-textarea__inner) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); color: rgba(255,255,255,0.85); }
::deep(.el-select .el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); }
</style>
