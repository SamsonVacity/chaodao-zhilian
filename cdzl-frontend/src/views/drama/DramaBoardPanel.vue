<script setup lang="ts">
/**
 * 短剧进度看板（只读）——一个组件两种用法。
 *
 * 统一为内嵌面板，共两处使用（独立页已下线，旧地址重定向到工坊首页）：
 *   ① 工坊首页 /drama 的「总览」页签：跨项目矩阵。不传 projectId，自动取第一个项目。
 *   ② 项目页 /drama/:id 的「总览 / 原著」标签：传 projectId + panel + embedded。
 * 内嵌时不渲染自己的顶栏和左栏，外壳（标签栏、项目切换、分集列表）由外层页面提供；
 * 矩阵点一行、原著页「返回」都 emit open-episode，由外层切到「流水线」标签并跳到那一集。
 *
 * 数据全部来自 sidecar 的 /api/scan：五态判定、下一步、镜头与成片比对都在那边算，
 * 这里只做展示。前端一旦自己算状态，「看板说的」和「门禁认的」就会慢慢分叉。
 *
 * 三条「实时不能变难用」的规则（改文件 3 秒内就刷新，不处理好会让页面没法看）：
 *   1. 视频播放中不刷新，避免播放被打断；
 *   2. 展开中的文档重新拉正文（能看着内容长出来），但折叠状态保留；
 *   3. 页面切到后台就停轮询，回来立刻补一次。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, NConfigProvider, NInput, createDiscreteApi, darkTheme } from 'naive-ui'
import { renderMarkdown, renderNovel } from '@/components/drama/markdown'
import DramaThemeToggle from '@/components/drama/DramaThemeToggle.vue'
import { useDramaTheme } from '@/composables/useDramaTheme'
import {
  dramaFileUrl,
  dramaVideoUrl,
  getDramaChapter,
  getDramaDoc,
  getDramaOriginal,
  getSourceExtract,
  getSourceBinding,
  importPlotPilotNovel,
  listPlotPilotNovels,
  scanDramaAll,
  scanDramaFiles,
  scanDramaRecheck,
  scanDramaSource,
  startSourceExtract,
  stopSourceExtract,
  uploadSourceChunk,
  type PlotPilotNovel,
  type DramaGateIssue,
  type ScanAll,
  type ScanCell,
  type ScanCellState,
  type ScanFile,
  type ScanProject,
  type ScanRecheck,
  type ScanRow,
  type SourceChapter,
  type SourceBinding,
  type SourceExtractChapter,
  type SourceExtractRequest,
  type SourceExtractStatus,
  type SourceScan,
  type EpisodeMapItem
} from '@/api/drama'

/**
 * 主站没有全局 <n-message-provider>（组件库是 Element Plus），
 * 用 createDiscreteApi 单独挂一个轻提示实例，避免 useMessage() 报
 * "No outer <n-message-provider /> founded"。
 */
const { message: msg } = createDiscreteApi(['message'])
const { theme } = useDramaTheme()
const router = useRouter()

/** naive-ui 组件（输入框/按钮/弹窗）跟随本页明暗，色调走暖墨 + 钨丝琥珀 */
const naiveTheme = computed(() => (theme.value === 'dark' ? darkTheme : null))
const naiveOverrides = computed(() => {
  const dark = theme.value === 'dark'
  const accent = dark ? '#e6a15b' : '#b45309'
  return {
    common: {
      primaryColor: accent,
      primaryColorHover: dark ? '#f0b272' : '#9a4608',
      primaryColorPressed: dark ? '#cf8f4c' : '#833c07',
      primaryColorSuppl: accent,
      borderRadius: '8px',
      borderRadiusSmall: '6px',
      bodyColor: dark ? '#0f0e0c' : '#f8f6f0',
      cardColor: dark ? '#161512' : '#ffffff',
      modalColor: dark ? '#161512' : '#ffffff',
      popoverColor: dark ? '#1b1916' : '#ffffff',
      tableColor: dark ? '#121110' : '#ffffff',
      tableHeaderColor: dark ? '#161512' : '#f2eee6',
      inputColor: dark ? '#121110' : '#ffffff',
      hoverColor: dark ? 'rgba(236, 231, 221, 0.06)' : '#f5f1e9',
      borderColor: dark ? 'rgba(232, 226, 214, 0.16)' : '#e6e0d4',
      dividerColor: dark ? 'rgba(232, 226, 214, 0.10)' : '#efebe2',
      textColorBase: dark ? '#ece7dd' : '#1c1a16',
      textColor1: dark ? '#ece7dd' : '#1c1a16',
      textColor2: dark ? '#ada698' : '#4f4a41',
      textColor3: dark ? '#938b7e' : '#6f685c',
    },
    Button: {
      fontWeight: '500',
      textColorPrimary: dark ? '#1a1309' : '#ffffff',
      textColorHoverPrimary: dark ? '#1a1309' : '#ffffff',
      textColorPressedPrimary: dark ? '#1a1309' : '#ffffff',
      textColorFocusPrimary: dark ? '#1a1309' : '#ffffff',
    },
  }
})

const props = withDefaults(
  defineProps<{
    /** 固定到一个项目（内嵌模式）。不传 = 跨项目模式，左栏列出全部项目 */
    projectId?: string
    /** 只渲染哪个面板；内嵌时由外层标签页决定 */
    panel?: 'ep' | 'matrix' | 'files' | 'chapter'
    /** 内嵌：不渲染顶栏与左栏，外壳归外层页面 */
    embedded?: boolean
    /** 分集地图区间明细：用于标每章归属哪一集 EPxxx */
    mapItems?: EpisodeMapItem[]
  }>(),
  { projectId: '', panel: 'ep', embedded: false, mapItems: () => [] }
)

const emit = defineEmits<{
  /**
   * 「去处理这一集」：内嵌时外层切到流水线标签，跨项目页则跳到该项目页。
   * projectId 一并带出去，跨项目页才知道要跳到哪个项目。
   */
  (e: 'open-episode', episode: string, projectId: string): void
}>()

// ---------- 状态 ----------

const loading = ref(true)
const err = ref('')
const all = ref<ScanAll | null>(null)
const pid = ref(props.projectId || '')
const ep = ref('')
const view = ref<'ep' | 'matrix' | 'files' | 'chapter'>(props.panel)
const lastSync = ref('')
const live = ref(false)
const playing = ref(false)
const rechecking = ref(false)
const recheckResult = ref<ScanRecheck | null>(null)

// 文件视图单独懒加载：可能有几百个文件，不该拖慢首屏
const files = ref<ScanFile[]>([])
const filesFor = ref('')
const filesLoading = ref(false)
const fileQuery = ref('')
const fileKind = ref('all')

// 展开的文档正文：key = `ep__stage`
const openDocs = reactive<Record<string, boolean>>({})
const docState = reactive<Record<string, { mtime: number | null; text: string; loading: boolean }>>({})

const projects = computed(() => all.value?.projects || [])
const stageDefs = computed(() => all.value?.stages || [])
const project = computed<ScanProject | null>(
  () => projects.value.find((p) => p.id === pid.value) || null
)
const row = computed<ScanRow | null>(() => {
  const p = project.value
  if (!p) return null
  return p.rows.find((r) => r.episode === ep.value) || p.rows[0] || null
})
const epVideos = computed(() =>
  (project.value?.videos || []).filter((v) => v.episode === (row.value?.episode || ep.value))
)

// ---------- 文案 ----------

const STATE_LABEL: Record<ScanCellState, string> = {
  passed: '已通过',
  stale: '通过后改动',
  draft: '有内容未验',
  empty: '未开始',
  locked: '等上游'
}
const STATE_HINT: Record<ScanCellState, string> = {
  passed: '官方门禁通过，且通过后没再改过',
  stale: '门禁通过后文件又被改过，结论失效，需要重新过门禁',
  draft: '有内容但没通过门禁（可能没跑过）',
  empty: '还没有内容，该你动手了',
  locked: '上游阶段还没通过，先补上游'
}

const stageName = (id: string) => stageDefs.value.find((s) => s.id === id)?.name || id
const docKey = (c: ScanCell) => `${row.value?.episode || ''}__${c.stage}`

/**
 * 这一格自己的问题单。
 *
 * 严格按 stage 匹配，和后端 `mine_issues = i.stage == stage.id`、工作台导轨徽标
 * `stageBlockers` 保持一致。官方报错认不出文档归属时 stage 为空串，后端归到
 * other_issues（不拦门禁）—— 这里若用 `!i.stage ||` 宽松匹配，会把同一条问题
 * 算到矩阵每一格头上，行尾计数还会重复累加。
 * 老项目的 meta 里没有 issues 字段，拿到空数组，模板会退回纯文本。
 */
const cellIssues = (c: ScanCell): DramaGateIssue[] =>
  (c.gate?.issues || []).filter((i) => i.stage === c.stage)
const cellBlockers = (c: ScanCell) => cellIssues(c).filter((i) => i.level === 'blocker')
const cellAdvises = (c: ScanCell) => cellIssues(c).filter((i) => i.level !== 'blocker')

/**
 * 矩阵格的悬浮说明：阶段 · 状态，有问题单时把必须改的那几条列出来。
 *
 * 矩阵是内嵌模式下唯一渲染得到的看板形态（单集视图要非内嵌才有入口，而独立页已下线），
 * 所以问题单要在这里露出来，否则 scan 透传的 issues 没人看得到。
 * 老项目没有 issues 字段 → 退回「阶段 · 状态」，与改动前逐字一致。
 */
function cellTitle(c: ScanCell): string {
  const head = `${stageName(c.stage)} · ${STATE_LABEL[c.state]}`
  const blockers = cellBlockers(c)
  const advises = cellAdvises(c)
  const out = [head]
  if (blockers.length) {
    out.push('必须改：')
    for (const i of blockers.slice(0, 3)) {
      const ref = i.ref ? ` · ${i.ref}` : ''
      out.push(`${i.id}${ref}：${i.message}`)
      if (i.fix) out.push(`  改法：${i.fix}`)
    }
    if (blockers.length > 3) out.push(`还有 ${blockers.length - 3} 个必须改`)
  } else if (advises.length) {
    out.push(`门禁通过，但有 ${advises.length} 条建议：${advises[0].message}`)
  }
  // partial 模式下官方规则只核对已写的文档；没写的要说清楚，否则「通过」看着像全对
  if (c.gate?.missing?.length) out.push(`未核对（文档还没写）：${c.gate.missing.join('、')}`)
  return out.join('\n')
}

/** 这一集一共多少个必须改的问题单（跨阶段合计），给矩阵行尾的徽标用 */
const rowBlockers = (r: ScanRow): number =>
  r.cells.reduce((n, c) => n + cellBlockers(c).length, 0)

function fmtBytes(n?: number | null) {
  if (!n) return '—'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function fmtChars(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)
}

/** 项目卡上「卡在哪」：第一个有下一步的集 */
function stuckOf(p: ScanProject) {
  for (const r of p.rows) {
    if (r.next_action) return `${r.episode} · ${r.next_action.name}`
  }
  return p.error ? '扫描出错' : '全部通过'
}

function nowText() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// ---------- 数据加载 ----------

async function refresh(force = false) {
  // 播放中不刷新：重绘会把 <video> 顶掉，看到一半跳回开头
  if (playing.value && !force) return
  try {
    const d = await scanDramaAll()
    all.value = d
    err.value = ''
    live.value = true
    lastSync.value = nowText()

    if (!d.projects.length) {
      pid.value = ''
      ep.value = ''
      return
    }
    // 内嵌到某个项目页：项目以外部为准，不能让「第一个项目」把它顶掉
    if (props.projectId) {
      if (!d.projects.some((p) => p.id === props.projectId)) {
        err.value = `项目 ${props.projectId} 不在产出目录里（可能已被删除，或产出根不是这个）`
        return
      }
      pid.value = props.projectId
    } else if (!d.projects.some((p) => p.id === pid.value)) {
      pid.value = d.projects[0].id
    }
    const cur = d.projects.find((p) => p.id === pid.value)!
    if (!cur.rows.some((r) => r.episode === ep.value)) {
      ep.value = cur.rows[0]?.episode || ''
    }
    // 展开中的文档：文件变了就重拉正文，没变就不动（避免闪烁）
    for (const k of Object.keys(openDocs)) {
      if (!openDocs[k]) continue
      const [e, stage] = k.split('__')
      const r = cur.rows.find((x) => x.episode === e)
      const c = r?.cells.find((x) => x.stage === stage)
      if (c && docState[k] && docState[k].mtime !== c.mtime) void loadDoc(e, stage, c.mtime)
    }
    // 原著逐章清单：汇总指纹没变就不重拉（轮询只带汇总数字）
    void loadSource()
    // 逐章拆解的进度：在跑时跟着轮询，没在跑时只在章节指纹变了才重拉
    void loadExtract()
    // PlotPilot 写作进度：自带一分钟节流
    void loadBinding()
    /*
      文件清单是懒加载的（几百个文件不该跟着首屏一起拉），触发点在 watch(view) 上。
      但内嵌成「文件」标签时，view 的初值就是 files，watch 不会在挂载时触发，
      于是面板直接开在这页会一直是 0 个文件 —— 这里补一次。
    */
    if (view.value === 'files' && !filesLoading.value && filesFor.value !== pid.value) {
      void loadFiles()
    }
  } catch (e: any) {
    live.value = false
    err.value =
      e?.response?.data?.error ||
      e?.message ||
      '短剧服务不可达（cdzl-drama.service 是否在运行？）'
  } finally {
    loading.value = false
  }
}

async function loadDoc(episode: string, stage: string, mtime: number | null) {
  const k = `${episode}__${stage}`
  docState[k] = { mtime, text: '', loading: true }
  try {
    const d = await getDramaDoc(pid.value, stage, episode)
    docState[k] = { mtime, text: d.text || '', loading: false }
  } catch (e: any) {
    docState[k] = {
      mtime,
      text: `读取失败：${e?.response?.data?.error || e?.message || '未知错误'}`,
      loading: false
    }
  }
}

function toggleDoc(c: ScanCell) {
  const k = docKey(c)
  if (openDocs[k]) {
    openDocs[k] = false
    return
  }
  openDocs[k] = true
  if (!docState[k] || docState[k].text === '') void loadDoc(row.value!.episode, c.stage, c.mtime)
}

function pick(id: string) {
  pid.value = id
  const p = projects.value.find((x) => x.id === id)
  ep.value = p?.rows[0]?.episode || ''
  recheckResult.value = null
  files.value = []
  filesFor.value = ''
  if (view.value === 'files') void loadFiles()
  resetSource()
  if (view.value === 'chapter') view.value = 'ep'
  void loadSource()
  void loadExtract()
  void loadBinding()
}

async function loadFiles() {
  if (!pid.value) return
  filesLoading.value = true
  try {
    files.value = await scanDramaFiles(pid.value)
    filesFor.value = pid.value
  } catch (e: any) {
    msg.error(e?.response?.data?.error || '文件清单加载失败')
  } finally {
    filesLoading.value = false
  }
}

async function doRecheck() {
  if (!project.value || !row.value) return
  rechecking.value = true
  try {
    recheckResult.value = await scanDramaRecheck(project.value.id, row.value.episode)
    const r = recheckResult.value
    if (r.ok) msg.success(`${row.value.episode} 官方复核通过`)
    else msg.warning(`复核发现 ${r.errors.length} 个错误`)
  } catch (e: any) {
    msg.error(e?.response?.data?.error || '复核失败')
  } finally {
    rechecking.value = false
  }
}

// ---------- 实时 ----------

let timer: number | undefined

function startPolling() {
  stopPolling()
  timer = window.setInterval(() => {
    if (document.hidden) return
    void refresh()
  }, 3000)
}

function stopPolling() {
  if (timer) window.clearInterval(timer)
  timer = undefined
}

function onVisible() {
  if (!document.hidden) void refresh()
}

onMounted(async () => {
  await refresh(true)
  startPolling()
  document.addEventListener('visibilitychange', onVisible)
})

onBeforeUnmount(() => {
  stopPolling()
  document.removeEventListener('visibilitychange', onVisible)
})

watch(view, (v) => {
  if (v === 'files' && filesFor.value !== pid.value) void loadFiles()
})

// 外层标签页切换 → 换面板。内嵌时 view 的初值也来自 props.panel。
watch(
  () => props.panel,
  (v) => {
    if (v && view.value !== v) view.value = v
  }
)

// 外层换项目（比如从「全部项目」矩阵点进某个项目）→ 整套本地缓存作废重来
watch(
  () => props.projectId,
  (id) => {
    if (!id || id === pid.value) return
    pid.value = id
    ep.value = ''
    recheckResult.value = null
    files.value = []
    filesFor.value = ''
    resetSource()
    void refresh(true)
  }
)

/** 矩阵点一行：独立页就地切到单集；内嵌时交给外层去开流水线标签 */
function onPickRow(r: ScanRow) {
  if (props.embedded) {
    emit('open-episode', r.episode, pid.value)
    return
  }
  ep.value = r.episode
  view.value = 'ep'
  recheckResult.value = null
}

/** 章节视图「返回单集」：内嵌时外层切回流水线（而不是在本页切出只读单集看板）；独立页就地切回 */
function backToEpisode() {
  if (props.embedded) {
    emit('open-episode', ep.value, pid.value)
    return
  }
  view.value = 'ep'
}

// ---------- 矩阵 / 文件 ----------

const matrixCols = computed(() => `--cols:${stageDefs.value.length}`)

