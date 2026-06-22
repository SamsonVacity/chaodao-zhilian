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
          <n-breadcrumb-item><span class="breadcrumb-current">叙事分析</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">📊 叙事分析</h2>

        <!-- Tab 切换 -->
        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">{{ t.label }}</button>
        </div>

        <!-- 张力曲线 -->
        <template v-if="activeTab === 'tension'">
          <div v-if="tensionLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="!tensionCurve.length" class="empty-area"><div class="empty-icon">📈</div><p>暂无张力数据</p></div>
          <div v-else class="tension-chart">
            <h4 style="color:#fff;font-size:15px;margin-bottom:16px">张力心电图</h4>
            <div class="chart-container">
              <div class="chart-y-axis">
                <span>10</span><span>8</span><span>6</span><span>4</span><span>2</span><span>0</span>
              </div>
              <div class="chart-area">
                <div v-for="(point, i) in tensionCurve" :key="i" class="chart-bar-wrapper" :style="{ left: ((i / (tensionCurve.length - 1 || 1)) * 100) + '%' }">
                  <div class="chart-bar" :style="{ height: ((point.value || 0) / 10 * 100) + '%' }" :title="`第${point.chapter}章: ${point.value}`"></div>
                  <span class="chart-label">{{ point.chapter }}</span>
                </div>
              </div>
            </div>
            <!-- 张力统计 -->
            <div v-if="tensionStats" class="tension-stats">
              <div class="stat-item"><label>平均张力</label><span>{{ tensionStats.average?.toFixed(1) || '--' }}</span></div>
              <div class="stat-item"><label>最高张力</label><span>{{ tensionStats.max || '--' }}</span></div>
              <div class="stat-item"><label>最低张力</label><span>{{ tensionStats.min || '--' }}</span></div>
              <div class="stat-item"><label>标准差</label><span>{{ tensionStats.stddev?.toFixed(2) || '--' }}</span></div>
            </div>
          </div>
        </template>

        <!-- 节拍管理 -->
        <template v-if="activeTab === 'beats'">
          <div class="toolbar">
            <span class="toolbar-title">叙事节拍（共 {{ beats.length }} 个）</span>
            <div class="toolbar-actions">
              <el-button size="small" type="warning" plain :loading="autoGenerating" @click="autoGenerateBeats">🤖 自动生成节拍</el-button>
              <el-button type="primary" size="small" @click="openBeatDialog()">
                <el-icon><Plus /></el-icon>添加节拍
              </el-button>
            </div>
          </div>
          <div v-if="beatsLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="beats.length === 0" class="empty-area"><div class="empty-icon">🎵</div><p>暂无节拍，点击自动生成</p></div>
          <div v-else>
            <div class="beats-list" @dragover.prevent>
              <div v-for="(beat, i) in beats" :key="beat.id" class="beat-row" draggable="true" @dragstart="onBeatDragStart(i)" @dragover.prevent @drop="onBeatDrop(i)">
                <span class="beat-drag">⠿</span>
                <span class="beat-order">{{ beat.orderIndex || i + 1 }}</span>
                <div class="beat-info">
                  <span class="beat-title">{{ beat.title }}</span>
                  <n-tag size="tiny" :bordered="false" type="info">{{ beat.beatType }}</n-tag>
                  <n-tag v-if="beat.emotionalTone" size="tiny" :bordered="false" type="warning">{{ beat.emotionalTone }}</n-tag>
                  <span class="beat-intensity">
                    强度：<el-rate v-model="beat.intensity" disabled size="mini" :max="10" show-score />
                  </span>
                </div>
                <div class="beat-desc">{{ truncate(beat.description, 80) }}</div>
                <div class="beat-actions">
                  <el-button size="small" text type="primary" @click="openBeatDialog(beat)">编辑</el-button>
                  <el-button size="small" text type="danger" @click="handleDeleteBeat(beat.id)">删除</el-button>
                </div>
              </div>
            </div>
            <el-button v-if="beats.length > 1" size="small" type="primary" plain style="margin-top:12px" @click="saveBeatOrder">保存排序</el-button>
          </div>
        </template>

        <!-- 叙事分析 -->
        <template v-if="activeTab === 'analyses'">
          <div class="toolbar">
            <span class="toolbar-title">叙事分析报告（共 {{ analyses.length }} 份）</span>
          </div>
          <div v-if="analysesLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="analyses.length === 0" class="empty-area"><div class="empty-icon">📊</div><p>暂无分析报告</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>类型</th><th>章节</th><th>分数</th><th>摘要</th><th>时间</th></tr></thead>
              <tbody>
                <tr v-for="a in analyses" :key="a.id" @click="showAnalysisDetail(a)" style="cursor:pointer">
                  <td><n-tag size="tiny" :bordered="false" type="info">{{ a.analysisType }}</n-tag></td>
                  <td>{{ a.chapter?.title || '--' }}</td>
                  <td>{{ a.score ?? '--' }}</td>
                  <td class="td-desc">{{ truncate(a.summary, 80) }}</td>
                  <td>{{ formatTime(a.createdAt || a.created_at) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 情感分析 -->
        <template v-if="activeTab === 'emotion'">
          <div class="emotion-section">
            <h4 style="color:#fff;font-size:15px;margin-bottom:16px">情感分析</h4>
            <div v-if="emotionLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
            <div v-else-if="!emotionData" class="empty-area"><div class="empty-icon">😊</div><p>暂无情感数据</p></div>
            <div v-else class="emotion-display">
              <div v-for="(val, key) in emotionData" :key="key" class="emotion-bar">
                <span class="emotion-label">{{ key }}</span>
                <div class="emotion-track">
                  <div class="emotion-fill" :style="{ width: (val * 100) + '%' }" :class="key"></div>
                </div>
                <span class="emotion-value">{{ (val * 100).toFixed(0) }}%</span>
              </div>
            </div>
          </div>
        </template>
      </main>
    </div>

    <!-- 节拍弹窗 -->
    <el-dialog v-model="showBeatDialog" :title="editingBeat ? '编辑节拍' : '添加节拍'" width="500px" destroy-on-close>
      <el-form ref="beatFormRef" :model="beatForm" label-width="80px">
        <el-form-item label="标题" required><el-input v-model="beatForm.title" placeholder="节拍标题" maxlength="200" /></el-form-item>
        <el-form-item label="类型"><el-select v-model="beatForm.beatType" style="width:100%"><el-option label="开场" value="opening" /><el-option label="转折" value="turning_point" /><el-option label="高潮" value="climax" /><el-option label="收尾" value="resolution" /><el-option label="过渡" value="transition" /><el-option label="冲突" value="conflict" /></el-select></el-form-item>
        <el-form-item label="情感基调"><el-select v-model="beatForm.emotionalTone" style="width:100%"><el-option label="紧张" value="tense" /><el-option label="悲伤" value="sad" /><el-option label="欢乐" value="joyful" /><el-option label="平静" value="calm" /><el-option label="恐惧" value="fear" /><el-option label="兴奋" value="excited" /><el-option label="愤怒" value="angry" /></el-select></el-form-item>
        <el-form-item label="强度"><el-rate v-model="beatForm.intensity" :max="10" show-score /></el-form-item>
        <el-form-item label="描述"><el-input v-model="beatForm.description" type="textarea" :rows="3" placeholder="节拍描述" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showBeatDialog = false">取消</el-button>
        <el-button type="primary" :loading="beatSaving" @click="handleSaveBeat">保存节拍</el-button>
      </template>
    </el-dialog>

    <!-- 分析详情 -->
    <el-dialog v-model="showAnalysisDetailDialog" title="分析详情" width="600px" destroy-on-close>
      <div v-if="detailAnalysis" class="detail-content">
        <div class="detail-meta">
          <n-tag size="small" :bordered="false" type="info">{{ detailAnalysis.analysisType }}</n-tag>
          <span v-if="detailAnalysis.score != null" class="detail-score">评分：{{ detailAnalysis.score }}</span>
        </div>
        <p v-if="detailAnalysis.summary" style="color:rgba(255,255,255,0.5);margin-top:12px;line-height:1.8">{{ detailAnalysis.summary }}</p>
        <div v-if="detailAnalysis.suggestions?.length" style="margin-top:16px">
          <h4 style="color:#fff;font-size:14px;margin-bottom:8px">建议</h4>
          <div v-for="(s, i) in detailAnalysis.suggestions" :key="i" class="suggestion-item">💡 {{ s }}</div>
        </div>
        <div v-if="detailAnalysis.analysisData && Object.keys(detailAnalysis.analysisData).length" style="margin-top:16px">
          <h4 style="color:#fff;font-size:14px;margin-bottom:8px">详细数据</h4>
          <pre>{{ JSON.stringify(detailAnalysis.analysisData, null, 2) }}</pre>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Plus } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'
import { plotNarrativeBeatsApi, plotNarrativeAnalysesApi, plotNarrativeTensionApi, plotNarrativeEmotionApi } from '@/api/plot/narrative'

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

// Tabs
const tabs = [
  { key: 'tension', label: '张力曲线' },
  { key: 'beats', label: '节拍管理' },
  { key: 'analyses', label: '叙事分析' },
  { key: 'emotion', label: '情感分析' },
]
const activeTab = ref('tension')

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}
const truncate = (text: string, len: number) => text?.length > len ? text.slice(0, len) + '...' : (text || '')

