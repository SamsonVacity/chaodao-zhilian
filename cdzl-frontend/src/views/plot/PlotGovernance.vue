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

        <!-- Tab 切换 -->
        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">{{ t.label }}</button>
        </div>

        <!-- 治理规则 -->
        <template v-if="activeTab === 'rules'">
          <div class="toolbar">
            <span class="toolbar-title">治理规则列表（共 {{ rules.length }} 个）</span>
            <el-button type="primary" size="small" @click="openRuleDialog()">
              <el-icon><Plus /></el-icon>添加规则
            </el-button>
          </div>
          <div v-if="rulesLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="rules.length === 0" class="empty-area">
            <div class="empty-icon">📜</div>
            <p>暂无治理规则</p>
          </div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>名称</th><th>类型</th><th>严重程度</th><th>优先级</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="rule in rules" :key="rule.id">
                  <td class="td-name">{{ rule.name }}</td>
                  <td><n-tag size="tiny" :bordered="false" type="info">{{ ruleTypeLabel(rule.ruleType) }}</n-tag></td>
                  <td><n-tag size="tiny" :bordered="false" :type="severityType(rule.severity)">{{ severityLabel(rule.severity) }}</n-tag></td>
                  <td>{{ rule.priority || 0 }}</td>
                  <td><n-tag size="tiny" :bordered="false" :type="rule.isActive ? 'success' : 'warning'">{{ rule.isActive ? '启用' : '禁用' }}</n-tag></td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openRuleDialog(rule)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDeleteRule(rule.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 治理检查 -->
        <template v-if="activeTab === 'checks'">
          <div class="check-run-section">
            <h4 style="color:#fff;font-size:14px;margin-bottom:12px">对章节执行治理检查</h4>
            <div class="check-run-form">
              <el-select v-model="checkForm.chapterId" placeholder="选择章节" style="width:200px" filterable>
                <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order}章 ${ch.title || ''}`" :value="ch.id" />
              </el-select>
              <el-select v-model="checkForm.ruleId" placeholder="选择规则（空=全部）" clearable style="width:180px">
                <el-option v-for="r in rules" :key="r.id" :label="r.name" :value="r.id" />
              </el-select>
              <el-button type="primary" :loading="checkRunning" @click="runCheck">执行检查</el-button>
            </div>
          </div>

          <!-- 检查结果 -->
          <div v-if="checkResults.length" style="margin-top:20px">
            <h4 style="color:#fff;font-size:14px;margin-bottom:12px">检查结果</h4>
            <div v-for="result in checkResults" :key="result.id" class="check-result-card" :class="result.status">
              <div class="result-header">
                <span class="result-rule">{{ result.rule?.name || '规则' }}</span>
                <n-tag size="tiny" :bordered="false" :type="result.status==='pass'?'success':result.status==='fail'?'danger':'warning'">
                  {{ result.status === 'pass' ? '通过' : result.status === 'fail' ? '未通过' : '警告' }}
                </n-tag>
                <span v-if="result.score != null" class="result-score">{{ result.score }}分</span>
              </div>
              <div v-if="result.details" class="result-details">
                <pre>{{ JSON.stringify(result.details, null, 2) }}</pre>
              </div>
              <div v-if="result.suggestions?.length" class="result-suggestions">
                <span v-for="(s, i) in result.suggestions" :key="i" class="suggestion-tag">💡 {{ s }}</span>
              </div>
            </div>
          </div>

          <!-- 历史检查 -->
          <div style="margin-top:24px">
            <h4 style="color:#fff;font-size:14px;margin-bottom:12px">历史检查记录</h4>
            <div v-if="checksHistory.length === 0" class="empty-area"><p>暂无记录</p></div>
            <div v-else class="data-table-wrapper">
              <table class="data-table">
                <thead><tr><th>规则</th><th>章节</th><th>状态</th><th>分数</th><th>时间</th></tr></thead>
                <tbody>
                  <tr v-for="ch in checksHistory" :key="ch.id">
                    <td>{{ ch.rule?.name || '--' }}</td>
                    <td>{{ ch.chapter?.title || '--' }}</td>
                    <td><n-tag size="tiny" :bordered="false" :type="ch.status==='pass'?'success':ch.status==='fail'?'danger':'warning'">{{ ch.status }}</n-tag></td>
                    <td>{{ ch.score ?? '--' }}</td>
                    <td>{{ formatTime(ch.createdAt || ch.created_at) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </template>

        <!-- 章节预算 -->
        <template v-if="activeTab === 'budgets'">
          <div class="toolbar">
            <span class="toolbar-title">章节预算管理</span>
            <el-button type="primary" size="small" @click="openBudgetDialog()">
              <el-icon><Plus /></el-icon>创建预算
            </el-button>
          </div>
          <div v-if="budget" class="budget-card">
            <div class="budget-grid">
              <div class="budget-field"><label>目标字数</label><span>{{ budget.targetWordCount }} 字</span></div>
              <div class="budget-field"><label>最小字数</label><span>{{ budget.minWordCount }} 字</span></div>
              <div class="budget-field"><label>最大字数</label><span>{{ budget.maxWordCount }} 字</span></div>
              <div class="budget-field"><label>节奏目标</label><span>{{ budget.pacingTarget || '未设定' }}</span></div>
            </div>
            <div style="margin-top:12px">
              <el-button size="small" type="primary" @click="openBudgetDialog(budget)">编辑预算</el-button>
            </div>
          </div>
          <div v-else class="empty-area">
            <div class="empty-icon">💰</div>
            <p>暂无章节预算设定</p>
          </div>
        </template>
      </main>
    </div>

    <!-- 规则弹窗 -->
    <el-dialog v-model="showRuleDialog" :title="editingRule ? '编辑规则' : '添加规则'" width="550px" destroy-on-close>
      <el-form ref="ruleFormRef" :model="ruleForm" label-width="80px">
        <el-form-item label="名称" required><el-input v-model="ruleForm.name" placeholder="规则名称" maxlength="100" /></el-form-item>
        <el-form-item label="类型"><el-select v-model="ruleForm.ruleType" style="width:100%"><el-option label="一致性" value="consistency" /><el-option label="风格" value="style" /><el-option label="结构" value="structure" /><el-option label="角色" value="character" /><el-option label="节奏" value="pacing" /><el-option label="伏笔" value="foreshadow" /></el-select></el-form-item>
        <el-form-item label="严重度"><el-select v-model="ruleForm.severity" style="width:100%"><el-option label="提示" value="info" /><el-option label="警告" value="warning" /><el-option label="错误" value="error" /><el-option label="致命" value="critical" /></el-select></el-form-item>
        <el-form-item label="描述"><el-input v-model="ruleForm.description" type="textarea" :rows="2" placeholder="规则描述" /></el-form-item>
        <el-form-item label="规则定义">
          <el-input v-model="ruleDefJson" type="textarea" :rows="6" placeholder='{ "checkType": "consistency", "threshold": 0.8 }' />
          <span style="color:rgba(255,255,255,0.3);font-size:11px">JSON 格式</span>
        </el-form-item>
        <el-form-item label="优先级"><el-input-number v-model="ruleForm.priority" :min="0" :max="100" size="small" /></el-form-item>
        <el-form-item label="启用"><el-switch v-model="ruleForm.isActive" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showRuleDialog = false">取消</el-button>
        <el-button type="primary" :loading="ruleSaving" @click="handleSaveRule">保存规则</el-button>
      </template>
    </el-dialog>

    <!-- 预算弹窗 -->
    <el-dialog v-model="showBudgetDialog" :title="editingBudget ? '编辑预算' : '创建预算'" width="500px" destroy-on-close>
      <el-form ref="budgetFormRef" :model="budgetForm" label-width="100px">
        <el-form-item label="目标字数" required><el-input-number v-model="budgetForm.targetWordCount" :min="100" :step="100" style="width:100%" /></el-form-item>
        <el-form-item label="最小字数"><el-input-number v-model="budgetForm.minWordCount" :min="100" :step="100" style="width:100%" /></el-form-item>
        <el-form-item label="最大字数"><el-input-number v-model="budgetForm.maxWordCount" :min="100" :step="100" style="width:100%" /></el-form-item>
        <el-form-item label="节奏目标"><el-select v-model="budgetForm.pacingTarget" style="width:100%"><el-option label="快速" value="fast" /><el-option label="中等" value="medium" /><el-option label="缓慢" value="slow" /><el-option label="变化" value="varied" /></el-select></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showBudgetDialog = false">取消</el-button>
        <el-button type="primary" :loading="budgetSaving" @click="handleSaveBudget">保存预算</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Plus } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi, plotChaptersApi } from '@/api/plot'
import { plotGovernanceRulesApi, plotGovernanceChecksApi, plotChapterBudgetsApi } from '@/api/plot/workflow'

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
const tabs = [{ key: 'rules', label: '治理规则' }, { key: 'checks', label: '治理检查' }, { key: 'budgets', label: '章节预算' }]
const activeTab = ref('rules')

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}
const ruleTypeLabel = (t: string) => ({ consistency: '一致性', style: '风格', structure: '结构', character: '角色', pacing: '节奏', foreshadow: '伏笔' } as any)[t] || t
const severityLabel = (s: string) => ({ info: '提示', warning: '警告', error: '错误', critical: '致命' } as any)[s] || s
const severityType = (s: string) => ({ info: 'info', warning: 'warning', error: 'danger', critical: 'danger' } as any)[s] || 'info'

// 规则
interface RuleItem { id: string; name: string; ruleType: string; description?: string; severity: string; isActive: boolean; priority: number; ruleDefinition?: any }
const rules = ref<RuleItem[]>([])
const rulesLoading = ref(true)

// 检查
interface CheckResult { id: string; status: string; score?: number; details?: any; suggestions?: string[]; rule?: any; chapter?: any; createdAt?: string; created_at?: string }
const checkResults = ref<CheckResult[]>([])
const checksHistory = ref<CheckResult[]>([])
const checkRunning = ref(false)
const checkForm = ref({ chapterId: '', ruleId: '' })
const chapters = ref<any[]>([])

// 预算
const budget = ref<any>(null)

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}
const fetchRules = async () => {
  rulesLoading.value = true
  try { const res: any = await plotGovernanceRulesApi.list(novelId.value); rules.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载规则失败') }
  finally { rulesLoading.value = false }
}
const fetchChapters = async () => {
  try { const res: any = await plotChaptersApi.list(novelId.value); chapters.value = Array.isArray(res) ? res : (res?.data || []) } catch {}
}
const fetchChecks = async () => {
  try { const res: any = await plotGovernanceChecksApi.list(novelId.value); checksHistory.value = Array.isArray(res) ? res : (res?.data || []) } catch {}
}
const fetchBudget = async () => {
  try { const res: any = await plotChapterBudgetsApi.get(novelId.value); budget.value = res?.data || res } catch {}
}

// 规则 CRUD
const showRuleDialog = ref(false)
const ruleSaving = ref(false)
const ruleFormRef = ref<any>(null)
const editingRule = ref<RuleItem | null>(null)
const ruleForm = ref({ name: '', ruleType: 'consistency', severity: 'warning', description: '', priority: 0, isActive: true })
const ruleDefJson = ref('{}')

const openRuleDialog = (rule?: RuleItem) => {
  editingRule.value = rule || null
  if (rule) {
    ruleForm.value = { name: rule.name, ruleType: rule.ruleType, severity: rule.severity, description: rule.description || '', priority: rule.priority, isActive: rule.isActive }
    ruleDefJson.value = JSON.stringify(rule.ruleDefinition || {}, null, 2)
  } else {
    ruleForm.value = { name: '', ruleType: 'consistency', severity: 'warning', description: '', priority: 0, isActive: true }
    ruleDefJson.value = '{}'
  }
  showRuleDialog.value = true
}
const handleSaveRule = async () => {
  if (!ruleForm.value.name) { ElMessage.warning('请输入规则名称'); return }
  let ruleDefinition: any
  try { ruleDefinition = JSON.parse(ruleDefJson.value) } catch { ElMessage.error('规则定义 JSON 格式错误'); return }
  ruleSaving.value = true
  try {
    const data = { ...ruleForm.value, ruleDefinition }
    if (editingRule.value) await plotGovernanceRulesApi.update(editingRule.value.id, data)
    else await plotGovernanceRulesApi.create(novelId.value, data)
    ElMessage.success('规则已保存')
    showRuleDialog.value = false
    await fetchRules()
  } catch { ElMessage.error('保存失败') }
  finally { ruleSaving.value = false }
}
const handleDeleteRule = (id: string) => {
  ElMessageBox.confirm('确定删除此规则吗？', '删除确认', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    .then(async () => { try { await plotGovernanceRulesApi.delete(id); ElMessage.success('已删除'); await fetchRules() } catch { ElMessage.error('删除失败') } }).catch(() => {})
}

// 执行检查
const runCheck = async () => {
  if (!checkForm.value.chapterId) { ElMessage.warning('请选择章节'); return }
  checkRunning.value = true
  checkResults.value = []
  try {
    const res: any = await plotGovernanceChecksApi.runCheck(novelId.value, {
      chapterId: checkForm.value.chapterId,
      ruleId: checkForm.value.ruleId || undefined,
    })
    checkResults.value = Array.isArray(res) ? res : (res?.data || [])
    ElMessage.success('检查完成')
    await fetchChecks()
  } catch { ElMessage.error('检查执行失败') }
  finally { checkRunning.value = false }
}

// 预算 CRUD
const showBudgetDialog = ref(false)
const budgetSaving = ref(false)
const budgetFormRef = ref<any>(null)
const editingBudget = ref<any>(null)
const budgetForm = ref({ targetWordCount: 3000, minWordCount: 2000, maxWordCount: 5000, pacingTarget: 'medium' })

const openBudgetDialog = (b?: any) => {
  editingBudget.value = b || null
  if (b) budgetForm.value = { targetWordCount: b.targetWordCount, minWordCount: b.minWordCount, maxWordCount: b.maxWordCount, pacingTarget: b.pacingTarget || 'medium' }
  else budgetForm.value = { targetWordCount: 3000, minWordCount: 2000, maxWordCount: 5000, pacingTarget: 'medium' }
  showBudgetDialog.value = true
}
const handleSaveBudget = async () => {
  budgetSaving.value = true
  try {
    if (editingBudget.value) await plotChapterBudgetsApi.update(editingBudget.value.id, budgetForm.value)
    else await plotChapterBudgetsApi.create(novelId.value, budgetForm.value)
    ElMessage.success('预算已保存')
    showBudgetDialog.value = false
    await fetchBudget()
  } catch { ElMessage.error('保存失败') }
  finally { budgetSaving.value = false }
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchRules(); fetchChapters(); fetchChecks(); fetchBudget()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.check-run-section { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 20px; }
.check-run-form { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }

.check-result-card { padding: 16px; border-radius: 10px; margin-bottom: 10px; border: 1px solid rgba(255,255,255,0.06);
  &.pass { border-left: 3px solid #10b981; }
  &.warning { border-left: 3px solid #f59e0b; }
  &.fail { border-left: 3px solid #ef4444; }
}
.result-header { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
.result-rule { font-size: 14px; color: #fff; font-weight: 500; }
.result-score { font-size: 12px; color: rgba(255,255,255,0.3); margin-left: auto; }
.result-details pre { font-size: 11px; color: rgba(255,255,255,0.4); white-space: pre-wrap; max-height: 200px; overflow-y: auto; background: rgba(0,0,0,0.2); padding: 8px; border-radius: 6px; }
.result-suggestions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.suggestion-tag { font-size: 12px; color: rgba(6,182,212,0.7); }

.budget-card { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 24px; }
.budget-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.budget-field { label { display: block; font-size: 12px; color: rgba(255,255,255,0.4); margin-bottom: 4px; } span { color: rgba(255,255,255,0.8); font-size: 18px; font-weight: 500; } }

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
</style>