/** 某阶段有多少集通过——用来找瓶颈，比 8 条孤立色块更容易看出问题 */
function stageBar(stageId: string) {
  const rows = project.value?.rows || []
  return { passed: rows.filter((r) => r.cells.some((c) => c.stage === stageId && c.state === 'passed')).length }
}

const fileKinds = computed(() => {
  const set = new Set<string>()
  files.value.forEach((f) => set.add(f.ext || 'other'))
  return ['all', ...[...set].sort()]
})

const groupedFiles = computed(() => {
  const q = fileQuery.value.trim().toLowerCase()
  const rows = files.value.filter((f) => {
    if (fileKind.value !== 'all' && f.ext !== fileKind.value) return false
    if (!q) return true
    return f.rel.toLowerCase().includes(q)
  })
  const groups = new Map<string, ScanFile[]>()
  for (const f of rows) {
    const parts = f.rel.split('/')
    // 「剧集/EP001/剧本.md」按前两段分组；根目录文件自成一类
    const key = parts.length > 1 ? parts.slice(0, Math.min(2, parts.length - 1)).join('/') : '根目录'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(f)
  }
  return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))
})

/** 文件名 → 阶段名。看板上「剧本.md」不如「分集剧本」直观，且能一眼对上流水线 */
function fileStage(f: ScanFile) {
  if (f.ext !== 'md') return ''
  return stageDefs.value.find((s) => s.doc === f.name)?.name || ''
}

/** .md 文件点开在抽屉里看正文；图片视频直接开新窗口 */
function canPreview(f: ScanFile) {
  return f.ext === 'md' || ['mp4', 'mov', 'webm', 'png', 'jpg', 'jpeg'].includes(f.ext)
}

// ---------- 原著拆解：章节目录 ----------
//
// 回答「拆到第几章了、还剩多少」。四条规则：
//   1. 章数/标题/字数以 _index.json 为准，拆没拆以 ch-N-extract.md 在不在为准，
//      都由 sidecar 判定（source / srcList），这里不算第二套状态。
//   2. 逐章清单不随 3 秒轮询走：轮询只带汇总数字，汇总指纹（signature）变了才重拉清单。
//   3. 默认只显示当前章附近（±NEAR 章），前后各留一行「还有 N 章」按需展开；
//      搜索 / 只看未拆解时显示全部匹配项。
//   4. 正在看的那一章，文件变了（比如 AI 刚拆完）就自动重读，不用手动刷新。

const NEAR = 20

const srcOpen = ref(false)
const srcList = ref<SourceScan | null>(null)
const srcLoading = ref(false)
const srcQuery = ref('')
const srcTodoOnly = ref(false)
/** 默认窗口两侧额外展开的章数（只增不减，换项目归零） */
const srcPadLo = ref(0)
const srcPadHi = ref(0)
const srcAll = ref(false)
/** 正在看的章（seq） */
const chSeq = ref<number | null>(null)
const chDoc = reactive({ key: '', text: '', loading: false, error: '' })

const source = computed(() => project.value?.source || null)
const chapters = computed<SourceChapter[]>(() => srcList.value?.chapters || [])

/**
 * 章的叫法。原著标题自带章号（第N章）就用它；无序号的书不能把索引序号冒充成章号——
 * 《时空合成师》标题是「## 锚点觉醒」，索引第 3 行其实是全书第 1 章，写成「第3章」会误导。
 * 无序号时退回技能自己的文件编号 ch-N（提取文件就叫 ch-N-extract.md，对得上）。
 */
const srcHasNumbers = computed(() => chapters.value.some((c) => c.number !== null))
const chLabel = (c?: { seq: number; number: number | null }) => {
  if (!c) return ''
  if (c.number !== null && c.number !== undefined && srcHasNumbers.value) {
    return `第${c.number}${source.value?.chapter_unit || '章'}`
  }
  return `ch-${c.seq}`
}
/** 「当前第 N 章」：当前章的条目还没拉到时先按书有没有章号给个兜底叫法 */
const srcCurrentText = computed(() => {
  const cur = source.value?.current
  if (cur === null || cur === undefined) return ''
  return chLabel(chapters.value.find((c) => c.seq === cur) || { seq: cur, number: null })
})
const chKey = (c: SourceChapter) => `${c.seq}|${c.done ? 1 : 0}|${c.mtime_text || ''}`

/** 万字：长篇按「字」报数字太长（380356），按万字看更直观 */
function fmtCharsCn(n?: number | null) {
  if (!n) return '—'
  return n >= 10000 ? `${(n / 10000).toFixed(1)} 万字` : `${n} 字`
}

function resetSource() {
  srcQuery.value = ''
  srcTodoOnly.value = false
  srcPadLo.value = 0
  srcPadHi.value = 0
  srcAll.value = false
  chSeq.value = null
  chDoc.key = ''
  chDoc.text = ''
  chDoc.error = ''
  chDoc.loading = false
  bind.value = null
  bindAt = 0
  ex.status = null
  exKey = ''
}

async function loadSource() {
  const s = source.value
  const id = pid.value
  if (!id || !s || s.state !== 'ready') {
    srcList.value = null
    return
  }
  if (srcList.value && srcList.value.signature === s.signature) return
  srcLoading.value = true
  try {
    const d = await scanDramaSource(id)
    if (id !== pid.value) return
    srcList.value = d
    // 清单换了：正在看的章可能刚被拆完/重拆过，对一下再决定要不要重读
    syncChapterDoc()
  } catch (e: any) {
    msg.error(e?.response?.data?.error || e?.response?.data?.message || '章节目录加载失败')
  } finally {
    if (id === pid.value) srcLoading.value = false
  }
}

/** 只在「这一章的文件状态变了」时重读正文；轮询每 3 秒来一次，不能每次都重读 */
function syncChapterDoc() {
  const seq = chSeq.value
  if (seq === null) return
  const meta = chapters.value.find((c) => c.seq === seq)
  const key = meta ? chKey(meta) : `?${seq}`
  if (key === chDoc.key) return
  void loadChapterDoc()
}

async function loadChapterDoc() {
  const seq = chSeq.value
  const id = pid.value
  if (seq === null) return
  const meta = chapters.value.find((c) => c.seq === seq)
  chDoc.key = meta ? chKey(meta) : `?${seq}`
  chDoc.loading = true
  chDoc.error = ''
  chDoc.text = ''
  try {
    const d = await getDramaChapter(id, seq)
    if (id !== pid.value || seq !== chSeq.value) return
    chDoc.text = d.text || ''
  } catch (e: any) {
    if (id !== pid.value || seq !== chSeq.value) return
    chDoc.error = e?.response?.data?.error || e?.response?.data?.message || e?.message || '读取失败'
  } finally {
    if (id === pid.value && seq === chSeq.value) chDoc.loading = false
  }
}

function openChapter(seq: number) {
  srcOpen.value = true
  chSeq.value = seq
  view.value = 'chapter'
  ensureVisible(seq)
}

/** 窗口中心：当前章（全部拆完则停在最后一章）。选中章不在窗口内时靠 pad 补，不挪窗口 */
function srcCenterIndex(): number {
  const chs = chapters.value
  if (!chs.length) return 0
  const cur = source.value?.current ?? chs[chs.length - 1].seq
  const i = chs.findIndex((c) => c.seq === cur)
  return i < 0 ? 0 : i
}

/** 正在看的章跑出默认窗口（连续往后翻）时，把窗口补到能看见它 */
function ensureVisible(seq: number | null) {
  if (seq === null || srcAll.value) return
  const idx = chapters.value.findIndex((c) => c.seq === seq)
  if (idx < 0) return
  const c = srcCenterIndex()
  if (idx < c - NEAR - srcPadLo.value) srcPadLo.value = c - NEAR - idx + 5
  if (idx > c + NEAR + srcPadHi.value) srcPadHi.value = idx - (c + NEAR) + 5
}

function srcStep(delta: number) {
  const chs = chapters.value
  const i = chs.findIndex((c) => c.seq === chSeq.value)
  const to = chs[i + delta]
  if (!to) {
    msg.info(delta < 0 ? '已经是第一章' : '已经是最后一章')
    return
  }
  openChapter(to.seq)
}

/** 下一个未拆解的章：往后找，找不到再从头找，让「未拆的章」始终一键可达 */
function srcNextTodo() {
  const chs = chapters.value
  const cur = chSeq.value ?? -1
  const after = chs.find((c) => !c.done && c.seq > cur)
  const to = after || chs.find((c) => !c.done)
  if (!to) {
    msg.success('全书都已拆解')
    return
  }
  openChapter(to.seq)
}

function srcJumpCurrent() {
  const cur = source.value?.current
  if (cur === null || cur === undefined) {
    msg.success('全书都已拆解')
    return
  }
  srcPadLo.value = 0
  srcPadHi.value = 0
  srcAll.value = false
  srcQuery.value = ''
  srcTodoOnly.value = false
  openChapter(cur)
}

function toggleSrc(p: ScanProject) {
  if (p.id !== pid.value) pick(p.id)
  srcOpen.value = !srcOpen.value
}

/** 某章（索引 sequence）在分集地图里归属于哪一集 */
function epOfSeq(seq: number): EpisodeMapItem | undefined {
  return props.mapItems.find(
    (it) => it.start != null && it.end != null && seq >= it.start && seq <= it.end,
  )
}

const curEpItem = computed(() => (chSeq.value !== null ? epOfSeq(chSeq.value) : undefined))

function extractCurEpRange() {
  const it = curEpItem.value
  if (!it || it.start == null || it.end == null) return
  void runExtract(
    { from: it.start, to: it.end },
    `${it.episode_id} 所需区间（ch-${it.start}–ch-${it.end}）已开始拆解，已拆的章会自动跳过`,
  )
}

const srcFiltered = computed(() => {
  const q = srcQuery.value.trim().toLowerCase()
  const todo = srcTodoOnly.value
  if (!q && !todo) return chapters.value
  const num = /^\d+$/.test(q)
  const loose = chapters.value.filter((c) => {
    if (todo && c.done) return false
    if (!q) return true
    const label = String(c.number ?? c.seq)
    return (
      (num && label.includes(q)) ||
      c.title.toLowerCase().includes(q) ||
      String(c.seq) === q ||
      (q.startsWith('ep') && (epOfSeq(c.seq)?.episode_id || '').toLowerCase() === q)
    )
  })
  // 输入的是章号：精确命中就只留它（搜 58 不该被 158、258 淹没）
  if (num) {
    const exact = loose.filter((c) => String(c.number ?? c.seq) === q)
    if (exact.length) return exact
  }
  return loose
})

/** 搜索 / 只看未拆解 / 手点「显示全部」时不开窗口；否则只显示当前章附近 */
const srcWindowed = computed(
  () => !srcAll.value && !srcQuery.value.trim() && !srcTodoOnly.value
)
const srcFrom = computed(() => Math.max(0, srcCenterIndex() - NEAR - srcPadLo.value))
const srcTo = computed(() =>
  Math.min(chapters.value.length - 1, srcCenterIndex() + NEAR + srcPadHi.value)
)
const srcVisible = computed(() => {
  if (!srcWindowed.value) return srcFiltered.value
  return srcFiltered.value.slice(srcFrom.value, srcTo.value + 1)
})
const srcHiddenLo = computed(() => (srcWindowed.value ? srcFrom.value : 0))
const srcHiddenHi = computed(() =>
  srcWindowed.value ? chapters.value.length - 1 - srcTo.value : 0
)

const chMeta = computed(() => chapters.value.find((c) => c.seq === chSeq.value) || null)
const chIndex = computed(() => chapters.value.findIndex((c) => c.seq === chSeq.value))
/** 章标题：清单还没到时先用序号顶着，别让标题区空着 */
const chTitle = computed(() =>
  chLabel(chMeta.value || (chSeq.value !== null ? { seq: chSeq.value, number: null } : undefined))
)

// 看的章变了：重读原文与拆解，并把左栏目录滚到它那一行
watch(chSeq, async (seq) => {
  ensureVisible(seq)
  await nextTick()
  // 不用模板 ref：目录行在 v-for 里，ref 会被收成数组；全页只有一处 .dp-src-scroll，按类名找最稳
  document
    .querySelector(`.dp-src-scroll [data-seq="${seq}"]`)
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  void loadOriginal()
  void syncChapterDoc()
})

// ---------- 原文 / 拆解 ----------
//
// 「原著」页既要能看小说本身（原文），也要能看拆解出来的东西（拆解提取）。
// 两者是同一章的两份文本，用一组开关切换；默认停在原文 —— 拆到哪一章了，
// 得先能看到那一章写了什么。两份都由 sidecar 按 _index.json 的行号截，这里不算边界。

const chTab = ref<'original' | 'extract'>('original')
/** 章节视图自带的目录栏。内嵌到工坊时左栏不渲染，目录只能由这里提供，所以默认展开 */
const chToc = ref(props.embedded)
/** 章节头次要操作与详细信息展开开关（默认收起，把高度让给正文） */
const chMoreOpen = ref(false)
const chOrig = reactive({ key: '', text: '', loading: false, error: '', exists: false })

async function loadOriginal() {
  const seq = chSeq.value
  const id = pid.value
  const s = source.value
  if (seq === null) return
  // 原著文件或索引换了（比如刚同步了新章节）才重读；翻回同一章不重复请求
  const key = `${seq}|${s?.source_name || ''}|${s?.index_mtime_text || ''}`
  if (chOrig.key === key && (chOrig.text || chOrig.loading)) return
  chOrig.key = key
  chOrig.loading = true
  chOrig.error = ''
  chOrig.text = ''
  chOrig.exists = false
  try {
    const d = await getDramaOriginal(id, seq)
    if (id !== pid.value || seq !== chSeq.value) return
    chOrig.text = (d.body || d.text || '').replace(/\r/g, '')
    chOrig.exists = !!d.exists
  } catch (e: any) {
    if (id !== pid.value || seq !== chSeq.value) return
    chOrig.error = errText(e, '原文读取失败')
  } finally {
    if (id === pid.value && seq === chSeq.value) chOrig.loading = false
  }
}

watch(chTab, (tab) => {
  if (tab === 'original') void loadOriginal()
  else void syncChapterDoc()
})

// ---------- 逐章拆解 ----------
//
// 拆解是整本书的事，不属于任何一集：服务端在后台一章一章拆，页面只做三件事 ——
// 发起、轮询、停止。规则：
//   1. 状态只有服务端一份（.cdzl-extract.json），这里不自己数「拆到第几章」。
//   2. 没在跑时，只在章节汇总指纹变了（刚拆完一章 / 换了项目）才重拉状态；
//      在跑时跟着 3 秒轮询走。
//   3. 拆完一章，正在看的那一章会自动从「未拆解」变成「拆解」正文（syncChapterDoc）。
//   4. 「继续拆解」从当前进度所在章起、一次拆 N 章；N 选「全部」就一口气拆到书尾。

const EX_COUNTS = [
  { label: '10 章', value: 10 },
  { label: '20 章', value: 20 },
  { label: '50 章', value: 50 },
  { label: '全书', value: 0 }
]
const ex = reactive<{ status: SourceExtractStatus | null; busy: boolean; error: string }>({
  status: null,
  busy: false,
  error: ''
})
/** 「继续拆解」一次拆多少章；0 = 全书 */
const exCount = ref(20)
const exRunning = computed(() => !!ex.status?.running)
/** 这一轮已经拆完几章（含没通过的，按「已处理」算进度） */
const exProcessed = computed(() => {
  const s = ex.status
  if (!s) return 0
  return (s.done?.length || 0) + (s.failed?.length || 0) + (s.skipped?.length || 0)
})
const exPct = computed(() => {
  const s = ex.status
  if (!s || !s.total) return 0
  return Math.min(100, Math.round((exProcessed.value / s.total) * 100))
})
const exFailedOf = (seq: number | null): SourceExtractChapter | undefined =>
  seq === null ? undefined : ex.status?.failed?.find((f) => f.seq === seq)
let exKey = ''

async function loadExtract(force = false) {
  const id = pid.value
  const s = source.value
  if (!id || !s || s.state !== 'ready') {
    ex.status = null
    exKey = ''
    return
  }
  const key = `${id}|${s.signature}|${exRunning.value ? 'r' : ''}`
  if (!force && key === exKey) return
  exKey = key
  try {
    const d = await getSourceExtract(id)
    if (id !== pid.value) return
    ex.status = d
    ex.error = ''
  } catch (e: any) {
    if (id !== pid.value) return
    // 老版本 sidecar 没有这个接口：不弹错误，只是不显示拆解入口
    ex.error = errText(e, '拆解状态读取失败')
  }
}

async function runExtract(body: SourceExtractRequest, fallback: string) {
  const id = pid.value
  if (!id || ex.busy) return
  ex.busy = true
  try {
    const d = await startSourceExtract(id, body)
    if (id !== pid.value) return
    ex.status = d
    ex.error = ''
    exKey = ''
    msg.success(d.running ? '已开始拆解，可以离开这个页面，拆解在后台继续' : fallback)
  } catch (e: any) {
    msg.error(errText(e, fallback))
  } finally {
    if (id === pid.value) ex.busy = false
  }
}

/** 拆当前正在看的这一章（已拆的会重拆） */
function extractThis() {
  const seq = chSeq.value
  if (seq === null) return
  void runExtract({ from: seq, to: seq, overwrite: !!chMeta.value?.done }, '这一章已开始拆解')
}

