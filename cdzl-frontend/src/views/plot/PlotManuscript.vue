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
          <n-breadcrumb-item><span class="breadcrumb-current">手稿索引</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">📜 手稿索引</h2>

        <!-- 搜索和筛选 -->
        <div class="filter-bar">
          <el-input v-model="searchQuery" placeholder="搜索手稿内容..." clearable style="width:280px" @keyup.enter="handleSearch">
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <el-select v-model="filters.entryType" placeholder="条目类型" clearable style="width:140px">
            <el-option label="角色提及" value="character" />
            <el-option label="地点提及" value="location" />
            <el-option label="道具提及" value="prop" />
            <el-option label="事件提及" value="event" />
          </el-select>
          <el-select v-model="filters.chapterId" placeholder="按章节筛选" clearable style="width:180px" filterable>
            <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order}章 ${ch.title || ''}`" :value="ch.id" />
          </el-select>
          <el-button type="primary" @click="handleSearch" :loading="searching">搜索</el-button>
        </div>

        <div class="toolbar">
          <span class="toolbar-title">索引条目（共 {{ indexedEntries.length }} 条）</span>
          <el-button type="warning" size="small" :loading="reindexing" @click="reindex">
            🔄 重建索引
          </el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="indexedEntries.length === 0" class="empty-area">
          <div class="empty-icon">📜</div>
          <p>暂无索引数据，点击"重建索引"开始</p>
        </div>
        <div v-else class="data-table-wrapper">
          <table class="data-table">
            <thead><tr><th>实体名称</th><th>类型</th><th>条目类型</th><th>章节</th><th>内容片段</th><th>位置</th></tr></thead>
            <tbody>
              <tr v-for="item in indexedEntries" :key="item.id" @click="showEntryDetail(item)" style="cursor:pointer">
                <td class="td-name">{{ item.entityName }}</td>
                <td><n-tag size="tiny" :bordered="false" type="info">{{ item.entityType || '--' }}</n-tag></td>
                <td><n-tag size="tiny" :bordered="false" type="warning">{{ item.entryType }}</n-tag></td>
                <td>{{ item.chapter?.title || `第${item.chapter?.order}章` || '--' }}</td>
                <td class="td-desc">{{ truncate(item.contentSnippet, 80) }}</td>
                <td>{{ item.positionStart }}-{{ item.positionEnd }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 实体热度图 -->
        <div style="margin-top:32px" v-if="heatmapData.length">
          <h3 style="color:#fff;font-size:16px;margin-bottom:16px">🔥 实体提及热度</h3>
          <div class="heatmap">
            <div v-for="h in heatmapData" :key="h.name" class="heatmap-bar">
              <span class="heat-label">{{ h.name }}</span>
              <div class="heat-track">
                <div class="heat-fill" :style="{ width: heatPercent(h.count) + '%' }"></div>
              </div>
              <span class="heat-count">{{ h.count }}</span>
            </div>
          </div>
        </div>

        <!-- 实体详情 -->
        <el-dialog v-model="showDetailDialog" :title="detailEntry?.entityName || '实体详情'" width="600px" destroy-on-close>
          <div v-if="detailEntry" class="detail-content">
            <div class="detail-grid">
              <div class="detail-field"><label>实体名称</label><span>{{ detailEntry.entityName }}</span></div>
              <div class="detail-field"><label>实体类型</label><n-tag size="tiny" :bordered="false" type="info">{{ detailEntry.entityType || '--' }}</n-tag></div>
              <div class="detail-field"><label>条目类型</label><n-tag size="tiny" :bordered="false" type="warning">{{ detailEntry.entryType }}</n-tag></div>
              <div class="detail-field"><label>章节</label><span>{{ detailEntry.chapter?.title || '--' }}</span></div>
              <div class="detail-field"><label>位置范围</label><span>{{ detailEntry.positionStart }} - {{ detailEntry.positionEnd }}</span></div>
              <div class="detail-field"><label>时间</label><span>{{ formatTime(detailEntry.createdAt || detailEntry.created_at) }}</span></div>
            </div>
            <div class="detail-field" style="margin-top:16px">
              <label>内容片段</label>
              <div class="snippet-box">{{ detailEntry.contentSnippet || '暂无内容' }}</div>
            </div>
            <div v-if="detailEntry.metadata && Object.keys(detailEntry.metadata).length" class="detail-field" style="margin-top:12px">
              <label>元数据</label>
              <pre>{{ JSON.stringify(detailEntry.metadata, null, 2) }}</pre>
            </div>
            <!-- 相关提及 -->
            <div style="margin-top:20px">
              <h4 style="color:#fff;font-size:14px;margin-bottom:8px">所有提及位置</h4>
              <div v-if="entityMentions.length === 0" style="color:rgba(255,255,255,0.3);font-size:13px">暂无更多提及</div>
              <div v-else class="mentions-list">
                <div v-for="m in entityMentions" :key="m.id" class="mention-item">
                  <span>第{{ m.chapter?.order || '?' }}章</span>
                  <span class="mention-pos">({{ m.positionStart }}-{{ m.positionEnd }})</span>
                  <span class="mention-snippet">{{ truncate(m.contentSnippet, 60) }}</span>
                </div>
              </div>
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
import { ElMessage } from 'element-plus'
import { Loading, Search } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi, plotChaptersApi } from '@/api/plot'
import { plotManuscriptApi } from '@/api/plot/manuscript'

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
interface IndexEntry { id: string; entityName: string; entityType?: string; entryType: string; chapter?: any; contentSnippet?: string; positionStart?: number; positionEnd?: number; metadata?: any; createdAt?: string; created_at?: string }
const indexedEntries = ref<IndexEntry[]>([])
const loading = ref(true)
const searchQuery = ref('')
const searching = ref(false)
const filters = ref({ entryType: '', chapterId: '' })
const chapters = ref<any[]>([])

const formatTime = (d?: string) => {
  if (!d) return '--'
  const dt = new Date(d); const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`
}
const truncate = (text: string, len: number) => text?.length > len ? text.slice(0, len) + '...' : (text || '')

