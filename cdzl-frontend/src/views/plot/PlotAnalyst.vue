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
        <h2 class="page-title">🔍 叙事分析</h2>

        <!-- Tab 切换 -->
        <div class="tab-bar">
          <button :class="['tab-btn', { active: activeTab === 'foreshadow' }]" @click="activeTab = 'foreshadow'">📝 伏笔账本</button>
          <button :class="['tab-btn', { active: activeTab === 'voice' }]" @click="activeTab = 'voice'">🎨 风格指纹</button>
          <button :class="['tab-btn', { active: activeTab === 'drift' }]" @click="activeTab = 'drift'">📊 风格漂移</button>
        </div>

        <!-- ========== 伏笔账本 ========== -->
        <div v-if="activeTab === 'foreshadow'">
          <div class="toolbar">
            <span class="toolbar-title">伏笔条目（共 {{ foreshadows.length }} 条，<span style="color:#f59e0b">{{ openCount }}</span> 条待闭合）</span>
            <el-button type="primary" size="small" @click="openForeshadowDialog()">
              <el-icon><Plus /></el-icon>添加伏笔
            </el-button>
          </div>

          <div v-if="loading.foreshadow" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="foreshadows.length === 0" class="empty-area">
            <div class="empty-icon">📝</div>
            <p>暂无伏笔条目</p>
            <p style="font-size:12px;color:rgba(255,255,255,0.3)">添加伏笔，让故事更引人入胜</p>
          </div>
          <div v-else class="foreshadow-list">
            <div v-for="f in foreshadows" :key="f.id" :class="['foreshadow-card', { closed: f.status === 'closed' || f.status === 'resolved' }]" @click="showForeshadowDetail(f)">
              <div class="card-top">
                <h4 class="card-title">{{ f.question || f.title }}</h4>
                <n-tag :type="f.status === 'open' ? 'warning' : 'success'" size="tiny" :bordered="false">{{ f.status === 'open' ? '待闭合' : '已闭合' }}</n-tag>
              </div>
              <p class="card-hint">{{ f.hint || f.answer || '点击查看详情' }}</p>
              <div class="card-footer">
                <span class="card-chapter" v-if="f.chapterId">第 {{ f.chapterId }} 章</span>
                <span class="card-character" v-if="f.characterName">{{ f.characterName }}</span>
                <span class="card-time">{{ formatTime(f.updatedAt || f.createdAt) }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- ========== 风格指纹 ========== -->
        <div v-if="activeTab === 'voice'">
          <div class="toolbar">
            <span class="toolbar-title">风格指纹</span>
            <el-button type="primary" size="small" :loading="loading.fingerprint" @click="refreshFingerprint">刷新分析</el-button>
          </div>

          <div v-if="loading.fingerprint" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="fingerprint" class="fingerprint-panel">
            <div class="fp-stats">
              <div class="fp-stat">
                <span class="fp-value">{{ fingerprint.adjectiveDensity || '--' }}</span>
                <span class="fp-label">形容词密度</span>
              </div>
              <div class="fp-stat">
                <span class="fp-value">{{ fingerprint.avgSentenceLength || '--' }}</span>
                <span class="fp-label">平均句长</span>
              </div>
              <div class="fp-stat">
                <span class="fp-value">{{ fingerprint.sentenceCount || '--' }}</span>
                <span class="fp-label">总句数</span>
              </div>
            </div>

            <!-- 风格样本 -->
            <div class="toolbar" style="margin-top:24px">
              <span class="toolbar-title">风格样本（共 {{ samples.length }} 条）</span>
              <el-button type="primary" size="small" @click="openSampleDialog()">
                <el-icon><Plus /></el-icon>添加样本
              </el-button>
            </div>
            <div v-if="samples.length === 0" class="empty-area" style="min-height:120px">
              <p>暂无风格样本</p>
            </div>
            <div v-else class="sample-grid">
              <div v-for="s in samples" :key="s.id" class="sample-card">
                <div class="sample-pair">
                  <div class="sample-col">
                    <span class="sample-label">AI 原稿</span>
                    <p class="sample-text">{{ s.aiOriginal || s.original || '--' }}</p>
                  </div>
                  <div class="sample-col">
                    <span class="sample-label">作者润色</span>
                    <p class="sample-text">{{ s.authorRefined || s.refined || '--' }}</p>
                  </div>
                </div>
                <el-button size="small" text type="danger" style="margin-top:8px" @click="deleteSample(s.id)">删除</el-button>
              </div>
            </div>
          </div>
          <div v-else class="empty-area">
            <div class="empty-icon">🎨</div>
            <p>暂无风格指纹数据</p>
            <p style="font-size:12px;color:rgba(255,255,255,0.3)">点击"刷新分析"生成风格指纹</p>
          </div>
        </div>

        <!-- ========== 风格漂移 ========== -->
        <div v-if="activeTab === 'drift'">
          <div class="toolbar">
            <span class="toolbar-title">风格漂移检测（共 {{ drifts.length }} 条记录）</span>
            <el-button type="primary" size="small" :loading="loading.drift" @click="triggerDriftScore">检测本章</el-button>
          </div>

          <div v-if="loading.drift" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="drifts.length === 0" class="empty-area">
            <div class="empty-icon">📊</div>
            <p>暂无漂移数据</p>
          </div>
          <div v-else class="drift-table">
            <div class="data-table-wrapper">
              <table class="data-table">
                <thead><tr><th>章节</th><th>相似度</th><th>漂移告警</th><th>检测时间</th></tr></thead>
                <tbody>
                  <tr v-for="d in drifts" :key="d.id">
                    <td>第 {{ d.chapterId || d.chapterNumber }} 章</td>
                    <td><span :style="{ color: d.similarityScore >= 0.8 ? '#10b981' : d.similarityScore >= 0.5 ? '#f59e0b' : '#ef4444' }">{{ (d.similarityScore * 100).toFixed(1) }}%</span></td>
                    <td><n-tag :type="d.driftAlert ? 'error' : 'success'" size="tiny" :bordered="false">{{ d.driftAlert ? '⚠ 漂移' : '✓ 稳定' }}</n-tag></td>
                    <td>{{ formatTime(d.createdAt) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- ===== 弹窗：伏笔详情 ===== -->
        <el-dialog v-model="showDetailDialog" title="伏笔详情" width="550px" destroy-on-close class="dark-dialog">
          <div v-if="detailForeshadow" class="detail-content">
            <div class="detail-meta">
              <n-tag :type="detailForeshadow.status === 'open' ? 'warning' : 'success'" size="small" :bordered="false">{{ detailForeshadow.status === 'open' ? '待闭合' : '已闭合' }}</n-tag>
              <span v-if="detailForeshadow.chapterId" class="detail-info">第 {{ detailForeshadow.chapterId }} 章</span>
              <span v-if="detailForeshadow.characterName" class="detail-info">角色: {{ detailForeshadow.characterName }}</span>
            </div>
            <h3 class="detail-question">{{ detailForeshadow.question || detailForeshadow.title }}</h3>
            <div class="detail-body">
              <p><strong>提示：</strong>{{ detailForeshadow.hint || '--' }}</p>
              <p v-if="detailForeshadow.answer"><strong>解答：</strong>{{ detailForeshadow.answer }}</p>
              <p v-if="detailForeshadow.payoffChapterId"><strong>闭合章节：</strong>第 {{ detailForeshadow.payoffChapterId }} 章</p>
            </div>
            <div style="margin-top:16px;display:flex;gap:8px">
              <el-button size="small" @click="openForeshadowDialog(detailForeshadow)">编辑</el-button>
              <el-button v-if="detailForeshadow.status === 'open'" size="small" type="warning" @click="closeForeshadow(detailForeshadow.id)">标记闭合</el-button>
              <el-popconfirm title="确定删除此伏笔？" @confirm="deleteForeshadow(detailForeshadow.id)">
                <template #reference><el-button size="small" type="danger">删除</el-button></template>
              </el-popconfirm>
            </div>
          </div>
        </el-dialog>

        <!-- ===== 弹窗：添加/编辑伏笔 ===== -->
        <el-dialog v-model="showForeshadowForm" :title="editingForeshadow ? '编辑伏笔' : '添加伏笔'" width="550px" destroy-on-close class="dark-dialog">
          <el-form ref="foreshadowFormRef" :model="foreshadowForm" label-width="80px" class="dark-form">
            <el-form-item label="问题" required><el-input v-model="foreshadowForm.question" placeholder="伏笔问题，如'神秘人的真实身份是什么？'" maxlength="300" /></el-form-item>
            <el-form-item label="提示"><el-input v-model="foreshadowForm.hint" type="textarea" :rows="3" placeholder="给读者的暗示..." /></el-form-item>
            <el-form-item label="解答"><el-input v-model="foreshadowForm.answer" type="textarea" :rows="3" placeholder="伏笔的答案（闭合后填写）" /></el-form-item>
            <el-form-item label="角色"><el-input v-model="foreshadowForm.characterName" placeholder="关联角色名" /></el-form-item>
            <el-form-item label="章节"><el-input v-model="foreshadowForm.chapterId" placeholder="出现章节" /></el-form-item>
          </el-form>
          <template #footer>
            <el-button @click="showForeshadowForm = false">取消</el-button>
            <el-button type="primary" :loading="saving.foreshadow" @click="saveForeshadow">保存</el-button>
          </template>
        </el-dialog>

        <!-- ===== 弹窗：添加风格样本 ===== -->
        <el-dialog v-model="showSampleForm" title="添加风格样本" width="600px" destroy-on-close class="dark-dialog">
          <el-form ref="sampleFormRef" :model="sampleForm" label-width="80px" class="dark-form">
            <el-form-item label="AI 原稿" required><el-input v-model="sampleForm.aiOriginal" type="textarea" :rows="4" placeholder="AI 生成的原始段落..." /></el-form-item>
            <el-form-item label="作者润色" required><el-input v-model="sampleForm.authorRefined" type="textarea" :rows="4" placeholder="作者润色后的段落..." /></el-form-item>
          </el-form>
          <template #footer>
            <el-button @click="showSampleForm = false">取消</el-button>
            <el-button type="primary" :loading="saving.sample" @click="saveSample">保存</el-button>
          </template>
        </el-dialog>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Loading, Plus } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'
import {
  plotForeshadowLedgerApi,
  plotVoiceFingerprintApi,
  plotVoiceSamplesApi,
  plotStyleDriftApi,
} from '@/api/plot/analyst'

const router = useRouter()
const route = useRoute()
const novelId = computed(() => route.params.novelId as string)
const novelTitle = ref('')
const activeTab = ref('foreshadow')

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

// ===== 加载状态 =====
const loading = ref({ foreshadow: false, fingerprint: false, drift: false })
const saving = ref({ foreshadow: false, sample: false })

// ===== 伏笔账本 =====
interface ForeshadowEntry { id: string; question?: string; title?: string; hint?: string; answer?: string; status: string; chapterId?: string; characterName?: string; payoffChapterId?: string; createdAt?: string; updatedAt?: string }
const foreshadows = ref<ForeshadowEntry[]>([])
const openCount = computed(() => foreshadows.value.filter(f => f.status === 'open').length)

const showDetailDialog = ref(false)
const detailForeshadow = ref<ForeshadowEntry | null>(null)
const showForeshadowForm = ref(false)
const editingForeshadow = ref<ForeshadowEntry | null>(null)
const foreshadowFormRef = ref<any>(null)
const foreshadowForm = ref({ question: '', hint: '', answer: '', characterName: '', chapterId: '' })

const fetchForeshadows = async () => {
  loading.value.foreshadow = true
  try { const res: any = await plotForeshadowLedgerApi.list(novelId.value); foreshadows.value = Array.isArray(res) ? res : (res?.data || []) }
  catch { ElMessage.error('加载伏笔失败') }
  finally { loading.value.foreshadow = false }
}

const showForeshadowDetail = (f: ForeshadowEntry) => { detailForeshadow.value = f; showDetailDialog.value = true }

const openForeshadowDialog = (entry?: ForeshadowEntry) => {
  editingForeshadow.value = entry || null
  if (entry) {
    foreshadowForm.value = { question: entry.question || entry.title || '', hint: entry.hint || '', answer: entry.answer || '', characterName: entry.characterName || '', chapterId: entry.chapterId || '' }
  } else {
    foreshadowForm.value = { question: '', hint: '', answer: '', characterName: '', chapterId: '' }
  }
  showForeshadowForm.value = true
}

const saveForeshadow = async () => {
  if (!foreshadowForm.value.question) { ElMessage.warning('请输入伏笔问题'); return }
  saving.value.foreshadow = true
  try {
    const data = { ...foreshadowForm.value, title: foreshadowForm.value.question }
    if (editingForeshadow.value) await plotForeshadowLedgerApi.update(novelId.value, editingForeshadow.value.id, data)
    else await plotForeshadowLedgerApi.create(novelId.value, data)
    ElMessage.success('伏笔已保存')
    showForeshadowForm.value = false
    await fetchForeshadows()
  } catch { ElMessage.error('保存失败') }
  finally { saving.value.foreshadow = false }
}

const closeForeshadow = async (id: string) => {
  try {
    await plotForeshadowLedgerApi.close(novelId.value, id, { status: 'closed' })
    ElMessage.success('伏笔已闭合')
    showDetailDialog.value = false
    await fetchForeshadows()
  } catch { ElMessage.error('操作失败') }
}

const deleteForeshadow = async (id: string) => {
  try {
    await plotForeshadowLedgerApi.delete(novelId.value, id)
    ElMessage.success('伏笔已删除')
    showDetailDialog.value = false
    await fetchForeshadows()
  } catch { ElMessage.error('删除失败') }
}

// ===== 风格指纹 =====
const fingerprint = ref<any>(null)
const samples = ref<any[]>([])

const fetchFingerprint = async () => {
  loading.value.fingerprint = true
  try { const res: any = await plotVoiceFingerprintApi.get(novelId.value); fingerprint.value = res?.data || res }
  catch { fingerprint.value = null }
  finally { loading.value.fingerprint = false }
}

const refreshFingerprint = async () => {
  loading.value.fingerprint = true
  try { const res: any = await plotVoiceFingerprintApi.refresh(novelId.value); fingerprint.value = res?.data || res; ElMessage.success('风格指纹已刷新') }
  catch { ElMessage.error('刷新失败') }
  finally { loading.value.fingerprint = false }
}

const fetchSamples = async () => {
  try { const res: any = await plotVoiceSamplesApi.list(novelId.value); samples.value = Array.isArray(res) ? res : (res?.data || []) }
  catch { samples.value = [] }
}

const showSampleForm = ref(false)
const sampleFormRef = ref<any>(null)
const sampleForm = ref({ aiOriginal: '', authorRefined: '' })

const openSampleDialog = () => { sampleForm.value = { aiOriginal: '', authorRefined: '' }; showSampleForm.value = true }

const saveSample = async () => {
  if (!sampleForm.value.aiOriginal || !sampleForm.value.authorRefined) { ElMessage.warning('请填写完整'); return }
  saving.value.sample = true
  try {
    await plotVoiceSamplesApi.create(novelId.value, sampleForm.value)
    ElMessage.success('样本已保存')
    showSampleForm.value = false
    await fetchSamples()
  } catch { ElMessage.error('保存失败') }
  finally { saving.value.sample = false }
}

const deleteSample = async (id: string) => {
  try { await plotVoiceSamplesApi.delete(novelId.value, id); ElMessage.success('已删除'); await fetchSamples() }
  catch { ElMessage.error('删除失败') }
}

// ===== 风格漂移 =====
interface DriftRecord { id: string; chapterId?: string; chapterNumber?: string; similarityScore: number; driftAlert: boolean; createdAt?: string }
const drifts = ref<DriftRecord[]>([])

const fetchDrifts = async () => {
  loading.value.drift = true
  try { const res: any = await plotStyleDriftApi.list(novelId.value); drifts.value = Array.isArray(res) ? res : (res?.data || []) }
  catch { drifts.value = [] }
  finally { loading.value.drift = false }
}

const triggerDriftScore = async () => {
  loading.value.drift = true
  try { await plotStyleDriftApi.score(novelId.value, 'latest'); ElMessage.success('漂移检测完成'); await fetchDrifts() }
  catch { ElMessage.error('检测失败') }
  finally { loading.value.drift = false }
}

// ===== 导航 =====
const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchForeshadows(); fetchFingerprint(); fetchSamples(); fetchDrifts()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

// 伏笔列表
.foreshadow-list { display: flex; flex-direction: column; gap: 10px; }
.foreshadow-card {
  background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 16px 20px;
  cursor: pointer; transition: all 0.3s;
  &:hover { border-color: rgba(6,182,212,0.3); background: rgba(255,255,255,0.06); transform: translateY(-1px); }
  &.closed { opacity: 0.55; }
  .card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 8px; }
  .card-title { font-size: 15px; font-weight: 500; color: #fff; flex: 1; }
  .card-hint { font-size: 13px; color: rgba(255,255,255,0.45); line-height: 1.5; margin-bottom: 10px; }
  .card-footer { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .card-chapter { font-size: 11px; color: #06b6d4; }
  .card-character { font-size: 11px; color: #a78bfa; }
  .card-time { font-size: 11px; color: rgba(255,255,255,0.25); margin-left: auto; }
}

// 风格指纹面板
.fingerprint-panel {
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px; padding: 24px;
}
.fp-stats { display: flex; gap: 24px; flex-wrap: wrap; }
.fp-stat { flex: 1; min-width: 120px; text-align: center; padding: 20px; background: rgba(255,255,255,0.04); border-radius: 12px; border: 1px solid rgba(255,255,255,0.04); }
.fp-value { font-size: 28px; font-weight: 700; color: #06b6d4; display: block; margin-bottom: 6px; }
.fp-label { font-size: 12px; color: rgba(255,255,255,0.4); }

// 风格样本
.sample-grid { display: flex; flex-direction: column; gap: 12px; margin-top: 12px; }
.sample-card { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.05); border-radius: 12px; padding: 16px; }
.sample-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.sample-col { background: rgba(0,0,0,0.2); border-radius: 8px; padding: 12px; }
.sample-label { font-size: 11px; color: rgba(255,255,255,0.35); text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px; display: block; }
.sample-text { font-size: 13px; color: rgba(255,255,255,0.6); line-height: 1.6; }

// 漂移表格
.drift-table { margin-top: 8px; }

// 弹窗详情
.detail-content { color: rgba(255,255,255,0.7); }
.detail-meta { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
.detail-info { font-size: 12px; color: rgba(255,255,255,0.35); }
.detail-question { font-size: 17px; font-weight: 600; color: #fff; margin-bottom: 14px; }
.detail-body { background: rgba(255,255,255,0.03); border-radius: 10px; padding: 16px; line-height: 1.8; font-size: 14px;
  p { margin-bottom: 8px; }
  strong { color: rgba(255,255,255,0.5); }
}
</style>