/** 从当前进度所在章起，往后拆 exCount 章 */
function extractMore() {
  const cur = source.value?.current ?? chSeq.value
  if (cur === null || cur === undefined) {
    msg.success('全书都已拆解')
    return
  }
  const n = exCount.value
  void runExtract(n ? { from: cur, count: n } : { from: cur, count: 2000 }, '已开始拆解')
}

async function extractStop() {
  const id = pid.value
  if (!id) return
  try {
    await stopSourceExtract(id)
    if (id === pid.value) exKey = ''
    await loadExtract(true)
  } catch (e: any) {
    msg.error(errText(e, '停止失败'))
  }
}

// ---------- 与 PlotPilot 的绑定：写作进度 / 新章节 ----------
//
// 原著是 PlotPilot 导入的时，项目就与那本小说绑定（索引的 origin 里记着 novel_id）。
// 这里每分钟对一次进度：PlotPilot 续写了几章，「同步最新章节」才有东西可同步，
// 不同步的话新章节拆不到 —— 提示要早于用户发现「怎么少了几章」。

const BIND_INTERVAL = 60 * 1000
const bind = ref<SourceBinding | null>(null)
let bindAt = 0

async function loadBinding(force = false) {
  const id = pid.value
  const cur = ppCurrentId.value
  if (!id || !cur) {
    bind.value = null
    bindAt = 0
    return
  }
  if (!force && bind.value && bind.value.novel_id === cur && Date.now() - bindAt < BIND_INTERVAL) return
  bindAt = Date.now()
  try {
    const d = await getSourceBinding(id)
    if (id !== pid.value) return
    bind.value = d
  } catch {
    // 拉不到 PlotPilot 进度不影响看原著；下一次轮询再试
    if (id === pid.value) bindAt = 0
  }
}

/** 写作进度一句话：已写几章 / 目标几章 + 阶段 */
const bindProgress = computed(() => {
  const b = bind.value
  if (!b || !b.available) return ''
  const target = b.target_chapters ? ` / 目标 ${b.target_chapters} 章` : ''
  const stage = PP_STAGE[b.stage || ''] || b.stage || ''
  return `已写 ${b.written ?? 0} 章${target}${stage ? ` · ${stage}` : ''}`
})
/** 自动写作的运行状态（PlotPilot 的 autopilot） */
const BIND_AUTO: Record<string, string> = {
  running: '自动写作中',
  stopped: '已停止',
  paused: '已暂停',
  completed: '已完结',
  error: '出错',
}
const bindAutoText = computed(() => {
  const s = bind.value?.autopilot_status || ''
  return s ? BIND_AUTO[s] || s : ''
})

// ---------- 导入原著 ----------
//
// 两条入口：
//   1. 从 PlotPilot 导入 —— PlotPilot 写完的小说都在同一台机器上，选一本即可；
//      同一本书再点一次就是「同步最新章节」（已拆的章节照旧对得上）。
//   2. 导入外部小说 —— 选一个 .txt / .md 文件。后端请求体有 100KB 上限，
//      整本书在浏览器里切片逐片上传，最后一片到达时服务端才落盘、建章节索引。
// 规则：
//   1. 文件在浏览器里先解码（UTF-8 / UTF-16 / GBK 都认），服务端只收纯文本。
//   2. 项目里已经有原著时，换一本书必须二次确认（服务端回 409，这里再带 confirm 重发）。
//   3. 导入成功后清掉本地的目录缓存重新拉取，并落在第一章。

const UPLOAD_CHUNK = 20000 // 每片 2 万字（约 60KB），留足后端 100KB 的余量

const impOpen = ref(false)
const impTab = ref<'plotpilot' | 'file'>('plotpilot')
const ppNovels = ref<PlotPilotNovel[]>([])
const ppLoading = ref(false)
const ppErr = ref('')
const ppQuery = ref('')
/** 正在导入：PlotPilot 小说 id，或 'file' */
const impBusy = ref('')
/** 服务端要求二次确认（要换掉项目里已有的原著） */
const impConflict = ref<{ message: string; retry: () => void } | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
/** 上传进度：已传片数 / 总片数 */
const upDone = ref(0)
const upTotal = ref(0)
const upName = ref('')
/** 待确认替换的文件：确认后要整本重传 */
let pendingFile: File | null = null

/** 现在这本原著对应的 PlotPilot 小说 id（不是 PlotPilot 来源时为空） */
const ppCurrentId = computed(() =>
  source.value?.origin?.kind === 'plotpilot' ? source.value.origin?.novel_id || '' : ''
)

const PP_STAGE: Record<string, string> = {
  completed: '已完结',
  reviewing: '审核中',
  drafting: '写作中',
  generating: '写作中',
  published: '已发布'
}

const ppFiltered = computed(() => {
  const q = ppQuery.value.trim().toLowerCase()
  if (!q) return ppNovels.value
  return ppNovels.value.filter(
    (n) => n.title.toLowerCase().includes(q) || (n.author || '').toLowerCase().includes(q)
  )
})

/** 接口报错时取一句人话：sidecar 的 error → 后端的 message → axios 的 message */
function errText(e: any, fallback: string) {
  const d = e?.response?.data
  return d?.error || d?.message || e?.message || fallback
}

function openImport(tab: 'plotpilot' | 'file' = 'plotpilot') {
  impOpen.value = true
  impTab.value = tab
  impConflict.value = null
  if (tab === 'plotpilot' && !ppNovels.value.length) void loadNovels()
}

function closeImport() {
  if (impBusy.value) return
  impOpen.value = false
  impConflict.value = null
  pendingFile = null
  upDone.value = 0
  upTotal.value = 0
}

async function loadNovels(force = false) {
  ppLoading.value = true
  ppErr.value = ''
  try {
    const d = await listPlotPilotNovels(force)
    ppNovels.value = d?.novels || []
  } catch (e: any) {
    ppErr.value = errText(e, '读取 PlotPilot 小说清单失败')
  } finally {
    ppLoading.value = false
  }
}

/** 导入成功后的收尾：提示 → 清本地目录缓存 → 重拉 → 落在第一章 */
async function afterImport(r: any, fallbackTitle: string) {
  impOpen.value = false
  impConflict.value = null
  pendingFile = null
  upDone.value = 0
  upTotal.value = 0
  const title = r?.origin?.title || r?.source_name || fallbackTitle
  if (r?.added && r.added < (r.chapter_count || 0)) {
    msg.success(`《${title}》已同步 ${r.added} 章新内容，全书 ${r.chapter_count} 章`)
  } else if (r?.replaced) {
    msg.success(`已换成《${title}》，共 ${r.chapter_count} 章`)
  } else {
    msg.success(`已导入《${title}》，共 ${r.chapter_count} 章`)
  }
  const notes: string[] = [...(r?.warnings || []), ...(r?.problems || [])]
  if (notes.length) msg.warning(notes.slice(0, 2).join('；'), { duration: 8000 })

  resetSource()
  chTab.value = 'original'
  // 目录缓存清空后由 refresh 重拉；章号也归零了，
  // 下面「原著标签页自动落在某一章」的 watch 会在新目录到达后把页面带到第一章
  srcList.value = null
  await refresh(true)
}

/** 把 409（要换掉已有原著）变成弹窗里的二次确认，其余错误直接提示 */
function importFailed(e: any, retry: () => void) {
  if (e?.response?.status === 409) {
    impConflict.value = { message: errText(e, '这个项目已经有原著了，换书需要确认。'), retry }
    return
  }
  msg.error(errText(e, '导入失败'))
}

async function doImportPlotPilot(n: PlotPilotNovel, confirm = false) {
  if (impBusy.value) return
  impBusy.value = n.id
  impConflict.value = null
  try {
    const r = await importPlotPilotNovel(pid.value, n.id, confirm)
    await afterImport(r, n.title)
    // 同步完立刻对一次进度：新章节数应该归零
    await loadBinding(true)
  } catch (e: any) {
    importFailed(e, () => void doImportPlotPilot(n, true))
  } finally {
    impBusy.value = ''
  }
}

/**
 * 浏览器里把文件解码成文本。
 * 带 BOM 的按 BOM 走；其余先按严格 UTF-8 试，失败再按 GB18030（国内小说 txt 多半是 GBK）。
 * 解不出来也不卡死，按 UTF-8 容错解码，交给服务端判断内容是否可用。
 */
async function decodeFile(buf: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buf)
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(buf.slice(3))
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buf.slice(2))
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(buf.slice(2))
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    /* 不是合法 UTF-8，换编码再试 */
  }
  try {
    return new TextDecoder('gb18030').decode(buf)
  } catch {
    return new TextDecoder('utf-8').decode(buf)
  }
}

async function uploadFile(file: File, confirm = false) {
  if (impBusy.value) return
  impBusy.value = 'file'
  impConflict.value = null
  try {
    if (file.size > 150 * 1024 * 1024) throw new Error('文件超过 150MB，请先拆分成几卷再导入')
    const text = await decodeFile(await file.arrayBuffer())
    if (!text.trim()) throw new Error('文件内容是空的')
    upName.value = file.name
    upTotal.value = Math.max(1, Math.ceil(text.length / UPLOAD_CHUNK))
    upDone.value = 0
    // 服务端只认同一本书的连续分片，中途换文件会拼成一本残书，所以每本书一个独立的 upload_id
    const uploadId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    let result: any = null
    for (let seq = 0; ; seq++) {
      const from = seq * UPLOAD_CHUNK
      const last = from + UPLOAD_CHUNK >= text.length
      const r = await uploadSourceChunk(pid.value, {
        upload_id: uploadId,
        name: file.name,
        seq,
        text: text.slice(from, from + UPLOAD_CHUNK),
        last,
        confirm
      })
      if (last) {
        result = r
        break
      }
      upDone.value = seq + 1
    }
    await afterImport(result, file.name)
  } catch (e: any) {
    // 要换掉已有原著：整本重传，确认后再发一遍
    pendingFile = file
    importFailed(e, () => {
      if (pendingFile) void uploadFile(pendingFile, true)
    })
  } finally {
    impBusy.value = ''
  }
}

function onPickFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void uploadFile(file)
}

/**
 * 内嵌成「原著」标签时没有左栏章节目录可点，进来必须自己落在某一章上，
 * 否则面板一片空白。优先落在当前进度那一章（没拆完的话正好是下一章），
 * 全拆完或没进度就落第一章。
 */
watch(
  [() => props.panel, view, chapters, () => source.value?.current],
  () => {
    if (view.value !== 'chapter' || chSeq.value !== null) return
    const chs = chapters.value
    if (!chs.length) return
    const cur = source.value?.current
    const hit = cur === null || cur === undefined ? undefined : chs.find((c) => c.seq === cur)
    openChapter((hit || chs[0]).seq)
  },
  { immediate: true }
)
</script>

