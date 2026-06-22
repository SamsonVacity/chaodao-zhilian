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
        <p class="page-desc">管理记忆原子、角色投射、上下文编译与遗留数据导入。</p>

        <!-- Tab 切换 -->
        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">{{ t.label }}</button>
        </div>

        <!-- ===== Tab 1: 记忆原子 ===== -->
        <template v-if="activeTab === 'atoms'">
          <div class="atoms-toolbar">
            <div class="filter-row">
              <el-select v-model="atomFilter.entityType" placeholder="实体类型" clearable style="width:140px">
                <el-option label="角色" value="character" />
                <el-option label="地点" value="location" />
                <el-option label="事件" value="event" />
                <el-option label="物品" value="item" />
                <el-option label="概念" value="concept" />
              </el-select>
              <el-select v-model="atomFilter.kind" placeholder="记忆种类" clearable style="width:140px">
                <el-option label="事实" value="fact" />
                <el-option label="情感" value="emotion" />
                <el-option label="关系" value="relationship" />
                <el-option label="事件" value="event" />
                <el-option label="印象" value="impression" />
              </el-select>
              <el-select v-model="atomFilter.chapter" placeholder="章节筛选" clearable style="width:140px">
                <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order ?? ch.chapterNumber}章`" :value="ch.order ?? ch.chapterNumber" />
              </el-select>
              <el-input v-model="atomFilter.keyword" placeholder="关键词搜索" clearable style="width:180px" />
            </div>
            <el-button type="primary" size="small" @click="openAtomDialog()">
              <el-icon><Plus /></el-icon>新建原子
            </el-button>
          </div>

          <div v-if="atomsLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="filteredAtoms.length === 0" class="empty-area">
            <div class="empty-icon">⚛️</div>
            <p>暂无记忆原子</p>
          </div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>实体类型</th>
                  <th>种类</th>
                  <th>内容</th>
                  <th>章节</th>
                  <th>重要度</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="atom in filteredAtoms" :key="atom.id">
                  <td><n-tag size="tiny" :bordered="false" type="info">{{ entityTypeLabel(atom.entityType) }}</n-tag></td>
                  <td>{{ kindLabel(atom.kind) }}</td>
                  <td class="td-desc">{{ truncate(atom.content, 60) }}</td>
                  <td>{{ atom.chapter || '--' }}</td>
                  <td>
                    <el-rate v-model="atom.importance" disabled size="small" :max="5" show-score style="--el-rate-fill-color:#f59e0b;width:auto" />
                  </td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openAtomDialog(atom)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="deleteAtom(atom.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- 原子弹窗 -->
          <el-dialog v-model="showAtomDialog" :title="editingAtom ? '编辑记忆原子' : '新建记忆原子'" width="550px" destroy-on-close class="dark-dialog">
            <el-form ref="atomFormRef" :model="atomForm" label-width="80px" class="dark-form">
              <el-form-item label="实体类型"><el-select v-model="atomForm.entityType" style="width:100%"><el-option label="角色" value="character" /><el-option label="地点" value="location" /><el-option label="事件" value="event" /><el-option label="物品" value="item" /><el-option label="概念" value="concept" /></el-select></el-form-item>
              <el-form-item label="种类"><el-select v-model="atomForm.kind" style="width:100%"><el-option label="事实" value="fact" /><el-option label="情感" value="emotion" /><el-option label="关系" value="relationship" /><el-option label="事件" value="event" /><el-option label="印象" value="impression" /></el-select></el-form-item>
              <el-form-item label="内容" required><el-input v-model="atomForm.content" type="textarea" :rows="4" placeholder="记忆内容" /></el-form-item>
              <el-form-item label="章节"><el-input-number v-model="atomForm.chapter" :min="1" style="width:100%" /></el-form-item>
              <el-form-item label="重要度"><el-rate v-model="atomForm.importance" :max="5" show-score style="--el-rate-fill-color:#f59e0b" /></el-form-item>
              <el-form-item label="标签">
                <div class="tag-editor">
                  <div v-for="(tag, i) in atomForm.tags" :key="i" class="tag-row">
                    <el-input v-model="atomForm.tags[i]" size="small" placeholder="标签" />
                    <el-button size="small" text type="danger" @click="atomForm.tags.splice(i,1)">×</el-button>
                  </div>
                  <el-button size="small" text type="primary" @click="atomForm.tags.push('')">+ 添加标签</el-button>
                </div>
              </el-form-item>
            </el-form>
            <template #footer>
              <el-button @click="showAtomDialog = false">取消</el-button>
              <el-button type="primary" :loading="atomSaving" @click="handleSaveAtom">保存</el-button>
            </template>
          </el-dialog>
        </template>

        <!-- ===== Tab 2: 角色投射 ===== -->
        <template v-if="activeTab === 'projections'">
          <div class="toolbar">
            <span class="toolbar-title">角色投射</span>
            <el-select v-model="projectionCharacterId" placeholder="选择角色" style="width:240px" filterable @change="fetchProjection">
              <el-option v-for="ch in characters" :key="ch.id" :label="ch.name || ch.id" :value="ch.id" />
            </el-select>
          </div>

          <div v-if="projectionLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="!projectionData" class="empty-area">
            <div class="empty-icon">🎭</div>
            <p>选择角色查看投射</p>
          </div>
          <div v-else class="projection-display">
            <div class="proj-card">
              <h4>👤 公众面孔</h4>
              <p>{{ projectionData.publicFace || '未设定' }}</p>
            </div>
            <div class="proj-card">
              <h4>💎 核心信念</h4>
              <p>{{ projectionData.coreBelief || '未设定' }}</p>
            </div>
            <div class="proj-card">
              <h4>🚫 禁忌</h4>
              <div class="proj-tags">
                <n-tag v-for="(t, i) in (projectionData.taboos || [])" :key="i" size="small" :bordered="false" type="error">{{ t }}</n-tag>
                <span v-if="!projectionData.taboos?.length" class="no-data">未设定</span>
              </div>
            </div>
            <div class="proj-card">
              <h4>💔 创伤</h4>
              <div class="proj-tags">
                <n-tag v-for="(t, i) in (projectionData.traumas || [])" :key="i" size="small" :bordered="false" type="warning">{{ t }}</n-tag>
                <span v-if="!projectionData.traumas?.length" class="no-data">未设定</span>
              </div>
            </div>
            <div class="proj-card">
              <h4>🚀 驱动力</h4>
              <div class="proj-tags">
                <n-tag v-for="(d, i) in (projectionData.drives || [])" :key="i" size="small" :bordered="false" type="info">{{ d }}</n-tag>
                <span v-if="!projectionData.drives?.length" class="no-data">未设定</span>
              </div>
            </div>
            <div class="proj-card">
              <h4>🗣️ 声音指纹</h4>
              <p>{{ projectionData.voiceFingerprint || '未设定' }}</p>
            </div>
          </div>
        </template>

        <!-- ===== Tab 3: 上下文编译 ===== -->
        <template v-if="activeTab === 'context'">
          <div class="toolbar">
            <span class="toolbar-title">上下文编译</span>
            <div class="toolbar-right">
              <el-select v-model="contextChapter" placeholder="选择章节" style="width:200px" filterable @change="fetchContext">
                <el-option v-for="ch in chapters" :key="ch.id" :label="`第${ch.order ?? ch.chapterNumber}章 ${ch.title || ''}`" :value="ch.order ?? ch.chapterNumber" />
              </el-select>
              <el-button type="primary" size="small" :loading="contextCompiling" @click="compileContext" :disabled="!contextChapter">
                编译上下文
              </el-button>
            </div>
          </div>

          <div v-if="contextLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="!contextData" class="empty-area">
            <div class="empty-icon">📦</div>
            <p>选择章节并编译上下文</p>
          </div>
          <div v-else class="context-display">
            <div class="context-tier tier-t0">
              <div class="tier-header">
                <span class="tier-badge t0">T0</span>
                <span class="tier-label">即时上下文（当前场景）</span>
              </div>
              <pre v-if="contextData.T0">{{ typeof contextData.T0 === 'string' ? contextData.T0 : JSON.stringify(contextData.T0, null, 2) }}</pre>
              <span v-else class="no-data">无数据</span>
            </div>
            <div class="context-tier tier-t1">
              <div class="tier-header">
                <span class="tier-badge t1">T1</span>
                <span class="tier-label">近期上下文（最近几章）</span>
              </div>
              <pre v-if="contextData.T1">{{ typeof contextData.T1 === 'string' ? contextData.T1 : JSON.stringify(contextData.T1, null, 2) }}</pre>
              <span v-else class="no-data">无数据</span>
            </div>
            <div class="context-tier tier-t2">
              <div class="tier-header">
                <span class="tier-badge t2">T2</span>
                <span class="tier-label">中期记忆（重要事件）</span>
              </div>
              <pre v-if="contextData.T2">{{ typeof contextData.T2 === 'string' ? contextData.T2 : JSON.stringify(contextData.T2, null, 2) }}</pre>
              <span v-else class="no-data">无数据</span>
            </div>
            <div class="context-tier tier-t3">
              <div class="tier-header">
                <span class="tier-badge t3">T3</span>
                <span class="tier-label">长期记忆（核心设定）</span>
              </div>
              <pre v-if="contextData.T3">{{ typeof contextData.T3 === 'string' ? contextData.T3 : JSON.stringify(contextData.T3, null, 2) }}</pre>
              <span v-else class="no-data">无数据</span>
            </div>
          </div>
        </template>

        <!-- ===== Tab 4: 导入 ===== -->
        <template v-if="activeTab === 'import'">
          <div class="import-section">
            <div class="import-card">
              <div class="import-icon">📥</div>
              <h3>遗留数据导入</h3>
              <p>从旧版系统或其他格式导入记忆数据</p>
              <div class="import-form">
                <el-select v-model="importSource" placeholder="数据来源" style="width:200px">
                  <el-option label="旧版 PlotPilot" value="legacy" />
                  <el-option label="JSON 文件" value="json" />
                  <el-option label="CSV 导出" value="csv" />
                </el-select>
                <el-button type="primary" :loading="importing" @click="startImport" :disabled="!importSource">
                  <el-icon><Upload /></el-icon>开始导入
                </el-button>
              </div>

              <div v-if="importProgress > 0" class="import-progress">
                <div class="progress-header">
                  <span>导入进度</span>
                  <span class="progress-text">{{ importProgress }}%</span>
                </div>
                <div class="progress-bar-bg">
                  <div class="progress-bar-fill" :style="{ width: importProgress + '%' }"></div>
                </div>
                <p v-if="importMessage" class="import-message">{{ importMessage }}</p>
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
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Plus, Upload } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { plotNovelsApi, plotChaptersApi } from '@/api/plot'
import {
  plotMemoryAtomsApi,
  plotProjectionApi,
  plotContextApi,
  plotMemoryImportApi,
} from '@/api/plot/memory'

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
const truncate = (text: string, len: number) => text?.length > len ? text.slice(0, len) + '...' : (text || '')
const entityTypeLabel = (t: string) => ({ character: '角色', location: '地点', event: '事件', item: '物品', concept: '概念' } as any)[t] || t
const kindLabel = (k: string) => ({ fact: '事实', emotion: '情感', relationship: '关系', event: '事件', impression: '印象' } as any)[k] || k

// ===== Tabs =====
const tabs = [
  { key: 'atoms', label: '⚛️ 原子' },
  { key: 'projections', label: '🎭 投射' },
  { key: 'context', label: '📦 上下文' },
  { key: 'import', label: '📥 导入' },
]
const activeTab = ref('atoms')

const chapters = ref<any[]>([])
const characters = ref<any[]>([])

// ===== Tab 1: 记忆原子 =====
const atomsLoading = ref(false)
const atoms = ref<any[]>([])
const atomFilter = ref({ entityType: '', kind: '', chapter: null as number | null, keyword: '' })

const filteredAtoms = computed(() => {
  let list = atoms.value
  if (atomFilter.value.entityType) list = list.filter(a => a.entityType === atomFilter.value.entityType)
  if (atomFilter.value.kind) list = list.filter(a => a.kind === atomFilter.value.kind)
  if (atomFilter.value.chapter != null) list = list.filter(a => a.chapter === atomFilter.value.chapter)
  if (atomFilter.value.keyword) {
    const kw = atomFilter.value.keyword.toLowerCase()
    list = list.filter(a => (a.content || '').toLowerCase().includes(kw))
  }
  return list
})

const showAtomDialog = ref(false)
const atomSaving = ref(false)
const atomFormRef = ref<any>(null)
const editingAtom = ref<any>(null)
const atomForm = ref({ entityType: 'character', kind: 'fact', content: '', chapter: 1, importance: 3, tags: [] as string[] })

const fetchAtoms = async () => {
  atomsLoading.value = true
  try { const res: any = await plotMemoryAtomsApi.list(novelId.value); atoms.value = Array.isArray(res) ? res : (res?.data || []) } catch { ElMessage.error('加载记忆原子失败') }
  finally { atomsLoading.value = false }
}

const openAtomDialog = (atom?: any) => {
  editingAtom.value = atom || null
  if (atom) atomForm.value = { entityType: atom.entityType, kind: atom.kind, content: atom.content, chapter: atom.chapter || 1, importance: atom.importance || 3, tags: [...(atom.tags || [])] }
  else atomForm.value = { entityType: 'character', kind: 'fact', content: '', chapter: 1, importance: 3, tags: [] }
  showAtomDialog.value = true
}

const handleSaveAtom = async () => {
  if (!atomForm.value.content) { ElMessage.warning('请输入内容'); return }
  atomSaving.value = true
  try {
    if (editingAtom.value) await plotMemoryAtomsApi.update(novelId.value, editingAtom.value.id, atomForm.value)
    else await plotMemoryAtomsApi.create(novelId.value, atomForm.value)
    ElMessage.success('原子已保存')
    showAtomDialog.value = false
    await fetchAtoms()
  } catch { ElMessage.error('保存失败') }
  finally { atomSaving.value = false }
}

const deleteAtom = (id: string) => {
  ElMessageBox.confirm('确定删除此记忆原子吗？', '删除确认', { confirmButtonText: '确定删除', cancelButtonText: '取消', type: 'warning' })
    .then(async () => { try { await plotMemoryAtomsApi.delete(novelId.value, id); ElMessage.success('已删除'); await fetchAtoms() } catch { ElMessage.error('删除失败') } }).catch(() => { })
}

// ===== Tab 2: 角色投射 =====
const projectionLoading = ref(false)
const projectionCharacterId = ref('')
const projectionData = ref<any>(null)

const fetchProjection = async () => {
  if (!projectionCharacterId.value) { projectionData.value = null; return }
  projectionLoading.value = true
  try {
    const res: any = await plotProjectionApi.get(novelId.value, projectionCharacterId.value)
    projectionData.value = res?.data || res
  } catch { ElMessage.error('加载角色投射失败') }
  finally { projectionLoading.value = false }
}

// ===== Tab 3: 上下文编译 =====
const contextLoading = ref(false)
const contextCompiling = ref(false)
const contextChapter = ref<number | null>(null)
const contextData = ref<any>(null)

const fetchContext = async () => {
  if (contextChapter.value == null) { contextData.value = null; return }
  contextLoading.value = true
  try {
    const res: any = await plotContextApi.get(novelId.value, contextChapter.value)
    contextData.value = res?.data || res
  } catch { /* 无缓存数据，需编译 */ }
  finally { contextLoading.value = false }
}

const compileContext = async () => {
  if (contextChapter.value == null) { ElMessage.warning('请选择章节'); return }
  contextCompiling.value = true
  try {
    const res: any = await plotContextApi.compile(novelId.value, contextChapter.value)
    contextData.value = res?.data || res
    ElMessage.success('上下文编译完成')
  } catch { ElMessage.error('编译失败') }
  finally { contextCompiling.value = false }
}

// ===== Tab 4: 导入 =====
const importSource = ref('')
const importing = ref(false)
const importProgress = ref(0)
const importMessage = ref('')

const startImport = async () => {
  if (!importSource.value) { ElMessage.warning('请选择数据来源'); return }
  importing.value = true
  importProgress.value = 0
  importMessage.value = '正在导入...'
  try {
    // 模拟进度
    const interval = setInterval(() => {
      if (importProgress.value < 90) importProgress.value += 10
    }, 300)
    const res: any = await plotMemoryImportApi.import(novelId.value, { source: importSource.value })
    clearInterval(interval)
    importProgress.value = 100
    importMessage.value = '导入完成'
    ElMessage.success('数据导入成功')
    await fetchAtoms()
  } catch { ElMessage.error('导入失败'); importMessage.value = '导入失败' }
  finally { importing.value = false }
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
  fetchNovel(); fetchChapters(); fetchAtoms()
  // 尝试获取角色列表用于投射
  import('@/api/plot/character').then(m => {
    m.plotCharactersApi?.list?.(novelId.value).then((res: any) => {
      characters.value = Array.isArray(res) ? res : (res?.data || [])
    }).catch(() => { })
  }).catch(() => { })
})
onUnmounted(() => { if (animFrame) cancelAnimationFrame(animFrame); window.removeEventListener('resize', initBg) })
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss' as *;

.page-desc { font-size: 14px; color: rgba(255,255,255,0.45); margin-bottom: 20px; }

// ===== 原子工具栏 =====
.atoms-toolbar { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 20px; flex-wrap: wrap; gap: 10px; }
.filter-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }

// 标签编辑器
.tag-editor { display: flex; flex-direction: column; gap: 6px; }
.tag-row { display: flex; gap: 6px; align-items: center; }

// ===== 角色投射 =====
.projection-display { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 16px; }
.proj-card {
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 14px; padding: 20px;
  h4 { font-size: 14px; font-weight: 500; color: rgba(255,255,255,0.7); margin-bottom: 10px; }
  p { font-size: 14px; color: rgba(255,255,255,0.55); line-height: 1.7; }
}
.proj-tags { display: flex; gap: 6px; flex-wrap: wrap; }
.no-data { font-size: 13px; color: rgba(255,255,255,0.25); }

// ===== 上下文编译 =====
.toolbar-right { display: flex; gap: 8px; align-items: center; }

.context-display { display: flex; flex-direction: column; gap: 16px; }
.context-tier {
  border-radius: 12px; padding: 20px; border: 1px solid rgba(255,255,255,0.06);
  &.tier-t0 { border-left: 3px solid #ef4444; background: rgba(239,68,68,0.04); }
  &.tier-t1 { border-left: 3px solid #f59e0b; background: rgba(245,158,11,0.04); }
  &.tier-t2 { border-left: 3px solid #06b6d4; background: rgba(6,182,212,0.04); }
  &.tier-t3 { border-left: 3px solid #10b981; background: rgba(16,185,129,0.04); }
}
.tier-header { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.tier-badge {
  font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 6px; color: #fff;
  &.t0 { background: #ef4444; }
  &.t1 { background: #f59e0b; }
  &.t2 { background: #06b6d4; }
  &.t3 { background: #10b981; }
}
.tier-label { font-size: 13px; color: rgba(255,255,255,0.5); }
.context-tier pre {
  font-size: 12px; color: rgba(255,255,255,0.5); white-space: pre-wrap; line-height: 1.7;
  background: rgba(0,0,0,0.2); padding: 14px; border-radius: 8px; max-height: 300px; overflow-y: auto;
}

// ===== 导入 =====
.import-section { display: flex; justify-content: center; padding: 40px 0; }
.import-card {
  background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.06); border-radius: 16px;
  padding: 40px; text-align: center; max-width: 500px; width: 100%;
}
.import-icon { font-size: 48px; margin-bottom: 16px; }
.import-card h3 { font-size: 18px; color: #fff; margin-bottom: 8px; }
.import-card > p { font-size: 13px; color: rgba(255,255,255,0.4); margin-bottom: 24px; }
.import-form { display: flex; gap: 10px; justify-content: center; margin-bottom: 20px; }

.import-progress { text-align: left; }
.progress-header { display: flex; justify-content: space-between; font-size: 13px; color: rgba(255,255,255,0.5); margin-bottom: 8px; }
.progress-text { color: #06b6d4; font-weight: 600; }
.progress-bar-bg { height: 8px; border-radius: 4px; background: rgba(255,255,255,0.08); overflow: hidden; margin-bottom: 8px; }
.progress-bar-fill { height: 100%; border-radius: 4px; background: linear-gradient(90deg, #06b6d4, #10b981); transition: width 0.3s ease; }
.import-message { font-size: 12px; color: rgba(255,255,255,0.4); }

// Element 暗色
::deep(.el-select .el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow: none; }
::deep(.el-select .el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-input__wrapper) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); box-shadow: none; }
::deep(.el-input__inner) { color: rgba(255,255,255,0.85); }
::deep(.el-textarea__inner) { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); color: rgba(255,255,255,0.85); }
::deep(.el-rate) { --el-rate-fill-color: #f59e0b; --el-rate-void-color: rgba(255,255,255,0.1); }
::deep(.el-rate__text) { color: rgba(255,255,255,0.4) !important; font-size: 11px; }
::deep(.dark-dialog .el-dialog) { background: #12122a; border: 1px solid rgba(255,255,255,0.08); border-radius: 16px; }
::deep(.dark-dialog .el-dialog__header) { border-bottom: 1px solid rgba(255,255,255,0.06); }
::deep(.dark-dialog .el-dialog__title) { color: #fff; }
::deep(.dark-form .el-form-item__label) { color: rgba(255,255,255,0.6); }

@media (max-width: 768px) {
  .projection-display { grid-template-columns: 1fr; }
  .atoms-toolbar { flex-direction: column; align-items: stretch; }
}
</style>
