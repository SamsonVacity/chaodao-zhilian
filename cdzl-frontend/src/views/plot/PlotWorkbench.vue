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
          <n-breadcrumb-item><span class="breadcrumb-current">创作工作台</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🛠️ 创作工作台</h2>
        <p class="page-desc">聚合展示小说全量创作上下文，一目了然。</p>

        <div class="toolbar">
          <span class="toolbar-title">上下文概览</span>
          <el-button type="primary" size="small" :loading="loading" @click="fetchAll">刷新全部</el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>

        <!-- 宏观状态 -->
        <div v-if="macroState" class="panel macro-panel">
          <h3 class="panel-title">📊 宏观状态</h3>
          <div class="macro-stats">
            <div class="macro-stat"><span class="ms-val">{{ macroState.totalChapters || 0 }}</span><span class="ms-label">总章节</span></div>
            <div class="macro-stat"><span class="ms-val">{{ macroState.totalCharacters || 0 }}</span><span class="ms-label">总角色</span></div>
            <div class="macro-stat"><span class="ms-val">{{ macroState.openForeshadows || 0 }}</span><span class="ms-label">待闭合伏笔</span></div>
            <div class="macro-stat"><span class="ms-val">{{ macroState.activeStorylines || 0 }}</span><span class="ms-label">活跃故事线</span></div>
          </div>
          <div v-if="macroState.phase" class="macro-phase">当前阶段：<n-tag type="info" size="small" :bordered="false">{{ macroState.phase }}</n-tag></div>
        </div>

        <!-- 故事线 -->
        <div v-if="storylines.length > 0" class="panel">
          <h3 class="panel-title">📖 故事线（{{ storylines.length }}）</h3>
          <div class="item-list">
            <div v-for="s in storylines" :key="s.id" class="item-row">
              <span class="item-name">{{ s.title || s.name }}</span>
              <n-tag size="tiny" :bordered="false" :type="s.status === 'active' ? 'success' : 'info'">{{ s.status || '--' }}</n-tag>
              <span class="item-extra" v-if="s.chapterCount">{{ s.chapterCount }} 章</span>
            </div>
          </div>
        </div>

        <!-- 角色弧光 -->
        <div v-if="arcs.length > 0" class="panel">
          <h3 class="panel-title">🎭 角色弧光（{{ arcs.length }}）</h3>
          <div class="item-list">
            <div v-for="a in arcs" :key="a.id" class="item-row">
              <span class="item-name">{{ a.characterName || a.name }}</span>
              <span class="item-extra" v-if="a.currentStage">{{ a.currentStage }}</span>
              <n-tag size="tiny" :bordered="false" :type="a.completeness > 50 ? 'success' : 'warning'">{{ a.completeness || 0 }}%</n-tag>
            </div>
          </div>
        </div>

        <!-- 编年史 -->
        <div v-if="chronicles.length > 0" class="panel">
          <h3 class="panel-title">📅 编年史（{{ chronicles.length }}）</h3>
          <div class="item-list">
            <div v-for="c in chronicles" :key="c.id" class="item-row">
              <span class="item-name">{{ c.event || c.title }}</span>
              <span class="item-extra" v-if="c.timeline">{{ c.timeline }}</span>
              <n-tag v-if="c.type" size="tiny" :bordered="false" type="info">{{ c.type }}</n-tag>
            </div>
          </div>
        </div>

        <!-- 关系网络 -->
        <div v-if="relationships.length > 0" class="panel">
          <h3 class="panel-title">🔗 关系网络（{{ relationships.length }}）</h3>
          <div class="item-list">
            <div v-for="r in relationships" :key="r.id" class="item-row">
              <span class="item-name">{{ r.sourceName || r.from }} → {{ r.targetName || r.to }}</span>
              <n-tag size="tiny" :bordered="false" type="info">{{ r.relationType || r.type || '--' }}</n-tag>
            </div>
          </div>
        </div>

        <!-- 知识图谱 -->
        <div v-if="knowledge.length > 0" class="panel">
          <h3 class="panel-title">🧠 知识图谱（{{ knowledge.length }}）</h3>
          <div class="item-list">
            <div v-for="k in knowledge" :key="k.id" class="item-row">
              <span class="item-name">{{ k.title || k.name }}</span>
              <n-tag v-if="k.category" size="tiny" :bordered="false" type="info">{{ k.category }}</n-tag>
            </div>
          </div>
        </div>

        <!-- 伏笔 -->
        <div v-if="foreshadows.length > 0" class="panel">
          <h3 class="panel-title">📝 伏笔摘要（{{ foreshadows.length }}）</h3>
          <div class="item-list">
            <div v-for="f in foreshadows" :key="f.id" class="item-row">
              <span class="item-name">{{ f.question || f.title }}</span>
              <n-tag :type="f.status === 'open' ? 'warning' : 'success'" size="tiny" :bordered="false">{{ f.status === 'open' ? '待闭合' : '已闭合' }}</n-tag>
            </div>
          </div>
        </div>

        <!-- 全空状态 -->
        <div v-if="!loading && !macroState && storylines.length === 0 && arcs.length === 0 && chronicles.length === 0 && relationships.length === 0 && knowledge.length === 0 && foreshadows.length === 0" class="empty-area">
          <div class="empty-icon">🛠️</div>
          <p>暂无创作上下文</p>
          <p style="font-size:12px;color:rgba(255,255,255,0.3)">开始创作后，这里将聚合展示所有状态</p>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Loading } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'