<template>
  <n-config-provider :theme="naiveTheme" :theme-overrides="naiveOverrides">
  <div class="dp drama-root" :class="{ embedded }" :data-drama-theme="theme">

      <!-- ---------- 左：项目条 + 原著章节目录（内嵌时由外层提供外壳，不渲染） ---------- -->
        <aside v-if="!embedded" class="dp-rail">
          <div class="dp-rail-hd">项目 <span>{{ projects.length }}</span></div>
          <div class="dp-rail-cards">
            <template v-for="p in projects" :key="p.id">
              <button
                class="dp-pcard"
                :class="{ on: p.id === pid }"
                @click="pick(p.id)"
              >
                <div class="dp-pc-t">{{ p.title }}</div>
                <div class="dp-pc-m">
                  {{ p.summary.episode_count }} 集 · {{ p.summary.passed }}/{{ p.summary.cells }} 阶段
                  <template v-if="p.source?.state === 'ready'">
                    · 原著 {{ p.source.done }}/{{ p.source.chapter_count }} 章
                  </template>
                </div>
                <div class="dp-pc-bar"><i :style="{ width: (p.summary.progress * 100).toFixed(1) + '%' }" /></div>
                <div class="dp-pc-next" :class="{ warn: !!p.summary.stale }">{{ stuckOf(p) }}</div>
              </button>

              <!--
                二级菜单：原著拆解。项目 → 原著拆解 → 章节，三级树。
                只在导入过原著的项目下出现；章节清单只跟随当前项目展开。
              -->
              <div v-if="p.source" class="dp-src" :class="{ on: p.id === pid, open: p.id === pid && srcOpen }">
                <button class="dp-src-hd" @click="toggleSrc(p)">
                  <span class="dp-caret">›</span>
                  <span class="dp-src-name">原著拆解</span>
                  <template v-if="p.source.state === 'ready'">
                    <span class="dp-src-n">{{ p.source.done }}<em>/{{ p.source.chapter_count }}</em></span>
                    <span class="dp-src-pct">{{ (p.source.progress * 100).toFixed(0) }}%</span>
                  </template>
                  <span v-else class="dp-src-state">{{ p.source.state === 'unindexed' ? '未建索引' : '索引异常' }}</span>
                </button>
                <div v-if="p.source.state === 'ready'" class="dp-src-bar">
                  <i :style="{ width: (p.source.progress * 100).toFixed(1) + '%' }" />
                </div>

                <template v-if="p.id === pid && srcOpen">
                  <div v-if="p.source.state === 'unindexed'" class="dp-src-hint">
                    原著已放进项目，但还没建章节索引。先跑 <code>novel_index.py index</code>。
                    <template v-if="p.source.orphans"><br />已有 {{ p.source.orphans }} 个提取文件对不上章节。</template>
                  </div>
                  <div v-else-if="p.source.state === 'broken'" class="dp-src-hint bad">
                    <div v-for="(t, i) in p.source.problems.slice(0, 3)" :key="i">{{ t }}</div>
                    <div>索引读不出，无法列章节。重建 <code>_index.json</code> 后会自动恢复。</div>
                  </div>
                  <template v-else>
                    <div class="dp-src-sum">
                      <span>已拆 <b>{{ p.source.done }}</b> 章 · 剩 <b>{{ p.source.remaining }}</b> 章</span>
                      <span>约 {{ fmtCharsCn(p.source.remaining_chars) }} 未拆</span>
                      <span v-if="p.source.estimate" :title="`计划 ${p.source.estimate.episodes} 集 × ${p.source.estimate.target_seconds}s，每集约消化 ${p.source.estimate.per_ep_low}–${p.source.estimate.per_ep_high} 章`">
                        建议拆到约 {{ p.source.estimate.low }}–{{ p.source.estimate.high }} 章
                      </span>
                    </div>
                    <div class="dp-src-tools">
                      <n-input
                        v-model:value="srcQuery"
                        size="tiny"
                        placeholder="章号 / 标题"
                        clearable
                      />
                      <button
                        class="dp-src-fl"
                        :class="{ on: srcTodoOnly }"
                        title="只看还没拆解的章"
                        @click="srcTodoOnly = !srcTodoOnly"
                      >
                        只看未拆
                      </button>
                    </div>
                    <div class="dp-src-scroll">
                      <button v-if="srcHiddenLo" class="dp-src-more" @click="srcPadLo += 40">
                        ▲ 前面还有 {{ srcHiddenLo }} 章
                      </button>
                      <button
                        v-for="c in srcVisible"
                        :key="c.seq"
                        :data-seq="c.seq"
                        class="dp-ch"
                        :class="{ done: c.done, cur: c.seq === p.source.current, sel: c.seq === chSeq }"
                        :title="`${chLabel(c)} ${c.title} · ${c.done ? '已拆解 ' + (c.mtime_text || '') : '未拆解'} · 原文 ${fmtCharsCn(c.chars)}`"
                        @click="openChapter(c.seq)"
                      >
                    <span class="dp-ch-n">{{ c.number ?? c.seq }}</span>
                    <span class="dp-ch-t">{{ c.title || '（无标题）' }}</span>
                    <span v-if="epOfSeq(c.seq)" class="dp-ch-ep" :title="`本章归属 ${epOfSeq(c.seq)!.episode_id}`">{{ epOfSeq(c.seq)!.episode_id }}</span>
                    <span v-if="c.seq === p.source.current" class="dp-ch-cur" title="当前进度：下一章拆这里">当前</span>
                      </button>
                      <button v-if="srcHiddenHi" class="dp-src-more" @click="srcPadHi += 40">
                        ▼ 后面还有 {{ srcHiddenHi }} 章
                      </button>
                      <button
                        v-if="srcWindowed && (srcHiddenLo || srcHiddenHi)"
                        class="dp-src-more all"
                        @click="srcAll = true"
                      >
                        显示全部 {{ p.source.chapter_count }} 章
                      </button>
                      <div v-if="!srcVisible.length" class="dp-src-hint">
                        {{ srcTodoOnly && !srcQuery.trim() ? '没有未拆解的章了。' : '没有匹配的章节。' }}
                      </div>
                      <div v-if="p.source.orphans" class="dp-src-hint">
                        另有 {{ p.source.orphans }} 个提取文件在索引里找不到对应章节。
                      </div>
                    </div>
                  </template>
                </template>
              </div>
            </template>
            <div v-if="!projects.length && !loading" class="dp-rail-empty">还没有项目</div>
          </div>
        </aside>

        <!-- ---------- 右：主区 ---------- -->
        <div class="dp-main" :class="{ 'ch-mode': view === 'chapter' }">
          <div v-if="err" class="dp-err">{{ err }}</div>

          <template v-if="project">
            <!-- 顶栏（内嵌时由外层页面提供，不渲染） -->
            <header v-if="!embedded" class="dp-top">
              <div class="dp-top-l">
                <h1>{{ project.title }}</h1>
                <div class="dp-chips">
                  <span v-if="project.project_id">{{ project.project_id }}</span>
                  <span v-if="project.format?.aspect_ratio">{{ project.format.aspect_ratio }}</span>
                  <span v-if="project.format?.episode_count">共 {{ project.format.episode_count }} 集</span>
                  <span v-if="project.brief?.genre">{{ project.brief.genre }}</span>
                </div>
              </div>
              <div class="dp-top-r">
                <DramaThemeToggle />
                <div class="dp-eps">
                  <button
                    v-for="r in project.rows"
                    :key="r.episode"
                    class="dp-ep"
                    :class="{ on: r.episode === (row?.episode || '') }"
                    @click="(ep = r.episode), (recheckResult = null)"
                  >
                    {{ r.episode }}
                  </button>
                </div>
                <div class="dp-views">
                  <button :class="{ on: view === 'ep' }" @click="view = 'ep'">单集</button>
                  <button :class="{ on: view === 'matrix' }" @click="view = 'matrix'">全部集</button>
                  <button :class="{ on: view === 'files' }" @click="view = 'files'">文件</button>
                </div>
                <span class="dp-live" :class="{ off: !live }" :title="live ? '每 3 秒自动刷新' : '连接断开'">
                  <i />{{ live ? '实时' : '离线' }} {{ lastSync }}
                </span>
                <n-button
                  v-if="view === 'ep' && all?.allow_recheck"
                  size="tiny"
                  :loading="rechecking"
                  @click="doRecheck"
                >
                  复核本集
                </n-button>
                <!--
                  这页已挂到门户应用菜单（与 Hermes 同级），console 侧栏不再有它。
                  从门户点进来的人在这里找不到上级导航，所以显式给一个出口，
                  告知"你不是在 console 内部，这一页属于门户"。
                -->
                <a
                  class="dp-portal"
                  href="https://cdzl.cloud/"
                  title="返回 CDZL 门户（本页由门户「短剧进度」进入）"
                >
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M14 4h6v6" />
                    <path d="M20 4l-8.5 8.5" />
                    <path d="M19 14.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4.5" />
                  </svg>
                  返回门户
                </a>
                <!--
                  返回短剧工坊（/drama 创作列表）。
                  看板是只读的观察页，动手的地方在工坊；从工坊进来看板的人
                  看完得能原路回去，不然只能靠浏览器后退。
                  用 router.push 而不是 <a href>：站内路由跳转不重载页面，
                  不用重新握手、重新拉全量数据。
                -->
                <button
                  class="dp-back"
                  title="返回短剧工坊（项目列表）"
                  @click="router.push('/drama')"
                >
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M19 12H5" />
                    <path d="M12 19l-7-7 7-7" />
                  </svg>
                  返回工坊
                </button>
              </div>
            </header>

            <!-- 指标条 -->
            <div v-if="view !== 'chapter'" class="dp-stats" :class="{ six: source?.state === 'ready' }">
              <div class="dp-stat">
                <b>{{ (project.summary.progress * 100).toFixed(0) }}%</b>
                <span>总进度</span>
              </div>
              <div class="dp-stat">
                <b>{{ project.summary.passed }}<em>/{{ project.summary.cells }}</em></b>
                <span>阶段通过</span>
              </div>
              <div class="dp-stat" :class="{ bad: project.summary.stale > 0 }">
                <b>{{ project.summary.stale }}</b>
                <span>需重过门禁</span>
              </div>
              <div class="dp-stat">
                <b>{{ project.summary.complete_episodes }}<em>/{{ project.summary.episode_count }}</em></b>
                <span>整集完成</span>
              </div>
              <div class="dp-stat">
                <b>{{ project.summary.video_count }}</b>
                <span>成片 · {{ fmtBytes(project.summary.video_bytes) }}</span>
              </div>
              <!-- 原著拆解：拆到第几章、还剩多少字。没导入原著的项目不占格子 -->
              <div v-if="source?.state === 'ready'" class="dp-stat src">
                <b>{{ source.done }}<em>/{{ source.chapter_count }}</em></b>
                <span>
                  原著拆解 · 剩 {{ fmtCharsCn(source.remaining_chars) }}
                  <template v-if="srcCurrentText">
                    <br />当前 {{ srcCurrentText }}
                  </template>
                </span>
              </div>
            </div>

            <!-- ---------- 单集 ---------- -->
            <div v-if="view === 'ep' && row" class="dp-board">
              <div class="dp-pipe-col">
                <!-- 流程条 -->
                <div class="dp-stepper">
                  <div class="dp-st-side">流程</div>
                  <div class="dp-steps">
                    <button
                      v-for="(c, i) in row.cells"
                      :key="c.stage"
                      class="dp-step"
                      :class="[c.state, { next: row.next_action?.stage === c.stage }]"
                      :title="stageName(c.stage) + ' · ' + STATE_LABEL[c.state]"
                      @click="toggleDoc(c)"
                    >
                      <span class="dp-sd">{{ c.state === 'passed' ? '✓' : i + 1 }}</span>
                    </button>
                  </div>
                  <div class="dp-st-side cur">
                    当前 <b>{{ row.next_action?.name || '已完成' }}</b>
                  </div>
                </div>

                <!-- 流水线 -->
                <div class="dp-pipe">
                  <div
                    v-for="c in row.cells"
                    :key="c.stage"
                    class="dp-prow"
                    :class="[c.state, { open: openDocs[docKey(c)] }]"
                  >
                    <div class="dp-pr-hd" @click="toggleDoc(c)">
                      <span class="dp-dot" />
                      <span class="dp-pr-name">
                        {{ stageName(c.stage) }}
                        <em v-if="stageDefs.find((s) => s.id === c.stage)?.optional">可选</em>
                      </span>
                      <span v-if="!c.conflict" class="dp-badge">{{ STATE_LABEL[c.state] }}</span>
                      <span v-else class="dp-badge conflict" title="门禁记录说已通过，但文档已经不在了（被删或没同步）">文件缺失</span>
                      <span class="dp-pr-meta">
                        <template v-if="c.chars">{{ fmtChars(c.chars) }} 字</template>
                        <template v-if="c.entry_prefix && c.entries"> · {{ c.entries }} 条</template>
                        <template v-if="!c.chars">—</template>
                      </span>
                      <span class="dp-pr-time">{{ c.mtime_text || '' }}</span>
                      <span class="dp-pr-arrow">›</span>
                    </div>

                    <!-- 门禁：结构化问题单优先（编号 / 定位 / 悬浮给改法），老数据退回纯文本 -->
                    <div v-if="cellBlockers(c).length" class="dp-gate">
                      <div
                        v-for="(it, i) in cellBlockers(c).slice(0, 2)"
                        :key="it.id + '|' + it.ref + '|' + i"
                        class="dp-gate-row"
                        :title="it.fix ? '改法：' + it.fix : it.message"
                      >
                        <code class="dp-gate-id">{{ it.id }}</code>
                        <span v-if="it.ref" class="dp-gate-ref">{{ it.ref }}</span>
                        <span class="dp-gate-msg">{{ it.message }}</span>
                      </div>
                      <div v-if="cellBlockers(c).length > 2" class="dp-gate-more">
                        还有 {{ cellBlockers(c).length - 2 }} 个必须改
                      </div>
                    </div>
                    <div v-else-if="cellAdvises(c).length" class="dp-gate ok">
                      门禁通过，但有 {{ cellAdvises(c).length }} 条建议：{{ cellAdvises(c)[0].message }}
                    </div>
                    <div v-else-if="c.gate?.reasons?.length" class="dp-gate">
                      <span v-for="(r, i) in c.gate.reasons.slice(0, 3)" :key="i">{{ r }}</span>
                    </div>
                    <div v-else-if="c.gate?.ok && c.gate.warnings?.length" class="dp-gate ok">
                      门禁通过，但有 {{ c.gate.warnings.length }} 条提醒：{{ c.gate.warnings[0] }}
                    </div>
                    <div v-if="c.gate?.missing?.length" class="dp-gate-miss">
                      未核对：{{ c.gate.missing.join('、') }}
                    </div>

                    <!-- 展开的正文 -->
                    <div v-if="openDocs[docKey(c)]" class="dp-doc">
                      <div v-if="docState[docKey(c)]?.loading" class="dp-doc-loading">读取中…</div>
                      <div v-else-if="!docState[docKey(c)]?.text" class="dp-doc-loading">
                        还没有内容（{{ c.doc }}）
                      </div>
                      <div
                        v-else
                        class="dp-md"
                        v-html="renderMarkdown(docState[docKey(c)].text)"
                      />
                    </div>
                  </div>
                </div>

                <!-- 复核结果 -->
                <div v-if="recheckResult" class="dp-recheck">
                  <div class="dp-rc-hd">
                    <b>{{ recheckResult.ok ? '官方复核通过' : `发现 ${recheckResult.errors.length} 个错误` }}</b>
                    <span>{{ recheckResult.episode }}</span>
                    <button class="dp-x" @click="recheckResult = null">关闭</button>
                  </div>
                  <div v-if="Object.keys(recheckResult.stages).length" class="dp-rc-body">
                    <div v-for="(v, k) in recheckResult.stages" :key="k" class="dp-rc-stage">
                      <b>{{ stageName(String(k)) }}</b>
                      <div v-for="(e, i) in v.errors" :key="'e' + i" class="err">{{ e }}</div>
                      <div v-for="(w, i) in v.warnings" :key="'w' + i" class="warn">{{ w }}</div>
                    </div>
                  </div>
                  <div v-if="recheckResult.unattributed.errors.length" class="dp-rc-stage">
                    <b>整集性问题</b>
                    <div v-for="(e, i) in recheckResult.unattributed.errors" :key="i" class="err">{{ e }}</div>
                  </div>
                  <div v-if="recheckResult.ok && !Object.keys(recheckResult.stages).length" class="dp-rc-ok">
                    官方校验脚本没有报出任何问题。
                  </div>
                </div>
              </div>

              <!-- 右栏 -->
              <div class="dp-side">
                <!-- 下一步 -->
                <div class="dp-next">
                  <div class="dp-nx-hd">下一步</div>
                  <template v-if="row.next_action">
                    <div class="dp-nx-t">{{ row.next_action.name }}</div>
                    <div class="dp-nx-d clamp" :title="row.next_action.hint">{{ row.next_action.hint }}</div>
                    <div class="dp-nx-m">
                      <span :class="'st ' + row.next_action.state">{{ STATE_LABEL[row.next_action.state] }}</span>
                      <span>{{ row.next_action.doc }}</span>
                    </div>
                  </template>
                  <div v-else class="dp-nx-done">本集 8 个阶段全部通过。</div>
                  <!-- 跨项目页：看完了要能直接进去干活，不然只能退回列表再点一遍 -->
                  <button
                    v-if="!projectId"
                    class="dp-nx-go"
                    @click="emit('open-episode', row.episode, project.id)"
                  >
                    去处理这一集 ›
                  </button>
                </div>

                <!-- 成片墙 -->
                <div class="dp-sec">
                  <div class="dp-sec-hd">
                    成片 <span>{{ epVideos.length }}</span>
                  </div>
                  <div v-if="epVideos.length" class="dp-films">
                    <div v-for="v in epVideos" :key="v.name" class="dp-film">
                      <video
                        controls
                        preload="metadata"
                        :poster="v.thumb ? dramaFileUrl(project.id, v.thumb) : undefined"
                        :src="v.location === 'local' ? dramaFileUrl(project.id, v.file) : dramaVideoUrl(v.episode, v.name)"
                        @play="playing = true"
                        @pause="playing = false"
                        @ended="playing = false"
                      />
                      <div class="dp-film-m">
                        <span class="dp-film-n">{{ v.name }}</span>
                        <span v-if="v.size">{{ fmtBytes(v.size) }}</span>
                      </div>
                    </div>
                  </div>
                  <div v-else class="dp-empty">
                    本集还没有成片。视频提示词通过后，用 <code>tools/h3_video.py</code> 出片，
                    再跑 <code>tools/publish_manifest.py</code> 登记。
                  </div>
                </div>

                <!-- 镜头清单 -->
                <div v-if="row.shots.length" class="dp-sec">
                  <div class="dp-sec-hd">
                    镜头 <span>{{ row.shots.filter((s) => s.has_video).length }}/{{ row.shots.length }} 已出片</span>
                  </div>
                  <div class="dp-shots">
                    <div v-for="s in row.shots" :key="s.id" class="dp-shot" :class="{ done: s.has_video }">
                      <span class="dp-shot-id">{{ s.id.replace(/^SHOT-/, '') }}</span>
                      <span class="dp-shot-n">{{ s.name }}</span>
                      <span class="dp-shot-v">{{ s.has_video ? '已出片' : '待出片' }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- ---------- 全部集 ---------- -->
            <div v-else-if="view === 'matrix'" class="dp-matrix">
              <div class="dp-mx-hd">
                <b>全部集</b>
                <span>{{ project.rows.length }} 集 × {{ stageDefs.length }} 阶段 · 点一行进入单集</span>
              </div>
              <div class="dp-mx-head" :style="matrixCols">
                <span />
                <span v-for="s in stageDefs" :key="s.id" class="dp-mx-col">{{ s.name }}</span>
                <span />
              </div>
              <div
                v-for="r in project.rows"
                :key="r.episode"
                class="dp-mx-row"
                :style="matrixCols"
                @click="onPickRow(r)"
              >
                <span class="dp-mx-ep">{{ r.episode }}</span>
                <span
                  v-for="c in r.cells"
                  :key="c.stage"
                  class="dp-mx-cell"
                  :class="[c.state, { blocked: cellBlockers(c).length }]"
                  :title="cellTitle(c)"
                />
                <span class="dp-mx-meta">
                  <i v-if="rowBlockers(r)" class="dp-mx-blk" title="这一集还有多少个必须改的问题单">{{ rowBlockers(r) }}</i>
                  {{ r.cells.filter((c) => c.state === 'passed').length }}/{{ r.cells.length }}
                </span>
              </div>
              <div class="dp-mx-stage">
                <div class="dp-mx-stage-hd">阶段完成度 <span>哪个阶段卡住的集数最多</span></div>
                <div
                  v-for="sdef in stageDefs"
                  :key="sdef.id"
                  class="dp-st-stage"
                  :class="{ ok: stageBar(sdef.id).passed === project.rows.length }"
                >
                  <span class="dp-st-name">{{ sdef.name }}</span>
                  <span class="dp-st-track">
                    <i
                      :style="{ width: (stageBar(sdef.id).passed / Math.max(1, project.rows.length)) * 100 + '%' }"
                    />
                  </span>
                  <span class="dp-st-num">{{ stageBar(sdef.id).passed }}/{{ project.rows.length }}</span>
                </div>
              </div>
              <div class="dp-mx-legend">
                <span><i class="passed" />已通过</span>
                <span><i class="stale" />通过后改动</span>
                <span><i class="draft" />有内容未验</span>
                <span><i class="empty" />未开始</span>
                <span><i class="locked" />等上游</span>
                <span><i class="blocked" />有必须改的问题单</span>
              </div>
            </div>

            <!-- ---------- 原著某一章 ---------- -->
            <!-- 目录栏：独立页的左栏自带章节目录；内嵌到工坊时左栏不渲染，这里自己带一个可收起的目录 -->
            <div v-else-if="view === 'chapter' && chSeq !== null" class="dp-chapter" :class="{ toc: chToc }">
              <div v-if="chToc" class="dp-chv-toc">
                <div class="dp-chv-toc-hd">
                  <b>目录</b>
                  <span>{{ chapters.length }} 章</span>
                  <button class="dp-x" title="收起目录" @click="chToc = false">收起</button>
                </div>
                <div class="dp-src-tools">
                  <n-input v-model:value="srcQuery" size="tiny" placeholder="章号 / 标题 / EP001" clearable />
                  <button class="dp-src-fl" :class="{ on: srcTodoOnly }" title="只看还没拆解的章" @click="srcTodoOnly = !srcTodoOnly">
                    只看未拆
                  </button>
                </div>
                <div class="dp-src-scroll">
                  <button v-if="srcHiddenLo" class="dp-src-more" @click="srcPadLo += 40">
                    ▲ 前面还有 {{ srcHiddenLo }} 章
                  </button>
                  <button
                    v-for="c in srcVisible"
                    :key="c.seq"
                    :data-seq="c.seq"
                    class="dp-ch"
                    :class="{ done: c.done, cur: c.seq === source?.current, sel: c.seq === chSeq }"
                    :title="`${chLabel(c)} ${c.title} · ${c.done ? '已拆解 ' + (c.mtime_text || '') : '未拆解'} · 原文 ${fmtCharsCn(c.chars)}`"
                    @click="openChapter(c.seq)"
                  >
                    <span class="dp-ch-n">{{ c.number ?? c.seq }}</span>
                    <span class="dp-ch-t">{{ c.title || '（无标题）' }}</span>
                    <span v-if="epOfSeq(c.seq)" class="dp-ch-ep" :title="`本章归属 ${epOfSeq(c.seq)!.episode_id}`">{{ epOfSeq(c.seq)!.episode_id }}</span>
                    <span v-if="c.seq === source?.current" class="dp-ch-cur" title="当前进度：下一章拆这里">当前</span>
                  </button>
                  <button v-if="srcHiddenHi" class="dp-src-more" @click="srcPadHi += 40">
                    ▼ 后面还有 {{ srcHiddenHi }} 章
                  </button>
                  <button v-if="srcWindowed && (srcHiddenLo || srcHiddenHi)" class="dp-src-more all" @click="srcAll = true">
                    显示全部 {{ chapters.length }} 章
                  </button>
                  <div v-if="!srcVisible.length" class="dp-src-hint">
                    {{ srcTodoOnly && !srcQuery.trim() ? '没有未拆解的章了。' : '没有匹配的章节。' }}
                  </div>
                </div>
              </div>

              <div class="dp-chv-main">
              <div class="dp-chv-hd compact">
                <div class="dp-chv-bar">
                  <div class="dp-chv-l">
                    <h2 :title="`${source?.source_name || ''} · ${chTitle}${chMeta?.title ? ' ' + chMeta.title : ''}`">
                      <span class="dp-chv-seq">{{ chIndex + 1 }}/{{ chapters.length }}</span>
                      {{ chTitle }}
                      <small v-if="chMeta?.title">{{ chMeta.title }}</small>
                    </h2>
                    <span :class="['dp-chv-state', chMeta?.done ? 'ok' : 'todo']">
                      {{ chMeta?.done ? '已拆' : '未拆' }}
                    </span>
                    <span v-if="curEpItem" class="dp-ch-ep-hd" title="本章在分集地图中归属的剧集">归属 {{ curEpItem.episode_id }}</span>
                    <span class="dp-chv-inline-meta">
                      原文 {{ fmtCharsCn(chMeta?.chars) }}
                      <template v-if="source?.estimate"> · 建议 {{ source.estimate.low }}–{{ source.estimate.high }} 章</template>
                    </span>
                  </div>

                  <div class="dp-chv-tools">
                    <!-- 原文 / 拆解：同一章的两份文本，默认看原文 -->
                    <div class="dp-chv-tabs" role="tablist">
                      <button role="tab" :aria-selected="chTab === 'original'" :class="{ on: chTab === 'original' }" @click="chTab = 'original'">
                        原文
                      </button>
                      <button role="tab" :aria-selected="chTab === 'extract'" :class="{ on: chTab === 'extract' }" @click="chTab = 'extract'">
                        拆解
                        <i v-if="chMeta?.done" class="dp-chv-tab-ok" title="这一章已拆解">✓</i>
                      </button>
                    </div>
                    <button class="dp-back" title="展开 / 收起章节目录" :class="{ on: chToc }" @click="chToc = !chToc">目录</button>
                    <button class="dp-back" :disabled="chIndex <= 0" @click="srcStep(-1)">上一章</button>
                    <button class="dp-back" :disabled="chIndex < 0 || chIndex >= chapters.length - 1" @click="srcStep(1)">下一章</button>

                    <button
                      v-if="exRunning"
                      class="dp-back stop"
                      :disabled="ex.busy"
                      title="停止后正在生成的那一章不落盘，已拆完的章保留"
                      @click="extractStop"
                    >
                      停止拆解
                    </button>
                    <template v-else>
                      <button
                        class="dp-back go"
                        :disabled="ex.busy || chIndex < 0 || !!ex.error"
                        :title="chMeta?.done ? '这一章已有拆解，再点会重拆并覆盖' : '按官方逐章提取格式拆解这一章'"
                        @click="extractThis"
                      >
                        {{ ex.busy ? '提交中…' : chMeta?.done ? '重拆本章' : '拆解本章' }}
                      </button>
                      <button
                        class="dp-back go"
                        :disabled="ex.busy || !!ex.error || source?.remaining === 0"
                        title="从当前进度所在章起往后拆一批；拆完的章自动跳过"
                        @click="extractMore"
                      >
                        继续拆解
                      </button>
                      <select v-model.number="exCount" class="dp-select ex" :disabled="exRunning" title="「继续拆解」一次拆多少章">
                        <option v-for="c in EX_COUNTS" :key="c.value" :value="c.value">{{ c.label }}</option>
                      </select>
                    </template>
                    <button class="dp-back" :class="{ on: chMoreOpen }" title="更多操作与书籍信息" @click="chMoreOpen = !chMoreOpen">
                      {{ chMoreOpen ? '收起 ▴' : '更多 ▾' }}
                    </button>
                  </div>
                </div>

                <div v-if="chMoreOpen" class="dp-chv-subbar">
                  <div class="dp-chv-sub-meta">
                    <span v-if="chMeta?.done && chMeta.mtime_text">提取于 {{ chMeta.mtime_text }}</span>
                    <span v-if="source?.estimate" :title="`按计划 ${source.estimate.episodes} 集 × ${source.estimate.target_seconds}s 估算：每集约消化 ${source.estimate.per_ep_low}–${source.estimate.per_ep_high} 章`">
                      建议范围：按计划约拆 {{ source.estimate.low }}–{{ source.estimate.high }} 章
                    </span>
                    <span v-if="source?.source_name">原著文件：{{ source.source_name }}</span>
                    <template v-if="bind?.available">
                      <span>PlotPilot《{{ bind.title || source?.origin?.title || '未命名' }}》{{ bindProgress }}{{ bindAutoText ? '（' + bindAutoText + '）' : '' }}</span>
                      <button
                        v-if="bind.new_chapters"
                        class="dp-chv-new"
                        :disabled="!!impBusy || exRunning"
                        @click="doImportPlotPilot({ id: ppCurrentId, title: bind.title || '' } as PlotPilotNovel)"
                      >新增 {{ bind.new_chapters }} 章，点此同步</button>
                    </template>
                    <span v-else-if="bind && !bind.available && (bind.missing || bind.error)" class="dp-chv-warn">
                      {{ bind.missing ? 'PlotPilot 里已找不到这本小说' : 'PlotPilot 进度暂时读不到' }}
                    </span>
                    <span v-if="ex.status?.model">拆解模型：{{ ex.status.model }}</span>
                  </div>
                  <div class="dp-chv-sub-actions">
                    <button class="dp-back" title="跳到推进沿之后的第一个未拆章" @click="srcJumpCurrent">定位当前进度</button>
                    <button class="dp-back" title="往后找下一章还没拆的" @click="srcNextTodo">下一个未拆</button>
                    <button
                      v-if="ppCurrentId"
                      class="dp-back"
                      :disabled="!!impBusy"
                      title="拉取这本小说在 PlotPilot 里新写好的章节"
                      @click="doImportPlotPilot({ id: ppCurrentId, title: source?.origin?.title || '' } as PlotPilotNovel)"
                    >{{ impBusy === ppCurrentId ? '同步中…' : '同步最新章节' }}</button>
                    <button class="dp-back x" :disabled="!!impBusy || exRunning" :title="exRunning ? '拆解进行中，先停止再更换原著' : '换一本原著，或重新导入'" @click="openImport('plotpilot')">更换原著</button>
                    <button v-if="!embedded" class="dp-back x" title="回到单集视图" @click="backToEpisode">返回单集</button>
                  </div>
                </div>
              </div>
              <!-- 本集归属与区间拆解进度：一眼看出这章属于哪一集、写这一集还缺哪几章 -->
              <div v-if="curEpItem" class="dp-ep-map-bar">
                <span>
                  归属 <b>{{ curEpItem.episode_id }}</b>
                  <template v-if="curEpItem.title"> · {{ curEpItem.title }}</template>
                </span>
                <span v-if="curEpItem.start != null && curEpItem.end != null">
                  本集原著区间 ch-{{ curEpItem.start }}–ch-{{ curEpItem.end }}：已拆 {{ curEpItem.done || 0 }}/{{ curEpItem.total }} 章
                </span>
                <span v-else class="dp-ep-map-warn">分集地图未给本集填 chapter_range，写剧本前请先在上方「全书汇总 / 分集地图」里补区间</span>
                <button
                  v-if="(curEpItem.missing || []).length"
                  type="button"
                  class="dp-back go"
                  :disabled="ex.busy || exRunning || !!ex.error"
                  title="按本集原著区间补齐还没拆解的章节，已拆的章自动跳过"
                  @click="extractCurEpRange"
                >
                  {{ ex.busy ? '提交中…' : `一键拆解本集所需章节（缺 ${curEpItem.missing!.length} 章）` }}
                </button>
                <span v-else-if="curEpItem.total" class="dp-ep-map-ok">本集区间已拆全</span>
              </div>
              <!-- 拆解进度条：只在拆解中、异常结束或展开「更多」时显示，平时不占正文高度 -->
              <div v-if="ex.status && !ex.error && (exRunning || (ex.status.status !== 'idle' && ex.status.status !== 'done') || (chMoreOpen && ex.status.status === 'done'))" class="dp-ex-bar" :class="ex.status.status">
                <template v-if="exRunning">
                  <i class="dp-ex-spin" aria-hidden="true" />
                  <span>
                    正在拆解{{ ex.status.current ? ` ${chLabel(ex.status.current)} ${ex.status.current.title}` : '…' }}
                    <template v-if="ex.status.current?.chars">（已生成 {{ ex.status.current.chars }} 字）</template>
                    · 本轮 {{ exProcessed }} / {{ ex.status.total }} 章
                  </span>
                  <span class="dp-ex-pct">{{ exPct }}%</span>
                  <div class="dp-ex-track"><div class="dp-ex-fill" :style="{ width: exPct + '%' }" /></div>
                </template>
                <template v-else-if="ex.status.status !== 'idle'">
                  <span class="dp-ex-msg">{{ ex.status.message }}</span>
                  <span v-if="ex.status.started_at" class="dp-ex-at">{{ ex.status.started_at }}</span>
                </template>
                <span v-else class="dp-ex-hint">全书已拆 {{ source?.done ?? 0 }} / {{ chapters.length }} 章，还没在这里拆过</span>
              </div>
              <div class="dp-chv-body">
                <template v-if="chTab === 'original'">
                  <!-- 原文按纯文本原样显示（保留换行，不走 Markdown 渲染）：
                       小说正文不是 Markdown，交给渲染器会把换行吞成一大段 -->
                  <div v-if="chOrig.loading" class="dp-doc-loading">读取中…</div>
                  <div v-else-if="chOrig.error" class="dp-err">{{ chOrig.error }}</div>
                  <div v-else-if="!chOrig.exists" class="dp-empty big">
                    <b>原著文件不在项目里，读不到这一章的原文。</b>
                    <br v-if="source?.source_name" />把 <code>输入/{{ source?.source_name }}</code> 放回项目即可；
                    也可以在「更换原著」里重新导入一次。
                  </div>
                  <div v-else class="dp-plain" v-html="renderNovel(chOrig.text)"></div>
                </template>
                <template v-else>
                  <div v-if="chDoc.loading" class="dp-doc-loading">读取中…</div>
                  <div v-else-if="chDoc.error" class="dp-err">{{ chDoc.error }}</div>
                  <!-- 这一章拆过但没通过格式自检：把原因摆出来，草稿位置也告诉用户 -->
                  <div v-else-if="!chMeta?.done && exFailedOf(chSeq)" class="dp-err">
                    <b>{{ chTitle }}的拆解没通过格式自检。</b>
                    <ul class="dp-ex-problems">
                      <li v-for="(p, i) in exFailedOf(chSeq)?.problems || []" :key="i">{{ p }}</li>
                    </ul>
                    <template v-if="exFailedOf(chSeq)?.draft">
                      模型的草稿留在 <code>项目开发/source-analysis/{{ exFailedOf(chSeq)?.draft }}</code>，可以手动改好后改名为
                      <code>ch-{{ chSeq }}-extract.md</code>；也可以点「拆解本章」重拆。
                    </template>
                    <template v-else>多半是模型没调通，点「拆解本章」可以重试。</template>
                  </div>
                  <div v-else-if="!chMeta?.done" class="dp-empty big">
                    <b>{{ chTitle }}还没有拆解。</b>
                    <br />原文约 {{ fmtCharsCn(chMeta?.chars) }}。
                    <template v-if="chMeta?.seq === source?.current">
                      这就是当前进度所在的一章。
                    </template>
                    <template v-else>
                      提取文件：<code>{{ source && chMeta ? `项目开发/source-analysis/chapters/ch-${chMeta.seq}-extract.md` : '' }}</code>
                    </template>
                    <div class="dp-empty-act">
                      <button class="dp-imp-btn sm" :disabled="ex.busy || !!ex.error || exRunning" @click="extractThis">
                        {{ exRunning ? '拆解进行中…' : '拆解本章' }}
                      </button>
                    </div>
                  </div>
                  <div v-else class="dp-md chapter" v-html="renderMarkdown(chDoc.text)" />
                </template>
              </div>
              </div>
            </div>

            <!-- ---------- 原著（没有原著 / 没有索引时的空态） ---------- -->
            <div v-else-if="view === 'chapter'" class="dp-empty big">
              <template v-if="!source">
                <b>这个项目还没有导入原著。</b>
                <br />从 PlotPilot 选一本写好的小说，或者上传一份小说文件；
                导入后这里会列出全书目录，可以逐章看原文、看拆解。
              </template>
              <template v-else>
                <b>{{ source.state === 'unindexed' ? '原著已放进项目，但还没建章节索引。' : '原著的章节索引读不出来。' }}</b>
                <br />重新导入一次会自动建好索引<template v-if="source.orphans">（已有的 {{ source.orphans }} 个提取文件会原样保留）</template>；
                也可以在项目目录里跑 <code>novel_index.py index</code>，建好后本页每 3 秒自动跟上。
              </template>
              <div class="dp-empty-act">
                <button class="dp-imp-btn" :disabled="!!impBusy" @click="openImport('plotpilot')">
                  从 PlotPilot 导入
                </button>
                <button class="dp-imp-btn ghost" :disabled="!!impBusy" @click="openImport('file')">
                  导入外部小说
                </button>
              </div>
            </div>

            <!-- ---------- 文件 ---------- -->
            <div v-else-if="view === 'files'" class="dp-files">
              <div class="dp-fl-tools">
                <n-input v-model:value="fileQuery" size="small" placeholder="按路径搜索" clearable style="max-width: 280px" />
                <select v-model="fileKind" class="dp-select">
                  <option v-for="k in fileKinds" :key="k" :value="k">{{ k === 'all' ? '全部类型' : k }}</option>
                </select>
                <span class="dp-fl-cnt">{{ filesLoading ? '加载中…' : `${groupedFiles.reduce((n, g) => n + g[1].length, 0)} 个文件` }}</span>
                <n-button size="tiny" @click="loadFiles">重新扫描</n-button>
              </div>
              <div v-for="[g, list] in groupedFiles" :key="g" class="dp-fl-group">
                <div class="dp-fl-gh">{{ g }} <span>{{ list.length }} 个</span></div>
                <a
                  v-for="f in list"
                  :key="f.rel"
                  class="dp-fl-row"
                  :href="canPreview(f) ? dramaFileUrl(project.id, f.rel) : undefined"
                  :target="canPreview(f) ? '_blank' : undefined"
                  :class="{ plain: !canPreview(f) }"
                >
                  <span class="dp-fl-name">{{ f.name }}</span>
                  <span class="dp-fl-stage">{{ fileStage(f) }}</span>
                  <span class="dp-fl-ext">{{ f.ext }}</span>
                  <span class="dp-fl-size">{{ fmtBytes(f.size) }}</span>
                  <span class="dp-fl-time">{{ f.mtime_text }}</span>
                </a>
              </div>
              <div v-if="!groupedFiles.length && !filesLoading" class="dp-empty">没有匹配的文件</div>
            </div>
          </template>

          <div v-else-if="loading" class="dp-loading">正在扫描产出目录…</div>
          <div v-else class="dp-empty big">
            产出根 <code>{{ all?.root || '未知' }}</code> 下没有项目。
            <br />先到「短剧创作」建一个项目，或在 sidecar 侧用 drama-skills 产出文档。
            <!--
              空态时顶栏整个不渲染（顶栏在 v-if="project" 里），
              这里必须自己再给一个出口，否则没项目的用户在这页彻底走不出去。
            -->
            <div class="dp-empty-act">
              <button class="dp-back" @click="router.push('/drama')">
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M19 12H5" />
                  <path d="M12 19l-7-7 7-7" />
                </svg>
                返回工坊
              </button>
            </div>
          </div>
        </div>
  
  </div>

  <!--
    导入原著弹窗。挂到 body 上（Teleport）：工作台外层一旦出现 transform，
    留在组件里的 position:fixed 就会被它截住，弹窗会跟着页面滚动、还会被裁掉。
    挂到 body 后拿不到 .dp 上的主题变量，所以自己再包一层 .drama-root。
  -->
  <Teleport to="body">
    <div
      v-if="impOpen"
      class="dp-mask drama-root"
      :data-drama-theme="theme"
      @click.self="closeImport"
    >
      <div class="dp-modal" role="dialog" aria-modal="true" aria-label="导入原著">
        <div class="dp-md-hd">
          <b>导入原著</b>
          <button class="dp-x" :disabled="!!impBusy" @click="closeImport">关闭</button>
        </div>
        <div class="dp-md-tabs" role="tablist">
          <button role="tab" :aria-selected="impTab === 'plotpilot'" :class="{ on: impTab === 'plotpilot' }" @click="impTab = 'plotpilot'">
            从 PlotPilot 导入
          </button>
          <button role="tab" :aria-selected="impTab === 'file'" :class="{ on: impTab === 'file' }" @click="impTab = 'file'">
            导入外部小说
          </button>
        </div>

        <!-- PlotPilot：选一本写好的小说 -->
        <div v-if="impTab === 'plotpilot'" class="dp-md-body">
          <div class="dp-md-hint">
            PlotPilot 里已经写出正文的书都在这里。选一本导入，这里就会列出全书目录；
            以后 PlotPilot 续写了新章节，在原著页点「同步最新章节」即可跟上。
          </div>
          <div class="dp-md-tools">
            <n-input v-model:value="ppQuery" size="small" placeholder="搜书名 / 作者" clearable />
            <button class="dp-back" :disabled="ppLoading" title="跳过 30 秒缓存，重新读取" @click="loadNovels(true)">刷新</button>
          </div>
          <div v-if="ppLoading && !ppNovels.length" class="dp-doc-loading">正在读取 PlotPilot 的小说…</div>
          <div v-else-if="ppErr" class="dp-err">
            {{ ppErr }}
            <div class="dp-empty-act">
              <button class="dp-back" @click="loadNovels(true)">重试</button>
            </div>
          </div>
          <div v-else-if="!ppFiltered.length" class="dp-md-hint">
            {{ ppQuery.trim() ? '没有匹配的书。' : 'PlotPilot 里还没有写出正文的小说。' }}
          </div>
          <div v-else class="dp-novels">
            <div v-for="n in ppFiltered" :key="n.id" class="dp-novel" :class="{ cur: n.id === ppCurrentId }">
              <div class="dp-nv-l">
                <div class="dp-nv-t">
                  {{ n.title }}
                  <span v-if="n.id === ppCurrentId" class="dp-chv-tag">当前原著</span>
                </div>
                <div class="dp-nv-m">
                  <span v-if="n.author">{{ n.author }} · </span>
                  <span>{{ PP_STAGE[n.stage || ''] || n.stage || '未知状态' }}</span>
                  · {{ n.chapter_count }} 章
                  <template v-if="n.total_word_count"> · {{ fmtCharsCn(n.total_word_count) }}</template>
                  <template v-if="n.empty_chapters"> · {{ n.empty_chapters }} 章还没写</template>
                </div>
              </div>
              <button
                class="dp-imp-btn sm"
                :disabled="!!impBusy"
                @click="doImportPlotPilot(n)"
              >
                <template v-if="impBusy === n.id">{{ n.id === ppCurrentId ? '同步中…' : '导入中…' }}</template>
                <template v-else-if="n.id === ppCurrentId">同步最新章节</template>
                <template v-else>导入</template>
              </button>
            </div>
          </div>
        </div>

        <!-- 外部小说：选文件，浏览器分片上传 -->
        <div v-else class="dp-md-body">
          <div class="dp-md-hint">
            支持 .txt / .md 文件，UTF-8、GBK、UTF-16 编码都可以。章节按「第N章 / 第N回 / 第N节」这样的标题行自动切分。
          </div>
          <div class="dp-md-drop">
            <input ref="fileInput" type="file" accept=".txt,.md,.markdown,.text,text/plain,text/markdown" hidden @change="onPickFile" />
            <button class="dp-imp-btn" :disabled="!!impBusy" @click="fileInput?.click()">
              {{ impBusy === 'file' ? '正在导入…' : '选择小说文件' }}
            </button>
            <div v-if="upTotal && impBusy === 'file'" class="dp-prog">
              <span>{{ upName }} · 已上传 {{ upDone }}/{{ upTotal }} 片</span>
              <div class="dp-prog-track"><i :style="{ width: (upDone / upTotal * 100).toFixed(1) + '%' }" /></div>
            </div>
          </div>
        </div>

        <!-- 服务端要求二次确认：换书会影响已经拆好的章节 -->
        <div v-if="impConflict" class="dp-conflict">
          <div>{{ impConflict.message }}</div>
          <div class="dp-conflict-act">
            <button class="dp-imp-btn danger" :disabled="!!impBusy" @click="impConflict.retry()">确认替换</button>
            <button class="dp-back" :disabled="!!impBusy" @click="impConflict = null">先不换</button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
  </n-config-provider>
</template>

<style scoped>
/* 用 --dp- 前缀隔离：这几百行不进全局，也不会和 naive-ui 打架 */
.dp {
  --dp-line: var(--dr-line);
  --dp-line-2:var(--dr-line-2);
  --dp-t1:var(--dr-text-1);
  --dp-t2:var(--dr-text-2);
  --dp-t3:var(--dr-text-3);
  /* ★ 同上：--cdzl-color-* 是全局不存在的幽灵变量，color 失效后继承主站白色，
     白底白字＝看不见。 */
  --dp-accent: var(--dr-accent);
  --dp-ok: var(--dr-ok);
  --dp-warn: var(--dr-warn);
  --dp-bad: var(--dr-bad);
  /* 等宽字体栈：--cdzl-font-mono 同样不存在，用系统等宽栈兜住 */
  --dp-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  display: grid;
  /* 左栏 244 → 296：装下「章号 + 标题」两列的章节目录（原著拆解二级菜单） */
  grid-template-columns: 296px minmax(0, 1fr);
  /*
    行高必须显式钉成 minmax(0, 1fr)。默认隐式行是 auto，会被行内内容撑开：
    左栏的章节目录一长（几千章的书），整行就被顶到比视口还高，
    目录底部被 .dp 的 overflow:hidden 裁掉，且因为没触发滚动，根本滚不到。
  */
  grid-template-rows: minmax(0, 1fr);
  /* 本页是独立页：console 的外壳（侧栏+顶栏）不渲染，只剩 content 的 12px 内边距，
     所以高度是 100vh - 24px。改外层 padding 时这里要同步。 */
  height: calc(100vh - 24px);
  /* 主站星尘 canvas 是 position:fixed; z-index:0，会浮在普通流面板之上；
     这里自建层叠上下文把它挡住（与工作台 .wb / 首页 .dw 同一修法）。 */
  position: relative;
  z-index: 1;
  min-height: 520px;
  background: var(--dr-bg);
  /* 钉住本区域的文字色，防止继承主站暗色主题的白色 */
  color: var(--dp-t1);
  border: 1px solid var(--dp-line);
  border-radius: 10px;
  overflow: hidden;
  align-items: stretch;
}
/*
  内嵌到项目页时：没有自己的左栏，宽度让给主区；高度不写 100vh-24px
  （那是「独立整页」的算法），改成撑满外层给的栅格行，否则会顶出可视区。
  边框/圆角也交给外层容器，避免出现两层套框。
*/
.dp.embedded {
  grid-template-columns: minmax(0, 1fr);
  height: 100%;
  min-height: 0;
  border: none;
  border-radius: 0;
}
.dp-loading { padding: 40px; text-align: center; font-size: 13px; color: var(--dp-t3); }


/* ---------- 项目条 ---------- */
/* 纵向弹性：上半是项目卡（多了自己滚），下半是展开的章节目录（占满剩余高度，内部滚动） */
.dp-rail {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--dp-line);
  background: var(--dr-surface-2);
  padding: 12px 10px;
  overflow: hidden;
}
/*
  纵向弹性容器：里面是「项目卡 + 它名下的原著拆解块」交替的树。
  grow 让它占满左栏剩余高度（否则只有内容那么高，下面的章节块分不到空间）；
  项目卡多到超出时靠 shrink 收回来、自己出滚动条兜底。
*/
.dp-rail-cards {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
}
.dp-rail-hd {
  font-size: 11.5px;
  color: var(--dp-t3);
  padding: 2px 6px 10px;
  letter-spacing: 0.04em;
}
.dp-rail-hd span { color: var(--dp-t2); }
.dp-pcard {
  display: block;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 9px;
  background: var(--dr-surface);
  padding: 10px 11px;
  margin-bottom: 8px;
  cursor: pointer;
  font: inherit;
  transition: border-color 0.14s, box-shadow 0.14s;
}
.dp-pcard:hover { border-color: var(--dr-line-hover); }
.dp-pcard.on {
  border-color: var(--dr-sel-bd);
  box-shadow: 0 0 0 3px var(--dr-sel-ring);
}
.dp-pc-t {
  font-size: 13px;
  font-weight: 600;
  color: var(--dp-t1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dp-pc-m { font-size: 11px; color: var(--dp-t3); margin-top: 3px; font-variant-numeric: tabular-nums; }
.dp-pc-bar { height: 3px; border-radius: 2px; background: var(--dr-track); margin: 7px 0 5px; overflow: hidden; }
.dp-pc-bar i { display: block; height: 100%; background: var(--dr-info-bd); border-radius: 2px; transition: width 0.3s; }
.dp-pcard.on .dp-pc-bar i { background: var(--dp-accent); }
.dp-pc-next {
  font-size: 11px;
  color: var(--dp-t2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dp-pc-next.warn { color: var(--dp-warn); }
.dp-rail-empty { font-size: 12px; color: var(--dp-t3); padding: 10px 6px; }

/* ---------- 原著拆解（项目下的二级菜单） ---------- */
.dp-src { flex: none; margin: -4px 0 8px; }
/* 展开时占满项目卡以下的全部剩余高度；basis 取 0，项目卡先拿走它需要的高度 */
.dp-src.open { display: flex; flex-direction: column; flex: 1 1 0; min-height: 132px; }
/* 项目卡本身不参与伸缩：高度永远是它自己的内容高度 */
.dp-pcard { flex: none; }
.dp-src-hd {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  border: 1px solid transparent;
  background: none;
  font: inherit;
  font-size: 12px;
  color: var(--dp-t2);
  text-align: left;
  padding: 5px 8px 5px 11px;
  border-radius: 7px;
  cursor: pointer;
  white-space: nowrap;
}
.dp-src-hd:hover { background: var(--dr-hover); color: var(--dp-t1); }
.dp-src.on .dp-src-hd { color: var(--dp-t1); }
.dp-caret { color: var(--dr-text-4); font-size: 14px; line-height: 1; transition: transform 0.15s; }
.dp-src.open .dp-caret { transform: rotate(90deg); }
.dp-src-name { font-weight: 600; }
.dp-src-n { margin-left: auto; color: var(--dp-t1); font-weight: 650; font-variant-numeric: tabular-nums; }
.dp-src-n em { font-style: normal; font-weight: 500; color: var(--dp-t3); }
.dp-src-pct { width: 32px; text-align: right; font-size: 11px; color: var(--dp-t3); font-variant-numeric: tabular-nums; }
.dp-src-state { margin-left: auto; font-size: 10.5px; color: var(--dp-t3); }
.dp-src-bar { height: 3px; margin: 0 12px 2px 22px; border-radius: 2px; background: var(--dr-track); overflow: hidden; }
.dp-src-bar i { display: block; height: 100%; background: var(--dr-ok); border-radius: 2px; transition: width 0.3s; }
.dp-src-sum {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 10px 2px 22px;
  font-size: 11px;
  color: var(--dp-t3);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.dp-src-sum b { color: var(--dp-t1); font-weight: 600; }
.dp-src-tools { display: flex; align-items: center; gap: 6px; padding: 4px 6px 6px 18px; flex: none; }
.dp-src-fl {
  flex: none;
  font: inherit;
  font-size: 11px;
  color: var(--dp-t2);
  border: 1px solid var(--dp-line);
  background: var(--dr-surface);
  border-radius: 5px;
  padding: 2px 7px;
  cursor: pointer;
  white-space: nowrap;
}
.dp-src-fl.on { color: var(--dp-accent); border-color: var(--dp-accent); background: var(--dr-accent-soft); }
.dp-src-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 2px 2px 6px 0; scrollbar-width: thin; }
.dp-src-hint { font-size: 11px; line-height: 1.6; color: var(--dp-t3); padding: 6px 10px 6px 22px; word-break: break-word; }
.dp-src-hint.bad { color: var(--dr-warn-text); }
.dp-src-hint code { background: var(--dr-track); padding: 1px 4px; border-radius: 3px; font-size: 10.5px; }

/* 章节行：圆点 = 拆没拆（实心已拆 / 空心未拆），高亮 = 当前推进沿，描边 = 正在看 */
.dp-ch {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  border: 0;
  background: none;
  font: inherit;
  font-size: 12px;
  line-height: 1.45;
  color: var(--dp-t3);
  text-align: left;
  padding: 3px 6px 3px 24px;
  border-radius: 5px;
  cursor: pointer;
}
.dp-ch::before {
  content: '';
  flex: none;
  width: 6px;
  height: 6px;
  margin-left: -14px;
  border-radius: 50%;
  border: 1.5px solid var(--dr-text-4);
}
.dp-ch:hover { background: var(--dr-hover); color: var(--dp-t1); }
.dp-ch.done { color: var(--dp-t2); }
.dp-ch.done::before { border-color: var(--dr-ok); background: var(--dr-ok); }
.dp-ch.cur { color: var(--dp-t1); font-weight: 600; }
.dp-ch.cur::before { border-color: var(--dp-accent); background: var(--dp-accent); box-shadow: 0 0 0 3px var(--dr-sel-ring); }
.dp-ch.sel { background: var(--dr-sel-ring); color: var(--dp-t1); box-shadow: inset 0 0 0 1px var(--dr-sel-bd); }
.dp-ch-n {
  flex: none;
  width: 34px;
  text-align: right;
  font-family: var(--dp-mono);
  font-size: 10.5px;
  color: var(--dp-t3);
  font-variant-numeric: tabular-nums;
}
.dp-ch-t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dp-ch-cur {
  flex: none;
  font-size: 9.5px;
  font-weight: 500;
  color: var(--dp-accent);
  border: 1px solid var(--dr-sel-bd);
  border-radius: 3px;
  padding: 0 4px;
  line-height: 1.5;
}
.dp-ch-ep {
  flex: none;
  font-size: 9.5px;
  font-family: var(--dp-mono);
  color: var(--dp-t3);
  border: 0.5px solid var(--wb-line, var(--dr-bd));
  border-radius: 3px;
  padding: 0 3px;
  line-height: 1.5;
}
.dp-ch-ep-hd {
  font-size: 11px;
  color: var(--dp-accent);
  border: 1px solid color-mix(in srgb, currentColor 40%, transparent);
  border-radius: 4px;
  padding: 1px 6px;
  line-height: 1.5;
  white-space: nowrap;
}
.dp-ep-map-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin: 0 12px 6px;
  padding: 5px 10px;
  border: 0.5px solid var(--dr-sel-bd, var(--wb-line));
  border-radius: 6px;
  background: var(--dr-surface);
  font-size: 11.5px;
  color: var(--dp-t2);
}
.dp-ep-map-bar b { color: var(--dp-accent); }
.dp-ep-map-bar .dp-back.go { margin-left: auto; }
.dp-ep-map-warn { color: var(--wb-warn, #d97706); }
.dp-ep-map-ok { color: var(--dr-ok); }
.dp-src-more {
  display: block;
  width: calc(100% - 26px);
  margin: 3px 6px 3px 20px;
  border: 1px dashed var(--dp-line);
  background: none;
  font: inherit;
  font-size: 11px;
  color: var(--dp-t3);
  padding: 3px;
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.dp-src-more:hover { color: var(--dp-t1); border-color: var(--dp-t2); }
.dp-src-more.all { border-style: solid; color: var(--dp-t2); }

/* ---------- 主区 ---------- */
/* 纵向弹性：原文/拆解这类阅读视图要让 .dp-chapter 吃掉剩余高度、只在正文里滚，
   不然各层都按 100vh 硬算高度，嵌套滚动 + 外层被裁，很容易出现滚不到底。 */
.dp-main {
  min-width: 0;
  min-height: 0;
  padding: 14px 16px 24px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.dp-err {
  border: 1px solid var(--dr-bad-bd);
  background: var(--dr-bad-bg);
  color: var(--dr-bad-text);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 12.5px;
  margin-bottom: 12px;
  line-height: 1.6;
}

.dp-top {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.dp-top-l { min-width: 0; }
.dp-top-l h1 {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  color: var(--dp-t1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dp-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 5px; }
.dp-chips span {
  font-size: 11px;
  color: var(--dp-t2);
  background: var(--dr-surface);
  border: 1px solid var(--dp-line);
  border-radius: 5px;
  padding: 1px 6px;
}
.dp-top-r { margin-left: auto; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dp-eps, .dp-views { display: flex; gap: 2px; background: var(--dr-track); border-radius: 7px; padding: 2px; }
.dp-eps button, .dp-views button {
  border: 0;
  background: none;
  font: inherit;
  font-size: 11.5px;
  color: var(--dp-t2);
  padding: 3px 9px;
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
}
.dp-eps button.on, .dp-views button.on {
  background: var(--dr-surface);
  color: var(--dp-t1);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}
.dp-live {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--dp-t3);
  font-variant-numeric: tabular-nums;
}
.dp-live i { width: 6px; height: 6px; border-radius: 50%; background: var(--dr-ok); }
.dp-live.off i { background: var(--dr-text-4); }

/* 门户出口：弱化为次级元素，别跟「复核本集」抢视线 */
.dp-portal {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--dp-t3);
  text-decoration: none;
  padding: 3px 7px;
  border: 1px solid transparent;
  border-radius: 6px;
  white-space: nowrap;
  transition: color 0.15s, background 0.15s, border-color 0.15s;
}
.dp-portal:hover {
  color: var(--dp-t1);
  background: var(--dr-surface);
  border-color: var(--dp-line);
}

/* 返回工坊：比「返回门户」更常用（看板 → 工坊是站内主流程），稍微显眼一点 */
.dp-back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: inherit;
  font-size: 11.5px;
  color: var(--dp-t2);
  background: none;
  text-decoration: none;
  padding: 3px 8px;
  border: 1px solid var(--dp-line);
  border-radius: 6px;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.15s, background 0.15s, border-color 0.15s;
}
.dp-back:hover {
  color: var(--dp-accent);
  background: var(--dr-hover);
  border-color: var(--dp-accent);
}
.dp-back:disabled { opacity: 0.45; cursor: default; }
.dp-back:disabled:hover { color: var(--dp-t2); background: none; border-color: var(--dp-line); }
.dp-back.x { color: var(--dp-t3); }
.dp-empty-act { margin-top: 14px; display: flex; justify-content: center; }

/* ---------- 指标条 ---------- */
.dp-stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  border: 1px solid var(--dp-line);
  border-radius: 11px;
  background: var(--dr-surface);
  margin-bottom: 12px;
  overflow: hidden;
}
.dp-stat {
  background: transparent;
  border: none;
  border-right: 1px solid var(--dp-line-2);
  border-radius: 0;
  padding: 11px 14px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dp-stat:last-child { border-right: none; }
.dp-stat b {
  display: block;
  font-size: 20px;
  font-weight: 600;
  color: var(--dp-t1);
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
}
.dp-stat.bad b { color: var(--dp-warn); }
/* 导入过原著的项目多一格「原著拆解」 */
.dp-stats.six { grid-template-columns: repeat(6, minmax(0, 1fr)); }
/* 原著这一格文字最长，固定两行（数字一行、叫法一行），比挤成参差的三行整齐 */
.dp-stat.src span { line-height: 1.5; white-space: normal; }

/* ---------- 主面板 ---------- */
.dp-board {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 344px;
  background: var(--dr-surface);
  border: 1px solid var(--dp-line);
  border-radius: 11px;
  overflow: hidden;
  align-items: start;
}
.dp-pipe-col { min-width: 0; border-right: 1px solid var(--dp-line-2); }
.dp-side { min-width: 0; }

/* 流程条 */
.dp-stepper {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--dp-line-2);
  background: var(--dr-surface-2);
}
.dp-st-side { flex: none; font-size: 11px; color: var(--dp-t3); white-space: nowrap; }
.dp-st-side.cur b { color: var(--dp-accent); font-weight: 600; }
.dp-steps { flex: 1; display: flex; align-items: center; min-width: 0; }
.dp-step {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  background: none;
  border: 0;
  padding: 2px 0;
  cursor: pointer;
}
.dp-step::before {
  content: '';
  position: absolute;
  top: 9px;
  left: -50%;
  width: 100%;
  height: 2px;
  background: var(--dp-line);
  z-index: 0;
}
.dp-step:first-child::before { display: none; }
.dp-step.passed + .dp-step::before { background: var(--dr-ok-bd); }
.dp-step.stale + .dp-step::before { background: var(--dr-warn-bd); }
.dp-sd {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  background: var(--dr-surface);
  border: 1.5px solid var(--dp-line);
  color: var(--dp-t3);
}
.dp-step.passed .dp-sd { background: var(--dr-ok-bg); border-color: var(--dr-ok-bd); color: var(--dr-ok-text); }
.dp-step.stale .dp-sd { background: var(--dr-warn-bg); border-color: var(--dr-warn-bd); color: var(--dr-warn-text); }
.dp-step.draft .dp-sd { background: var(--dr-info-bg); border-color: var(--dr-info-bd); color: var(--dr-info-text); }
.dp-step.locked .dp-sd { border-style: dashed; }
.dp-step.next .dp-sd {
  border-color: var(--dp-accent);
  color: var(--dp-accent);
  box-shadow: 0 0 0 3px var(--dr-sel-ring);
  animation: dp-pulse 2s ease-in-out infinite;
}
@keyframes dp-pulse {
  0%, 100% { box-shadow: 0 0 0 3px var(--dr-sel-ring); }
  50% { box-shadow: 0 0 0 6px var(--dr-info-bg); }
}

/* 流水线行 */
.dp-prow { border-bottom: 1px solid var(--dp-line-2); }
.dp-prow:last-child { border-bottom: 0; }
.dp-pr-hd {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 14px;
  cursor: pointer;
  min-width: 0;
}
.dp-pr-hd:hover { background: var(--dr-hover); }
.dp-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--dr-dot); }
.dp-prow.passed .dp-dot { background: var(--dr-ok); }
.dp-prow.stale .dp-dot { background: var(--dr-warn); }
.dp-prow.draft .dp-dot { background: var(--dr-info); }
.dp-prow.locked .dp-dot { background: var(--dr-surface); border: 1px dashed var(--dr-text-4); }
.dp-pr-name {
  font-size: 12.5px;
  color: var(--dp-t1);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 220px;
}
.dp-pr-name em { font-style: normal; font-size: 10px; color: var(--dp-t3); margin-left: 4px; }
.dp-badge {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--dr-surface-3);
  color: var(--dp-t2);
  white-space: nowrap;
  flex: none;
}
.dp-prow.passed .dp-badge { background: var(--dr-ok-bg); color: var(--dr-ok-text); }
.dp-prow.stale .dp-badge { background: var(--dr-warn-bg); color: var(--dr-warn-text); }
.dp-prow.draft .dp-badge { background: var(--dr-info-bg); color: var(--dr-info-text); }
.dp-badge.conflict { background: var(--dr-bad-bg-strong); color: var(--dr-bad-text); }
.dp-pr-meta { margin-left: auto; font-size: 11px; color: var(--dp-t3); font-variant-numeric: tabular-nums; white-space: nowrap; }
.dp-pr-time { font-size: 11px; color: var(--dp-t3); width: 74px; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.dp-pr-arrow { color: var(--dr-text-4); font-size: 14px; transition: transform 0.15s; flex: none; }
.dp-prow.open .dp-pr-arrow { transform: rotate(90deg); }

.dp-gate {
  padding: 0 14px 9px 29px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 11.5px;
  color: var(--dr-bad-text);
  line-height: 1.55;
  word-break: break-word;
}
.dp-gate.ok { color: var(--dp-ok); }
.dp-gate > span::before { content: '· '; color: var(--dr-text-4); }

/* 结构化问题单：编号 + 定位 + 消息。改法放 title 悬浮里，看板是总览，不占行高。 */
.dp-gate-row { display: flex; align-items: baseline; gap: 5px; flex-wrap: wrap; }
.dp-gate-id {
  flex: none;
  padding: 0 4px;
  border-radius: 3px;
  background: var(--dr-surface-2);
  color: var(--dr-text-3);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10px;
  line-height: 15px;
}
.dp-gate-ref {
  flex: none;
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10.5px;
  color: var(--dr-text-3);
}
.dp-gate-msg { flex: 1 1 160px; min-width: 0; }
.dp-gate-more { font-size: 11px; color: var(--dr-text-4); }
.dp-gate-miss {
  padding: 0 14px 9px 29px;
  font-size: 11px;
  color: var(--dr-text-4);
  line-height: 1.5;
}

.dp-doc {
  border-top: 1px dashed var(--dp-line-2);
  background: var(--dr-surface-2);
  padding: 10px 14px 14px 29px;
  max-height: 420px;
  overflow: auto;
}
.dp-doc-loading { font-size: 12px; color: var(--dp-t3); }
.dp-md { font-size: 12.5px; line-height: 1.72; color: var(--dr-text-1); }
.dp-md :deep(h1), .dp-md :deep(h2), .dp-md :deep(h3) { font-size: 13.5px; margin: 12px 0 6px; color: var(--dp-t1); }
.dp-md :deep(p) { margin: 0 0 7px; }
.dp-md :deep(code) { background: var(--dr-track); padding: 1px 4px; border-radius: 3px; font-size: 11.5px; }
.dp-md :deep(ul), .dp-md :deep(ol) { padding-left: 18px; margin: 0 0 7px; }
.dp-md :deep(blockquote) {
  margin: 8px 0;
  padding: 6px 10px;
  border-left: 3px solid var(--dp-line);
  border-radius: 0 6px 6px 0;
  background: var(--dr-surface-2);
  color: var(--dp-t2);
  font-size: 12px;
}
.dp-md :deep(pre) { background: var(--dr-track); padding: 8px 10px; border-radius: 6px; overflow: auto; font-size: 11.5px; }
.dp-md :deep(strong) { color: var(--dp-t1); }
/* 表格样式在共用的 drama-theme.css 里（.drama-root .dp-table-wrap），工作台与看板同一套 */

/* ---------- 原著某一章（章节目录点进来的阅读视图） ---------- */
/* 占满 .dp-main 剩余高度：头部固定，只有 .dp-chv-body 内部滚动，底部留白永远滚得到 */
.dp-chapter {
  background: var(--dr-surface);
  border: 1px solid var(--dp-line);
  border-radius: 11px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}
/* 带目录栏时：左目录、右正文，两栏各自滚动；行高钉死 1fr，不许被内容撑开 */
.dp-chapter.toc {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  align-items: stretch;
}
.dp-chv-toc {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--dp-line-2);
  background: var(--dr-surface-2);
}
.dp-chv-toc-hd {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  padding: 11px 10px 4px 12px;
  font-size: 12px;
  color: var(--dp-t1);
}
.dp-chv-toc-hd b { font-weight: 650; }
.dp-chv-toc-hd span { color: var(--dp-t3); font-size: 11px; font-variant-numeric: tabular-nums; }
.dp-chv-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; flex: 1 1 auto; }
/* 目录栏里复用左栏的章节行与工具条，去掉为左栏层级留出的缩进 */
.dp-chv-toc .dp-src-tools { padding: 2px 6px 4px 8px; }
.dp-chv-toc .dp-ch { padding-left: 10px; }
.dp-chv-toc .dp-ch::before { margin-left: 0; margin-right: 2px; }
.dp-chv-toc .dp-src-more { width: calc(100% - 14px); margin: 3px 4px 3px 7px; }
.dp-back.on { color: var(--dp-accent); border-color: var(--dp-accent); background: var(--dr-accent-soft); }
.dp-chv-hd {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
  flex: none;
  padding: 13px 16px 11px;
  border-bottom: 1px solid var(--dp-line-2);
  background: var(--dr-surface-2);
}
.dp-chv-l { flex: 1 1 260px; min-width: 0; }
.dp-chv-kicker { display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--dp-t3); letter-spacing: 0.04em; }
.dp-chv-state { padding: 0 6px; border-radius: 4px; font-size: 10.5px; letter-spacing: 0; }
.dp-chv-state.ok { background: var(--dr-ok-bg); color: var(--dr-ok-text); }
.dp-chv-state.todo { background: var(--dr-surface-3); color: var(--dp-t2); }
.dp-chv-l h2 { margin: 5px 0 0; font-size: 16px; font-weight: 650; color: var(--dp-t1); }
.dp-chv-l h2 small { margin-left: 8px; font-size: 13.5px; font-weight: 500; color: var(--dp-t2); }
.dp-chv-meta { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 5px; font-size: 11px; color: var(--dp-t3); }
.dp-chv-book { max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dp-chv-nav { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-left: auto; }
.dp-chv-nav .dp-select.ex { padding: 2px 6px; font-size: 11.5px; }
/* 拆解入口：主操作用强调色；在跑时「停止」用警示色，和其余中性按钮区分开 */
.dp-back.go { color: var(--dp-accent); border-color: var(--dp-accent); background: var(--dr-accent-soft); font-weight: 600; }
.dp-back.stop { color: var(--dr-warn-text); border-color: var(--dr-warn-text); font-weight: 600; }
/* 拆解进度条：在跑时是进度条，一轮结束后是结论条 */
.dp-ex-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; flex: none; padding: 8px 22px; font-size: 12px; color: var(--dp-t2); border-top: 1px solid var(--dp-line); background: var(--dr-surface-2); }
.dp-ex-bar.error { color: var(--dr-bad-text); background: var(--dr-bad-bg); }
.dp-ex-bar.done { color: var(--dp-t2); }
.dp-ex-bar.interrupted, .dp-ex-bar.stopped { color: var(--dr-warn-text); background: var(--dr-warn-bg-soft); }
.dp-ex-msg { flex: 1 1 auto; min-width: 200px; }
.dp-ex-at { font-size: 11px; color: var(--dp-t3); }
.dp-ex-hint { color: var(--dp-t3); }
.dp-ex-pct { font-variant-numeric: tabular-nums; font-weight: 600; color: var(--dp-t1); }
.dp-ex-track { flex: 1 1 100%; height: 4px; border-radius: 2px; background: var(--dr-surface-3); overflow: hidden; }
.dp-ex-fill { height: 100%; border-radius: 2px; background: var(--dp-accent); transition: width 0.4s ease; }
.dp-ex-spin { width: 10px; height: 10px; border: 2px solid var(--dp-line-2); border-top-color: var(--dp-accent); border-radius: 50%; animation: dp-ex-rot 0.9s linear infinite; }
@keyframes dp-ex-rot { to { transform: rotate(360deg); } }
.dp-ex-problems { margin: 6px 0 6px; padding-left: 18px; line-height: 1.7; }
/* PlotPilot 绑定：写作进度是说明文字，新章节是可点的入口 */
.dp-chv-auto { font-style: normal; margin-left: 4px; color: var(--dp-t3); }
.dp-chv-new { padding: 1px 8px; border-radius: 4px; font-size: 11px; font-weight: 600; color: var(--dp-accent); background: var(--dr-accent-soft); border: 1px solid var(--dp-accent); cursor: pointer; }
.dp-chv-new:hover { filter: brightness(1.05); }
.dp-chv-new:disabled { opacity: 0.5; cursor: default; }
.dp-chv-warn { color: var(--dr-warn-text); }
.dp-chv-body {
  padding: 16px 22px 28px;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
/* 章节正文是拿来读的（一屏几千字），比折叠面板里的文档预览放大一档 */
.dp-md.chapter { max-width: 880px; font-size: 13.5px; line-height: 1.85; }
.dp-md.chapter :deep(h1) { padding-bottom: 6px; border-bottom: 1px solid var(--dp-line-2); font-size: 17px; }
.dp-md.chapter :deep(h2) { font-size: 15px; margin: 16px 0 6px; }
.dp-md.chapter :deep(h3), .dp-md.chapter :deep(h4) { font-size: 13.5px; margin: 12px 0 5px; }
.dp-md.chapter :deep(p) { margin: 0 0 9px; }
.dp-md.chapter :deep(li) { margin-bottom: 3px; }

/* 复核结果 */
.dp-recheck { border-top: 1px solid var(--dp-line-2); background: var(--dr-warn-bg-soft); padding: 10px 14px 14px; }
.dp-rc-hd { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--dp-t1); margin-bottom: 8px; }
.dp-rc-hd span { font-size: 11px; color: var(--dp-t3); }
.dp-x { margin-left: auto; border: 0; background: none; color: var(--dp-t3); cursor: pointer; font-size: 11.5px; }
.dp-rc-body { display: flex; flex-direction: column; gap: 8px; }
.dp-rc-stage { font-size: 12px; line-height: 1.6; }
.dp-rc-stage b { color: var(--dp-t1); font-weight: 600; }
.dp-rc-stage .err { color: var(--dr-bad-text); padding-left: 8px; }
.dp-rc-stage .warn { color: var(--dr-warn-text); padding-left: 8px; }
.dp-rc-ok { font-size: 12px; color: var(--dp-ok); }

/* 右栏 */
.dp-next {
  position: sticky;
  top: 0;
  z-index: 2;
  margin: 12px 14px;
  border: 1px solid var(--dr-sel-bd);
  background: var(--dr-accent-soft);
  border-radius: 10px;
  padding: 11px 13px;
}
.dp-nx-hd { font-size: 11px; color: var(--dr-info-text); letter-spacing: 0.04em; margin-bottom: 4px; }
.dp-nx-t { font-size: 14px; font-weight: 650; color: var(--dr-next-t1); }
.dp-nx-d { font-size: 12px; color: var(--dr-next-t2); line-height: 1.6; margin-top: 4px; }
/* next_action.hint 是300+ 字的多步说明（"请到「原著」页…再跑…"），内联会把
   下一步卡片撑爆——截两行保留"发生了什么"，全文收进 title（摸排 P2-12）。 */
.dp-nx-d.clamp {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  cursor: help;
}
.dp-nx-m { display: flex; align-items: center; gap: 7px; margin-top: 8px; font-size: 11px; color: var(--dr-next-t3); }
.dp-nx-m .st { padding: 1px 6px; border-radius: 4px; background: var(--dr-info-bg); color: var(--dr-info-text); }
.dp-nx-m .st.stale { background: var(--dr-warn-bg); color: var(--dr-warn-text); }
.dp-nx-m .st.draft { background: var(--dr-info-bg); color: var(--dr-info-text); }
.dp-nx-m .st.empty { background: var(--dr-surface-3); color: var(--dr-text-2); }
.dp-nx-done { font-size: 12.5px; color: var(--dp-ok); margin-top: 4px; }
.dp-nx-go {
  margin-top: 10px;
  width: 100%;
  border: 1px solid var(--dr-next-bd);
  border-radius: 7px;
  background: var(--dr-surface);
  color: var(--dr-next-t1);
  font: inherit;
  font-size: 11.5px;
  padding: 5px 8px;
  cursor: pointer;
  transition: border-color 0.14s, color 0.14s;
}
.dp-nx-go:hover { border-color: var(--dp-accent); color: var(--dp-accent); }

.dp-sec { border-top: 1px solid var(--dp-line-2); padding: 12px 14px 14px; }
.dp-sec-hd { font-size: 11.5px; color: var(--dp-t3); margin-bottom: 9px; letter-spacing: 0.03em; }
.dp-sec-hd span { color: var(--dp-t2); }

.dp-films { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 9px; }
.dp-film { border: 1px solid var(--dp-line); border-radius: 8px; overflow: hidden; background: var(--dr-surface); }
.dp-film video { display: block; width: 100%; aspect-ratio: 9/16; max-height: 208px; background: var(--dr-video-bg); object-fit: contain; }
.dp-film-m { display: flex; align-items: center; gap: 6px; padding: 5px 7px; font-size: 10.5px; color: var(--dp-t3); }
.dp-film-n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.dp-shots { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 6px; }
.dp-shot {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11.5px;
  padding: 6px 8px;
  border: 1px solid var(--dp-line);
  border-radius: 6px;
  background: var(--dr-surface);
  min-width: 0;
}
.dp-shot.done { border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); }
.dp-shot-id { font-family: var(--dp-mono); font-size: 10.5px; color: var(--dp-t3); flex: none; }
.dp-shot-n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dp-t1); }
.dp-shot-v { font-size: 10.5px; color: var(--dp-t3); flex: none; }
.dp-shot.done .dp-shot-v { color: var(--dp-ok); }

