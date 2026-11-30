<script setup lang="ts">
/**
 * 短剧进度看板（只读）。
 *
 * 与 /drama（创作列表）和 /drama/:id（创作工作台）的分工：
 *   工作台 = 动手（写、生成、过门禁），一次只盯一集、一份文档；
 *   看板   = 观察（60 集 × 8 阶段现在到哪了、卡在哪、出了哪些片），不写任何东西。
 *
 * 数据全部来自 sidecar 的 /api/scan：五态判定、下一步、镜头与成片比对都在那边算，
 * 这里只做展示。前端一旦自己算状态，「看板说的」和「门禁认的」就会慢慢分叉。
 *
 * 三条「实时不能变难用」的规则（改文件 3 秒内就刷新，不处理好会让页面没法看）：
 *   1. 视频播放中不刷新，避免播放被打断；
 *   2. 展开中的文档重新拉正文（能看着内容长出来），但折叠状态保留；
 *   3. 页面切到后台就停轮询，回来立刻补一次。
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, NConfigProvider, NInput, createDiscreteApi, darkTheme } from 'naive-ui'
import { renderMarkdown } from '@/components/drama/markdown'
import DramaThemeToggle from '@/components/drama/DramaThemeToggle.vue'
import { useDramaTheme } from '@/composables/useDramaTheme'
import {
  dramaFileUrl,
  dramaVideoUrl,
  getDramaDoc,
  scanDramaAll,
  scanDramaFiles,
  scanDramaRecheck,
  type ScanAll,
  type ScanCell,
  type ScanCellState,
  type ScanFile,
  type ScanProject,
  type ScanRecheck,
  type ScanRow
} from '@/api/drama'

/**
 * 主站没有全局 <n-message-provider>（组件库是 Element Plus），
 * 用 createDiscreteApi 单独挂一个轻提示实例，避免 useMessage() 报
 * "No outer <n-message-provider /> founded"。
 */
const { message: msg } = createDiscreteApi(['message'])
const { theme } = useDramaTheme()
const router = useRouter()

/** naive-ui 组件（输入框/按钮/弹窗）跟随本页明暗，否则深色底上会有白底控件 */
const naiveTheme = computed(() => (theme.value === 'dark' ? darkTheme : null))

// ---------- 状态 ----------

const loading = ref(true)
const err = ref('')
const all = ref<ScanAll | null>(null)
const pid = ref('')
const ep = ref('')
const view = ref<'ep' | 'matrix' | 'files'>('ep')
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
    if (!d.projects.some((p) => p.id === pid.value)) pid.value = d.projects[0].id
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
</script>

<template>
  <n-config-provider :theme="naiveTheme">
  <div class="dp drama-root" :data-drama-theme="theme">

      <!-- ---------- 左：项目条 ---------- -->
        <aside class="dp-rail">
          <div class="dp-rail-hd">项目 <span>{{ projects.length }}</span></div>
          <button
            v-for="p in projects"
            :key="p.id"
            class="dp-pcard"
            :class="{ on: p.id === pid }"
            @click="pick(p.id)"
          >
            <div class="dp-pc-t">{{ p.title }}</div>
            <div class="dp-pc-m">
              {{ p.summary.episode_count }} 集 · {{ p.summary.passed }}/{{ p.summary.cells }} 阶段
            </div>
            <div class="dp-pc-bar"><i :style="{ width: (p.summary.progress * 100).toFixed(1) + '%' }" /></div>
            <div class="dp-pc-next" :class="{ warn: !!p.summary.stale }">{{ stuckOf(p) }}</div>
          </button>
          <div v-if="!projects.length && !loading" class="dp-rail-empty">还没有项目</div>
        </aside>

        <!-- ---------- 右：主区 ---------- -->
        <div class="dp-main">
          <div v-if="err" class="dp-err">{{ err }}</div>

          <template v-if="project">
            <!-- 顶栏 -->
            <header class="dp-top">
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
            <div class="dp-stats">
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

                    <div v-if="c.gate?.reasons?.length" class="dp-gate">
                      <span v-for="(r, i) in c.gate.reasons.slice(0, 3)" :key="i">{{ r }}</span>
                    </div>
                    <div v-else-if="c.gate?.ok && c.gate.warnings.length" class="dp-gate ok">
                      门禁通过，但有 {{ c.gate.warnings.length }} 条提醒：{{ c.gate.warnings[0] }}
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
                    <div class="dp-nx-d">{{ row.next_action.hint }}</div>
                    <div class="dp-nx-m">
                      <span :class="'st ' + row.next_action.state">{{ STATE_LABEL[row.next_action.state] }}</span>
                      <span>{{ row.next_action.doc }}</span>
                    </div>
                  </template>
                  <div v-else class="dp-nx-done">本集 8 个阶段全部通过。</div>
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
                @click="(ep = r.episode), (view = 'ep'), (recheckResult = null)"
              >
                <span class="dp-mx-ep">{{ r.episode }}</span>
                <span v-for="c in r.cells" :key="c.stage" class="dp-mx-cell" :class="c.state" :title="stageName(c.stage) + ' · ' + STATE_LABEL[c.state]" />
                <span class="dp-mx-meta">{{ r.cells.filter((c) => c.state === 'passed').length }}/{{ r.cells.length }}</span>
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
              </div>
            </div>

            <!-- ---------- 文件 ---------- -->
            <div v-else class="dp-files">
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
  grid-template-columns: 244px minmax(0, 1fr);
  /* 本页是独立页：console 的外壳（侧栏+顶栏）不渲染，只剩 content 的 12px 内边距，
     所以高度是 100vh - 24px。改外层 padding 时这里要同步。 */
  height: calc(100vh - 24px);
  min-height: 520px;
  background: var(--dr-bg);
  /* 钉住本区域的文字色，防止继承主站暗色主题的白色 */
  color: var(--dp-t1);
  border: 1px solid var(--dp-line);
  border-radius: 10px;
  overflow: hidden;
  align-items: stretch;
}
.dp-loading { padding: 40px; text-align: center; font-size: 13px; color: var(--dp-t3); }