const fetchNovel = async () => {
  try { const res: any = await plotNovelsApi.get(novelId.value); novelTitle.value = res?.title || res?.data?.title || '' } catch {}
}
const fetchEntries = async () => {
  loading.value = true
  try {
    const params: any = {}
    if (filters.value.entryType) params.entryType = filters.value.entryType
    if (filters.value.chapterId) params.chapterId = filters.value.chapterId
    const res: any = await plotManuscriptApi.list(novelId.value, params)
    indexedEntries.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载索引失败') }
  finally { loading.value = false }
}
const fetchChapters = async () => {
  try { const res: any = await plotChaptersApi.list(novelId.value); chapters.value = Array.isArray(res) ? res : (res?.data || []) } catch {}
}
const fetchHeatmap = async () => {
  try {
    const res: any = await plotManuscriptApi.getHeatmap(novelId.value)
    heatmapData.value = Array.isArray(res) ? res : (res?.data || [])
  } catch {}
}

// 搜索
const handleSearch = async () => {
  if (!searchQuery.value.trim() && !filters.value.entryType && !filters.value.chapterId) { await fetchEntries(); return }
  searching.value = true
  try {
    const res: any = await plotManuscriptApi.search(novelId.value, searchQuery.value.trim() || '*', {
      entryType: filters.value.entryType || undefined,
      chapterId: filters.value.chapterId || undefined,
    })
    indexedEntries.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('搜索失败') }
  finally { searching.value = false }
}

// 重建索引
const reindexing = ref(false)
const reindex = async () => {
  reindexing.value = true
  try {
    await plotManuscriptApi.reindex(novelId.value)
    ElMessage.success('索引重建完成')
    await fetchEntries(); await fetchHeatmap()
  } catch { ElMessage.error('重建索引失败') }
  finally { reindexing.value = false }
}

// 热度图
const heatmapData = ref<any[]>([])
const maxHeatCount = computed(() => Math.max(...heatmapData.value.map(h => h.count), 1))
const heatPercent = (count: number) => (count / maxHeatCount.value) * 100

// 详情
const showDetailDialog = ref(false)
const detailEntry = ref<IndexEntry | null>(null)
const entityMentions = ref<any[]>([])

const showEntryDetail = async (entry: IndexEntry) => {
  detailEntry.value = entry
  entityMentions.value = []
  showDetailDialog.value = true
  try {
    const res: any = await plotManuscriptApi.getEntityMentions(novelId.value, entry.entityType, entry.entityId)
    entityMentions.value = Array.isArray(res) ? res : (res?.data || [])
  } catch {}
}

const goBack = () => router.push(`/plot/novel/${novelId.value}`)
const goToList = () => router.push('/plot')

onMounted(() => {
  initBg(); animFrame = requestAnimationFrame(animate)
  window.addEventListener('resize', initBg)
  fetchNovel(); fetchEntries(); fetchChapters(); fetchHeatmap()
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.filter-bar { display: flex; gap: 12px; margin-bottom: 16px; align-items: center; flex-wrap: wrap; }

.heatmap { display: flex; flex-direction: column; gap: 8px; padding: 16px; background: rgba(255,255,255,0.03); border-radius: 12px; border: 1px solid rgba(255,255,255,0.04); }
.heatmap-bar { display: flex; align-items: center; gap: 12px; }
.heat-label { width: 100px; font-size: 13px; color: rgba(255,255,255,0.5); text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.heat-track { flex: 1; height: 8px; background: rgba(255,255,255,0.06); border-radius: 4px; overflow: hidden; }
.heat-fill { height: 100%; background: linear-gradient(90deg, #06b6d4, #f59e0b); border-radius: 4px; transition: width 0.6s ease; }
.heat-count { width: 40px; font-size: 12px; color: rgba(255,255,255,0.3); text-align: right; }

.detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.detail-field { label { display: block; font-size: 12px; color: rgba(255,255,255,0.4); margin-bottom: 4px; } span { color: rgba(255,255,255,0.75); font-size: 14px; } }
.snippet-box { padding: 12px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.04); border-radius: 8px; color: rgba(255,255,255,0.5); font-size: 13px; line-height: 1.8; max-height: 200px; overflow-y: auto; }
.detail-field pre { font-size: 11px; color: rgba(255,255,255,0.35); background: rgba(0,0,0,0.2); padding: 10px; border-radius: 6px; max-height: 200px; overflow-y: auto; }

.mentions-list { display: flex; flex-direction: column; gap: 6px; }
.mention-item { display: flex; gap: 10px; align-items: baseline; padding: 8px; background: rgba(255,255,255,0.02); border-radius: 6px; font-size: 12px; color: rgba(255,255,255,0.4); }
.mention-pos { color: rgba(6,182,212,0.5); }
.mention-snippet { color: rgba(255,255,255,0.3); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

::deep(.el-dialog) { --el-dialog-bg-color: #12122a; --el-dialog-border-radius: 16px;
  .el-dialog__header { border-bottom: 1px solid rgba(255,255,255,0.06); padding: 20px 24px; .el-dialog__title { color:#fff; font-size:18px; font-weight:500; } }
  .el-dialog__body { padding: 24px; }
  .el-dialog__footer { border-top: 1px solid rgba(255,255,255,0.06); padding: 16px 24px; }
}
::deep(.el-form-item__label) { color: rgba(255,255,255,0.6); }
::deep(.el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow:none; &:hover { border-color: rgba(6,182,212,0.3); } &.is-focus { border-color:#06b6d4; box-shadow:0 0 0 1px rgba(6,182,212,0.25); } }
::deep(.el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-select .el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); }
</style>
