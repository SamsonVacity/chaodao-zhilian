<script setup lang="ts">
/**
 * 短剧工坊 · 项目页（/drama/:id）——「看」和「做」合并成同一页，用顶部标签切换
 *
 *   ?tab=pipeline  流水线（动手）：选集 · 阶段轨道 · 文档编辑 · AI 生产
 *   ?tab=matrix    总览（观察）：本集/全部集矩阵 · 阶段瓶颈 · 下一步
 *   ?tab=source    原著：章节目录 + 每章拆解结果
 *   ?tab=memory    记忆：7 份连载记忆 + 一致性检查
 *   ?tab=review    审查：成片审查报告与问题单
 *
 * 合并前的三个页面（工作台 / 进度看板 / 制作成果）各有一套顶栏、各拉一次全量数据，
 * 来回看一次要跳两次页；现在共用一页一个外壳，点矩阵某一行直接落到那一集的流水线。
 * 状态判定仍然只在 sidecar 的 /api/scan 算，这里不自算。
 *
 * 顶栏的项目下拉只负责切换当前项目；跨项目总览在工坊首页的「总览」页签
 * （/drama?view=overview，旧地址 /drama/all、/drama/progress 已重定向过去）。
 *
 * 一次只盯一集、一份文档：
 *   左栏   = 选集（EP001…），加集、删集
 *   轨道   = 8 个创作阶段的状态（通过 / 有草稿 / 可做 / 锁住），点一下切到那一阶段
 *   文档区 = 看 / 改当前阶段的产出（Markdown）
 *   AI 区  = 让模型重写这一阶段，流式出字，完了自动过门禁
 *
 * 依赖是硬的：上游阶段没过，下游阶段就是锁住的，按钮是灰的。
 * 这不是我前端加的限制，是 sidecar 那边 can_run 的判断，官方门禁说了算。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NConfigProvider, NInput, NModal, NSpin, createDiscreteApi, darkTheme } from 'naive-ui'
import { renderMarkdown } from '@/components/drama/markdown'
import DramaThemeToggle from '@/components/drama/DramaThemeToggle.vue'
import DramaBoardPanel from './DramaBoardPanel.vue'
import { useDramaTheme } from '@/composables/useDramaTheme'
import request from '@/api/request'
import type { DramaGateFixResult } from '@/api/drama'
import {
  createDramaEpisode,
  deleteDramaEpisode,
  deleteDramaStageDoc,
  gateDramaStage,
  fixDramaGate,
  translateDramaText,
  exportDramaEpisode,
  getDramaPipeline,
  getDramaProject,
  getDramaStageDoc,
  listDramaProjects,
  runDramaPipeline,
  saveDramaStageDoc,
  stopDramaPipeline,
  updateDramaProject,
  getDramaMemory,
  saveDramaMemoryFile,
  checkDramaMemory,
  syncDramaMemory,
  getSourceBook,
  startSourceBook,
  stopSourceBook,
  type SourceBookStatus,
  type DramaMemoryFile,
  type DramaMemoryCheck,
  type DramaProjectDetail,
  type DramaProjectSummary,
  type DramaStageState,
  type DramaGateIssue,
  getDramaInject,
  getDramaLlmConfig,
  probeDramaLlm,
  saveDramaLlmStages,
  type DramaLlmConfig,
  type InjectStats,
  type PipelineSnapshot,
  type PipelineStep,
  type RunPipelineOptions,
  type DramaSseEvent,
  type StageLlmInfo,
  dramaFileUrl,
  getDramaDocVersions,
  getDramaDocVersion,
  restoreDramaDocVersion,
  type DramaDocVersion,
  getDramaImagePrompts,
  startDramaImageGenTask,
  getDramaImageGenTask,
  getDramaRecentCandidates,
  type DramaRecentCandidateBatch,
  confirmDramaImage,
  getDramaSavedImages,
  preflightDrama,
  probeDramaImage,
  bindDramaImage,
  type DramaImagePromptEntry,
  type DramaImageGenResult,
  type DramaSavedImage,
  type DramaMusicEntry,
  type DramaPreflightResult,
  getDramaReviewLoop,
  getDramaUsageStats,
  getDramaImageDelivery,
  startDramaImageBatch,
  getDramaImageBatchStatus,
  stopDramaImageBatch,
  packDramaImagesZip,
  type DramaReviewLoop,
  type DramaReviewLoopItem,
  type DramaUsageStats,
  type DramaImageDelivery,
  type DramaImageBatchResult,
  getDramaQa,
  type DramaQaOverview,
  type DramaUpgradeOffer,
  startSourceExtract,
  getSourceExtract,
} from '@/api/drama'
import { useAuthStore } from '@/stores/auth'
import { getUsageByTag, stageLabel, type UsageByTagResponse } from '@/api/usage'
import {
  directorHint,
  parseDirectorDocPick,
  parseStyleSuggestionFromText,
  type AutoDirectorInfo,
  type AutoDirectorPick,
} from '@/constants/directorStyles'
import DirectorStyleGuide from '@/components/drama/DirectorStyleGuide.vue'
import StageRail from '@/components/drama/StageRail.vue'
import NextActionCard from '@/components/drama/NextActionCard.vue'
import GateCard from '@/components/drama/GateCard.vue'
import DocPane from '@/components/drama/DocPane.vue'
import BookPanel from '@/components/drama/BookPanel.vue'
import SettingsDrawer from '@/components/drama/SettingsDrawer.vue'
import DramaStartScreen from '@/components/drama/DramaStartScreen.vue'
import DramaDeliveryScreen from '@/components/drama/DramaDeliveryScreen.vue'
import DramaMusicPanel from '@/components/drama/DramaMusicPanel.vue'
import BatchQueuePanel from '@/components/drama/BatchQueuePanel.vue'

const { message: msg } = createDiscreteApi(['message'])
const { theme } = useDramaTheme()

/** naive-ui 组件（输入框/按钮/弹窗）跟随本页明暗，否则深色底上会有白底控件 */
const naiveTheme = computed(() => (theme.value === 'dark' ? darkTheme : null))

/** naive-ui 主色跟随工坊的钨丝琥珀（默认是暗色绿色，和整套界面不搭） */
const naiveOverrides = computed(() => {
  const dark = theme.value === 'dark'
  const accent = dark ? '#e6a15b' : '#b45309'
  const onAccent = dark ? '#1a1309' : '#ffffff'
  return {
    common: {
      primaryColor: accent,
      primaryColorHover: dark ? '#f0b272' : '#9a4608',
      primaryColorPressed: dark ? '#cf8f4c' : '#833c07',
      primaryColorSuppl: accent,
      errorColor: dark ? '#c9665e' : '#b3362d',
      errorColorHover: dark ? '#d97b72' : '#9c2a22',
      errorColorPressed: dark ? '#b25a53' : '#8a241d',
      errorColorSuppl: dark ? '#c9665e' : '#b3362d',
      warningColor: dark ? '#c9964f' : '#a16207',
      warningColorHover: dark ? '#d9a862' : '#8a5206',
      warningColorPressed: dark ? '#b3853f' : '#754504',
      warningColorSuppl: dark ? '#c9964f' : '#a16207',
      borderRadius: '8px',
      borderRadiusSmall: '6px',
      // 弹层 / 抽屉 / 输入框也走暖墨底，不再出现默认的蓝灰面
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
      textColorPrimary: onAccent,
      textColorHoverPrimary: onAccent,
      textColorPressedPrimary: onAccent,
      textColorFocusPrimary: onAccent,
      borderRadiusTiny: '6px',
      borderRadiusSmall: '7px',
      borderRadiusMedium: '8px',
      borderRadiusLarge: '8px',
    },
  }
})
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

// ---------- 标签页 ----------

type Tab = 'pipeline' | 'music' | 'matrix' | 'source' | 'memory' | 'review' | 'images'
type Screen = 'start' | 'pipeline' | 'delivery'

const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'pipeline', label: '流水线', hint: '选集 · 阶段 · 文档 · 编排' },
  { id: 'music', label: '音乐', hint: '全剧统一配乐方案（贯穿整部剧的曲库，所有分集共用一份《配乐方案.md》，不随分集切换）' },
  { id: 'matrix', label: '总览', hint: '本集与全部集的阶段矩阵、卡在哪' },
  { id: 'source', label: '原著', hint: '原著的章节目录和每章拆解结果' },
  { id: 'memory', label: '记忆', hint: '7 份连载记忆 + 一致性检查' },
  { id: 'review', label: '审查', hint: '审查报告问题单与按阶段一键回修' },
  { id: 'images', label: '图片交付', hint: '参考图/首帧绑定进度、批量出图、打包下载' },
]

const TAB_IDS = TABS.map((t) => t.id)
/**
 * 只认这三个标签。
 *
 * 旧的 ?tab=media / ?tab=files 已经下线（成片与文件并回「文件与成片」以外的视图，
 * 按草图不再单独占标签）。旧链接不报错，静默落到流水线，别让人看到空白页。
 */
const readTab = (v: unknown): Tab => {
  if (TAB_IDS.includes(v as Tab)) return v as Tab
  return 'pipeline'
}

const tab = ref<Tab>(readTab(route.query.tab))

/** 三屏主视图：开工台 / 流水线 / 交付台。显式带旧 tab 深链（非 pipeline）时自动落在流水线屏，兼容旧链接。 */
const readScreen = (q: typeof route.query): Screen => {
  if (q.screen === 'start' || q.screen === 'pipeline' || q.screen === 'delivery') return q.screen
  if (q.tab && q.tab !== 'pipeline') return 'pipeline'
  if (q.ratioRerun || q.countRerun) return 'pipeline'
  return 'start'
}
const screen = ref<Screen>(readScreen(route.query))
const screenRefreshToken = ref(0)

function setScreen(sc: Screen) {
  if (screen.value === sc) return
  screen.value = sc
  const q: Record<string, any> = { ...route.query, screen: sc }
  if (sc !== 'pipeline') delete q.tab
  router.replace({ query: q })
}

watch(
  () => route.query.screen,
  () => {
    const next = readScreen(route.query)
    if (next !== screen.value) screen.value = next
  },
)

watch(screen, (sc) => {
  if (sc === 'pipeline') {
    void loadPipeline()
    if (tab.value === 'source') void syncBookStatus()
    if (tab.value === 'images') void loadImageDelivery()
  }
})

/** 切标签写进 URL：刷新 / 分享 / 后退都还停在同一个标签上 */
function setTab(t: Tab) {
  if (tab.value === t && screen.value === 'pipeline') return
  tab.value = t
  screen.value = 'pipeline'
  router.replace({ query: { ...route.query, screen: 'pipeline', tab: t } })
}

watch(
  () => route.query.tab,
  (v) => {
    const t = readTab(v)
    if (t !== tab.value) tab.value = t
  }
)

// ---------- 项目切换 ----------

const projects = ref<DramaProjectSummary[]>([])
const projSwitching = ref(false)

const loadProjects = async () => {
  try {
    const d = await listDramaProjects()
    projects.value = d.projects || []
  } catch {
    // 项目列表只服务于下拉，拉不到不影响主体（下拉里还留着「全部项目」）
  }
}

const onSwitchProject = (e: Event) => {
  const v = (e.target as HTMLSelectElement).value
  if (!v || v === pid.value) return
  projSwitching.value = true
  router
    .push({ path: `/drama/${v}`, query: { tab: 'pipeline' } })
    .finally(() => (projSwitching.value = false))
}

// ---------- 状态 ----------

const pid = ref(String(route.params.id || ''))
const loading = ref(true)
const err = ref('')
const proj = ref<DramaProjectDetail | null>(null)
/** 初始分集可来自 URL（从「全部项目」矩阵点进来时带 ?ep=EP003） */
const ep = ref(String(route.query.ep || ''))
const stageId = ref('')
let initialStage = typeof route.query.stage === 'string' ? route.query.stage : ''
/** 改了画幅后从项目页带 ?ratioRerun=1&from=…&to=… 过来：加载完项目再弹「是否重跑相关阶段」 */
const RATIO_RERUN_STAGES = ['assets', 'image-prompts', 'director', 'storyboard', 'video-prompts']
let ratioQueryHandled = false


/** 当前阶段的文档 */
const docText = ref('')
const docLoading = ref(false)
const editing = ref(false)
const saving = ref(false)

/** AI 生成 */
const instruction = ref('')
/** 「导演风格说明」弹层 */
const styleGuideOpen = ref(false)
/** 一键跑本集时是否连可选阶段（原著分析 / 对标拆解）一起跑 */
const includeOptional = ref(false)

/**
 * 原著进度提示：进入工作台就能看到「要不要先拆、按计划集数×时长建议拆到第几章」。
 * 有原著拆解时「原著分析」已自动成为前置（后端口径），这里只做提醒与入口。
 */
const sourceBanner = computed(() => {
  const s = proj.value?.source
  if (!s || s.state !== 'ready') return null
  const est = proj.value?.source_estimate || null
  const name = s.source_name || '未命名原著'
  const total = s.chapter_count || 0
  const done = s.done || 0
  const analyzePassed =
    proj.value?.stages?.find((x) => x.id === 'analyze')?.status === 'passed'
  const analyzeHint = analyzePassed
    ? '「原著分析」已通过；之后补拆了更多章，想刷新分集候选可点该阶段重新生成。'
    : '直接点「一键跑本集」会先自动跑「原著分析」；想让分集候选更准可继续拆。'
  if (done <= 0) {
    return {
      kind: 'warn' as const,
      title: `本项目已导入原著《${name}》（共 ${total} 章），还没有拆解`,
      detail: est
        ? `按计划 ${est.episodes} 集 × ${est.target_seconds}s，建议先拆约 ${est.low}–${est.high} 章；「原著分析」只读逐章提取，零拆解时跑不了。`
        : '「原著分析」只读逐章提取，零拆解时跑不了；先到「原著」页拆解前几章。',
      go: true,
    }
  }
  if (est && !est.reached) {
    return {
      kind: 'info' as const,
      title: `原著已拆 ${done}/${total} 章，还没到建议范围（约 ${est.low}–${est.high} 章）`,
      detail:
        `按计划 ${est.episodes} 集 × ${est.target_seconds}s，每集约消化 ${est.per_ep_low}–${est.per_ep_high} 章` +
        `${est.calibrated ? '（按已拆章节的实际情节密度校准）' : '（经验估算，拆出章节后会校准）'}。` +
        analyzeHint,
      go: true,
    }
  }
  if (est && est.reached) {
    return {
      kind: 'ok' as const,
      title: `原著已拆 ${done}/${total} 章，达到建议范围（约 ${est.low}–${est.high} 章）`,
      detail: analyzePassed
        ? '「原著分析」已通过；可以继续补拆后续章节。'
        : '一键跑本集会先自动跑「原著分析」（只读逐章提取），再进入故事开发。',
      go: false,
    }
  }
  return null
})
const streamText = ref('')
/** 批量队列等非本页 runPipeline 发起的流式事件桥接期间为 true（防止 watch(stageId) 误清实时正文） */
const batchStreamActive = ref(false)

/**
 * 流式正文微批合并：模型逐 token 推 delta 时，不要每个 token 都触发一次全量 Markdown 渲染
 * （长文 + 提示词块渲染较重，频繁同步渲染会卡住主线程，表现为「页面不跟着实时显示」）。
 * 缓冲累积后每 40ms 最多落盘到响应式 ref 一次；步骤结束/切步骤时立即 flush。
 */
let streamBuf = ''
let streamFlushTimer: number | null = null
const flushStreamText = () => {
  if (streamFlushTimer !== null) {
    window.clearTimeout(streamFlushTimer)
    streamFlushTimer = null
  }
  streamText.value = streamBuf
}
const appendStreamDelta = (text: string) => {
  if (!text) return
  streamBuf += text
  if (streamFlushTimer === null) {
    streamFlushTimer = window.setTimeout(() => {
      streamFlushTimer = null
      streamText.value = streamBuf
    }, 40)
  }
}
const resetStreamText = () => {
  if (streamFlushTimer !== null) {
    window.clearTimeout(streamFlushTimer)
    streamFlushTimer = null
  }
  streamBuf = ''
  streamText.value = ''
}
onBeforeUnmount(() => {
  if (streamFlushTimer !== null) window.clearTimeout(streamFlushTimer)
})

// ---------- 全书汇总（书级 S1 + S3–S5，后台 map-reduce）与分集地图摘要 ----------


const bookLive = ref<SourceBookStatus | null>(null)
const bookBusy = ref(false)
let bookTimer: number | null = null

const bookRunning = computed(() => !!bookLive.value?.running)
const bookOutputs = computed(() => bookLive.value?.outputs || proj.value?.source_book?.outputs || {})
const bookCandidates = computed(
  () => bookLive.value?.candidates ?? proj.value?.source_book?.candidates ?? 0,
)
const bookStatus = computed(() => {
  const live = bookLive.value
  const brief = proj.value?.source_book
  return {
    status: live?.status || brief?.status || 'idle',
    message: live?.message || brief?.message || '',
    ready: !!brief?.ready,
  }
})
const bookTagText = computed(() => {
  const s = bookStatus.value.status
  return (
    {
      running: '汇总中',
      done: '已完成',
      stopped: '已停止',
      error: '失败',
      interrupted: '已中断',
    } as Record<string, string>
  )[s] || (bookStatus.value.ready ? '已完成' : '未生成')
})
const mapInfo = computed(() => proj.value?.episode_map || null)
const curEpMapItem = computed(
  () => (mapInfo.value?.items || []).find((it) => it.episode_id === ep.value) || null,
)
const exEpBusy = ref(false)
let exEpTimer: number | undefined
function stopExEpPoll() {
  if (exEpTimer !== undefined) {
    window.clearInterval(exEpTimer)
    exEpTimer = undefined
  }
}
onBeforeUnmount(stopExEpPoll)

/** 写剧本因本集区间未拆全被拦住时：一键补拆该区间，后台拆完自动刷新解锁 */
async function extractEpForWrite() {
  const it = curEpMapItem.value
  if (!it || it.start == null || it.end == null || exEpBusy.value) return
  const id = pid.value
  exEpBusy.value = true
  try {
    await startSourceExtract(id, { from: it.start, to: it.end })
    msg.success(`${ep.value} 所需区间（第 ${it.start}–${it.end} 章）已开始后台拆解，拆完会自动解锁剧本`)
    stopExEpPoll()
    exEpTimer = window.setInterval(async () => {
      if (pid.value !== id) { stopExEpPoll(); return }
      try {
        const st = await getSourceExtract(id)
        if (!st.running) {
          stopExEpPoll()
          exEpBusy.value = false
          await loadProject()
          if (tab.value === 'source') void syncBookStatus()
        }
      } catch {
        // 轮询失败下一轮再试
      }
    }, 3000)
  } catch (e: any) {
    exEpBusy.value = false
    msg.error(e?.response?.data?.message || e?.message || '发起本集区间拆解失败')
  }
}

function stopBookPoll() {
  if (bookTimer) {
    window.clearInterval(bookTimer)
    bookTimer = null
  }
}

async function pollBook() {
  const id = pid.value
  if (!id) return
  try {
    const st = await getSourceBook(id)
    if (id !== pid.value) return
    bookLive.value = st
    if (!st.running) {
      stopBookPoll()
      await loadProject()
    }
  } catch {
    // 轮询失败不弹错：下一次再试，页面仍能看已有产物
  }
}

function startBookPoll() {
  stopBookPoll()
  bookTimer = window.setInterval(() => {
    void pollBook()
  }, 1500)
}

async function syncBookStatus() {
  const id = pid.value
  if (!id) return
  try {
    const st = await getSourceBook(id)
    if (id !== pid.value) return
    bookLive.value = st
    if (st.running) startBookPoll()
    else stopBookPoll()
  } catch {
    // 老版本 sidecar 没有该接口时静默降级
  }
}

async function runSourceBook(overwrite = false) {
  const id = pid.value
  if (!id || bookBusy.value || bookRunning.value) return
  if (
    overwrite &&
    !window.confirm('全部重算会忽略已缓存的分段局部摘要，重新调用模型处理全部已拆章节。继续吗？')
  ) {
    return
  }
  bookBusy.value = true
  try {
    const st = await startSourceBook(id, overwrite ? { overwrite: true } : {})
    if (id !== pid.value) return
    bookLive.value = st
    msg.success('已开始生成全书汇总，可以离开这个页面，后台会继续')
    startBookPoll()
  } catch (e: any) {
    msg.error('全书汇总启动失败：' + (e?.response?.data?.error || e?.response?.data?.message || e?.message || e))
  } finally {
    bookBusy.value = false
  }
}

async function stopSourceBookRun() {
  const id = pid.value
  if (!id) return
  try {
    await stopSourceBook(id)
    await pollBook()
  } catch (e: any) {
    msg.error('停止失败：' + (e?.response?.data?.error || e?.message || e))
  }
}

function goDevelop() {
  stageId.value = 'develop'
  setTab('pipeline')
}

/**
 * 门禁结果的展示模型。
 *
 * `issues` 是 sidecar 的结构化问题单；`errors` / `warnings` 是旧的字符串数组，
 * 老项目的 meta 里没有 issues，必须留着兜底 —— 否则历史项目点了门禁会一片空白。
 */
type GateView = {
  ok: boolean
  errors: string[]
  warnings: string[]
  blockers: DramaGateIssue[]
  advises: DramaGateIssue[]
  others: DramaGateIssue[]
  missing: string[]
}
const gateResult = ref<GateView | null>(null)

/** 把 sidecar 返回的门禁结果整理成展示模型。stageId 用来分「本阶段」和「其它文档」 */
const toGateView = (r: any, stageIdOf?: string): GateView => {
  const sid = stageIdOf ?? stageId.value
  const all: DramaGateIssue[] = Array.isArray(r?.issues) ? r.issues : []
  /*
    「本阶段的问题」必须严格按 stage 匹配，和后端 `mine_issues = i.stage == stage.id`
    以及导轨徽标 `stageBlockers` 保持一致。
    官方报错认不出文档归属时 stage 为空串，后端把它归到 other_issues（不拦门禁），
    这里也必须归到 others —— 否则前端会把它算成本阶段的必须改，和门禁实际拦不拦对不上。
  */
  const mine = all.filter((i) => i.stage === sid)
  return {
    ok: !!r?.ok,
    errors: r?.reasons || r?.errors || [],
    warnings: [
      ...(r?.warnings || []),
      ...(r?.blocked_by || []).map((x: string) => `其它文档：${x}`),
    ],
    blockers: mine.filter((i) => i.level === 'blocker'),
    advises: mine.filter((i) => i.level !== 'blocker'),
    others: all.filter((i) => i.stage !== sid),
    missing: Array.isArray(r?.missing) ? r.missing : [],
  }
}

/** 某个阶段还有几条必须改的问题（导轨上的红点数字） */
const stageBlockers = (s: DramaStageState): number =>
  ((s.gate?.issues || []) as DramaGateIssue[]).filter(
    (i) => i.stage === s.id && i.level === 'blocker',
  ).length

/** 骨架文档（scaffold 预建的 `# EP001` + `<!-- 待补全 -->`）当作还没有内容 */
const isSkeletonDoc = (s: string) => {
  const body = (s || '').replace(/<!--[\s\S]*?-->/g, '')
  return body.split('\n').every((line) => {
    const t = line.trim()
    return (
      !t ||
      t.startsWith('#') ||
      /^[-*+]\s*[^：:]{1,24}[：:]\s*$/.test(t) ||
      /^[-*+]\s*$/.test(t)
    )
  })
}

/** 新建分集 */
const epModal = ref(false)
const epInput = ref('')
const epBusy = ref(false)

/** 确认删除 */
const delModal = ref(false)
const delKind = ref<'episode' | 'doc' | null>(null)
const delBusy = ref(false)

import EpisodeRenders from '@/components/drama/EpisodeRenders.vue'
import renderRequest from '@/api/request'
import { onBeforeUnmount as onAccessCleanup } from 'vue'
import { useAuthStore as useWorkshopAuth } from '@/stores/auth'
import { accessLabel, canOpen, canCreate, createWorkshopAccessReader, type AccessState } from '@/api/workshop-access'

const rendersOpen = ref(false)
const workshopAuth = useWorkshopAuth()
const renderReader = createWorkshopAccessReader()
const renderAccess = ref<AccessState>('unavailable')
const checkingRenderAccess = ref(false)
const renderOwner = computed(() => workshopAuth.isLoggedIn && workshopAuth.user?.id ? String(workshopAuth.user.id) : null)
async function openRenders() {
  const owner = renderOwner.value
  if (!owner) return
  checkingRenderAccess.value = true
  rendersOpen.value = true
  const summary = await renderReader.read(owner)
  if (!summary || owner !== renderOwner.value || !rendersOpen.value) return
  renderAccess.value = summary.drama
  checkingRenderAccess.value = false
}
function clearRenderAccess() {
  renderReader.clear()
  checkingRenderAccess.value = false
  renderAccess.value = 'unavailable'
}
function recheckVisibleRenders() {
  if (rendersOpen.value && document.visibilityState === 'visible') void openRenders()
}
watch(renderOwner, () => { rendersOpen.value = false; clearRenderAccess() }, { flush: 'sync' })
watch(rendersOpen, open => { if (!open) clearRenderAccess() }, { flush: 'sync' })
document.addEventListener('visibilitychange', recheckVisibleRenders)
window.addEventListener('online', recheckVisibleRenders)
onAccessCleanup(() => {
  document.removeEventListener('visibilitychange', recheckVisibleRenders)
  window.removeEventListener('online', recheckVisibleRenders)
  clearRenderAccess()
})
const readRenderCatalog = (projectId: string, episode: string, signal: AbortSignal) =>
  renderRequest.get('/drama/renders', { params: { projectId, ep: episode, includeJobs: '1' }, signal })

watch([pid, ep], () => {
  // Never retain a player from a previously selected project or episode.
  rendersOpen.value = false
})

const stages = computed<DramaStageState[]>(() => proj.value?.stages || [])
// 全剧配乐（music）是书级共享文档，只由顶部「音乐」页签管理；不进分集创作轨道，也不参与单集进度/下一步计算
const trackStages = computed<DramaStageState[]>(() => stages.value.filter((s) => s.id !== 'music'))
const curStage = computed<DramaStageState | null>(
  () => stages.value.find((s) => s.id === stageId.value) || null,
)
const docHtml = computed(() => renderMarkdown(docText.value || '', { promptTools: true }))
/** 流式生成中的正文也走同一套 Markdown + 语法配色 */
const streamHtml = computed(() => renderMarkdown(streamText.value || ''))
const canRun = computed(() => !!curStage.value?.can_run)

/**
 * 当前阶段依赖的上游阶段，带各自状态。
 * 空状态里要「点得动、也看得出卡在哪一步」——只写一句「先通过上游阶段」，
 * 等于让人自己回去翻导轨找是哪几步没过。
 */
const depList = computed(() => {
  const ids = curStage.value?.deps || []
  return ids.map((id) => {
    const s = stages.value.find((x) => x.id === id)
    const status = s?.status || 'locked'
    const meta = STATUS_META[status]
    return { id, name: s?.name || id, label: meta?.label || status, cls: meta?.cls || '' }
  })
})

/**
 * 当前阶段按技能指纹的门禁通过率。
 * 换一版 SKILL.md 指纹就变，两版各跑几集一比——「这次改技能有没有用」
 * 第一次变成可查的数，而不是靠感觉。同一阶段有多个指纹时取最近一次。
 */
const stageSkillStat = computed(() => {
  const sid = curStage.value?.id
  const rows = proj.value?.skill_stats || []
  if (!sid || !rows.length) return null
  const mine = rows.filter((r) => r.stage === sid)
  if (!mine.length) return null
  return [...mine].sort((a, b) => (a.last_at < b.last_at ? 1 : -1))[0]
})

const STATUS_META: Record<string, { label: string; cls: string }> = {
  passed: { label: '已通过', cls: 'ok' },
  draft: { label: '有草稿', cls: 'draft' },
  ready: { label: '可生成', cls: 'ready' },
  locked: { label: '未解锁', cls: 'locked' },
  running: { label: '生成中', cls: 'ready' },
  stale: { label: '需重跑', cls: 'stale' },
}

// ---------- 载入 ----------

const loadProject = async () => {
  loading.value = true
  err.value = ''
  try {
    const d = await getDramaProject(pid.value, ep.value || undefined)
    const previousStage = stageId.value
    proj.value = d
    if (!ep.value || !d.episodes.includes(ep.value)) {
      ep.value = d.episode || d.episodes[0] || ''
    }
    if (!ratioQueryHandled) {
      ratioQueryHandled = true
      maybeOpenRatioRerun(d)
    }
    maybeOpenCountRerun(d)
    if (initialStage) {
      if (d.stages.some(s => s.id === initialStage)) stageId.value = initialStage
      else msg.warning('此项目没有该阶段，已打开默认阶段')
      initialStage = ''
    }
    // 默认落在第一个可做（或第一个有内容）的阶段
    if (!stageId.value || !d.stages.some((s) => s.id === stageId.value)) {
      const pick =
        d.stages.find((s) => s.status === 'draft') ||
        d.stages.find((s) => s.can_run) ||
        d.stages[0]
      stageId.value = pick?.id || ''
    }
    if (previousStage === stageId.value) await loadDoc()
  } catch (e: any) {
    const m = e?.response?.data?.message || e?.message || '项目加载失败'
    // 已经有内容时不再用整屏横幅顶掉正在看的文档（横幅会多占一行栅格，
    // 把标签栏和面板挤到同一行），改成一条轻提示。
    if (proj.value) msg.error(m)
    else err.value = m
  } finally {
    loading.value = false
  }
}

const loadDoc = async () => {
  if (!curStage.value) return
  docLoading.value = true
  try {
    const d = await getDramaStageDoc(pid.value, curStage.value.id, ep.value || undefined)
    const raw = d?.text || ''
    docText.value = isSkeletonDoc(raw) ? '' : raw
    if (curStage.value?.id === 'director') {
      dirDocRaw.value = raw
      dirDocPick.value = parseDirectorDocPick(raw)
    }
  } catch (e: any) {
    docText.value = ''
    msg.error('文档读取失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    docLoading.value = false
  }
}

watch([pid, ep], ([id, episode], [oldId, oldEp]) => {
  // 首次回填默认集不应覆盖从工坊指定的阶段，也无需重复请求项目。
  if (id === oldId && !oldEp && episode && episode === (proj.value?.episode || proj.value?.episodes[0])) {
    void loadPipeline()
    void loadInject()
    return
  }
  stageId.value = ''
  void loadPipeline()
  loadProject()
})
watch(tab, (t) => {
  // 用量卡在流水线页右栏：进这一页时拉一次
  if (t === 'pipeline') { void loadUsage(); void loadStageStats() }
  if (t === 'memory') void loadMemory()
  if (t === 'review') void loadReview()
  if (t === 'source') void syncBookStatus()
  if (t === 'music') void refreshProjSilent()
  if (t === 'images') void loadImageDelivery()
})
watch(ep, () => {
  if (tab.value === 'images') { imgPick.value = {}; void loadImageDelivery() }
})
watch(stageId, () => {
  editing.value = false
  // 流水线正在跑时不要清实时正文：那是用户盯着的产出
  if (!pipeBusy.value && !batchStreamActive.value) {
    resetStreamText()
    gateResult.value = null
  } else if (stageId.value !== pipeCur.value?.stage) {
    // 生成中切去看别的阶段：收掉上一阶段的门禁面板，别张冠李戴
    gateResult.value = null
  }
  loadDoc()
  void loadInject()
  if (qaOpen.value) void loadQa()
})
watch(ep, () => { if (qaOpen.value) void loadQa() })
watch([pid, ep], () => {
  pipeUpgrade.value = null
  cloudLastResult.value = null
})

let pipePollTimer: number | null = null

onMounted(() => {
  void loadProject()
  void loadProjects()
  void loadPipeline()
  void loadLlmConfig()
  // 页面刷新 / 批量队列 / 别处发起的运行：定时刷新服务端流水线状态，并在每步落盘或换步时即时刷新正文
  let extRunSig = ''
  pipePollTimer = window.setInterval(() => {
    if (!pipeRunning.value || pipeBusy.value) { extRunSig = ''; return }
    void loadPipeline().then(() => {
      const st: any = (pipe.value as any)?.state
      if (!st) return
      const steps = Array.isArray(st.steps) ? st.steps : []
      const sig = `${st.ep || ''}:${st.current || ''}:${steps.length}:${st.status || ''}`
      if (sig === extRunSig) return
      const first = !extRunSig
      extRunSig = sig
      // 首次只记录基线（避免刚进页面无谓重拉），后续换步/落盘立即同步已保存正文
      if (first || batchStreamActive.value || pipeCur.value || editing.value) return
      void refreshProjSilent().then(() => {
        if (!pipeCur.value && !pipeBusy.value && !editing.value) void loadDoc()
      })
    })
  }, 2500)
  // 直接以流水线页打开时 tab 不会再变，watch 不触发，这里补拉一次用量
  if (tab.value === 'pipeline') void loadUsage()
  // 右栏「记忆与审查」卡片需要摘要；深链到记忆/审查标签时同样直接展示
  void loadMemory()
  void loadReview()
  if (tab.value === 'source') void syncBookStatus()
  void loadQa()
})
onBeforeUnmount(() => {
  pipeAbort?.abort()
  if (pipePollTimer) window.clearInterval(pipePollTimer)
  stopBookPoll()
  closeSwitch()
})

// 站内从一个项目跳到另一个项目（下拉切换 / 从「全部项目」矩阵点回来）时，
// 路由组件实例会被复用，pid 是初始化那一刻读的，不会自己跟着变，必须手动跟。
watch(
  () => route.params.id,
  (id) => {
    const next = String(id || '')
    if (next && next !== pid.value) {
      pid.value = next
      stopBookPoll()
      bookLive.value = null
    }
  }
)

/** 选集进流水线：左栏点分集、矩阵点一行、看板点返回都走这里——定位到那一集并切回流水线 */
function openEpisode(e: string) {
  ep.value = e
  setTab('pipeline')
}

// ---------- 文档编辑 ----------

const save = async () => {
  if (!curStage.value) return
  saving.value = true
  try {
    await saveDramaStageDoc(pid.value, curStage.value.id, ep.value || undefined, docText.value)
    if (curStage.value.id === 'director') {
      dirDocRaw.value = docText.value
      dirDocPick.value = parseDirectorDocPick(docText.value)
      styleDirty.value = null
    }
    msg.success('已保存')
    editing.value = false
    await loadProject()
    if (isImageStage.value) void loadImageEntries()
    // 用户选择「我自己改」修门禁卡点：保存后立刻重查门禁；过了就接着把本集跑完
    const b = pipeBlock.value
    if (b && curStage.value && b.stage === curStage.value.id) {
      await recheckBlockedGate(b)
    }
  } catch (e: any) {
    msg.error('保存失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    saving.value = false
  }
}

// ---------- AI 生成 / 流水线编排 ----------
//
// 前端不再自己连点 /run/{stage}：一次请求交给 sidecar 的 pipeline，
// 它按依赖顺序推进、每一步都过门禁、把结论写进项目里的 .cdzl-pipeline.json。
// 这样「下一步该谁」「上次停在哪」只有一个答案，刷新页面也还在。
//
// 两种模式（用户定的）：step 逐步确认（默认，跑完一步停下等人看）、
// auto 一键跑本集（只跑当前这一集，不跨集）。

const pipe = ref<PipelineSnapshot | null>(null)
const pipeBusy = ref(false)
const pipeLive = ref<PipelineStep[]>([])
const pipeSkips = ref<string[]>([])
const pipeCur = ref<{ stage: string; name: string; index: number; total: number; ep?: string } | null>(null)
const pipeThinkingChars = ref(0)
const pipeNotice = ref<{ kind: 'info' | 'ok' | 'warn' | 'bad'; text: string } | null>(null)
/**
 * 门禁卡点：一键跑本集 / 只跑门禁因为这一步没过门禁停下时记在这里。
 * reasons / issues 是 sidecar 给的真实原因，界面必须摆明白「为什么卡」，
 * 并给两条出路：自己改（保存后自动重查门禁）或让 AI 按问题单修（修完继续跑流水）。
 */
type PipeBlock = {
  stage: string
  name: string
  ep: string
  reasons: string[]
  issues: DramaGateIssue[]
}
const pipeBlock = ref<PipeBlock | null>(null)
const fixBusy = ref(false)
let pipeAbort: AbortController | null = null

/** 云端强模型升级建议：询问模式下只有用户点确认才会真发云端请求 */
type CloudOfferCard = DramaUpgradeOffer & {
  stage: string
  ep?: string
  stageName?: string
  kind?: 'run' | 'fix'
}
const pipeUpgrade = ref<CloudOfferCard | null>(null)
const cloudActionBusy = ref(false)
/** 最近一次云端产出（用于「一键回退本地版本」与切换来源展示） */
const cloudLastResult = ref<{
  stage: string
  stageName: string
  ep: string
  model: string
  rollbackId: string
} | null>(null)
const cloudRollbackBusy = ref(false)

/** 只读问答抽屉（纯读本地状态 / 提示词构成 / 依赖图 / 快照，不调模型） */
const qaOpen = ref(true)
const qaTab = ref<'locked' | 'fed' | 'impact' | 'last_diff'>('locked')
const qaData = ref<DramaQaOverview | null>(null)
const qaLoading = ref(false)

const loadQa = async () => {
  if (!pid.value || !qaOpen.value) return
  qaLoading.value = true
  try {
    qaData.value = await getDramaQa(pid.value, ep.value || undefined, stageId.value || undefined)
  } catch {
    // 只读辅助卡：拉不到时保留上一次结果，不弹错误打断创作
  } finally {
    qaLoading.value = false
  }
}

watch(qaOpen, (v) => { if (v) void loadQa() })

const selectQaTab = (t: 'locked' | 'fed' | 'impact' | 'last_diff') => {
  qaTab.value = t
  void loadQa()
}

/** 当前正在直播的阶段（只有用户正看着「正在生成的那一步」时才用流式正文替换文档区） */
const liveStage = computed(() => (pipeCur.value && pipeCur.value.stage === stageId.value ? pipeCur.value : null))

/**
 * 生成过程中用户手动切去看别的阶段时记下所选阶段：
 * 流水线进入下一步不再强行把页面拽回直播；点「正在生成 · 点此查看」或刷新后回到直播。
 */
const pipePinnedStage = ref('')

const onStageClick = (id: string) => {
  stageId.value = id
  if (pipeBusy.value && pipeCur.value) {
    pipePinnedStage.value = id === pipeCur.value.stage ? '' : id
  } else {
    pipePinnedStage.value = ''
  }
}

/** 左栏分集二级下拉菜单：挂在当前选中的那一集下面（「本集操作」「本集阶段」各自可再折叠） */
const epMenuOpen = ref(true)
const actionMenuOpen = ref(true)
const isEpMenuOpen = (e: string) => e === ep.value && epMenuOpen.value

function onEpisodeMenuClick(e: string) {
  if (e === ep.value) {
    epMenuOpen.value = !epMenuOpen.value
    return
  }
  epMenuOpen.value = true
  openEpisode(e)
}

/** 点二级菜单里的阶段：若不在流水线页或点的是别的集，先切到该集流水线再选中阶段 */
function selectEpisodeStage(e: string, id: string) {
  if (e !== ep.value || screen.value !== 'pipeline' || tab.value !== 'pipeline') {
    epMenuOpen.value = true
    openEpisode(e)
  }
  onStageClick(id)
}

watch(ep, () => { epMenuOpen.value = true })

const followLiveStage = () => {
  if (!pipeCur.value) return
  pipePinnedStage.value = ''
  stageId.value = pipeCur.value.stage
}

// ---------- 流式正文自动跟随滚动 ----------
const streamBodyRef = ref<HTMLElement | null>(null)
/** true = 贴在底部跟着新字滚；用户手动往上翻就暂停，翻回底部自动恢复 */
const streamFollow = ref(true)

const onStreamScroll = () => {
  const el = streamBodyRef.value
  if (!el) return
  // 距底 48px 内算「在看最新」；往上翻会被置为 false，不再抢滚动条
  streamFollow.value = el.scrollHeight - el.scrollTop - el.clientHeight < 48
}

const pinStreamToBottom = () => {
  const el = streamBodyRef.value
  if (el && streamFollow.value) el.scrollTop = el.scrollHeight
}

const pinStreamLatest = () => {
  streamFollow.value = true
  void nextTick(() => {
    const el = streamBodyRef.value
    if (el) el.scrollTop = el.scrollHeight
  })
}

watch(streamText, () => {
  if (!pipeCur.value || !streamFollow.value) return
  void nextTick(pinStreamToBottom)
})
watch(
  () => pipeCur.value?.stage,
  () => {
    // 换到下一步重新开始生成：恢复跟随并滚到底
    streamFollow.value = true
    void nextTick(pinStreamToBottom)
  },
)

// ---------- 英文提示词：快捷复制 + 按需中文翻译（只展示，不改文档） ----------
const docRef = ref<HTMLElement | null>(null)

/** 与官方 checker 的语种推断一致：中文占主导算中文，其余（英文为主）才给翻译按钮 */
const isForeignPrompt = (text: string): boolean => {
  const raw = (text || '').trim()
  if (!raw) return false
  const cjk = (raw.match(/[\u3400-\u9fff]/g) || []).length
  const ascii = (raw.match(/[A-Za-z]/g) || []).length
  return ascii > 0 && !(cjk > 0 && cjk * 3 >= ascii)
}

const TR_KEY_PREFIX = 'cdzl:drama:tr:zh:v1:'
const trMem = new Map<string, string>()
/** FNV-1a 32 位 + 长度：同一段提示词不论在哪个文档/条目里都命中同一份缓存 */
const trKey = (text: string): string => {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `${text.length.toString(36)}-${(h >>> 0).toString(36)}`
}
const getCachedTr = (text: string): string => {
  const k = trKey(text)
  const mem = trMem.get(k)
  if (mem) return mem
  try {
    const v = window.localStorage.getItem(TR_KEY_PREFIX + k) || ''
    if (v) trMem.set(k, v)
    return v
  } catch {
    return ''
  }
}
const setCachedTr = (text: string, translation: string) => {
  const k = trKey(text)
  trMem.set(k, translation)
  try {
    window.localStorage.setItem(TR_KEY_PREFIX + k, translation)
  } catch {
    /* 配额满 / 隐私模式：本次会话内存里仍然可用 */
  }
}

/** 从渲染后的提示词块里取回纯文本（按行拼回去，与文档里 `>` 引用块正文一致） */
const promptTextOf = (wrap: HTMLElement): string => {
  const rows = Array.from(wrap.querySelectorAll('.wb-prompt-body blockquote'))
  return rows
    .map((q) => (q.textContent || '').trim())
    .filter((x) => x !== '')
    .join('\n')
    .trim()
}

const renderTrBox = (trEl: HTMLElement, text: string, mode: 'loading' | 'done' | 'error') => {
  trEl.hidden = false
  trEl.textContent = ''
  trEl.classList.toggle('err', mode === 'error')
  const head = document.createElement('div')
  head.className = 'wb-prompt-tr-h'
  if (mode === 'loading') {
    const spin = document.createElement('span')
    spin.className = 'wb-prompt-tr-spin'
    head.appendChild(spin)
    head.appendChild(document.createTextNode('中文译文（连接模型中…）'))
  } else {
    head.textContent = mode === 'error' ? '中文译文（翻译失败）' : '中文译文'
  }
  const body = document.createElement('div')
  body.className = 'wb-prompt-tr-b'
  body.textContent = text
  trEl.appendChild(head)
  trEl.appendChild(body)
}

/** 文档重新渲染后：按缓存把译文挂回来，并给非英文的提示词藏掉翻译按钮 */
const syncPromptTools = () => {
  const root = docRef.value
  if (!root) return
  root.querySelectorAll('.wb-prompt').forEach((node) => {
    const wrap = node as HTMLElement
    const text = promptTextOf(wrap)
    const trBtn = wrap.querySelector('[data-wb-translate]') as HTMLButtonElement | null
    const trEl = wrap.querySelector('[data-wb-tr]') as HTMLElement | null
    const copyBtn = wrap.querySelector('[data-wb-copy]') as HTMLButtonElement | null
    const busy = wrap.dataset.trBusy === '1'
    const foreign = isForeignPrompt(text)
    if (copyBtn) copyBtn.title = '复制这段提示词'
    if (trBtn) {
      trBtn.hidden = !foreign
      if (!busy) trBtn.textContent = '中文翻译'
    }
    if (!trEl) return
    if (!foreign) {
      trEl.hidden = true
      return
    }
    const cached = getCachedTr(text)
    if (cached) {
      if (!busy) renderTrBox(trEl, cached, 'done')
      if (trBtn && !busy) trBtn.textContent = '收起译文'
    } else if (!busy) {
      trEl.hidden = true
    }
  })
}

const translatePromptBlock = async (wrap: HTMLElement) => {
  const text = promptTextOf(wrap)
  if (!text) return
  const trEl = wrap.querySelector('[data-wb-tr]') as HTMLElement | null
  const btn = wrap.querySelector('[data-wb-translate]') as HTMLButtonElement | null
  if (!trEl || !btn) return
  const cached = getCachedTr(text)
  if (cached) {
    if (!trEl.hidden) {
      trEl.hidden = true
      btn.textContent = '中文翻译'
    } else {
      renderTrBox(trEl, cached, 'done')
      btn.textContent = '收起译文'
    }
    return
  }
  if (wrap.dataset.trBusy === '1') return
  wrap.dataset.trBusy = '1'
  btn.disabled = true
  btn.textContent = '翻译中…'
  renderTrBox(trEl, '正在连接翻译模型…', 'loading')
  const startMs = Date.now()
  let thinkChars = 0
  let gotDelta = false
  let acc = ''
  let err = ''

  const updateProgress = () => {
    if (gotDelta) return
    const secs = Math.floor((Date.now() - startMs) / 1000)
    const head = trEl.querySelector('.wb-prompt-tr-h')
    const body = trEl.querySelector('.wb-prompt-tr-b')
    if (thinkChars > 0) {
      if (head) {
        head.textContent = ''
        const spin = document.createElement('span')
        spin.className = 'wb-prompt-tr-spin'
        head.appendChild(spin)
        head.appendChild(document.createTextNode(`中文译文（模型思考中 · 已等待 ${secs} 秒）`))
      }
      if (body) {
        body.textContent = `模型正在理解提示词并组织中文表达（已思考约 ${thinkChars} 字），思考完成后译文会逐字显示在这里…`
      }
    } else if (body) {
      body.textContent = `正在连接翻译模型…已等待 ${secs} 秒。思考型模型首次翻译通常需 20–40 秒思考，请稍候，不要重复点击。`
    }
  }
  const trTimer = window.setInterval(updateProgress, 1000)
  updateProgress()

  try {
    await translateDramaText(pid.value, text, ep.value || '', (e) => {
      if (e.event === 'thinking') {
        thinkChars = Number(e.data?.chars || 0)
        updateProgress()
      } else if (e.event === 'delta') {
        gotDelta = true
        acc += String(e.data?.text || '')
        const head = trEl.querySelector('.wb-prompt-tr-h')
        if (head && head.textContent?.includes('模型思考中')) {
          head.textContent = '中文译文（正在输出…）'
        }
        const body = trEl.querySelector('.wb-prompt-tr-b')
        if (body) body.textContent = acc || '正在输出译文…'
      } else if (e.event === 'done') {
        acc = String(e.data?.text || acc)
      } else if (e.event === 'error') {
        err = String(e.data?.message || '翻译失败')
      }
    })
  } catch (e: any) {
    err = e?.message || String(e || '翻译失败')
  } finally {
    window.clearInterval(trTimer)
  }
  wrap.dataset.trBusy = ''
  btn.disabled = false
  const out = acc.trim()
  if (err || !out) {
    renderTrBox(trEl, err || '模型没有返回译文', 'error')
    btn.textContent = '重试翻译'
    return
  }
  setCachedTr(text, out)
  renderTrBox(trEl, out, 'done')
  btn.textContent = '收起译文'
}

const writeClipboard = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 非安全上下文 / 无权限：走 textarea 兜底 */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    ta.style.top = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

/** 文档区按钮走事件委托（v-html 里的按钮不能直接绑 Vue 事件） */
const onPromptDocClick = async (ev: MouseEvent) => {
  const target = ev.target as HTMLElement | null
  const btn = target?.closest?.('button[data-wb-copy], button[data-wb-translate]') as HTMLButtonElement | null
  if (!btn) return
  const wrap = btn.closest('.wb-prompt') as HTMLElement | null
  if (!wrap) return
  ev.preventDefault()
  if (btn.hasAttribute('data-wb-copy')) {
    const text = promptTextOf(wrap)
    if (!text) return
    const ok = await writeClipboard(text)
    if (ok) {
      msg.success('已复制提示词')
      const prev = btn.textContent || '复制'
      btn.textContent = '已复制'
      window.setTimeout(() => {
        if (btn.isConnected) btn.textContent = prev
      }, 1600)
    } else {
      msg.error('复制失败，请手动选中文本复制')
    }
    return
  }
  if (btn.hasAttribute('data-wb-translate')) void translatePromptBlock(wrap)
}

watch(docText, () => {
  void nextTick(syncPromptTools)
})
watch(pipeCur, (cur, prev) => {
  // 生成结束 / 切回普通文档：v-html 重新挂载后把已缓存的译文补回来
  if (!cur && prev) void nextTick(syncPromptTools)
})

/** 服务端还有任务在跑（可能是别的标签页/别的电脑开的） */
const pipeRunning = computed(() => !!pipe.value?.running)
const serverRunningStageName = computed(() => {
  const sid = String(((pipe.value as any)?.state?.current || '') as string)
  if (!sid) return ''
  return stages.value.find((s) => s.id === sid)?.name || sid
})

const fmtLen = (n?: number) => {
  const v = n || 0
  return v >= 10000 ? `${(v / 10000).toFixed(1)} 万字` : `${v} 字`
}

const STATUS_TEXT: Record<string, string> = {
  running: '正在跑',
  done: '本集全部通过',
  awaiting: '等你确认',
  stopped: '已停止',
  blocked: '卡在门禁',
  error: '出错了',
}

const pipeLastText = computed(() => {
  const s = pipe.value?.state
  if (!s) return ''
  const n = s.steps?.length || 0
  return `${STATUS_TEXT[s.status] || s.status}${n ? ` · 上次推进 ${n} 步` : ''}`
})

/**
 * 这一阶段生效的模型与输出上限。
 *
 * 阶段级配置由 sidecar 定（剧本 8192、提示词 4096），前端只负责如实显示
 * 「用哪个模型、上限多少、来自哪一层」——显示出来的必须是真正发出去的值，
 * 不能拿全局默认糊弄，否则「为什么这集只出了 800 字」永远查不明白。
 */
const stageLlm = computed<StageLlmInfo | null>(() => {
  const sid = curStage.value?.id
  if (!sid) return null
  return pipe.value?.llm?.stages?.[sid] || null
})

const stageLlmOf = (sid: string): StageLlmInfo | null => pipe.value?.llm?.stages?.[sid] || null

const LLM_SOURCE_TEXT: Record<string, string> = {
  runtime: '网关授权',
  'env-stage': '环境变量（阶段）',
  stage: '阶段指定',
  env: '环境变量',
  // 没有配置过、用的是代码默认值
  default: '默认配置',
  global: '环境变量',
}

const llmSourceText = computed(
  () => LLM_SOURCE_TEXT[stageLlm.value?.source || pipe.value?.llm.source || ''] || '环境变量',
)

/** 某个全局配置项是否还在用代码默认值（服务器没配置过它） */
const isDefaultCfg = (key: string) => !!llmCfg.value?.llm_defaults?.includes(key)

/** 是否已接入模型：未接入时卡片只显示「未接入模型」，不作为可立即生成的误导 */
const llmConfigured = computed(() => {
  const c = llmCfg.value
  if (c) return c.llm_configured ?? (!!c.llm_model && !!c.llm_base_url)
  const l = pipe.value?.llm as any
  return !!l?.configured || (!!l?.model && !!l?.base_url)
})

/** 右栏「项目速览」/「记忆与审查」卡片数据 */
const passedCount = computed(() => trackStages.value.filter((x) => x.status === 'passed' || x.status === 'stale').length)
const totalChars = computed(() => trackStages.value.reduce((n, x) => n + (x.chars || 0), 0))
const progressPct = computed(() =>
  trackStages.value.length ? Math.round((passedCount.value / trackStages.value.length) * 100) : 0,
)


const isAdmin = computed(() => auth.user?.role === 'admin')

/** 短剧工坊在模型管理「授权应用」里的目标标识（与 cdzl-grant 登记册一致） */
const GRANT_TARGET = 'drama-workshop'

/**
 * 「高级设置」：跳后台令牌管理的授权弹窗。
 * 带上目标、推荐令牌和返回地址，落地就预选好「短剧工坊」，页顶有「返回短剧工坊」。
 */
const openModelAdmin = () => {
  if (!isAdmin.value) return
  switchOpen.value = false
  const query: Record<string, string> = { tab: 'tokens', grant: GRANT_TARGET }
  const prefer = switchItems.value.find(
    (x) => x.id === (activeGrant.value?.tokenId ?? switchItems.value[0]?.id),
  )
  if (prefer) query.tokenId = String(prefer.id)
  query.back = route.fullPath
  router.push({ path: '/admin/models', query })
}

/** 阶段卡片的悬浮说明：技能提示 + 这一阶段实际用的模型与上限 */
function stageTitle(s: DramaStageState): string {
  const llm = stageLlmOf(s.id)
  const parts = [s.hint || '']
  if (s.stale_reasons?.length) parts.push('需重跑：' + s.stale_reasons.join('；'))
  if (s.skill_stale) parts.push('技能已换版（只提醒）：' + (s.skill_stale_reasons || []).join('；'))
  if (s.image_changed) parts.push('已绑定参考图有变更（只提醒，建议复核）')
  if (llm && llm.model) parts.push(`模型 ${llm.model} · 上限 ${llm.max_tokens} tokens`)
  return parts.filter(Boolean).join('\n')
}

// ---------- 外部 API（右侧面板） ----------

const llmCfg = ref<DramaLlmConfig | null>(null)
const probeBusy = ref(false)
/** 探活结果带时间：按「端点 + 模型」记在本地，下次进来先显示上一次的结果，不重复探 */
type ProbeRecord = {
  ok: boolean
  models?: string[]
  error?: string
  checked_model?: string
  latency_ms?: number
  at?: number
}
const probeResult = ref<ProbeRecord | null>(null)

const fmtProbeAt = (at?: number) => {
  if (!at) return ''
  const d = new Date(at)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 面板「模型」一栏实际显示的模型（优先阶段模型），探活必须探的就是它 */
const probeTargetModel = computed(
  () => stageLlm.value?.model || llmCfg.value?.llm_model || pipe.value?.llm.model || '',
)

const probeStoreKey = () =>
  `drama-probe:${llmCfg.value?.llm_base_url || ''}|${probeTargetModel.value}`

/** 端点只显示「协议 + 主机 + 端口」，路径太长会把右侧栏撑破 */
const endpointShort = computed(() => {
  const raw = llmCfg.value?.llm_base_url || pipe.value?.llm.base_url || ''
  if (!raw) return '—'
  try {
    const u = new URL(raw)
    return u.host + (u.pathname && u.pathname !== '/' ? u.pathname : '')
  } catch {
    return raw
  }
})

const loadLlmConfig = async () => {
  try {
    llmCfg.value = await getDramaLlmConfig()
  } catch {
    // 拿不到就退回流水线快照里的那份（信息少一点，但不至于空着）
    llmCfg.value = null
  }
  // 同一个端点 + 模型探过就直接显示上次结果；换了端点或模型才自动再探一次
  let saved: ProbeRecord | null = null
  try {
    const raw = localStorage.getItem(probeStoreKey())
    if (raw && typeof JSON.parse(raw)?.at === 'number') saved = JSON.parse(raw)
  } catch {
    saved = null
  }
  if (saved) {
    probeResult.value = saved
  } else if (llmConfigured.value) {
    probeResult.value = null
    void runProbe()
  } else {
    probeResult.value = null
  }
}

const runProbe = async () => {
  if (probeBusy.value || !llmConfigured.value) return
  probeBusy.value = true
  const storeKey = probeStoreKey()
  const target = probeTargetModel.value || undefined
  try {
    const r = await probeDramaLlm(target)
    probeResult.value = { ...r, at: Date.now() }
  } catch (e: any) {
    probeResult.value = {
      ok: false,
      error: e?.response?.data?.message || e?.message || '探活失败',
      at: Date.now(),
    }
  } finally {
    probeBusy.value = false
    try {
      localStorage.setItem(storeKey, JSON.stringify(probeResult.value))
    } catch {
      // 本地存储不可用只是不缓存结果，不影响显示
    }
  }
}

// 切换阶段导致面板上的模型变化时，切换成该模型自己的探活记录（没有缓存则自动探一次）
watch(probeStoreKey, (key, oldKey) => {
  if (!key || key === oldKey) return
  if (!llmConfigured.value) {
    probeResult.value = null
    return
  }
  let saved: ProbeRecord | null = null
  try {
    const raw = localStorage.getItem(key)
    if (raw && typeof JSON.parse(raw)?.at === 'number') saved = JSON.parse(raw)
  } catch {
    saved = null
  }
  if (saved) {
    probeResult.value = saved
  } else {
    probeResult.value = null
    void runProbe()
  }
})

// ---------- 直接切换令牌（管理员，不用离开工坊） ----------
// 授权接口在模型服务里本来就有（/models/grants/*），这里直接调用，
// 所以切换不需要经过短剧 sidecar，也不用给后端加透传。

interface GrantTokenRow {
  id: number
  name: string
  status: number
  modelName?: string
  models?: string | string[]
  expiredTime?: number
}
interface GrantRow {
  id: number
  tokenId: number
  tokenName: string
  model: string
  status: 'active' | 'revoked' | 'failed'
}

const switchOpen = ref(false)
const switchLoading = ref(false)
const switchItems = ref<GrantTokenRow[]>([])
const activeGrant = ref<GrantRow | null>(null)
const applyingId = ref<number | null>(null)

/** 令牌对外可用的模型名：授权时下发给工坊的 model 参数 */
const tokenModelName = (t: GrantTokenRow) => {
  if (t.modelName) return t.modelName
  const first = Array.isArray(t.models) ? t.models[0] : String(t.models || '').split(',')[0]
  return (first || '').trim()
}

const closeSwitch = () => {
  switchOpen.value = false
  document.removeEventListener('click', onDocClick)
}

const onDocClick = (ev: MouseEvent) => {
  const el = ev.target as HTMLElement | null
  if (el && el.closest('.wb-switch-wrap')) return
  closeSwitch()
}

const toggleSwitch = () => {
  if (switchOpen.value) {
    closeSwitch()
    return
  }
  switchOpen.value = true
  document.addEventListener('click', onDocClick)
  void loadSwitcher()
}

const loadSwitcher = async () => {
  switchLoading.value = true
  try {
    const [g, t] = await Promise.all([
      request.get('/models/grants', { params: { targetKey: GRANT_TARGET, status: 'active' } }) as any,
      request.get('/models/tokens', { params: { page: 1, pageSize: 100 } }) as any,
    ])
    activeGrant.value = Array.isArray(g?.data) && g.data[0] ? g.data[0] : null
    const raw: GrantTokenRow[] = Array.isArray(t?.data) ? t.data : []
    const now = Date.now()
    // 只列出现在能用的：启用中、没过期（expiredTime 是秒，-1 / 0 表示永不过期）、有可下发的模型名
    switchItems.value = raw.filter(
      (x) =>
        x.status === 1 &&
        (!x.expiredTime || x.expiredTime <= 0 || x.expiredTime * 1000 > now) &&
        tokenModelName(x),
    )
  } catch {
    switchItems.value = []
    activeGrant.value = null
  } finally {
    switchLoading.value = false
  }
}

/** 切换 / 撤销之后：重读生效配置与阶段表，再自动探活一次 */
const refreshAfterGrant = async () => {
  await loadLlmConfig()
  await loadPipeline()
  void runProbe()
}

const guardGrantWhileRunning = () => {
  if (!pipeBusy.value) return true
  msg.warning('流水线正在跑，先停止再切换外部 API')
  return false
}

const applyGrant = async (t: GrantTokenRow) => {
  if (applyingId.value !== null || !guardGrantWhileRunning()) return
  applyingId.value = t.id
  try {
    // 不带 max_tokens：工坊每个阶段有自己的输出上限建议，全局上限对它不起作用
    await request.post(`/models/grants/token/${t.id}`, { target: GRANT_TARGET })
    msg.success(`已切换为「${t.name}」，正在探活`)
    activeGrant.value = {
      id: 0,
      tokenId: t.id,
      tokenName: t.name,
      model: tokenModelName(t),
      status: 'active',
    }
    closeSwitch()
    await refreshAfterGrant()
  } catch (e: any) {
    msg.error(e?.response?.data?.message || e?.message || '切换失败')
  } finally {
    applyingId.value = null
  }
}

const revokeGrant = async () => {
  const g = activeGrant.value
  if (!g || applyingId.value !== null || !guardGrantWhileRunning()) return
  applyingId.value = g.tokenId
  try {
    await request.delete(`/models/grants/${g.id}`)
    activeGrant.value = null
    closeSwitch()
    await refreshAfterGrant()
    // 撤销后 sidecar 回到环境变量基线：可能还有本机模型，也可能什么都没配
    if (llmConfigured.value) msg.success('已撤销授权，已恢复为本机环境变量配置的模型')
    else msg.warning('已撤销授权，当前未接入模型：请在「切换 API」重新选择或到高级设置配置')
  } catch (e: any) {
    msg.error(e?.response?.data?.message || e?.message || '撤销失败')
  } finally {
    applyingId.value = null
  }
}

// ---------- 本项目用量（右侧面板，按阶段归账） ----------

// 用量不是 sidecar 记的：sidecar 调模型时在请求头 X-CDZL-Tag 里报「哪个项目、哪一步」，
// 模型网关把它记进自己的用量日志，这里按项目 + 阶段向网关要汇总。
// 前提是模型的接入地址指向网关；直连外部模型时网关不知道这些调用，这张卡会如实说「没有记录」。
const usage = ref<UsageByTagResponse | null>(null)
const usageLoading = ref(false)
const usageNotice = ref('')

const usageStages = computed(() => (usage.value?.items || []).filter((x) => x.stage))

const loadUsage = async () => {
  if (!pid.value) return
  usageLoading.value = true
  try {
    usage.value = await getUsageByTag({ app: 'drama', group: 'stage', project: pid.value })
    usageNotice.value = ''
  } catch (e: any) {
    const status = e?.response?.status
    usageNotice.value = status === 401 || status === 403
      ? '当前账号没有查看用量的权限'
      : '用量暂时拿不到（模型网关没响应）'
  } finally {
    usageLoading.value = false
  }
}

/** 跑完一步后晚一点再拉：网关的用量日志是攒 5 秒批量落库的，立刻拉会少这一步 */
const loadUsageLater = () => {
  window.setTimeout(() => void loadUsage(), 6000)
}

// ---------- 这一步注入（右侧面板） ----------

const inject = ref<InjectStats | null>(null)
const injectLoading = ref(false)

/**
 * 预检不调模型，只读技能与上游文件，所以切阶段就能拉一次。
 * 拿到的是「这一步会被喂什么」；真正开跑后 step_start 会带回同样的结构
 * （内容可能因指令变了字数），以事件里那份为准。
 */
const loadInject = async () => {
  if (!pid.value || !stageId.value) return
  injectLoading.value = true
  try {
    inject.value = await getDramaInject(pid.value, stageId.value, ep.value || undefined)
  } catch {
    inject.value = null
  } finally {
    injectLoading.value = false
  }
}

/** 注入量占上下文预算的比例，超过 100% 说明上游会被截断 */
const injectPct = computed(() => {
  const used = inject.value?.prompt_chars || 0
  const budget = inject.value?.upstream_budget || 0
  if (!budget) return 0
  return Math.min(999, Math.round((used / budget) * 100))
})

const loadPipeline = async () => {
  if (!pid.value) return
  try {
    pipe.value = await getDramaPipeline(pid.value, ep.value || undefined)
    if (pipeBusy.value || pipeLive.value.length) return
    const st: any = (pipe.value as any)?.state
    const steps: any[] = Array.isArray(st?.steps) ? st.steps : []
    const last = steps[steps.length - 1]
    // 上次停在门禁（刷新 / 切页回来）：把「卡在哪一步、为什么卡、两条出路」恢复出来，
    // 否则用户只看到停着的状态，以为一键跑本集没反应，或者又得自己瞎猜哪里错了。
    if (st?.status === 'blocked' && last && (last.status === 'failed' || last.gate_ok === false)) {
      pipeBlock.value = {
        stage: last.stage || stageId.value,
        name: last.name || last.stage || '当前阶段',
        ep: st.ep || ep.value || '',
        reasons: Array.isArray(last.gate_reasons) ? last.gate_reasons : [],
        issues: Array.isArray(last.gate_issues) ? last.gate_issues : [],
      }
      pipeNotice.value = { kind: 'warn', text: st.reason || '' }
    } else if (st?.status !== 'blocked') {
      pipeBlock.value = null
    }
  } catch {
    // 快照只服务提示，拿不到不影响创作
    pipe.value = null
  }
}

const handleDone = (d: any) => {
  const kind =
    d.status === 'done' ? 'ok' : d.status === 'error' ? 'bad' : d.status === 'blocked' ? 'warn' : 'info'
  const extra = pipeUpgrade.value || d.upgrade
  pipeNotice.value = {
    kind: extra && d.status !== 'done' ? 'warn' : kind,
    text: (d.reason || STATUS_TEXT[d.status] || '') + (extra && d.status !== 'done' ? '（已生成云端强模型升级建议，见上方确认卡片）' : ''),
  }
  // 卡门禁的细节（原因 / 问题单）在 step_done 里已记进 pipeBlock；
  // 只有非 blocked 的收尾才清掉它（done / stopped / error）。
  if (d.status !== 'blocked') pipeBlock.value = null
}

const rememberCloudOffer = (offer: DramaUpgradeOffer, fallback: { stage: string; ep?: string; name?: string; kind: 'run' | 'fix' }) => {
  if (!offer) return
  pipeUpgrade.value = {
    ...offer,
    stage: (offer as any).stage || fallback.stage,
    ep: fallback.ep ?? (ep.value || ''),
    stageName: fallback.name || offer.signal_label,
    kind: fallback.kind,
  }
}

/** 开启「允许云端增强」前的费用确认；确认后只改 cloud_allow，不动阶段模型覆盖 */
const ensureCloudAllowed = async (): Promise<boolean> => {
  if (llmCfg.value?.cloud_allow) return true
  const ok = window.confirm(
    '「允许云端增强」总开关目前是关闭的。\n\n开启后，云端强模型调用按实际 token 计费（费用以模型网关渠道单价为准）。安全边界：只重跑当前这一步；原著原文连续段落会被服务端拦截不出本机；云端产出仍过同一套门禁；覆盖前自动存快照可一键回退。\n\n确认开启并重跑这一步？',
  )
  if (!ok) return false
  const r = await saveDramaLlmStages({ cloud_allow: true })
  if (r?.config) llmCfg.value = r.config
  if (!r?.config?.cloud_allow) {
    msg.error('云端增强开关未能开启，请稍后在「模型与图片设置」里检查')
    return false
  }
  return true
}

/** 用户在确认卡片上点「确认切云端强模型」：只重跑当前这一步（或修当前这一步） */
const confirmCloudUpgrade = async () => {
  const u = pipeUpgrade.value
  if (!u || cloudActionBusy.value || pipeBusy.value || fixBusy.value) return
  if (!u.privacy_ok) {
    msg.error(u.privacy_reason || '提示词里检出原著原文段落，按「原著原文不出本机」规则不能发云端')
    return
  }
  if (u.ep && ep.value && u.ep !== ep.value) {
    msg.warning(`这条建议属于分集 ${u.ep}，请先切回该分集再确认`)
    return
  }
  cloudActionBusy.value = true
  try {
    if (!(await ensureCloudAllowed())) return
    const target: PipeBlock | null =
      u.kind === 'fix'
        ? (pipeBlock.value && pipeBlock.value.stage === u.stage
            ? pipeBlock.value
            : {
                stage: u.stage,
                name: u.stageName || u.stage,
                ep: u.ep || ep.value || '',
                reasons: [],
                issues: [],
              })
        : null
    pipeUpgrade.value = null
    if (u.kind === 'fix' && target) {
      await runGateFix({ use_cloud: true, upgrade_reason: u.signal }, target)
    } else {
      await runPipeline({
        mode: 'step',
        stages: [u.stage],
        use_cloud: true,
        upgrade_reason: u.signal,
      })
    }
  } catch (e: any) {
    msg.error('开启云端增强失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    cloudActionBusy.value = false
  }
}

/** 文档头的「云端重跑本步」：先生成一张确认卡（带预计 token），再点确认才发请求 */
const askManualCloudRerun = () => {
  const s = curStage.value
  if (!s || pipeBusy.value || !ep.value) return
  const model = llmCfg.value?.cloud_model_effective || llmCfg.value?.cloud_model || llmCfg.value?.llm_model || ''
  pipeUpgrade.value = {
    signal: 'manual',
    signal_label: '手动指定云端强模型',
    reason: `手动选择用云端强模型重跑「${s.name}」（只重跑当前这一步，不连带重跑全链）`,
    model,
    local_model: llmCfg.value?.llm_model || '',
    max_tokens: 0,
    est_input_tokens: Math.max(500, Math.round(((inject.value?.prompt_chars || docText.value.length + 6000) || 12000) / 1.6)),
    est_output_tokens: 8192,
    allow_enabled: !!llmCfg.value?.cloud_allow,
    mode: llmCfg.value?.cloud_mode || 'ask',
    can_auto: false,
    privacy_ok: true,
    cost_note: '云端按实际 token 计费，单价以模型网关渠道为准；只重跑当前这一步，仍须过同一套门禁，覆盖前自动存快照。',
    stage: s.id,
    ep: ep.value,
    stageName: s.name,
    kind: 'run',
  }
}

/** 门禁卡点卡的「用云端强模型修」：同样先出确认卡，不直接扣费 */
const askCloudGateFix = () => {
  const b = pipeBlock.value
  if (!b || pipeBusy.value || fixBusy.value) return
  pipeUpgrade.value = {
    signal: 'manual',
    signal_label: '手动指定云端强模型修复',
    reason: `选择用云端强模型按当前问题单修复「${b.name}」（只修当前这一步，最多 2 轮）`,
    model: llmCfg.value?.cloud_model_effective || llmCfg.value?.cloud_model || llmCfg.value?.llm_model || '',
    local_model: llmCfg.value?.llm_model || '',
    max_tokens: 0,
    est_input_tokens: Math.max(800, Math.round(((docText.value.length || 6000) + 4000) / 1.6)),
    est_output_tokens: 16384,
    allow_enabled: !!llmCfg.value?.cloud_allow,
    mode: llmCfg.value?.cloud_mode || 'ask',
    can_auto: false,
    privacy_ok: true,
    cost_note: '云端按实际 token 计费；最多修 2 轮，仍过同一套门禁；覆盖前自动存快照，支持一键回退本地版本。',
    stage: b.stage,
    ep: b.ep || ep.value || '',
    stageName: b.name,
    kind: 'fix',
  }
}

/** 技能换版提醒后的手动本地重跑（不自动触发，需用户确认） */
const rerunCurrentLocal = () => {
  const s = curStage.value
  if (!s || pipeBusy.value) return
  if (!window.confirm(`用当前本地模型重跑「${s.name}」？覆盖前会自动存历史快照，本步门禁仍会重新检查。`)) return
  void runPipeline({ mode: 'step', stages: [s.id] })
}

/** 一键回退到云端覆盖前的本地版本（当前稿会先自动另存一份快照） */
const rollbackCloudVersion = async () => {
  const r = cloudLastResult.value
  if (!r || !r.rollbackId || cloudRollbackBusy.value || !pid.value) return
  if (!window.confirm(`把「${r.stageName}」回退到云端覆盖前的本地版本？当前云端稿会先另存为历史快照，以后还能找回。`)) return
  cloudRollbackBusy.value = true
  try {
    await restoreDramaDocVersion(pid.value, r.stage, r.rollbackId, r.ep || undefined)
    const g: any = await gateDramaStage(pid.value, r.stage, r.ep || undefined)
    cloudLastResult.value = null
    if (stageId.value === r.stage) {
      await loadDoc()
      gateResult.value = g ? toGateView(g, r.stage) : null
    }
    await loadProject()
    msg.success('已回退到云端覆盖前的本地版本，并重算了本步门禁')
  } catch (e: any) {
    msg.error('回退失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    cloudRollbackBusy.value = false
  }
}

/** 只读问答里的动作跳转 / 重跑下游 */
const qaRunAction = (act?: { label: string; kind: string; stage?: string; tab?: string }) => {
  if (!act) return
  if (act.kind === 'goto_stage' && act.stage) onStageClick(act.stage)
  else if (act.kind === 'goto_tab') setTab((act.tab === 'source' ? 'source' : 'pipeline') as Tab)
  else if (act.kind === 'run' && act.stage) void runPipeline({ mode: 'step', stage: act.stage })
}

const qaRerunDownstream = () => {
  const ids = qaData.value?.last_diff?.need_rerun_downstream || []
  if (!ids.length || pipeBusy.value) return
  const names = qaData.value?.last_diff?.need_rerun_names || ids
  if (!window.confirm(`按依赖顺序重跑 ${ids.length} 个已通过的下游阶段？\n${names.join('、')}\n\n每步覆盖前都会自动存历史快照。`)) return
  void runPipeline({ mode: 'auto', stages: [...ids] })
}

/** 自己改完 / 重新检查：只重算卡住这一步的门禁，过了就接着把本集跑完 */
const recheckBlockedGate = async (b: PipeBlock) => {
  if (!pid.value) return
  try {
    const r: any = await gateDramaStage(pid.value, b.stage, b.ep || ep.value || undefined)
    const gv = toGateView(r, b.stage)
    if (stageId.value === b.stage) gateResult.value = gv
    if (r?.ok) {
      pipeBlock.value = null
      pipeNotice.value = { kind: 'ok', text: `「${b.name}」门禁已通过，继续跑本集流水线…` }
      void runPipeline({ mode: 'auto' })
    } else {
      pipeBlock.value = {
        ...b,
        reasons: r?.reasons || gv.errors || [],
        issues: gv.blockers.length ? gv.blockers : (Array.isArray(r?.issues) ? r.issues : []),
      }
      pipeNotice.value = {
        kind: 'warn',
        text: `「${b.name}」门禁仍未通过：还有 ${pipeBlock.value.reasons.length || pipeBlock.value.issues.length} 个必须改的问题`,
      }
    }
  } catch (e: any) {
    msg.error('门禁检查失败：' + (e?.response?.data?.message || e?.message || e))
  }
}

/** 让 AI 按门禁问题单修这一步：修完重跑门禁，通过就继续把本集跑完；可指定直接用云端强模型 */
const runGateFix = async (
  cloudOpts?: { use_cloud?: boolean; upgrade_reason?: string },
  targetBlock?: PipeBlock,
) => {
  const b = targetBlock || pipeBlock.value
  if (!b || fixBusy.value || pipeBusy.value || !pid.value) return
  const isCloud = !!cloudOpts?.use_cloud
  const pidAtStart = pid.value
  const epAtStart = b.ep || ep.value || ''
  fixBusy.value = true
  if (isCloud) pipeUpgrade.value = null
  // 修复正文也走直播通道（pipeCur + streamText），用户能实时看到改稿而不是几分钟干等
  batchStreamActive.value = true
  editing.value = false
  streamFollow.value = true
  resetStreamText()
  if (stageId.value !== b.stage) stageId.value = b.stage
  pipeCur.value = { stage: b.stage, name: b.name, index: 1, total: 1, ep: epAtStart }
  pipeNotice.value = {
    kind: 'info',
    text: isCloud ? `云端强模型正在按门禁问题单修复「${b.name}」，正文实时输出如下…` : `AI 正在按门禁问题单修复「${b.name}」，正文实时输出如下…`,
  }
  try {
    let r: DramaGateFixResult | null = null
    let streamErr = ''
    await fixDramaGate(
      pidAtStart,
      b.stage,
      epAtStart,
      '',
      (e) => {
        if (e.event === 'fix_done') r = e.data as DramaGateFixResult
        else if (e.event === 'error') streamErr = String((e.data as any)?.message || 'AI 修复失败')
        else if (e.event === 'delta') {
          appendStreamDelta(String((e.data as any)?.text || ''))
        } else if (e.event === 'fix_progress') {
          const d = (e.data || {}) as any
          if (d.phase === 'round_start') {
            pipeNotice.value = {
              kind: 'info',
              text: `${d.cloud ? '云端强模型' : 'AI'}正在修复「${b.name}」（第 ${d.round}/${d.rounds} 轮，处理 ${d.blockers} 个门禁问题）…`,
            }
          } else if (d.phase === 'round_done' && !d.ok) {
            pipeNotice.value = { kind: 'info', text: `第 ${d.round} 轮修改已写盘但未过门禁，正在按最新问题单继续修…` }
          } else if (d.phase === 'autofix') {
            pipeNotice.value = {
              kind: 'info',
              text: `已完成格式确定性清理（清理 ${d.cleaned || 0} 行）${d.ok ? '，门禁通过' : '，继续处理剩余门禁问题…'}`,
            }
          }
        }
      },
      undefined,
      undefined,
      isCloud ? { use_cloud: true, upgrade_reason: cloudOpts?.upgrade_reason || '' } : undefined,
    )
    flushStreamText()
    if (!r) throw new Error(streamErr || 'AI 修复没有返回结果')
    // 用户中途切了项目：只刷新当前项目无关的旧稿结果，不污染新项目界面或自动续跑
    if (pid.value !== pidAtStart) return
    // 闭包里的赋值 TS 控制流分析不一定认（会收窄成 null → never），显式断言
    const res = r as DramaGateFixResult
    if (stageId.value === b.stage) await loadDoc()
    await loadProject()
    const gv = toGateView(
      { ok: res.ok, reasons: res.reasons, issues: res.issues, warnings: res.warnings, blocked_by: res.blocked_by, missing: res.missing },
      b.stage,
    )
    if (stageId.value === b.stage) gateResult.value = gv
    if (res.used_cloud) {
      cloudLastResult.value = {
        stage: b.stage,
        stageName: res.name || b.name,
        ep: b.ep || ep.value || '',
        model: res.model_used || '',
        rollbackId: res.rollback_version_id || '',
      }
    }
    if (res.upgrade) {
      rememberCloudOffer(res.upgrade, {
        stage: b.stage,
        ep: b.ep || ep.value || '',
        name: res.name || b.name,
        kind: 'fix',
      })
    }
    if (res.ok) {
      const name = res.name || b.name
      pipeBlock.value = null
      pipeNotice.value = {
        kind: 'ok',
        text: `${res.used_cloud ? `云端强模型「${res.model_used || ''}」` : 'AI'}已修复「${name}」并通过门禁${res.used_cloud && res.rollback_version_id ? '（可点下方横幅一键回退本地版本）' : ''}，继续跑本集流水线…`,
      }
      void runPipeline({ mode: 'auto' })
    } else {
      const blockers = gv.blockers.length
        ? gv.blockers
        : ((res.issues || []).filter((i) => i.level === 'blocker') as DramaGateIssue[])
      pipeBlock.value = {
        ...b,
        reasons: (res.reasons && res.reasons.length ? res.reasons : gv.errors) || [],
        issues: blockers,
      }
      pipeNotice.value = res.upgrade
        ? {
            kind: 'warn',
            text: `「${b.name}」门禁仍未过：本地多轮修复没达到标准。可确认下方的云端强模型升级建议，也可以自己改`,
          }
        : {
            kind: 'warn',
            text: `${isCloud ? '云端强模型' : 'AI'}已改了一版，但「${b.name}」门禁还没过（剩 ${pipeBlock.value.reasons.length || blockers.length} 个必须改）：可以自己改，或再点一次让 AI 接着修`,
          }
    }
  } catch (e: any) {
    const m = e?.response?.data?.message || e?.message || 'AI 修复失败'
    pipeNotice.value = { kind: 'bad', text: (isCloud ? '云端修复失败：' : 'AI 修复失败：') + m }
    msg.error((isCloud ? '云端修复失败：' : 'AI 修复失败：') + m)
  } finally {
    fixBusy.value = false
    batchStreamActive.value = false
    // 若修复通过后已自动续跑流水线，pipeBusy 为 true，直播通道交给 runPipeline 继续管
    if (!pipeBusy.value) {
      if (pipeCur.value && pipeCur.value.stage === b.stage) pipeCur.value = null
      resetStreamText()
      if (pid.value === pidAtStart && stageId.value === b.stage) void loadDoc()
    }
  }
}
const fixBlockedStage = () => runGateFix()

const runPipeline = async (opts: RunPipelineOptions) => {
  if (pipeBusy.value || !pid.value) return
  pipeBusy.value = true
  editing.value = false
  streamFollow.value = true
  pipePinnedStage.value = ''
  resetStreamText()
  gateResult.value = null
  pipeLive.value = []
  pipeSkips.value = []
  pipeCur.value = null
  pipeThinkingChars.value = 0
  pipeNotice.value = null
  pipeBlock.value = null
  pipeUpgrade.value = null
  pipeAbort = new AbortController()
  // 额外指令与「包含可选阶段」是编排条上的状态，按钮回调只传模式/阶段名，
  // 在这里统一合并进去 —— 以前漏了这一步，输入框填了等于没填。
  const payload: RunPipelineOptions = { ...opts }
  const extra = instruction.value.trim()
  if (extra) payload.instruction = [payload.instruction, extra].filter(Boolean).join('\n')
  if (includeOptional.value) payload.include_optional = true
  try {
    await runDramaPipeline(pid.value, ep.value || '', payload, (e) => {
      const d = e.data || {}
      if (e.event === 'series_episode_start') {
        pipeNotice.value = {
          kind: 'info',
          text: `整季连跑：正在跑 ${d.ep}（${d.index}/${d.total}）`,
        }
      } else if (e.event === 'pipeline_start') {
        const n = (d.plan || []).length
        pipeNotice.value = {
          kind: 'info',
          text: `${d.ep ? d.ep + '：' : ''}${n ? `计划推进 ${n} 步` : '没有可推进的阶段'}`,
        }
      } else if (e.event === 'step_skip') {
        pipeSkips.value.push(d.name || d.stage)
      } else if (e.event === 'step_start') {
        pipeCur.value = {
          stage: d.stage, name: d.name, index: d.index || 1, total: d.total || 1,
          ep: d.ep || ep.value,
        }
        pipeThinkingChars.value = 0
        resetStreamText()
        streamFollow.value = true
        // 事件里的构成是真正发出去的那份（预检可能因为指令不同而字数不同）
        if (d.inject) inject.value = { ...(inject.value || {}), ...d.inject } as InjectStats
        // 用户没在生成中手动切去别的阶段时才自动跟着直播走
        if (d.stage && (!pipePinnedStage.value || pipePinnedStage.value === d.stage)) {
          pipePinnedStage.value = ''
          stageId.value = d.stage
        }
      } else if (e.event === 'thinking') {
        pipeThinkingChars.value = Number(d.chars || 0)
      } else if (e.event === 'delta') {
        appendStreamDelta(String(d.text ?? ''))
      } else if (e.event === 'step_done') {
        flushStreamText()
        pipeLive.value.push({
          stage: d.stage,
          name: d.name,
          status: d.gate?.ok ? 'passed' : 'failed',
          chars: d.chars || 0,
          gate_ok: !!d.gate?.ok,
          gate_reasons: d.gate?.reasons || [],
          skill_digest: d.skill_digest,
        })
        pipeCur.value = null
        // 左栏阶段状态即时更新：跑到一半切去看别的阶段时，已完成的步骤也能看到「已通过」
        const stLive = proj.value?.stages?.find((x) => x.id === d.stage)
        if (stLive) {
          stLive.status = d.gate?.ok ? 'passed' : 'draft'
          stLive.chars = d.chars || stLive.chars
          if (d.gate) stLive.gate = d.gate
        }
        // 故事开发门禁通过后，服务端会按分集地图补建缺失的分集骨架
        if (Array.isArray(d.episodes) && proj.value) proj.value.episodes = d.episodes
        if (stageId.value === d.stage) {
          gateResult.value = d.gate ? toGateView(d.gate, d.stage) : null
        }
        if (d.gate && !d.gate.ok) {
          // 卡在门禁：记下原因与问题单，界面给出「自己改 / 让 AI 修」两条路
          const gv = gateResult.value
          pipeBlock.value = {
            stage: d.stage,
            name: d.name || d.stage,
            ep: d.ep || ep.value || '',
            reasons: d.gate.reasons || gv?.errors || [],
            issues: Array.isArray(d.gate.issues) ? d.gate.issues : (gv?.blockers || []),
          }
        }
        if (d.used_cloud) {
          cloudLastResult.value = {
            stage: d.stage,
            stageName: d.name || d.stage,
            ep: d.ep || ep.value || '',
            model: d.model_used || '',
            rollbackId: d.rollback_version_id || '',
          }
          pipeNotice.value = {
            kind: d.gate?.ok ? 'ok' : 'warn',
            text: `「${d.name || d.stage}」已由云端强模型「${d.model_used || ''}」重跑${d.gate?.ok ? '并通过同一套门禁' : '，门禁未过'}${d.rollback_version_id ? '（下方可一键回退本地版本）' : ''}`,
          }
        } else if (d.channel === 'backup') {
          pipeNotice.value = {
            kind: d.gate?.ok ? 'warn' : 'bad',
            text: `「${d.name || d.stage}」主渠道传输故障，本步已走备用渠道${d.model_used ? `（${d.model_used}）` : ''}生成`,
          }
        }
        if (d.upgrade) {
          rememberCloudOffer(d.upgrade, {
            stage: d.stage,
            ep: d.ep || ep.value || '',
            name: d.name || d.stage,
            kind: 'run',
          })
        }
      } else if (e.event === 'step_error') {
        pipeThinkingChars.value = 0
        if (d.upgrade) {
          rememberCloudOffer(d.upgrade, {
            stage: d.stage || stageId.value,
            ep: d.ep || ep.value || '',
            name: d.name || d.stage || stageId.value,
            kind: 'run',
          })
        }
        pipeNotice.value = {
          kind: d.upgrade ? 'warn' : 'bad',
          text: `${d.name || d.stage || ''}：${d.message || '失败'}${d.upgrade ? '（下方可确认是否切云端强模型只重跑本步）' : ''}`,
        }
        pipeCur.value = null
      } else if (e.event === 'pipeline_done') {
        pipeCur.value = null
        pipeThinkingChars.value = 0
        if (d.upgrade && !pipeUpgrade.value) {
          rememberCloudOffer(d.upgrade, {
            stage: d.stage || stageId.value,
            ep: d.ep || ep.value || '',
            name: d.name || d.stage || stageId.value,
            kind: 'run',
          })
        }
        handleDone(d)
      } else if (e.event === 'error') {
        pipeNotice.value = { kind: 'bad', text: d.message || '流水线失败' }
      }
    }, pipeAbort.signal)
  } catch (e: any) {
    if (e?.name === 'AbortError') msg.warning('已停止')
    else msg.error('流水线失败：' + (e?.message || e))
  } finally {
    pipeBusy.value = false
    pipeAbort = null
    flushStreamText()
    pipeCur.value = null
    pipePinnedStage.value = ''
    // 每一步 sidecar 都已落盘，重新拉文档与阶段状态；顺带刷新流水线快照
    await loadDoc()
    await loadProject()
    await loadPipeline()
    void loadAutoDirectorInfo()
    loadUsageLater()
    if (isImageStage.value) {
      void loadImageEntries()
      void loadImageGallery()
    }
  }
}

/**
 * 批量队列抽屉透传过来的 SSE：复用正文的 pipeCur + streamText 直播通道。
 * 以前这些事件只在抽屉组件内部计数，导致工作台主视图只轮询到 running=true，
 * 既没有实时流式正文，也不刷新已落盘文档，用户看着像「没在实时输出」。
 */
const onBatchPipelineEvent = (e: DramaSseEvent) => {
  if (pipeBusy.value) return // 本页 runPipeline 已有本地流，以本地流为准不重复叠加
  const d: any = e.data || {}

  if (e.event === 'local_stream_end') {
    batchStreamActive.value = false
    pipeCur.value = null
    pipeThinkingChars.value = 0
    pipePinnedStage.value = ''
    void loadDoc()
    void refreshProjSilent()
    void loadPipeline()
    return
  }

  if (['batch_queue_start', 'series_episode_start', 'step_start', 'delta', 'step_done'].includes(e.event)) {
    batchStreamActive.value = true
  }

  if (e.event === 'series_episode_start') {
    pipeCur.value = null
    pipeNotice.value = { kind: 'info', text: `批量队列：正在跑 ${d.ep}（${d.index}/${d.total}）` }
    if (d.ep && d.ep !== ep.value && proj.value?.episodes?.includes(d.ep) && !editing.value) {
      ep.value = d.ep
    }
  } else if (e.event === 'step_start') {
    pipeCur.value = {
      stage: d.stage,
      name: d.name || d.stage,
      index: d.index || 1,
      total: d.total || 1,
      ep: d.ep || ep.value,
    }
    resetStreamText()
    streamFollow.value = true
    if (d.ep && d.ep !== ep.value && proj.value?.episodes?.includes(d.ep) && !editing.value) {
      ep.value = d.ep
    }
    if (d.stage && (!pipePinnedStage.value || pipePinnedStage.value === d.stage)) {
      pipePinnedStage.value = ''
      stageId.value = d.stage
    }
    pipeThinkingChars.value = 0
  } else if (e.event === 'thinking') {
    pipeThinkingChars.value = Number(d.chars || 0)
  } else if (e.event === 'delta') {
    if (pipeCur.value) appendStreamDelta(String(d.text ?? ''))
  } else if (e.event === 'step_done') {
    flushStreamText()
    pipeCur.value = null
    pipeLive.value.push({
      stage: d.stage,
      name: d.name,
      status: d.gate?.ok ? 'passed' : 'failed',
      chars: d.chars || 0,
      gate_ok: !!d.gate?.ok,
      gate_reasons: d.gate?.reasons || [],
      skill_digest: d.skill_digest,
    })
    const stLive = proj.value?.stages?.find((x) => x.id === d.stage)
    if (stLive) {
      stLive.status = d.gate?.ok ? 'passed' : 'draft'
      stLive.chars = d.chars || stLive.chars
      if (d.gate) stLive.gate = d.gate
    }
    if (Array.isArray(d.episodes) && proj.value) proj.value.episodes = d.episodes
    if (stageId.value === d.stage) {
      gateResult.value = d.gate ? toGateView(d.gate, d.stage) : null
      if (!editing.value) void loadDoc()
    }
    if (d.gate && !d.gate.ok) {
      pipeBlock.value = {
        stage: d.stage,
        name: d.name || d.stage,
        ep: d.ep || ep.value || '',
        reasons: d.gate.reasons || [],
        issues: Array.isArray(d.gate.issues) ? d.gate.issues : [],
      }
    }
  } else if (e.event === 'pipeline_done' || e.event === 'error') {
    pipeCur.value = null
    if (e.event === 'pipeline_done') handleDone(d)
    else pipeNotice.value = { kind: 'bad', text: d.message || '批量队列出错' }
    void refreshProjSilent()
    void loadPipeline()
  }
}

/** 停止：先让服务端停（半截正文不落盘），再掐本地读流以立刻释放 UI */
const stopPipelineRun = async () => {
  if (!pid.value) return
  try {
    await stopDramaPipeline(pid.value, ep.value || '')
    msg.success('已请求停止，半截内容不会落盘')
  } catch (e: any) {
    msg.error('停止失败：' + (e?.response?.data?.message || e?.message || e))
  }
  pipeAbort?.abort()
  // 等本地 SSE 收尾 + 服务端状态刷新；即使页面刷新过也能把「服务端在跑」停掉
  await new Promise((r) => setTimeout(r, 250))
  await loadPipeline()
  await loadProject()
  await loadDoc()
}

const runGate = async () => {
  if (!curStage.value) return
  try {
    // sidecar 返回 { ok, reasons, blocked_by, warnings, issues, missing, official }。
    // toGateView 负责把它整理成展示模型：结构化问题单优先，旧的字符串数组兜底。
    const r: any = await gateDramaStage(pid.value, curStage.value.id, ep.value || undefined)
    gateResult.value = toGateView(r, curStage.value.id)
    if (gateResult.value.ok) {
      pipeBlock.value = null
    } else {
      // 手动只跑门禁没过，同样给出「为什么卡 + 自己改 / 让 AI 修」
      pipeBlock.value = {
        stage: curStage.value.id,
        name: curStage.value.name,
        ep: ep.value || '',
        reasons: gateResult.value.errors || [],
        issues: gateResult.value.blockers,
      }
    }
  } catch (e: any) {
    msg.error('门禁执行失败：' + (e?.response?.data?.message || e?.message || e))
  }
}

// ---------- 文档版本历史（覆盖前自动快照；对比 / 回滚） ----------

const histOpen = ref(false)
const histLoading = ref(false)
const histLoadingText = ref(false)
const histVersions = ref<DramaDocVersion[]>([])
const histActiveId = ref('')
const histText = ref('')
const histView = ref<'diff' | 'preview'>('diff')
const histRestoring = ref(false)

const histActive = computed(
  () => histVersions.value.find((v) => v.id === histActiveId.value) || null,
)

const loadHistText = async (vid: string) => {
  if (!curStage.value) return
  histLoadingText.value = true
  try {
    const r = await getDramaDocVersion(pid.value, curStage.value.id, vid, ep.value || undefined)
    histText.value = r?.text || ''
  } catch (e: any) {
    histText.value = ''
    msg.error('读取版本失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    histLoadingText.value = false
  }
}

const openHistory = async () => {
  if (!curStage.value) return
  histOpen.value = true
  histVersions.value = []
  histActiveId.value = ''
  histText.value = ''
  histView.value = 'diff'
  histLoading.value = true
  try {
    const r = await getDramaDocVersions(pid.value, curStage.value.id, ep.value || undefined)
    histVersions.value = r?.versions || []
    if (histVersions.value.length) {
      histActiveId.value = histVersions.value[0].id
      await loadHistText(histActiveId.value)
    }
  } catch (e: any) {
    msg.error('读取版本列表失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    histLoading.value = false
  }
}

const selectHistVersion = async (v: DramaDocVersion) => {
  if (histActiveId.value === v.id) return
  histActiveId.value = v.id
  await loadHistText(v.id)
}

const restoreHistVersion = async () => {
  if (!histActive.value || histRestoring.value || !curStage.value) return
  const at = histActive.value.at || histActive.value.id
  if (!window.confirm(`把「${curStage.value.name}」恢复为 ${at} 的版本？当前内容会先另存为一个新版本，可再恢复回来。`)) return
  histRestoring.value = true
  try {
    await restoreDramaDocVersion(pid.value, curStage.value.id, histActive.value.id, ep.value || undefined)
    histOpen.value = false
    msg.success('已恢复该版本（原内容已另存为历史版本）')
    await loadDoc()
    await loadProject()
    await loadPipeline()
    if (isImageStage.value) void loadImageEntries()
  } catch (e: any) {
    msg.error('恢复失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    histRestoring.value = false
  }
}

/** 行级 LCS 对比：旧版本（del）→ 当前文档（add） */
type DiffLine = { t: 'same' | 'add' | 'del'; s: string }
const diffOps = computed<DiffLine[]>(() => {
  const a = (histText.value || '').split('\n')
  const b = (docText.value || '').split('\n')
  const n = a.length
  const m = b.length
  if (n * m > 1_500_000) {
    return [
      { t: 'del', s: a.join('\n') },
      { t: 'add', s: b.join('\n') },
    ]
  }
  const w = m + 1
  const dp = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] =
        a[i] === b[j]
          ? dp[(i + 1) * w + j + 1] + 1
          : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1])
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ t: 'same', s: a[i] })
      i++
      j++
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
      out.push({ t: 'del', s: a[i++] })
    } else {
      out.push({ t: 'add', s: b[j++] })
    }
  }
  while (i < n) out.push({ t: 'del', s: a[i++] })
  while (j < m) out.push({ t: 'add', s: b[j++] })
  return out
})
const diffStat = computed(() => {
  let add = 0
  let del = 0
  for (const x of diffOps.value) {
    if (x.t === 'add') add++
    else if (x.t === 'del') del++
  }
  return { add, del }
})

// ---------- 统一设置抽屉（模型/路由/画幅/ComfyUI 模板已收进 SettingsDrawer） ----------

const cfgOpen = ref(false)

// 批量队列收进右侧抽屉：主界面只留轻量运行状态条与入口
const batchOpen = ref(false)
const batchState = ref<{ running: boolean; currentEp: string; doneCount: number; totalCount: number }>({
  running: false, currentEp: '', doneCount: 0, totalCount: 0,
})
const batchRunning = computed(() => batchState.value.running)
const batchCurEp = computed(() => batchState.value.currentEp)
const onBatchStateChange = (s: { running: boolean; currentEp: string; doneCount: number; totalCount: number }) => {
  batchState.value = s
}

const openModelSettings = () => {
  cfgOpen.value = true
}

/** 不触发整屏 loading 闪屏地刷新项目元信息（设置抽屉改画幅/模板后调用） */
const refreshProjSilent = async () => {
  try {
    const d = await getDramaProject(pid.value, ep.value || undefined)
    proj.value = d
    if (!ep.value && d.episodes.length) ep.value = d.episodes[0]
  } catch { /* 保留现有展示 */ }
}

const onSettingsSaved = (cfg: DramaLlmConfig) => {
  llmCfg.value = cfg
  void loadPipeline()
  if (curStage.value) void loadInject()
}

const onBriefSaved = async (oldBrief: Record<string, any>, newBrief: Record<string, any>) => {
  const oldRatio = String(oldBrief?.aspect_ratio || '')
  const newRatio = String(newBrief?.aspect_ratio || '')
  const oldCount = Number(oldBrief?.episode_count || 0)
  const newCount = Number(newBrief?.episode_count || 0)
  await refreshProjSilent()
  void loadPipeline()
  if (curStage.value) await loadDoc()
  if (!proj.value) return
  if (oldRatio !== newRatio) {
    openRatioRerunCheck(oldRatio, newRatio, proj.value)
  } else if (oldCount !== newCount) {
    openCountRerunCheck(oldCount, newCount, proj.value)
  }
}

const onComfySaved = async () => {
  await refreshProjSilent()
  msg.success('项目模板配置已刷新')
}

/** 开工台 / 批量队列里点「下一步直达」：落到指定集与阶段，进流水线屏 */
const openFromScreen = (episode: string, stageIdArg?: string) => {
  const sameEp = ep.value === episode
  if (stageIdArg) initialStage = stageIdArg
  screen.value = 'pipeline'
  tab.value = 'pipeline'
  if (!sameEp) {
    ep.value = episode
  } else if (stageIdArg && proj.value?.stages.some((s) => s.id === stageIdArg)) {
    stageId.value = stageIdArg
    initialStage = ''
    void loadPipeline()
  } else {
    void loadPipeline()
  }
  const q: Record<string, any> = { ...route.query, screen: 'pipeline', tab: 'pipeline' }
  if (ep.value) q.ep = ep.value
  void router.replace({ query: q })
}

const onBatchFinished = async () => {
  screenRefreshToken.value += 1
  await refreshProjSilent()
  await loadPipeline()
  if (curStage.value) await loadDoc()
  void loadAutoDirectorInfo()
}

// ---------- 阶段配图（3 张候选对比 → 确认保存 / 重新生成） ----------

const IMAGE_STAGES = ['image-prompts', 'storyboard']
const isImageStage = computed(() => !!curStage.value && IMAGE_STAGES.includes(curStage.value.id))

const imgEntries = ref<DramaImagePromptEntry[]>([])
const imgEntryKey = ref('')
const imgPrompt = ref('')
const imgBusy = ref(false)
const imgGen = ref<DramaImageGenResult | null>(null)
const imgSel = ref<number | null>(null)
const imgSavingIdx = ref<number | null>(null)
const imgSaved = ref<Record<string, boolean>>({})
const imgGenError = ref('')
const imgGenElapsed = ref(0)
const recentCands = ref<DramaRecentCandidateBatch[]>([])
const recentCandsLoading = ref(false)
const imgGallery = ref<DramaSavedImage[]>([])
const imgGalleryLoading = ref(false)
const imgPreview = ref<DramaSavedImage | null>(null)
/** 单条出图增强：固定 seed（空=不固定）与参考底图锁角色（走 /images/edits） */
const imgSeed = ref('')
const IMG_REF_ROLES = ['底图', '首帧', '角色', '场景', '道具'] as const
const imgRefItems = ref<{ rel: string; role: string }[]>([])
const imgRefAddSel = ref('')
const imgCount = ref(3)

const addImgRef = (rel: string, role?: string) => {
  const r = (rel || '').trim()
  if (!r) return
  if (imgRefItems.value.some((x) => x.rel === r)) {
    msg.warning('这张参考图已经在列表里了')
    return
  }
  if (imgRefItems.value.length >= 4) {
    msg.warning('参考底图最多 4 张')
    return
  }
  const defaultRole = role || (imgRefItems.value.length === 0 ? '底图' : '角色')
  imgRefItems.value.push({ rel: r, role: defaultRole })
}

const onImgRefAddChange = () => {
  if (imgRefAddSel.value) addImgRef(imgRefAddSel.value)
  imgRefAddSel.value = ''
}
const curEntryBoundRel = computed(() => {
  const e = imgEntries.value.find((x) => x.key === imgEntryKey.value)
  return e?.bound?.rel || ''
})

const imgUrl = (rel?: string | null) => (rel ? dramaFileUrl(pid.value, rel) : '')

const quickImgProbeBusy = ref(false)
const quickImageProbe = async () => {
  if (quickImgProbeBusy.value) return
  quickImgProbeBusy.value = true
  try {
    const r = await probeDramaImage()
    if (r.ok) msg.success(r.message || '图片渠道可用')
    else msg.warning((r.message || '图片渠道未就绪') + (r.suggestion ? `；${r.suggestion}` : ''))
  } catch (e: any) {
    msg.error('图片自检失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    quickImgProbeBusy.value = false
  }
}

const loadImageEntries = async () => {
  imgEntries.value = []
  imgEntryKey.value = ''
  imgPrompt.value = ''
  imgGen.value = null
  imgSel.value = null
  imgSaved.value = {}
  if (!isImageStage.value || !pid.value || !curStage.value) return
  try {
    const r = await getDramaImagePrompts(pid.value, curStage.value.id, ep.value || undefined)
    imgEntries.value = r?.entries || []
    if (imgEntries.value.length) {
      imgEntryKey.value = imgEntries.value[0].key
      imgPrompt.value = imgEntries.value[0].prompt
    }
  } catch {
    imgEntries.value = []
  }
}

const onImgEntryChange = () => {
  const e = imgEntries.value.find((x) => x.key === imgEntryKey.value)
  if (e) imgPrompt.value = e.prompt
}

const loadImageGallery = async () => {
  if (!pid.value) return
  imgGalleryLoading.value = true
  try {
    const r = await getDramaSavedImages(pid.value, ep.value || undefined)
    imgGallery.value = r?.images || []
  } catch {
    imgGallery.value = []
  } finally {
    imgGalleryLoading.value = false
  }
}

const IMG_GEN_POLL_MS = 3000
const IMG_GEN_HIDDEN_POLL_MS = 8000
const IMG_GEN_MAX_WAIT_MS = 480000
let imgGenPollTimer: number | null = null
let imgGenPollBusy = false
let imgGenPollLastAt = 0
let imgGenWaitStart = 0

const _clearImgGenPoll = () => {
  if (imgGenPollTimer !== null) {
    window.clearInterval(imgGenPollTimer)
    imgGenPollTimer = null
  }
}

const _applyImgGenResult = (r: DramaImageGenResult, elapsedSec = 0, silent = false) => {
  imgGen.value = r
  const cands = r.candidates || []
  const okCount = cands.filter((c) => c.ok).length
  const failCount = cands.length - okCount
  const first = cands.find((c) => c.ok)
  imgSel.value = first ? first.index : null
  imgSaved.value = {}
  const batch = recentCands.value.find((b) => b.gen_id === r.gen_id)
  for (const idx of batch?.saved_indexes || []) {
    imgSaved.value[`${r.gen_id}:${idx}`] = true
  }
  if (silent) return
  if (r.ref_fallback) {
    msg.warning(r.ref_note || '当前图片渠道不支持多张参考图同时输入，已自动改用第 1 张参考底图生成')
  } else if (failCount > 0 && okCount > 0) {
    msg.warning(`已出图 ${okCount}/${cands.length} 张（其余 ${failCount} 张未出图），可点选可用图保存或重新生成`)
  } else {
    msg.success(`出图完成（用时 ${elapsedSec} 秒），点选一张后「确认保存」即可入库`, { duration: 6000 })
  }
}

const loadRecentCandidates = async () => {
  if (!pid.value) return
  recentCandsLoading.value = true
  try {
    const r = await getDramaRecentCandidates(pid.value, ep.value || undefined, 6)
    recentCands.value = r?.items || []
  } catch {
    recentCands.value = []
  } finally {
    recentCandsLoading.value = false
  }
}

const openRecentBatch = (b: DramaRecentCandidateBatch) => {
  if (imgBusy.value) return
  imgGenError.value = ''
  _applyImgGenResult({
    ok: b.ok_count > 0,
    gen_id: b.gen_id,
    stage: b.stage || curStage.value?.id || 'image-prompts',
    ep: b.ep || ep.value || '',
    entry_id: b.entry_id || '',
    prompt: b.prompt || '',
    ref_note: b.ref_note || '',
    candidates: b.candidates || [],
  })
  for (const idx of b.saved_indexes || []) {
    imgSaved.value[`${b.gen_id}:${idx}`] = true
  }
}

const _startImgGenPolling = () => {
  _clearImgGenPoll()
  imgGenPollLastAt = Date.now()
  imgGenPollTimer = window.setInterval(async () => {
    if (imgGenPollBusy || !pid.value) return
    const now = Date.now()
    if (document.hidden && now - imgGenPollLastAt < IMG_GEN_HIDDEN_POLL_MS) return
    imgGenPollLastAt = now
    if (now - imgGenWaitStart > IMG_GEN_MAX_WAIT_MS) {
      _clearImgGenPoll()
      imgBusy.value = false
      msg.warning('已等待 8 分钟仍未返回，后端可能仍在出图；稍后可点下方「最近候选」查看结果', { duration: 8000 })
      void loadRecentCandidates()
      return
    }
    imgGenPollBusy = true
    try {
      const st = await getDramaImageGenTask(pid.value, ep.value || '')
      if (st.status === 'running') {
        imgGenElapsed.value = st.elapsed_sec ?? Math.max(0, Math.floor((now - imgGenWaitStart) / 1000))
        return
      }
      _clearImgGenPoll()
      imgBusy.value = false
      if (st.status === 'done' && st.result) {
        imgGenElapsed.value = st.elapsed_sec || 0
        imgGenError.value = ''
        await loadRecentCandidates()
        const matchEp = !st.ep || st.ep === (ep.value || '')
        _applyImgGenResult(st.result, st.elapsed_sec || 0, !matchEp)
        if (!matchEp) {
          msg.info(`另一集（${st.ep}）的后台出图已完成，已列入「最近候选」`)
        }
      } else {
        imgGenError.value = st.error || '图片生成失败（接口没有返回图片）'
        msg.error('生成失败：' + imgGenError.value, { duration: 8000 })
        void loadRecentCandidates()
      }
    } catch {
      // 网络抖动时下一轮再试；按钮保持「后端正在生成」
    } finally {
      imgGenPollBusy = false
    }
  }, IMG_GEN_POLL_MS)
}

const resumeImgGenTask = async () => {
  _clearImgGenPoll()
  imgBusy.value = false
  imgGenError.value = ''
  if (!isImageStage.value || !pid.value) return
  try {
    const st = await getDramaImageGenTask(pid.value, ep.value || '')
    if (st.status === 'running') {
      imgBusy.value = true
      imgGenElapsed.value = st.elapsed_sec || 0
      imgGenWaitStart = Date.now() - (st.elapsed_sec || 0) * 1000
      _startImgGenPolling()
    }
  } catch { /* 状态查询失败不阻塞面板 */ }
}

const doGenerateImages = async () => {
  if (!isImageStage.value || imgBusy.value || !curStage.value) return
  const prompt = imgPrompt.value.trim()
  if (!prompt) {
    msg.warning('先选一条提示词，或直接填写提示词')
    return
  }
  const seedText = imgSeed.value.trim()
  if (seedText && (!/^\d+$/.test(seedText) || !Number.isSafeInteger(Number(seedText)))) {
    msg.warning('Seed 要是非负整数，留空表示不固定')
    return
  }
  imgBusy.value = true
  imgGenError.value = ''
  imgGenElapsed.value = 0
  imgSel.value = null
  imgSaved.value = {}
  try {
    await startDramaImageGenTask(pid.value, ep.value || '', {
      stage: curStage.value.id,
      prompt,
      entry_id: imgEntryKey.value || '',
      count: Math.max(1, Math.min(3, imgCount.value || 1)),
      ...(seedText ? { seed: Number(seedText) } : {}),
      ...(imgRefItems.value.length
        ? {
            ref_rels: imgRefItems.value.map((x) => x.rel),
            ref_roles: imgRefItems.value.map((x) => x.role),
          }
        : {}),
    })
    imgGenWaitStart = Date.now()
    msg.info('后端正在生成，完成后会自动显示在这里，你可以先操作其他内容', { duration: 5000 })
    _startImgGenPolling()
  } catch (e: any) {
    const code = e?.response?.status
    if (code === 409) {
      // 已有后台任务在跑：接上它的轮询，不报错
      imgGenWaitStart = Date.now()
      msg.info('已有后台出图任务正在跑，已为你接上进度', { duration: 4000 })
      _startImgGenPolling()
      return
    }
    imgBusy.value = false
    imgGenError.value = e?.response?.data?.message || e?.message || String(e)
    msg.error('启动生成失败：' + imgGenError.value)
  }
}

const confirmImage = async (idx: number) => {
  if (!imgGen.value || imgSavingIdx.value !== null) return
  const key = `${imgGen.value.gen_id}:${idx}`
  if (imgSaved.value[key]) return
  imgSavingIdx.value = idx
  try {
    await confirmDramaImage(pid.value, ep.value || '', {
      gen_id: imgGen.value.gen_id,
      index: idx,
      stage: imgGen.value.stage || curStage.value?.id || '',
      entry_id: imgGen.value.entry_id || imgEntryKey.value,
      prompt: imgGen.value.prompt || imgPrompt.value,
    })
    imgSaved.value = { ...imgSaved.value, [key]: true }
    msg.success('已确认保存到 制作成果/images，并绑定到该条目')
    await Promise.all([loadImageGallery(), loadImageEntriesKeep(), loadRecentCandidates()])
  } catch (e: any) {
    msg.error('保存失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    imgSavingIdx.value = null
  }
}

// ---------- 整季连跑 ----------

const runSeries = () => {
  const n = proj.value?.episodes?.length || 0
  if (n < 2) {
    msg.info('只有 1 集，用「一键跑本集」即可')
    return
  }
  void startPipelineWithPreflight({ mode: 'auto', all_episodes: true })
}

// ---------- 引导档 / 专业档 ----------

const WB_MODE_KEY = 'cdzl-drama-wb-view-mode'
const viewMode = ref<'guide' | 'pro'>(
  localStorage.getItem(WB_MODE_KEY) === 'pro' ? 'pro' : 'guide',
)
watch(viewMode, (v) => {
  try {
    localStorage.setItem(WB_MODE_KEY, v)
  } catch {
    /* 隐私模式下忽略本地存储失败 */
  }
})

/** 每个阶段一句人话：引导档卡片用来解释「这一步是干什么的」 */
const PLAIN_STAGE: Record<string, string> = {
  analyze: '把拆好的原著章节提炼成改编思路，后面写剧本才有依据。',
  breakdown: '拆解对标短剧的节奏与爽点，借结构不抄剧情。',
  develop: '定这一集讲什么、钩子在哪、结尾卡在哪，并排好整季章节区间。',
  write: '按大纲写出这一集的对白与场次正文。',
  assets: '把人物造型、场景、道具整理成设定清单，保证前后连戏。',
  'image-prompts': '给人物、场景、道具写好出图提示词（可直接出参考图）。',
  director: '定这一集的镜头风格、色调与表演分寸。',
  storyboard: '把剧本拆成一个个镜头（SHOT-*），并写好首帧/尾帧出图提示词。',
  'video-prompts': '给每个镜头写运镜与动作提示词（配乐统一在「全剧音乐」页维护，不在这里重复写）。',
  music: '为整部剧统一设计音乐总纲与曲库，所有分集共用一份。',
  review: '按审查清单挑一遍剧本与提示词的问题，给出修改建议。',
}

const staleInfo = computed(() => proj.value?.stale || null)
const upstreamStaleIds = computed(() => staleInfo.value?.upstream_stale || [])
const ownModifiedItems = computed(() =>
  (staleInfo.value?.items || []).filter((i) => i.own_modified && !i.upstream_changed),
)

const confirmOwnModifiedGate = async () => {
  const items = ownModifiedItems.value
  if (!items.length || pipeBusy.value) return
  try {
    const failed: { stage: string; name: string; r: any }[] = []
    for (const it of items) {
      const g: any = await gateDramaStage(pid.value, it.stage, ep.value || undefined)
      if (!g?.ok) failed.push({ stage: it.stage, name: it.name || stages.value.find((s) => s.id === it.stage)?.name || it.stage, r: g })
    }
    const okCount = items.length - failed.length
    await loadProject()
    await loadDoc()
    if (!failed.length) {
      msg.success(`已重查门禁，${okCount} 个手改阶段全部通过并确认新版`)
    } else {
      msg.warning(`${okCount}/${items.length} 个手改阶段通过；「${failed.map((f) => f.name).join('、')}」未过门禁，已打开原因`)
      onStageClick(failed[0].stage)
      gateResult.value = toGateView(failed[0].r, failed[0].stage)
      pipeBlock.value = {
        stage: failed[0].stage,
        name: failed[0].name,
        ep: ep.value || '',
        reasons: gateResult.value.errors || [],
        issues: gateResult.value.blockers,
      }
    }
  } catch (e: any) {
    msg.error('门禁检查失败：' + (e?.response?.data?.message || e?.message || e))
  }
}

const rerunUpstreamStale = () => {
  const ids = upstreamStaleIds.value
  if (!ids.length || pipeBusy.value) return
  const names = ids.map((id) => stages.value.find((s) => s.id === id)?.name || id).join('、')
  if (
    !window.confirm(
      `将按顺序重新生成以下 ${ids.length} 个阶段：\n${names}\n\n` +
        '覆盖前会自动保存历史版本（可在「历史」里回滚）；你手动改过的其它文档不会被覆盖。继续？',
    )
  ) {
    return
  }
  void runPipeline({ mode: 'auto', stages: ids })
}

// ---------- 下一步行动卡 ----------

type NextAction = {
  kind: 'running' | 'blocked' | 'gate' | 'llm' | 'stale' | 'step' | 'done'
  title: string
  desc: string
  primaryLabel: string
  primary?: () => void
  primaryDisabled?: boolean
  secondaryLabel?: string
  secondary?: () => void
}

const nextAction = computed<NextAction>(() => {
  if (pipeBusy.value || pipeRunning.value) {
    const cur = pipeCur.value
    return {
      kind: 'running',
      title: cur ? `正在生成：${cur.name}` : '流水线正在运行',
      desc: cur
        ? `第 ${cur.index}/${cur.total} 步，已写 ${streamText.value.length} 字；中途不要重复点击开始。`
        : '服务端还有任务在跑，完成后这里会自动更新下一步建议。',
      primaryLabel: '停止生成',
      primary: stopPipelineRun,
    }
  }
  if (pipeBlock.value) {
    return {
      kind: 'gate',
      title: `卡在门禁：「${pipeBlock.value.name}」没过`,
      desc: pipeBlock.value.reasons[0] || '门禁问题单已列出，可让 AI 按问题单定向修复（不会随机乱改其它内容）。',
      primaryLabel: fixBusy.value ? 'AI 修复中…' : '让 AI 修复并继续',
      primary: () => void fixBlockedStage(),
      primaryDisabled: fixBusy.value,
      secondaryLabel: '我自己改',
      secondary: () => {
        editing.value = true
      },
    }
  }
  if (!llmConfigured.value) {
    return {
      kind: 'llm',
      title: '第 0 步：先接入文本模型',
      desc: '还没有可用的模型配置，所有 AI 生成都需要它。管理员可在模型设置里填写或切换令牌。',
      primaryLabel: '打开模型设置',
      primary: openModelSettings,
    }
  }
  const blockedWithReason = trackStages.value.find((s) => s.block_reason)
  if (blockedWithReason?.block_reason && (!curStage.value || curStage.value.id === blockedWithReason.id || !curStage.value.can_run)) {
    return {
      kind: 'blocked',
      title: `先处理前置：${blockedWithReason.name}`,
      desc: blockedWithReason.block_reason,
      primaryLabel: /拆解/.test(blockedWithReason.block_reason) ? '去「原著」页拆解' : `去看「${blockedWithReason.name}」`,
      primary: () => {
        if (/拆解/.test(blockedWithReason.block_reason!)) setTab('source')
        else onStageClick(blockedWithReason.id)
      },
    }
  }
  if (upstreamStaleIds.value.length) {
    const names = upstreamStaleIds.value
      .map((id) => stages.value.find((s) => s.id === id)?.name || id)
      .join('、')
    return {
      kind: 'stale',
      title: `上游改过稿，${upstreamStaleIds.value.length} 个下游阶段还是旧的`,
      desc: `受影响：${names}。一键按顺序刷新它们，手改稿不会被自动覆盖。`,
      primaryLabel: '一键刷新受影响阶段',
      primary: rerunUpstreamStale,
    }
  }
  const nextStage =
    trackStages.value.find((s) => s.can_run && s.status === 'ready') ||
    trackStages.value.find((s) => s.can_run && s.status === 'draft') ||
    trackStages.value.find((s) => s.can_run && s.status !== 'passed' && s.status !== 'stale' && !s.optional)
  if (nextStage) {
    return {
      kind: 'step',
      title: `下一步：${nextStage.name}`,
      desc: PLAIN_STAGE[nextStage.id] || nextStage.hint || '生成这一步的产出文档并过门禁。',
      primaryLabel: '帮我生成这一步',
      primary: () => void startPipelineWithPreflight({ mode: 'step', stage: nextStage.id }),
      secondaryLabel: '一键跑完本集剩余',
      secondary: () => void startPipelineWithPreflight({ mode: 'auto' }),
    }
  }
  if (curStage.value?.status === 'locked' && !curStage.value.can_run) {
    return {
      kind: 'blocked',
      title: `「${curStage.value.name}」还在等上游`,
      desc: `先完成它的前置阶段（${depList.value.map((d) => d.name).join('、') || '上游阶段'}），它会自动解锁。`,
      primaryLabel: curStage.value.deps?.length ? `去看「${stages.value.find((s) => s.id === curStage.value?.deps?.[0])?.name || '上游'}」` : '查看总览',
      primary: () => {
        const d0 = curStage.value?.deps?.[0]
        if (d0) onStageClick(d0)
        else setTab('matrix')
      },
    }
  }
  return {
    kind: 'done',
    title: '本集必需文本与提示词已全部就绪',
    desc: '可以导出提示词包（含 MOTION 提示词与全剧共用《配乐方案》曲库文本，以及已确认绑定的图片文件）。',
    primaryLabel: exporting.value ? '导出中…' : '导出文本与图片包',
    primary: doExport,
    primaryDisabled: exporting.value,
    secondaryLabel: '看全局进度',
    secondary: () => setTab('matrix'),
  }
})

// ---------- 开跑体检（Preflight） ----------

const pfOpen = ref(false)
const pfBusy = ref(false)
const pfData = ref<DramaPreflightResult | null>(null)
const pfPendingOpts = ref<RunPipelineOptions | null>(null)
const pfFixingTokens = ref(false)

const pfBodyOf = (opts: RunPipelineOptions) => {
  const b: Record<string, any> = { ...opts }
  if (instruction.value.trim()) b.instruction = instruction.value.trim()
  if (includeOptional.value) b.include_optional = true
  return b
}

/** 把服务端 preflight 动作转成一次可执行回调 */
const runPreflightAction = (it: { action?: { kind: string; tab?: string } | null }) => {
  const act = it.action
  if (!act) return
  pfOpen.value = false
  if (act.kind === 'model_settings') openModelSettings()
  else if (act.kind === 'tab' && act.tab === 'source') setTab('source')
}

const startPipelineWithPreflight = async (opts: RunPipelineOptions, manual = false) => {
  if (pipeBusy.value || pipeRunning.value || pfBusy.value || !pid.value || !ep.value) return
  pfBusy.value = true
  try {
    const r = await preflightDrama(pid.value, ep.value, pfBodyOf(opts))
    pfData.value = r
    pfPendingOpts.value = opts
    const hasIssues = r.blockers.length > 0 || r.warnings.length > 0 || r.steps === 0
    if (manual || hasIssues) {
      pfOpen.value = true
      return
    }
    msg.info(r.summary_text)
    await runPipeline(opts)
  } catch (e: any) {
    // 体检接口本身挂了（例如旧版后端还没透传）时不能拦死创作：提示后直接开跑
    if (manual) msg.error('开跑体检失败：' + (e?.response?.data?.message || e?.message || e))
    else {
      msg.warning('体检接口暂不可用，已直接开始生成')
      await runPipeline(opts)
    }
  } finally {
    pfBusy.value = false
  }
}

const confirmPreflightRun = async () => {
  const opts = pfPendingOpts.value
  pfOpen.value = false
  if (opts) await runPipeline(opts)
}

const applyTokenSuggestions = async () => {
  const rows = pfData.value?.warnings?.filter((w) => w.code === 'token_tight' && w.stage && w.suggest) || []
  if (!rows.length || pfFixingTokens.value) return
  pfFixingTokens.value = true
  try {
    const nextTokens: Record<string, number> = { ...(llmCfg.value?.llm_stage_max_tokens || {}) }
    for (const w of rows) if (w.stage && w.suggest) nextTokens[w.stage] = w.suggest
    const nextModels = { ...(llmCfg.value?.llm_stage_models || {}) }
    const r = await saveDramaLlmStages({
      stage_models: nextModels,
      stage_max_tokens: nextTokens,
      image_model: llmCfg.value?.image_model,
      image_size: llmCfg.value?.image_size,
    })
    if (r?.config) llmCfg.value = r.config as DramaLlmConfig
    msg.success('已按建议调高输出上限，正在重新体检…')
    if (pfPendingOpts.value) await startPipelineWithPreflight(pfPendingOpts.value, true)
  } catch (e: any) {
    msg.error('调整上限失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    pfFixingTokens.value = false
  }
}

// ---------- 配乐提示词（MUSIC-* 纯文本） ----------

const musicFilter = ref('')
const musicStatus = computed(() => proj.value?.music || null)
const musicKindOf = (e: DramaMusicEntry) => e.kind_bucket || e.kind
const musicEntries = computed(() => {
  const list = musicStatus.value?.entries || []
  return musicFilter.value ? list.filter((e) => musicKindOf(e) === musicFilter.value) : list
})
const musicWarnById = computed(() => {
  const m: Record<string, string[]> = {}
  for (const it of musicStatus.value?.issues || []) {
    const k = it.ref || ''
    if (!m[k]) m[k] = []
    m[k].push(it.message)
  }
  return m
})

const copyText = async (text: string, label = '内容') => {
  const ok = await writeClipboard(text)
  if (ok) msg.success(`${label}已复制`)
  else msg.warning('复制失败，请手动选中复制')
}

const copyMusicPrompt = (e: DramaMusicEntry) => copyText(e.prompt, `「${e.title || e.id}」配乐提示词`)

const musicMarkdown = (e: DramaMusicEntry) =>
  [
    `## ${e.id} · ${e.title || e.kind || '配乐'}`,
    `- 类型：${musicKindOf(e)}`,
    `- 使用时机：${e.usage || e.range || '—'}`,
    `- 剧情作用：${e.role || '—'}`,
    `- 情绪与乐器：${e.mood || '—'}`,
    `- 禁用：${e.forbid || '—'}`,
    '### 可复制提示词',
    `> ${e.prompt}`,
  ].join('\n')

const copyMusicBlock = (e: DramaMusicEntry) => copyText(musicMarkdown(e), `整条 ${e.id}`)

// 全剧音乐（项目级《配乐方案.md》）：独立书级阶段 music，不随分集变化、不写《视频提示词.md》
const gotoMusicBookDoc = () => {
  onStageClick('music')
  setTab('pipeline')
  void loadDoc()
}

const runMusicBook = async (opts: { useCloud: boolean; instruction: string }) => {
  if (pipeBusy.value || pipeRunning.value) return
  if (!llmConfigured.value) {
    msg.warning('请先在模型设置里接入文本模型')
    return
  }
  if (opts.useCloud && !(await ensureCloudAllowed())) return
  if (musicStatus.value?.exists) {
    if (!window.confirm(
      '重新生成将覆盖全剧共用的《配乐方案.md》（旧版会自动保存历史快照，可在「文档与历史」里回退），不会改动任何一集的《视频提示词.md》。确认继续？',
    )) return
  }
  const prevStage = stageId.value
  await runPipeline({
    mode: 'step',
    stages: ['music'],
    use_cloud: opts.useCloud,
    ...(opts.instruction ? { instruction: opts.instruction } : {}),
  })
  // 生成中 runPipeline 会把 stageId 切到 music；若用户仍停留在「音乐」页，恢复原来的阶段选中态
  if (tab.value === 'music' && stageId.value === 'music' && prevStage && prevStage !== 'music') {
    stageId.value = prevStage
  }
  await loadProject()
}

// ---------- 图片绑定回填 ----------

const loadImageEntriesKeep = async () => {
  if (!isImageStage.value || !pid.value || !curStage.value) return
  try {
    const r = await getDramaImagePrompts(pid.value, curStage.value.id, ep.value || undefined)
    imgEntries.value = r?.entries || []
  } catch {
    /* 保留原列表 */
  }
}

const curImgEntry = computed(
  () => imgEntries.value.find((x) => x.key === imgEntryKey.value) || null,
)

const bindPickKey = ref('')

watch(imgPreview, (v) => {
  if (v) bindPickKey.value = imgEntryKey.value || ''
})

const bindImgBusy = ref(false)
const doBindPreviewImage = async (rel: string, keyOverride = '') => {
  const key = keyOverride || bindPickKey.value || imgEntryKey.value
  if (!key) {
    msg.warning('请先在上方选择要绑定到哪一条提示词（或先切回图片提示词/分镜阶段）')
    return
  }
  if (bindImgBusy.value) return
  bindImgBusy.value = true
  try {
    await bindDramaImage(pid.value, ep.value || '', key, rel)
    msg.success(rel ? `已绑定到 ${key}` : `已解绑 ${key}`)
    await Promise.all([loadImageEntriesKeep(), loadImageGallery()])
  } catch (e: any) {
    msg.error('绑定失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    bindImgBusy.value = false
  }
}

// ---------- 导出提示词包 / ComfyUI 工作流 ----------

const exporting = ref(false)
const doExport = async () => {
  if (!pid.value || exporting.value) return
  exporting.value = true
  try {
    const r: any = await exportDramaEpisode(pid.value, ep.value || undefined)
    const c = r?.counts || {}
    const wf = r?.workflows?.length || 0
    if (wf) {
      msg.success(
        `已导出 ${r.episode || ep.value}：提示词包（图片提示词 ${c.images ?? 0} 条、镜头与配乐提示词 ${c.videos ?? 0} 条、已绑定图片 ${r.bound_images ?? 0} 张） → ${r.dir}`,
      )
    } else {
      msg.warning(`提示词包已导出到 ${r?.dir || '导出目录'}${r?.note ? '；' + r.note : ''}`)
    }
    if (r?.unmapped?.length) {
      msg.warning(`模板里有 ${r.unmapped.length} 个字段未映射：${r.unmapped.slice(0, 5).join('、')}`)
    }
  } catch (e: any) {
    msg.error('导出失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    exporting.value = false
  }
}

// ---------- 导出全部集 ----------

const exportingAll = ref(false)
const doExportAll = async () => {
  if (!pid.value || exportingAll.value) return
  exportingAll.value = true
  try {
    const r: any = await exportDramaEpisode(pid.value, undefined, { all_episodes: true })
    const list = r?.results || []
    const ok = list.filter((x: any) => x.ok).length
    if (ok) msg.success(`已导出全部集：成功 ${ok}/${list.length} 集 → 导出/<EP>/`)
    else msg.warning(`全部集导出完成，但没有成功导出（${list.length} 集）`)
  } catch (e: any) {
    msg.error('导出全部集失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    exportingAll.value = false
  }
}

// ---------- 分集 ----------

const nextEpisode = () => {
  const eps = proj.value?.episodes || []
  // 从 1 起找第一个空号：删过中间集后不会跳号
  let n = 1
  while (eps.includes(`EP${String(n).padStart(3, '0')}`)) n++
  return `EP${String(n).padStart(3, '0')}`
}

const openEpModal = () => {
  epInput.value = nextEpisode()
  epModal.value = true
}

const addEpisode = async () => {
  const name = epInput.value.trim().toUpperCase()
  if (!name) {
    msg.warning('分集号不能为空')
    return
  }
  epBusy.value = true
  try {
    await createDramaEpisode(pid.value, name)
    msg.success(`已创建 ${name}`)
    epModal.value = false
    await loadProject()
    ep.value = name
  } catch (e: any) {
    msg.error('创建失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    epBusy.value = false
  }
}

// ---------- 删除 ----------

const askDeleteEpisode = () => {
  delKind.value = 'episode'
  delModal.value = true
}
const askDeleteDoc = () => {
  delKind.value = 'doc'
  delModal.value = true
}

const doDelete = async () => {
  if (!delKind.value) return
  delBusy.value = true
  try {
    if (delKind.value === 'episode') {
      await deleteDramaEpisode(pid.value, ep.value)
      msg.success(`${ep.value} 已移入回收站`)
      ep.value = ''
    } else {
      await deleteDramaStageDoc(pid.value, curStage.value!.id, ep.value || undefined)
      msg.success('文档已移入回收站')
      docText.value = ''
    }
    delModal.value = false
    await loadProject()
  } catch (e: any) {
    msg.error('删除失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    delBusy.value = false
  }
}

// ---------- 目标视频模型（写入 brief.target_video_model 并同步 short-drama.json，供 video-prompts 选模型卡） ----------
const TVM_OPTIONS = [
  { value: 'generic', label: '通用档（未指定模型）' },
  { value: 'minimax-h3', label: 'MiniMax H3（音画同出 / Ref2VA）' },
  { value: 'seedance-2.0', label: 'Seedance 2.0' },
  { value: 'seedance-2.5', label: 'Seedance 2.5' },
  { value: 'wan-3.0', label: 'Wan 3.0' },
  { value: 'kling-4.0', label: 'Kling 4.0' },
  { value: 'magi-2', label: 'MAGI-2' },
]
const tvmBusy = ref(false)
const curTargetVideoModel = computed(() => proj.value?.target_video_model || proj.value?.brief?.target_video_model || 'generic')

const onTvmChange = async (ev: Event) => {
  const value = String((ev.target as HTMLSelectElement)?.value || 'generic')
  if (!proj.value || value === curTargetVideoModel.value) return
  if (pipeBusy.value) {
    msg.warning('本集正在生成中，等这一步跑完再切换目标视频模型')
    return
  }
  tvmBusy.value = true
  try {
    await updateDramaProject(pid.value, { brief: { target_video_model: value } })
    if (proj.value) {
      proj.value.brief = { ...(proj.value.brief || {}), target_video_model: value }
      proj.value.target_video_model = value
    }
    msg.success(
      value === 'minimax-h3'
        ? '已锁定 MiniMax H3：下次生成/重跑「视频提示词」将按 H3 模型卡输出（六段/三段、<d> 中文台词、英文动作描写、4–15s 区间提醒）'
        : value === 'generic'
          ? '已切回通用档，下次重跑视频提示词生效'
          : `已锁定目标模型 ${value}，下次生成/重跑视频提示词将按对应模型卡书写`,
    )
  } catch (e: any) {
    msg.error('切换目标视频模型失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    tvmBusy.value = false
  }
}

// ---------- 导演风格（写入 brief.director_style，供「导演定调」阶段使用） ----------

const styleLabel = (v: string) => (v ? v : '按题材自动选择')

/**
 * 切换风格后若当前集已有《导演定调.md》：只改设置不会改旧文档，
 * 弹框确认是否马上按新风格重跑导演定调，并说明下游（分镜 / 视频提示词）也要各自重跑。
 */
const styleRerunOpen = ref(false)
const styleRerun = ref<null | {
  oldLabel: string
  newLabel: string
  newValue: string
  blockReason: string
}>(null)

const applyDirectorStyle = async (value: string) => {
  if (!proj.value) return
  const prev = proj.value.brief?.director_style || ''
  if (prev === value) return
  if (pipeBusy.value) {
    msg.warning('本集正在生成中，等这一步跑完再切换导演风格')
    return
  }
  try {
    await updateDramaProject(pid.value, { brief: { director_style: value } as any })
    proj.value.brief = { ...(proj.value.brief || {}), director_style: value }
    if (value === '') {
      // 切回自动时旧《导演定调》还是旧设置写的：记下当前正文快照，重跑出变化前标为「待重跑」
      styleDirty.value = dirDocRaw.value
        ? { pid: pid.value, ep: ep.value || '', text: dirDocRaw.value }
        : null
    } else {
      styleDirty.value = null
    }
    const dirStage = proj.value.stages?.find((x) => x.id === 'director')
    const hasDoc = !!dirStage && ((dirStage.chars || 0) > 0 || dirStage.status === 'passed')
    if (hasDoc) {
      styleRerun.value = {
        oldLabel: styleLabel(prev),
        newLabel: styleLabel(value),
        newValue: value,
        blockReason: dirStage?.can_run ? '' : (dirStage?.block_reason || '上游阶段还没通过，暂不能重跑导演定调'),
      }
      styleRerunOpen.value = true
    } else if (value) {
      msg.success(`导演风格：${value}`)
    } else {
      const auto = autoDirectorInfo.value
      msg.success(`已改用按题材自动选择。${auto.summary}${auto.sourceLabel ? `（${auto.sourceLabel}）` : ''}`, {
        duration: 6000,
      })
    }
  } catch (e: any) {
    msg.error('保存导演风格失败：' + (e?.response?.data?.message || e?.message || e))
  }
}

/** 已有导演定调时选了「稍后自己重跑」：设置已保存，提醒文档还是旧的 */
const dismissStyleRerun = () => {
  styleRerunOpen.value = false
  const v = styleRerun.value
  styleRerun.value = null
  msg.warning(
    `已保存导演风格${v ? `「${v.newLabel}」` : ''}；当前《导演定调.md》仍是旧风格，需要时点导演定调阶段的「跑这一步」重跑`,
  )
}

/** 确认按新风格重跑导演定调（只重跑这一步；下游分镜 / 视频提示词需另外重跑） */
const rerunDirectorForStyle = async () => {
  const v = styleRerun.value
  styleRerunOpen.value = false
  styleRerun.value = null
  if (!v || pipeBusy.value) return
  msg.info(`正在按「${v.newLabel}」重新生成导演定调…（分镜与视频提示词稍后也需重跑）`)
  await runPipeline({ mode: 'step', stage: 'director' })
}

// ---------- 画幅变更（写入 brief.aspect_ratio，并同步 short-drama.json），已有文档仍按旧画幅 ----------

const ratioRerunOpen = ref(false)
const ratioRerun = ref<null | {
  oldLabel: string
  newLabel: string
  stages: { id: string; name: string }[]
  blockReason: string
}>(null)

/** 项目列表改完画幅跳过来时：只对当前集已有内容的受影响阶段弹确认，顺便清掉 URL 参数防刷新重弹 */
const maybeOpenRatioRerun = (d: DramaProjectDetail) => {
  if (route.query.ratioRerun !== '1') return
  const from = typeof route.query.from === 'string' ? route.query.from : ''
  const to = typeof route.query.to === 'string' ? route.query.to : (d.brief?.aspect_ratio || '')
  const q = { ...route.query }
  delete q.ratioRerun
  delete q.from
  delete q.to
  void router.replace({ query: q })
  openRatioRerunCheck(from, to, d)
}

function openRatioRerunCheck(from: string, to: string, d: DramaProjectDetail) {
  const stages = RATIO_RERUN_STAGES
    .map((id) => d.stages.find((s) => s.id === id))
    .filter((s): s is DramaStageState => !!s && ((s.chars || 0) > 0 || s.status === 'passed'))
  if (!stages.length) return
  const blocked = stages.find((s) => !s.can_run)
  ratioRerun.value = {
    oldLabel: from || '旧画幅',
    newLabel: to || '新画幅',
    stages: stages.map((s) => ({ id: s.id, name: s.name })),
    blockReason: blocked ? (blocked.block_reason || `「${blocked.name}」上游还没通过，暂不能重跑`) : '',
  }
  ratioRerunOpen.value = true
}

/** 确认按新画幅依次强制重跑受影响阶段（已通过的也会重写；旧稿由服务端自动存版本历史） */
const rerunRatioStages = async () => {
  const v = ratioRerun.value
  ratioRerunOpen.value = false
  ratioRerun.value = null
  if (!v || pipeBusy.value || !v.stages.length) return
  msg.info(`正在按新画幅「${v.newLabel}」依次重跑：${v.stages.map((s) => s.name).join(' → ')}…（可随时停止）`)
  await runPipeline({ mode: 'step', stages: v.stages.map((s) => s.id) })
}

/** 已有文档时选了「稍后自己重跑」：设置已保存，提醒文档还是旧画幅 */
const dismissRatioRerun = () => {
  ratioRerunOpen.value = false
  const v = ratioRerun.value
  ratioRerun.value = null
  msg.warning(
    `画幅已保存${v ? `为「${v.newLabel}」` : ''}；已有文档仍是旧画幅，需要时进工作台重跑相关阶段`,
  )
}

// ---------- 计划集数变更（分集地图集数不一致时提示重跑「故事开发」） ----------

const countRerunOpen = ref(false)
const countRerun = ref<null | {
  fromCount: number
  toCount: number
  mapCount: number
  blockReason: string
}>(null)

const maybeOpenCountRerun = (d: DramaProjectDetail) => {
  if (route.query.countRerun !== '1') return
  const fromCount = Number(route.query.fromCount || 0)
  const toCount = Number(route.query.toCount || d.brief?.episode_count || 0)
  const q = { ...route.query }
  delete q.countRerun
  delete q.fromCount
  delete q.toCount
  void router.replace({ query: q })
  openCountRerunCheck(fromCount, toCount, d)
}

function openCountRerunCheck(fromCount: number, toCount: number, d: DramaProjectDetail) {
  const map = d.episode_map
  if (!map?.present) return
  if (map.matches_plan && map.episode_count === toCount) return
  const dev = d.stages.find((s) => s.id === 'develop')
  countRerun.value = {
    fromCount,
    toCount,
    mapCount: map.episode_count,
    blockReason:
      dev && !dev.can_run ? dev.block_reason || '「故事开发」上游还没通过，暂不能重跑' : '',
  }
  countRerunOpen.value = true
}

/** 确认重跑「故事开发」：会按新计划集数重出分集地图，门禁通过后自动补齐缺失分集骨架 */
const rerunCountStages = async () => {
  const v = countRerun.value
  countRerunOpen.value = false
  countRerun.value = null
  if (!v || pipeBusy.value || v.blockReason) return
  stageId.value = 'develop'
  msg.info(`正在按新计划 ${v.toCount} 集重跑「故事开发」，更新分集大纲与分集地图…（可随时停止）`)
  await runPipeline({ mode: 'step', stage: 'develop' })
}

const dismissCountRerun = () => {
  countRerunOpen.value = false
  const v = countRerun.value
  countRerun.value = null
  msg.warning(
    `计划集数已保存${v ? `为 ${v.toCount} 集` : ''}；分集地图仍是旧集数，需要时重跑「故事开发」更新`,
  )
}

// ---------- 导演风格推荐（develop 读完原著后给出，见 skill 的 style-fit-index.md） ----------

const styleSuggestion = ref<{ style: string; aux: string; reason: string } | null>(null)

/** 本集《导演定调.md》里实际写明的「主风格 + 辅助风格」 */
const dirDocPick = ref<AutoDirectorPick | null>(null)
const dirDocRaw = ref('')
/** 刚切到「按题材自动选择」时旧稿正文快照：正文还没重跑出变化前，提示旧稿风格待更新 */
const styleDirty = ref<{ pid: string; ep: string; text: string } | null>(null)

const isAutoStyle = computed(() => !(proj.value?.brief?.director_style || '').trim())

const dirPickStale = computed(
  () =>
    !!dirDocPick.value &&
    !!styleDirty.value &&
    styleDirty.value.pid === pid.value &&
    styleDirty.value.ep === (ep.value || '') &&
    styleDirty.value.text === dirDocRaw.value,
)

const autoDirectorInfo = computed<AutoDirectorInfo>(() => {
  const p = dirDocPick.value
  const s = styleSuggestion.value
  if (p && !dirPickStale.value) {
    const mainText = p.mainShort || p.main
    const auxText = p.auxShort || p.aux
    return {
      kind: 'doc-fresh',
      shortLabel: auxText ? `自动：${mainText}+${auxText}` : `自动：${mainText}`,
      summary: auxText
        ? `已自动选定：主风格 ${mainText} · 辅助风格 ${auxText}`
        : `已自动选定：主风格 ${mainText}`,
      reason: p.reason,
      sourceLabel: `来源：本集《导演定调.md》${p.main !== mainText || (p.aux && p.aux !== auxText) ? `（原文：${[p.main, p.aux].filter(Boolean).join(' + ')}）` : ''}`,
      mainShort: mainText,
      auxShort: auxText,
    }
  }
  if (p && dirPickStale.value) {
    const oldText = [p.mainShort || p.main, p.aux ? p.auxShort || p.aux : ''].filter(Boolean).join(' + ')
    const recText = s ? `；此前阶段参考推荐：${[s.style, s.aux].filter(Boolean).join(' + ')}` : ''
    return {
      kind: 'doc-stale',
      shortLabel: '按题材自动 · 待重跑',
      summary: `待重跑「导演定调」后确定自动风格（当前旧稿：${oldText}）`,
      reason: s?.reason || p.reason,
      sourceLabel: `旧稿尚未按自动重跑${recText}`,
      mainShort: s?.style || p.mainShort,
      auxShort: s?.aux || p.auxShort,
    }
  }
  if (s) {
    const recNames = [s.style, s.aux].filter(Boolean).join(' + ')
    return {
      kind: 'rec',
      shortLabel: `按题材自动 · 推荐${s.style}`,
      summary: `尚未跑「导演定调」；上游参考推荐：${recNames}`,
      reason: s.reason,
      sourceLabel: '参考推荐（最终由导演定调按题材确定）',
      mainShort: s.style,
      auxShort: s.aux,
    }
  }
  return {
    kind: 'none',
    shortLabel: '按题材自动选择',
    summary: '尚未生成自动结果：跑完「导演定调」后，这里会显示选中的主风格与辅助风格',
    reason: '',
    sourceLabel: '',
    mainShort: '',
    auxShort: '',
  }
})

const autoStyleTitle = computed(() => {
  if (!isAutoStyle.value) {
    return `导演风格：会写入项目简报并影响「导演定调」与「分镜」阶段。${directorHint(proj.value?.brief?.director_style || '')}`
  }
  const t = autoDirectorInfo.value
  return `导演风格（按题材自动选择）\n${t.summary}${t.sourceLabel ? `\n${t.sourceLabel}` : ''}${t.reason ? `\n理由：${t.reason}` : ''}\n（点击可查看详情或改选具体风格）`
})

/** 拉取当前集《导演定调》实际选中的风格 + 上游推荐参考（仅自动模式下用于主展示） */
const loadAutoDirectorInfo = async () => {
  const id = pid.value
  const episode = ep.value || undefined
  if (!id) return
  try {
    const d = await getDramaStageDoc(id, 'director', episode)
    if (id !== pid.value || episode !== (ep.value || undefined)) return
    const raw = d?.text || ''
    dirDocRaw.value = raw
    dirDocPick.value = parseDirectorDocPick(raw)
  } catch {
    if (id !== pid.value || episode !== (ep.value || undefined)) return
    dirDocRaw.value = ''
    dirDocPick.value = null
  }
  await loadStyleSuggestion()
}

const loadStyleSuggestion = async () => {
  styleSuggestion.value = null
  const id = pid.value
  if (!id) return
  // 技能约定推荐写在创作简报/开发文档里；同时检查「故事开发」与「原著分析」两份已有阶段文档
  for (const st of ['develop', 'analyze']) {
    try {
      const d = await getDramaStageDoc(id, st, ep.value || undefined)
      const hit = parseStyleSuggestionFromText(d?.text || '')
      if (hit) {
        if (id === pid.value) styleSuggestion.value = hit
        return
      }
    } catch {
      // 没跑到该阶段或读不到：继续试下一份，不阻断
    }
  }
}

watch([pid, ep], () => {
  void loadAutoDirectorInfo()
}, { immediate: true })

// ---------- 连载记忆（7 份文件 + 22 项一致性检查） ----------

const memLoading = ref(false)
const memSaving = ref(false)
const memSyncing = ref(false)
const memFiles = ref<DramaMemoryFile[]>([])
const memChars = computed(() => memFiles.value.reduce((n, f) => n + (f.chars || 0), 0))
const memCheck = ref<DramaMemoryCheck | null>(null)
const memActive = ref('characters')
const memText = ref('')

const memActiveFile = computed(
  () => memFiles.value.find((f) => f.key === memActive.value) || memFiles.value[0] || null,
)
const memDirty = computed(
  () => !!memActiveFile.value && memText.value !== memActiveFile.value.text,
)

const applyMemoryState = (r: { files?: DramaMemoryFile[]; check?: DramaMemoryCheck }) => {
  memFiles.value = r.files || []
  memCheck.value = r.check || null
  if (!memFiles.value.some((f) => f.key === memActive.value)) {
    memActive.value = memFiles.value[0]?.key || 'characters'
  }
  const cur = memFiles.value.find((f) => f.key === memActive.value)
  if (cur && !memDirty.value) memText.value = cur.text
}

const loadMemory = async () => {
  if (!pid.value) return
  memLoading.value = true
  try {
    const r = await getDramaMemory(pid.value, ep.value || undefined)
    memFiles.value = r.files || []
    memCheck.value = r.check || null
    if (!memFiles.value.some((f) => f.key === memActive.value)) {
      memActive.value = memFiles.value[0]?.key || 'characters'
    }
    const cur = memFiles.value.find((f) => f.key === memActive.value)
    memText.value = cur?.text || ''
  } catch (e: any) {
    msg.error('记忆读取失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    memLoading.value = false
  }
}

const selectMemFile = (f: DramaMemoryFile) => {
  if (f.key === memActive.value) return
  if (memDirty.value && !window.confirm('当前记忆文件有未保存改动，切换将丢失，继续？')) return
  memActive.value = f.key
  memText.value = f.text
}

const saveMemory = async () => {
  if (!memActiveFile.value) return
  memSaving.value = true
  try {
    const r = await saveDramaMemoryFile(pid.value, memActiveFile.value.key, memText.value)
    const idx = memFiles.value.findIndex((f) => f.key === memActive.value)
    if (idx >= 0) {
      memFiles.value[idx] = { ...memFiles.value[idx], text: memText.value, chars: r.chars }
    }
    msg.success(`已保存 ${memActiveFile.value.name}`)
    void runMemoryCheck()
  } catch (e: any) {
    msg.error('保存记忆失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    memSaving.value = false
  }
}

const runMemoryCheck = async () => {
  if (!pid.value) return
  try {
    memCheck.value = await checkDramaMemory(pid.value, ep.value || undefined)
  } catch (e: any) {
    msg.error('一致性检查失败：' + (e?.response?.data?.message || e?.message || e))
  }
}

const syncMemory = async () => {
  if (!pid.value) return
  memSyncing.value = true
  try {
    const r = await syncDramaMemory(pid.value, ep.value || undefined)
    const active = memActive.value
    memFiles.value = r.files || []
    memCheck.value = r.check || null
    const cur = memFiles.value.find((f) => f.key === active)
    if (cur) memText.value = cur.text
    msg.success(`已从文档同步：新增 ${r.total_added ?? 0} 条硬事实`)
  } catch (e: any) {
    msg.error('同步记忆失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    memSyncing.value = false
  }
}

// ---------- 成片审查报告解析 ----------

interface ReviewItem {
  level: string
  id: string
  title: string
  pos?: string
  evidence?: string
  impact?: string
  fix?: string
  rule?: string
}

const reviewText = ref('')
const reviewLoading = ref(false)

const reviewParsed = computed(() => {
  const text = reviewText.value || ''
  const conclusion = (text.match(/结论\s*[：:]\s*([A-Z_]+)/) || [])[1] || ''
  const range = (text.match(/范围\s*[：:]\s*(.+)/) || [])[1]?.trim() || ''
  const mode = (text.match(/复核方式\s*[：:]\s*(.+)/) || [])[1]?.trim() || ''
  const items: ReviewItem[] = []
  let cur: ReviewItem | null = null
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^##\s+(Blocker|Major|Minor|Note)\s*(?:[·•\-]\s*)?(REV-[A-Za-z0-9-]+)?\s*(?:[·•\-]\s*)?(.*)$/i)
    if (m) {
      cur = { level: m[1], id: m[2] || '', title: (m[3] || '').trim() }
      items.push(cur)
      continue
    }
    if (!cur) continue
    const f = line.match(/^[-*]\s*(位置|证据|影响|修改要求|规则)\s*[：:]\s*(.*)$/)
    if (!f) continue
    const v = f[2].trim()
    if (f[1] === '位置') cur.pos = v
    else if (f[1] === '证据') cur.evidence = v
    else if (f[1] === '影响') cur.impact = v
    else if (f[1] === '修改要求') cur.fix = v
    else if (f[1] === '规则') cur.rule = v
  }
  const counts = { blocker: 0, major: 0, minor: 0, note: 0 }
  for (const it of items) {
    const k = it.level.toLowerCase()
    if (k in counts) (counts as any)[k]++
  }
  return { conclusion, range, mode, items, counts }
})

const reviewHtml = computed(() => renderMarkdown(reviewText.value || ''))
const reviewTone = computed(() => {
  const c = reviewParsed.value.conclusion
  if (c === 'APPROVE' || c === 'APPROVE_WITH_NOTES') return 'ok'
  if (c === 'PROVISIONAL') return 'warn'
  if (c === 'REVISE') return 'bad'
  return 'neutral'
})

const loadReview = async () => {
  if (!pid.value) return
  reviewLoading.value = true
  try {
    const d = await getDramaStageDoc(pid.value, 'review', ep.value || undefined)
    reviewText.value = d?.text || ''
  } catch {
    reviewText.value = ''
  } finally {
    reviewLoading.value = false
  }
  try {
    reviewLoop.value = await getDramaReviewLoop(pid.value, ep.value || undefined)
  } catch {
    reviewLoop.value = null
  }
}

// ---------- 批次 1：分位数用量、审查回修、图片批量与交付 ----------

const stageStats = ref<DramaUsageStats | null>(null)
const stageStatsLoading = ref(false)
let stageStatsAt = 0
const loadStageStats = async (force = false) => {
  if (!pid.value) return
  if (!force && Date.now() - stageStatsAt < 30000 && stageStats.value) return
  stageStatsLoading.value = true
  try {
    stageStats.value = await getDramaUsageStats(pid.value)
    stageStatsAt = Date.now()
  } catch {
    /* 老后端未透传时静默忽略，不影响其它面板 */
  } finally {
    stageStatsLoading.value = false
  }
}

const fmtDurMs = (ms?: number) => {
  const n = Number(ms || 0)
  if (!n) return '—'
  const sec = Math.round(n / 1000)
  if (sec < 60) return `${sec}s`
  return `${Math.floor(sec / 60)}m${String(sec % 60).padStart(2, '0')}s`
}

const reviewLoop = ref<DramaReviewLoop | null>(null)
const revFixStage = ref('')
const revOverride = ref<Record<string, string>>({})
const revForcePick = ref<Record<string, boolean>>({})

const displayReviewItems = computed(() => {
  if (reviewLoop.value && reviewLoop.value.items.length) {
    return reviewLoop.value.items.map((x) => ({ ...x, fromLoop: true }))
  }
  return reviewParsed.value.items.map((x, i) => ({
    ...x, key: `raw-${i}`, fromLoop: false, stage: null, stage_name: '', route_by: '',
    can_fix: false, extra_blocker: {} as Record<string, any>,
  }))
})

const revTargetOf = (it: { key: string; stage?: string | null }) => revOverride.value[it.key] || it.stage || ''
const revStageName = (sid: string) => {
  if (!sid) return '未选择'
  const s = reviewLoop.value?.candidate_stages.find((x) => x.id === sid)
  return s?.name || stages.value.find((x) => x.id === sid)?.name || sid
}

const fixReview = async (targetStage: string, extraBlockers: Record<string, any>[], label: string) => {
  if (!pid.value || !targetStage || !extraBlockers.length || revFixStage.value) return
  if (pipeBusy.value || pipeRunning.value) {
    msg.warning('流水线正在跑，先等它跑完或停止后再做审查回修（避免同时改同一集文档）')
    return
  }
  revFixStage.value = targetStage
  try {
    let r: any = null
    let streamErr = ''
    await fixDramaGate(
      pid.value,
      targetStage,
      ep.value || '',
      `这是《审查报告.md》提出的问题单（${label}），请逐条按要求修改到位，同时保持官方格式规范与无关内容不变。`,
      (e) => {
        if (e.event === 'fix_done') r = e.data
        else if (e.event === 'error') streamErr = String((e.data as any)?.message || 'AI 回修失败')
      },
      undefined,
      extraBlockers,
    )
    if (!r) throw new Error(streamErr || 'AI 回修没有返回结果')
    if (stageId.value === targetStage) await loadDoc()
    await loadProject()
    await loadReview()
    if (r.ok) {
      msg.success(`「${revStageName(targetStage)}」已按审查意见改写并通过门禁（旧稿已存历史版本）；重跑审查报告可确认问题是否关闭`)
    } else {
      msg.warning(`「${revStageName(targetStage)}」改写后仍未通过门禁：${(r.reasons || []).slice(0, 2).join('；') || '请在流水线查看门禁明细'}`)
    }
  } catch (e: any) {
    msg.error('审查回修失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    revFixStage.value = ''
  }
}

const fixReviewItem = (it: any) => {
  const sid = revTargetOf(it)
  if (!sid) { msg.info('请先选择这条问题属于哪个阶段'); return }
  void fixReview(sid, [it.extra_blocker], `${it.id} ${it.title}`.trim())
}

const fixReviewGroup = (g: NonNullable<DramaReviewLoop['by_stage']>[number]) => {
  if (!g.stage) { msg.info('有未识别目标阶段的问题，请先逐条选择目标阶段'); return }
  void fixReview(g.stage, g.extra_blockers, `${g.stage_name} 共 ${g.count} 条审查问题`)
}

const rerunReviewReport = async () => {
  if (pipeBusy.value || pipeRunning.value) {
    msg.info('流水线正在跑，跑完再重跑审查报告')
    return
  }
  if (!window.confirm('重新运行「成片审查」阶段生成新的审查报告？旧报告会先自动存历史版本。')) return
  stageId.value = 'review'
  setTab('pipeline')
  await runPipeline({ mode: 'auto', stages: ['review'] })
  await loadReview()
}

// 图片交付与批量出图
const imgDeliv = ref<DramaImageDelivery | null>(null)
const imgDelivLoading = ref(false)
const imgPick = ref<Record<string, boolean>>({})
const imgBatchCount = ref(1)
const imgOnlyUnbound = ref(true)
const imgSavingBatchKey = ref('')
const imgZipping = ref(false)
let imgBatchTimer: number | null = null

const imgBatchRunning = computed(() => imgDeliv.value?.batch?.status === 'running')
const imgDelivItemsFiltered = computed(() => {
  const list = imgDeliv.value?.items || []
  return imgOnlyUnbound.value ? list.filter((x) => !x.bound) : list
})
const imgPickedKeys = computed(() => Object.keys(imgPick.value).filter((k) => imgPick.value[k]))
const imgBatchPct = computed(() => {
  const b = imgDeliv.value?.batch
  if (!b || !b.total) return 0
  return Math.min(100, Math.round((b.done / b.total) * 100))
})

const _clearImgBatchPoll = () => {
  if (imgBatchTimer !== null) {
    window.clearInterval(imgBatchTimer)
    imgBatchTimer = null
  }
}
const _ensureImgBatchPoll = () => {
  if (imgBatchTimer !== null) return
  imgBatchTimer = window.setInterval(async () => {
    if (!pid.value) { _clearImgBatchPoll(); return }
    try {
      const st = await getDramaImageBatchStatus(pid.value)
      if (imgDeliv.value) imgDeliv.value = { ...imgDeliv.value, batch: st }
      if (st.status !== 'running') {
        _clearImgBatchPoll()
        await loadImageDelivery()
      }
    } catch { /* 网络抖动时下一轮再试 */ }
  }, 2500)
}

const loadImageDelivery = async () => {
  if (!pid.value) return
  imgDelivLoading.value = true
  try {
    imgDeliv.value = await getDramaImageDelivery(pid.value, ep.value || undefined)
    if (imgDeliv.value.batch?.status === 'running') _ensureImgBatchPoll()
    else _clearImgBatchPoll()
  } catch (e: any) {
    msg.error('读取图片交付状态失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    imgDelivLoading.value = false
  }
}

const pickAllFilteredImages = () => {
  const next: Record<string, boolean> = {}
  for (const x of imgDelivItemsFiltered.value) next[x.key] = true
  imgPick.value = next
}

const startImgBatch = async (keys?: string[]) => {
  if (!pid.value || imgBatchRunning.value) return
  if (!llmCfg.value?.image_configured) {
    msg.warning('还没配置好图片模型，请先在「模型与图片设置」里填写并自检通过')
    openModelSettings()
    return
  }
  const useKeys = keys && keys.length ? keys : undefined
  const nKeys = useKeys ? useKeys.length : (imgDeliv.value?.unbound_keys.length || 0)
  if (!useKeys && !nKeys) { msg.info('所有条目都已经绑定图片了，没有缺图要补'); return }
  if (!window.confirm(
    `将对 ${nKeys} 个条目各生成 ${imgBatchCount.value} 张候选图（共约 ${nKeys * imgBatchCount.value} 次图片请求，按网关/模型价格计费）。\n` +
    '出图只进候选目录，不会自动覆盖已确认的图；完成后在下方逐张挑选保存。继续？',
  )) return
  try {
    const st = await startDramaImageBatch(pid.value, ep.value || '', useKeys, imgBatchCount.value)
    if (imgDeliv.value) imgDeliv.value = { ...imgDeliv.value, batch: st }
    _ensureImgBatchPoll()
  } catch (e: any) {
    msg.error('启动批量出图失败：' + (e?.response?.data?.message || e?.message || e))
  }
}

const stopImgBatch = async () => {
  if (!pid.value) return
  try {
    await stopDramaImageBatch(pid.value)
    msg.info('已发送停止指令：当前这张图出完后停止，不再处理后续条目')
  } catch (e: any) {
    msg.error(e?.response?.data?.message || e?.message || e)
  }
}

const saveBatchCandidate = async (r: DramaImageBatchResult, candIndex: number) => {
  if (!pid.value) return
  const sk = `${r.key}:${candIndex}`
  imgSavingBatchKey.value = sk
  try {
    await confirmDramaImage(pid.value, ep.value || '', {
      gen_id: r.gen_id || '',
      index: candIndex,
      stage: r.stage || '',
      entry_id: r.key,
    })
    msg.success(`已保存并绑定到 ${r.key}`)
    await loadImageDelivery()
    await loadImageGallery()
  } catch (e: any) {
    msg.error('保存失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    imgSavingBatchKey.value = ''
  }
}

const downloadImagesZip = async () => {
  if (!pid.value || imgZipping.value) return
  imgZipping.value = true
  try {
    const r = await packDramaImagesZip(pid.value, ep.value || undefined)
    const a = document.createElement('a')
    a.href = dramaFileUrl(pid.value, r.rel)
    a.download = `images-${ep.value || ''}.zip`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    msg.success(`已打包 ${r.count} 张图片并开始下载`)
  } catch (e: any) {
    msg.error('打包失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    imgZipping.value = false
  }
}

onBeforeUnmount(() => {
  _clearImgBatchPoll()
  _clearImgGenPoll()
})

const goRunReview = () => {
  stageId.value = 'review'
  setTab('pipeline')
  msg.info('已切到流水线「成片审查」，点「跑这一步」开始审查')
}

// 阶段配图：切到图片提示词 / 分镜阶段（或切集）时解析条目并刷新图库、最近候选与后台出图进度
watch(
  [() => curStage.value?.id, ep],
  () => {
    imgPreview.value = null
    if (isImageStage.value) {
      void loadImageEntries()
      void loadImageGallery()
      void loadRecentCandidates()
      void resumeImgGenTask()
    } else {
      _clearImgGenPoll()
      imgBusy.value = false
    }
  },
)

// 服务端流水线从「在跑」变为「已结束」（含别的页面停止/刷新后轮询发现）：刷新文档与阶段
watch(pipeRunning, (now, before) => {
  if (before && !now && !pipeBusy.value) {
    void loadProject()
    void loadDoc()
    void loadPipeline()
    loadUsageLater()
  }
})

</script>

<template>
  <n-config-provider :theme="naiveTheme" :theme-overrides="naiveOverrides">
  <div class="wb drama-root" :class="{ 'wb-no-rail': screen === 'pipeline' && tab === 'source' }" :data-drama-theme="theme">

      <!-- ---------- 左：分集（原著页内部自带 1324 章目录，收起外层分集栏避免重复占位） ---------- -->
      <aside v-if="!(screen === 'pipeline' && tab === 'source')" class="wb-rail">
        <div class="wb-rail-hd">
          <span>分集</span>
          <button class="wb-add" title="新建分集" @click="openEpModal">+</button>
        </div>
        <div v-for="e in proj?.episodes || []" :key="e" class="wb-ep-node">
          <div class="wb-ep-item" :class="{ on: e === ep, open: isEpMenuOpen(e) }">
            <button
              type="button"
              class="wb-ep-toggle"
              :aria-expanded="isEpMenuOpen(e)"
              :title="isEpMenuOpen(e) ? '收起本集下拉菜单' : '展开本集下拉菜单（本集操作 / 本集阶段）'"
              @click="onEpisodeMenuClick(e)"
            >
              <span class="wb-ep-arrow" :class="{ open: isEpMenuOpen(e) }" aria-hidden="true">▸</span>
              <span class="wb-ep-id">{{ e }}</span>
              <span v-if="e === ep" class="wb-ep-now">当前</span>
            </button>
          </div>

          <!-- 二级下拉：直接挂在该集下面，「本集操作」「本集阶段」两组各自可再折叠 -->
          <div v-if="isEpMenuOpen(e)" class="wb-ep-sub">
            <div class="wb-batch wb-sub-block">
              <button
                type="button"
                class="wb-batch-hd wb-sub-hd"
                :aria-expanded="actionMenuOpen"
                @click="actionMenuOpen = !actionMenuOpen"
              >
                <span class="wb-sub-hd-l">
                  <span class="wb-ep-arrow" :class="{ open: actionMenuOpen }" aria-hidden="true">▸</span>
                  <span>本集操作</span>
                </span>
              </button>
              <div v-show="actionMenuOpen" class="wb-sub-body">
                <n-button
                  size="small"
                  type="primary"
                  secondary
                  block
                  :loading="pipeBusy"
                  :disabled="pipeBusy || pipeRunning || !llmConfigured"
                  :title="llmConfigured ? '按依赖顺序把本集必需阶段一路跑完：已通过的自动跳过，卡在门禁即停' : '未接入模型'"
                  @click="startPipelineWithPreflight({ mode: 'auto' })"
                >
                  一键跑本集
                </n-button>
                <n-button
                  size="tiny"
                  secondary
                  block
                  title="勾选任意分集排队跑，单集失败自动跳过并汇总"
                  @click="batchOpen = true"
                >
                  多集批量排队
                </n-button>
                <n-button
                  size="tiny"
                  quaternary
                  block
                  :disabled="pipeBusy || pipeRunning || !llmConfigured || (proj?.episodes?.length || 0) < 2"
                  :title="(proj?.episodes?.length || 0) < 2 ? '只有 1 集，用「一键跑本集」即可' : '整季连跑：按集顺序自动跑完全部分集的必需阶段，某集卡住即停；已通过的自动跳过（可断点续跑）'"
                  @click="runSeries"
                >
                  整季连跑
                </n-button>
                <n-button
                  size="tiny"
                  quaternary
                  block
                  :loading="pfBusy"
                  :disabled="pipeBusy || pipeRunning || !llmConfigured"
                  title="开跑前检查模型连通、前置依赖与输出上限，并预估步数和耗时（不调正文模型）"
                  @click="startPipelineWithPreflight({ mode: 'auto' }, true)"
                >
                  开跑体检
                </n-button>
                <label
                  class="wb-batch-opt"
                  title="项目「输入/对标/」或「对标/」目录里有字幕/文本素材时会自动先跑对标拆解（无需勾选）；勾选则强制把对标拆解也排入本次运行"
                >
                  <input v-model="includeOptional" type="checkbox" :disabled="pipeBusy || pipeRunning" />
                  含对标拆解
                </label>
              </div>
            </div>

            <StageRail
              v-if="trackStages.length"
              :stages="trackStages"
              :selected-id="stageId"
              :status-meta="STATUS_META"
              :title-of="stageTitle"
              :blockers-of="stageBlockers"
              collapsible
              @select="(id: string) => selectEpisodeStage(e, id)"
            />
          </div>
        </div>
        <div v-if="!proj?.episodes?.length" class="wb-rail-empty">还没有分集</div>

        <div class="wb-rail-ft">
          <button class="wb-link" @click="router.push('/drama')">← 返回工坊</button>
          <button class="wb-link" @click="router.push('/drama?view=overview')">工坊总览</button>
          <!--
            危险操作挪到分集列表底下：它删的就是这一集，放在被删对象旁边才对；
            原先紧挨顶栏的主题切换，两者视觉同级，误点代价完全不对等。
          -->
          <n-button
            v-if="screen === 'pipeline' && tab === 'pipeline'"
            size="tiny"
            quaternary
            type="error"
            class="wb-rail-del"
            title="删除当前这一集（含其文档，进回收站）"
            @click="askDeleteEpisode"
          >
            删本集
          </n-button>
        </div>
      </aside>

      <!-- ---------- 右：主区 ---------- -->
      <div class="wb-main">
        <div v-if="err && !proj" class="wb-err">{{ err }}</div>
        <div v-if="loading" class="wb-empty">载入中…</div>

        <template v-else-if="proj">
          <!-- 顶栏 -->
          <header class="wb-top">
            <div class="wb-top-l">
              <span class="wb-logo" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4 9h16v9.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
                  <path d="M3.6 5.6l16.1-2 .6 3.1-16.4 2z" />
                  <path d="M8.4 4.4l1.5 2.9M12.8 3.9l1.5 2.9M17.2 3.4l1.5 2.9" />
                </svg>
              </span>
              <div class="wb-brand-t">
                <div class="wb-brand-row">
                  <h1>{{ proj.title }}</h1>
                </div>
                <p class="wb-brand-sub">{{ screen === 'start' ? '项目开工台' : screen === 'delivery' ? '文本图片交付台' : `创作工作台 · ${ep}` }}</p>
              </div>
              <span v-if="proj.brief?.aspect_ratio" class="wb-chip">{{ proj.brief.aspect_ratio }}</span>
              <span v-if="proj.brief?.logline" class="wb-log">{{ proj.brief.logline }}</span>
            </div>
            <div class="wb-top-r">
              <!-- 项目下拉只负责「换一个项目」；全部项目总览在工坊首页的「总览」页签 -->
              <select
                class="wb-proj"
                :value="pid"
                :disabled="projSwitching"
                title="切换项目"
                @change="onSwitchProject"
              >
                <option v-for="p in projects" :key="p.id" :value="p.id">{{ p.title }}</option>
              </select>
              <button
                type="button"
                class="wb-style-pick"
                :title="autoStyleTitle"
                @click="styleGuideOpen = true"
              >
                <span class="wb-style-k">导演风格</span>
                <span class="wb-style-v" :class="{ 'wb-style-auto-v': isAutoStyle }">{{ isAutoStyle ? autoDirectorInfo.shortLabel : (proj.brief?.director_style || '按题材自动选择') }}</span>
                <em>风格选择 →</em>
              </button>
              <div class="wb-mode-switch" title="引导档：只给下一步该干什么；专业档：显示技能指纹、注入详情等全部细节">
                <button type="button" :class="{ on: viewMode === 'guide' }" @click="viewMode = 'guide'">引导</button>
                <button type="button" :class="{ on: viewMode === 'pro' }" @click="viewMode = 'pro'">专业</button>
              </div>
              <n-button size="tiny" quaternary title="模型与图片、路由预设、画幅集数、ComfyUI 模板统一设置" @click="openModelSettings">统一设置</n-button>
              <DramaThemeToggle />
            </div>
          </header>

          <!-- 三屏主切换 + 流水线子标签合并为一行（保持 wb-main 严格三行网格），右侧放批量队列入口 -->
          <div class="wb-nav">
            <nav class="wb-screens" aria-label="三屏切换">
              <button type="button" class="wb-screen" :class="{ on: screen === 'start' }" @click="setScreen('start')">开工台</button>
              <button type="button" class="wb-screen" :class="{ on: screen === 'pipeline' }" @click="setScreen('pipeline')">流水线</button>
              <button type="button" class="wb-screen" :class="{ on: screen === 'delivery' }" @click="setScreen('delivery')">交付台</button>
            </nav>
            <nav v-if="screen === 'pipeline'" class="wb-tabs">
              <button
                v-for="t in TABS"
                :key="t.id"
                class="wb-tab"
                :class="{ on: tab === t.id }"
                :title="t.hint"
                @click="setTab(t.id)"
              >
                {{ t.label }}
              </button>
            </nav>
            <div class="wb-nav-r">
              <n-button
                size="tiny"
                :type="batchRunning ? 'warning' : 'default'"
                :secondary="!batchRunning"
                :quaternary="batchRunning"
                title="勾选任意集排队跑，失败自动跳过并汇总"
                @click="batchOpen = true"
              >
                {{ batchRunning ? '● 批量运行中' : '批量队列' }}
              </n-button>
            </div>
          </div>

          <!-- 主体统一放进 wb-main 第 3 行（minmax(0,1fr)），杜绝隐式网格行撑破与裁切 -->
          <div class="wb-body">

          <!-- 开工台：项目级首页 -->
          <div v-if="screen === 'start'" class="wb-scroll-pane">
            <DramaStartScreen
              :pid="pid"
              :refresh-token="screenRefreshToken"
              @open-episode="openFromScreen"
              @go-screen="(sc) => setScreen(sc)"
              @go-source="() => setTab('source')"
            />
          </div>

          <!-- 文本图片交付台 -->
          <div v-else-if="screen === 'delivery'" class="wb-scroll-pane">
            <DramaDeliveryScreen
              :pid="pid"
              :ep="ep"
              :refresh-token="screenRefreshToken"
              @go-images="() => setTab('images')"
              @open-episode="(e: string) => openFromScreen(e)"
            />
          </div>

          <!-- 流水线屏：保留原有标签体系 -->
          <template v-else>
          <!-- ---------- 流水线（动手） ---------- -->
          <!--
            三段式，与草图一致：
              左栏  分集 + 本集阶段（竖排，一眼看完八步）
              中栏  阶段头 · 编排按钮 · 步骤流水 · 文档（生成时换成流式正文）
              右栏  外部 API · 这一步注入
          -->
          <div v-if="tab === 'pipeline'" class="wb-pipe-tab">
          <div class="wb-alerts">
          <!-- 原著进度提示：导入过原著才有；按计划集数 × 单集时长给出建议拆解章数 -->
          <div v-if="sourceBanner" class="wb-srcban" :class="sourceBanner.kind">
            <div class="wb-srcban-t">{{ sourceBanner.title }}</div>
            <div class="wb-srcban-d">{{ sourceBanner.detail }}</div>
            <button v-if="sourceBanner.go" type="button" class="wb-srcban-go" @click="setTab('source')">
              {{ proj?.source?.done ? '继续拆解 ›' : '去原著拆解 ›' }}
            </button>
          </div>

          <!-- 引导档：下一步行动卡（NextActionCard 子组件） -->
          <NextActionCard
            v-if="viewMode === 'guide' && !pipeBlock"
            :kind="nextAction.kind"
            :title="nextAction.title"
            :desc="nextAction.desc"
            :primary-label="nextAction.primaryLabel"
            :secondary-label="nextAction.secondaryLabel"
            :primary-disabled="nextAction.primaryDisabled || (nextAction.kind !== 'running' && (pipeBusy || pipeRunning))"
            :secondary-disabled="pipeBusy || pipeRunning"
            @primary="nextAction.primary && nextAction.primary()"
            @secondary="nextAction.secondary && nextAction.secondary()"
          />

          <!-- 影响传播提示：上游改动需重跑（可一键刷新）；手改稿只提示并支持一键确认门禁 -->
          <div v-if="staleInfo && staleInfo.count > 0" class="wb-stalebar">
            <div class="wb-stalebar-t">
              <b>{{ staleInfo.count }} 个已通过阶段建议重跑</b>
              <span
                v-for="it in staleInfo.items.slice(0, 4)"
                :key="it.stage"
                class="wb-stalebar-tag"
                :title="it.reasons.join('；')"
              >{{ it.name }}{{ it.upstream_changed ? '（上游改动）' : '（手改过）' }}</span>
              <span v-if="staleInfo.items.length > 4" class="wb-img-tip">等 {{ staleInfo.items.length }} 个</span>
            </div>
            <div class="wb-stalebar-act">
              <n-button
                v-if="upstreamStaleIds.length"
                size="tiny"
                type="warning"
                secondary
                :disabled="pipeBusy || pipeRunning"
                @click="rerunUpstreamStale"
              >
                重跑受上游影响的 {{ upstreamStaleIds.length }} 步
              </n-button>
              <n-button
                v-if="ownModifiedItems.length"
                size="tiny"
                quaternary
                :disabled="pipeBusy"
                title="不重新生成，只对这些手改过的阶段重跑门禁，通过即确认新版"
                @click="confirmOwnModifiedGate"
              >
                手改稿只跑门禁确认
              </n-button>
            </div>
          </div>

          <div v-if="batchRunning && !batchOpen" class="wb-batch-live">
            <span>批量队列运行中：当前 {{ batchCurEp || '…' }}<template v-if="batchState.totalCount">（已出结果 {{ batchState.doneCount }}/{{ batchState.totalCount }} 集）</template></span>
            <n-button size="tiny" type="primary" secondary @click="batchOpen = true">查看进度 / 停止</n-button>
          </div>
          </div>

          <div class="wb-pipe">
            <div class="wb-center">
              <!-- 当前阶段卡：阶段身份 + 本步操作 + 额外指令收进一张紧凑卡片 -->
              <div class="wb-stagebar">
                <div class="wb-stagebar-top">
                  <div class="wb-shd-l">
                    <b class="wb-shd-title">{{ curStage?.name || '—' }}</b>
                    <code v-if="curStage?.status" class="wb-shd-st" :class="curStage.status">
                      {{ STATUS_META[curStage.status]?.label || curStage.status }}
                    </code>
                    <span v-if="curStage" class="wb-shd-doc">{{ curStage.doc }}<template v-if="curStage?.chars"> · {{ curStage.chars }} 字</template></span>
                  </div>
                  <div class="wb-orch-act">
                    <n-button
                      size="small"
                      type="primary"
                      :disabled="pipeBusy || pipeRunning || batchStreamActive || !llmConfigured || !curStage?.can_run"
                      :title="!llmConfigured ? '未接入模型' : (curStage?.can_run ? '只跑当前选中的这一步，跑完停下' : curStage?.block_reason || '这一阶段还锁着')"
                      @click="runPipeline({ mode: 'step', stage: curStage?.id })"
                    >
                      跑这一步
                    </n-button>
                    <n-button
                      v-if="pipeBusy || pipeRunning || batchStreamActive"
                      size="small"
                      type="error"
                      @click="stopPipelineRun"
                    >
                      停止生成
                    </n-button>
                    <span v-if="pipeRunning && !pipeBusy" class="wb-orch-busy">
                      服务端在跑<template v-if="serverRunningStageName">：{{ serverRunningStageName }}</template>
                    </span>
                  </div>
                </div>
                <div class="wb-stagebar-sub">
                  <div class="wb-shd-r">
                    <span
                      v-if="viewMode === 'pro' && stageSkillStat"
                      class="wb-shd-rate"
                      :title="`本阶段按技能版本统计的门禁通过率；指纹 ${stageSkillStat.skill_digest} 换版后会变`"
                    >
                      技能 {{ stageSkillStat.skill_digest.slice(0, 6) }}
                      · 通过 {{ stageSkillStat.passed }}/{{ stageSkillStat.attempts }}
                    </span>
                    <span v-if="viewMode === 'pro' && inject?.skill" class="wb-shd-skill" title="本步注入的技能">{{ inject.skill }}</span>
                  </div>
                  <div class="wb-orch-opt">
                    <span class="wb-orch-opt-k">额外指令</span>
                    <input
                      v-model="instruction"
                      class="wb-instr"
                      :disabled="pipeBusy || pipeRunning"
                      placeholder="可留空；作用于「跑这一步」与「一键跑本集」"
                    />
                  </div>
                </div>
              </div>
              <el-dialog v-model="rendersOpen" title="成片预览与下载" width="min(720px, 94vw)" top="6vh"
                  append-to-body destroy-on-close @close="rendersOpen = false">
                  <div class="drama-root" :data-drama-theme="theme">
                    <div role="status">{{ checkingRenderAccess ? '正在核对成片权限…' : accessLabel[renderAccess] }}
                      <el-button link type="primary" :disabled="checkingRenderAccess" @click="openRenders">刷新权限</el-button>
                    </div>
                    <EpisodeRenders v-if="rendersOpen && ep && pid && canOpen(renderAccess)" :key="`${pid}:${ep}`" :writable="!checkingRenderAccess && canCreate(renderAccess)"
                      :spec="proj.brief?.aspect_ratio || ''" :duration-seconds="proj.brief?.target_seconds || 0"
                      :project-id="pid" :episode="ep" :read-catalog="readRenderCatalog" />
                  </div>
                </el-dialog>

              <!-- 依赖之外被拦住（原著分析要求先拆解 / 写剧本缺本集区间提取）：把原因和一键去处摆出来 -->
              <div v-if="!pipeBusy && curStage?.block_reason" class="wb-steps">
                <!-- block_reason 是3–5 句长文：截断到两行防撑爆，全文收进 title -->
                <span class="wb-pstep note warn" :title="curStage.block_reason">
                  {{ curStage.block_reason }}
                  <button
                    v-if="curStage.id === 'write' && (curEpMapItem?.missing || []).length && curEpMapItem?.start != null"
                    type="button"
                    class="wb-pstep-link"
                    style="border:0;background:transparent;cursor:pointer;padding:0"
                    :disabled="exEpBusy"
                    @click="extractEpForWrite"
                  >{{ exEpBusy ? '拆解中…' : '一键拆解本集所需章节 →' }}</button>
                  <a
                    v-if="/拆解/.test(curStage.block_reason)"
                    class="wb-pstep-link"
                    @click="setTab('source')"
                  >去「原著」页拆解 →</a>
                </span>
              </div>

              <!-- 门禁卡点：GateCard 子组件 -->
              <GateCard
                v-if="pipeBlock && !editing"
                :block="pipeBlock"
                :fix-busy="fixBusy"
                :pipe-busy="pipeBusy"
                @fix-ai="fixBlockedStage"
                @fix-cloud="askCloudGateFix"
                @edit-self="editing = true"
              />

              <!-- 步骤流水：本次运行的每一步结果 + 门禁 / 卡点提示 -->
              <div
                v-if="pipeLive.length || pipeSkips.length || pipeCur || (pipeNotice && !(pipeBlock && pipeNotice.kind === 'warn'))"
                class="wb-steps"
              >
                <span v-for="s in pipeLive" :key="s.stage" class="wb-pstep" :class="s.gate_ok ? 'ok' : 'bad'">
                  {{ s.name || s.stage }} · {{ s.gate_ok ? '过' : '没过' }} · {{ fmtLen(s.chars) }}
                </span>
                <span v-if="pipeSkips.length" class="wb-pstep skip">
                  跳过 {{ pipeSkips.join('、') }}
                </span>
                <span v-if="pipeCur" class="wb-pstep cur">
                  {{ pipeCur.name }} 生成中 · {{ pipeCur.index }}/{{ pipeCur.total }} ·
                  <template v-if="!streamText.length && pipeThinkingChars > 0">模型思考中（已思考 {{ pipeThinkingChars }} 字）</template>
                  <template v-else>{{ streamText.length }} 字</template>
                </span>
                <span v-if="pipeNotice" class="wb-pstep note" :class="pipeNotice.kind">{{ pipeNotice.text }}</span>
              </div>

              <!-- 第二批：云端强模型升级确认卡（默认询问后再切，确认才发请求） -->
              <div v-if="pipeUpgrade" class="wb-cloud-card">
                <div class="wb-cloud-hd">
                  <b>{{ pipeUpgrade.kind === 'fix' ? '云端强模型修复建议' : '云端强模型升级建议' }}</b>
                  <span class="wb-cloud-tag">{{ pipeUpgrade.signal_label }}</span>
                  <button type="button" class="wb-cloud-x" title="暂不切换" @click="pipeUpgrade = null">×</button>
                </div>
                <p class="wb-cloud-reason">{{ pipeUpgrade.reason }}</p>
                <p v-if="pipeUpgrade.cloud_error || pipeUpgrade.cloud_failed" class="wb-cloud-err">
                  上次云端尝试未成功：{{ pipeUpgrade.cloud_error || pipeUpgrade.cloud_failed }}
                </p>
                <div class="wb-cloud-meta">
                  <span>当前模型：{{ pipeUpgrade.local_model || '默认' }}</span>
                  <span>→ 云端模型：<b>{{ pipeUpgrade.model || '未配置' }}</b></span>
                  <span>预计输入 ≈ {{ fmtLen(pipeUpgrade.est_input_tokens) }} tok</span>
                  <span>预计输出 ≤ {{ fmtLen(pipeUpgrade.est_output_tokens) }} tok</span>
                  <span v-if="pipeUpgrade.max_tokens">上限 {{ pipeUpgrade.max_tokens }} tok</span>
                </div>
                <p class="wb-cloud-cost">
                  {{ pipeUpgrade.cost_note || '云端按实际 token 计费；只重跑当前这一步，仍须过同一套门禁。' }}
                  <em v-if="pipeUpgrade.allow_enabled">
                    {{ pipeUpgrade.mode === 'auto' ? '（当前已设「自动切换」，本次手动触发同样只跑当前步）' : '（已开启云端增强；确认后仅重跑当前这一步）' }}
                  </em>
                  <em v-else>（总开关尚未开启：点确认会先弹费用提示，开启后只跑这一步）</em>
                </p>
                <div v-if="!pipeUpgrade.privacy_ok" class="wb-cloud-privacy">
                  已按「原著原文不出本机」拦截：{{ pipeUpgrade.privacy_reason }}
                  <code v-if="pipeUpgrade.privacy_snippet">「{{ pipeUpgrade.privacy_snippet }}」</code>
                  <span>请改用本地模型并精简指令中的原文引用，云端不会收到这段内容。</span>
                </div>
                <div class="wb-cloud-act">
                  <n-button
                    size="small"
                    type="warning"
                    :loading="cloudActionBusy"
                    :disabled="!pipeUpgrade.privacy_ok || pipeBusy || fixBusy"
                    @click="confirmCloudUpgrade"
                  >
                    {{ pipeUpgrade.allow_enabled ? (pipeUpgrade.kind === 'fix' ? '确认用云端修复本步' : '确认切云端强模型重跑本步') : '开启云端增强并只跑本步' }}
                  </n-button>
                  <n-button size="small" quaternary :disabled="cloudActionBusy" @click="pipeUpgrade = null">暂不切换</n-button>
                </div>
              </div>

              <!-- 第二批：云端产出回退横幅（回退到云端覆盖前的本地版本快照） -->
              <div v-if="cloudLastResult" class="wb-cloud-bar">
                <span>
                  最近云端产出：「{{ cloudLastResult.stageName }}」· {{ cloudLastResult.model || '云端强模型' }}（与本地同一套门禁）
                </span>
                <n-button
                  v-if="cloudLastResult.rollbackId"
                  size="tiny"
                  type="warning"
                  secondary
                  :loading="cloudRollbackBusy"
                  @click="rollbackCloudVersion"
                >
                  一键回退本地版本
                </n-button>
                <button type="button" class="wb-cloud-x" title="收起提示" @click="cloudLastResult = null">×</button>
              </div>

              <!-- 第二批：技能换版 / 参考图变更只读提醒（不进自动重跑） -->
              <div v-if="curStage && (curStage.skill_stale || curStage.image_changed)" class="wb-remind-bar">
                <div v-if="curStage.skill_stale" class="wb-remind-row">
                  <span class="wb-remind-tag">技能已换版</span>
                  <span class="wb-remind-txt">
                    本步技能包在上次通过后更新过（{{ (curStage.skill_stale_reasons || []).join('；') || 'SKILL 指纹变化' }}）。只提醒，不自动标脏、不自动重跑。
                  </span>
                  <n-button size="tiny" quaternary :disabled="pipeBusy || !curStage.can_run" @click="rerunCurrentLocal">
                    本地重跑本步
                  </n-button>
                </div>
                <div v-if="curStage.image_changed" class="wb-remind-row">
                  <span class="wb-remind-tag">参考图已变更</span>
                  <span class="wb-remind-txt">本步绑定的参考底图/首帧在通过后改过，建议核对角色一致性后再决定是否重跑（不会自动触发重跑）。</span>
                </div>
              </div>

              <!-- 文档区：DocPane 子组件承载状态头，编辑器/流式正文/门禁单经插槽保留原绑定 -->
              <DocPane
                :title="curStage?.name || '文档'"
                :live-stage="!!liveStage"
                :live-link-name="pipeCur && !liveStage ? pipeCur.name : ''"
                :doc-loading="docLoading"
                :has-text="!!docText"
                :stream-chars="streamText.length"
                @follow-live="followLiveStage"
              >
                <template #actions>
                  <n-button v-if="!editing" size="tiny" quaternary :disabled="!docText || !!liveStage || pipeBusy" @click="editing = true">编辑</n-button>
                  <template v-else>
                    <n-button size="tiny" quaternary :disabled="pipeBusy" @click="editing = false">取消</n-button>
                    <n-button size="tiny" type="primary" :loading="saving" @click="save">保存</n-button>
                  </template>
                  <label v-if="curStage?.id === 'video-prompts'" style="display:inline-flex;align-items:center;gap:4px;margin-right:4px" title="写入项目配置 short-drama.json：生成/重跑视频提示词时自动注入对应模型卡的专属格式与时长约束">
                    <span style="font-size:12px;color:var(--wb-t2)">目标模型</span>
                    <select :value="curTargetVideoModel" class="wb-proj" style="width:auto;font-size:12px;padding:2px 6px" :disabled="pipeBusy || tvmBusy" @change="onTvmChange">
                      <option v-for="o in TVM_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option>
                    </select>
                  </label>
                  <n-button v-if="curStage?.id === 'video-prompts'" size="tiny" quaternary type="primary" title="配乐已改为全剧统一方案（《配乐方案.md》），点这里去「音乐」页查看 / 生成 / 复制 / 导出" @click="setTab('music')">全剧音乐 {{ musicStatus?.count || 0 }} 首 →</n-button>
                  <n-button size="tiny" quaternary :disabled="pipeBusy || !curStage?.can_run" title="只重算门禁，不调模型" @click="runGate">只跑门禁</n-button>
                  <n-button v-if="docText" size="tiny" quaternary title="历史版本（每次覆盖前自动快照）——可对比当前、回滚旧版" @click="openHistory">历史</n-button>
                  <n-button size="tiny" quaternary type="warning" :disabled="pipeBusy || !curStage?.can_run" title="用云端强模型只重跑当前这一步（先出确认卡）" @click="askManualCloudRerun">云端重跑</n-button>
                  <n-button v-if="!editing && docText && !liveStage" size="tiny" quaternary type="error" :disabled="pipeBusy" @click="askDeleteDoc">删除</n-button>
                </template>

                <div v-if="liveStage" class="wb-stream">
                  <div
                    ref="streamBodyRef"
                    class="wb-stream-b wb-md"
                    @scroll.passive="onStreamScroll"
                    v-html="streamText ? streamHtml : '<p>等模型吐第一个字…</p>'"
                  ></div>
                  <button
                    v-if="!streamFollow"
                    type="button"
                    class="wb-stream-pin"
                    title="自动跟随已暂停，点这里回到底部看最新输出"
                    @click="pinStreamLatest"
                  >
                    回到最新 ↓
                  </button>
                </div>
                <textarea
                  v-else-if="editing"
                  v-model="docText"
                  class="wb-editor"
                  spellcheck="false"
                  placeholder="在这里写这一阶段的产出…"
                />
                <div
                  v-else-if="docText"
                  ref="docRef"
                  class="wb-md"
                  v-html="docHtml"
                  @click="onPromptDocClick"
                />
                <div v-else class="wb-blank">
                  <span class="wb-blank-mark" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M6 3h8l4 4v14H6z" />
                      <path d="M14 3v4h4" />
                      <path d="M9 12h6M9 16h4" />
                    </svg>
                  </span>
                  <h3 class="wb-blank-t">{{ curStage?.name || '这一阶段' }} · 还没有内容</h3>
                  <p class="wb-blank-s">
                    <template v-if="canRun">点「跑这一步」让 AI 生成一版，或者自己直接动手写。</template>
                    <template v-else>这一步要等上游阶段通过才能开始。</template>
                  </p>
                  <!-- 被拦住时把「卡在哪、点哪能去」摆出来，别只说不能跑 -->
                  <div v-if="!canRun && depList.length" class="wb-blank-deps">
                    <span class="wb-blank-deps-k">等待上游</span>
                    <button
                      v-for="d in depList"
                      :key="d.id"
                      type="button"
                      class="wb-blank-dep"
                      :title="`点开「${d.name}」看卡在哪一步`"
                      @click="onStageClick(d.id)"
                    >
                      {{ d.name }}
                      <em :class="d.cls">{{ d.label }}</em>
                    </button>
                  </div>
                  <div class="wb-blank-act">
                    <n-button
                      size="small"
                      type="primary"
                      :disabled="!canRun || pipeBusy"
                      @click="runPipeline({ mode: 'step', stage: curStage?.id })"
                    >
                      跑这一步
                    </n-button>
                    <n-button size="small" quaternary :disabled="pipeBusy" @click="editing = true">自己写</n-button>
                  </div>
                </div>

                <!-- 门禁结果 -->
                <div v-if="gateResult" class="wb-gate" :class="gateResult.ok ? 'ok' : 'bad'">
                  <div class="wb-gate-hd">
                    <b>门禁 {{ gateResult.ok ? '通过' : '未通过' }}</b>
                    <span v-if="gateResult.blockers.length" class="wb-gate-cnt">
                      {{ gateResult.blockers.length }} 个必须改
                    </span>
                    <span v-if="gateResult.advises.length" class="wb-gate-cnt soft">
                      {{ gateResult.advises.length }} 个建议
                    </span>
                  </div>

                  <!-- 必须改：结构化问题单（编号 / 定位 / 怎么改） -->
                  <ul v-if="gateResult.blockers.length" class="wb-iss">
                    <li v-for="(it, i) in gateResult.blockers" :key="it.id + '|' + it.ref + '|' + i">
                      <div class="wb-iss-hd">
                        <code class="wb-iss-id">{{ it.id }}</code>
                        <span v-if="it.ref" class="wb-iss-ref">{{ it.ref }}</span>
                        <span v-else-if="it.doc && it.doc !== '（整集）'" class="wb-iss-ref">{{ it.doc }}</span>
                      </div>
                      <div class="wb-iss-msg">{{ it.message }}</div>
                      <div v-if="it.fix" class="wb-iss-fix">改法：{{ it.fix }}</div>
                    </li>
                  </ul>
                  <!-- 老项目的 meta 里没有 issues 字段，退回纯文本，别让面板空着 -->
                  <ul v-else-if="gateResult.errors.length" class="wb-gate-plain">
                    <li v-for="(e, i) in gateResult.errors" :key="i">{{ e }}</li>
                  </ul>

                  <!-- 建议改：不拦门禁，但值得看一眼 -->
                  <ul v-if="gateResult.advises.length" class="wb-iss soft">
                    <li v-for="(it, i) in gateResult.advises" :key="'a' + it.id + '|' + i">
                      <div class="wb-iss-hd">
                        <code class="wb-iss-id">{{ it.id }}</code>
                        <span v-if="it.ref" class="wb-iss-ref">{{ it.ref }}</span>
                      </div>
                      <div class="wb-iss-msg">{{ it.message }}</div>
                      <div v-if="it.fix" class="wb-iss-fix">改法：{{ it.fix }}</div>
                    </li>
                  </ul>
                  <ul v-else-if="gateResult.warnings.length" class="wb-gate-plain">
                    <li v-for="(w, i) in gateResult.warnings" :key="'w' + i">⚠ {{ w }}</li>
                  </ul>

                  <p v-if="gateResult.missing.length" class="wb-gate-miss">
                    还没写 {{ gateResult.missing.join('、') }}，与它们相关的跨文档规则这次没核对。
                  </p>
                  <p v-if="gateResult.others.length" class="wb-gate-miss">
                    其它文档还有 {{ gateResult.others.length }} 个问题，本阶段先改完再看。
                  </p>
                </div>
              </DocPane>

              <!-- ---------- 全剧配乐速览：只在 视频提示词 阶段附带展示，全剧共用一份 ---------- -->
              <div v-if="curStage?.id === 'video-prompts' && curTargetVideoModel === 'minimax-h3'" class="wb-h3-banner">
                <b>MiniMax H3 模式已开启</b>：重跑「视频提示词」时自动按官方 H3 模型卡书写（全参考 Ref2VA 六段 / 首帧三段、固定说话人编号 + <code>&lt;d&gt;</code> 中文台词、英文动作描写、<code>lips remain closed</code> 防串口型，参考图 ≤9 张、单段 4–15s）。
                注意：超 15s 的分镜会在门禁里给出 H3 拆镜提醒；首帧硬锁与多参考图模式互斥规则见模型卡。切换后需点「重跑本步 / 云端重跑」才会改写已有《视频提示词.md》。
              </div>
              <section v-if="curStage?.id === 'video-prompts'" class="wb-img wb-music">
                <div class="wb-img-hd">
                  <b>全剧配乐速览（全剧共用）</b>
                  <span class="wb-img-tip">配乐统一在《配乐方案.md》维护，不再随每集视频提示词重复生成；复制给 Suno/Udio 用</span>
                  <span v-if="musicStatus" class="wb-img-model" :class="{ ok: musicStatus.count > 0 && musicStatus.exists }">
                    {{ musicStatus.exists ? `${musicStatus.count} 首已就绪` : '未建全剧方案' }}
                  </span>
                </div>
                <template v-if="musicStatus && musicStatus.count > 0">
                  <div class="wb-music-filter">
                    <button
                      type="button"
                      class="wb-music-chip"
                      :class="{ on: !musicFilter }"
                      @click="musicFilter = ''"
                    >全部 {{ musicStatus.count }}</button>
                    <button
                      v-for="k in musicStatus.kinds"
                      :key="k"
                      type="button"
                      class="wb-music-chip"
                      :class="{ on: musicFilter === k }"
                      :title="`${k}：${musicStatus.by_kind[k] || 0} 首`"
                      @click="musicFilter = musicFilter === k ? '' : k"
                    >
                      {{ k }} {{ musicStatus.by_kind[k] || 0 }}
                    </button>
                    <button
                      type="button"
                      class="wb-btn wb-music-refill"
                      @click="setTab('music')"
                    >
                      去「音乐」页生成 / 管理 →
                    </button>
                  </div>
                  <div class="wb-music-list">
                    <div v-for="m in musicEntries.slice(0, 8)" :key="m.id + (m.source_ep || '')" class="wb-music-item">
                      <div class="wb-music-hd">
                        <b>{{ m.label }}</b>
                        <span class="wb-music-kind">{{ musicKindOf(m) }}</span>
                        <div class="wb-music-btns">
                          <button class="wb-btn" type="button" @click="copyMusicBlock(m)">复制整条</button>
                          <button class="wb-btn primary" type="button" :disabled="!m.prompt" @click="copyMusicPrompt(m)">
                            复制配乐提示词
                          </button>
                        </div>
                      </div>
                      <div class="wb-music-meta">
                        <span v-if="m.usage || m.range">时机：{{ m.usage || m.range }}</span>
                        <span v-if="m.mood">情绪/乐器：{{ m.mood }}</span>
                        <span v-if="m.forbid">禁用：{{ m.forbid }}</span>
                      </div>
                      <pre class="wb-music-prompt">{{ m.prompt || '（这一条还没写可复制提示词）' }}</pre>
                      <div v-if="musicWarnById[m.id]?.length" class="wb-music-warn">
                        <p v-for="(w, i) in musicWarnById[m.id]" :key="i">提示：{{ w }}</p>
                      </div>
                    </div>
                  </div>
                  <div v-if="musicEntries.length > 8" class="wb-img-tip" style="margin-top:6px">
                    共 {{ musicEntries.length }} 首，去「音乐」页查看全部 →
                  </div>
                  <div v-if="!musicEntries.length" class="wb-img-empty">当前筛选类型下还没有条目。</div>
                </template>
                <div v-else class="wb-img-empty">
                  还没有全剧配乐方案。点这里去「音乐」页一键为整部剧生成统一的《配乐方案.md》（所有集共用，不再随视频提示词重写）：
                  <button type="button" class="wb-btn primary" style="margin-left:8px" @click="setTab('music')">打开全剧音乐 →</button>
                </div>
              </section>

              <!-- ---------- 阶段配图：只在 图片提示词 / 分镜 阶段出现 ---------- -->
              <section v-if="isImageStage" class="wb-img">
                <div class="wb-img-hd">
                  <b>阶段配图</b>
                  <span class="wb-img-tip">可选 1 / 2 / 3 张候选对比 → 满意点选后「确认保存」；不合适点「重新生成」</span>
                  <span class="wb-img-model" :class="{ ok: !!llmCfg?.image_configured }">
                    {{ llmCfg?.image_model ? `图片模型 ${llmCfg.image_model}` : '未配置图片模型' }}
                  </span>
                  <button class="wb-btn" type="button" :disabled="quickImgProbeBusy" @click="quickImageProbe">
                    {{ quickImgProbeBusy ? '自检中…' : '图片渠道自检' }}
                  </button>
                </div>
                <div v-if="!llmCfg?.image_configured" class="wb-img-empty">
                  还没配置图片模型：到右栏「模型接入」点「阶段模型与图片」填写图片模型名
                  （模型网关里要启用并给令牌授权该图片模型）。
                </div>
                <template v-else>
                  <div class="wb-img-bar">
                    <select
                      v-if="imgEntries.length"
                      v-model="imgEntryKey"
                      class="wb-proj wb-img-entry"
                      title="从当前文档条目选择提示词"
                      @change="onImgEntryChange"
                    >
                      <option v-for="e in imgEntries" :key="e.key" :value="e.key">{{ e.label }}</option>
                    </select>
                    <span v-else class="wb-img-tip">
                      当前文档还没解析到条目（图片提示词需「## IMG-… · 名称」+「### 可复制提示词」；分镜需「## SHOT-… · 名称」+「### 首帧提示词」）
                    </span>
                    <button
                      class="wb-btn"
                      type="button"
                      :disabled="imgBusy"
                      title="按文档最新内容重新解析条目"
                      @click="loadImageEntries"
                    >
                      刷新条目
                    </button>
                  </div>
                  <!-- 当前条目的参考图绑定情况：已确认或手工指定的图会随导出包带走 -->
                  <div v-if="curImgEntry" class="wb-img-boundbar">
                    <template v-if="curImgEntry.bound">
                      <img :src="imgUrl(curImgEntry.bound.rel)" alt="已绑定参考图" />
                      <div>
                        <b>已绑定参考图</b>
                        <p>{{ curImgEntry.bound.rel.split('/').pop() }} · 导出时会一并打进提示词包</p>
                      </div>
                      <button
                        class="wb-btn"
                        type="button"
                        :disabled="bindImgBusy"
                        @click="doBindPreviewImage('', imgEntryKey)"
                      >
                        解绑
                      </button>
                    </template>
                    <span v-else class="wb-img-tip">
                      本条还没绑定参考图：「确认保存」的图会自动绑定；也可在下方图库大图里手动指定。
                    </span>
                  </div>
                  <textarea
                    v-model="imgPrompt"
                    class="wb-img-prompt"
                    rows="3"
                    spellcheck="false"
                    placeholder="选中条目会自动填入提示词，也可以直接改…"
                  />
                  <div class="wb-img-enh">
                    <label>
                      Seed
                      <input v-model="imgSeed" class="wb-proj wb-img-seed" placeholder="留空随机" />
                    </label>
                    <label class="wb-img-reflab">
                      添加参考图（可多选，最多 4 张）
                      <select v-model="imgRefAddSel" class="wb-proj" :disabled="imgBusy" @change="onImgRefAddChange">
                        <option value="">不垫图（文生图）／从图库选择添加…</option>
                        <option
                          v-for="im in imgGallery.filter((g) => !imgRefItems.some((x) => x.rel === g.rel))"
                          :key="im.rel"
                          :value="im.rel"
                        >
                          {{ im.entry_id || im.rel.split('/').pop() }}{{ im.ep ? ' · ' + im.ep : '' }}{{ im.saved_at ? ' · ' + im.saved_at.slice(5, 16) : '' }}
                        </option>
                      </select>
                    </label>
                    <button
                      v-if="curEntryBoundRel && !imgRefItems.some((x) => x.rel === curEntryBoundRel) && imgRefItems.length < 4"
                      type="button"
                      class="wb-btn"
                      title="把本条已绑定的参考图加入参考图列表"
                      @click="addImgRef(curEntryBoundRel, '首帧')"
                    >
                      + 本条已绑图
                    </button>
                  </div>
                  <div v-if="imgRefItems.length" class="wb-img-refs">
                    <div v-for="(x, i) in imgRefItems" :key="x.rel" class="wb-img-ref-chip">
                      <img :src="imgUrl(x.rel)" :alt="`参考图 ${i + 1}`" />
                      <div class="wb-img-ref-meta">
                        <b>图{{ i + 1 }}</b>
                        <select v-model="x.role" class="wb-proj" :disabled="imgBusy" title="告诉模型这张图负责锁什么">
                          <option v-for="r in IMG_REF_ROLES" :key="r" :value="r">{{ r }}</option>
                        </select>
                        <span class="wb-img-tip">{{ x.rel.split('/').pop() }}</span>
                      </div>
                      <button type="button" class="wb-btn wb-img-ref-del" :disabled="imgBusy" title="移除这张参考图" @click="imgRefItems.splice(i, 1)">×</button>
                    </div>
                    <span class="wb-img-tip">
                      走 /images/edits 垫图改图：图1 默认底图，其余可标角色/场景/道具一起锁；若上游只支持单底图会自动退回图1，若当前图片模型仅支持纯文生图会明确提示（不悄悄丢参考图）。
                    </span>
                  </div>
                  <div class="wb-img-act">
                    <label class="wb-img-tip" style="display:inline-flex;align-items:center;gap:6px">
                      出图张数
                      <select v-model.number="imgCount" class="wb-proj" :disabled="imgBusy" style="width:auto">
                        <option :value="1">1 张（快/省）</option>
                        <option :value="2">2 张</option>
                        <option :value="3">3 张候选</option>
                      </select>
                    </label>
                    <n-button
                      size="small"
                      type="primary"
                      :loading="imgBusy"
                      :disabled="imgBusy"
                      @click="doGenerateImages"
                    >
                      {{ imgGen ? (imgBusy ? '重新生成中…' : `重新生成 ${imgCount} 张`) : (imgBusy ? '生成中…' : `生成 ${imgCount} 张${imgCount > 1 ? '对比' : ''}`) }}
                    </n-button>
                    <span v-if="imgBusy" class="wb-img-tip">后端正在生成（{{ imgCount }} 张，已等待 {{ imgGenElapsed }} 秒），完成后自动显示在这里，可先操作其他内容…</span>
                    <span v-else-if="imgGen" class="wb-img-tip">
                      共 {{ imgGen.candidates.filter((c) => c.ok).length }} 张可用 · 点选一张后点它右下角的「确认保存」
                    </span>
                  </div>
                  <div v-if="imgGenError && !imgBusy" class="wb-img-errbar">
                    <div class="wb-img-errbar-txt">
                      <b>本次出图未完成：</b>{{ imgGenError }}
                    </div>
                    <button class="wb-btn" type="button" :disabled="imgBusy" @click="doGenerateImages">重试</button>
                  </div>
                  <div v-if="imgBusy && !imgGen" class="wb-img-pending">
                    <n-spin size="small" />
                    <span>图片正在后台绘制中，你可以刷新页面或切到其他阶段，回来后进度会自动接上。</span>
                  </div>
                  <div v-if="imgGen" class="wb-img-cands" :style="{ gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, imgGen.candidates.length))}, minmax(0, 1fr))` }">
                    <div
                      v-for="c in imgGen.candidates"
                      :key="c.index"
                      class="wb-img-cand"
                      :class="{ sel: imgSel === c.index, fail: !c.ok }"
                      @click="c.ok ? (imgSel = c.index) : undefined"
                    >
                      <img
                        v-if="c.ok && c.rel"
                        :src="imgUrl(c.rel)"
                        :alt="`候选 ${c.index + 1}`"
                        loading="lazy"
                      />
                      <div v-else class="wb-img-fail">
                        候选 {{ c.index + 1 }} 失败
                        <small>{{ c.error || '接口没有返回图片' }}</small>
                      </div>
                      <div class="wb-img-cand-ft">
                        <span>候选 {{ c.index + 1 }}{{ imgSel === c.index ? ' · 已选' : '' }}</span>
                        <n-button
                          v-if="c.ok"
                          size="tiny"
                          type="primary"
                          :loading="imgSavingIdx === c.index"
                          :disabled="!!imgSaved[`${imgGen.gen_id}:${c.index}`]"
                          @click.stop="confirmImage(c.index)"
                        >
                          {{ imgSaved[`${imgGen.gen_id}:${c.index}`] ? '已保存' : '确认保存' }}
                        </n-button>
                      </div>
                    </div>
                  </div>
                </template>

                <div class="wb-img-gal-hd">
                  <b>最近候选批次</b>
                  <span class="wb-img-tip">未确认保存的候选图也会留在这里（含上次出图、刷新页面找回的图），点一批载入上方对比</span>
                  <button
                    class="wb-btn"
                    type="button"
                    :disabled="recentCandsLoading"
                    @click="loadRecentCandidates"
                  >
                    {{ recentCandsLoading ? '刷新中…' : '刷新最近候选' }}
                  </button>
                </div>
                <div v-if="recentCands.length" class="wb-img-recent">
                  <button
                    v-for="b in recentCands"
                    :key="b.gen_id"
                    type="button"
                    class="wb-img-recent-item"
                    :class="{ active: imgGen?.gen_id === b.gen_id }"
                    :disabled="imgBusy"
                    :title="b.prompt"
                    @click="openRecentBatch(b)"
                  >
                    <div class="wb-img-recent-thumbs">
                      <img
                        v-for="c in b.candidates.filter((x) => x.ok).slice(0, 3)"
                        :key="c.index"
                        :src="imgUrl(c.rel)"
                        :alt="`候选 ${c.index + 1}`"
                        loading="lazy"
                      />
                      <span v-if="!b.ok_count" class="wb-img-tip">全部失败</span>
                    </div>
                    <div class="wb-img-recent-meta">
                      <b>{{ (b.created_at || b.gen_id).slice(5, 16) }} · {{ b.entry_id || '自由提示词' }}</b>
                      <span>
                        {{ b.ok_count }}/{{ b.candidates.length }} 张可用
                        <template v-if="b.saved_indexes.length"> · 已保存 {{ b.saved_indexes.length }} 张</template>
                      </span>
                    </div>
                  </button>
                </div>
                <div v-else class="wb-img-empty" style="margin-bottom:10px">还没有生成过候选图。</div>

                <div class="wb-img-gal-hd">
                  <b>本集已保存图片</b>
                  <span class="wb-img-tip">{{ imgGallery.length }} 张 · 剧集/{{ ep }}/制作成果/images</span>
                  <button class="wb-btn" type="button" :disabled="imgGalleryLoading" @click="loadImageGallery(); loadRecentCandidates()">
                    {{ imgGalleryLoading ? '刷新中…' : '刷新图库' }}
                  </button>
                </div>
                <div v-if="imgGallery.length" class="wb-img-gal">
                  <button
                    v-for="g in imgGallery"
                    :key="g.rel"
                    class="wb-img-gal-item"
                    :class="{ bound: curImgEntry?.bound?.rel === g.rel }"
                    type="button"
                    :title="g.prompt || g.rel"
                    @click="imgPreview = g"
                  >
                    <img :src="imgUrl(g.rel)" :alt="g.entry_id || g.rel" loading="lazy" />
                    <span>{{ curImgEntry?.bound?.rel === g.rel ? '✓ ' : '' }}{{ g.entry_id || g.rel.split('/').pop() }}</span>
                  </button>
                </div>
                <div v-else class="wb-img-empty">还没有确认保存的图片。</div>
              </section>
            </div>

            <!-- ---------- 右栏：模型接入 + 项目速览 + 记忆与审查 ---------- -->
            <aside class="wb-side">
              <div class="wb-card">
                <div class="wb-card-hd">
                  <b>模型接入</b>
                  <span
                    class="wb-card-tag"
                    :class="{ ok: llmConfigured && probeResult?.ok, bad: llmConfigured && probeResult && !probeResult.ok }"
                  >
                    {{ !llmConfigured ? '未接入模型' : probeResult ? (probeResult.ok ? '模型可用' : '不可用') : '未探活' }}
                  </span>
                </div>
                <template v-if="llmConfigured">
                  <dl class="wb-kv">
                    <dt>端点</dt>
                    <dd :title="pipe?.llm.base_url || llmCfg?.llm_base_url">
                      {{ endpointShort }}
                      <span v-if="isDefaultCfg('llm_base_url')" class="wb-kv-def">默认</span>
                    </dd>
                    <dt>协议</dt>
                    <dd>
                      {{ llmCfg?.llm_provider || pipe?.llm.provider || '—' }}
                      <span v-if="isDefaultCfg('llm_provider')" class="wb-kv-def">默认</span>
                    </dd>
                    <dt>模型</dt>
                    <dd>
                      {{ stageLlm?.model || llmCfg?.llm_model || pipe?.llm.model || '—' }}
                      <span class="wb-kv-s">（{{ llmSourceText }}）</span>
                    </dd>
                    <dt>本步上限</dt>
                    <dd>
                      {{ stageLlm?.max_tokens ?? llmCfg?.llm_max_tokens ?? pipe?.llm.max_tokens ?? '—' }} tokens
                      <span v-if="llmCfg?.llm_max_tokens" class="wb-kv-s">全局 {{ llmCfg.llm_max_tokens }}</span>
                      <span v-if="isDefaultCfg('llm_max_tokens')" class="wb-kv-def">默认</span>
                    </dd>
                    <dt>思考强度</dt>
                    <dd>
                      {{ llmCfg?.llm_reasoning_effort || '模型默认' }}
                      <span v-if="isDefaultCfg('llm_reasoning_effort')" class="wb-kv-def">默认</span>
                    </dd>
                    <dt>图片模型</dt>
                    <dd :title="llmCfg?.image_model || '未配置图片模型'">
                      {{ llmCfg?.image_model || '未配置' }}
                      <span class="wb-kv-s">{{ llmCfg?.image_configured ? `· ${llmCfg?.image_size || ''}` : '· 未启用' }}</span>
                    </dd>
                  </dl>
                  <p v-if="probeResult && !probeResult.ok" class="wb-probe-err">{{ probeResult.error }}</p>
                  <template v-else-if="probeResult">
                    <p class="wb-probe-ok">
                      当前模型实测通过{{ probeResult.latency_ms ? `（${probeResult.latency_ms}ms）` : '' }}
                    </p>
                    <p v-if="probeResult.models?.length" class="wb-probe-ok">
                      可用模型 {{ probeResult.models.length }} 个：{{ probeResult.models.slice(0, 3).join('、') }}
                    </p>
                  </template>
                  <p v-if="probeResult?.at" class="wb-probe-at">探活于 {{ fmtProbeAt(probeResult.at) }}</p>
                </template>
                <div v-else class="wb-card-empty">未接入模型</div>
                <div class="wb-card-act">
                  <n-button v-if="llmConfigured" size="tiny" quaternary :loading="probeBusy" @click="runProbe">探活</n-button>
                  <n-button v-if="isAdmin" size="tiny" quaternary title="按阶段分配模型/输出上限 + 图片模型与尺寸" @click="openModelSettings">
                    阶段模型/图片
                  </n-button>
                  <div v-if="isAdmin" class="wb-switch-wrap">
                    <n-button size="tiny" quaternary :type="switchOpen ? 'primary' : 'default'" @click="toggleSwitch">
                      切换 API {{ switchOpen ? '▴' : '▾' }}
                    </n-button>
                    <div v-if="switchOpen" class="wb-switch">
                      <div class="wb-switch-hd">
                        <span>选择要使用的令牌</span>
                        <n-button size="tiny" quaternary @click="openModelAdmin">高级设置 ›</n-button>
                      </div>
                      <div v-if="switchLoading" class="wb-card-empty">读取中…</div>
                      <div v-else-if="!switchItems.length" class="wb-card-empty">
                        还没有能用的令牌，先到「高级设置」里创建。
                      </div>
                      <button
                        v-for="t in switchItems"
                        :key="t.id"
                        type="button"
                        class="wb-switch-item"
                        :class="{ on: activeGrant?.tokenId === t.id, busy: applyingId === t.id }"
                        :disabled="applyingId !== null"
                        @click="applyGrant(t)"
                      >
                        <span class="wb-switch-name">{{ t.name }}</span>
                        <span class="wb-switch-model">{{ tokenModelName(t) }}</span>
                        <span v-if="activeGrant?.tokenId === t.id" class="wb-card-tag ok">使用中</span>
                      </button>
                      <button
                        v-if="activeGrant"
                        type="button"
                        class="wb-switch-reset"
                        :disabled="applyingId !== null"
                        @click="revokeGrant"
                      >
                        撤销授权
                      </button>
                      <p class="wb-card-note">选一个立即生效，并自动探活。</p>
                    </div>
                  </div>
                  <span v-else class="wb-kv-s wb-switch-lock">仅管理员可切换</span>
                </div>
              </div>

              <!-- 第二批：只读问答抽屉（纯读本地状态与快照，不调模型） -->
              <div class="wb-card wb-qa-card">
                <div class="wb-card-hd">
                  <b>只读问答 · 本步透视</b>
                  <span class="wb-qa-hd-btns">
                    <n-button size="tiny" quaternary text :loading="qaLoading" @click="loadQa">刷新</n-button>
                    <n-button size="tiny" quaternary text @click="qaOpen = !qaOpen">{{ qaOpen ? '收起' : '展开' }}</n-button>
                  </span>
                </div>
                <template v-if="qaOpen">
                  <div class="wb-qa-tabs">
                    <button
                      type="button"
                      :class="{ on: qaTab === 'locked' }"
                      @click="selectQaTab('locked')"
                    >为什么锁着</button>
                    <button
                      type="button"
                      :class="{ on: qaTab === 'fed' }"
                      @click="selectQaTab('fed')"
                    >这一步喂了什么</button>
                    <button
                      type="button"
                      :class="{ on: qaTab === 'impact' }"
                      @click="selectQaTab('impact')"
                    >改了会影响谁</button>
                    <button
                      type="button"
                      :class="{ on: qaTab === 'last_diff' }"
                      @click="selectQaTab('last_diff')"
                    >上版改了什么</button>
                  </div>
                  <p v-if="!qaData && qaLoading" class="wb-card-note">读取中…</p>
                  <p v-else-if="!qaData" class="wb-card-note">暂时没有读到数据，点「刷新」重试。</p>

                  <!-- 1. 为什么锁着 -->
                  <div v-else-if="qaTab === 'locked'" class="wb-qa-body">
                    <p class="wb-qa-sum">{{ qaData.locked.summary }}</p>
                    <ul v-if="qaData.locked.missing_deps.length" class="wb-qa-list">
                      <li v-for="d in qaData.locked.missing_deps" :key="d.id">
                        <span>{{ d.name }}</span>
                        <em>{{ STATUS_META[d.status]?.label || d.status }}</em>
                      </li>
                    </ul>
                    <div v-if="qaData.locked.action" class="wb-qa-act">
                      <n-button size="tiny" type="primary" secondary @click="qaRunAction(qaData.locked.action)">
                        {{ qaData.locked.action.label }} →
                      </n-button>
                    </div>
                    <details v-if="qaData.locked.other_locked.length" class="wb-qa-more">
                      <summary>本集其它未解锁阶段（{{ qaData.locked.other_locked.length }}）</summary>
                      <ul class="wb-qa-list">
                        <li v-for="o in qaData.locked.other_locked.slice(0, 8)" :key="o.id">
                          <span>{{ o.name }}：{{ o.reason }}</span>
                        </li>
                      </ul>
                    </details>
                  </div>

                  <!-- 2. 这一步喂了什么 -->
                  <div v-else-if="qaTab === 'fed'" class="wb-qa-body">
                    <p class="wb-qa-sum">{{ qaData.fed.summary }}</p>
                    <div class="wb-qa-kv">
                      <span>模型：{{ qaData.fed.model }}（上限 {{ qaData.fed.max_tokens }}）</span>
                      <span>主技能：{{ qaData.fed.skill }}（{{ qaData.fed.skill_chars }} 字 · {{ qaData.fed.skill_digest.slice(0, 10) }}）</span>
                      <span v-if="qaData.fed.extra_skills.length">附加技能：{{ qaData.fed.extra_skills.join('、') }}</span>
                      <span>上游文档 {{ qaData.fed.upstream_docs.length }} 份 / 注入 {{ qaData.fed.upstream_chars }} 字（预算 {{ qaData.fed.upstream_budget }} 字）</span>
                    </div>
                    <ul v-if="qaData.fed.upstream_docs.length" class="wb-qa-list">
                      <li v-for="d in qaData.fed.upstream_docs" :key="d.id">
                        <span>{{ d.name }}（{{ d.doc }}）</span><em>{{ d.chars }} 字</em>
                      </li>
                    </ul>
                    <details class="wb-qa-more" open>
                      <summary>参考文件 refs：{{ qaData.fed.refs.length }} 份 / {{ qaData.fed.refs_chars }} 字（预算 {{ qaData.fed.refs_budget }} 字）</summary>
                      <ul class="wb-qa-list">
                        <li v-for="r in qaData.fed.refs" :key="r.name">
                          <span>{{ r.name }}</span><em>{{ r.chars }} 字</em>
                        </li>
                      </ul>
                      <p v-if="qaData.fed.refs_dropped.length" class="wb-qa-warn">
                        超预算未注入：{{ qaData.fed.refs_dropped.join('、') }}
                      </p>
                    </details>
                    <p class="wb-card-note">整份提示词约 {{ qaData.fed.prompt_chars }} 字（含记忆 {{ qaData.fed.memory_chars }} 字）。</p>
                  </div>

                  <!-- 3. 改了会影响谁 -->
                  <div v-else-if="qaTab === 'impact'" class="wb-qa-body">
                    <p class="wb-qa-sum">{{ qaData.impact.summary }}</p>
                    <p v-if="qaData.impact.note" class="wb-card-note">{{ qaData.impact.note }}</p>
                    <div class="wb-qa-chips">
                      <span
                        v-for="d in qaData.impact.downstream"
                        :key="d.id"
                        class="wb-qa-chip"
                        :class="{ pass: d.passed, stale: d.stale }"
                        :title="`状态：${STATUS_META[d.status]?.label || d.status}`"
                      >{{ d.name }}{{ d.stale ? '（需重跑）' : d.passed ? '（已过）' : '' }}</span>
                      <span v-if="!qaData.impact.downstream.length" class="wb-card-note">没有下游依赖本步。</span>
                    </div>
                    <p v-if="qaData.impact.current_stale_names.length" class="wb-card-note">
                      本集当前已标「需重跑」：{{ qaData.impact.current_stale_names.join('、') }}
                    </p>
                  </div>

                  <!-- 4. 上版改了什么、要不要重跑下游 -->
                  <div v-else class="wb-qa-body">
                    <p class="wb-qa-sum">{{ qaData.last_diff.summary }}</p>
                    <template v-if="qaData.last_diff.available && qaData.last_diff.changed">
                      <div class="wb-qa-diff">
                        <div
                          v-for="(s, i) in (qaData.last_diff.samples || [])"
                          :key="i"
                          class="wb-qa-dline"
                          :class="s.kind"
                        >
                          {{ s.kind === 'add' ? '+ ' : '- ' }}{{ s.text || ' ' }}
                        </div>
                      </div>
                      <div v-if="qaData.last_diff.need_rerun_downstream.length" class="wb-qa-act">
                        <n-button size="tiny" type="warning" secondary :disabled="pipeBusy" @click="qaRerunDownstream">
                          确认后重跑受影响下游（{{ qaData.last_diff.need_rerun_downstream.length }}）
                        </n-button>
                      </div>
                    </template>
                  </div>
                </template>
              </div>

              <!-- 批次 1：按阶段统计的分位数与稳定性（sidecar 本地步骤记录，不依赖网关记账权限） -->
              <details v-if="stageStats && stageStats.per_stage.length" class="wb-card wb-pstat-card">
                <summary class="wb-card-hd wb-pstat-sum">
                  <b>耗时 / token 分位数</b>
                  <n-button size="tiny" quaternary text :loading="stageStatsLoading" @click.prevent="loadStageStats(true)">刷新</n-button>
                </summary>
                <div class="wb-pstat-table">
                  <div class="wb-pstat-row hd">
                    <span>阶段</span><span>通过率</span><span>耗时 P50/P90</span><span>输出 token P50/P90</span><span>截断</span>
                  </div>
                  <div v-for="r in stageStats.per_stage" :key="r.stage" class="wb-pstat-row">
                    <span :title="`样本 ${r.runs} 次`">{{ r.name }}</span>
                    <span>{{ r.pass_rate === null ? '—' : Math.round(r.pass_rate * 100) + '%' }}</span>
                    <span>{{ fmtDurMs(r.p50_duration_ms) }} / {{ fmtDurMs(r.p90_duration_ms) }}</span>
                    <span v-if="r.token_samples">{{ r.p50_completion_tokens }} / {{ r.p90_completion_tokens }}</span>
                    <span v-else class="wb-kv-s">无样本</span>
                    <span :class="{ 'wb-kv-bad': r.truncations > 0 }">{{ r.truncations || 0 }}</span>
                  </div>
                </div>
                <p class="wb-card-note">{{ stageStats.note || '按最近本地流水线步骤记录统计（含 token 用量记录的自新版起）。' }}</p>
              </details>

              <!-- 项目速览：一眼看到风格、画幅、进度与产出 -->
              <div class="wb-card">
                <div class="wb-card-hd">
                  <b>项目速览</b>
                  <span class="wb-card-tag">{{ passedCount }}/{{ stages.length }} 阶段</span>
                </div>
                <dl class="wb-kv">
                  <dt>导演风格</dt>
                  <dd>
                    <div>{{ proj?.brief?.director_style || '按题材自动选择' }}</div>
                    <div v-if="isAutoStyle" class="wb-kv-auto">
                      <div class="wb-kv-auto-main">{{ autoDirectorInfo.summary }}</div>
                      <div v-if="autoDirectorInfo.sourceLabel" class="wb-kv-s">{{ autoDirectorInfo.sourceLabel }}</div>
                      <div v-if="autoDirectorInfo.reason" class="wb-kv-auto-reason" :title="autoDirectorInfo.reason">{{ autoDirectorInfo.reason }}</div>
                    </div>
                  </dd>
                  <!--
                    原著分析/故事开发推荐：上游阶段按 style-fit-index.md 从 20 位导演里选。
                    手动模式下给出与当前不同的推荐 + 一键采用；自动模式下直接并入上方 autoDirectorInfo 展示，不重复堆块。
                  -->
                  <template v-if="!isAutoStyle && styleSuggestion && styleSuggestion.style !== (proj?.brief?.director_style || '')">
                    <dt>原著分析推荐</dt>
                    <dd class="wb-kv-rec">
                      <span class="wb-style-v">{{ styleSuggestion.style }}</span>
                      <button
                        type="button"
                        class="wb-link"
                        title="写入项目简报，供「导演定调」与「分镜」阶段使用"
                        @click="applyDirectorStyle(styleSuggestion.style)"
                      >采用</button>
                      <span
                        v-if="styleSuggestion.reason"
                        class="wb-kv-s"
                        :title="styleSuggestion.reason"
                      >{{ styleSuggestion.reason }}</span>
                    </dd>
                  </template>
                  <dt>画幅 / 时长</dt>
                  <dd>{{ proj?.brief?.aspect_ratio || '—' }} · {{ proj?.brief?.target_seconds || '—' }} 秒/集</dd>
                  <dt>集数</dt>
                  <dd>
                    计划 {{ proj?.brief?.episode_count || '—' }} 集
                    <span class="wb-kv-s">· 已建 {{ proj?.episodes?.length || 0 }} 集</span>
                  </dd>
                  <dt>本集产出</dt>
                  <dd>{{ fmtLen(totalChars) }} <span class="wb-kv-s">· 当前阶段 {{ curStage?.name || '—' }}</span></dd>
                </dl>
                <div class="wb-mini-bar"><i :style="{ width: progressPct + '%' }" /></div>
                <p class="wb-card-note">
                  {{ passedCount }}/{{ stages.length }} 阶段通过 · {{ progressPct }}%
                  <template v-if="!llmConfigured"> · 未接入模型，暂不可生成</template>
                </p>
                <div class="wb-card-act">
                  <n-button
                    size="tiny"
                    quaternary
                    :loading="exporting"
                    :disabled="!ep"
                    title="把本集图片/视频提示词打包成 prompt-pack.json；有 ComfyUI 模板时同时渲染工作流"
                    @click="doExport"
                  >
                    导出提示词包
                  </n-button>
                  <n-button
                    size="tiny"
                    quaternary
                    :loading="exportingAll"
                    :disabled="!proj?.episodes?.length"
                    title="一次把每一集的提示词包都导出到 导出/<EP>/"
                    @click="doExportAll"
                  >
                    导出全部集
                  </n-button>
                </div>
              </div>

              <!-- 记忆与审查：新能力的日常入口 -->
              <div class="wb-card">
                <div class="wb-card-hd">
                  <b>记忆与审查</b>
                  <span class="wb-card-tag" :class="{ ok: memCheck?.ok, bad: memCheck && !memCheck.ok }">
                    {{ memCheck ? `${memCheck.passed}/${memCheck.total}` : '—' }}
                  </span>
                </div>
                <dl class="wb-kv">
                  <dt>连载记忆</dt>
                  <dd>
                    {{ memFiles.length }} 份 · {{ fmtLen(memChars) }}
                    <span class="wb-kv-s">· 每步自动带入</span>
                  </dd>
                  <dt>一致性</dt>
                  <dd v-if="memCheck">
                    {{ memCheck.passed }}/{{ memCheck.total }} 通过
                    <span v-if="!memCheck.ok" class="wb-kv-bad">· {{ memCheck.total - memCheck.passed }} 项待看</span>
                  </dd>
                  <dd v-else class="wb-kv-s">检查中…</dd>
                  <dt>审查结论</dt>
                  <dd>
                    {{ reviewParsed.conclusion || '尚未审查' }}
                    <span v-if="reviewParsed.items.length" class="wb-kv-s">· 问题单 {{ reviewParsed.items.length }} 条</span>
                  </dd>
                </dl>
                <div class="wb-card-act">
                  <n-button size="tiny" quaternary @click="setTab('memory')">去记忆 →</n-button>
                  <n-button size="tiny" quaternary @click="setTab('review')">去审查 →</n-button>
                </div>
              </div>
            </aside>
          </div>
          </div>

          <!-- ---------- 记忆：7 份连载记忆 + 22 项一致性检查 ---------- -->
          <template v-else-if="tab === 'memory'">
            <div class="wb-mem">
              <aside class="wb-mem-side">
                <div class="wb-mem-hd">
                  <b>记忆文件</b>
                  <span>{{ memFiles.length }} 份 · 每阶段自动注入</span>
                </div>
                <button
                  v-for="f in memFiles"
                  :key="f.key"
                  class="wb-mem-file"
                  :class="{ on: f.key === memActive }"
                  type="button"
                  @click="selectMemFile(f)"
                >
                  <span class="wb-mem-file-top"><b>{{ f.label }}</b><em>{{ f.chars }} 字</em></span>
                  <small>{{ f.hint }}</small>
                </button>
                <button class="wb-btn" type="button" :disabled="memSyncing" @click="syncMemory">
                  {{ memSyncing ? '同步中…' : '从文档同步硬事实' }}
                </button>
                <p class="wb-mem-tip">只追加去重，不覆盖手写内容。</p>
              </aside>
              <div class="wb-mem-main">
                <div class="wb-mem-bar">
                  <b>{{ memActiveFile?.label || '记忆' }}</b>
                  <span class="wb-mem-fn">{{ memActiveFile?.name }}</span>
                  <span class="wb-mem-dirty" :class="{ on: memDirty }">{{ memDirty ? '有改动未保存' : '已保存' }}</span>
                  <span class="wb-mem-spacer" />
                  <button class="wb-btn" type="button" :disabled="memLoading" @click="loadMemory">刷新</button>
                  <button class="wb-btn" type="button" @click="runMemoryCheck">一致性检查</button>
                  <button class="wb-btn primary" type="button" :disabled="memSaving || !memDirty" @click="saveMemory">
                    {{ memSaving ? '保存中…' : '保存' }}
                  </button>
                </div>
                <textarea
                  v-model="memText"
                  class="wb-mem-edit"
                  spellcheck="false"
                  placeholder="记录跨集硬事实：角色、关系、伏笔、时间线、风格锚、世界规则、待解悬念…"
                />
                <div class="wb-mem-check">
                  <div class="wb-mem-check-hd">
                    <b>一致性检查</b>
                    <span v-if="memCheck" :class="memCheck.ok ? 'ok' : 'bad'">
                      {{ memCheck.passed }}/{{ memCheck.total }} 通过
                    </span>
                    <span v-else class="wb-mem-empty">还没有结果</span>
                  </div>
                  <div v-if="memCheck" class="wb-mem-items">
                    <div
                      v-for="it in memCheck.items"
                      :key="it.id"
                      class="wb-mem-item"
                      :class="{ bad: !it.ok, warn: !it.ok && it.level === 'warn' }"
                    >
                      <i>{{ it.ok ? '✓' : '!' }}</i>
                      <span><b>{{ it.title }}</b>{{ it.detail }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- ---------- 审查：审查报告结论与问题单 ---------- -->
          <template v-else-if="tab === 'review'">
            <div class="wb-rev">
              <div class="wb-rev-hd">
                <div class="wb-rev-hd-l">
                  <b>成片审查</b>
                  <span class="wb-rev-doc">审查报告.md</span>
                  <span v-if="reviewParsed.conclusion" class="wb-rev-concl" :class="reviewTone">
                    {{ reviewParsed.conclusion }}
                  </span>
                </div>
                <div class="wb-rev-hd-r">
                  <button class="wb-btn" type="button" @click="loadReview">刷新</button>
                  <button class="wb-btn primary" type="button" @click="goRunReview">去流水线运行审查 →</button>
                </div>
              </div>
              <div v-if="reviewLoading" class="wb-empty">载入中…</div>
              <div v-else-if="!reviewText.trim()" class="wb-empty">
                还没有审查报告。点右上角「去流水线运行审查」，在「成片审查」阶段点「跑这一步」生成《审查报告.md》。
              </div>
              <template v-else>
                <div class="wb-rev-meta">
                  <span v-if="reviewParsed.range">范围：{{ reviewParsed.range }}</span>
                  <span v-if="reviewParsed.mode">复核方式：{{ reviewParsed.mode }}</span>
                  <span>
                    问题单 {{ reviewParsed.items.length }} 条（Blocker {{ reviewParsed.counts.blocker }} ·
                    Major {{ reviewParsed.counts.major }} · Minor {{ reviewParsed.counts.minor }} ·
                    Note {{ reviewParsed.counts.note }}）
                  </span>
                </div>
                <!-- 批次 1：审查回环（按责任阶段分组一键定向回修；仅改文档并过门禁，不改审查报告原文） -->
                <section v-if="reviewLoop && reviewLoop.by_stage.length" class="wb-rev-fix">
                  <div class="wb-rev-fix-hd">
                    <b>按责任阶段一键回修</b>
                    <span class="wb-rev-fix-tip">直接把对应审查意见交给该阶段改稿并过门禁，旧稿自动存历史版本；改完重跑审查报告确认问题关闭。</span>
                    <button
                      type="button"
                      class="wb-btn"
                      :disabled="pipeBusy || pipeRunning"
                      @click="rerunReviewReport"
                    >
                      重跑审查报告 ↻
                    </button>
                  </div>
                  <div class="wb-rev-fix-groups">
                    <div v-for="g in reviewLoop.by_stage" :key="g.stage || '__none'" class="wb-rev-fix-grp">
                      <div class="wb-rev-fix-grp-l">
                        <b>{{ g.stage_name }}</b>
                        <span class="wb-kv-s">
                          {{ g.count }} 条<template v-if="g.blockers"> · Blocker {{ g.blockers }}</template>
                        </span>
                        <span v-if="!g.stage" class="wb-rev-fix-warn">未识别阶段，请在下方逐条指定</span>
                      </div>
                      <button
                        v-if="g.stage"
                        type="button"
                        class="wb-btn primary"
                        :disabled="!!revFixStage || pipeBusy || pipeRunning || !g.can_fix"
                        :title="!g.can_fix ? '该阶段前置条件未满足：' + (g.items.find((x) => !x.can_fix)?.block_reason || '请先完成上游阶段') : '合并本阶段全部审查问题一次改稿（比逐条改更稳）'"
                        @click="fixReviewGroup(g)"
                      >
                        {{ revFixStage === g.stage ? '正在回修…' : `一键回修本阶段 ${g.count} 条` }}
                      </button>
                    </div>
                  </div>
                </section>

                <div v-if="displayReviewItems.length" class="wb-rev-cards">
                  <article
                    v-for="it in displayReviewItems"
                    :key="it.key || it.id + it.title"
                    class="wb-rev-card"
                    :class="'lv-' + String(it.level).toLowerCase()"
                  >
                    <header>
                      <span class="wb-rev-lv">{{ it.level }}</span>
                      <b>{{ it.id }}<template v-if="it.title"> · {{ it.title }}</template></b>
                    </header>
                    <dl>
                      <template v-if="it.pos"><dt>位置</dt><dd>{{ it.pos }}</dd></template>
                      <template v-if="it.evidence"><dt>证据</dt><dd>{{ it.evidence }}</dd></template>
                      <template v-if="it.impact"><dt>影响</dt><dd>{{ it.impact }}</dd></template>
                      <template v-if="it.fix"><dt>修改要求</dt><dd>{{ it.fix }}</dd></template>
                      <template v-if="it.rule"><dt>规则</dt><dd>{{ it.rule }}</dd></template>
                    </dl>
                    <div v-if="it.fromLoop" class="wb-rev-card-act">
                      <span class="wb-kv-s">目标阶段：</span>
                      <n-select
                        v-if="!it.stage || revForcePick[it.key]"
                        size="tiny"
                        style="width: 170px"
                        :value="revTargetOf(it) || null"
                        :options="reviewLoop?.candidate_stages || []"
                        label-field="name"
                        value-field="id"
                        placeholder="选择要改哪个阶段"
                        @update:value="(v: string) => { if (v) revOverride = { ...revOverride, [it.key]: v } }"
                      />
                      <template v-else>
                        <b>{{ revTargetOf(it) ? revStageName(revTargetOf(it)) : it.stage_name }}</b>
                        <button type="button" class="wb-link" @click="revForcePick = { ...revForcePick, [it.key]: true }">改</button>
                      </template>
                      <span v-if="it.route_by" class="wb-kv-s" :title="'路由依据：' + it.route_by">（{{ it.route_by }}）</span>
                      <button
                        type="button"
                        class="wb-btn"
                        :disabled="!!revFixStage || pipeBusy || pipeRunning || !revTargetOf(it)"
                        @click="fixReviewItem(it)"
                      >
                        {{ revFixStage && revTargetOf(it) === revFixStage ? '回修中…' : '让 AI 按此条修改' }}
                      </button>
                    </div>
                  </article>
                </div>
                <details class="wb-rev-raw">
                  <summary>查看审查报告原文</summary>
                  <div class="wb-doc-md" v-html="reviewHtml" />
                </details>
              </template>
            </div>
          </template>

          <!--
            ---------- 其它标签：内嵌只读面板 ----------
            总览矩阵 / 原著都是 DramaBoardPanel（数据来自 sidecar /api/scan，自己 3 秒轮询）。
            面板里点矩阵某一行会 emit open-episode，这里把它落到流水线。
            原著页顶部额外挂一条书级汇总 + 分集地图摘要（不占面板内部滚动区）。
          -->
          <!-- ---------- 图片交付：绑定进度、缺图批量补图、候选挑选保存与 zip 打包 ---------- -->
          <template v-else-if="tab === 'images'">
            <div class="wb-idel">
              <div class="wb-idel-hd">
                <div>
                  <b>图片交付 · {{ ep || '—' }}</b>
                  <span class="wb-kv-s" style="margin-left: 8px">只出参考图与镜头帧图，不出视频；保存后才进正式图库并绑定到条目</span>
                </div>
                <div class="wb-idel-hd-btns">
                  <button class="wb-btn" type="button" :disabled="imgDelivLoading" @click="loadImageDelivery">刷新</button>
                  <button
                    class="wb-btn"
                    type="button"
                    :disabled="exporting || !ep"
                    title="导出本集 prompt-pack.json 与 ComfyUI 工作流；已绑定的图片会复制进导出目录并写入工作流图片节点"
                    @click="doExport"
                  >导出提示词包与工作流</button>
                  <button
                    class="wb-btn primary"
                    type="button"
                    :disabled="imgZipping || !(imgDeliv?.saved_count)"
                    :title="!(imgDeliv?.saved_count) ? '先在下方或流水线里确认保存至少一张图片' : '把本集已确认保存的图片打包成 zip 下载'"
                    @click="downloadImagesZip"
                  >{{ imgZipping ? '打包中…' : '下载已确认图片 ZIP' }}</button>
                </div>
              </div>

              <div v-if="!imgDeliv && imgDelivLoading" class="wb-empty">读取中…</div>
              <template v-else-if="imgDeliv">
                <div v-if="!imgDeliv.image_configured" class="wb-idel-warn">
                  图片模型还没配置好，目前只能查看/绑定已有图片。
                  <button type="button" class="wb-link" @click="openModelSettings">去模型设置 →</button>
                </div>

                <div class="wb-idel-stats">
                  <div class="wb-idel-stat">
                    <b>{{ imgDeliv.img.bound }}/{{ imgDeliv.img.total }}</b>
                    <span>IMG 参考图已绑定</span>
                  </div>
                  <div class="wb-idel-stat">
                    <b>{{ imgDeliv.shot_first.bound }}/{{ imgDeliv.shot_first.total }}</b>
                    <span>镜头首帧已绑定</span>
                  </div>
                  <div class="wb-idel-stat">
                    <b>{{ imgDeliv.shot_tail.bound }}/{{ imgDeliv.shot_tail.total }}</b>
                    <span>镜头尾帧已绑定</span>
                  </div>
                  <div class="wb-idel-stat">
                    <b>{{ imgDeliv.saved_count }}</b>
                    <span>已确认保存图片</span>
                  </div>
                </div>

                <section class="wb-idel-batch">
                  <div class="wb-idel-sec-hd">
                    <b>批量补图</b>
                    <label class="wb-idel-chk">
                      <input v-model="imgOnlyUnbound" type="checkbox" /> 只显示未绑定条目
                    </label>
                    <label class="wb-idel-chk">
                      每条出
                      <select v-model.number="imgBatchCount" :disabled="imgBatchRunning">
                        <option :value="1">1 张（省钱）</option>
                        <option :value="2">2 张候选</option>
                        <option :value="3">3 张候选</option>
                      </select>
                    </label>
                    <span class="wb-kv-s">已勾选 {{ imgPickedKeys.length }} 项</span>
                    <button type="button" class="wb-btn" :disabled="imgBatchRunning || !imgDelivItemsFiltered.length" @click="pickAllFilteredImages">全选当前列表</button>
                    <button type="button" class="wb-btn" :disabled="imgBatchRunning" @click="imgPick = {}">清空勾选</button>
                    <div class="wb-idel-batch-go">
                      <button
                        v-if="!imgBatchRunning"
                        type="button"
                        class="wb-btn"
                        :disabled="!imgPickedKeys.length"
                        @click="startImgBatch(imgPickedKeys)"
                      >对勾选项出图（{{ imgPickedKeys.length }}）</button>
                      <button
                        v-if="!imgBatchRunning"
                        type="button"
                        class="wb-btn primary"
                        :disabled="!imgDeliv.unbound_keys.length"
                        title="对所有还没绑定图片的条目各出一批候选"
                        @click="startImgBatch()"
                      >一键补齐全部缺图（{{ imgDeliv.unbound_keys.length }}）</button>
                      <button v-else type="button" class="wb-btn" @click="stopImgBatch">停止批量（出完当前张停）</button>
                    </div>
                  </div>

                  <div v-if="imgDeliv.batch && imgDeliv.batch.status !== 'idle'" class="wb-idel-prog">
                    <div class="wb-mini-bar"><i :style="{ width: imgBatchPct + '%' }" /></div>
                    <div class="wb-idel-prog-txt">
                      <span>
                        {{ imgBatchRunning ? `批量出图中 ${imgDeliv.batch.done}/${imgDeliv.batch.total}` : `上次批量：${imgDeliv.batch.done}/${imgDeliv.batch.total}` }}
                        <template v-if="imgDeliv.batch.current_label"> · 正在出 {{ imgDeliv.batch.current_label }}</template>
                        <template v-else-if="!imgBatchRunning"> · {{ imgDeliv.batch.status === 'done' ? '全部完成' : imgDeliv.batch.status === 'stopped' ? '已手动停止' : '部分完成，失败原因见下' }}</template>
                      </span>
                    </div>
                  </div>

                  <div class="wb-idel-items">
                    <div v-for="it in imgDelivItemsFiltered" :key="it.key" class="wb-idel-item">
                      <input
                        type="checkbox"
                        :checked="!!imgPick[it.key]"
                        :disabled="imgBatchRunning"
                        @change="imgPick = { ...imgPick, [it.key]: ($event.target as HTMLInputElement).checked }"
                      />
                      <img v-if="it.bound?.rel" :src="imgUrl(it.bound.rel)" class="wb-idel-thumb" alt="" loading="lazy" />
                      <span class="wb-idel-item-name">{{ it.label }}</span>
                      <span class="wb-idel-tag" :class="{ ok: !!it.bound }">{{ it.bound ? '已绑定' : '缺图' }}</span>
                      <button
                        type="button"
                        class="wb-btn"
                        :disabled="imgBatchRunning"
                        @click="startImgBatch([it.key])"
                      >单条出图</button>
                    </div>
                    <div v-if="!imgDelivItemsFiltered.length" class="wb-empty">
                      {{ imgOnlyUnbound ? '没有缺图条目（或取消「只显示未绑定条目」查看全部）' : '当前文档里还没有可出图的 IMG-*/SHOT-* 条目' }}
                    </div>
                  </div>

                  <div v-if="imgDeliv.batch?.results?.length" class="wb-idel-results">
                    <div class="wb-idel-sec-hd"><b>本次批量候选结果</b><span class="wb-kv-s">挑一张点「保存并绑定」，不满意可跳过</span></div>
                    <div v-for="r in imgDeliv.batch.results" :key="r.key" class="wb-idel-res">
                      <div class="wb-idel-res-hd">
                        <b>{{ r.label }}</b>
                        <span v-if="!r.ok" class="wb-kv-bad">{{ r.error }}</span>
                      </div>
                      <div v-if="r.candidates?.length" class="wb-idel-cands">
                        <div v-for="c in r.candidates" :key="c.index" class="wb-idel-cand">
                          <img v-if="c.rel" :src="imgUrl(c.rel)" alt="" loading="lazy" />
                          <button
                            type="button"
                            class="wb-btn primary"
                            :disabled="!c.rel || imgSavingBatchKey === `${r.key}:${c.index}`"
                            @click="saveBatchCandidate(r, c.index)"
                          >{{ imgSavingBatchKey === `${r.key}:${c.index}` ? '保存中…' : '保存并绑定' }}</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              </template>
            </div>
          </template>

          <template v-else-if="tab === 'music'">
            <DramaMusicPanel
              class="wb-music-tab"
              :pid="pid"
              :music="musicStatus"
              :busy="pipeBusy || pipeRunning"
              :llm-configured="llmConfigured"
              :cloud-allow="llmCfg?.cloud_allow"
              :stream-text="streamText"
              :pipe-cur="pipeCur"
              :pipe-thinking-chars="pipeThinkingChars"
              :pipe-notice="pipeNotice"
              @run-music="runMusicBook"
              @stop-music="stopPipelineRun"
              @open-doc="gotoMusicBookDoc"
              @saved="loadProject"
            />
          </template>

          <template v-else-if="tab === 'source'">
            <div class="wb-source">
              <BookPanel
                :project-id="pid"
                :book-status="bookStatus"
                :tag-text="bookTagText"
                :running="bookRunning"
                :live="bookLive"
                :busy="bookBusy"
                :outputs="bookOutputs"
                :candidates="bookCandidates"
                :source-done="proj?.source?.done || 0"
                :map-info="mapInfo"
                @stop="stopSourceBookRun"
                @run="(ow: boolean) => runSourceBook(ow)"
                @go-develop="goDevelop"
                @changed="loadProject"
                @open-episode="openEpisode"
              />
              <div class="wb-panel">
                <DramaBoardPanel
                  :project-id="pid"
                  panel="chapter"
                  embedded
                  :map-items="mapInfo?.items || []"
                  @open-episode="openEpisode"
                />
              </div>
            </div>
          </template>
          <div v-else class="wb-panel">
            <DramaBoardPanel
              :project-id="pid"
              panel="matrix"
              embedded
              @open-episode="openEpisode"
            />
          </div>
          </template>
          </div>
          </template>
      </div>

      <!-- ---------- 文档版本历史：对比当前 / 恢复旧版 ---------- -->
      <n-modal v-model:show="histOpen" preset="card" title="历史版本" style="max-width: 1020px; width: 94vw">
        <div class="wb-hist wb-modal drama-root" :data-drama-theme="theme">
          <aside class="wb-hist-side">
            <div v-if="histLoading" class="wb-img-empty">读取中…</div>
            <div v-else-if="!histVersions.length" class="wb-img-empty">
              还没有历史版本。每次保存 / 生成覆盖文档前都会自动存一份旧版快照。
            </div>
            <button
              v-for="v in histVersions"
              :key="v.id"
              type="button"
              class="wb-hist-item"
              :class="{ on: v.id === histActiveId }"
              @click="selectHistVersion(v)"
            >
              <b>{{ v.at || v.id }}</b>
              <small>{{ v.chars }} 字</small>
            </button>
          </aside>
          <div class="wb-hist-main">
            <div class="wb-hist-bar">
              <b>{{ curStage?.name }} · {{ curStage?.doc }}</b>
              <span class="wb-hist-vs">左旧版 → 右当前</span>
              <span class="wb-hist-stat">
                <em class="add">+{{ diffStat.add }}</em> / <em class="del">-{{ diffStat.del }}</em> 行
              </span>
              <span style="flex: 1" />
              <n-button
                size="tiny"
                quaternary
                :type="histView === 'diff' ? 'primary' : 'default'"
                @click="histView = 'diff'"
              >
                对比
              </n-button>
              <n-button
                size="tiny"
                quaternary
                :type="histView === 'preview' ? 'primary' : 'default'"
                @click="histView = 'preview'"
              >
                旧版原文
              </n-button>
              <n-button
                size="tiny"
                type="primary"
                :disabled="!histActive || histLoadingText"
                :loading="histRestoring"
                @click="restoreHistVersion"
              >
                恢复此版本
              </n-button>
            </div>
            <div v-if="histLoadingText" class="wb-img-empty">读取版本内容…</div>
            <template v-else-if="histActiveId">
              <div v-if="histView === 'diff'" class="wb-diff">
                <div v-for="(ln, i) in diffOps" :key="i" class="wb-diff-line" :class="ln.t">
                  <i>{{ ln.t === 'add' ? '+' : ln.t === 'del' ? '-' : ' ' }}</i>
                  <span>{{ ln.s || ' ' }}</span>
                </div>
              </div>
              <div v-else class="wb-md wb-hist-preview" v-html="renderMarkdown(histText || '')" />
            </template>
            <div v-else class="wb-img-empty">选择左侧一个版本查看对比。</div>
          </div>
        </div>
      </n-modal>

      <!-- ---------- 模型与图片设置（阶段级模型/上限 + 图片模型） ---------- -->
      <!-- ---------- 统一设置抽屉（右侧滑出） ---------- -->
      <SettingsDrawer
        v-model:show="cfgOpen"
        :pid="pid"
        :llm-cfg="llmCfg"
        :brief="proj?.brief || {}"
        :has-template="!!proj?.has_template"
        :comfy-mapping="proj?.comfy?.mapping || {}"
        @saved="onSettingsSaved"
        @brief-saved="onBriefSaved"
        @comfy-saved="onComfySaved"
      />

      <BatchQueuePanel
        v-model:show="batchOpen"
        :pid="pid"
        :episodes="proj?.episodes || []"
        :pipe-busy="pipeBusy || pipeRunning"
        :llm-configured="llmConfigured"
        @started="loadPipeline"
        @finished="onBatchFinished"
        @open-episode="(e: string) => openFromScreen(e)"
        @state-change="onBatchStateChange"
        @pipeline-event="onBatchPipelineEvent"
      />

      <!-- ---------- 已保存配图大图预览 ---------- -->
      <div v-if="imgPreview" class="wb-img-preview" @click.self="imgPreview = null">
        <div class="wb-img-preview-card">
          <img :src="imgUrl(imgPreview.rel)" :alt="imgPreview.entry_id || ''" />
          <div class="wb-img-preview-ft">
            <b>{{ imgPreview.entry_id || imgPreview.rel.split('/').pop() }}</b>
            <span>{{ imgPreview.saved_at || '' }}</span>
            <p v-if="imgPreview.prompt">{{ imgPreview.prompt }}</p>
            <div class="wb-img-bind-row" @click.stop>
              <select v-model="bindPickKey" class="wb-proj" title="选择要绑定到哪一条 IMG / SHOT 条目">
                <option value="" disabled>选择目标条目（IMG / SHOT 首或尾帧）</option>
                <option v-for="e in imgEntries" :key="e.key" :value="e.key">{{ e.label }}</option>
              </select>
              <button class="wb-btn primary" type="button" :disabled="bindImgBusy || !bindPickKey" @click="doBindPreviewImage(imgPreview.rel)">
                设为参考图
              </button>
            </div>
            <button class="wb-btn" type="button" @click="imgPreview = null">关闭</button>
          </div>
        </div>
      </div>

      <!-- ---------- 导演风格说明 ---------- -->
      <DirectorStyleGuide
        v-model:show="styleGuideOpen"
        :current="proj?.brief?.director_style || ''"
        :auto-info="autoDirectorInfo"
        @select="applyDirectorStyle"
      />

      <!-- ---------- 开跑体检报告（Preflight） ---------- -->
      <n-modal v-model:show="pfOpen" preset="card" title="开跑前体检" style="max-width: 620px; width: 94vw">
        <div v-if="pfData" class="wb-pf" :data-drama-theme="theme">
          <div class="wb-pf-sum">
            <b>{{ pfData.summary_text }}</b>
            <div class="wb-pf-stats">
              <span>计划 {{ pfData.steps }} 步</span>
              <span>预计输出 ~{{ Math.round(pfData.estimate.est_output_tokens / 100) / 10 }}k tokens</span>
              <span>预计 {{ Math.max(1, Math.round(pfData.estimate.low_ms / 60000)) }}–{{ Math.max(1, Math.round(pfData.estimate.high_ms / 60000)) }} 分钟</span>
            </div>
            <p class="wb-img-tip">估算按本集历史耗时与经验吞吐计算，只读体检（耗时 {{ pfData.preflight_ms }} ms），未修改任何文件。</p>
            <p v-if="pfData.estimate.pass_rate_adjusted" class="wb-img-tip">已按本项目历史「门禁一次通过率」上调耗时与 token 预估。</p>
            <p v-if="pfData.quota && pfData.quota.message" class="wb-img-tip">网关额度检查：{{ pfData.quota.message }}</p>
          </div>

          <div v-if="pfData.planned_names.length" class="wb-pf-planned">
            本次阶段：{{ pfData.planned_names.join(' → ') }}
          </div>

          <div v-if="pfData.blockers.length" class="wb-pf-sec bad">
            <b>不能开跑（{{ pfData.blockers.length }}）</b>
            <div v-for="(b, i) in pfData.blockers" :key="'b' + i" class="wb-pf-item">
              <span>{{ b.message }}</span>
              <n-button v-if="b.action" size="tiny" type="error" secondary @click="runPreflightAction(b)">{{ b.action.label }}</n-button>
            </div>
          </div>

          <div v-if="pfData.warnings.length" class="wb-pf-sec warn">
            <div class="wb-pf-sec-hd">
              <b>提醒（{{ pfData.warnings.length }}）· 不拦门禁，但建议看一眼</b>
              <n-button
                v-if="pfData.warnings.some((w) => w.code === 'token_tight')"
                size="tiny"
                type="warning"
                secondary
                :loading="pfFixingTokens"
                @click="applyTokenSuggestions"
              >
                一键按建议调高输出上限
              </n-button>
            </div>
            <div v-for="(w, i) in pfData.warnings" :key="'w' + i" class="wb-pf-item">
              <span>{{ w.message }}</span>
              <n-button v-if="w.action" size="tiny" quaternary @click="runPreflightAction(w)">{{ w.action.label }}</n-button>
            </div>
          </div>

          <ul v-if="pfData.notices.length" class="wb-pf-notices">
            <li v-for="(n, i) in pfData.notices" :key="'n' + i">{{ n }}</li>
          </ul>
        </div>
        <template #footer>
          <div class="wb-foot">
            <n-button size="small" quaternary @click="pfOpen = false">
              {{ pfData?.steps ? '再想想' : '关闭' }}
            </n-button>
            <n-button
              size="small"
              type="primary"
              :disabled="!pfData || pfData.steps === 0"
              :loading="pipeBusy"
              title="忽略上面的提醒直接开跑（依赖硬拦截仍由服务端执行）"
              @click="confirmPreflightRun"
            >
              {{ pfData?.blockers.length ? '仍然尝试开跑' : '开始生成' }}
            </n-button>
          </div>
        </template>
      </n-modal>

      <!-- ---------- 换风格后重跑导演定调确认（已有旧风格文档才弹） ---------- -->
      <n-modal v-model:show="styleRerunOpen" preset="card" title="导演风格已更改" style="max-width: 460px">
        <template v-if="styleRerun">
          <p class="wb-rerun-t">
            当前集已有《导演定调.md》，它是按旧设置「{{ styleRerun.oldLabel }}」生成的；只改设置不会改动这份文档。
          </p>
          <p class="wb-rerun-t">
            是否立即按新风格「<b>{{ styleRerun.newLabel }}</b>」重新生成导演定调？
          </p>
          <p v-if="styleRerun.newValue === ''" class="wb-rerun-note">
            自动模式说明：{{ autoDirectorInfo.summary }}<template v-if="styleSuggestion">（推荐理由：{{ styleSuggestion.reason }}）</template>
          </p>
          <p class="wb-rerun-note">
            重新生成导演定调后，下游《分镜》和《视频提示词》也需分别重跑，才会按新风格更新。
          </p>
          <p v-if="styleRerun.blockReason" class="wb-rerun-err">暂不能重跑：{{ styleRerun.blockReason }}</p>
        </template>
        <template #footer>
          <div class="wb-foot">
            <n-button size="small" quaternary :disabled="pipeBusy" @click="dismissStyleRerun">稍后自己重跑</n-button>
            <n-button
              size="small"
              type="primary"
              :disabled="pipeBusy || !!(styleRerun && styleRerun.blockReason)"
              :loading="pipeBusy"
              @click="rerunDirectorForStyle"
            >重新生成导演定调</n-button>
          </div>
        </template>
      </n-modal>

      <!-- ---------- 改画幅后重跑相关阶段确认（当前集已有受影响文档才弹） ---------- -->
      <n-modal v-model:show="ratioRerunOpen" preset="card" title="画幅已更改" style="max-width: 480px">
        <template v-if="ratioRerun">
          <p class="wb-rerun-t">
            画幅已从「{{ ratioRerun.oldLabel }}」改为「<b>{{ ratioRerun.newLabel }}</b>」；已有文档仍按旧画幅生成，只改设置不会改动它们。
          </p>
          <p class="wb-rerun-t">
            是否立即按新画幅依次重跑：
            <b>{{ ratioRerun.stages.map((s) => s.name).join(' → ') }}</b>？
          </p>
          <p class="wb-rerun-note">
            每一步都会重新生成并覆盖当前文档（旧稿先存入版本历史，可回滚）；会连续调用模型，耗时较长，可随时点「停止生成」。
            重跑完成前，未列出的下游阶段仍对应旧画幅。
          </p>
          <p v-if="ratioRerun.blockReason" class="wb-rerun-err">暂不能重跑：{{ ratioRerun.blockReason }}</p>
        </template>
        <template #footer>
          <div class="wb-foot">
            <n-button size="small" quaternary :disabled="pipeBusy" @click="dismissRatioRerun">稍后自己重跑</n-button>
            <n-button
              size="small"
              type="primary"
              :disabled="pipeBusy || !!(ratioRerun && ratioRerun.blockReason)"
              :loading="pipeBusy"
              @click="rerunRatioStages"
            >重跑相关阶段</n-button>
          </div>
        </template>
      </n-modal>

      <!-- ---------- 改计划集数后重跑「故事开发」确认（分集地图集数不一致才弹） ---------- -->
      <n-modal v-model:show="countRerunOpen" preset="card" title="计划集数已更改" style="max-width: 480px">
        <template v-if="countRerun">
          <p class="wb-rerun-t">
            计划集数已改为 <b>{{ countRerun.toCount }} 集</b>，但当前分集地图还是
            <b>{{ countRerun.mapCount }} 集</b>；已有分集大纲与地图仍按旧集数切分。
          </p>
          <p class="wb-rerun-t">是否立即重跑「<b>故事开发</b>」，按新集数更新分集地图？</p>
          <p class="wb-rerun-note">
            重跑会用新地图覆盖当前集的分集大纲（旧稿先存入版本历史，可回滚）；门禁通过后，
            系统会按新地图的集号自动补齐缺失的分集骨架（如 EP013…），不会删除已有分集。
          </p>
          <p v-if="countRerun.blockReason" class="wb-rerun-err">暂不能重跑：{{ countRerun.blockReason }}</p>
        </template>
        <template #footer>
          <div class="wb-foot">
            <n-button size="small" quaternary :disabled="pipeBusy" @click="dismissCountRerun">稍后自己重跑</n-button>
            <n-button
              size="small"
              type="primary"
              :disabled="pipeBusy || !!(countRerun && countRerun.blockReason)"
              :loading="pipeBusy"
              @click="rerunCountStages"
            >重跑故事开发</n-button>
          </div>
        </template>
      </n-modal>

      <!-- ---------- 新建分集 ---------- -->
      <n-modal v-model:show="epModal" preset="card" title="新建分集" style="max-width: 380px">
        <label class="wb-fl">
          <span>分集号</span>
          <n-input v-model:value="epInput" placeholder="EP003" @keyup.enter="addEpisode" />
        </label>
        <template #footer>
          <div class="wb-foot">
            <n-button size="small" quaternary @click="epModal = false">取消</n-button>
            <n-button size="small" type="primary" :loading="epBusy" @click="addEpisode">创建</n-button>
          </div>
        </template>
      </n-modal>

      <!-- ---------- 删除确认 ---------- -->
      <n-modal v-model:show="delModal" preset="card" title="确认删除" style="max-width: 400px">
        <p class="wb-del-t">
          确定删除{{ delKind === 'episode' ? `第 ${ep} 集` : `「${curStage?.name}」文档` }}吗？
          内容会移入回收站，服务器上还留着，可恢复。
        </p>
        <template #footer>
          <div class="wb-foot">
            <n-button size="small" quaternary @click="delModal = false">取消</n-button>
            <n-button size="small" type="error" :loading="delBusy" @click="doDelete">移入回收站</n-button>
          </div>
        </template>
      </n-modal>
  
  </div>
  </n-config-provider>
</template>

<style scoped>
/* ============================================================
   令牌来自全局 drama-theme.css（暖墨 + 钨丝琥珀），这里只保留工作台
   自己的按钮反色与少量布局专用变量。
   ============================================================ */
.wb {
  --wb-line: var(--dr-line);
  --wb-line-2:var(--dr-line-2);
  --wb-t1:var(--dr-text-1);
  --wb-t2:var(--dr-text-2);
  --wb-t3:var(--dr-text-3);
  /* ★ 这三个页面是固定浅底设计，而主站默认是暗色主题（--text-primary 是纯白）。
     之前 accent/danger/radius 引用的是全局不存在的 --cdzl-color-* 幽灵变量，
     var() 链一断，color 就退回「继承」→ 继承到主站的白色 → 白底白字，
     选中的分集看起来就"消失"了。这里给死值，颜色与主站紫保持一致。 */
  --wb-accent: var(--dr-accent);
  --wb-ok: var(--dr-ok);
  --wb-warn: var(--dr-warn);
  --wb-bad: var(--dr-bad);
  --wb-btn-bg: var(--dr-text-1);
  --wb-btn-fg: var(--dr-bg);
  --wb-elev-1: var(--dr-elev-1, 0 1px 2px rgba(15, 23, 42, 0.04), 0 10px 28px -16px rgba(15, 23, 42, 0.16));
  --wb-elev-2: var(--dr-elev-2, 0 2px 6px rgba(15, 23, 42, 0.06), 0 22px 48px -22px rgba(15, 23, 42, 0.24));
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  /* ★ 必须显式给行高。缺了这一行，隐式行是 auto —— 会被 .wb-main 的内容
     撑到 1000+ px，超出 .wb 的固定高度后被 overflow:hidden 裁掉。
     那样 .wb-doc 虽然写着 overflow-y:auto，但它自身已被撑成内容高度，
     永远不产生滚动条，于是「下面的内容看不全」，点编辑反而能看全
     （textarea 有 flex:1 自己内部滚）。这里锁死成 1fr，行高才等于容器高。 */
  grid-template-rows: minmax(0, 1fr);
  height: calc(100vh - 24px);
  min-height: 520px;
  background: var(--dr-bg);
  /* ★ 整块工作台是实心浅底，但主站有个 position:fixed; z-index:0 的星尘 canvas。
     按 CSS 绘制顺序，z-index:0 的定位元素画在普通流背景之上、文字之上 ——
     于是浅色主题下正文区会浮着一层彩色粒子（暗色主题不易察觉）。
     这里把工作台自己提到 z-index:1，让它（连同背景）整体盖住星尘。 */
  position: relative;
  z-index: 1;
  /* 钉住本区域的文字色：浅底上任何未显式设色的元素都不会继承到主站的白色 */
  color: var(--wb-t1);
  border: 1px solid var(--wb-line);
  border-radius: 12px;
  overflow: hidden;
}

/* ---------- 左栏 ---------- */
.wb-rail {
  border-right: 1px solid var(--wb-line);
  background: var(--dr-surface-2);
  padding: 12px 10px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.wb-rail-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11.5px;
  color: var(--wb-t3);
  padding: 2px 6px 10px;
  letter-spacing: 0.04em;
}
.wb-add {
  border: 1px solid var(--wb-line);
  background: var(--dr-surface);
  border-radius: 6px;
  width: 20px;
  height: 20px;
  line-height: 1;
  color: var(--wb-t2);
  cursor: pointer;
  font-size: 14px;
}
.wb-add:hover { border-color: var(--dr-line-hover); color: var(--wb-accent); }
.wb-ep {
  display: block;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  padding: 8px 10px;
  margin-bottom: 4px;
  cursor: pointer;
  font: inherit;
  font-size: 12.5px;
  color: var(--wb-t1);
  font-variant-numeric: tabular-nums;
  transition: border-color 0.14s, box-shadow 0.14s;
}
.wb-ep:hover { border-color: var(--dr-line-hover); }
.wb-ep.on {
  border-color: transparent;
  background: var(--dr-surface);
  box-shadow: inset 2px 0 0 var(--wb-accent);
  color: var(--wb-t1);
  font-weight: 600;
}
/* 分集下拉树：一级为集行，二级为本集操作 / 本集阶段 */
.wb-ep-node { margin-bottom: 3px; }
.wb-ep-item {
  border: 1px solid transparent;
  border-radius: 6px;
  transition: background 0.14s, border-color 0.14s;
}
.wb-ep-item:hover { border-color: var(--dr-line-hover); }
.wb-ep-item.on {
  background: var(--dr-surface);
  box-shadow: inset 2px 0 0 var(--wb-accent);
}
.wb-ep-item.open { border-color: var(--wb-line); }
.wb-ep-toggle {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  border: none;
  background: transparent;
  color: var(--wb-t1);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  padding: 7px 9px;
  cursor: pointer;
  text-align: left;
}
.wb-ep-item.on .wb-ep-toggle { font-weight: 600; }
.wb-ep-id { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-ep-arrow {
  flex: none;
  display: inline-block;
  font-size: 10px;
  line-height: 1;
  color: var(--wb-t3);
  transition: transform 0.14s;
}
.wb-ep-arrow.open { transform: rotate(90deg); color: var(--wb-accent); }
.wb-ep-now {
  flex: none;
  font-size: 10px;
  font-weight: 400;
  color: var(--wb-accent);
  background: var(--dr-sel-ring);
  border-radius: 3px;
  padding: 1px 5px;
}
.wb-ep-sub {
  margin: 3px 0 4px 9px;
  padding: 2px 0 4px 6px;
  border-left: 1px solid var(--wb-line);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.wb-sub-block { margin: 0 0 2px; padding: 0 0 4px; border-top: none; border-bottom: none; gap: 4px; }
.wb-sub-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  background: transparent;
  border: none;
  border-radius: 6px;
  font: inherit;
  cursor: pointer;
  padding: 6px 6px 6px 8px;
  text-align: left;
}
.wb-sub-hd:hover { background: var(--wb-line-2); color: var(--wb-t2); }
.wb-sub-hd-l { display: inline-flex; align-items: center; gap: 5px; }
.wb-sub-body { display: flex; flex-direction: column; gap: 5px; padding: 2px 0 4px; }
.wb-rail-empty { font-size: 12px; color: var(--wb-t3); padding: 10px 6px; }
.wb-rail-ft {
  margin-top: auto;
  padding-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
/* 集级批量操作：和分集列表相邻，与阶段内的「跑这一步」在视觉上分开 */
.wb-batch {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px 2px 10px;
  margin: 2px 0 4px;
  border-top: 1px solid var(--wb-line);
  border-bottom: 1px solid var(--wb-line);
}
.wb-batch-hd {
  font-size: 11.5px;
  color: var(--wb-t3);
  padding: 0 4px 2px;
  letter-spacing: 0.04em;
}
.wb-batch-opt {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--wb-t2);
  padding: 0 4px;
  white-space: nowrap;
  cursor: pointer;
}
/* 危险操作：单独一行并留出上边距，别和上面两个导航链接长一个样 */
.wb-rail-del { align-self: flex-start; margin-top: 8px; }
.wb-link {
  border: none;
  background: none;
  text-align: left;
  font-size: 11.5px;
  color: var(--wb-t2);
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 6px;
}
.wb-link:hover { background: var(--wb-line-2); color: var(--wb-accent); }

/* ---------- 主区 ---------- */
/* min-height:0 —— 让 .wb-main 允许被压缩到 1fr 行高以内，否则内容又会顶开
   行：顶栏 / 标签栏 / 内容（流水线或只读面板，各占满最后一行） */
.wb-main {
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  background: var(--dr-bg);
}
/* 流水线那一路：中栏（阶段头 · 编排 · 步骤 · 文档）+ 右栏（API · 注入） */
.wb-srcban {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 16px 10px;
  padding: 9px 12px;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.5;
}
.wb-srcban-t { font-weight: 500; white-space: nowrap; }
.wb-srcban-d { flex: 1; min-width: 0; color: var(--wb-t2); }
.wb-srcban.warn { border-color: var(--wb-warn); }
.wb-srcban.warn .wb-srcban-t { color: var(--wb-warn); }
.wb-srcban.ok .wb-srcban-t { color: var(--wb-ok); }
.wb-srcban-go {
  flex: none;
  border: 0.5px solid currentColor;
  background: transparent;
  color: inherit;
  border-radius: 6px;
  padding: 2px 8px;
  font-size: 12px;
  cursor: pointer;
}
.wb-srcban-go:hover { opacity: 0.8; }

.wb-pipe {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 296px;
  gap: 14px;
  padding: 0 16px 16px;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}
.wb-center {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}
/* 阶段头：一行放完「第几步 · 产出文件 · 字数 · 状态 · 技能」 */
.wb-shd {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 0 0 8px;
  flex: none;
  flex-wrap: wrap;
}
/* 两组：左边是「这一步是什么」，右边是「这一步用什么 + 集级动作」。
   原先六项平铺一行，阶段名、字数、技能名、集级按钮挤在一起没有主次。 */
.wb-shd-l { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; flex: 1 1 auto; min-width: 0; }
.wb-shd-r { display: flex; align-items: center; gap: 10px; flex: none; margin-left: auto; }
.wb-shd b { font-size: 13.5px; color: var(--wb-t1); }
.wb-shd-doc { font-size: 11.5px; color: var(--wb-t3); }
.wb-shd-n { font-size: 11.5px; color: var(--wb-t3); font-variant-numeric: tabular-nums; }
/* 技能版本 × 通过率：等宽数字，换版前后一眼可比 */
.wb-shd-rate { font-size: 11px; color: var(--wb-t3); font-variant-numeric: tabular-nums; opacity: 0.9; }
.wb-shd-st {
  font-size: 10.5px;
  border-radius: 6px;
  padding: 1px 7px;
  border: 1px solid var(--wb-line);
  color: var(--wb-t3);
}
.wb-shd-st.ok { color: var(--wb-ok); border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); }
.wb-shd-st.draft { color: var(--wb-warn); border-color: var(--dr-warn-bd); background: var(--dr-warn-bg); }
.wb-shd-st.ready { color: var(--wb-accent); border-color: var(--dr-sel-bd); }
.wb-shd-st.locked { opacity: 0.6; }
.wb-shd-skill {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--wb-t3);
  font-family: var(--font-mono, ui-monospace, monospace);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 220px;
}
.wb-err {
  border: 1px solid var(--dr-bad-bd);
  background: var(--dr-bad-bg);
  color: var(--dr-bad-text);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 12.5px;
  margin: 14px 16px 0;
}
.wb-empty {
  margin: 12px 16px;
  padding: 44px 40px;
  text-align: center;
  font-size: 13px;
  color: var(--wb-t3);
  border: 1px dashed var(--wb-line);
  border-radius: var(--dr-radius-lg, 16px);
  background: var(--dr-surface);
}
.wb-empty.sm { padding: 24px; font-size: 12px; }

.wb-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  background: var(--dr-surface);
  border-bottom: 1px solid var(--wb-line);
  position: relative;
  z-index: 2;
}
.wb-top-l { display: flex; align-items: center; gap: 9px; min-width: 0; flex-wrap: wrap; }
.wb-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex: none;
  color: var(--wb-t1);
}
.wb-brand-t { min-width: 0; }
.wb-brand-row { display: flex; align-items: baseline; gap: 7px; }
.wb-top h1 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0;
  color: var(--wb-t1);
  line-height: 1.2;
}
.wb-brand-sub {
  margin: 2px 0 0;
  font-size: 10.5px;
  color: var(--wb-t3);
  line-height: 1.2;
  white-space: nowrap;
}
.wb-chip {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-size: 11px;
  color: var(--wb-t3);
  background: transparent;
  border: 1px solid var(--wb-line);
  border-radius: 4px;
  padding: 1px 6px;
}
.wb-log {
  font-size: 12px;
  color: var(--wb-t3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 420px;
}

/* 项目下拉：与页面其它控件同一套描边/圆角，原生 select 但不土 */
.wb-proj {
  max-width: 230px;
  font: inherit;
  font-size: 11.5px;
  color: var(--wb-t2);
  background: var(--dr-surface);
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  padding: 4px 8px;
  cursor: pointer;
  outline: none;
}
.wb-proj:hover { border-color: var(--dr-line-hover); color: var(--wb-accent); }
.wb-proj:disabled { opacity: 0.6; cursor: progress; }

/* ---------- 标签栏 ---------- */
.wb-tabs {
  display: flex;
  gap: 2px;
  padding: 8px 16px 10px;
  border-bottom: 1px solid var(--wb-line-2);
  background: var(--dr-surface);
  overflow-x: auto;
}
.wb-tab {
  flex: none;
  border: 1px solid transparent;
  border-radius: 0;
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  color: var(--wb-t3);
  padding: 5px 10px;
  cursor: pointer;
  transition: color 0.15s, background 0.15s, box-shadow 0.15s;
}
.wb-tab:hover { color: var(--wb-t1); }
.wb-tab.on {
  color: var(--wb-t1);
  font-weight: 600;
  background: transparent;
  border-color: transparent;
  box-shadow: inset 0 -2px 0 var(--wb-accent);
}

/* 内嵌面板：独占最后一行，自己内部滚动 */
.wb-panel {
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
/*
  面板根节点撑满这一格。
  ★ DramaBoardPanel 的根节点是 <n-config-provider>（渲染成一个块级 div），
  不是 .dp 本身。以前只写了 `.wb-panel > .dp`，这个选择器匹配不到被包了一层的 .dp，
  于是 .dp 的 height:100% 退化成 auto → 被内容撑到比 .wb-panel 还高，
  多出来的底部被 .wb-panel 的 overflow:hidden 裁掉；而 .dp-main 因为自己也被撑高，
  clientHeight === scrollHeight，根本滚不动 —— 表现为「原文/拆解拉不到最低端」。
  这里让包装层也进入弹性布局，并把它拉满，里面的 .dp 才能拿到确定的高度。
*/
.wb-panel > :deep(*) {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
.wb-panel :deep(.n-config-provider) {
  display: flex;
  flex-direction: column;
}
.wb-panel :deep(.n-config-provider > .dp),
.wb-panel > :deep(.dp),
.wb-panel > :deep(.dm) {
  flex: 1 1 auto;
  min-height: 0;
}

/* 原著页：书级汇总 / 分集地图摘要条 + 内嵌章节面板 */
.wb-source {
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.wb-source > .wb-panel {
  flex: 1 1 auto;
  min-height: 0;
}
.wb-book {
  flex: none;
  margin: 0 16px 10px;
  padding: 9px 12px;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  background: var(--dr-surface-2, transparent);
  font-size: 12px;
  line-height: 1.5;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.wb-book-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.wb-book-hd { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1; min-width: 0; }
.wb-book-hd b { color: var(--wb-t1); font-size: 12.5px; }
.wb-book-tag {
  padding: 1px 6px;
  border-radius: 6px;
  border: 0.5px solid currentColor;
  color: var(--wb-t3);
  font-size: 11px;
  white-space: nowrap;
}
.wb-book-tag.running { color: var(--wb-accent); }
.wb-book-tag.done { color: var(--wb-ok); }
.wb-book-tag.error { color: var(--wb-warn); }
.wb-book-tag.stopped, .wb-book-tag.interrupted { color: var(--wb-warn); }
.wb-book-prog { color: var(--wb-t2); font-variant-numeric: tabular-nums; }
.wb-book-muted { color: var(--wb-t3); font-size: 11.5px; min-width: 0; }
.wb-book-act { display: flex; align-items: center; gap: 6px; flex: none; }
.wb-book-btn {
  border: 0.5px solid var(--wb-line);
  background: transparent;
  color: var(--wb-t2);
  border-radius: 6px;
  padding: 3px 9px;
  font-size: 12px;
  cursor: pointer;
}
.wb-book-btn:hover:not(:disabled) { background: var(--wb-line-2); color: var(--wb-t1); }
.wb-book-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.wb-book-btn.go { color: var(--wb-accent); border-color: currentColor; }
.wb-book-btn.stop { color: var(--wb-warn); border-color: currentColor; }
.wb-book-row2 { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.wb-book-chip {
  padding: 1px 7px;
  border-radius: 6px;
  border: 0.5px solid var(--wb-line);
  color: var(--wb-t3);
  font-size: 11px;
  white-space: nowrap;
}
.wb-book-chip.ok { color: var(--wb-ok); border-color: currentColor; }
.wb-book-msg { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--wb-t2); }
.wb-book-msg .bad { color: var(--wb-warn); }
.wb-book-msg .warn { color: var(--wb-t3); }

/* ---------- 流水线编排条 ---------- */
.wb-orch {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 0 9px;
  flex-wrap: wrap;
  /* 弹性列里高度固定：不加这一条，文档一长这几行会被按比例压扁 */
  flex: none;
}
/* 左：主操作（跑这一步 + 停止）；批量操作在左栏集级区 */
.wb-orch-act { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
/* 右：本次运行的额外指令。用 auto 推到右边，窄屏换行后也不会孤零零卡在中间 */
.wb-orch-opt {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 240px;
  min-width: 200px;
  max-width: 460px;
  margin-left: auto;
}
.wb-orch-opt .wb-instr { flex: 1 1 auto; min-width: 130px; }
/* 额外指令：一行窄输入，不抢文档区的地方 */
.wb-instr {
  flex: 1 1 160px;
  min-width: 120px;
  font: inherit;
  font-size: 11.5px;
  color: var(--wb-t1);
  background: var(--dr-surface);
  border: 1px solid var(--wb-line);
  border-radius: 7px;
  padding: 4px 8px;
  outline: none;
}
.wb-instr:focus { border-color: var(--dr-sel-bd); }
.wb-instr:disabled { opacity: 0.6; }
.wb-orch-busy {
  font-size: 11px;
  color: var(--wb-warn);
  border: 1px solid var(--dr-warn-bd);
  background: var(--dr-warn-bg);
  border-radius: 6px;
  padding: 2px 8px;
}
.wb-orch-last {
  font-size: 11px;
  color: var(--wb-t2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 260px;
}

/* 覆盖确认条：不能只是一行小字，必须一眼看出「停了，等你点这里」 */
.wb-ask {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  flex: none;
  margin: 0 0 10px;
  padding: 10px 12px;
  border: 1px solid var(--dr-warn-bd);
  background: var(--dr-warn-bg);
  border-radius: 10px;
}
.wb-ask-t {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 200px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--dr-warn-text);
}
.wb-ask-t strong { font-size: 12.5px; }
.wb-ask-act { display: flex; align-items: center; gap: 6px; flex: none; flex-wrap: wrap; }
/* 门禁卡点：整条醒目提示，把原因与两条出路都摆出来，别让用户猜 */
.wb-block { align-items: flex-start; }
.wb-block .wb-ask-t { gap: 4px; }
.wb-block-busy { font-weight: 400; opacity: 0.85; }
.wb-block-reasons { font-size: 11.5px; line-height: 1.55; opacity: 0.95; word-break: break-word; }
.wb-block-iss {
  list-style: none;
  margin: 2px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 11.5px;
  line-height: 1.5;
}
.wb-block-iss li { word-break: break-word; }
.wb-block-iss code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.12);
  margin-right: 4px;
}
.wb-block-ref { opacity: 0.8; margin-right: 4px; }
.wb-block-iss em { font-style: normal; opacity: 0.85; margin-left: 4px; }
.wb-block-more, .wb-block-tip { font-size: 11px; opacity: 0.8; }
.wb-block-tip { display: block; margin-top: 2px; }

/* 本次运行的步骤流水 */
.wb-steps {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 0 0 10px;
  flex: none;
}
.wb-pstep {
  font-size: 11px;
  border-radius: 6px;
  padding: 3px 8px;
  border: 1px solid var(--wb-line);
  background: var(--dr-surface);
  color: var(--wb-t2);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.wb-pstep.ok { color: var(--dr-ok-text); border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); }
.wb-pstep.bad { color: var(--dr-bad-text); border-color: var(--dr-bad-bd); background: var(--dr-bad-bg); }
.wb-pstep.cur { color: var(--wb-accent); border-color: var(--dr-sel-bd); background: var(--dr-sel-ring); }
.wb-pstep.skip { color: var(--wb-t3); border-style: dashed; background: transparent; }
/* block_reason 是3–5 句长文，而 .wb-pstep 默认 nowrap —— 会撑成一条超长胶囊。
   截到两行保留"发生了什么"，全文放 title（摸排 P1-8）。 */
.wb-pstep.note.warn {
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  max-width: 64ch;
  line-height: 1.5;
  cursor: help;
}
.wb-pstep.note.ok { color: var(--dr-ok-text); border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); }
.wb-pstep.note.info { color: var(--dr-info-text); border-color: var(--dr-info-bd); background: var(--dr-info-bg); }
.wb-pstep.note.warn { color: var(--dr-warn-text); border-color: var(--dr-warn-bd); background: var(--dr-warn-bg); }
.wb-pstep.note.bad { color: var(--dr-bad-text); border-color: var(--dr-bad-bd); background: var(--dr-bad-bg); }
.wb-pstep.ask {
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  color: var(--dr-warn-text);
  border-color: var(--dr-warn-bd);
  background: var(--dr-warn-bg);
}
.wb-pstep.ask:hover { border-color: var(--wb-warn); }
.wb-pstep-link { margin-left: 6px; color: var(--wb-accent); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }

/* ---------- 阶段轨道 ---------- */
/* 左栏竖排阶段（草图的「本集阶段」）：细行 + 左侧色条，一眼看完八步 */
.wb-rail-hd2 { margin-top: 14px; }
.wb-rail-n { font-size: 10.5px; color: var(--wb-t3); font-variant-numeric: tabular-nums; }
.wb-stg {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--wb-t2);
  padding: 5px 7px;
  cursor: pointer;
  text-align: left;
  transition: background 0.12s, border-color 0.12s;
}
.wb-stg:hover { background: var(--wb-line-2); }
.wb-stg.on { background: var(--dr-sel-ring); border-color: var(--dr-sel-bd); color: var(--wb-t1); }
.wb-stg-d {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--wb-t3);
}
.wb-stg-n { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-stg-s { flex: none; font-size: 10px; color: var(--wb-t3); }
.wb-stg.ok .wb-stg-d { background: var(--wb-ok); }
.wb-stg.ok .wb-stg-s { color: var(--wb-ok); }
.wb-stg.draft .wb-stg-d { background: var(--wb-warn); }
.wb-stg.draft .wb-stg-s { color: var(--wb-warn); }
.wb-stg.ready .wb-stg-d { background: var(--wb-accent); }
.wb-stg.ready .wb-stg-s { color: var(--wb-accent); }
.wb-stg.locked { opacity: 0.55; }
/* 阶段上「还有几条必须改」的小红点：只在该阶段跑过门禁、且确实有 blocker 时出现 */
.wb-stg-i {
  flex: none;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--dr-bad-text);
  color: var(--dr-surface);
  font-size: 9.5px;
  font-weight: 500;
  line-height: 15px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
/* ---------- 主体 ---------- */
/* 文档区：吃掉中栏剩下的全部高度，内部自己滚。
   必须有不透明底色 —— 页面底下是星尘动画，透出来整块看起来是脏的。 */
.wb-doc {
  border: 1px solid var(--wb-line);
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  flex: 1 1 0;
  background: var(--dr-surface);
}

/* ---------- 右栏卡片：外部 API / 这一步注入 ---------- */
.wb-side {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow-y: auto;
}
.wb-card {
  border: 1px solid var(--wb-line);
  border-radius: var(--dr-radius-md, 12px);
  background: var(--dr-surface);
  padding: 12px;
  flex: none;
  box-shadow: var(--wb-elev-1);
}
.wb-card-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 7px;
  border-bottom: 1px solid var(--wb-line-2);
  margin-bottom: 8px;
}
.wb-card-hd b { font-size: 12.5px; color: var(--wb-t1); }
.wb-card-tag {
  font-size: 10px;
  color: var(--wb-t3);
  border: 1px solid var(--wb-line);
  border-radius: 6px;
  padding: 1px 7px;
  font-family: var(--font-mono, ui-monospace, monospace);
}
.wb-card-tag.ok { color: var(--wb-ok); border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); }
.wb-card-tag.bad { color: var(--wb-bad); border-color: var(--dr-bad-bd); background: var(--dr-bad-bg); }
.wb-kv {
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr);
  gap: 5px 8px;
  margin: 0;
  font-size: 11.5px;
}
.wb-kv dt { color: var(--wb-t3); }
.wb-kv dd {
  margin: 0;
  color: var(--wb-t1);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.wb-kv-s { color: var(--wb-t3); font-size: 10.5px; }
/* 原著分析推荐：结论一眼可读，理由收进 title 并省略——速览卡不该被一句话撑爆 */
.wb-kv-rec { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.wb-kv-rec .wb-kv-s {
  flex-basis: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 「默认」小标：这一项服务器没有配置过，用的是代码里的默认值 */
.wb-kv-def {
  margin-left: 6px;
  padding: 0 5px;
  border: 1px solid var(--wb-line);
  border-radius: 6px;
  color: var(--wb-t3);
  font-size: 10px;
  white-space: nowrap;
}
.wb-card-act { display: flex; gap: 4px; margin-top: 8px; }
.wb-card-note { font-size: 10.5px; color: var(--wb-t3); margin: 8px 0 0; line-height: 1.6; }
.wb-card-act {
  margin-left: auto;
  padding: 0 8px;
  height: 20px;
  border: 1px solid var(--wb-line);
  border-radius: 6px;
  background: transparent;
  color: var(--wb-t2);
  font-size: 10.5px;
  cursor: pointer;
}
.wb-card-act:disabled { cursor: default; opacity: 0.6; }
.wb-card-link {
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  color: var(--wb-accent);
  cursor: pointer;
}
.wb-card-link:hover { text-decoration: underline; }
.wb-kv-bad { color: var(--wb-bad, #e5484d); font-size: 10.5px; }
.wb-card-empty { font-size: 11.5px; color: var(--wb-t3); padding: 6px 0; }
.wb-probe-ok { font-size: 10.5px; color: var(--wb-ok); margin: 8px 0 0; line-height: 1.6; }
.wb-probe-at { font-size: 10.5px; color: var(--wb-t3); margin: 4px 0 0; line-height: 1.6; }

/* ---------- 切换令牌的下拉面板 ---------- */
/* 下拉面板以操作行为定位基准：右栏自身可滚动，会剪掉伸出它边界的部分，
   所以面板不能比操作行更宽，也不能向左或向右探出卡片 */
.wb-card-act { position: relative; }
.wb-switch-lock { align-self: center; margin-left: auto; }
.wb-switch {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(100% + 6px);
  z-index: 30;
  padding: 8px;
  border: 1px solid var(--wb-line);
  border-radius: var(--dr-radius-md, 12px);
  background: var(--dr-surface-hi);
  box-shadow: var(--wb-elev-2);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.wb-switch-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 0 2px 4px;
  font-size: 11.5px;
  color: var(--wb-t1);
}
.wb-switch-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
  padding: 7px 8px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--wb-t1);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.wb-switch-item:hover:not(:disabled) { background: var(--dr-surface-3); }
.wb-switch-item.on { border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); }
.wb-switch-item.busy { opacity: 0.6; cursor: progress; }
.wb-switch-item:disabled { cursor: default; }
.wb-switch-name {
  flex: none;
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wb-switch-model {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--wb-t3);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10.5px;
}
.wb-switch-reset {
  margin-top: 4px;
  padding: 6px 8px;
  border: 1px dashed var(--wb-line);
  border-radius: 8px;
  background: transparent;
  color: var(--wb-t2);
  font: inherit;
  font-size: 11.5px;
  text-align: left;
  cursor: pointer;
}
.wb-switch-reset:hover:not(:disabled) { color: var(--wb-bad); border-color: var(--dr-bad-bd); }
.wb-switch-reset:disabled { opacity: 0.6; cursor: default; }
.wb-probe-err {
  font-size: 10.5px;
  color: var(--wb-bad);
  margin: 8px 0 0;
  line-height: 1.6;
  word-break: break-word;
  max-height: 72px;
  overflow: hidden;
}
.wb-dep {
  display: inline-block;
  font-size: 10.5px;
  border-radius: 6px;
  padding: 1px 7px;
  margin-right: 4px;
  border: 1px solid var(--wb-line);
  color: var(--wb-t3);
}
.wb-dep.ok { color: var(--wb-ok); border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); }
.wb-doc-live { color: var(--wb-accent); }
.wb-doc-live-link {
  border: none;
  background: none;
  padding: 0;
  font-size: 11px;
  color: var(--wb-accent);
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.wb-doc-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 9px;
  border-bottom: 1px solid var(--wb-line-2);
}
.wb-doc-t { display: flex; align-items: baseline; gap: 8px; font-size: 13px; color: var(--wb-t1); }
.wb-doc-t span { font-size: 11px; color: var(--wb-t3); }
.wb-doc-n { font-variant-numeric: tabular-nums; }
.wb-doc-act { display: flex; gap: 2px; }
.wb-hint {
  font-size: 11.5px;
  color: var(--wb-t3);
  margin: 9px 0 0;
  line-height: 1.6;
}
.wb-editor {
  flex: 1;
  min-height: 260px;
  margin-top: 10px;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  padding: 11px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--wb-t1);
  resize: vertical;
  outline: none;
}
.wb-editor:focus { border-color: var(--wb-accent); }
/* 空状态：不是一句孤零零的话，而是「这是哪一步 + 卡在哪 + 现在能做什么」 */
.wb-blank {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 240px;
  padding: 48px 24px;
  text-align: center;
  color: var(--wb-t3);
}
.wb-blank-mark {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: var(--wb-line);
  color: var(--wb-t3);
  opacity: 0.75;
}
.wb-blank-t { margin: 0; font-size: 15px; font-weight: 600; color: var(--wb-t1); }
.wb-blank p { margin: 0; font-size: 13px; }
.wb-blank-s { font-size: 12.5px; line-height: 1.8; max-width: 460px; }
.wb-blank-deps {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  justify-content: center;
}
.wb-blank-deps-k { font-size: 11px; opacity: 0.75; }
.wb-blank-dep {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--wb-line);
  border-radius: 6px;
  background: transparent;
  color: var(--wb-t2);
  font-size: 12px;
  cursor: pointer;
}
.wb-blank-dep:hover { background: var(--wb-line); }
.wb-blank-dep em { font-style: normal; font-size: 11px; color: var(--wb-t3); }
.wb-blank-act { display: flex; gap: 8px; margin-top: 4px; }

/* Markdown 渲染 */
.wb-md { margin-top: 10px; font-size: 13px; line-height: 1.85; color: var(--wb-t1); }
.wb-md :deep(h1) { font-size: 16px; margin: 16px 0 10px; font-weight: 650; }
.wb-md :deep(h2) { font-size: 14px; margin: 14px 0 8px; font-weight: 620; }
.wb-md :deep(h3) { font-size: 13px; margin: 12px 0 6px; font-weight: 600; }
.wb-md :deep(p) { margin: 0 0 9px; }
.wb-md :deep(ul),
.wb-md :deep(ol) { margin: 0 0 10px; padding-left: 20px; }
.wb-md :deep(li) { margin-bottom: 4px; }
.wb-md :deep(code) {
  background: var(--wb-line-2);
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 11.5px;
}
.wb-md :deep(pre) {
  background: var(--dr-pre-bg);
  color: var(--dr-text-code);
  padding: 11px 12px;
  border-radius: 8px;
  overflow-x: auto;
  font-size: 12px;
}
.wb-md :deep(pre code) { background: none; color: inherit; padding: 0; }
.wb-md :deep(blockquote) {
  margin: 0 0 10px;
  padding-left: 11px;
  border-left: 3px solid var(--wb-line);
  color: var(--wb-t2);
}

/* 门禁 */
.wb-gate {
  margin-top: 12px;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  padding: 9px 11px;
  font-size: 12px;
  line-height: 1.7;
}
.wb-gate.ok { border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); color: var(--dr-ok-text); }
.wb-gate.bad { border-color: var(--dr-bad-bd); background: var(--dr-bad-bg); color: var(--dr-bad-text); }
.wb-gate-hd { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wb-gate-cnt {
  padding: 0 6px;
  border-radius: 9px;
  background: var(--dr-bad-text);
  color: var(--dr-surface);
  font-size: 10.5px;
  line-height: 17px;
  font-variant-numeric: tabular-nums;
}
.wb-gate-cnt.soft { background: transparent; color: inherit; border: 1px solid currentColor; opacity: 0.75; }
/* 纯文本兜底（老项目的 meta 里没有 issues 字段） */
.wb-gate-plain { margin: 6px 0 0; padding-left: 18px; }

/* 结构化问题单：编号 + 定位 + 消息 + 改法。
   底色用不透明的 --dr-surface：门禁框本身是红/绿底，问题单要在两种底上都读得清。 */
.wb-iss { margin: 8px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 7px; }
.wb-iss > li {
  padding: 7px 9px;
  border-radius: 6px;
  background: var(--dr-surface);
  border: 1px solid var(--wb-line);
  color: var(--wb-t1);
}
.wb-iss.soft > li { opacity: 0.86; }
.wb-iss-hd { display: flex; align-items: center; gap: 6px; margin-bottom: 3px; flex-wrap: wrap; }
.wb-iss-id {
  padding: 0 5px;
  border-radius: 4px;
  background: var(--wb-line-2);
  color: var(--wb-t2);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10px;
  line-height: 16px;
}
.wb-iss-ref {
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10.5px;
  color: var(--wb-accent);
}
.wb-iss-msg { line-height: 1.6; overflow-wrap: anywhere; }
.wb-iss-fix { margin-top: 4px; font-size: 11.5px; color: var(--wb-t2); overflow-wrap: anywhere; }
.wb-gate-miss { margin: 7px 0 0; font-size: 11px; color: var(--wb-t2); line-height: 1.55; }

/* ---------- 流式正文（生成时代替文档区显示） ---------- */
.wb-stream {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  background: var(--dr-surface);
  overflow: hidden;
  display: flex;
}
.wb-stream-pin {
  position: absolute;
  right: 14px;
  bottom: 12px;
  border: 1px solid var(--wb-line);
  background: var(--wb-accent);
  color: var(--wb-btn-fg);
  border-radius: 6px;
  font-size: 11px;
  padding: 4px 10px;
  cursor: pointer;
  box-shadow: var(--wb-elev-1);
}
.wb-stream-pin:hover { filter: brightness(1.06); }
.wb-stream-b {
  padding: 9px 10px;
  font-size: 12.5px;
  line-height: 1.85;
  color: var(--wb-t1);
  word-break: break-word;
  overflow-y: auto;
  flex: 1 1 auto;
  margin-top: 0;
}

/* 可复制提示词块：复制 / 中文翻译操作条 + 中文译文（v-html 内部，用 :deep 命中） */
.wb-md :deep(.wb-prompt) { margin: 0 0 10px; }
.wb-md :deep(.wb-prompt-bar) {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin: 0 0 4px;
}
.wb-md :deep(.wb-prompt-btn) {
  border: 1px solid var(--wb-line);
  background: var(--dr-surface);
  color: var(--wb-t2);
  border-radius: 6px;
  font-size: 11px;
  line-height: 1.2;
  padding: 3px 9px;
  cursor: pointer;
}
.wb-md :deep(.wb-prompt-btn:hover) { color: var(--wb-accent); border-color: var(--wb-accent); }
.wb-md :deep(.wb-prompt-btn:disabled) { opacity: 0.6; cursor: default; }
.wb-md :deep(.wb-prompt-btn[hidden]) { display: none; }
.wb-md :deep(.wb-prompt-body blockquote) { margin: 0; padding-left: 11px; }
.wb-md :deep(.wb-prompt-tr) {
  margin: 6px 0 2px;
  padding: 7px 10px;
  border: 1px dashed var(--wb-line);
  border-radius: 6px;
  background: var(--dr-surface-2);
  color: var(--wb-t1);
  font-size: 12px;
  line-height: 1.75;
}
.wb-md :deep(.wb-prompt-tr[hidden]) { display: none; }
.wb-md :deep(.wb-prompt-tr.err) {
  border-color: var(--dr-bad-bd);
  background: var(--dr-bad-bg);
  color: var(--dr-bad-text);
}
.wb-md :deep(.wb-prompt-tr-h) { font-size: 10.5px; color: var(--wb-t3); margin-bottom: 4px; display: flex; align-items: center; gap: 6px; }
.wb-md :deep(.wb-prompt-tr-spin) {
  display: inline-block;
  width: 10px;
  height: 10px;
  border: 1.5px solid var(--wb-line);
  border-top-color: var(--wb-accent);
  border-radius: 50%;
  animation: wb-tr-spin-anim 0.9s linear infinite;
  flex-shrink: 0;
}
@keyframes wb-tr-spin-anim { to { transform: rotate(360deg); } }
.wb-md :deep(.wb-prompt-tr-b) { white-space: pre-wrap; word-break: break-word; }

.wb-fl { display: flex; flex-direction: column; gap: 5px; }
.wb-fl > span { font-size: 12px; color: var(--wb-t2); }
.wb-foot { display: flex; justify-content: flex-end; gap: 8px; }
.wb-del-t { font-size: 13px; color: var(--wb-t1); line-height: 1.8; margin: 0; }
.wb-rerun-t { font-size: 13px; color: var(--wb-t1); line-height: 1.8; margin: 0 0 8px; }
.wb-rerun-note {
  font-size: 12px;
  color: var(--wb-t2);
  line-height: 1.75;
  margin: 0;
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px dashed var(--wb-line);
  background: var(--dr-surface-2);
}
.wb-rerun-err { font-size: 12px; color: var(--dr-bad-text); margin: 8px 0 0; }
/* ---------- 顶栏导演风格：胶囊按钮，点开弹层点选（与工坊新建表单一致） ---------- */
.wb-style-pick {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: inherit;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--wb-t1);
  background: var(--dr-surface);
  border: 1px solid var(--wb-line);
  border-radius: 6px;
  padding: 4px 10px 4px 9px;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.14s, box-shadow 0.14s;
}
.wb-style-pick:hover {
  border-color: var(--wb-accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--wb-accent) 16%, transparent);
}
.wb-style-k { font-size: 10.5px; color: var(--wb-t3); }
.wb-style-v {
  max-width: 132px;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 600;
  color: var(--wb-t1);
}
.wb-style-pick em {
  font-style: normal;
  font-size: 10.5px;
  color: var(--wb-accent);
}
.wb-style-auto-v { max-width: 210px; }
.wb-kv-auto {
  margin-top: 4px;
  padding: 6px 8px;
  border-radius: 7px;
  background: var(--dr-surface-2);
  border: 1px dashed var(--wb-line);
  line-height: 1.55;
}
.wb-kv-auto-main { font-size: 12px; font-weight: 600; color: var(--wb-t1); }
.wb-kv-auto-reason {
  margin-top: 3px;
  font-size: 11px;
  color: var(--wb-t2);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* ---------- 记忆标签 ---------- */
.wb-mem { display: grid; grid-template-columns: 230px minmax(0, 1fr); gap: 14px; padding: 14px 18px 24px; height: 100%; min-height: 0; overflow: hidden; }
.wb-mem-side { display: flex; flex-direction: column; gap: 7px; overflow-y: auto; padding-right: 4px; }
.wb-mem-hd { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.wb-mem-hd b { font-size: 13px; color: var(--wb-t1); }
.wb-mem-hd span { font-size: 11px; color: var(--wb-t3); }
.wb-mem-file { text-align: left; border: 1px solid var(--wb-line); border-radius: 8px; background: var(--dr-surface); padding: 8px 10px; cursor: pointer; display: flex; flex-direction: column; gap: 3px; }
.wb-mem-file:hover { border-color: var(--dr-line-hover); }
.wb-mem-file.on { border-color: var(--wb-accent); background: var(--dr-surface-2); box-shadow: none; }
.wb-mem-file-top { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; }
.wb-mem-file-top b { font-size: 12.5px; color: var(--wb-t1); }
.wb-mem-file-top em { font-style: normal; font-size: 10.5px; color: var(--wb-t3); font-variant-numeric: tabular-nums; }
.wb-mem-file small { font-size: 10.5px; color: var(--wb-t3); line-height: 1.4; }
.wb-mem-tip { margin: 0; font-size: 10.5px; color: var(--wb-t3); line-height: 1.5; }
.wb-mem-main { display: flex; flex-direction: column; min-height: 0; gap: 10px; }
.wb-mem-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wb-mem-bar b { font-size: 13.5px; color: var(--wb-t1); }
.wb-mem-fn { font-size: 11.5px; color: var(--wb-t3); font-family: ui-monospace, monospace; }
.wb-mem-dirty { font-size: 11px; color: var(--wb-ok); }
.wb-mem-dirty.on { color: var(--dr-warn-text); }
.wb-mem-spacer { flex: 1; }
.wb-mem-edit { flex: 1 1 auto; min-height: 220px; width: 100%; resize: vertical; border: 1px solid var(--wb-line); border-radius: 9px; background: var(--dr-surface); color: var(--wb-t1); padding: 12px 12px; font-size: 12.5px; line-height: 1.75; font-family: ui-monospace, "SFMono-Regular", Consolas, monospace; outline: none; }
.wb-mem-edit:focus { border-color: var(--wb-accent); }
.wb-mem-check { border: 1px solid var(--wb-line); border-radius: 9px; background: var(--dr-surface); padding: 10px 12px; max-height: 230px; overflow-y: auto; }
.wb-mem-check-hd { display: flex; align-items: baseline; gap: 8px; margin-bottom: 6px; }
.wb-mem-check-hd b { font-size: 12.5px; color: var(--wb-t1); }
.wb-mem-check-hd .ok { color: var(--wb-ok); font-size: 11.5px; }
.wb-mem-check-hd .bad { color: var(--wb-bad); font-size: 11.5px; }
.wb-mem-items { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 4px 12px; }
.wb-mem-item { display: flex; gap: 6px; align-items: flex-start; font-size: 11.5px; color: var(--wb-t2); line-height: 1.5; }
.wb-mem-item i { flex: none; font-style: normal; width: 15px; height: 15px; line-height: 15px; text-align: center; border-radius: 50%; background: var(--dr-ok-bg); color: var(--dr-ok-text); font-size: 10px; margin-top: 1px; }
.wb-mem-item.bad i { background: var(--dr-bad-bg); color: var(--dr-bad-text); }
.wb-mem-item.warn i { background: var(--dr-warn-bg); color: var(--dr-warn-text); }
.wb-mem-item span { min-width: 0; }
.wb-mem-item b { color: var(--wb-t1); margin-right: 6px; font-weight: 600; }
.wb-mem-empty { font-size: 11.5px; color: var(--wb-t3); }

/* ---------- 审查标签 ---------- */
.wb-rev { padding: 14px 18px 24px; overflow-y: auto; height: 100%; box-sizing: border-box; }
.wb-rev-hd { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
.wb-rev-hd-l { display: flex; align-items: center; gap: 8px; }
.wb-rev-hd-l b { font-size: 14px; color: var(--wb-t1); }
.wb-rev-doc { font-size: 11.5px; color: var(--wb-t3); font-family: ui-monospace, monospace; }
.wb-rev-concl { font-size: 11.5px; font-weight: 700; padding: 2px 9px; border-radius: 6px; border: 1px solid var(--wb-line); }
.wb-rev-concl.ok { color: var(--dr-ok-text); border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); }
.wb-rev-concl.warn { color: var(--dr-warn-text); border-color: var(--dr-warn-bd); background: var(--dr-warn-bg); }
.wb-rev-concl.bad { color: var(--dr-bad-text); border-color: var(--dr-bad-bd); background: var(--dr-bad-bg); }
.wb-rev-hd-r { display: flex; gap: 8px; }
.wb-rev-meta { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 11.5px; color: var(--wb-t2); margin-bottom: 12px; }
.wb-rev-cards { display: flex; flex-direction: column; gap: 9px; }
.wb-rev-card { border: 1px solid var(--wb-line); border-left: 3px solid var(--wb-line); border-radius: 8px; background: var(--dr-surface); padding: 10px 12px; }
.wb-rev-card.lv-blocker { border-left-color: var(--dr-bad-text); }
.wb-rev-card.lv-major { border-left-color: var(--dr-warn-text); }
.wb-rev-card.lv-minor { border-left-color: var(--dr-info-text); }
.wb-rev-card.lv-note { border-left-color: var(--wb-t3); }
.wb-rev-card header { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.wb-rev-card header b { font-size: 12.5px; color: var(--wb-t1); }
.wb-rev-lv { font-size: 10.5px; font-weight: 500; padding: 1px 7px; border-radius: 6px; background: var(--wb-line-2); color: var(--wb-t2); }
.wb-rev-card dl { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 4px 10px; margin: 0; font-size: 12px; line-height: 1.65; }
.wb-rev-card dt { color: var(--wb-t3); }
.wb-rev-card dd { margin: 0; color: var(--wb-t1); word-break: break-word; }
.wb-rev-raw { margin-top: 14px; border-top: 1px dashed var(--wb-line); padding-top: 10px; }
.wb-rev-raw summary { cursor: pointer; font-size: 12px; color: var(--wb-t2); }
.wb-doc-md { font-size: 12.5px; line-height: 1.75; color: var(--wb-t1); margin-top: 8px; }
.wb-btn {
  border: 1px solid var(--wb-line);
  background: var(--dr-surface);
  color: var(--wb-t2);
  border-radius: 6px;
  font-size: 12px;
  padding: 5px 12px;
  cursor: pointer;
  transition: color 0.15s, border-color 0.15s, filter 0.15s, transform 0.12s;
}
.wb-btn:hover:not(:disabled) { color: var(--wb-t1); border-color: var(--dr-line-hover); }
.wb-btn.primary {
  background: var(--wb-btn-bg);
  border-color: transparent;
  color: var(--wb-btn-fg);
}
.wb-btn.primary:hover:not(:disabled) { color: var(--wb-btn-fg); opacity: 0.86; }
.wb-btn:disabled { opacity: .5; cursor: not-allowed; }

.wb-mini-bar {
  height: 4px;
  border-radius: 2px;
  background: var(--wb-line-2);
  overflow: hidden;
  margin: 2px 0 8px;
}
.wb-mini-bar i {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--wb-accent);
  transition: width 0.25s;
}

/* ---------- 弹层内主题变量兜底（n-modal teleport 到 body，取不到 .wb 上的变量） ---------- */
.wb-modal {
  --wb-line: var(--dr-line);
  --wb-line-2: var(--dr-line-2);
  --wb-t1: var(--dr-text-1);
  --wb-t2: var(--dr-text-2);
  --wb-t3: var(--dr-text-3);
  --wb-accent: var(--dr-accent);
  --wb-ok: var(--dr-ok);
  --wb-warn: var(--dr-warn);
  --wb-bad: var(--dr-bad);
  color: var(--wb-t1);
}

/* ---------- 阶段配图面板 ---------- */
.wb-img {
  flex: none;
  border: 1px solid var(--wb-line);
  border-radius: 10px;
  background: var(--dr-surface);
  padding: 10px 12px;
  margin-top: 10px;
  max-height: 46vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}
.wb-img-hd { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.wb-img-hd b { font-size: 12.5px; color: var(--wb-t1); }
.wb-img-tip { font-size: 11px; color: var(--wb-t3); }
.wb-img-model {
  margin-left: auto;
  font-size: 10.5px;
  border: 1px solid var(--wb-line);
  border-radius: 6px;
  padding: 1px 8px;
  color: var(--wb-t3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 260px;
}
.wb-img-model.ok { color: var(--wb-ok); border-color: var(--dr-ok-bd); background: var(--dr-ok-bg); }
.wb-img-empty {
  font-size: 11.5px;
  color: var(--wb-t3);
  border: 1px dashed var(--wb-line);
  border-radius: 8px;
  padding: 10px 12px;
  line-height: 1.7;
}
.wb-img-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wb-img-entry { max-width: 320px; font-size: 11.5px; }
.wb-img-prompt {
  width: 100%;
  box-sizing: border-box;
  resize: vertical;
  min-height: 54px;
  font: inherit;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--wb-t1);
  background: var(--dr-surface-2);
  border: 1px solid var(--wb-line);
  border-radius: 7px;
  padding: 6px 9px;
  outline: none;
}
.wb-img-prompt:focus { border-color: var(--dr-sel-bd); }
.wb-img-act { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.wb-h3-banner { margin: 10px 0; padding: 8px 12px; border: 1px solid var(--wb-line); border-left: 3px solid #4f8ef7; border-radius: 8px; background: var(--dr-surface-2); color: var(--wb-t2); font-size: 12px; line-height: 1.6; }
.wb-img-cands { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.wb-img-errbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  margin-bottom: 10px;
  border: 1px solid var(--dr-bad-bd);
  border-radius: 8px;
  background: var(--dr-bad-bg);
  color: var(--dr-bad-text);
  font-size: 12px;
  line-height: 1.6;
}
.wb-img-errbar-txt { flex: 1; min-width: 0; word-break: break-word; }
.wb-img-pending {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  margin-bottom: 10px;
  border: 1px dashed var(--wb-line);
  border-radius: 8px;
  background: var(--dr-surface-2);
  color: var(--wb-t2);
  font-size: 12px;
}
.wb-img-recent { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; margin-bottom: 12px; }
.wb-img-recent-item {
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  padding: 6px;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  background: var(--dr-surface-2);
  color: var(--wb-t2);
  cursor: pointer;
}
.wb-img-recent-item:hover:not(:disabled) { border-color: var(--dr-sel-bd); }
.wb-img-recent-item.active { border-color: var(--dr-sel-bd); }
.wb-img-recent-item:disabled { cursor: not-allowed; opacity: 0.7; }
.wb-img-recent-thumbs { display: flex; gap: 3px; flex-shrink: 0; min-height: 42px; align-items: center; }
.wb-img-recent-thumbs img { width: 48px; height: 42px; object-fit: cover; border-radius: 4px; }
.wb-img-recent-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 11px; }
.wb-img-recent-meta b, .wb-img-recent-meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--wb-t2); }
.wb-img-cand {
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  overflow: hidden;
  background: var(--dr-surface-2);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  transition: border-color 0.14s, box-shadow 0.14s;
}
.wb-img-cand.sel { border-color: var(--wb-accent); box-shadow: none; }
.wb-img-cand.fail { cursor: default; }
.wb-img-cand img { width: 100%; height: 180px; object-fit: contain; display: block; background: var(--dr-bg); }
.wb-img-fail {
  height: 180px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--wb-bad);
  padding: 8px;
  text-align: center;
  word-break: break-word;
}
.wb-img-fail small { color: var(--wb-t3); font-size: 10.5px; }
.wb-img-cand-ft {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 7px;
  font-size: 11px;
  color: var(--wb-t2);
}
.wb-img-gal-hd { display: flex; align-items: baseline; gap: 8px; margin-top: 4px; padding-top: 8px; border-top: 1px dashed var(--wb-line); }
.wb-img-gal-hd b { font-size: 12px; color: var(--wb-t1); }
.wb-img-gal-hd .wb-btn { margin-left: auto; padding: 2px 8px; font-size: 11px; }
.wb-img-gal { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
.wb-img-gal-item {
  border: 1px solid var(--wb-line);
  border-radius: 7px;
  overflow: hidden;
  background: var(--dr-surface-2);
  padding: 0;
  cursor: zoom-in;
  display: flex;
  flex-direction: column;
  text-align: left;
  font: inherit;
}
.wb-img-gal-item:hover { border-color: var(--dr-line-hover); }
.wb-img-gal-item img { width: 100%; aspect-ratio: 1 / 1; object-fit: cover; display: block; background: var(--dr-bg); }
.wb-img-gal-item span {
  font-size: 10px;
  color: var(--wb-t2);
  padding: 3px 6px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 大图预览（非 teleport，跟随 .wb 变量） */
.wb-img-preview {
  position: fixed;
  inset: 0;
  z-index: 4000;
  background: rgba(0, 0, 0, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.wb-img-preview-card {
  max-width: min(86vw, 900px);
  max-height: 90vh;
  background: var(--dr-surface);
  border: 1px solid var(--wb-line);
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  color: var(--wb-t1);
}
.wb-img-preview-card img { max-width: 100%; max-height: 72vh; object-fit: contain; background: var(--dr-bg); display: block; }
.wb-img-preview-ft { padding: 9px 12px; display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; font-size: 11.5px; color: var(--wb-t2); }
.wb-img-preview-ft p { flex-basis: 100%; margin: 0; font-size: 11px; color: var(--wb-t3); max-height: 90px; overflow-y: auto; white-space: pre-wrap; }
.wb-img-preview-ft .wb-btn { margin-left: auto; }

/* ---------- 历史版本弹窗 ---------- */
.wb-hist {
  display: grid;
  grid-template-columns: 190px minmax(0, 1fr);
  gap: 12px;
  height: 66vh;
  min-height: 320px;
}
.wb-hist-side { display: flex; flex-direction: column; gap: 5px; overflow-y: auto; padding-right: 4px; }
.wb-hist-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
  border: 1px solid var(--wb-line);
  border-radius: 7px;
  background: var(--dr-surface-2);
  padding: 5px 8px;
  cursor: pointer;
  font: inherit;
  color: var(--wb-t1);
}
.wb-hist-item b { font-size: 11px; font-weight: 600; }
.wb-hist-item small { font-size: 10px; color: var(--wb-t3); }
.wb-hist-item:hover { border-color: var(--dr-line-hover); }
.wb-hist-item.on { border-color: var(--wb-accent); box-shadow: none; }
.wb-hist-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; border: 1px solid var(--wb-line); border-radius: 8px; overflow: hidden; background: var(--dr-surface); }
.wb-hist-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 9px; border-bottom: 1px solid var(--wb-line-2); font-size: 11px; flex: none; }
.wb-hist-bar b { font-size: 12px; color: var(--wb-t1); }
.wb-hist-vs { color: var(--wb-t3); }
.wb-hist-stat { font-variant-numeric: tabular-nums; color: var(--wb-t2); }
.wb-hist-stat .add { color: var(--wb-ok); font-style: normal; }
.wb-hist-stat .del { color: var(--wb-bad); font-style: normal; }
.wb-diff { flex: 1 1 auto; overflow: auto; padding: 6px 0; font-size: 11.5px; line-height: 1.6; font-family: var(--font-mono, ui-monospace, monospace); }
.wb-diff-line { display: flex; gap: 6px; padding: 0 10px; white-space: pre-wrap; word-break: break-word; color: var(--wb-t1); }
.wb-diff-line i { flex: none; width: 10px; font-style: normal; color: var(--wb-t3); user-select: none; }
.wb-diff-line.add { background: var(--dr-ok-bg); color: var(--dr-ok-text); }
.wb-diff-line.del { background: var(--dr-bad-bg); color: var(--dr-bad-text); text-decoration: line-through; }
.wb-hist-preview { flex: 1 1 auto; overflow: auto; padding: 10px 12px; }
.wb-foot { display: flex; justify-content: flex-end; gap: 8px; }

/* ---------- 模型与图片设置弹窗 ---------- */
.wb-cfg-note { font-size: 11px; color: var(--wb-t3); line-height: 1.7; margin: 0 0 10px; }
.wb-cfg-tbl { display: flex; flex-direction: column; gap: 5px; max-height: 42vh; overflow-y: auto; padding-right: 4px; }
.wb-cfg-row { display: grid; grid-template-columns: 96px minmax(0, 1fr) 170px; gap: 8px; align-items: center; }
.wb-cfg-head { font-size: 10.5px; color: var(--wb-t3); padding-bottom: 2px; }
.wb-cfg-name { font-size: 11.5px; color: var(--wb-t1); }
.wb-cfg-img { margin-top: 14px; padding-top: 10px; border-top: 1px dashed var(--wb-line); }
.wb-cfg-img b { font-size: 12px; color: var(--wb-t1); display: block; margin-bottom: 8px; }
.wb-cfg-row2 { display: grid; grid-template-columns: minmax(0, 1fr) 150px; gap: 10px; }
.wb-cfg-row2 label { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--wb-t2); }

/* ---------- 引导/专业切换 + 下一步行动卡 + 需重跑 ---------- */
.wb-mode-switch { display: inline-flex; border: 1px solid var(--wb-line); border-radius: 8px; overflow: hidden; }
.wb-mode-switch button { border: 0; background: transparent; color: var(--wb-t3); font-size: 11px; padding: 4px 10px; cursor: pointer; }
.wb-mode-switch button.on { background: var(--dr-surface-3); color: var(--wb-t1); }
.wb-stg.stale .wb-stg-d { background: var(--wb-warn); }
.wb-stg.stale .wb-stg-s { color: var(--wb-warn); font-weight: 600; }
.wb-shd-st.stale { color: var(--wb-warn); border-color: var(--dr-warn-bd); background: var(--dr-warn-bg); }

.wb-nextcard {
  margin: 0 0 12px; padding: 14px 16px; border-radius: 12px;
  border: 1px solid var(--dr-sel-bd, var(--wb-line)); background: var(--dr-surface, #fff);
  display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
}
.wb-nextcard.k-gate, .wb-nextcard.k-blocked { border-color: var(--dr-bad-bd, var(--wb-warn)); }
.wb-nextcard.k-stale { border-color: var(--dr-warn-bd); background: var(--dr-warn-bg); }
.wb-nextcard-k { font-size: 10.5px; color: var(--wb-accent); font-weight: 600; letter-spacing: 0.06em; margin-bottom: 3px; }
.wb-nextcard-t { font-size: 15px; font-weight: 700; color: var(--wb-t1); margin-bottom: 4px; }
.wb-nextcard-d { font-size: 12px; color: var(--wb-t2); line-height: 1.6; max-width: 760px; }
.wb-nextcard-act { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }

.wb-stalebar {
  margin: 0 0 10px; padding: 8px 12px; border-radius: 10px; font-size: 12px;
  border: 1px solid var(--dr-warn-bd); background: var(--dr-warn-bg);
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
}
.wb-stalebar-t { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; color: var(--wb-t1); }
.wb-stalebar-tag { padding: 1px 7px; border-radius: 6px; background: var(--dr-surface, rgba(255,255,255,0.5)); border: 1px solid var(--dr-warn-bd); font-size: 11px; }
.wb-stalebar-act { display: flex; gap: 6px; }

/* ---------- 配乐提示词面板 ---------- */
.wb-music-filter { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 8px 0 10px; }
.wb-music-chip { border: 1px solid var(--wb-line); background: transparent; color: var(--wb-t2); font-size: 11px; padding: 3px 9px; border-radius: 6px; cursor: pointer; }
.wb-music-chip.on { border-color: var(--wb-accent); color: var(--wb-accent); font-weight: 600; }
.wb-music-chip.miss { border-style: dashed; color: var(--wb-warn); }
.wb-music-refill { margin-left: auto; font-size: 11px; }
.wb-music-list { display: flex; flex-direction: column; gap: 10px; }
.wb-music-item { border: 1px solid var(--wb-line); border-radius: 10px; padding: 10px 12px; background: var(--dr-surface, transparent); }
.wb-music-hd { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wb-music-hd b { font-size: 12.5px; color: var(--wb-t1); }
.wb-music-kind { font-size: 10.5px; color: var(--wb-accent); background: var(--dr-sel-bg, transparent); border: 1px solid var(--dr-sel-bd, var(--wb-line)); padding: 0 6px; border-radius: 4px; }
.wb-music-btns { margin-left: auto; display: flex; gap: 6px; }
.wb-music-btns .wb-btn.primary { background: var(--dr-sel-ring); border-color: var(--dr-sel-bd); color: var(--wb-accent); box-shadow: none; }
.wb-music-meta { display: flex; flex-direction: column; gap: 2px; font-size: 11px; color: var(--wb-t3); margin: 6px 0; }
.wb-music-prompt { margin: 4px 0 0; padding: 8px 10px; border-radius: 8px; background: rgba(127, 127, 127, 0.08); color: var(--wb-t1); font-size: 11.5px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; font-family: var(--font-mono, ui-monospace, monospace); }
.wb-music-warn { margin-top: 6px; font-size: 11px; color: var(--wb-warn); }
.wb-music-warn p { margin: 2px 0; }
.wb-music-foot-warn { margin-top: 8px; font-size: 11px; color: var(--wb-warn); }
.wb.wb-no-rail { grid-template-columns: minmax(0, 1fr); }
.wb-body > .wb-music-tab { height: 100%; min-height: 0; }

/* ---------- 图片绑定 / 自检 / 测试预览 ---------- */
.wb-img-boundbar { display: flex; align-items: center; gap: 10px; margin: 8px 0; padding: 6px 10px; border: 1px dashed var(--wb-line); border-radius: 8px; font-size: 11.5px; }
.wb-img-boundbar img { width: 44px; height: 56px; object-fit: cover; border-radius: 5px; border: 1px solid var(--wb-line); }
.wb-img-boundbar b { font-size: 11.5px; color: var(--wb-t1); display: block; }
.wb-img-boundbar p { margin: 2px 0 0; font-size: 11px; color: var(--wb-t3); }
.wb-img-gal-item.bound { border-color: var(--wb-ok); }
.wb-img-bind-row { display: flex; gap: 6px; align-items: center; margin: 8px 0; flex-wrap: wrap; }
.wb-img-bind-row .wb-proj { max-width: 240px; font-size: 11.5px; }
.wb-cfg-base { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--wb-t2); margin-top: 8px; }
.wb-cfg-img-testbtns { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.wb-img-probe-res { margin-top: 10px; padding: 8px 10px; border-radius: 8px; font-size: 12px; line-height: 1.6; border: 1px solid var(--wb-line); }
.wb-img-probe-res.ok { border-color: var(--wb-ok); color: var(--wb-ok); }
.wb-img-probe-res.warn { border-color: var(--dr-warn-bd); background: var(--dr-warn-bg); color: var(--wb-t1); }
.wb-img-cands-chips { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; margin-top: 6px; }
.wb-img-test-prev { margin-top: 10px; display: flex; align-items: center; gap: 10px; }
.wb-img-test-prev img { width: 140px; height: 140px; object-fit: contain; border-radius: 8px; border: 1px solid var(--wb-line); background: #000; }
.wb-img-test-prev p { font-size: 11.5px; color: var(--wb-t2); }

/* ---------- 开跑体检弹窗 ---------- */
.wb-pf-sum { padding-bottom: 10px; border-bottom: 1px solid var(--wb-line); }
.wb-pf-sum > b { font-size: 14px; color: var(--wb-t1); }
.wb-pf-stats { display: flex; flex-wrap: wrap; gap: 12px; margin: 6px 0 2px; font-size: 12px; color: var(--wb-t2); }
.wb-pf-planned { margin-top: 10px; font-size: 11.5px; color: var(--wb-t3); }
.wb-pf-sec { margin-top: 12px; border-radius: 8px; padding: 10px 12px; font-size: 12px; }
.wb-pf-sec.bad { border: 1px solid var(--dr-bad-bd); background: var(--dr-bad-bg); }
.wb-pf-sec.warn { border: 1px solid var(--dr-warn-bd); background: var(--dr-warn-bg); }
.wb-pf-sec-hd { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.wb-pf-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 8px; color: var(--wb-t1); line-height: 1.5; }
.wb-pf-notices { margin: 12px 0 0; padding-left: 18px; font-size: 11.5px; color: var(--wb-t3); line-height: 1.7; }

/* 批次 1：分位数用量卡、审查回修、图片交付 */
.wb-pstat-sum { cursor: pointer; list-style: none; display: flex; align-items: center; justify-content: space-between; }
.wb-pstat-table { margin-top: 8px; font-size: 11px; color: var(--wb-t2); }
.wb-pstat-row { display: grid; grid-template-columns: 1.3fr .8fr 1.3fr 1.3fr .5fr; gap: 4px; padding: 4px 0; border-bottom: 1px solid var(--wb-line-2); }
.wb-pstat-row.hd { color: var(--wb-t3); font-size: 10.5px; }
.wb-rev-fix { margin: 10px 0 14px; border: 1px solid var(--dr-warn-bd, rgba(230,160,32,.3)); border-radius: 8px; padding: 10px 12px; background: var(--dr-warn-bg, transparent); }
.wb-rev-fix-hd { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.wb-rev-fix-tip { flex: 1; min-width: 220px; font-size: 12px; color: var(--wb-t3); }
.wb-rev-fix-groups { margin-top: 10px; display: flex; flex-direction: column; gap: 6px; }
.wb-rev-fix-grp { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 8px; border-radius: 6px; background: var(--dr-surface-2); flex-wrap: wrap; }
.wb-rev-fix-grp-l { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.wb-rev-fix-warn { font-size: 11px; color: var(--wb-warn, #d48806); }
.wb-rev-card-act { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding-top: 8px; border-top: 1px dashed var(--wb-line); flex-wrap: wrap; }
.wb-rev-card-act .wb-btn { margin-left: auto; }

.wb-idel { display: flex; flex-direction: column; gap: 14px; padding: 4px 0; }
.wb-idel-hd { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.wb-idel-hd-btns { display: flex; gap: 8px; flex-wrap: wrap; }
.wb-idel-warn { padding: 10px 12px; border-radius: 8px; background: var(--dr-warn-bg, rgba(230,160,32,.1)); border: 1px solid var(--dr-warn-bd, rgba(230,160,32,.35)); font-size: 12px; }
.wb-idel-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); border: 1px solid var(--wb-line); border-radius: 10px; background: var(--dr-surface); overflow: hidden; }
.wb-idel-stat { padding: 11px 14px; border: none; border-right: 1px solid var(--wb-line-2); border-radius: 0; display: flex; flex-direction: column; gap: 4px; }
.wb-idel-stat:last-child { border-right: none; }
.wb-idel-stat b { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
.wb-idel-stat span { font-size: 11.5px; color: var(--wb-t3); }
.wb-idel-batch { border: 1px solid var(--wb-line); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.wb-idel-sec-hd { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.wb-idel-chk { font-size: 12px; color: var(--wb-t2); display: inline-flex; align-items: center; gap: 4px; }
.wb-idel-batch-go { margin-left: auto; display: flex; gap: 8px; }
.wb-idel-items { display: flex; flex-direction: column; max-height: 340px; overflow: auto; border: 1px solid var(--wb-line-2); border-radius: 6px; }
.wb-idel-item { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid var(--wb-line-2); font-size: 12px; }
.wb-idel-thumb { width: 34px; height: 34px; object-fit: cover; border-radius: 4px; }
.wb-idel-item-name { flex: 1; min-width: 180px; }
.wb-idel-tag { font-size: 11px; color: var(--wb-t3); padding: 1px 6px; border-radius: 4px; background: var(--wb-line-2); }
.wb-idel-tag.ok { color: var(--wb-ok); background: var(--dr-ok-bg); }
.wb-idel-results { display: flex; flex-direction: column; gap: 10px; border-top: 1px solid var(--wb-line); padding-top: 10px; }
.wb-idel-res-hd { display: flex; gap: 10px; font-size: 12px; margin-bottom: 6px; flex-wrap: wrap; }
.wb-idel-cands { display: flex; gap: 10px; flex-wrap: wrap; }
.wb-idel-cand { display: flex; flex-direction: column; gap: 4px; width: 160px; }
.wb-idel-cand img { width: 160px; height: 160px; object-fit: cover; border-radius: 6px; border: 1px solid var(--wb-line); }

/* 第二批：云端质量升级确认卡 / 回退横幅 / 换版提醒 */
.wb-cloud-card { margin: 8px 0; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--dr-warn-bd, rgba(230,160,32,.45)); background: var(--dr-warn-bg, rgba(230,160,32,.08)); font-size: 12.5px; color: var(--wb-t1); }
.wb-cloud-hd { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wb-cloud-hd b { font-size: 13.5px; }
.wb-cloud-tag { font-size: 11px; padding: 1px 8px; border-radius: 6px; border: 1px solid var(--dr-warn-bd, rgba(230,160,32,.4)); color: var(--wb-warn); }
.wb-cloud-x { margin-left: auto; border: none; background: transparent; color: var(--wb-t3); font-size: 16px; cursor: pointer; line-height: 1; padding: 2px 6px; }
.wb-cloud-reason { margin: 8px 0 4px; line-height: 1.6; font-weight: 500; }
.wb-cloud-err { margin: 4px 0; font-size: 12px; color: var(--wb-bad, #d03050); }
.wb-cloud-meta { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 8px 0; font-size: 12px; color: var(--wb-t2); }
.wb-cloud-cost { margin: 6px 0; font-size: 11.5px; color: var(--wb-t3); line-height: 1.6; }
.wb-cloud-cost em { font-style: normal; color: var(--wb-t2); }
.wb-cloud-privacy { margin: 8px 0; padding: 8px 10px; border-radius: 8px; background: var(--dr-bad-bg); border: 1px solid var(--dr-bad-bd); color: var(--wb-t1); font-size: 12px; display: flex; flex-direction: column; gap: 4px; }
.wb-cloud-privacy code { font-size: 11px; color: var(--wb-t2); word-break: break-all; }
.wb-cloud-act { display: flex; align-items: center; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.wb-cloud-bar { margin: 6px 0; padding: 7px 12px; border-radius: 8px; border: 1px solid var(--wb-line); background: var(--dr-surface-2); display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 12px; color: var(--wb-t2); }
.wb-cloud-bar .wb-cloud-x { margin-left: 0; }
.wb-remind-bar { margin: 6px 0; display: flex; flex-direction: column; gap: 6px; }
.wb-remind-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 10px; border-radius: 8px; border: 1px dashed var(--wb-line); font-size: 12px; color: var(--wb-t2); }
.wb-remind-tag { font-size: 11px; padding: 1px 7px; border-radius: 4px; background: var(--dr-accent-soft); color: var(--wb-accent); flex: none; }
.wb-remind-txt { flex: 1; min-width: 200px; line-height: 1.5; }

/* 第二批：只读问答卡 */
.wb-qa-hd-btns { display: flex; align-items: center; gap: 4px; }
.wb-qa-tabs { display: grid; grid-template-columns: repeat(2, 1fr); gap: 5px; margin: 8px 0 10px; }
.wb-qa-tabs button { border: 1px solid var(--wb-line); background: transparent; color: var(--wb-t2); border-radius: 6px; padding: 5px 6px; font-size: 11.5px; cursor: pointer; }
.wb-qa-tabs button.on { border-color: var(--wb-accent); color: var(--wb-accent); background: var(--dr-accent-soft); }
.wb-qa-body { font-size: 11.5px; color: var(--wb-t2); }
.wb-qa-sum { margin: 0 0 8px; line-height: 1.65; color: var(--wb-t1); }
.wb-qa-list { list-style: none; margin: 6px 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.wb-qa-list li { display: flex; justify-content: space-between; gap: 8px; line-height: 1.45; }
.wb-qa-list li span { word-break: break-all; }
.wb-qa-list li em { font-style: normal; color: var(--wb-t3); flex: none; }
.wb-qa-kv { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--wb-t3); margin-bottom: 6px; word-break: break-all; }
.wb-qa-more { margin-top: 6px; font-size: 11.5px; }
.wb-qa-more summary { cursor: pointer; color: var(--wb-t2); }
.wb-qa-warn { font-size: 11px; color: var(--wb-warn); margin: 4px 0; }
.wb-qa-act { margin-top: 8px; }
.wb-qa-chips { display: flex; flex-wrap: wrap; gap: 5px; margin: 6px 0; }
.wb-qa-chip { font-size: 11px; padding: 2px 7px; border-radius: 6px; border: 1px solid var(--wb-line); color: var(--wb-t3); }
.wb-qa-chip.pass { color: var(--wb-ok); border-color: var(--wb-ok); }
.wb-qa-chip.stale { color: var(--wb-warn); border-color: var(--wb-warn); }
.wb-qa-diff { max-height: 180px; overflow: auto; border-radius: 6px; background: var(--dr-surface-2); padding: 6px 8px; font-family: var(--font-mono, ui-monospace, monospace); font-size: 11px; line-height: 1.5; }
.wb-qa-dline { white-space: pre-wrap; word-break: break-all; }
.wb-qa-dline.add { color: var(--wb-ok); }
.wb-qa-dline.del { color: var(--wb-bad, #d03050); }

/* 第二批：单条出图 seed / 垫图 & 模型设置新区块 */
.wb-img-enh { display: flex; align-items: flex-end; gap: 10px; flex-wrap: wrap; margin: 6px 0 8px; font-size: 11px; color: var(--wb-t2); }
.wb-img-enh label { display: flex; flex-direction: column; gap: 3px; }
.wb-img-seed { width: 110px; }
.wb-img-reflab { flex: 1; min-width: 180px; }
.wb-img-reflab select { width: 100%; max-width: 360px; }
.wb-img-refs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 10px; }
.wb-img-ref-chip { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border: 1px solid var(--wb-line); border-radius: 8px; background: var(--dr-surface-2); }
.wb-img-ref-chip img { width: 40px; height: 40px; object-fit: cover; border-radius: 5px; }
.wb-img-ref-meta { display: flex; flex-direction: column; gap: 2px; font-size: 11px; color: var(--wb-t2); }
.wb-img-ref-meta select { padding: 1px 4px; font-size: 11px; }
.wb-img-ref-del { padding: 2px 7px; line-height: 1; }
.wb-cfg-subrow { margin-top: 8px; }
.wb-cfg-sec { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--wb-line); }
.wb-cfg-sec .wb-proj { width: 100%; }
.wb-cfg-chk { display: flex; align-items: center; gap: 6px; margin: 8px 0 10px; font-size: 12px; color: var(--wb-t1); cursor: pointer; }
.wb-cfg-chk input { accent-color: var(--wb-accent); }

.wb-screens {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 16px 10px;
}
.wb-screen {
  border: 1px solid var(--wb-line, #ddd);
  background: transparent;
  color: var(--wb-t2, #555);
  border-radius: 6px;
  padding: 5px 16px;
  font-size: 13px;
  cursor: pointer;
}
.wb-screen.on {
  background: var(--wb-accent, #4f6ef7);
  border-color: var(--wb-accent, #4f6ef7);
  color: #fff;
  font-weight: 600;
}


/* ---------- 工作台布局修复与紧凑化（第三批界面梳理） ---------- */
.wb-main { grid-template-rows: auto auto minmax(0, 1fr); }
.wb-nav {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 16px 8px;
  border-bottom: 1px solid var(--wb-line-2);
  background: var(--dr-surface);
  min-width: 0;
}
.wb-screens {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 9px;
  background: var(--dr-surface-2);
  border: 1px solid var(--wb-line-2);
}
.wb-screen {
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--wb-t2);
  padding: 4px 14px;
  font-size: 12.5px;
  cursor: pointer;
  line-height: 1.4;
}
.wb-screen:hover { color: var(--wb-t1); }
.wb-screen.on {
  background: var(--dr-surface);
  color: var(--wb-t1);
  border-color: transparent;
  box-shadow: none;
  font-weight: 500;
}
.wb-nav .wb-tabs {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0;
  border-bottom: none;
  background: transparent;
}
.wb-nav .wb-tab { padding: 4px 11px; font-size: 12px; }
.wb-nav .wb-tab.on { background: transparent; border-color: transparent; box-shadow: inset 0 -2px 0 var(--wb-accent); }
.wb-nav-r { flex: none; margin-left: auto; }

.wb-body {
  min-height: 0;
  min-width: 0;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
}
.wb-scroll-pane { min-height: 0; min-width: 0; overflow-y: auto; padding: 12px 18px 24px; }
.wb-body > .wb-idel { height: 100%; min-height: 0; overflow-y: auto; padding: 14px 18px 24px; }

.wb-pipe-tab {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  padding-top: 8px;
  overflow: hidden;
}
.wb-alerts { flex: none; margin: 0 16px; max-height: 34%; overflow-y: auto; }
.wb-alerts .wb-srcban {
  margin: 0 0 8px;
  padding: 6px 10px;
  gap: 8px;
  border: 1px solid var(--wb-line);
  background: var(--dr-surface);
  border-radius: 8px;
}
.wb-alerts .wb-srcban.warn { border-color: var(--wb-line); }
.wb-alerts .wb-srcban.warn .wb-srcban-t { color: var(--wb-t1); font-weight: 500; }
.wb-alerts .wb-srcban-t { font-size: 11.5px; flex: none; }
.wb-alerts .wb-srcban-d { font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-alerts .wb-srcban-go { font-size: 11px; padding: 1px 8px; color: var(--wb-accent); border-color: var(--dr-sel-bd); }
.wb-alerts .wb-stalebar { margin: 0 0 8px; padding: 5px 10px; font-size: 11.5px; }
.wb-alerts .wb-stalebar-tag { font-size: 10.5px; padding: 0 6px; }

.wb-batch-live {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 11.5px;
  color: var(--wb-accent);
  background: var(--dr-sel-ring);
  border: 1px solid var(--dr-sel-bd);
  border-radius: 8px;
  padding: 5px 10px;
}

.wb-pipe-tab > .wb-pipe {
  flex: 1 1 0;
  min-height: 0;
  padding: 0 16px 12px;
  overflow: hidden;
}
.wb-center { overflow-y: auto; min-height: 0; padding-right: 2px; }
.wb-center > * { flex-shrink: 0; }
.wb-center > .wb-doc { flex: 1 1 auto; min-height: 380px; }

.wb-stagebar {
  border: 1px solid var(--wb-line);
  border-radius: 10px;
  background: var(--dr-surface);
  padding: 9px 12px;
  margin-bottom: 10px;
}
.wb-stagebar-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.wb-shd-title { font-size: 14px; color: var(--wb-t1); font-weight: 650; }
.wb-stagebar-sub {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 8px;
}
.wb-stagebar-sub .wb-shd-r { margin-left: 0; margin-right: auto; }
.wb-stagebar-sub .wb-orch-opt { margin-left: 0; max-width: 480px; flex: 0 1 460px; }
.wb-orch-opt-k { flex: none; font-size: 11px; color: var(--wb-t3); }
.wb-pipe-tab .wb-gate { flex: none; }

/* 主题切换按钮跟外壳同一套圆角与描边 */
.wb :deep(.drama-theme-btn) {
  height: 30px;
  padding: 0 10px;
}
</style>
