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
          <n-breadcrumb-item @click="goToList">
            <span class="breadcrumb-link">墨枢</span>
          </n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack">
            <span class="breadcrumb-link">{{ novelTitle }}</span>
          </n-breadcrumb-item>
          <n-breadcrumb-item>
            <span class="breadcrumb-current">检查点管理</span>
          </n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">💾 检查点管理</h2>

        <div class="toolbar">
          <span class="toolbar-title">检查点列表（共 {{ checkpoints.length }} 个）</span>
          <div class="toolbar-actions">
            <el-button size="small" @click="autoCreate" :loading="autoCreating" type="warning" plain>
              ⏱ 自动创建
            </el-button>
            <el-button type="primary" size="small" @click="openCreateDialog()">
              <el-icon><Plus /></el-icon>创建检查点
            </el-button>
          </div>
        </div>

        <div v-if="loading" class="loading-area">
          <el-icon class="loading-icon" :size="28"><Loading /></el-icon>
        </div>
        <div v-else-if="checkpoints.length === 0" class="empty-area">
          <div class="empty-icon">💾</div>
          <p>暂无检查点，点击上方按钮创建</p>
        </div>
        <div v-else class="data-table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>章节序号</th>
                <th>字数</th>
                <th>标签</th>
                <th>创建时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="item in checkpoints" :key="item.id">
                <tr @click="toggleExpand(item.id)" style="cursor:pointer">
                  <td class="td-name">{{ item.name }}</td>
                  <td>{{ item.chapterIndex || 0 }}</td>
                  <td>{{ formatWordCount(item.wordCount) }}</td>
                  <td>
                    <n-tag v-for="tag in (item.tags || [])" :key="tag" size="tiny" :bordered="false" type="info" style="margin-right:4px">
                      {{ tag }}
                    </n-tag>
                  </td>
                  <td>{{ formatTime(item.createdAt || item.created_at) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="warning" @click.stop="confirmRestore(item)">恢复</el-button>
                    <el-button size="small" text type="danger" @click.stop="handleDelete(item.id)">删除</el-button>
                  </td>
                </tr>
                <!-- 快照展开行 -->
                <tr v-if="expandedId === item.id" class="snapshot-row">
                  <td :colspan="6">
                    <div class="snapshot-panel">
                      <div class="snapshot-toolbar">
                        <span class="snapshot-title">快照列表</span>
                        <el-button size="small" text type="primary" @click.stop="openSnapshotDialog(item.id)">+ 创建快照</el-button>
                      </div>
                      <div v-if="snapshots[item.id]?.loading" class="loading-area" style="min-height:60px">
                        <el-icon class="loading-icon" :size="20"><Loading /></el-icon>
                      </div>
                      <div v-else-if="!snapshots[item.id]?.list?.length" style="color:rgba(255,255,255,0.3);padding:16px">
                        暂无快照
                      </div>
                      <div v-else class="snapshot-list">
                        <div v-for="snap in snapshots[item.id]?.list" :key="snap.id" class="snapshot-item">
                          <div class="snap-info">
                            <n-tag size="tiny" :bordered="false" type="success">{{ snap.snapshotType || 'manual' }}</n-tag>
                            <span>{{ snap.summary || '无摘要' }}</span>
                            <span class="snap-time">{{ formatTime(snap.createdAt || snap.created_at) }}</span>
                          </div>
                          <div class="snap-compare">
                            <el-checkbox
                              v-model="compareSelection.from"
                              :label="snap.id"
                              :true-label="snap.id"
                              size="small"
                              @change="onCompareSelect(snap, 'from')"
                            >对比A</el-checkbox>
                            <el-checkbox
                              v-model="compareSelection.to"
                              :label="snap.id"
                              :true-label="snap.id"
                              size="small"
                              @change="onCompareSelect(snap, 'to')"
                            >对比B</el-checkbox>
                          </div>
                        </div>
                      </div>
                      <div v-if="snapshots[item.id]?.list?.length >= 2" style="margin-top:12px">
                        <el-button
                          size="small" type="primary" plain
                          :disabled="!compareSelection.from || !compareSelection.to"
                          @click.stop="compareSnapshots(item.id)"
                        >比较选中快照</el-button>
                      </div>
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <!-- Diff 弹窗 -->
        <el-dialog v-model="showDiffDialog" title="快照差异对比" width="800px" destroy-on-close>
          <div v-if="diffLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="diffResult" class="diff-container">
            <div class="diff-section" v-for="(section, key) in diffResult" :key="key">
              <h4 class="diff-section-title">{{ key }}</h4>
              <pre class="diff-content">{{ section }}</pre>
            </div>
          </div>
          <div v-else class="empty-area">暂无差异数据</div>
        </el-dialog>
      </main>
    </div>

    <!-- 创建检查点弹窗 -->
    <el-dialog v-model="showCreateDialog" title="创建检查点" width="480px" destroy-on-close>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="80px" @submit.prevent="handleCreate">
        <el-form-item label="名称" prop="name">
          <el-input v-model="form.name" placeholder="检查点名称" maxlength="100" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="3" placeholder="可选描述" maxlength="500" />
        </el-form-item>
        <el-form-item label="标签">
          <el-input v-model="tagInput" placeholder="输入标签后回车" @keyup.enter="addTag">
            <template #suffix>
              <span style="color:rgba(255,255,255,0.3);font-size:12px">回车添加</span>
            </template>
          </el-input>
          <div v-if="form.tags.length" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">
            <n-tag v-for="(t,i) in form.tags" :key="i" size="small" :bordered="false" type="info" closable @close="removeTag(i)">{{ t }}</n-tag>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCreateDialog = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="handleCreate">确定创建</el-button>
      </template>
    </el-dialog>

    <!-- 创建快照弹窗 -->
    <el-dialog v-model="showSnapshotDialog" title="创建快照" width="480px" destroy-on-close>
      <el-form ref="snapFormRef" :model="snapForm" label-width="80px">
        <el-form-item label="类型">
          <el-select v-model="snapForm.snapshotType" style="width:100%">
            <el-option label="手动" value="manual" />
            <el-option label="自动" value="auto" />
            <el-option label="里程碑" value="milestone" />
          </el-select>
        </el-form-item>
        <el-form-item label="摘要">
          <el-input v-model="snapForm.summary" type="textarea" :rows="3" placeholder="快照摘要" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showSnapshotDialog = false">取消</el-button>
        <el-button type="primary" :loading="snapshotCreating" @click="handleCreateSnapshot">确定创建</el-button>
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
import { plotCheckpointsApi, plotSnapshotsApi } from '@/api/plot/checkpoint'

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
  const ctx = c.getContext('2d'); if (!ctx) return
  bgStars.length = 0
  for (let i = 0; i < 100; i++) {
    bgStars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.5 + 0.3, alpha: Math.random() * 0.5 + 0.2, speed: Math.random() * 0.0003 + 0.0001, phase: Math.random() * Math.PI * 2 })
  }
}
const drawBg = (t: number) => {
  const c = bgCanvas.value; if (!c) return
  const ctx = c.getContext('2d'); if (!ctx) return
  ctx.clearRect(0, 0, W, H)
  const cx = W / 2, cy = H / 2
  const pulse = 1 + 0.1 * Math.sin(t * 0.0005)
  const glowR = Math.min(W, H) * 0.12 * pulse
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR)
  glow.addColorStop(0, 'rgba(6, 182, 212, 0.08)')
  glow.addColorStop(0.5, 'rgba(6, 182, 212, 0.04)')
  glow.addColorStop(1, 'transparent')
  ctx.beginPath(); ctx.arc(cx, cy, glowR, 0, Math.PI * 2); ctx.fillStyle = glow; ctx.fill()
  bgStars.forEach(s => {
    const a = s.alpha * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase))
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill()
  })
}
const animate = (t: number) => { drawBg(t); animFrame = requestAnimationFrame(animate) }
const handleResize = () => initBg()

