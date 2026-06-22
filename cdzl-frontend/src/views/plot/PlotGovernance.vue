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
          <n-breadcrumb-item><span class="breadcrumb-current">叙事治理</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">⚖️ 叙事治理</h2>
        <p class="page-desc">管理叙事契约、预算分配、质量评估、故事线合并与审查动作。</p>

        <!-- Tab 切换 -->
        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">{{ t.label }}</button>
        </div>

        <!-- ===== Tab 1: 契约 ===== -->
        <template v-if="activeTab === 'contract'">
          <div v-if="contractLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="!contract" class="empty-area">
            <div class="empty-icon">📜</div>
            <p>尚未设定叙事契约</p>
            <el-button type="primary" @click="openContractDialog()">创建契约</el-button>
          </div>
          <div v-else class="contract-display">
            <div class="contract-card">
              <div class="contract-field">
                <label>📖 书籍承诺</label>
                <p>{{ contract.bookPromise || '未设定' }}</p>
              </div>
              <div class="contract-field">
                <label>❓ 核心问题</label>
                <p>{{ contract.coreQuestion || '未设定' }}</p>
              </div>
              <div class="contract-field">
                <label>🎯 主题锚点</label>
                <div class="anchor-tags">
                  <n-tag v-for="(a, i) in (contract.themeAnchors || [])" :key="i" size="small" :bordered="false" type="info">{{ a }}</n-tag>
                  <span v-if="!contract.themeAnchors?.length" class="no-data">未设定</span>
                </div>
              </div>
              <div class="contract-field">
                <label>📊 揭示预算</label>
                <pre v-if="contract.revealBudget && Object.keys(contract.revealBudget).length">{{ JSON.stringify(contract.revealBudget, null, 2) }}</pre>
                <span v-else class="no-data">未设定</span>
              </div>
              <div class="contract-actions">
                <el-button type="primary" size="small" @click="openContractDialog(contract)">编辑契约</el-button>
              </div>
            </div>
          </div>

          <!-- 契约弹窗 -->
          <el-dialog v-model="showContractDialog" :title="editingContract ? '编辑叙事契约' : '创建叙事契约'" width="600px" destroy-on-close class="dark-dialog">
            <el-form ref="contractFormRef" :model="contractForm" label-width="100px" class="dark-form">
              <el-form-item label="书籍承诺"><el-input v-model="contractForm.bookPromise" type="textarea" :rows="2" placeholder="这本书向读者承诺什么？" /></el-form-item>
              <el-form-item label="核心问题"><el-input v-model="contractForm.coreQuestion" placeholder="驱动故事的核心问题" /></el-form-item>
              <el-form-item label="主题锚点">
                <div class="anchor-editor">
                  <div v-for="(a, i) in contractForm.themeAnchors" :key="i" class="anchor-row">
                    <el-input v-model="contractForm.themeAnchors[i]" size="small" placeholder="主题关键词" />
                    <el-button size="small" text type="danger" @click="contractForm.themeAnchors.splice(i, 1)">×</el-button>
                  </div>
                  <el-button size="small" text type="primary" @click="contractForm.themeAnchors.push('')">+ 添加锚点</el-button>
                </div>
              </el-form-item>
              <el-form-item label="揭示预算">
                <el-input v-model="revealBudgetJson" type="textarea" :rows="4" placeholder='{ "chapterCount": 30, "revealLevel": "medium" }' />
                <span style="font-size:11px;color:rgba(255,255,255,0.3)">JSON 格式</span>
              </el-form-item>
            </el-form>
            <template #footer>
              <el-button @click="showContractDialog = false">取消</el-button>
              <el-button type="primary" :loading="contractSaving" @click="handleSaveContract">保存契约</el-button>
            </template>
          </el-dialog>
        </template>

        <!-- ===== Tab 2: 预算 ===== -->
        <template v-if="activeTab === 'budget'">
          <div class="toolbar">
            <span class="toolbar-title">章节预算分配（共 {{ budgets.length }} 章）</span>
            <el-button size="small" type="primary" @click="openBudgetDialog()">+ 设置预算</el-button>
          </div>

          <div v-if="budgetLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="budgets.length === 0" class="empty-area">
            <div class="empty-icon">💰</div>
            <p>暂无章节预算设定</p>
          </div>
          <div v-else class="budget-grid">
            <div v-for="b in budgets" :key="b.chapter || b.id" class="budget-card">
              <div class="budget-header">
                <span class="budget-chapter">第{{ b.chapter }}章</span>
                <n-tag v-if="b.phase" size="tiny" :bordered="false" type="info">{{ b.phase }}</n-tag>
              </div>
              <div class="budget-stats">
                <div class="bstat"><span class="bstat-val">{{ b.maxNewStorylines ?? '--' }}</span><span class="bstat-label">新故事线上限</span></div>
                <div class="bstat"><span class="bstat-val">{{ b.debtClosures ?? '--' }}</span><span class="bstat-label">债务闭合数</span></div>
                <div class="bstat"><span class="bstat-val">{{ b.revealLevel ?? '--' }}</span><span class="bstat-label">揭示级别</span></div>
                <div class="bstat"><span class="bstat-val">{{ b.wordCount ?? '--' }}</span><span class="bstat-label">目标字数</span></div>
              </div>
              <div class="budget-phase-indicator" v-if="b.phase">
                <div class="phase-dot" :class="b.phase"></div>
                <span>{{ phaseLabel(b.phase) }}</span>
              </div>
              <el-button size="small" text type="primary" @click="openBudgetDialog(b)">编辑</el-button>
            </div>
          </div>

          <!-- 预算弹窗 -->
          <el-dialog v-model="showBudgetDialog" :title="editingBudget ? '编辑预算' : '设置预算'" width="500px" destroy-on-close class="dark-dialog">
            <el-form ref="budgetFormRef" :model="budgetForm" label-width="120px" class="dark-form">
              <el-form-item label="章节"><el-input-number v-model="budgetForm.chapter" :min="1" :step="1" style="width:100%" /></el-form-item>
              <el-form-item label="新故事线上限"><el-input-number v-model="budgetForm.maxNewStorylines" :min="0" :max="10" style="width:100%" /></el-form-item>
              <el-form-item label="债务闭合数"><el-input-number v-model="budgetForm.debtClosures" :min="0" :max="20" style="width:100%" /></el-form-item>
              <el-form-item label="揭示级别"><el-input-number v-model="budgetForm.revealLevel" :min="0" :max="10" style="width:100%" /></el-form-item>
              <el-form-item label="目标字数"><el-input-number v-model="budgetForm.wordCount" :min="500" :step="500" style="width:100%" /></el-form-item>
              <el-form-item label="阶段"><el-select v-model="budgetForm.phase" style="width:100%"><el-option label="铺垫" value="setup" /><el-option label="冲突" value="conflict" /><el-option label="高潮" value="climax" /><el-option label="解决" value="resolution" /></el-select></el-form-item>
            </el-form>
            <template #footer>
              <el-button @click="showBudgetDialog = false">取消</el-button>
              <el-button type="primary" :loading="budgetSaving" @click="handleSaveBudget">保存预算</el-button>
            </template>
          </el-dialog>
        </template>

        <!-- ===== Tab 3: 评估 ===== -->
        <template v-if="activeTab === 'evaluate'">
          <div class="evaluate-trigger">
            <el-select v-model="evalChapter" placeholder="选择章节" style="width:200px" filterable>
              <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order ?? ch.chapterNumber}章 ${ch.title || ''}`" :value="ch.order ?? ch.chapterNumber" />
            </el-select>
            <el-button type="primary" :loading="evaluating" @click="runEvaluate" :disabled="!evalChapter">
              <el-icon><TrendCharts /></el-icon>执行评估
            </el-button>
          </div>

          <div v-if="evaluating" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="evalResult" class="eval-result">
            <div class="eval-summary">
              <div class="eval-metric" :class="evalResult.promiseDrift > 30 ? 'warn' : ''">
                <span class="metric-val">{{ evalResult.promiseDrift ?? 0 }}%</span>
                <span class="metric-label">承诺漂移</span>
              </div>
              <div class="eval-metric" :class="evalResult.prematureResolutions?.length ? 'warn' : ''">
                <span class="metric-val">{{ evalResult.prematureResolutions?.length || 0 }}</span>
                <span class="metric-label">过早解决警告</span>
              </div>
              <div class="eval-metric" :class="evalResult.storylineInflation > 0 ? 'warn' : ''">
                <span class="metric-val">{{ evalResult.storylineInflation ?? 0 }}</span>
                <span class="metric-label">故事线膨胀</span>
              </div>
            </div>

            <div v-if="evalResult.prematureResolutions?.length" class="eval-detail">
              <h4>⚠️ 过早解决警告</h4>
              <div v-for="(item, i) in evalResult.prematureResolutions" :key="i" class="eval-warning-item">
                <span>{{ item.description || item }}</span>
              </div>
            </div>

            <div v-if="evalResult.details" class="eval-detail">
              <h4>📋 详细分析</h4>
              <pre>{{ JSON.stringify(evalResult.details, null, 2) }}</pre>
            </div>
          </div>
          <div v-else class="empty-area">
            <div class="empty-icon">📊</div>
            <p>选择章节执行评估</p>
          </div>
        </template>

        <!-- ===== Tab 4: 故事线 ===== -->
        <template v-if="activeTab === 'storylines'">
          <div class="toolbar">
            <span class="toolbar-title">故事线管理（共 {{ storylines.length }} 条）</span>
            <el-button size="small" type="primary" @click="openStorylineDialog()">+ 新建故事线</el-button>
          </div>

          <div v-if="storylinesLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="storylines.length === 0" class="empty-area">
            <div class="empty-icon">📖</div>
            <p>暂无故事线</p>
          </div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>标题</th><th>规范 ID</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="sl in storylines" :key="sl.id">
                  <td class="td-name">{{ sl.title }}</td>
                  <td><code class="canonical-id">{{ sl.canonicalId || sl.id }}</code></td>
                  <td><n-tag size="tiny" :bordered="false" :type="sl.status === 'active' ? 'success' : 'info'">{{ sl.status || 'active' }}</n-tag></td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openStorylineDialog(sl)">编辑</el-button>
                    <el-button size="small" text type="warning" @click="openMergeDialog(sl)">合并</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- 故事线弹窗 -->
          <el-dialog v-model="showStorylineDialog" :title="editingStoryline ? '编辑故事线' : '新建故事线'" width="500px" destroy-on-close class="dark-dialog">
            <el-form ref="storylineFormRef" :model="storylineForm" label-width="80px" class="dark-form">
              <el-form-item label="标题" required><el-input v-model="storylineForm.title" placeholder="故事线标题" /></el-form-item>
              <el-form-item label="描述"><el-input v-model="storylineForm.description" type="textarea" :rows="3" placeholder="故事线描述" /></el-form-item>
              <el-form-item label="规范ID"><el-input v-model="storylineForm.canonicalId" placeholder="全局唯一标识符" /></el-form-item>
            </el-form>
            <template #footer>
              <el-button @click="showStorylineDialog = false">取消</el-button>
              <el-button type="primary" :loading="storylineSaving" @click="handleSaveStoryline">保存</el-button>
            </template>
          </el-dialog>

          <!-- 合并弹窗 -->
          <el-dialog v-model="showMergeDialog" title="合并故事线" width="500px" destroy-on-close class="dark-dialog">
            <p style="color:rgba(255,255,255,0.5);margin-bottom:16px">将「{{ mergeSource?.title }}」合并到目标故事线</p>
            <el-form label-width="80px" class="dark-form">
              <el-form-item label="目标故事线">
                <el-select v-model="mergeTargetId" placeholder="选择目标故事线" style="width:100%" filterable>
                  <el-option v-for="sl in mergeableStorylines" :key="sl.id" :label="sl.title" :value="sl.id" />
                </el-select>
              </el-form-item>
              <el-form-item label="合并原因"><el-input v-model="mergeReason" type="textarea" :rows="2" placeholder="合并原因（可选）" /></el-form-item>
            </el-form>
            <template #footer>
              <el-button @click="showMergeDialog = false">取消</el-button>
              <el-button type="warning" :loading="merging" @click="handleMerge">确认合并</el-button>
            </template>
          </el-dialog>
        </template>

        <!-- ===== Tab 5: 审查动作 ===== -->
        <template v-if="activeTab === 'reviewActions'">
          <div class="toolbar">
            <span class="toolbar-title">待处理审查动作（共 {{ reviewActions.length }} 条）</span>
          </div>

          <div v-if="reviewActionsLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="reviewActions.length === 0" class="empty-area">
            <div class="empty-icon">✅</div>
            <p>暂无待处理审查动作</p>
          </div>
          <div v-else class="review-list">
            <div v-for="action in reviewActions" :key="action.id" class="review-card">
              <div class="review-header">
                <div class="review-title-row">
                  <n-tag size="tiny" :bordered="false" :type="action.priority === 'high' ? 'error' : action.priority === 'medium' ? 'warning' : 'info'">
                    {{ action.priority || 'normal' }}
                  </n-tag>
                  <span class="review-title">{{ action.title || action.description }}</span>
                </div>
                <span class="review-time">{{ formatTime(action.createdAt || action.created_at) }}</span>
              </div>
              <p v-if="action.description && action.description !== action.title" class="review-desc">{{ action.description }}</p>
              <div class="review-footer">
                <span class="review-type">{{ action.actionType || '--' }}</span>
                <div class="review-btn-group">
                  <el-button size="small" type="primary" @click="executeAction(action)">执行</el-button>
                  <el-button size="small" type="default" @click="ignoreAction(action)">忽略</el-button>
                </div>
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
import { Loading, TrendCharts } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi, plotChaptersApi } from '@/api/plot'
import {
  plotContractApi,
  plotBudgetApi,
  plotEvaluateApi,
  plotStorylineApi,
  plotReviewActionsApi,
} from '@/api/plot/governance'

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

const phaseLabel = (p: string) => ({ setup: '铺垫阶段', conflict: '冲突阶段', climax: '高潮阶段', resolution: '解决阶段' } as any)[p] || p

// ===== Tabs =====
const tabs = [
  { key: 'contract', label: '📜 契约' },
  { key: 'budget', label: '💰 预算' },
  { key: 'evaluate', label: '📊 评估' },
  { key: 'storylines', label: '📖 故事线' },
  { key: 'reviewActions', label: '🔍 审查动作' },
]
const activeTab = ref('contract')

const chapters = ref<any[]>([])

// ===== Tab 1: 契约 =====
const contractLoading = ref(false)
const contract = ref<any>(null)
const showContractDialog = ref(false)
const contractSaving = ref(false)
const contractFormRef = ref<any>(null)
const editingContract = ref<any>(null)
const contractForm = ref({ bookPromise: '', coreQuestion: '', themeAnchors: [] as string[] })
const revealBudgetJson = ref('{}')

const fetchContract = async () => {
  contractLoading.value = true
  try { const res: any = await plotContractApi.get(novelId.value); contract.value = res?.data || res } catch { }
  finally { contractLoading.value = false }
}

const openContractDialog = (c?: any) => {
  editingContract.value = c || null
  if (c) {
    contractForm.value = { bookPromise: c.bookPromise || '', coreQuestion: c.coreQuestion || '', themeAnchors: [...(c.themeAnchors || [])] }
    revealBudgetJson.value = JSON.stringify(c.revealBudget || {}, null, 2)
  } else {
    contractForm.value = { bookPromise: '', coreQuestion: '', themeAnchors: [] }
    revealBudgetJson.value = '{}'
  }
  showContractDialog.value = true
}

const handleSaveContract = async () => {
  let revealBudget: any
  try { revealBudget = JSON.parse(revealBudgetJson.value) } catch { ElMessage.error('揭示预算 JSON 格式错误'); return }
  contractSaving.value = true
  try {
    const data = { ...contractForm.value, revealBudget }
    if (editingContract.value) await plotContractApi.update(novelId.value, data)
    else await plotContractApi.create(novelId.value, data)
    ElMessage.success('契约已保存')
    showContractDialog.value = false
    await fetchContract()
  } catch { ElMessage.error('保存失败') }
  finally { contractSaving.value = false }
}

// ===== Tab 2: 预算 =====
const budgetLoading = ref(false)
const budgets = ref<any[]>([])
const showBudgetDialog = ref(false)
const budgetSaving = ref(false)
const budgetFormRef = ref<any>(null)
const editingBudget = ref<any>(null)
const budgetForm = ref({ chapter: 1, maxNewStorylines: 2, debtClosures: 1, revealLevel: 3, wordCount: 3000, phase: 'setup' })

const fetchBudgets = async () => {
  budgetLoading.value = true
  try { const res: any = await plotBudgetApi.list(novelId.value); budgets.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载预算失败') }
  finally { budgetLoading.value = false }
}

const openBudgetDialog = (b?: any) => {
  editingBudget.value = b || null
  if (b) budgetForm.value = { chapter: b.chapter, maxNewStorylines: b.maxNewStorylines ?? 2, debtClosures: b.debtClosures ?? 1, revealLevel: b.revealLevel ?? 3, wordCount: b.wordCount ?? 3000, phase: b.phase || 'setup' }
  else budgetForm.value = { chapter: (budgets.value.length || 0) + 1, maxNewStorylines: 2, debtClosures: 1, revealLevel: 3, wordCount: 3000, phase: 'setup' }
  showBudgetDialog.value = true
}

const handleSaveBudget = async () => {
  budgetSaving.value = true
  try {
    if (editingBudget.value) await plotBudgetApi.set(novelId.value, budgetForm.value.chapter, budgetForm.value)
    else await plotBudgetApi.set(novelId.value, budgetForm.value.chapter, budgetForm.value)
    ElMessage.success('预算已保存')
    showBudgetDialog.value = false
    await fetchBudgets()
  } catch { ElMessage.error('保存失败') }
  finally { budgetSaving.value = false }
}

// ===== Tab 3: 评估 =====
const evalChapter = ref<number | null>(null)
const evaluating = ref(false)
const evalResult = ref<any>(null)

const runEvaluate = async () => {
  if (evalChapter.value == null) { ElMessage.warning('请选择章节'); return }
  evaluating.value = true
  evalResult.value = null
  try {
    const res: any = await plotEvaluateApi.evaluate(novelId.value, evalChapter.value)
    evalResult.value = res?.data || res
    ElMessage.success('评估完成')
  } catch { ElMessage.error('评估失败') }
  finally { evaluating.value = false }
}

// ===== Tab 4: 故事线 =====
const storylinesLoading = ref(false)
const storylines = ref<any[]>([])
const showStorylineDialog = ref(false)
const storylineSaving = ref(false)
const storylineFormRef = ref<any>(null)
const editingStoryline = ref<any>(null)
const storylineForm = ref({ title: '', description: '', canonicalId: '' })

const showMergeDialog = ref(false)
const merging = ref(false)
const mergeSource = ref<any>(null)
const mergeTargetId = ref('')
const mergeReason = ref('')

const mergeableStorylines = computed(() => storylines.value.filter(s => s.id !== mergeSource.value?.id))

const fetchStorylines = async () => {
  storylinesLoading.value = true
  try { const res: any = await plotStorylineApi.list(novelId.value); storylines.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载故事线失败') }
  finally { storylinesLoading.value = false }
}

const openStorylineDialog = (sl?: any) => {
  editingStoryline.value = sl || null
  if (sl) storylineForm.value = { title: sl.title, description: sl.description || '', canonicalId: sl.canonicalId || '' }
  else storylineForm.value = { title: '', description: '', canonicalId: '' }
  showStorylineDialog.value = true
}

const handleSaveStoryline = async () => {
  if (!storylineForm.value.title) { ElMessage.warning('请输入标题'); return }
  storylineSaving.value = true
  try {
    if (editingStoryline.value) await plotStorylineApi.update(novelId.value, editingStoryline.value.id, storylineForm.value)
    else await plotStorylineApi.create(novelId.value, storylineForm.value)
    ElMessage.success('故事线已保存')
    showStorylineDialog.value = false
    await fetchStorylines()
  } catch { ElMessage.error('保存失败') }
  finally { storylineSaving.value = false }
}

const openMergeDialog = (sl: any) => {
  mergeSource.value = sl
  mergeTargetId.value = ''
  mergeReason.value = ''
  showMergeDialog.value = true
}

const handleMerge = async () => {
  if (!mergeTargetId.value) { ElMessage.warning('请选择目标故事线'); return }
  if (!mergeSource.value) return
  merging.value = true
  try {
    await plotStorylineApi.merge(novelId.value, {
      sourceId: mergeSource.value.id,
      targetId: mergeTargetId.value,
      reason: mergeReason.value || undefined,
    })
    ElMessage.success('故事线已合并')
    showMergeDialog.value = false
    await fetchStorylines()
  } catch { ElMessage.error('合并失败') }
  finally { merging.value = false }
}

// ===== Tab 5: 审查动作 =====
const reviewActionsLoading = ref(false)
const reviewActions = ref<any[]>([])

const fetchReviewActions = async () => {
  reviewActionsLoading.value = true
  try { const res: any = await plotReviewActionsApi.list(novelId.value); reviewActions.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载审查动作失败') }
  finally { reviewActionsLoading.value = false }
}

const executeAction = async (action: any) => {
  try {
    await plotReviewActionsApi.execute(novelId.value, action.id)
    ElMessage.success('审查动作已执行')
    await fetchReviewActions()
  } catch { ElMessage.error('执行失败') }
}

const ignoreAction = async (action: any) => {
  try {
    await plotReviewActionsApi.ignore(novelId.value, action.id)
    ElMessage.success('已忽略')
    await fetchReviewActions()
  } catch { ElMessage.error('操作失败') }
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
  fetchNovel(); fetchChapters()
  fetchContract(); fetchBudgets(); fetchStorylines(); fetchReviewActions()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.page-desc { font-size: 14px; color: rgba(255,255,255,0.45); margin-bottom: 20px; }

// ===== 契约 =====
.contract-display { }
.contract-card {
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px; padding: 24px;
  border-left: 3px solid #06b6d4;
}
.contract-field { margin-bottom: 20px;
  label { display: block; font-size: 13px; font-weight: 500; color: rgba(255,255,255,0.6); margin-bottom: 8px; }
  p { font-size: 14px; color: rgba(255,255,255,0.7); line-height: 1.7; }
  pre { font-size: 12px; color: rgba(255,255,255,0.5); background: rgba(0,0,0,0.2); padding: 12px; border-radius: 8px; white-space: pre-wrap; }
}
.anchor-tags { display: flex; gap: 6px; flex-wrap: wrap; }
.no-data { font-size: 13px; color: rgba(255,255,255,0.25); }
.contract-actions { padding-top: 16px; border-top: 1px solid rgba(255,255,255,0.06); }

// 锚点编辑器
.anchor-editor { display: flex; flex-direction: column; gap: 6px; }
.anchor-row { display: flex; gap: 6px; align-items: center; }

// ===== 预算 =====
.budget-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }
.budget-card {
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 20px;
  transition: all 0.3s; position: relative;
  &:hover { background: rgba(255,255,255,0.05); }
}
.budget-header { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; }
.budget-chapter { font-size: 16px; font-weight: 600; color: #fff; }
.budget-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
.bstat { text-align: center; padding: 10px; background: rgba(0,0,0,0.15); border-radius: 8px; }
.bstat-val { font-size: 20px; font-weight: 700; color: #06b6d4; display: block; }
.bstat-label { font-size: 11px; color: rgba(255,255,255,0.3); margin-top: 2px; display: block; }

.budget-phase-indicator { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; font-size: 12px; color: rgba(255,255,255,0.4); }
.phase-dot { width: 8px; height: 8px; border-radius: 50%;
  &.setup { background: #6366f1; }
  &.conflict { background: #f59e0b; }
  &.climax { background: #ef4444; }
  &.resolution { background: #10b981; }
}

// ===== 评估 =====
.evaluate-trigger { display: flex; gap: 10px; align-items: center; margin-bottom: 24px; }
.eval-summary { display: flex; gap: 16px; margin-bottom: 20px; }
.eval-metric {
  text-align: center; padding: 20px 28px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; flex: 1;
  &.warn { border-color: rgba(245,158,11,0.3); background: rgba(245,158,11,0.05); }
  .metric-val { font-size: 28px; font-weight: 700; color: #06b6d4; display: block;
    .warn & { color: #f59e0b; }
  }
  .metric-label { font-size: 12px; color: rgba(255,255,255,0.4); margin-top: 4px; display: block; }
}
.eval-detail {
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 20px; margin-bottom: 16px;
  h4 { font-size: 14px; color: #fff; margin-bottom: 12px; }
  pre { font-size: 12px; color: rgba(255,255,255,0.45); white-space: pre-wrap; background: rgba(0,0,0,0.2); padding: 12px; border-radius: 8px; }
}
.eval-warning-item { font-size: 13px; color: rgba(245,158,11,0.8); padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,0.04);
  &:last-child { border-bottom: none; }
}

// ===== 故事线 =====
.canonical-id { font-size: 12px; color: rgba(6,182,212,0.6); background: rgba(6,182,212,0.08); padding: 2px 8px; border-radius: 4px; }

// ===== 审查动作 =====
.review-list { display: flex; flex-direction: column; gap: 10px; }
.review-card {
  padding: 16px 20px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px;
  transition: all 0.3s;
  &:hover { background: rgba(255,255,255,0.05); }
}
.review-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; gap: 10px; }
.review-title-row { display: flex; align-items: center; gap: 8px; flex: 1; }
.review-title { font-size: 14px; color: #fff; font-weight: 500; }
.review-time { font-size: 12px; color: rgba(255,255,255,0.25); white-space: nowrap; }
.review-desc { font-size: 13px; color: rgba(255,255,255,0.45); line-height: 1.6; margin-bottom: 10px; }
.review-footer { display: flex; justify-content: space-between; align-items: center; }
.review-type { font-size: 11px; color: rgba(255,255,255,0.3); }
.review-btn-group { display: flex; gap: 6px; }

// Element 暗色
::deep(.el-select .el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow: none; }
::deep(.el-select .el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow: none; }
::deep(.el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-textarea__inner) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); color: rgba(255,255,255,0.85); }
::deep(.dark-dialog .el-dialog) { background: #12122a; border: 1px solid rgba(255,255,255,0.08); border-radius: 16px; }
::deep(.dark-dialog .el-dialog__header) { border-bottom: 1px solid rgba(255,255,255,0.06); }
::deep(.dark-dialog .el-dialog__title) { color: #fff; }
::deep(.dark-form .el-form-item__label) { color: rgba(255,255,255,0.6); }

@media (max-width: 768px) {
  .budget-grid { grid-template-columns: 1fr; }
  .eval-summary { flex-wrap: wrap; }
  .eval-metric { flex: 1 1 40%; }
}
</style>
