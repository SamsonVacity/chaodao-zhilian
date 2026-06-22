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
          <n-breadcrumb-item><span class="breadcrumb-current">工作流管理</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">⚙️ 工作流管理</h2>

        <div class="toolbar">
          <span class="toolbar-title">工作流列表（共 {{ workflows.length }} 个）</span>
          <div class="toolbar-actions">
            <el-button size="small" @click="showPresetDialog = true" type="info" plain>📋 预设模板</el-button>
            <el-button type="primary" size="small" @click="openWorkflowDialog()">
              <el-icon><Plus /></el-icon>创建工作流
            </el-button>
          </div>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="workflows.length === 0" class="empty-area">
          <div class="empty-icon">⚙️</div>
          <p>暂无工作流，可使用预设模板快速创建</p>
          <el-button type="primary" @click="showPresetDialog = true">选择预设模板</el-button>
        </div>
        <div v-else class="data-table-wrapper">
          <table class="data-table">
            <thead><tr><th>名称</th><th>类型</th><th>步骤数</th><th>状态</th><th>创建时间</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="item in workflows" :key="item.id">
                <td class="td-name">{{ item.name }}</td>
                <td><n-tag size="tiny" :bordered="false" type="info">{{ item.workflowType || 'chapter' }}</n-tag></td>
                <td>{{ (item.steps || []).length }}</td>
                <td><n-tag size="tiny" :bordered="false" :type="item.isActive ? 'success' : 'warning'">{{ item.isActive ? '启用' : '禁用' }}</n-tag></td>
                <td>{{ formatTime(item.createdAt || item.created_at) }}</td>
                <td class="td-actions">
                  <el-button size="small" text type="primary" @click="openWorkflowDialog(item)">编辑</el-button>
                  <el-button size="small" text type="success" @click="runWorkflow(item)">运行</el-button>
                  <el-button size="small" text @click="viewRuns(item)">历史</el-button>
                  <el-button size="small" text type="danger" @click="handleDelete(item.id)">删除</el-button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 运行进度 -->
        <div v-if="runningWorkflow" style="margin-top:24px">
          <h3 style="color:#fff;font-size:16px;margin-bottom:12px">运行中：{{ runningWorkflow.name }}</h3>
          <el-progress :percentage="runProgress" :color="'#06b6d4'" :stroke-width="8" />
          <div v-if="runStepResults.length" style="margin-top:12px">
            <div v-for="(step, i) in runStepResults" :key="i" class="run-step" :class="step.status">
              <span class="step-name">{{ step.name || `步骤 ${i+1}` }}</span>
              <n-tag size="tiny" :bordered="false" :type="step.status==='completed'?'success':step.status==='failed'?'danger':step.status==='running'?'warning':'info'">{{ step.status }}</n-tag>
              <span v-if="step.error" class="step-error">{{ step.error }}</span>
            </div>
          </div>
        </div>

        <!-- 运行历史 -->
        <div v-if="showRunHistory" style="margin-top:32px">
          <div class="toolbar">
            <h3 style="color:#fff;font-size:16px">运行历史</h3>
            <el-button size="small" text @click="showRunHistory = false">关闭</el-button>
          </div>
          <div v-if="runHistoryLoading" class="loading-area"><el-icon class="loading-icon" :size="24"><Loading /></el-icon></div>
          <div v-else-if="runHistory.length === 0" class="empty-area"><p>暂无运行记录</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>状态</th><th>章节</th><th>开始时间</th><th>完成时间</th><th>步骤结果</th></tr></thead>
              <tbody>
                <tr v-for="run in runHistory" :key="run.id">
                  <td><n-tag size="tiny" :bordered="false" :type="run.status==='completed'?'success':run.status==='failed'?'danger':'warning'">{{ run.status }}</n-tag></td>
                  <td>{{ run.chapter?.title || '--' }}</td>
                  <td>{{ formatTime(run.startedAt) }}</td>
                  <td>{{ formatTime(run.completedAt) }}</td>
                  <td>{{ (run.stepResults || []).length }} 步</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>

    <!-- 创建工作流弹窗（含步骤构建器） -->
    <el-dialog v-model="showWorkflowDialog" :title="editingWorkflow ? '编辑工作流' : '创建工作流'" width="650px" destroy-on-close>
      <el-form ref="workflowFormRef" :model="workflowForm" label-width="80px">
        <el-form-item label="名称" required><el-input v-model="workflowForm.name" placeholder="工作流名称" maxlength="100" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="workflowForm.description" type="textarea" :rows="2" placeholder="工作流描述" /></el-form-item>
        <el-form-item label="类型"><el-select v-model="workflowForm.workflowType" style="width:100%"><el-option label="章节" value="chapter" /><el-option label="弧线" value="arc" /><el-option label="全本" value="novel" /></el-select></el-form-item>
        <el-form-item label="启用"><el-switch v-model="workflowForm.isActive" /></el-form-item>
        <el-form-item label="步骤">
          <div class="steps-builder">
            <div v-for="(step, i) in workflowForm.steps" :key="i" class="step-row" draggable="true" @dragstart="onDragStart(i)" @dragover.prevent @drop="onDrop(i)">
              <span class="step-drag-handle">⠿</span>
              <span class="step-order">{{ step.order }}</span>
              <el-input v-model="step.name" placeholder="步骤名称(英文标识)" size="small" style="width:150px" />
              <el-input v-model="step.label" placeholder="步骤标签" size="small" style="width:140px" />
              <el-input v-model="step.description" placeholder="描述" size="small" style="flex:1" />
              <el-button size="small" text type="danger" @click="workflowForm.steps.splice(i,1)">×</el-button>
            </div>
            <el-button size="small" type="primary" plain @click="addStep" style="margin-top:8px">+ 添加步骤</el-button>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showWorkflowDialog = false">取消</el-button>
        <el-button type="primary" :loading="workflowSaving" @click="handleSaveWorkflow">保存工作流</el-button>
      </template>
    </el-dialog>

    <!-- 预设模板选择弹窗 -->
    <el-dialog v-model="showPresetDialog" title="选择预设模板" width="550px" destroy-on-close>
      <div class="preset-list">
        <div v-for="preset in presets" :key="preset.name" class="preset-card" @click="createFromPreset(preset)">
          <h4>{{ preset.name }}</h4>
          <p>{{ preset.description }}</p>
          <div class="preset-steps">
            <n-tag v-for="step in preset.steps" :key="step.order" size="tiny" :bordered="false" type="info" style="margin-right:4px;margin-bottom:4px">{{ step.label }}</n-tag>
          </div>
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
import { plotWorkflowsApi } from '@/api/plot/workflow'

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
  const c = bgCanvas.value; if (!c) return
  W = c.width = window.innerWidth; H = c.height = window.innerHeight
  bgStars.length = 0
  for (let i = 0; i < 100; i++) bgStars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.5 + 0.3, alpha: Math.random() * 0.5 + 0.2, speed: Math.random() * 0.0003 + 0.0001, phase: Math.random() * Math.PI * 2 })
}
const drawBg = (t: number) => {
  const c = bgCanvas.value; if (!c) return
  const ctx = c.getContext('2d'); if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const cx = W / 2, cy = H / 2, pulse = 1 + 0.1 * Math.sin(t * 0.0005), glowR = Math.min(W, H) * 0.12 * pulse
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR)
  glow.addColorStop(0, 'rgba(6, 182, 212, 0.08)'); glow.addColorStop(0.5, 'rgba(6, 182, 212, 0.04)'); glow.addColorStop(1, 'transparent')
  ctx.beginPath(); ctx.arc(cx, cy, glowR, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill()
  bgStars.forEach(s => { const a = s.alpha * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase)); ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill() })
}
const animate = (t: number) => { drawBg(t); animFrame = requestAnimationFrame(animate) }