// 数据
interface Checkpoint { id: string; name: string; description?: string; chapterIndex: number; wordCount: number; tags: string[]; createdAt?: string; created_at?: string }
interface Snapshot { id: string; snapshotType: string; summary?: string; createdAt?: string; created_at?: string }
const checkpoints = ref<Checkpoint[]>([])
const loading = ref(true)
const expandedId = ref<string | null>(null)
const snapshots = ref<Record<string, { loading: boolean; list: Snapshot[] }>>({})

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}
const formatWordCount = (c?: number) => {
  if (!c && c !== 0) return '--'
  return c >= 10000 ? `${(c/10000).toFixed(1)}万字` : `${c}字`
}

const fetchNovel = async () => {
  try {
    const res: any = await plotNovelsApi.get(novelId.value)
    novelTitle.value = res?.title || res?.data?.title || ''
  } catch { /* ignore */ }
}

const fetchCheckpoints = async () => {
  loading.value = true
  try {
    const res: any = await plotCheckpointsApi.list(novelId.value)
    checkpoints.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载检查点失败') }
  finally { loading.value = false }
}

const toggleExpand = async (id: string) => {
  if (expandedId.value === id) { expandedId.value = null; return }
  expandedId.value = id
  if (!snapshots.value[id]) {
    snapshots.value[id] = { loading: true, list: [] }
    try {
      const res: any = await plotSnapshotsApi.list(id)
      snapshots.value[id].list = Array.isArray(res) ? res : (res?.data || [])
    } catch { ElMessage.error('加载快照失败') }
    finally { snapshots.value[id].loading = false }
  }
}

// 创建检查点
const showCreateDialog = ref(false)
const creating = ref(false)
const formRef = ref<any>(null)
const form = ref({ name: '', description: '', tags: [] as string[] })
const tagInput = ref('')
const rules = { name: [{ required: true, message: '请输入检查点名称', trigger: 'blur' }] }

const addTag = () => {
  const t = tagInput.value.trim()
  if (t && !form.value.tags.includes(t)) form.value.tags.push(t)
  tagInput.value = ''
}
const removeTag = (i: number) => form.value.tags.splice(i, 1)

const openCreateDialog = () => { form.value = { name: '', description: '', tags: [] }; tagInput.value = ''; showCreateDialog.value = true }
const handleCreate = async () => {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  creating.value = true
  try {
    await plotCheckpointsApi.create({ novelId: novelId.value, name: form.value.name, description: form.value.description || undefined, tags: form.value.tags.length ? form.value.tags : undefined })
    ElMessage.success('检查点创建成功')
    showCreateDialog.value = false
    await fetchCheckpoints()
  } catch { ElMessage.error('创建检查点失败') }
  finally { creating.value = false }
}

// 自动创建
const autoCreating = ref(false)
const autoCreate = async () => {
  autoCreating.value = true
  try {
    await plotCheckpointsApi.autoCreate(novelId.value, '自动检查点')
    ElMessage.success('自动检查点创建成功')
    await fetchCheckpoints()
  } catch { ElMessage.error('自动创建失败') }
  finally { autoCreating.value = false }
}

// 恢复
const confirmRestore = (cp: Checkpoint) => {
  ElMessageBox.confirm(`确定要从检查点「${cp.name}」恢复吗？当前未保存的修改可能会丢失。`, '恢复确认', { confirmButtonText: '确定恢复', cancelButtonText: '取消', type: 'warning' })
    .then(async () => {
      try {
        await plotCheckpointsApi.restore(cp.id)
        ElMessage.success('已从检查点恢复')
      } catch { ElMessage.error('恢复失败') }
    }).catch(() => {})
}

// 删除
const handleDelete = (id: string) => {
  ElMessageBox.confirm('确定删除此检查点吗？相关快照也会被删除。', '删除确认', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    .then(async () => {
      try {
        await plotCheckpointsApi.delete(id)
        ElMessage.success('检查点已删除')
        await fetchCheckpoints()
      } catch { ElMessage.error('删除失败') }
    }).catch(() => {})
}

// 快照创建
const showSnapshotDialog = ref(false)
const snapshotCreating = ref(false)
const snapFormRef = ref<any>(null)
const snapForm = ref({ snapshotType: 'manual', summary: '' })
const currentSnapshotCheckpointId = ref('')

const openSnapshotDialog = (checkpointId: string) => {
  currentSnapshotCheckpointId.value = checkpointId
  snapForm.value = { snapshotType: 'manual', summary: '' }
  showSnapshotDialog.value = true
}
const handleCreateSnapshot = async () => {
  snapshotCreating.value = true
  try {
    await plotSnapshotsApi.create(currentSnapshotCheckpointId.value, {
      novelId: novelId.value,
      snapshotType: snapForm.value.snapshotType,
      summary: snapForm.value.summary || undefined,
    })
    ElMessage.success('快照创建成功')
    showSnapshotDialog.value = false
    // 刷新快照列表
    const cpId = currentSnapshotCheckpointId.value
    if (expandedId.value === cpId) await toggleExpand(cpId); await toggleExpand(cpId)
  } catch { ElMessage.error('创建快照失败') }
  finally { snapshotCreating.value = false }
}

// 快照对比
const compareSelection = ref({ from: '', to: '' })
const selectedSnapshots = ref<Record<string, Snapshot>>({})
const showDiffDialog = ref(false)
const diffLoading = ref(false)
const diffResult = ref<any>(null)

const onCompareSelect = (snap: Snapshot, pos: 'from' | 'to') => {
  if (compareSelection.value[pos]) selectedSnapshots.value[pos] = snap
  else delete selectedSnapshots.value[pos]
}
const compareSnapshots = async (checkpointId: string) => {
  const fromId = compareSelection.value.from, toId = compareSelection.value.to
  if (!fromId || !toId) return
  diffLoading.value = true; showDiffDialog.value = true; diffResult.value = null
  try {
    const res: any = await plotSnapshotsApi.compare(checkpointId, fromId, toId)
    diffResult.value = res?.data || res
  } catch { ElMessage.error('对比失败') }
  finally { diffLoading.value = false }
}

// 导航
const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', handleResize)
  fetchNovel(); fetchCheckpoints()
})
onUnmounted(() => {
  if (animFrame) cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', handleResize)
})
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.toolbar-actions { display: flex; gap: 8px; }