.dp-empty {
  font-size: 12px;
  color: var(--dp-t3);
  line-height: 1.7;
  background: var(--dr-hover);
  border: 1px dashed var(--dp-line);
  border-radius: 8px;
  padding: 11px 13px;
}
.dp-empty code { background: var(--dr-track); padding: 1px 4px; border-radius: 3px; font-size: 11px; }
.dp-empty.big { padding: 34px; text-align: center; font-size: 13px; }

/* ---------- 矩阵 ---------- */
.dp-matrix {
  background: var(--dr-surface);
  border: 1px solid var(--dp-line);
  border-radius: 11px;
  padding: 14px 16px 16px;
}
.dp-mx-hd { display: flex; align-items: baseline; gap: 9px; margin-bottom: 12px; flex-wrap: wrap; }
.dp-mx-hd b { font-size: 13px; color: var(--dp-t1); }
.dp-mx-hd span { font-size: 11.5px; color: var(--dp-t3); }
.dp-mx-head, .dp-mx-row {
  display: grid;
  grid-template-columns: 62px repeat(var(--cols, 8), minmax(0, 1fr)) 52px;
  gap: 6px;
  align-items: center;
}
.dp-mx-head { margin-bottom: 6px; }
.dp-mx-col { font-size: 10.5px; color: var(--dp-t3); text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dp-mx-row {
  padding: 4px 0;
  cursor: pointer;
  border-radius: 6px;
}
.dp-mx-row:hover { background: var(--dr-hover); }
.dp-mx-ep { font-size: 11.5px; font-family: var(--dp-mono); color: var(--dp-t2); }
.dp-mx-cell { position: relative; height: 22px; border-radius: 5px; border: 1px solid var(--dr-line); background: var(--dr-cell); }
.dp-mx-cell.passed { background: var(--dr-ok-bg); border-color: var(--dr-ok-bd); }
.dp-mx-cell.stale { background: var(--dr-warn-bg); border-color: var(--dr-warn-bd); }
.dp-mx-cell.draft { background: var(--dr-info-bg); border-color: var(--dr-info-bd); }
.dp-mx-cell.locked { background: var(--dr-surface); border-style: dashed; }
/*
  有必须改的问题单：底色仍按五态给（状态不能被问题单盖掉），只加红框 + 右上角红点。
  悬浮看编号 / 定位 / 改法——矩阵格只有 22px 高，塞不下文字。
*/
.dp-mx-cell.blocked { border-color: var(--dr-bad-bd); box-shadow: inset 0 0 0 1px var(--dr-bad-bd); }
.dp-mx-cell.blocked::after {
  content: '';
  position: absolute;
  top: -3px;
  right: -3px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dr-bad);
  box-shadow: 0 0 0 1.5px var(--dr-surface);
}
.dp-mx-meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  font-size: 10.5px;
  color: var(--dp-t3);
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.dp-mx-blk {
  font-style: normal;
  font-size: 9.5px;
  line-height: 14px;
  min-width: 14px;
  padding: 0 3px;
  border-radius: 7px;
  background: var(--dr-bad);
  color: #fff;
  text-align: center;
}
.dp-mx-stage { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--dp-line-2); max-width: 780px; }
.dp-mx-stage-hd { font-size: 11.5px; color: var(--dp-t3); margin-bottom: 8px; }
.dp-mx-stage-hd span { margin-left: 8px; color: var(--dr-text-4); }
.dp-st-stage { display: flex; align-items: center; gap: 9px; padding: 3px 0; }
.dp-st-name { width: 84px; flex: none; font-size: 11.5px; color: var(--dp-t2); }
.dp-st-track { flex: 1; height: 6px; border-radius: 3px; background: var(--dr-track); overflow: hidden; }
.dp-st-track i { display: block; height: 100%; background: var(--dr-info-bd); border-radius: 3px; }
.dp-st-stage.ok .dp-st-track i { background: var(--dr-ok); }
.dp-st-num { width: 44px; flex: none; text-align: right; font-size: 11px; color: var(--dp-t3); font-variant-numeric: tabular-nums; }

