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
          <n-breadcrumb-item><span class="breadcrumb-current">叙事事实</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">📋 叙事事实</h2>
        <p class="page-desc">追踪叙事中的确定事实、待闭合债务与各章状态锁定。</p>

        <!-- Tab 切换 -->
        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">{{ t.label }}</button>
        </div>

        <!-- ===== Tab 1: 事实 ===== -->
        <template v-if="activeTab === 'facts'">
          <div class="facts-toolbar">
            <div class="extract-row">
              <el-select v-model="extractChapter" placeholder="选择章节提取事实" style="width:240px" filterable>
                <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order ?? ch.chapterNumber}章 ${ch.title || ''}`" :value="ch.id" />
              </el-select>
              <el-button type="primary" :loading="extracting" @click="extractFacts" :disabled="!extractChapter">
                <el-icon><MagicStick /></el-icon>提取事实
              </el-button>
            </div>
            <div class="filter-row">
              <el-select v-model="factsFilter.subject" placeholder="按主体筛选" clearable style="width:160px">
                <el-option v-for="s in factSubjects" :key="s" :label="s" :value="s" />
              </el-select>
              <el-select v-model="factsFilter.minConfidence" placeholder="最低置信度" clearable style="width:140px">
                <el-option label="≥ 90%" :value="90" />
                <el-option label="≥ 80%" :value="80" />
                <el-option label="≥ 70%" :value="70" />
                <el-option label="≥ 50%" :value="50" />
              </el-select>
              <el-select v-model="factsFilter.chapter" placeholder="按章节筛选" clearable style="width:140px">
                <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order ?? ch.chapterNumber}章`" :value="ch.id" />
              </el-select>
            </div>
          </div>

          <div v-if="factsLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="filteredFacts.length === 0" class="empty-area">
            <div class="empty-icon">📋</div>
            <p>暂无叙事事实</p>
            <p style="font-size:12px;color:rgba(255,255,255,0.3)">选择章节后点击"提取事实"开始</p>
          </div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>主体</th>
                  <th>谓词</th>
                  <th>客体</th>
                  <th>置信度</th>
                  <th>章节</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="fact in filteredFacts" :key="fact.id">
                  <td class="td-name">{{ fact.subject }}</td>
                  <td><n-tag size="tiny" :bordered="false" type="info">{{ fact.predicate }}</n-tag></td>
                  <td>{{ fact.object }}</td>
                  <td>
                    <div class="confidence-cell">
                      <div class="confidence-bar">
                        <div class="confidence-fill" :class="confidenceClass(fact.confidence)" :style="{ width: (fact.confidence || 0) + '%' }"></div>
                      </div>
                      <span class="confidence-text" :class="confidenceClass(fact.confidence)">{{ fact.confidence || 0 }}%</span>
                    </div>
                  </td>
                  <td>{{ fact.chapterLabel || fact.chapter || '--' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- ===== Tab 2: 叙事债务 ===== -->
        <template v-if="activeTab === 'debts'">
          <div class="toolbar">
            <span class="toolbar-title">叙事债务（共 {{ filteredDebts.length }} 条）</span>
            <el-select v-model="debtStatusFilter" placeholder="状态筛选" clearable style="width:140px">
              <el-option label="待闭合" value="open" />
              <el-option label="已闭合" value="closed" />
            </el-select>
          </div>

          <div v-if="debtsLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="filteredDebts.length === 0" class="empty-area">
            <div class="empty-icon">📝</div>
            <p>暂无叙事债务</p>
          </div>
          <div v-else class="debts-list">
            <div v-for="debt in filteredDebts" :key="debt.id" class="debt-card" :class="debt.status">
              <div class="debt-header">
                <div class="debt-title-row">
                  <n-tag size="tiny" :bordered="false" :type="debtPriorityType(debt.priority)">{{ debtPriorityLabel(debt.priority) }}</n-tag>
                  <span class="debt-title">{{ debt.title || debt.description }}</span>
                </div>
                <div class="debt-status-area">
                  <n-tag size="tiny" :bordered="false" :type="debt.status === 'open' ? 'warning' : 'success'">
                    {{ debt.status === 'open' ? '待闭合' : '已闭合' }}
                  </n-tag>
                </div>
              </div>
              <p v-if="debt.description && debt.description !== debt.title" class="debt-desc">{{ debt.description }}</p>
              <div class="debt-footer">
                <span class="debt-chapter" v-if="debt.chapterLabel || debt.chapter">章节：{{ debt.chapterLabel || debt.chapter }}</span>
                <span class="debt-time" v-if="debt.createdAt">{{ formatTime(debt.createdAt) }}</span>
                <el-button v-if="debt.status === 'open'" size="small" type="primary" text @click="closeDebt(debt)">
                  ✅ 闭合
                </el-button>
              </div>
            </div>
          </div>
        </template>

        <!-- ===== Tab 3: 状态锁定 ===== -->
        <template v-if="activeTab === 'stateLock'">
          <div class="toolbar">
            <span class="toolbar-title">各章状态锁定</span>
            <el-select v-model="stateLockChapter" placeholder="选择章节" clearable style="width:200px" @change="fetchStateLock">
              <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order ?? ch.chapterNumber}章 ${ch.title || ''}`" :value="ch.id" />
            </el-select>
          </div>

          <div v-if="stateLockLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="!stateLockData" class="empty-area">
            <div class="empty-icon">🔒</div>
            <p>选择章节查看状态锁定</p>
          </div>
          <div v-else class="state-lock-panel">
            <!-- 锁定事实 -->
            <div class="lock-section">
              <h4 class="lock-title">🔒 锁定事实（{{ stateLockData.lockedFacts?.length || 0 }}）</h4>
              <div v-if="!stateLockData.lockedFacts?.length" class="lock-empty">暂无锁定事实</div>
              <div v-else class="lock-tags">
                <span v-for="(fact, i) in stateLockData.lockedFacts" :key="i" class="lock-tag">{{ typeof fact === 'string' ? fact : fact.subject + ' ' + fact.predicate + ' ' + fact.object }}</span>
              </div>
            </div>

            <!-- 活跃债务 -->
            <div class="lock-section">
              <h4 class="lock-title">📝 活跃债务（{{ stateLockData.activeDebts?.length || 0 }}）</h4>
              <div v-if="!stateLockData.activeDebts?.length" class="lock-empty">暂无活跃债务</div>
              <div v-else class="lock-list">
                <div v-for="debt in stateLockData.activeDebts" :key="debt.id" class="lock-item">
                  <n-tag size="tiny" :bordered="false" :type="debtPriorityType(debt.priority)">{{ debtPriorityLabel(debt.priority) }}</n-tag>
                  <span>{{ debt.title || debt.description }}</span>
                </div>
              </div>
            </div>

            <!-- 场景状态 -->
            <div class="lock-section">
              <h4 class="lock-title">📍 场景状态</h4>
              <div v-if="!stateLockData.sceneState" class="lock-empty">暂无场景状态</div>
              <div v-else class="scene-state-grid">
                <div class="scene-field"><label>时间锚点</label><span>{{ stateLockData.sceneState.timeAnchor || '--' }}</span></div>
                <div class="scene-field"><label>地点</label><span>{{ stateLockData.sceneState.location || '--' }}</span></div>
                <div class="scene-field"><label>在场角色</label><span>{{ (stateLockData.sceneState.characters || []).join('、') || '--' }}</span></div>
                <div class="scene-field"><label>情感残留</label><span>{{ stateLockData.sceneState.emotionalResidue || '--' }}</span></div>
              </div>
            </div>
          </div>
        </template>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Loading, MagicStick } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi, plotChaptersApi } from '@/api/plot'
import { plotFactsApi, plotDebtsApi, plotStateLockApi } from '@/api/plot/narrative'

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
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

// ===== Tabs =====
const tabs = [
  { key: 'facts', label: '📋 事实' },
  { key: 'debts', label: '📝 债务' },
  { key: 'stateLock', label: '🔒 状态锁定' },
]
const activeTab = ref('facts')

// ===== 章节列表 =====
const chapters = ref<any[]>([])

// ===== Tab 1: 事实 =====
const factsLoading = ref(false)
const extracting = ref(false)
const extractChapter = ref('')
const allFacts = ref<any[]>([])
const factsFilter = ref({ subject: '', minConfidence: null as number | null, chapter: '' })

const factSubjects = computed(() => {
  const set = new Set<string>()
  allFacts.value.forEach(f => { if (f.subject) set.add(f.subject) })
  return Array.from(set).sort()
})

const filteredFacts = computed(() => {
  let list = allFacts.value
  if (factsFilter.value.subject) list = list.filter(f => f.subject === factsFilter.value.subject)
  if (factsFilter.value.minConfidence) list = list.filter(f => (f.confidence || 0) >= factsFilter.value.minConfidence!)
  if (factsFilter.value.chapter) list = list.filter(f => f.chapterId === factsFilter.value.chapter)
  return list
})

const confidenceClass = (v?: number) => {
  if (!v) return 'low'
  if (v >= 80) return 'high'
  if (v >= 50) return 'medium'
  return 'low'
}

const extractFacts = async () => {
  if (!extractChapter.value) { ElMessage.warning('请选择章节'); return }
  extracting.value = true
  try {
    const res: any = await plotFactsApi.extract(novelId.value, { chapterId: extractChapter.value })
    const facts = Array.isArray(res) ? res : (res?.data || [])
    ElMessage.success(`提取到 ${facts.length} 条事实`)
    await fetchFacts()
  } catch { ElMessage.error('提取事实失败') }
  finally { extracting.value = false }
}

const fetchFacts = async () => {
  factsLoading.value = true
  try {
    const res: any = await plotFactsApi.list(novelId.value)
    allFacts.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载事实失败') }
  finally { factsLoading.value = false }
}

// ===== Tab 2: 债务 =====
const debtsLoading = ref(false)
const allDebts = ref<any[]>([])
const debtStatusFilter = ref('')

const filteredDebts = computed(() => {
  if (!debtStatusFilter.value) return allDebts.value
  return allDebts.value.filter(d => d.status === debtStatusFilter.value)
})

const debtPriorityType = (p?: string) => {
  if (p === 'high') return 'error'
  if (p === 'medium') return 'warning'
  return 'info'
}
const debtPriorityLabel = (p?: string) => {
  const map: Record<string, string> = { high: '高优先', medium: '中优先', low: '低优先' }
  return map[p || ''] || p || '普通'
}

const fetchDebts = async () => {
  debtsLoading.value = true
  try {
    const res: any = await plotDebtsApi.list(novelId.value)
    allDebts.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载债务失败') }
  finally { debtsLoading.value = false }
}

const closeDebt = async (debt: any) => {
  try {
    await plotDebtsApi.close(novelId.value, debt.id, { resolution: '手动闭合' })
    ElMessage.success('债务已闭合')
    await fetchDebts()
  } catch { ElMessage.error('闭合失败') }
}

// ===== Tab 3: 状态锁定 =====
const stateLockLoading = ref(false)
const stateLockChapter = ref('')
const stateLockData = ref<any>(null)

const fetchStateLock = async () => {
  if (!stateLockChapter.value) { stateLockData.value = null; return }
  stateLockLoading.value = true
  try {
    const ch = chapters.value.find(c => c.id === stateLockChapter.value)
    const chapterNum = ch?.order ?? ch?.chapterNumber
    const res: any = await plotStateLockApi.get(novelId.value, chapterNum || 0)
    stateLockData.value = res?.data || res
  } catch { ElMessage.error('加载状态锁定失败') }
  finally { stateLockLoading.value = false }
}

// ===== 导航 =====
const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch { }
}
const fetchChapters = async () => {
  try { const res: any = await plotChaptersApi.list(novelId.value); chapters.value = Array.isArray(res) ? res : (res?.data || []) } catch { }
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchChapters(); fetchFacts(); fetchDebts()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.page-desc { font-size: 14px; color: rgba(255,255,255,0.45); margin-bottom: 20px; }

// ===== 事实工具栏 =====
.facts-toolbar { margin-bottom: 20px; display: flex; flex-direction: column; gap: 12px; }
.extract-row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.filter-row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }

// 置信度条
.confidence-cell { display: flex; align-items: center; gap: 8px; }
.confidence-bar { width: 60px; height: 5px; border-radius: 3px; background: rgba(255,255,255,0.08); overflow: hidden; }
.confidence-fill { height: 100%; border-radius: 3px; transition: width 0.4s;
  &.high { background: #10b981; }
  &.medium { background: #f59e0b; }
  &.low { background: #ef4444; }
}
.confidence-text { font-size: 12px;
  &.high { color: #10b981; }
  &.medium { color: #f59e0b; }
  &.low { color: #ef4444; }
}

// ===== 债务卡片 =====
.debts-list { display: flex; flex-direction: column; gap: 10px; }
.debt-card {
  padding: 16px 20px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px;
  transition: all 0.3s;
  &.open { border-left: 3px solid #f59e0b; }
  &.closed { border-left: 3px solid #10b981; opacity: 0.6; }
  &:hover { background: rgba(255,255,255,0.05); }
}
.debt-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; gap: 10px; }
.debt-title-row { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
.debt-title { font-size: 14px; color: #fff; font-weight: 500; }
.debt-status-area { flex-shrink: 0; }
.debt-desc { font-size: 13px; color: rgba(255,255,255,0.45); line-height: 1.6; margin-bottom: 10px; }
.debt-footer { display: flex; align-items: center; gap: 16px; font-size: 12px; color: rgba(255,255,255,0.3); }

// ===== 状态锁定 =====
.state-lock-panel { display: flex; flex-direction: column; gap: 20px; }
.lock-section {
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 20px;
}
.lock-title { font-size: 14px; font-weight: 500; color: #fff; margin-bottom: 12px; }
.lock-empty { font-size: 13px; color: rgba(255,255,255,0.3); }
.lock-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.lock-tag {
  font-size: 12px; color: rgba(6,182,212,0.7); background: rgba(6,182,212,0.1); padding: 4px 10px; border-radius: 6px;
}
.lock-list { display: flex; flex-direction: column; gap: 8px; }
.lock-item { display: flex; align-items: center; gap: 8px; font-size: 13px; color: rgba(255,255,255,0.6); }

// 场景状态网格
.scene-state-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.scene-field {
  padding: 12px; background: rgba(0,0,0,0.15); border-radius: 8px;
  label { display: block; font-size: 11px; color: rgba(255,255,255,0.3); margin-bottom: 4px; text-transform: uppercase; letter-spacing: 1px; }
  span { font-size: 13px; color: rgba(255,255,255,0.7); }
}

// Element 暗色
::deep(.el-select .el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow: none; }
::deep(.el-select .el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow: none; }
::deep(.el-input__inner) { color: rgba(255,255,255,0.85); }

@media (max-width: 768px) {
  .scene-state-grid { grid-template-columns: 1fr; }
}
</style>