.snapshot-row td { padding: 0 !important; background: rgba(6,182,212,0.03); }
.snapshot-panel { padding: 16px 24px; }
.snapshot-toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.snapshot-title { font-size: 14px; color: rgba(255,255,255,0.6); }
.snapshot-list { display: flex; flex-direction: column; gap: 8px; }
.snapshot-item { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid rgba(255,255,255,0.04); }
.snap-info { display: flex; align-items: center; gap: 12px; font-size: 13px; color: rgba(255,255,255,0.5); }
.snap-time { color: rgba(255,255,255,0.3); font-size: 12px; }
.snap-compare { display: flex; gap: 16px; }

.diff-container { max-height: 60vh; overflow-y: auto; }
.diff-section { margin-bottom: 16px; }
.diff-section-title { color: #06b6d4; font-size: 14px; margin-bottom: 8px; font-weight: 500; }
.diff-content { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; padding: 12px; color: rgba(255,255,255,0.7); font-size: 12px; white-space: pre-wrap; word-break: break-all; max-height: 200px; overflow-y: auto; }

::deep(.el-dialog) {
  --el-dialog-bg-color: #12122a; --el-dialog-border-radius: 16px;
  .el-dialog__header { border-bottom: 1px solid rgba(255,255,255,0.06); padding: 20px 24px; .el-dialog__title { color:#fff; font-size:18px; font-weight:500; } }
  .el-dialog__body { padding: 24px; }
  .el-dialog__footer { border-top: 1px solid rgba(255,255,255,0.06); padding: 16px 24px; }
}
::deep(.el-form-item__label) { color: rgba(255,255,255,0.6); }
::deep(.el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow:none; &:hover { border-color: rgba(6,182,212,0.3); } &.is-focus { border-color:#06b6d4; box-shadow:0 0 0 1px rgba(6,182,212,0.25); } }
::deep(.el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-textarea__inner) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); color: rgba(255,255,255,0.85); &:hover { border-color: rgba(6,182,212,0.3); } &:focus { border-color:#06b6d4; } }
::deep(.el-select .el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); }
::deep(.el-checkbox__label) { color: rgba(255,255,255,0.6) !important; font-size: 12px; }
</style>