.dp-mx-legend { display: flex; gap: 14px; margin-top: 12px; flex-wrap: wrap; font-size: 11px; color: var(--dp-t3); }
.dp-mx-legend i { display: inline-block; width: 11px; height: 11px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; border: 1px solid var(--dr-line); background: var(--dr-cell); }
.dp-mx-legend i.passed { background: var(--dr-ok-bg); border-color: var(--dr-ok-bd); }
.dp-mx-legend i.stale { background: var(--dr-warn-bg); border-color: var(--dr-warn-bd); }
.dp-mx-legend i.draft { background: var(--dr-info-bg); border-color: var(--dr-info-bd); }
.dp-mx-legend i.locked { background: var(--dr-surface); border-style: dashed; }
.dp-mx-legend i.blocked { position: relative; border-color: var(--dr-bad-bd); box-shadow: inset 0 0 0 1px var(--dr-bad-bd); }
.dp-mx-legend i.blocked::after {
  content: '';
  position: absolute;
  top: -3px;
  right: -3px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dr-bad);
}

/* ---------- 文件 ---------- */
.dp-files { background: var(--dr-surface); border: 1px solid var(--dp-line); border-radius: 11px; padding: 13px 16px 16px; }
.dp-fl-tools { display: flex; align-items: center; gap: 9px; margin-bottom: 13px; flex-wrap: wrap; }
.dp-select {
  font: inherit;
  font-size: 12px;
  padding: 3px 7px;
  border: 1px solid var(--dr-line);
  border-radius: 6px;
  background: var(--dr-surface);
  color: var(--dp-t1);
}
.dp-fl-cnt { font-size: 11.5px; color: var(--dp-t3); }
.dp-fl-group { margin-bottom: 12px; }
.dp-fl-gh {
  font-size: 11.5px;
  color: var(--dp-t2);
  padding: 4px 0;
  border-bottom: 1px solid var(--dp-line-2);
  margin-bottom: 2px;
}
.dp-fl-gh span { color: var(--dp-t3); margin-left: 6px; }
.dp-fl-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 5px 4px;
  font-size: 12px;
  color: var(--dp-t1);
  text-decoration: none;
  border-radius: 5px;
}
.dp-fl-row:hover { background: var(--dr-hover); }
.dp-fl-row.plain { cursor: default; }
.dp-fl-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dp-fl-stage { font-size: 11px; color: var(--dp-t3); width: 84px; flex: none; text-align: right; }
.dp-fl-ext { font-size: 10px; color: var(--dp-t3); background: var(--dr-surface-3); border-radius: 3px; padding: 0 4px; width: 34px; text-align: center; flex: none; }
.dp-fl-size { font-size: 11px; color: var(--dp-t3); width: 62px; text-align: right; font-variant-numeric: tabular-nums; }
.dp-fl-time { font-size: 11px; color: var(--dp-t3); width: 76px; text-align: right; font-variant-numeric: tabular-nums; }
/* ---------- 响应式 ---------- */
@media (max-width: 1180px) {
  .dp-board { grid-template-columns: minmax(0, 1fr); }
  .dp-pipe-col { border-right: 0; border-bottom: 1px solid var(--dp-line-2); }
  .dp-stats, .dp-stats.six { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .dp {
    grid-template-columns: minmax(0, 1fr);
    height: auto;
    min-height: calc(100vh - 24px);
    overflow: visible;
  }
  .dp-main { overflow: visible; }
  .dp-rail {
    display: block;
    overflow: visible;
    border-right: 0;
    border-bottom: 1px solid var(--dp-line);
    padding: 10px;
  }
  /* 窄屏：项目卡换行平铺，章节目录落到卡片下方（不再占满剩余高度，随页面滚） */
  .dp-rail-cards { flex-direction: row; flex-wrap: wrap; gap: 9px; overflow: visible; align-items: flex-start; }
  .dp-pcard { min-width: 176px; margin-bottom: 0; flex: 1 0 176px; }
  .dp-src { flex: 1 1 176px; min-width: 176px; margin: 0; }
  .dp-src.open { display: flex; flex: 1 0 100%; min-height: 0; }
  .dp-src-hd { flex: none; }
  .dp-src-scroll { flex: none; max-height: 320px; }
  .dp-err { margin-top: 10px; }
  .dp-top-r { margin-left: 0; width: 100%; }
  .dp-eps { overflow-x: auto; }
}
/* ---------- 原文（纯文本）与「原文 / 拆解」切换 ---------- */
/* 小说正文不是 Markdown：交给渲染器会把单个换行吞成一大段，所以原文按纯文本原样显示 */
.dp-plain {
  max-width: 880px;
  font-size: 13.5px;
  line-height: 1.85;
  color: var(--dr-text-1);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.dp-chv-tabs {
  display: inline-flex;
  gap: 2px;
  margin-top: 9px;
  padding: 2px;
  background: var(--dr-track);
  border-radius: 7px;
}
.dp-chv-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: none;
  font: inherit;
  font-size: 11.5px;
  color: var(--dp-t2);
  padding: 3px 12px;
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
}
.dp-chv-tabs button.on {
  background: var(--dr-surface);
  color: var(--dp-t1);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}
.dp-chv-tab-ok { font-style: normal; font-size: 10px; font-weight: 700; color: var(--dp-ok); }
.dp-chv-tag {
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  line-height: 1.6;
  color: var(--dp-accent);
  background: var(--dr-accent-soft);
  border: 1px solid var(--dr-sel-bd);
}

/* ---------- 导入原著 ---------- */
/* 强调按钮用「浅底 + 描边 + 强调色文字」而不是实心色块：
   暗色主题下强调色本身是浅紫，实心底上压白字会看不清。 */
.dp-imp-btn {
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--dp-accent);
  background: var(--dr-accent-soft);
  border: 1px solid var(--dp-accent);
  border-radius: 7px;
  padding: 6px 14px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s, border-color 0.14s, color 0.14s;
}
.dp-imp-btn:hover { background: var(--dr-sel-ring); }
.dp-imp-btn:disabled { opacity: 0.5; cursor: default; }
.dp-imp-btn.sm { font-size: 11.5px; padding: 3px 11px; }
.dp-imp-btn.ghost { color: var(--dp-t2); background: var(--dr-surface); border-color: var(--dp-line); }
.dp-imp-btn.ghost:hover { color: var(--dp-accent); border-color: var(--dp-accent); background: var(--dr-hover); }
.dp-imp-btn.danger { color: var(--dr-bad-text); background: var(--dr-bad-bg); border-color: var(--dr-bad-bd); }
.dp-imp-btn.danger:hover { background: var(--dr-bad-bg-strong); }
.dp-empty-act { margin-top: 16px; display: flex; justify-content: center; gap: 8px; flex-wrap: wrap; }

