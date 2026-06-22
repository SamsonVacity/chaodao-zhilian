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
          <n-breadcrumb-item><span class="breadcrumb-current">长期记忆</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🧠 长期记忆</h2>

        <!-- 搜索和筛选 -->
        <div class="memory-toolbar">
          <div class="search-row">
            <el-input v-model="searchQuery" placeholder="语义搜索记忆..." clearable style="flex:1;max-width:400px" @keyup.enter="handleSearch">
              <template #prefix><el-icon><Search /></el-icon></template>
            </el-input>
            <el-button type="primary" @click="handleSearch" :loading="searching">搜索</el-button>
          </div>
          <div class="filter-row">
            <el-select v-model="filters.importance" placeholder="重要度筛选" clearable style="width:140px">
              <el-option v-for="i in 10" :key="i" :label="`${i} 星`" :value="i" />
            </el-select>
            <el-select v-model="filters.type" placeholder="记忆类型" clearable style="width:140px">
              <el-option label="角色" value="character" />
              <el-option label="事件" value="event" />
              <el-option label="地点" value="location" />
              <el-option label="知识" value="knowledge" />
              <el-option label="情感" value="emotion" />
            </el-select>
            <el-button size="small" type="warning" plain @click="recallMemories">🧠 召回相关记忆</el-button>
          </div>
        </div>

        <div class="toolbar">
          <span class="toolbar-title">记忆列表（共 {{ filteredMemories.length }} 条）</span>
          <el-button type="primary" size="small" @click="openMemoryDialog()">
            <el-icon><Plus /></el-icon>添加记忆
          </el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="filteredMemories.length === 0" class="empty-area">
          <div class="empty-icon">🧠</div>
          <p>暂无记忆记录</p>
        </div>
        <div v-else class="memory-grid">
          <div v-for="mem in filteredMemories" :key="mem.id" class="memory-card" @click="showDetail(mem)">
            <div class="mem-header">
              <h4 class="mem-title">{{ mem.title }}</h4>
              <el-rate v-model="mem.importance" disabled size="small" :max="10" show-score style="--el-rate-fill-color:#f59e0b" />
            </div>
            <p class="mem-content">{{ truncate(mem.content, 100) }}</p>
            <div class="mem-meta">
              <n-tag size="tiny" :bordered="false" type="info">{{ mem.type || 'general' }}</n-tag>
              <span>{{ formatTime(mem.createdAt || mem.created_at) }}</span>
            </div>
          </div>
        </div>

        <!-- 记忆详情 -->
        <el-dialog v-model="showDetailDialog" :title="detailMemory?.title || '记忆详情'" width="550px" destroy-on-close>
          <div v-if="detailMemory" class="detail-content">
            <div class="detail-meta">
              <n-tag size="tiny" :bordered="false" type="info">{{ detailMemory.type || 'general' }}</n-tag>
              <el-rate v-model="detailMemory.importance" disabled size="small" :max="10" show-score />
              <span class="mem-time">{{ formatTime(detailMemory.createdAt || detailMemory.created_at) }}</span>
            </div>
            <div class="detail-body">
              <p>{{ detailMemory.content }}</p>
            </div>
            <div v-if="detailMemory.metadata && Object.keys(detailMemory.metadata).length" class="detail-metadata">
              <h5>元数据</h5>
              <pre>{{ JSON.stringify(detailMemory.metadata, null, 2) }}</pre>
            </div>
          </div>
        </el-dialog>

        <!-- 添加/编辑记忆弹窗 -->
        <el-dialog v-model="showMemoryDialog" :title="editingMemory ? '编辑记忆' : '添加记忆'" width="550px" destroy-on-close>
          <el-form ref="memFormRef" :model="memForm" label-width="80px">
            <el-form-item label="标题" required><el-input v-model="memForm.title" placeholder="记忆标题" maxlength="200" /></el-form-item>
            <el-form-item label="类型"><el-select v-model="memForm.type" style="width:100%"><el-option label="角色" value="character" /><el-option label="事件" value="event" /><el-option label="地点" value="location" /><el-option label="知识" value="knowledge" /><el-option label="情感" value="emotion" /></el-select></el-form-item>
            <el-form-item label="内容"><el-input v-model="memForm.content" type="textarea" :rows="5" placeholder="记忆内容" /></el-form-item>
            <el-form-item label="重要度">
              <el-rate v-model="memForm.importance" :max="10" show-score style="--el-rate-fill-color:#f59e0b" />
            </el-form-item>
          </el-form>
          <template #footer>
            <el-button @click="showMemoryDialog = false">取消</el-button>
            <el-button type="primary" :loading="memSaving" @click="handleSaveMemory">保存记忆</el-button>
          </template>
        </el-dialog>

        <!-- 召回结果 -->
        <el-dialog v-model="showRecallDialog" title="召回的相关记忆" width="650px" destroy-on-close>
          <div v-if="recallLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="recalledMemories.length === 0" class="empty-area"><p>未找到相关记忆</p></div>
          <div v-else class="recall-list">
            <div v-for="mem in recalledMemories" :key="mem.id" class="recall-item">
              <div class="recall-header">
                <span class="recall-title">{{ mem.title }}</span>
                <el-rate v-model="mem.importance" disabled size="small" :max="10" />
              </div>
              <p>{{ truncate(mem.content, 150) }}</p>
            </div>
          </div>
        </el-dialog>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Plus, Search } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'