// 数据
interface WorkflowItem { id: string; name: string; description?: string; workflowType: string; steps: any[]; isActive: boolean; triggers?: any; config?: any; createdAt?: string; created_at?: string }
interface WorkflowRunItem { id: string; status: string; chapter?: any; startedAt?: string; completedAt?: string; stepResults?: any[]; errorMessage?: string }

const workflows = ref<WorkflowItem[]>([])
const loading = ref(true)

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}
const fetchWorkflows = async () => {
  loading.value = true
  try { const res: any = await plotWorkflowsApi.list(novelId.value); workflows.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载工作流失败') }
  finally { loading.value = false }
}

// 创建/编辑工作流
const showWorkflowDialog = ref(false)
const workflowSaving = ref(false)
const workflowFormRef = ref<any>(null)
const editingWorkflow = ref<WorkflowItem | null>(null)
const workflowForm = ref({ name: '', description: '', workflowType: 'chapter', isActive: true, steps: [] as any[] })
let dragIdx = -1

const addStep = () => {
  workflowForm.value.steps.push({ order: workflowForm.value.steps.length + 1, name: '', label: '', description: '', config: {} })
}
const onDragStart = (i: number) => { dragIdx = i }
const onDrop = (i: number) => {
  if (dragIdx === -1 || dragIdx === i) return
  const steps = workflowForm.value.steps
  const [item] = steps.splice(dragIdx, 1)
  steps.splice(i, 0, item)
  steps.forEach((s, idx) => s.order = idx + 1)
  dragIdx = -1
}

const openWorkflowDialog = (item?: WorkflowItem) => {
  editingWorkflow.value = item || null
  if (item) {
    workflowForm.value = {
      name: item.name, description: item.description || '', workflowType: item.workflowType,
      isActive: item.isActive, steps: (item.steps || []).map((s: any, i: number) => ({ order: s.order || i + 1, name: s.name, label: s.label || '', description: s.description || '', config: s.config || {} })),
    }
  } else {
    workflowForm.value = { name: '', description: '', workflowType: 'chapter', isActive: true, steps: [] }
  }
  showWorkflowDialog.value = true
}
const handleSaveWorkflow = async () => {
  if (!workflowForm.value.name) { ElMessage.warning('请输入工作流名称'); return }
  workflowSaving.value = true
  try {
    const data = { ...workflowForm.value }
    if (editingWorkflow.value) await plotWorkflowsApi.update(editingWorkflow.value.id, data)
    else await plotWorkflowsApi.create(novelId.value, data)
    ElMessage.success('工作流已保存')
    showWorkflowDialog.value = false
    await fetchWorkflows()
  } catch { ElMessage.error('保存失败') }
  finally { workflowSaving.value = false }
}

const handleDelete = (id: string) => {
  ElMessageBox.confirm('确定删除此工作流吗？', '删除确认', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    .then(async () => { try { await plotWorkflowsApi.delete(id); ElMessage.success('已删除'); await fetchWorkflows() } catch { ElMessage.error('删除失败') } }).catch(() => {})
}

// 运行工作流
const runningWorkflow = ref<WorkflowItem | null>(null)
const runProgress = ref(0)
const runStepResults = ref<any[]>([])

const runWorkflow = async (item: WorkflowItem) => {
  runningWorkflow.value = item
  runProgress.value = 0
  runStepResults.value = []
  try {
    const res: any = await plotWorkflowsApi.execute(item.id, {})
    const run = res?.data || res
    if (run.stepResults) {
      runStepResults.value = run.stepResults
      runProgress.value = 100
    }
    if (run.status === 'completed') ElMessage.success('工作流执行完成')
    else if (run.status === 'failed') ElMessage.error(`执行失败：${run.errorMessage || '未知错误'}`)
  } catch { ElMessage.error('执行工作流失败') }
  finally { runningWorkflow.value = null }
}

// 运行历史
const showRunHistory = ref(false)
const runHistory = ref<WorkflowRunItem[]>([])
const runHistoryLoading = ref(false)

const viewRuns = async (item: WorkflowItem) => {
  showRunHistory.value = true
  runHistoryLoading.value = true
  try {
    const res: any = await plotWorkflowsApi.getRuns(item.id)
    runHistory.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载运行历史失败') }
  finally { runHistoryLoading.value = false }
}

// 预设模板
const showPresetDialog = ref(false)
const presets = ref<any[]>([])
const createFromPreset = async (preset: any) => {
  try {
    const data = { ...preset, workflowType: 'chapter', isActive: true }
    await plotWorkflowsApi.create(novelId.value, data)
    ElMessage.success('从预设创建成功')
    showPresetDialog.value = false
    await fetchWorkflows()
  } catch { ElMessage.error('创建失败') }
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchWorkflows()
  // Load presets
  plotWorkflowsApi.getPresets('chapter').then((res: any) => { presets.value = Array.isArray(res) ? res : (res?.data || []) }).catch(() => {})
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.toolbar-actions { display: flex; gap: 8px; }

.steps-builder { width: 100%; }
.step-row { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; padding: 8px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid rgba(255,255,255,0.04); }
.step-drag-handle { cursor: grab; color: rgba(255,255,255,0.3); font-size: 16px; user-select: none; }
.step-order { color: rgba(6,182,212,0.6); font-size: 12px; min-width: 20px; text-align: center; }

.run-step { display: flex; align-items: center; gap: 12px; padding: 8px 12px; margin-bottom: 6px; background: rgba(255,255,255,0.03); border-radius: 6px; }
.run-step.completed { border-left: 3px solid #10b981; }
.run-step.failed { border-left: 3px solid #ef4444; }
.run-step.running { border-left: 3px solid #f59e0b; }
.step-name { font-size: 13px; color: rgba(255,255,255,0.6); flex: 1; }
.step-error { font-size: 12px; color: #ef4444; }

.preset-list { display: flex; flex-direction: column; gap: 12px; }
.preset-card { padding: 16px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 10px; cursor: pointer; transition: all 0.3s;
  &:hover { border-color: #06b6d4; background: rgba(6,182,212,0.05); }
  h4 { color: #fff; font-size: 14px; margin-bottom: 6px; }
  p { color: rgba(255,255,255,0.4); font-size: 12px; margin-bottom: 8px; }
}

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
::deep(.el-progress-bar__outer) { background: rgba(255,255,255,0.06); }
</style>