/* 弹窗：挂到 body 上，遮罩盖住整页（含主站的星尘背景） */
.dp-mask {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.45);
  color: var(--dp-t1);
  /* 弹窗挂在 body 上，拿不到 .dp 里的 --dp-* 别名；复用同一批按钮/标签样式，这里补一份同样的映射 */
  --dp-line: var(--dr-line);
  --dp-line-2: var(--dr-line-2);
  --dp-t1: var(--dr-text-1);
  --dp-t2: var(--dr-text-2);
  --dp-t3: var(--dr-text-3);
  --dp-accent: var(--dr-accent);
  --dp-ok: var(--dr-ok);
}
.dp-modal {
  width: min(620px, 100%);
  max-height: min(78vh, 720px);
  display: flex;
  flex-direction: column;
  background: var(--dr-surface);
  border: 1px solid var(--dp-line);
  border-radius: 12px;
  box-shadow: 0 18px 48px rgba(15, 23, 42, 0.28);
  overflow: hidden;
}
.dp-md-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
  padding: 12px 16px;
  border-bottom: 1px solid var(--dp-line-2);
  background: var(--dr-surface-2);
  font-size: 14px;
}
.dp-md-hd b { color: var(--dp-t1); font-weight: 650; }
.dp-md-tabs {
  display: flex;
  gap: 2px;
  flex: none;
  margin: 12px 16px 0;
  padding: 2px;
  background: var(--dr-track);
  border-radius: 8px;
}
.dp-md-tabs button {
  flex: 1;
  border: 0;
  background: none;
  font: inherit;
  font-size: 12.5px;
  color: var(--dp-t2);
  padding: 5px 10px;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
}
.dp-md-tabs button.on {
  background: var(--dr-surface-hi);
  color: var(--dp-t1);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}