// 张力
const tensionLoading = ref(false)
const tensionCurve = ref<any[]>([])
const tensionStats = ref<any>(null)

// 节拍
interface BeatItem { id: string; title: string; beatType: string; emotionalTone?: string; intensity: number; description?: string; orderIndex: number; charactersInvolved?: string[] }
const beats = ref<BeatItem[]>([])
const beatsLoading = ref(false)
let beatDragIdx = -1

// 分析
interface AnalysisItem { id: string; analysisType: string; score?: number; summary?: string; analysisData?: any; suggestions?: string[]; chapter?: any; createdAt?: string; created_at?: string }
const analyses = ref<AnalysisItem[]>([])
const analysesLoading = ref(false)

// 情感
const emotionLoading = ref(false)
const emotionData = ref<any>(null)

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}
const fetchTension = async () => {
  tensionLoading.value = true
  try {
    const [curveRes, statsRes]: any[] = await Promise.all([
      plotNarrativeTensionApi.getCurve(novelId.value),
      plotNarrativeTensionApi.getStats(novelId.value),
    ])
    tensionCurve.value = Array.isArray(curveRes) ? curveRes : (curveRes?.data || [])
    tensionStats.value = statsRes?.data || statsRes
  } catch { /* */ }
  finally { tensionLoading.value = false }
}
const fetchBeats = async () => {
  beatsLoading.value = true
  try {
    const res: any = await plotNarrativeBeatsApi.list(novelId.value)
    const data = Array.isArray(res) ? res : (res?.data || [])
    beats.value = data.sort((a: any, b: any) => (a.orderIndex || 0) - (b.orderIndex || 0))
  } catch { ElMessage.error('加载节拍失败') }
  finally { beatsLoading.value = false }
}
const fetchAnalyses = async () => {
  analysesLoading.value = true
  try { const res: any = await plotNarrativeAnalysesApi.list(novelId.value); analyses.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载分析失败') }
  finally { analysesLoading.value = false }
}
const fetchEmotion = async () => {
  emotionLoading.value = true
  try { const res: any = await plotNarrativeEmotionApi.getNovelEmotion(novelId.value); emotionData.value = res?.data || res } catch {}
  finally { emotionLoading.value = false }
}

// 节拍 CRUD
const showBeatDialog = ref(false)
const beatSaving = ref(false)
const beatFormRef = ref<any>(null)
const editingBeat = ref<BeatItem | null>(null)
const beatForm = ref({ title: '', beatType: 'opening', emotionalTone: '', intensity: 5, description: '' })

const openBeatDialog = (beat?: BeatItem) => {
  editingBeat.value = beat || null
  if (beat) beatForm.value = { title: beat.title, beatType: beat.beatType, emotionalTone: beat.emotionalTone || '', intensity: beat.intensity, description: beat.description || '' }
  else beatForm.value = { title: '', beatType: 'opening', emotionalTone: '', intensity: 5, description: '' }
  showBeatDialog.value = true
}
const handleSaveBeat = async () => {
  if (!beatForm.value.title) { ElMessage.warning('请输入节拍标题'); return }
  beatSaving.value = true
  try {
    const data = { novelId: novelId.value, ...beatForm.value, orderIndex: editingBeat.value ? editingBeat.value.orderIndex : beats.value.length }
    if (editingBeat.value) await plotNarrativeBeatsApi.update(editingBeat.value.id, data)
    else await plotNarrativeBeatsApi.create(data)
    ElMessage.success('节拍已保存')
    showBeatDialog.value = false
    await fetchBeats()
  } catch { ElMessage.error('保存失败') }
  finally { beatSaving.value = false }
}
const handleDeleteBeat = (id: string) => {
  ElMessageBox.confirm('确定删除此节拍吗？', '删除确认', { confirmButtonText: '确定', cancelButtonText: '取消', type: 'warning' })
    .then(async () => { try { await plotNarrativeBeatsApi.delete(id); ElMessage.success('已删除'); await fetchBeats() } catch { ElMessage.error('删除失败') } }).catch(() => {})
}

// 拖拽排序
const onBeatDragStart = (i: number) => { beatDragIdx = i }
const onBeatDrop = (i: number) => {
  if (beatDragIdx === -1 || beatDragIdx === i) return
  const list = [...beats.value]; const [item] = list.splice(beatDragIdx, 1); list.splice(i, 0, item)
  list.forEach((b, idx) => b.orderIndex = idx)
  beats.value = list; beatDragIdx = -1
}
const saveBeatOrder = async () => {
  try {
    await plotNarrativeBeatsApi.reorder(novelId.value, beats.value.map(b => b.id))
    ElMessage.success('排序已保存')
  } catch { ElMessage.error('保存排序失败') }
}
const autoGenerateBeats = async () => {
  autoGenerating.value = true
  try {
    await plotNarrativeBeatsApi.autoGenerate(novelId.value)
    ElMessage.success('节拍自动生成完成')
    await fetchBeats()
  } catch { ElMessage.error('生成失败') }
  finally { autoGenerating.value = false }
}
const autoGenerating = ref(false)

// 分析详情
const showAnalysisDetailDialog = ref(false)
const detailAnalysis = ref<AnalysisItem | null>(null)
const showAnalysisDetail = (a: AnalysisItem) => { detailAnalysis.value = a; showAnalysisDetailDialog.value = true }

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchTension(); fetchBeats(); fetchAnalyses(); fetchEmotion()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.toolbar-actions { display: flex; gap: 8px; }

// 张力图表
.tension-chart { padding: 16px; background: rgba(255,255,255,0.03); border-radius: 12px; border: 1px solid rgba(255,255,255,0.04); }
.chart-container { display: flex; height: 200px; position: relative; }
.chart-y-axis { display: flex; flex-direction: column; justify-content: space-between; padding-right: 10px; min-width: 30px; span { font-size: 11px; color: rgba(255,255,255,0.3); text-align: right; } }
.chart-area { flex: 1; position: relative; border-left: 1px solid rgba(255,255,255,0.06); border-bottom: 1px solid rgba(255,255,255,0.06); }
.chart-bar-wrapper { position: absolute; bottom: 0; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; }
.chart-bar { width: 12px; min-height: 2px; background: linear-gradient(to top, #06b6d4, #f59e0b); border-radius: 4px 4px 0 0; transition: height 0.5s ease; }
.chart-label { font-size: 10px; color: rgba(255,255,255,0.25); margin-top: 4px; }
.tension-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 16px; }
.stat-item { text-align: center; padding: 10px; background: rgba(255,255,255,0.03); border-radius: 8px; label { display: block; font-size: 11px; color: rgba(255,255,255,0.3); margin-bottom: 4px; } span { font-size: 20px; color: #06b6d4; font-weight: 500; } }

// 节拍列表
.beats-list { display: flex; flex-direction: column; gap: 6px; }
.beat-row { display: flex; align-items: center; gap: 10px; padding: 12px 16px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.04); border-radius: 8px; transition: all 0.2s;
  &:hover { border-color: rgba(6,182,212,0.2); }
}
.beat-drag { cursor: grab; color: rgba(255,255,255,0.2); font-size: 18px; user-select: none; }
.beat-order { color: rgba(6,182,212,0.5); font-size: 12px; min-width: 24px; text-align: center; }
.beat-info { display: flex; align-items: center; gap: 8px; flex: 1; flex-wrap: wrap; }
.beat-title { font-size: 14px; color: #fff; font-weight: 500; }
.beat-intensity { display: flex; align-items: center; gap: 4px; font-size: 12px; color: rgba(255,255,255,0.3); }
.beat-desc { font-size: 12px; color: rgba(255,255,255,0.35); max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.beat-actions { display: flex; gap: 4px; }

// 情感分析
.emotion-display { display: flex; flex-direction: column; gap: 10px; padding: 16px; background: rgba(255,255,255,0.03); border-radius: 12px; border: 1px solid rgba(255,255,255,0.04); }
.emotion-bar { display: flex; align-items: center; gap: 12px; }
.emotion-label { width: 60px; font-size: 13px; color: rgba(255,255,255,0.5); text-align: right; }
.emotion-track { flex: 1; height: 12px; background: rgba(255,255,255,0.06); border-radius: 6px; overflow: hidden; }
.emotion-fill { height: 100%; border-radius: 6px; transition: width 0.6s ease; &.joyful { background: #f59e0b; } &.sad { background: #6366f1; } &.tense { background: #ef4444; } &.fear { background: #8b5cf6; } &.angry { background: #dc2626; } &.excited { background: #10b981; } &.calm { background: #06b6d4; } }
.emotion-value { width: 40px; font-size: 12px; color: rgba(255,255,255,0.3); text-align: right; }

.detail-meta { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.detail-score { font-size: 14px; color: #f59e0b; font-weight: 500; }
.suggestion-item { padding: 8px 12px; margin-bottom: 6px; background: rgba(6,182,212,0.05); border-radius: 6px; font-size: 13px; color: rgba(255,255,255,0.5); }
pre { font-size: 11px; color: rgba(255,255,255,0.35); background: rgba(0,0,0,0.2); padding: 10px; border-radius: 6px; max-height: 300px; overflow-y: auto; }

::deep(.el-dialog) { --el-dialog-bg-color: #12122a; --el-dialog-border-radius: 16px;
  .el-dialog__header { border-bottom: 1px solid rgba(255,255,255,0.06); padding: 20px 24px; .el-dialog__title { color:#fff; font-size:18px; font-weight:500; } }
  .el-dialog__body { padding: 24px; }
  .el-dialog__footer { border-top: 1px solid rgba(255,255,255,0.06); padding: 16px 24px; }
}
::deep(.el-form-item__label) { color: rgba(255,255,255,0.6); }
::deep(.el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow:none; &:hover { border-color: rgba(6,182,212,0.3); } &.is-focus { border-color:#06b6d4; box-shadow:0 0 0 1px rgba(6,182,212,0.25); } }
::deep(.el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-textarea__inner) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); color: rgba(255,255,255,0.85); }
::deep(.el-select .el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); }
::deep(.el-rate) { --el-rate-void-color: rgba(255,255,255,0.1); }
</style>