import { plotWorkbenchApi } from '@/api/plot/workbench'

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

// ===== 数据 =====
const loading = ref(false)

interface MacroState { totalChapters?: number; totalCharacters?: number; openForeshadows?: number; activeStorylines?: number; phase?: string }
const macroState = ref<MacroState | null>(null)
const storylines = ref<any[]>([])
const arcs = ref<any[]>([])
const chronicles = ref<any[]>([])
const knowledge = ref<any[]>([])
const relationships = ref<any[]>([])
const foreshadows = ref<any[]>([])

const normalizeArray = (res: any) => Array.isArray(res) ? res : (res?.data || [])

const fetchAll = async () => {
  loading.value = true
  try {
    // 尝试获取聚合上下文
    const ctx: any = await plotWorkbenchApi.getContext(novelId.value)
    if (ctx) {
      macroState.value = ctx.macroState || ctx
      storylines.value = normalizeArray(ctx.storylines)
      arcs.value = normalizeArray(ctx.arcs)
      chronicles.value = normalizeArray(ctx.chronicles)
      knowledge.value = normalizeArray(ctx.knowledge)
      relationships.value = normalizeArray(ctx.relationships)
      foreshadows.value = normalizeArray(ctx.foreshadows)
      return
    }
  } catch { /* fallback to individual calls */ }

  // 降级：逐个获取
  try {
    const [sl, ar, ch, kn, re, fo, ms] = await Promise.all([
      plotWorkbenchApi.getStorylines(novelId.value).catch(() => []),
      plotWorkbenchApi.getArcs(novelId.value).catch(() => []),
      plotWorkbenchApi.getChronicles(novelId.value).catch(() => []),
      plotWorkbenchApi.getKnowledge(novelId.value).catch(() => []),
      plotWorkbenchApi.getRelationships(novelId.value).catch(() => []),
      plotWorkbenchApi.getForeshadows(novelId.value).catch(() => []),
      plotWorkbenchApi.getMacroState(novelId.value).catch(() => null),
    ])
    storylines.value = normalizeArray(sl)
    arcs.value = normalizeArray(ar)
    chronicles.value = normalizeArray(ch)
    knowledge.value = normalizeArray(kn)
    relationships.value = normalizeArray(re)
    foreshadows.value = normalizeArray(fo)
    macroState.value = ms
  } catch { ElMessage.error('加载工作台数据失败') }
  finally { loading.value = false }
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchAll()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.page-desc { font-size: 14px; color: rgba(255,255,255,0.45); margin-bottom: 20px; }

.panel {
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px; padding: 20px; margin-bottom: 16px;
}
.panel-title { font-size: 15px; font-weight: 600; color: #fff; margin-bottom: 14px; }

// 宏观状态
.macro-panel { border-left: 3px solid #06b6d4; }
.macro-stats { display: flex; gap: 20px; flex-wrap: wrap; margin-bottom: 12px; }
.macro-stat { text-align: center; padding: 12px 20px; background: rgba(0,0,0,0.2); border-radius: 10px; }
.ms-val { font-size: 22px; font-weight: 700; color: #06b6d4; display: block; }
.ms-label { font-size: 12px; color: rgba(255,255,255,0.35); margin-top: 2px; }
.macro-phase { font-size: 13px; color: rgba(255,255,255,0.45); display: flex; align-items: center; gap: 8px; }

// 条目列表
.item-list { display: flex; flex-direction: column; gap: 6px; }
.item-row {
  display: flex; align-items: center; gap: 10px; padding: 10px 14px;
  background: rgba(0,0,0,0.15); border-radius: 8px; transition: background 0.2s;
  &:hover { background: rgba(0,0,0,0.25); }
}
.item-name { font-size: 13px; color: rgba(255,255,255,0.7); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item-extra { font-size: 12px; color: rgba(255,255,255,0.35); white-space: nowrap; }
</style>