.dp-md-body { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; padding: 12px 16px 16px; overflow-y: auto; }
.dp-md-hint { font-size: 12px; line-height: 1.7; color: var(--dp-t3); }
.dp-md-tools { display: flex; align-items: center; gap: 8px; margin: 10px 0; flex: none; }
.dp-novels { display: flex; flex-direction: column; gap: 6px; }
.dp-novel {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 11px;
  border: 1px solid var(--dp-line);
  border-radius: 8px;
  background: var(--dr-surface);
}
.dp-novel.cur { border-color: var(--dr-sel-bd); background: var(--dr-accent-soft); }
.dp-nv-l { flex: 1; min-width: 0; }
.dp-nv-t { font-size: 13px; font-weight: 600; color: var(--dp-t1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dp-nv-t .dp-chv-tag { margin-left: 8px; }
.dp-nv-m { font-size: 11.5px; color: var(--dp-t3); margin-top: 2px; font-variant-numeric: tabular-nums; }
.dp-md-drop { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 18px 0 4px; }
.dp-prog { width: 100%; max-width: 420px; font-size: 11.5px; color: var(--dp-t3); font-variant-numeric: tabular-nums; }
.dp-prog-track { height: 6px; margin-top: 5px; border-radius: 3px; background: var(--dr-track); overflow: hidden; }
.dp-prog-track i { display: block; height: 100%; border-radius: 3px; background: var(--dp-accent); transition: width 0.15s; }
.dp-conflict {
  flex: none;
  margin: 0 16px 16px;
  padding: 11px 13px;
  border: 1px solid var(--dr-warn-bd);
  border-radius: 8px;
  background: var(--dr-warn-bg);
  color: var(--dr-warn-text);
  font-size: 12.5px;
  line-height: 1.65;
}
.dp-conflict-act { display: flex; align-items: center; gap: 8px; margin-top: 10px; }

@media (max-width: 620px) {
  .dp-main { padding: 10px 10px 24px; }
  .dp-stats, .dp-stats.six { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dp-pr-name { max-width: 44vw; }
  .dp-pr-time { display: none; }
  .dp-st-side { display: none; }
  .dp-mx-head, .dp-mx-row { grid-template-columns: 48px repeat(var(--cols, 8), minmax(0, 1fr)) 38px; gap: 3px; }
  .dp-mx-col { font-size: 9px; }
  .dp-films { grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); }
}

/* 章节阅读模式：去掉外层留白与无关大卡，头部收成紧凑工具条，高度全部留给正文 */
.dp-main.ch-mode { padding: 0; overflow: hidden; }
.dp-main.ch-mode .dp-chapter { border: 0; border-radius: 0; }
.dp-chv-hd.compact { display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 8px 12px; }
.dp-chv-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.dp-chv-hd.compact .dp-chv-l { display: flex; align-items: center; gap: 8px; flex: 0 1 auto; min-width: 0; flex-wrap: nowrap; }
.dp-chv-hd.compact .dp-chv-l h2 { margin: 0; font-size: 14px; font-weight: 650; color: var(--dp-t1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 420px; }
.dp-chv-hd.compact .dp-chv-l h2 small { font-size: 12.5px; margin-left: 4px; }
.dp-chv-seq { font-size: 11px; font-weight: 500; color: var(--dp-t3); margin-right: 4px; font-variant-numeric: tabular-nums; }
.dp-chv-inline-meta { font-size: 11px; color: var(--dp-t3); white-space: nowrap; }
.dp-chv-tools { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-left: auto; }
.dp-chv-tools .dp-back { padding: 2px 8px; font-size: 11.5px; white-space: nowrap; }
.dp-chv-tools .dp-select.ex { padding: 2px 4px; font-size: 11px; }
.dp-chv-hd.compact .dp-chv-tabs { margin-top: 0; }
.dp-chv-hd.compact .dp-chv-tabs button { padding: 2px 10px; }
.dp-chv-subbar { display: flex; flex-direction: column; gap: 6px; padding-top: 6px; border-top: 1px dashed var(--dp-line); font-size: 11px; color: var(--dp-t3); }
.dp-chv-sub-meta, .dp-chv-sub-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.dp-chv-sub-actions .dp-back { padding: 2px 8px; font-size: 11px; }
</style>
