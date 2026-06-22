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
          <n-breadcrumb-item><span class="breadcrumb-current">叙事法典</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">📖 叙事法典</h2>

        <!-- 搜索和筛选 -->
        <div class="filter-bar">
          <el-input v-model="searchQuery" placeholder="搜索法典条目..." clearable style="width:260px" @input="debouncedSearch" />
          <el-select v-model="filterCategory" placeholder="分类筛选" clearable style="width:160px">
            <el-option v-for="cat in categories" :key="cat" :label="cat" :value="cat" />
          </el-select>
          <el-select v-model="filterType" placeholder="类型筛选" clearable style="width:140px">
            <el-option label="规则" value="rule" />
            <el-option label="设定" value="setting" />
            <el-option label="事件" value="event" />
            <el-option label="人物" value="character" />
            <el-option label="笔记" value="note" />
          </el-select>
        </div>

        <div class="toolbar">
          <span class="toolbar-title">法典条目（共 {{ filteredEntries.length }} 条）</span>
          <el-button type="primary" size="small" @click="openEntryDialog()">
            <el-icon><Plus /></el-icon>添加条目
          </el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="filteredEntries.length === 0" class="empty-area">
          <div class="empty-icon">📖</div>
          <p>暂无法典条目</p>
        </div>
        <div v-else class="codex-grid">
          <div v-for="entry in filteredEntries" :key="entry.id" class="codex-card" @click="showDetail(entry)">
            <div class="card-header">
              <h4 class="card-title">{{ entry.title }}</h4>
              <n-tag size="tiny" :bordered="false" :type="entryTypeColor(entry.entryType)">{{ entry.entryType }}</n-tag>
            </div>
            <p class="card-preview">{{ truncate(entry.content, 120) }}</p>
            <div class="card-footer">
              <n-tag v-if="entry.category" size="tiny" :bordered="false" type="info">{{ entry.category }}</n-tag>
              <div class="card-tags">
                <n-tag v-for="tag in (entry.tags || []).slice(0, 3)" :key="tag" size="tiny" :bordered="false" type="info" style="margin-left:4px">{{ tag }}</n-tag>
              </div>
              <span class="card-time">{{ formatTime(entry.updatedAt || entry.createdAt || entry.created_at) }}</span>
            </div>
          </div>
        </div>

        <!-- 条目详情 -->
        <el-dialog v-model="showDetailDialog" :title="detailEntry?.title || '条目详情'" width="650px" destroy-on-close>
          <div v-if="detailEntry" class="detail-content">
            <div class="detail-meta">
              <n-tag size="small" :bordered="false" :type="entryTypeColor(detailEntry.entryType)">{{ detailEntry.entryType }}</n-tag>
              <n-tag v-if="detailEntry.category" size="small" :bordered="false" type="info">{{ detailEntry.category }}</n-tag>
              <n-tag v-if="detailEntry.source" size="small" :bordered="false" type="warning">{{ detailEntry.source }}</n-tag>
              <span class="detail-time">{{ formatTime(detailEntry.updatedAt || detailEntry.createdAt || detailEntry.created_at) }}</span>
            </div>
            <div v-if="detailEntry.tags?.length" class="detail-tags">
              <n-tag v-for="tag in detailEntry.tags" :key="tag" size="tiny" :bordered="false" type="info">{{ tag }}</n-tag>
            </div>
            <div class="detail-body markdown-body" v-html="renderMarkdown(detailEntry.content)" />
          </div>
        </el-dialog>

        <!-- 添加/编辑条目 -->
        <el-dialog v-model="showEntryDialog" :title="editingEntry ? '编辑条目' : '添加条目'" width="600px" destroy-on-close>
          <el-form ref="entryFormRef" :model="entryForm" label-width="80px">
            <el-form-item label="标题" required><el-input v-model="entryForm.title" placeholder="条目标题" maxlength="200" /></el-form-item>
            <el-form-item label="类型"><el-select v-model="entryForm.entryType" style="width:100%"><el-option label="规则" value="rule" /><el-option label="设定" value="setting" /><el-option label="事件" value="event" /><el-option label="人物" value="character" /><el-option label="笔记" value="note" /></el-select></el-form-item>
            <el-form-item label="分类"><el-input v-model="entryForm.category" placeholder="如：魔法体系、战斗规则..." maxlength="100" /></el-form-item>
            <el-form-item label="内容">
              <el-input v-model="entryForm.content" type="textarea" :rows="8" placeholder="支持 Markdown 格式..." />
            </el-form-item>
            <el-form-item label="标签">
              <el-input v-model="tagInput" placeholder="输入标签后回车" @keyup.enter="addTag">
                <template #suffix><span style="color:rgba(255,255,255,0.3);font-size:12px">回车添加</span></template>
              </el-input>
              <div v-if="entryForm.tags.length" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">
                <n-tag v-for="(t,i) in entryForm.tags" :key="i" size="small" :bordered="false" type="info" closable @close="removeTag(i)">{{ t }}</n-tag>
              </div>
            </el-form-item>
            <el-form-item label="来源"><el-input v-model="entryForm.source" placeholder="如：第3章、角色设定..." maxlength="100" /></el-form-item>
            <el-form-item label="优先级"><el-input-number v-model="entryForm.priority" :min="0" :max="100" size="small" /></el-form-item>
            <el-form-item label="启用"><el-switch v-model="entryForm.isActive" /></el-form-item>
          </el-form>
          <template #footer>
            <el-button @click="showEntryDialog = false">取消</el-button>
            <el-button type="primary" :loading="entrySaving" @click="handleSaveEntry">保存条目</el-button>
          </template>
        </el-dialog>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Plus } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi } from '@/api/plot'