/* ---------- 项目条 ---------- */
.dp-rail {
  border-right: 1px solid var(--dp-line);
  background: var(--dr-surface-2);
  padding: 12px 10px;
  overflow-y: auto;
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

/* ---------- 主区 ---------- */
.dp-main { min-width: 0; padding: 14px 16px 24px; overflow-y: auto; }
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
.dp-empty-act { margin-top: 14px; display: flex; justify-content: center; }

/* ---------- 指标条 ---------- */
.dp-stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 12px;
}
.dp-stat {
  background: var(--dr-surface);
  border: 1px solid var(--dp-line);
  border-radius: 9px;
  padding: 9px 11px;
  min-width: 0;
}
.dp-stat b {
  display: block;
  font-size: 18px;
  font-weight: 650;
  color: var(--dp-t1);
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}
.dp-stat b em { font-style: normal; font-size: 11.5px; color: var(--dp-t3); font-weight: 500; }
.dp-stat span { font-size: 11px; color: var(--dp-t3); }
.dp-stat.bad b { color: var(--dp-warn); }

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
.dp-nx-m { display: flex; align-items: center; gap: 7px; margin-top: 8px; font-size: 11px; color: var(--dr-next-t3); }
.dp-nx-m .st { padding: 1px 6px; border-radius: 4px; background: var(--dr-info-bg); color: var(--dr-info-text); }
.dp-nx-m .st.stale { background: var(--dr-warn-bg); color: var(--dr-warn-text); }
.dp-nx-m .st.draft { background: var(--dr-info-bg); color: var(--dr-info-text); }
.dp-nx-m .st.empty { background: var(--dr-surface-3); color: var(--dr-text-2); }
.dp-nx-done { font-size: 12.5px; color: var(--dp-ok); margin-top: 4px; }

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
  grid-template-columns: 62px repeat(var(--cols, 8), minmax(0, 72px)) 46px;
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
.dp-mx-cell { height: 22px; border-radius: 5px; border: 1px solid var(--dr-line); background: var(--dr-cell); }
.dp-mx-cell.passed { background: var(--dr-ok-bg); border-color: var(--dr-ok-bd); }
.dp-mx-cell.stale { background: var(--dr-warn-bg); border-color: var(--dr-warn-bd); }
.dp-mx-cell.draft { background: var(--dr-info-bg); border-color: var(--dr-info-bd); }
.dp-mx-cell.locked { background: var(--dr-surface); border-style: dashed; }
.dp-mx-meta { font-size: 10.5px; color: var(--dp-t3); text-align: right; font-variant-numeric: tabular-nums; }
.dp-mx-stage { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--dp-line-2); max-width: 620px; }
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
  .dp-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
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
    display: flex;
    gap: 9px;
    overflow-x: auto;
    border-right: 0;
    border-bottom: 1px solid var(--dp-line);
    padding: 10px;
    scrollbar-width: none;
  }
  .dp-rail::-webkit-scrollbar { display: none; }
  .dp-rail-hd { display: none; }
  .dp-pcard { min-width: 176px; margin-bottom: 0; flex: none; }
  .dp-top-r { margin-left: 0; width: 100%; }
  .dp-eps { overflow-x: auto; }
}
@media (max-width: 620px) {
  .dp-main { padding: 10px 10px 24px; }
  .dp-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dp-pr-name { max-width: 44vw; }
  .dp-pr-time { display: none; }
  .dp-st-side { display: none; }
  .dp-mx-head, .dp-mx-row { grid-template-columns: 48px repeat(var(--cols, 8), minmax(0, 1fr)) 38px; gap: 3px; }
  .dp-mx-col { font-size: 9px; }
  .dp-films { grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); }
}
</style>