import { plotMemoriesApi } from '@/api/plot/memory'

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

// 数据
interface MemoryItem { id: string; title: string; content: string; type?: string; importance: number; metadata?: any; createdAt?: string; created_at?: string }
const memories = ref<MemoryItem[]>([])
const loading = ref(true)
const searchQuery = ref('')
const searching = ref(false)
const filters = ref({ importance: null as number | null, type: '' })

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}
const truncate = (text: string, len: number) => text?.length > len ? text.slice(0, len) + '...' : (text || '')

const filteredMemories = computed(() => {
  let list = memories.value
  if (filters.value.importance) list = list.filter(m => m.importance >= filters.value.importance!)
  if (filters.value.type) list = list.filter(m => m.type === filters.value.type)
  return list
})

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}
const fetchMemories = async () => {
  loading.value = true
  try { const res: any = await plotMemoriesApi.list(novelId.value); memories.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载记忆失败') }
  finally { loading.value = false }
}

// 搜索
const handleSearch = async () => {
  if (!searchQuery.value.trim()) return
  searching.value = true
  try {
    const res: any = await plotMemoriesApi.search(novelId.value, searchQuery.value.trim())
    const results = Array.isArray(res) ? res : (res?.data || [])
    memories.value = results
    ElMessage.success(`找到 ${results.length} 条相关记忆`)
  } catch { ElMessage.error('搜索失败') }
  finally { searching.value = false }
}

// 详情
const showDetailDialog = ref(false)
const detailMemory = ref<MemoryItem | null>(null)
const showDetail = (mem: MemoryItem) => { detailMemory.value = mem; showDetailDialog.value = true }

// 添加/编辑
const showMemoryDialog = ref(false)
const memSaving = ref(false)
const memFormRef = ref<any>(null)
const editingMemory = ref<MemoryItem | null>(null)
const memForm = ref({ title: '', type: 'character', content: '', importance: 5 })

const openMemoryDialog = (mem?: MemoryItem) => {
  editingMemory.value = mem || null
  if (mem) memForm.value = { title: mem.title, type: mem.type || 'character', content: mem.content, importance: mem.importance }
  else memForm.value = { title: '', type: 'character', content: '', importance: 5 }
  showMemoryDialog.value = true
}
const handleSaveMemory = async () => {
  if (!memForm.value.title) { ElMessage.warning('请输入标题'); return }
  memSaving.value = true
  try {
    const data = { novelId: novelId.value, ...memForm.value }
    if (editingMemory.value) await plotMemoriesApi.update(editingMemory.value.id, data)
    else await plotMemoriesApi.create(data)
    ElMessage.success('记忆已保存')
    showMemoryDialog.value = false
    await fetchMemories()
  } catch { ElMessage.error('保存失败') }
  finally { memSaving.value = false }
}

// 召回
const showRecallDialog = ref(false)
const recallLoading = ref(false)
const recalledMemories = ref<MemoryItem[]>([])
const recallMemories = async () => {
  showRecallDialog.value = true
  recallLoading.value = true
  recalledMemories.value = []
  try {
    const res: any = await plotMemoriesApi.recall(novelId.value, {})
    recalledMemories.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('召回失败') }
  finally { recallLoading.value = false }
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchMemories()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.memory-toolbar { margin-bottom: 20px; display: flex; flex-direction: column; gap: 12px; }
.search-row { display: flex; gap: 8px; align-items: center; }
.filter-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }

.memory-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }
.memory-card { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 20px; cursor: pointer; transition: all 0.3s;
  &:hover { border-color: rgba(6,182,212,0.3); background: rgba(255,255,255,0.06); transform: translateY(-2px); }
}
.mem-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; }
.mem-title { font-size: 15px; font-weight: 500; color: #fff; }
.mem-content { font-size: 13px; color: rgba(255,255,255,0.45); line-height: 1.6; margin-bottom: 12px; }
.mem-meta { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: rgba(255,255,255,0.3); }

.detail-meta { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
.mem-time { font-size: 12px; color: rgba(255,255,255,0.3); margin-left: auto; }
.detail-body { padding: 16px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid rgba(255,255,255,0.04); p { color: rgba(255,255,255,0.6); line-height: 1.8; font-size: 14px; } }
.detail-metadata { margin-top: 16px; h5 { color: rgba(255,255,255,0.5); font-size: 13px; margin-bottom: 8px; } pre { font-size: 11px; color: rgba(255,255,255,0.35); background: rgba(0,0,0,0.2); padding: 10px; border-radius: 6px; } }

.recall-list { display: flex; flex-direction: column; gap: 12px; }
.recall-item { padding: 14px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid rgba(255,255,255,0.04); }
.recall-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.recall-title { font-size: 14px; color: #fff; font-weight: 500; }
.recall-item p { font-size: 13px; color: rgba(255,255,255,0.45); }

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
::deep(.el-rate) { --el-rate-fill-color: #f59e0b; --el-rate-void-color: rgba(255,255,255,0.1); }
::deep(.el-rate__text) { color: rgba(255,255,255,0.4) !important; font-size: 11px; }
</style>
