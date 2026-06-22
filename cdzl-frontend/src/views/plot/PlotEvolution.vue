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
          <n-breadcrumb-item><span class="breadcrumb-current">世界线演化</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🌳 世界线演化</h2>

        <div class="toolbar">
          <span class="toolbar-title">演化分支列表（共 {{ branches.length }} 个）</span>
          <el-button type="primary" size="small" @click="openCreateBranchDialog()">
            <el-icon><Plus /></el-icon>创建分支
          </el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="branches.length === 0" class="empty-area">
          <div class="empty-icon">🌳</div>
          <p>暂无演化分支，点击上方按钮创建</p>
        </div>

        <!-- 分支树可视化 -->
        <div v-else class="branch-tree">
          <div v-for="branch in rootBranches" :key="branch.id" class="tree-root">
            <div class="branch-card" :class="{ active: branch.isActive }" @click="selectBranch(branch)">
              <div class="branch-header">
                <div>
                  <span class="branch-name">{{ branch.name }}</span>
                  <n-tag size="tiny" :bordered="false" :type="branch.branchType==='canon'?'success':'warning'">{{ branch.branchType || 'timeline' }}</n-tag>
                  <n-tag v-if="branch.isActive" size="tiny" :bordered="false" type="primary">活跃</n-tag>
                </div>
                <div class="branch-actions">
                  <el-button size="small" text type="primary" @click.stop="openCreateBranchDialog(branch)">分叉</el-button>
                  <el-button v-if="!branch.isActive" size="small" text type="success" @click.stop="activateBranch(branch.id)">激活</el-button>
                  <el-button size="small" text type="danger" @click.stop="handleDelete(branch.id)">删除</el-button>
                </div>
              </div>
              <p class="branch-desc">{{ branch.description || '暂无描述' }}</p>
              <div v-if="branch.divergencePoint" class="branch-divergence">
                <span>分歧点：{{ branch.divergencePoint }}</span>
              </div>
              <div class="branch-meta">
                <span>{{ formatTime(branch.createdAt || branch.created_at) }}</span>
                <span>节点数：{{ branchNodes[branch.id]?.length || 0 }}</span>
              </div>
            </div>
            <!-- 子分支缩进 -->
            <div v-if="childBranches(branch.id).length" class="tree-children">
              <div v-for="child in childBranches(branch.id)" :key="child.id" class="tree-child">
                <div class="tree-connector"></div>
                <div class="branch-card child-card" :class="{ active: child.isActive }" @click="selectBranch(child)">
                  <div class="branch-header">
                    <div>
                      <span class="branch-name">{{ child.name }}</span>
                      <n-tag size="tiny" :bordered="false" :type="child.branchType==='canon'?'success':'warning'">{{ child.branchType || 'timeline' }}</n-tag>
                      <n-tag v-if="child.isActive" size="tiny" :bordered="false" type="primary">活跃</n-tag>
                    </div>
                    <div class="branch-actions">
                      <el-button v-if="!child.isActive" size="small" text type="success" @click.stop="activateBranch(child.id)">激活</el-button>
                      <el-button size="small" text type="danger" @click.stop="handleDelete(child.id)">删除</el-button>
                    </div>
                  </div>
                  <p class="branch-desc">{{ child.description || '暂无描述' }}</p>
                  <div class="branch-meta">
                    <span>{{ formatTime(child.createdAt || child.created_at) }}</span>
                    <span>节点数：{{ branchNodes[child.id]?.length || 0 }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 选中分支的节点时间线 -->
        <div v-if="selectedBranch" style="margin-top:32px">
          <div class="toolbar">
            <h3 class="section-title" style="color:#fff;font-size:16px">分支「{{ selectedBranch.name }}」的演化节点</h3>
            <el-button size="small" type="primary" @click="openNodeDialog()">
              <el-icon><Plus /></el-icon>添加节点
            </el-button>
          </div>
          <div v-if="nodesLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="currentNodes.length === 0" class="empty-area">
            <div class="empty-icon">📍</div>
            <p>暂无演化节点</p>
          </div>
          <el-timeline v-else>
            <el-timeline-item v-for="node in currentNodes" :key="node.id" :timestamp="formatTime(node.createdAt)" placement="top" :color="nodeColor(node.nodeType)">
              <div class="node-card">
                <div class="node-header">
                  <span class="node-title">{{ node.title }}</span>
                  <n-tag size="tiny" :bordered="false" :type="node.nodeType==='event'?'info':node.nodeType==='decision'?'warning':'success'">{{ node.nodeType || 'event' }}</n-tag>
                </div>
                <p class="node-desc">{{ node.description || '暂无描述' }}</p>
                <div v-if="node.changes && Object.keys(node.changes).length" class="node-changes">
                  <span v-for="(v,k) in node.changes" :key="k" class="change-tag">{{ k }}: {{ v }}</span>
                </div>
              </div>
            </el-timeline-item>
          </el-timeline>
        </div>
      </main>
    </div>

    <!-- 创建/分叉分支弹窗 -->
    <el-dialog v-model="showBranchDialog" :title="parentBranch ? '分叉新分支' : '创建演化分支'" width="500px" destroy-on-close>
      <el-form ref="branchFormRef" :model="branchForm" label-width="80px">
        <el-form-item label="名称" required><el-input v-model="branchForm.name" placeholder="分支名称" maxlength="100" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="branchForm.description" type="textarea" :rows="3" placeholder="分支描述" /></el-form-item>
        <el-form-item label="类型"><el-select v-model="branchForm.branchType" style="width:100%"><el-option label="主线" value="canon" /><el-option label="时间线" value="timeline" /><el-option label="平行" value="parallel" /><el-option label="假设" value="whatif" /></el-select></el-form-item>
        <el-form-item v-if="parentBranch" label="分歧点"><el-input v-model="branchForm.divergencePoint" placeholder="描述分歧点" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showBranchDialog = false">取消</el-button>
        <el-button type="primary" :loading="branchSaving" @click="handleSaveBranch">
          {{ parentBranch ? '创建分叉' : '创建分支' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 添加节点弹窗 -->
    <el-dialog v-model="showNodeDialog" title="添加演化节点" width="500px" destroy-on-close>
      <el-form ref="nodeFormRef" :model="nodeForm" label-width="80px">
        <el-form-item label="标题" required><el-input v-model="nodeForm.title" placeholder="节点标题" maxlength="100" /></el-form-item>
        <el-form-item label="类型"><el-select v-model="nodeForm.nodeType" style="width:100%"><el-option label="事件" value="event" /><el-option label="决策" value="decision" /><el-option label="转变" value="transformation" /></el-select></el-form-item>
        <el-form-item label="描述"><el-input v-model="nodeForm.description" type="textarea" :rows="3" placeholder="节点描述" /></el-form-item>
        <el-form-item label="变更">
          <div v-for="(item, i) in nodeChangesList" :key="i" class="change-input-row">
            <el-input v-model="item.key" placeholder="字段" size="small" style="width:120px" />
            <el-input v-model="item.value" placeholder="值" size="small" style="flex:1;margin-left:8px" />
            <el-button size="small" text type="danger" @click="nodeChangesList.splice(i,1)">×</el-button>
          </div>
          <el-button size="small" text type="primary" @click="nodeChangesList.push({key:'',value:''})" style="margin-top:4px">+ 添加变更</el-button>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showNodeDialog = false">取消</el-button>
        <el-button type="primary" :loading="nodeSaving" @click="handleSaveNode">添加节点</el-button>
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
import { plotNovelsApi } from '@/api/plot'
import { plotEvolutionsApi } from '@/api/plot/evolution'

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
interface Branch { id: string; name: string; description?: string; branchType: string; parentBranchId?: string; isActive: boolean; divergencePoint?: string; createdAt?: string; created_at?: string }
interface EvolutionNode { id: string; title: string; nodeType: string; description?: string; changes?: any; orderIndex: number; createdAt?: string }

const branches = ref<Branch[]>([])
const loading = ref(true)
const branchNodes = ref<Record<string, EvolutionNode[]>>({})
const selectedBranch = ref<Branch | null>(null)
const nodesLoading = ref(false)
const currentNodes = ref<EvolutionNode[]>([])

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}

const rootBranches = computed(() => branches.value.filter(b => !b.parentBranchId))
const childBranches = (parentId: string) => branches.value.filter(b => b.parentBranchId === parentId)
const nodeColor = (t: string) => t === 'event' ? '#06b6d4' : t === 'decision' ? '#f59e0b' : '#10b981'

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}
const fetchBranches = async () => {
  loading.value = true
  try { const res: any = await plotEvolutionsApi.list(novelId.value); branches.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载分支失败') }
  finally { loading.value = false }
}

const selectBranch = async (branch: Branch) => {
  selectedBranch.value = branch
  nodesLoading.value = true
  currentNodes.value = []
  try {
    if (branchNodes.value[branch.id]) { currentNodes.value = branchNodes.value[branch.id]; return }
    const res: any = await plotEvolutionsApi.listNodes(branch.id)
    const nodes = Array.isArray(res) ? res : (res?.data || [])
    nodes.sort((a: any, b: any) => (a.orderIndex || 0) - (b.orderIndex || 0))
    branchNodes.value[branch.id] = nodes
    currentNodes.value = nodes
  } catch { ElMessage.error('加载节点失败') }
  finally { nodesLoading.value = false }
}

// 创建/分叉分支
const showBranchDialog = ref(false)
const branchSaving = ref(false)
const branchFormRef = ref<any>(null)
const parentBranch = ref<Branch | null>(null)
const branchForm = ref({ name: '', description: '', branchType: 'canon', divergencePoint: '' })

const openCreateBranchDialog = (parent?: Branch) => {
  parentBranch.value = parent || null
  branchForm.value = { name: '', description: '', branchType: 'canon', divergencePoint: '' }
  showBranchDialog.value = true
}
const handleSaveBranch = async () => {
  if (!branchForm.value.name) { ElMessage.warning('请输入分支名称'); return }
  branchSaving.value = true
  try {
    const data: any = { novelId: novelId.value, ...branchForm.value }
    if (parentBranch.value) {
      data.parentBranchId = parentBranch.value.id
      await plotEvolutionsApi.forkBranch(parentBranch.value.id, data)
    } else {
      await plotEvolutionsApi.create(data)
    }
    ElMessage.success('分支创建成功')
    showBranchDialog.value = false
    await fetchBranches()
  } catch { ElMessage.error('创建分支失败') }
  finally { branchSaving.value = false }
}

const activateBranch = async (id: string) => {
  try {
    await plotEvolutionsApi.activateBranch(id)
    ElMessage.success('分支已激活')
    await fetchBranches()
  } catch { ElMessage.error('激活失败') }
}

const handleDelete = (id: string) => {
  ElMessageBox.confirm('确定删除此分支吗？', '删除确认', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    .then(async () => { try { await plotEvolutionsApi.delete(id); ElMessage.success('分支已删除'); selectedBranch.value = null; await fetchBranches() } catch { ElMessage.error('删除失败') } }).catch(() => {})
}

// 添加节点
const showNodeDialog = ref(false)
const nodeSaving = ref(false)
const nodeFormRef = ref<any>(null)
const nodeForm = ref({ title: '', nodeType: 'event', description: '' })
const nodeChangesList = ref<{key:string,value:string}[]>([])

const openNodeDialog = () => {
  nodeForm.value = { title: '', nodeType: 'event', description: '' }
  nodeChangesList.value = []
  showNodeDialog.value = true
}
const handleSaveNode = async () => {
  if (!nodeForm.value.title) { ElMessage.warning('请输入节点标题'); return }
  if (!selectedBranch.value) return
  nodeSaving.value = true
  const changes: any = {}
  nodeChangesList.value.forEach(c => { if (c.key) changes[c.key] = c.value })
  try {
    await plotEvolutionsApi.addNode(selectedBranch.value.id, {
      novelId: novelId.value, title: nodeForm.value.title,
      nodeType: nodeForm.value.nodeType, description: nodeForm.value.description || undefined,
      changes: Object.keys(changes).length ? changes : undefined,
      orderIndex: currentNodes.value.length,
    })
    ElMessage.success('节点添加成功')
    showNodeDialog.value = false
    await selectBranch(selectedBranch.value)
  } catch { ElMessage.error('添加节点失败') }
  finally { nodeSaving.value = false }
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchBranches()
})
onUnmounted(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', initBg)
})
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.branch-tree { display: flex; flex-direction: column; gap: 16px; }
.tree-root { }
.tree-children { margin-left: 40px; border-left: 2px solid rgba(6,182,212,0.2); padding-left: 20px; }
.tree-child { position: relative; margin-bottom: 12px; }
.tree-connector { position: absolute; left: -22px; top: 50%; width: 20px; height: 2px; background: rgba(6,182,212,0.2); }

.branch-card {
  background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 16px 20px;
  cursor: pointer; transition: all 0.3s;
  &:hover { border-color: rgba(6,182,212,0.3); background: rgba(255,255,255,0.06); }
  &.active { border-color: #06b6d4; box-shadow: 0 0 16px rgba(6,182,212,0.1); }
}
.child-card { margin-bottom: 0; }
.branch-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 8px; }
.branch-name { font-size: 15px; font-weight: 500; color: #fff; margin-right: 8px; }
.branch-actions { display: flex; gap: 4px; }
.branch-desc { font-size: 13px; color: rgba(255,255,255,0.45); margin-bottom: 8px; }
.branch-divergence { font-size: 12px; color: rgba(6,182,212,0.6); margin-bottom: 8px; }
.branch-meta { display: flex; gap: 16px; font-size: 12px; color: rgba(255,255,255,0.3); }

.node-card { padding: 12px 16px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid rgba(255,255,255,0.04); }
.node-header { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.node-title { font-size: 14px; color: rgba(255,255,255,0.8); font-weight: 500; }
.node-desc { font-size: 12px; color: rgba(255,255,255,0.45); margin-bottom: 6px; }
.node-changes { display: flex; flex-wrap: wrap; gap: 4px; }
.change-tag { font-size: 11px; background: rgba(6,182,212,0.1); color: rgba(6,182,212,0.7); padding: 2px 8px; border-radius: 4px; }

.change-input-row { display: flex; align-items: center; margin-bottom: 6px; }

.section-title { font-size: 18px; font-weight: 500; color: #fff; letter-spacing: 1px; }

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
::deep(.el-timeline-item__timestamp) { color: rgba(255,255,255,0.35) !important; font-size: 12px; }
::deep(.el-timeline-item__node) { background: #06b6d4; }
</style>