import { plotCodexApi } from '@/api/plot/codex'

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
interface CodexEntry { id: string; entryType: string; title: string; content: string; category?: string; tags: string[]; priority: number; isActive: boolean; source?: string; createdAt?: string; created_at?: string; updatedAt?: string }
const entries = ref<CodexEntry[]>([])
const loading = ref(true)
const searchQuery = ref('')
const filterCategory = ref('')
const filterType = ref('')
const categories = ref<string[]>([])
let searchTimer: any = null

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}
const truncate = (text: string, len: number) => text?.length > len ? text.slice(0, len) + '...' : (text || '')
const entryTypeColor = (t: string) => ({ rule: 'warning', setting: 'primary', event: 'success', character: 'info', note: '' } as any)[t] || 'info'

const renderMarkdown = (md: string) => {
  // Simple markdown renderer
  return md
    .replace(/### (.+)/g, '<h4 style="color:#fff;margin:12px 0 6px">$1</h4>')
    .replace(/## (.+)/g, '<h3 style="color:#fff;margin:16px 0 8px">$1</h3>')
    .replace(/# (.+)/g, '<h2 style="color:#fff;margin:20px 0 10px">$1</h2>')
    .replace(/\*\*(.+?)\*\*/g, '<strong style="color:#06b6d4">$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/- (.+)/g, '<li style="color:rgba(255,255,255,0.6);margin-left:16px">$1</li>')
    .replace(/\n/g, '<br/>')
}

const filteredEntries = computed(() => {
  let list = entries.value
  if (searchQuery.value) { const q = searchQuery.value.toLowerCase(); list = list.filter(e => e.title.toLowerCase().includes(q) || e.content.toLowerCase().includes(q)) }
  if (filterCategory.value) list = list.filter(e => e.category === filterCategory.value)
  if (filterType.value) list = list.filter(e => e.entryType === filterType.value)
  return list
})

const debouncedSearch = () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(async () => {
    if (!searchQuery.value.trim()) return
    try {
      const res: any = await plotCodexApi.search(novelId.value, searchQuery.value.trim())
      entries.value = Array.isArray(res) ? res : (res?.data || [])
    } catch { /* */ }
  }, 500)
}

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}
const fetchEntries = async () => {
  loading.value = true
  try { const res: any = await plotCodexApi.list(novelId.value); entries.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载法典条目失败') }
  finally { loading.value = false }
}
const fetchCategories = async () => {
  try {
    const res: any = await plotCodexApi.getCategories(novelId.value)
    categories.value = Array.isArray(res) ? res : (res?.data || [])
  } catch {}
}

// 详情
const showDetailDialog = ref(false)
const detailEntry = ref<CodexEntry | null>(null)
const showDetail = (entry: CodexEntry) => { detailEntry.value = entry; showDetailDialog.value = true }

// 添加/编辑
const showEntryDialog = ref(false)
const entrySaving = ref(false)
const entryFormRef = ref<any>(null)
const editingEntry = ref<CodexEntry | null>(null)
const entryForm = ref({ title: '', entryType: 'note', category: '', content: '', tags: [] as string[], priority: 0, isActive: true, source: '' })
const tagInput = ref('')

const addTag = () => {
  const t = tagInput.value.trim()
  if (t && !entryForm.value.tags.includes(t)) entryForm.value.tags.push(t)
  tagInput.value = ''
}
const removeTag = (i: number) => entryForm.value.tags.splice(i, 1)

const openEntryDialog = (entry?: CodexEntry) => {
  editingEntry.value = entry || null
  if (entry) {
    entryForm.value = { title: entry.title, entryType: entry.entryType, category: entry.category || '', content: entry.content, tags: [...(entry.tags || [])], priority: entry.priority, isActive: entry.isActive, source: entry.source || '' }
  } else {
    entryForm.value = { title: '', entryType: 'note', category: '', content: '', tags: [], priority: 0, isActive: true, source: '' }
  }
  tagInput.value = ''
  showEntryDialog.value = true
}
const handleSaveEntry = async () => {
  if (!entryForm.value.title) { ElMessage.warning('请输入标题'); return }
  entrySaving.value = true
  try {
    const data = { novelId: novelId.value, ...entryForm.value }
    if (editingEntry.value) await plotCodexApi.update(editingEntry.value.id, data)
    else await plotCodexApi.create(data)
    ElMessage.success('条目已保存')
    showEntryDialog.value = false
    await fetchEntries(); await fetchCategories()
  } catch { ElMessage.error('保存失败') }
  finally { entrySaving.value = false }
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchEntries(); fetchCategories()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.filter-bar { display: flex; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }

.codex-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 16px; }
.codex-card { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 12px; padding: 20px; cursor: pointer; transition: all 0.3s;
  &:hover { border-color: rgba(6,182,212,0.3); background: rgba(255,255,255,0.06); transform: translateY(-2px); }
}
.card-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; gap: 8px; }
.card-title { font-size: 15px; font-weight: 500; color: #fff; flex: 1; }
.card-preview { font-size: 13px; color: rgba(255,255,255,0.45); line-height: 1.6; margin-bottom: 12px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.card-footer { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.card-tags { display: flex; }
.card-time { font-size: 11px; color: rgba(255,255,255,0.25); margin-left: auto; }

.detail-meta { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.detail-time { font-size: 12px; color: rgba(255,255,255,0.3); margin-left: auto; }
.detail-tags { display: flex; gap: 6px; margin-bottom: 16px; flex-wrap: wrap; }
.detail-body { padding: 20px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid rgba(255,255,255,0.04); color: rgba(255,255,255,0.6); line-height: 1.8; font-size: 14px; min-height: 100px; }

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
