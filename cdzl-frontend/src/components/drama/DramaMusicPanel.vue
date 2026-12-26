<script setup lang="ts">
/**
 * 全剧配乐工作台（三视图：曲库 / 落位单 / 原文）。
 * - 曲库：项目级《配乐方案.md》，贯穿整部剧所有分集共用一份。
 * - 落位单：集级《配乐落位.md》（CUE-*），把曲库映射到本集 SHOT-* 区间，
 *   含规则引擎预览、DAW 式时间轴与一键生成。
 * - 原文：直接编辑上述两份文档之一。
 * 边界：只生成、整理、编辑与导出提示词文本，不生成音频文件。
 *
 * 声明顺序注意：所有 ref/函数先声明，watch 放最后且带 immediate ——
 * 回调在 setup 期间同步执行，提前引用后面的 const 会撞 TDZ。
 */
import { computed, ref, watch } from 'vue'
import type { DramaMusicEntry, DramaMusicStatus, DramaMusicCueStatus, DramaCueEntry } from '@/api/drama'
import {
  getDramaMusic, getDramaMusicCue, getDramaStageDoc, saveDramaStageDoc,
} from '@/api/drama'

const props = defineProps<{
  pid: string
  ep: string
  music?: DramaMusicStatus | null
  busy: boolean
  llmConfigured: boolean
  streamText?: string
  pipeCur?: { stage: string; name: string; index?: number; total?: number } | null
  pipeThinkingChars?: number
  pipeNotice?: { kind: 'info' | 'ok' | 'warn' | 'bad'; text: string } | null
}>()

const emit = defineEmits<{
  (e: 'run-music', opts: { instruction: string }): void
  (e: 'run-cue', opts: { instruction: string; exists: boolean }): void
  (e: 'stop-music'): void
  (e: 'open-doc', stage?: string): void
  (e: 'saved'): void
}>()

const FALLBACK_KINDS = ['主题曲', '角色主题', '情绪配乐', '插曲', '转场音乐']
/** 五类 → 时间轴色块 slug（类名用 ASCII，避免中文类选择器转义问题） */
const KIND_SLUG: Record<string, string> = {
  主题曲: 'theme', 角色主题: 'char', 情绪配乐: 'mood', 插曲: 'insert', 转场音乐: 'trans',
}

// ---------- 状态 ----------
const localMusic = ref<DramaMusicStatus | null>(null)
const cue = ref<DramaMusicCueStatus | null>(null)
const view = ref<'library' | 'cue' | 'source'>('library')
const sourceDoc = ref<'music' | 'music-cue'>('music')
const filter = ref('')
const loading = ref(false)
const cueLoading = ref(false)
const extraInstruction = ref('')
const cueInstruction = ref('')
const draftText = ref('')
const editSaving = ref(false)
const editError = ref('')
const toast = ref('')
let toastTimer: number | null = null

// ---------- 函数 ----------
const showToast = (t: string) => {
  toast.value = t
  if (toastTimer) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { toast.value = '' }, 2800)
}

const loadMusic = async () => {
  if (!props.pid) return
  loading.value = true
  try {
    localMusic.value = await getDramaMusic(props.pid, props.ep)
  } catch {
    /* 接口失败时退回 props.music 展示 */
  } finally {
    loading.value = false
  }
}

const loadCue = async () => {
  if (!props.pid) return
  cueLoading.value = true
  try {
    cue.value = await getDramaMusicCue(props.pid, props.ep)
  } catch {
    /* 失败保持旧数据 */
  } finally {
    cueLoading.value = false
  }
}

const copyText = async (text: string, label: string) => {
  let ok = false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      ok = true
    }
  } catch { ok = false }
  if (!ok) {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.left = '-9999px'
      document.body.appendChild(ta)
      ta.select()
      ok = document.execCommand('copy')
      document.body.removeChild(ta)
    } catch { ok = false }
  }
  showToast(ok ? `${label}已复制` : '复制失败，请手动选中复制')
}

const openSource = async (doc: 'music' | 'music-cue') => {
  if (!props.pid) return
  sourceDoc.value = doc
  view.value = 'source'
  editError.value = ''
  editSaving.value = true
  try {
    const d = await getDramaStageDoc(props.pid, doc, doc === 'music-cue' ? props.ep : undefined)
    draftText.value = d?.text || ''
  } catch (e: any) {
    editError.value = e?.response?.data?.message || e?.message || '读取文档原文失败'
  } finally {
    editSaving.value = false
  }
}

const saveEdit = async () => {
  if (!props.pid || editSaving.value) return
  editSaving.value = true
  editError.value = ''
  try {
    await saveDramaStageDoc(
      props.pid, sourceDoc.value,
      sourceDoc.value === 'music-cue' ? props.ep : undefined,
      draftText.value,
    )
    await Promise.all([loadMusic(), loadCue()])
    emit('saved')
    showToast(`${sourceDoc.value === 'music' ? '全剧配乐方案' : '本集落位单'}已保存（旧版本已自动快照，可在文档历史回退）`)
  } catch (e: any) {
    editError.value = e?.response?.data?.message || e?.message || '保存失败'
  } finally {
    editSaving.value = false
  }
}

const startGenerateCue = () => {
  emit('run-cue', { instruction: cueInstruction.value.trim(), exists: !!cue.value?.exists })
}

const download = (text: string, filename: string) => {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const blockMarkdown = (e: DramaMusicEntry) => {
  const kindLabel = kindOf(e) || '配乐'
  const usageLabel = e.usage || e.range || '—'
  return [
    `## ${e.id} · ${e.title || kindLabel || '配乐'}`,
    `- 类型：${kindLabel}`,
    `- 使用时机：${usageLabel}`,
    `- 剧情作用：${e.role || '—'}`,
    `- 情绪与乐器：${e.mood || '—'}`,
    `- 禁用：${e.forbid || '—'}`,
    '',
    '### 可复制提示词',
    `> ${e.prompt || ''}`,
  ].join('\n')
}

const cueBlockMarkdown = (e: DramaCueEntry) => [
  `## ${e.id} · ${e.title}`,
  `- 镜头：${e.shot_field}`,
  `- 时长：${e.duration != null ? `${e.duration}s` : '—'}`,
  `- 曲目：${e.music_field}`,
  `- 进出：${e.inout || '—'}`,
  `- 强度：${e.intensity || '—'}`,
  `- 触发：${e.trigger || '—'}`,
].join('\n')

// ---------- 计算属性 ----------
const kindOf = (e: DramaMusicEntry) => e.kind_bucket || e.kind
const status = computed(() => localMusic.value || props.music || null)
const kinds = computed(() => status.value?.kinds?.length ? status.value.kinds : FALLBACK_KINDS)
const entries = computed(() => {
  const list = status.value?.entries || []
  return filter.value ? list.filter((e) => kindOf(e) === filter.value) : list
})
const issues = computed(() => status.value?.issues || [])
const warnById = computed(() => {
  const m: Record<string, string[]> = {}
  for (const it of issues.value) {
    const k = it.ref || ''
    if (!m[k]) m[k] = []
    m[k].push(it.message)
  }
  return m
})
const isBookReady = computed(() => !!(status.value?.exists && status.value?.count))
const tabNoticeVisible = computed(() => {
  const n = props.pipeNotice
  return !!(n && /配乐|音乐|方案|落位|门禁/.test(String(n.text || '')))
})

const isMusicRunning = computed(() =>
  props.busy && (!props.pipeCur || props.pipeCur.stage === 'music'),
)
const cueRunning = computed(() =>
  props.busy && props.pipeCur?.stage === 'music-cue',
)
const liveVisible = computed(() => props.busy && (isMusicRunning.value || cueRunning.value))

const cueCoverage = computed(() => {
  const c = cue.value
  if (!c || !c.total_seconds) return 0
  return Math.round((c.covered_seconds / c.total_seconds) * 100)
})

/** 时间轴分段：连续同 CUE 的镜头合并为一个色块（缺口渲染为留白段） */
const cueSegs = computed(() => {
  const shots = cue.value?.shots || []
  type Seg = {
    cue: string; cueTitle: string; slug: string
    seconds: number; ids: string[]; music: string; musicTitle: string
  }
  const segs: Seg[] = []
  for (const s of shots) {
    const last = segs[segs.length - 1]
    if (last && last.cue === s.cue) {
      last.seconds += s.seconds
      last.ids.push(s.id)
      continue
    }
    segs.push({
      cue: s.cue, cueTitle: s.cue_title,
      slug: KIND_SLUG[s.music_kind] || (s.cue ? 'other' : 'gap'),
      seconds: s.seconds, ids: [s.id], music: s.music, musicTitle: s.music_title,
    })
  }
  return segs
})

const cueIssues = computed(() => cue.value?.issues || [])

/** 时间轴色块悬停文案：区间 + CUE + 曲目 */
const segTitle = (seg: {
  cue: string; cueTitle: string; seconds: number
  ids: string[]; music: string; musicTitle: string
}) => {
  const range = seg.ids.length > 1
    ? `${seg.ids[0]} ~ ${seg.ids[seg.ids.length - 1]}`
    : (seg.ids[0] || '')
  const head = `${range} · ${seg.seconds}s`
  return seg.cue
    ? `${head}\n${seg.cue} · ${seg.cueTitle}\n曲目：${seg.music || '无'}${seg.musicTitle ? `《${seg.musicTitle}》` : ''}`
    : `${head}\n未落位（点上方按钮按预排生成落位单）`
}
const cueWarnById = computed(() => {
  const m: Record<string, string[]> = {}
  for (const it of cueIssues.value) {
    const k = it.ref || ''
    if (!m[k]) m[k] = []
    m[k].push(it.message)
  }
  return m
})
const cueGlobalIssues = computed(() => cueIssues.value.filter((i) => !i.ref))

const sourceTitle = computed(() =>
  sourceDoc.value === 'music' ? '《配乐方案.md》（全剧共用）' : `《配乐落位.md》（${props.ep || '本集'}）`)

const fullMarkdown = computed(() => {
  const list = status.value?.entries || []
  const overview = status.value?.overview || ''
  const head = [
    '# 全剧配乐方案（MUSIC-*）',
    '',
    '> 整部剧所有分集共用的统一曲库。纯文本提示词：复制到外部配乐模型（如 Suno / Udio）生成音频母带；工坊内不生成音频。',
    '',
  ]
  if (overview) head.push('## 音乐总纲', '', overview, '')
  return head.join('\n') + list.map(blockMarkdown).join('\n\n---\n\n') + '\n'
})

const cueMarkdown = computed(() => {
  const c = cue.value
  if (!c?.entries?.length) return ''
  return [
    `# 配乐落位 · ${c.ep}`,
    '',
    `> 曲库→镜头对表：${c.count} 条，覆盖 ${c.covered_seconds}s / 共 ${c.total_seconds}s。剪辑照表对位。`,
    '',
    c.entries.map(cueBlockMarkdown).join('\n\n---\n\n'),
    '',
  ].join('\n')
})

const downloadMarkdown = () => {
  if (!status.value?.entries?.length) { showToast('当前还没有可导出的配乐提示词'); return }
  download(fullMarkdown.value, '全剧配乐方案-music-prompts.md')
}

const copyAllPrompts = () => {
  const list = (status.value?.entries || []).filter((e) => e.prompt)
  if (!list.length) { showToast('当前还没有可复制的配乐提示词'); return }
  void copyText(
    list.map((e) => `${e.id} · ${e.title || kindOf(e)}\n${e.prompt}`).join('\n\n'),
    `${list.length} 条全剧配乐提示词`,
  )
}

const downloadCue = () => {
  if (!cue.value?.entries?.length) { showToast('当前还没有可导出的落位条目'); return }
  download(cueMarkdown.value, `配乐落位-${cue.value?.ep || ''}.md`)
}

const copyAllCues = () => {
  const list = cue.value?.entries || []
  if (!list.length) { showToast('当前还没有可复制的落位条目'); return }
  void copyText(list.map(cueBlockMarkdown).join('\n\n---\n\n'), `${list.length} 条落位条目`)
}

// ---------- watch（放最后：回调同步执行，避免 TDZ） ----------
watch(
  () => props.music,
  (m) => { if (m) localMusic.value = m },
  { immediate: true },
)
watch(
  () => [props.pid, props.ep] as const,
  () => {
    localMusic.value = null
    cue.value = null
    filter.value = ''
    view.value = 'library'
    sourceDoc.value = 'music'
    void loadMusic()
    void loadCue()
  },
  { immediate: true },
)
// 生成结束（busy 由 true → false）后刷新落位状态；曲库状态由工作台 loadProject 下发
watch(
  () => props.busy,
  (b, was) => { if (was && !b) void loadCue() },
)
</script>

<template>
  <div class="mp-wrap">
    <div v-if="toast" class="mp-toast">{{ toast }}</div>

    <!-- 顶部：标题 + 三视图切换 + 全局操作 -->
    <section class="mp-card mp-top">
      <div class="mp-top-l">
        <div class="mp-title-row">
          <b class="mp-title">全剧配乐</b>
          <span class="mp-tag">全剧共用 · 跨集不变</span>
          <span class="mp-count" :class="{ ok: isBookReady }">
            {{ isBookReady ? `${status?.count} 首已就绪` : '尚未建立全剧方案' }}
          </span>
          <span class="mp-dim-tag">纯文本 · 不生成音频</span>
        </div>
        <nav class="mp-tabs" aria-label="配乐视图切换">
          <button type="button" class="mp-tab" :class="{ on: view === 'library' }" @click="view = 'library'">
            曲库<span v-if="status?.count"> {{ status.count }}</span>
          </button>
          <button type="button" class="mp-tab" :class="{ on: view === 'cue' }" @click="view = 'cue'; loadCue()">
            落位单<span v-if="cue?.count"> {{ cue.count }}</span>
          </button>
          <button type="button" class="mp-tab" :class="{ on: view === 'source' }" @click="openSource(sourceDoc)">
            原文
          </button>
        </nav>
      </div>
      <div class="mp-top-r">
        <button type="button" class="mp-btn" :disabled="loading || cueLoading || busy"
                @click="loadMusic(); loadCue()">
          {{ loading || cueLoading ? '刷新中…' : '刷新' }}
        </button>
        <button type="button" class="mp-btn" title="在文档编辑器中查看、跑门禁或回退历史版本"
                @click="emit('open-doc', view === 'cue' ? 'music-cue' : 'music')">
          文档与历史 →
        </button>
      </div>
    </section>

    <!-- ============ 视图一：曲库 ============ -->
    <template v-if="view === 'library'">
      <p class="mp-desc">
        配乐是贯穿整部剧的听觉标识，统一保存在项目级《配乐方案.md》里，<b>不再随每集《视频提示词.md》重复生成</b>。
        一次设计好主题曲、角色主题、情绪配乐、插曲与转场音乐，整部剧共用；中文提示词可直接复制到配乐生成模型生成音频母带，
        也可在「落位单」视图把曲子排到本集镜头上。
      </p>

      <section class="mp-card mp-gen-box">
        <div class="mp-gen-row">
          <input
            v-model="extraInstruction" class="mp-inp" type="text" :disabled="busy"
            placeholder="可选补充要求：如「更国风」「主角与反派共用变奏动机」「片头曲更燃一点」…"
          />
          <button v-if="!busy" type="button" class="mp-btn primary mp-gen-btn"
                  :disabled="!llmConfigured"
                  :title="!llmConfigured ? '请先接入模型' : '为整部剧生成统一的《配乐方案.md》，所有集共用；覆盖前自动保存历史快照'"
                  @click="emit('run-music', { instruction: extraInstruction.trim() })">
            {{ isBookReady ? '重新生成全剧配乐' : 'AI 生成全剧配乐' }}
          </button>
          <button v-else type="button" class="mp-btn mp-stop-btn" @click="emit('stop-music')">■ 停止生成</button>
        </div>
        <div class="mp-gen-hint">
          不卡前置门禁：有项目简报就能生成；若已有分集大纲、剧本、导演定调或对标拆解，会自动读入作为音乐气质依据。覆盖旧版时自动存历史快照。
        </div>
      </section>

      <section v-if="liveVisible && isMusicRunning && !cueRunning" class="mp-card mp-live">
        <div class="mp-live-hd">
          <b>正在生成全剧《配乐方案.md》…</b>
          <span v-if="pipeThinkingChars" class="mp-live-meta">模型思考中（已思考 {{ pipeThinkingChars }} 字）</span>
          <span v-else class="mp-live-meta">准备中 / 连接模型…</span>
          <span class="mp-live-count">{{ (streamText || '').length }} 字</span>
        </div>
        <pre v-if="streamText" class="mp-live-pre">{{ streamText }}</pre>
      </section>
      <div v-if="pipeNotice && tabNoticeVisible" :class="['mp-notice', `is-${pipeNotice.kind}`]">{{ pipeNotice.text }}</div>

      <section v-if="status?.from_legacy && !status?.exists" class="mp-card mp-legacy-tip">
        <b>当前展示的是从各集旧《视频提示词.md》里汇集的配乐（{{ status.legacy_count }} 条），还不是统一的全剧方案</b>
        <p>这些条目编号带集号、按单集镜头区间铺乐。点上方「AI 生成统一全剧配乐」即可整合提炼为一套跨集共用的曲库，旧稿仍保留在原集文档中不受影响。</p>
      </section>

      <section v-if="status?.overview" class="mp-card mp-overview">
        <div class="mp-sec-hd"><b>音乐总纲（全剧声音基调与核心动机）</b></div>
        <div class="mp-overview-body">{{ status.overview }}</div>
      </section>

      <div class="mp-bar">
        <div class="mp-chips">
          <button type="button" class="mp-chip" :class="{ on: !filter }" @click="filter = ''">
            全部 {{ status?.count || 0 }}
          </button>
          <button v-for="k in kinds" :key="k" type="button" class="mp-chip"
                  :class="{ on: filter === k }" @click="filter = filter === k ? '' : k">
            {{ k }} {{ status?.by_kind?.[k] || 0 }}
          </button>
          <div class="mp-bar-ops">
            <button type="button" class="mp-btn" :disabled="!status?.count" @click="copyAllPrompts">复制全部提示词</button>
            <button type="button" class="mp-btn" :disabled="!status?.count" @click="downloadMarkdown">下载全剧配乐 .md</button>
          </div>
        </div>
      </div>

      <section v-if="!(status?.count)" class="mp-card mp-empty">
        <b>还没有全剧配乐方案</b>
        <p>点上方「AI 生成全剧配乐」即可一次产出「音乐总纲 + 主题曲 / 角色主题 / 情绪配乐 / 插曲 / 转场音乐」。</p>
        <p>也可以点右上角「原文」自己编写；不建议为每一集单独重做一套主题曲。</p>
      </section>

      <div v-else class="mp-list">
        <article v-for="m in entries" :key="m.id + (m.source_ep || '')" class="mp-card mp-item">
          <div class="mp-item-hd">
            <b>{{ m.label || m.id }}</b>
            <span class="mp-kind">{{ kindOf(m) }}</span>
            <span v-if="m.source_ep" class="mp-src-ep" title="来自旧版按集配乐文档">来自 {{ m.source_ep }}</span>
            <div class="mp-item-btns">
              <button type="button" class="mp-btn" @click="copyText(blockMarkdown(m), `整条 ${m.id}`)">复制整条</button>
              <button type="button" class="mp-btn primary" :disabled="!m.prompt"
                      @click="copyText(m.prompt, `「${m.title || m.id}」配乐提示词`)">复制配乐提示词</button>
            </div>
          </div>
          <div v-if="m.usage || m.range" class="mp-usage"><span>使用时机：</span>{{ m.usage || m.range }}</div>
          <div class="mp-meta">
            <span v-if="m.role" class="mp-meta-chip">作用：{{ m.role }}</span>
            <span v-if="m.mood" class="mp-meta-chip">情绪/乐器：{{ m.mood }}</span>
            <span v-if="m.forbid" class="mp-meta-chip forbid">禁用：{{ m.forbid }}</span>
          </div>
          <pre class="mp-prompt">{{ m.prompt || '（这一条还没写可复制提示词）' }}</pre>
          <div v-if="warnById[m.id]?.length" class="mp-warn">
            <p v-for="(w, i) in warnById[m.id]" :key="i">提示：{{ w }}</p>
          </div>
        </article>
        <div v-if="!entries.length" class="mp-card mp-empty">当前筛选类型下还没有条目。</div>
      </div>

      <section v-if="status?.exists && status?.missing_kinds?.length && (status?.count || 0) > 0" class="mp-foot-warn">
        温和建议：全剧核心曲库可考虑补充「{{ status.missing_kinds.join('、') }}」（只是优化建议，不影响任何集的创作与导出；若剧型确不需要可忽略）。
      </section>
      <section v-if="(status?.count || 0) > 0 && issues.filter(i => !i.ref).length" class="mp-foot-warn">
        <p v-for="(it, i) in issues.filter(i => !i.ref)" :key="i">· {{ it.message }}</p>
      </section>
    </template>

    <!-- ============ 视图二：落位单 ============ -->
    <template v-else-if="view === 'cue'">
      <p class="mp-desc">
        落位单把全剧曲库排到<b>本集镜头</b>上（集级《配乐落位.md》，CUE-* 条目）：哪一段进哪首、何时淡入淡出、强度多少——剪辑照表对位，
        导出提示词包时随集附带。生成由<b>规则引擎预排</b>（集开场 / 集尾钩子 / 静默留白 / 打戏 / 情绪爆点 / 角色登场），模型只负责选曲与细化，全程无需手动逐镜指定。
      </p>

      <section class="mp-card mp-gen-box">
        <div class="mp-gen-row">
          <input v-model="cueInstruction" class="mp-inp" type="text" :disabled="busy"
                 placeholder="可选补充要求：如「打戏用更燃的」「集尾钩子更短促」「第 2 镜留白彻底静音」…" />
          <button v-if="!busy" type="button" class="mp-btn primary mp-gen-btn"
                  :disabled="!llmConfigured || !cue?.book_exists || !(cue?.shots?.length)"
                  :title="!llmConfigured ? '请先接入模型'
                    : !cue?.book_exists ? '先在「曲库」视图生成全剧配乐，再回来落位'
                    : !(cue?.shots?.length) ? '先完成本集分镜，落位才有镜头可排'
                    : '按规则引擎预排生成本集《配乐落位.md》；覆盖前自动保存历史快照'"
                  @click="startGenerateCue">
            {{ cue?.exists ? '重新生成本集落位' : 'AI 生成本集落位' }}
          </button>
          <button v-else type="button" class="mp-btn mp-stop-btn" @click="emit('stop-music')">■ 停止生成</button>
        </div>
        <div class="mp-gen-hint">
          前置：全剧曲库{{ cue?.book_exists ? '已建立 ✓' : '未建立 ✗（先去曲库视图生成）' }}、本集分镜{{ cue?.shots?.length ? `已完成 ✓（${cue.shots.length} 镜）` : '未完成 ✗' }}。
          生成时以规则引擎预排为底稿，可换同类型曲目、合并相邻铺底；区间时长自动等于分镜之和。
        </div>
      </section>

      <section v-if="liveVisible && cueRunning" class="mp-card mp-live">
        <div class="mp-live-hd">
          <b>正在生成《配乐落位.md》…</b>
          <span v-if="pipeCur?.stage === 'music-cue'" class="mp-live-meta">{{ pipeCur.name }} 生成中</span>
          <span v-else-if="pipeThinkingChars" class="mp-live-meta">模型思考中（已思考 {{ pipeThinkingChars }} 字）</span>
          <span v-else class="mp-live-meta">准备中 / 连接模型…</span>
          <span class="mp-live-count">{{ (streamText || '').length }} 字</span>
        </div>
        <pre v-if="streamText" class="mp-live-pre">{{ streamText }}</pre>
      </section>
      <div v-if="pipeNotice && tabNoticeVisible" :class="['mp-notice', `is-${pipeNotice.kind}`]">{{ pipeNotice.text }}</div>

      <!-- 时间轴 -->
      <section v-if="cue?.shots?.length" class="mp-card mp-tl-card">
        <div class="mp-tl-hd">
          <b>本集配乐时间轴</b>
          <span class="mp-tl-meta">{{ cue?.total_seconds }}s · 已落位 {{ cue?.covered_seconds }}s（{{ cueCoverage }}%）</span>
          <div class="mp-tl-legend">
            <span v-for="k in (cue?.kinds || [])" :key="k" class="mp-lg">
              <i :class="'k-' + (KIND_SLUG[k] || '')"></i>{{ k }}
            </span>
            <span class="mp-lg"><i class="k-gap"></i>未落位</span>
          </div>
        </div>
        <div class="mp-tl-lane">
          <div v-for="(seg, i) in cueSegs" :key="i" class="mp-tl-seg" :class="'k-' + seg.slug"
               :style="{ flexGrow: seg.seconds }"
               :title="segTitle(seg)">
            <span class="mp-tl-seg-t">{{ seg.cue ? seg.cueTitle : '留白' }}</span>
            <span class="mp-tl-seg-s">{{ seg.seconds }}s</span>
          </div>
        </div>
        <div class="mp-tl-ruler">
          <span>0s</span>
          <span>{{ Math.round((cue?.total_seconds || 0) / 2) }}s</span>
          <span>{{ cue?.total_seconds }}s</span>
        </div>
      </section>

      <!-- 未生成：规则引擎预排预览 -->
      <section v-if="!cue?.exists && cue?.plan?.length" class="mp-card mp-plan">
        <div class="mp-sec-hd">
          <b>规则引擎预排（尚未生成，点上方按钮按此落位）</b>
          <span class="mp-dim-tag">零成本 · 从分镜字段推导</span>
        </div>
        <ol class="mp-plan-list">
          <li v-for="(s, i) in cue.plan" :key="i">
            <b>{{ s.title }}</b>
            <span class="mp-plan-shots">{{ s.shots.join('、') }}</span>
            <span class="mp-plan-sec">{{ s.seconds }}s</span>
            <span class="mp-plan-sug">建议 {{ s.suggest || '—' }}</span>
            <span class="mp-plan-why">{{ s.reason }}</span>
          </li>
        </ol>
        <div v-for="(n, i) in cue.plan_notes" :key="'n' + i" class="mp-plan-note">· {{ n }}</div>
      </section>

      <section v-if="cue?.exists" class="mp-card mp-overview">
        <div class="mp-sec-hd">
          <b>落位条目（{{ cue.count }} 条 · {{ cue.doc }}）</b>
          <div class="mp-bar-ops">
            <button type="button" class="mp-btn" :disabled="!cue.count" @click="copyAllCues">复制全部</button>
            <button type="button" class="mp-btn" :disabled="!cue.count" @click="downloadCue">下载落位 .md</button>
          </div>
        </div>
      </section>

      <div v-if="cue?.exists" class="mp-list">
        <article v-for="e in cue.entries" :key="e.id" class="mp-card mp-item">
          <div class="mp-item-hd">
            <b>{{ e.id }} · {{ e.title }}</b>
            <span v-if="e.music_kind" class="mp-kind">{{ e.music_kind }}</span>
            <div class="mp-item-btns">
              <button type="button" class="mp-btn" @click="copyText(cueBlockMarkdown(e), `整条 ${e.id}`)">复制整条</button>
            </div>
          </div>
          <div class="mp-usage"><span>镜头：</span>{{ e.shot_field }}<span> · {{ e.duration ?? '—' }}s</span></div>
          <div class="mp-meta">
            <span class="mp-meta-chip">曲目：{{ e.music_field }}{{ e.music_title ? `《${e.music_title}》` : '' }}</span>
            <span v-if="e.inout" class="mp-meta-chip">进出：{{ e.inout }}</span>
            <span v-if="e.intensity" class="mp-meta-chip">强度：{{ e.intensity }}</span>
            <span v-if="e.trigger" class="mp-meta-chip">触发：{{ e.trigger }}</span>
          </div>
          <div v-if="cueWarnById[e.id]?.length" class="mp-warn">
            <p v-for="(w, i) in cueWarnById[e.id]" :key="i">提示：{{ w }}</p>
          </div>
        </article>
      </div>

      <section v-if="cueGlobalIssues.length" class="mp-foot-warn">
        <p v-for="(it, i) in cueGlobalIssues" :key="i">· {{ it.message }}</p>
      </section>

      <section v-if="cue && !cue.exists && cue.shots.length && !cue.plan.length" class="mp-card mp-empty">
        <b>暂时无法预排</b>
        <p>分镜存在但未解析出 SHOT 条目——请确认本集《分镜.md》已按 `## SHOT-... · 名称` 格式完成。</p>
      </section>
      <section v-if="cue && !cue.book_exists" class="mp-foot-warn">
        全剧曲库尚未建立：先在「曲库」视图生成《配乐方案.md》，落位时才能选曲。
      </section>
    </template>

    <!-- ============ 视图三：原文 ============ -->
    <template v-else>
      <section class="mp-card mp-edit-box">
        <div class="mp-edit-hd">
          <b>编辑{{ sourceTitle }}</b>
          <div class="mp-edit-ops">
            <button type="button" class="mp-btn" :disabled="editSaving"
                    @click="view = sourceDoc === 'music-cue' ? 'cue' : 'library'">取消</button>
            <button type="button" class="mp-btn primary" :disabled="editSaving" @click="saveEdit">
              {{ editSaving ? '保存中…' : '保存' }}
            </button>
          </div>
        </div>
        <div class="mp-src-switch">
          <button type="button" class="mp-chip" :class="{ on: sourceDoc === 'music' }"
                  @click="openSource('music')">《配乐方案.md》全剧曲库</button>
          <button type="button" class="mp-chip" :class="{ on: sourceDoc === 'music-cue' }"
                  @click="openSource('music-cue')">《配乐落位.md》本集落位</button>
        </div>
        <p class="mp-desc">
          曲库：保留 `## 音乐总纲` 与 `## MUSIC-01 · &lt;名称&gt;` 结构、五字段与 `### 可复制提示词` 引用块。
          落位：保留 `## CUE-&lt;EP&gt;-001 · &lt;名称&gt;` 与 镜头/时长/曲目/进出/强度/触发 字段。保存前自动快照旧版本。
        </p>
        <div v-if="editError" class="mp-warn-line">{{ editError }}</div>
        <textarea v-model="draftText" class="mp-textarea" spellcheck="false" />
      </section>
    </template>
  </div>
</template>

<style scoped>
.mp-wrap {
  position: relative;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: var(--dr-text-1);
}
.mp-toast {
  position: sticky;
  top: 0;
  z-index: 5;
  align-self: center;
  padding: 5px 14px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--dr-ok-text);
  background: var(--dr-ok-bg);
  border: 1px solid var(--dr-ok-bd, currentColor);
}
.mp-card {
  background: var(--dr-surface);
  border: 1px solid var(--dr-line);
  border-radius: 10px;
  padding: 12px 14px;
}
.mp-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.mp-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mp-title { font-size: 15px; font-weight: 600; color: var(--dr-text-1); }
.mp-count { font-size: 12px; padding: 1px 6px; border-radius: 4px; background: var(--dr-surface-3, rgba(127,127,127,0.14)); color: var(--dr-text-3); }
.mp-count.ok { color: var(--dr-ok-text); background: var(--dr-ok-bg); }
.mp-tag { font-size: 11px; font-weight: 600; color: var(--dr-accent); border: 1px solid color-mix(in srgb, var(--dr-accent) 45%, transparent); border-radius: 4px; padding: 0 6px; }
.mp-dim-tag { font-size: 11px; color: var(--dr-text-3); border: 1px solid var(--dr-line); border-radius: 4px; padding: 0 6px; }
.mp-desc { margin: 0; font-size: 12px; color: var(--dr-text-3); line-height: 1.65; }
.mp-desc b { color: var(--dr-text-2); }
.mp-top-r { display: flex; gap: 6px; flex-wrap: wrap; }

/* 三视图切换 */
.mp-tabs { display: flex; gap: 4px; margin-top: 9px; }
.mp-tab {
  border: 1px solid var(--dr-line); background: transparent; color: var(--dr-text-2);
  border-radius: 7px; padding: 4px 14px; font-size: 12.5px; cursor: pointer;
}
.mp-tab span { font-size: 11px; opacity: .7; margin-left: 3px; }
.mp-tab.on {
  border-color: var(--dr-accent); color: var(--dr-accent);
  background: var(--dr-accent-soft); font-weight: 600;
}

.mp-btn {
  border: 1px solid var(--dr-line-2);
  background: transparent;
  color: var(--dr-text-2);
  border-radius: 7px;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.mp-btn:hover:not(:disabled) { color: var(--dr-text-1); border-color: var(--dr-accent); }
.mp-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.mp-btn.primary { color: var(--dr-accent); border-color: var(--dr-accent); background: var(--dr-accent-soft); font-weight: 600; }
.mp-stop-btn { color: var(--dr-bad-text, var(--dr-warn-text)); border-color: currentColor; }

.mp-gen-box { display: flex; flex-direction: column; gap: 7px; border-color: color-mix(in srgb, var(--dr-accent) 35%, var(--dr-line)); }
.mp-gen-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mp-inp {
  flex: 1;
  min-width: 240px;
  border: 1px solid var(--dr-line-2);
  background: var(--dr-surface-2);
  color: var(--dr-text-1);
  border-radius: 7px;
  padding: 6px 10px;
  font-size: 12px;
  outline: none;
}
.mp-inp:focus { border-color: var(--dr-accent); }
.mp-inp::placeholder { color: var(--dr-text-3); }
.mp-gen-btn { padding: 6px 14px; font-size: 12.5px; }
.mp-gen-hint { font-size: 11.5px; color: var(--dr-text-3); }
.mp-warn-line { font-size: 12px; color: var(--dr-warn-text); }

.mp-live { display: flex; flex-direction: column; gap: 8px; }
.mp-live-hd { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 12.5px; }
.mp-live-meta { color: var(--dr-accent); font-size: 12px; }
.mp-live-count { margin-left: auto; font-size: 11.5px; color: var(--dr-text-3); }
.mp-live-pre {
  margin: 0; padding: 10px 12px; border-radius: 8px; max-height: 320px; overflow: auto;
  background: var(--dr-code-bg); color: var(--dr-text-1); font-size: 12px; line-height: 1.65; white-space: pre-wrap;
}
.mp-notice {
  padding: 8px 12px; border-radius: 8px; font-size: 12px;
  color: var(--dr-accent); background: var(--dr-accent-soft); border: 1px solid color-mix(in srgb, var(--dr-accent) 40%, transparent);
}
.mp-notice.is-bad { color: var(--dr-bad-text, var(--dr-warn-text)); }
.mp-notice.is-ok { color: var(--dr-ok-text); background: var(--dr-ok-bg); }

/* 原文编辑 */
.mp-edit-box { display: flex; flex-direction: column; gap: 8px; }
.mp-edit-hd { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.mp-edit-ops { display: flex; gap: 6px; }
.mp-src-switch { display: flex; gap: 6px; }
.mp-textarea {
  width: 100%; min-height: 460px; box-sizing: border-box; resize: vertical;
  border: 1px solid var(--dr-line-2); border-radius: 8px; padding: 10px 12px;
  background: var(--dr-code-bg); color: var(--dr-text-1); font-size: 12.5px; line-height: 1.7; font-family: monospace;
}

.mp-legacy-tip { display: flex; flex-direction: column; gap: 6px; border-color: color-mix(in srgb, var(--dr-warn-text) 40%, transparent); }
.mp-legacy-tip b { font-size: 12.5px; color: var(--dr-warn-text); }
.mp-legacy-tip p { margin: 0; font-size: 12px; color: var(--dr-text-2); line-height: 1.65; }

.mp-overview { display: flex; flex-direction: column; gap: 8px; }
.mp-sec-hd { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.mp-sec-hd b { font-size: 13px; color: var(--dr-text-1); }
.mp-overview-body { font-size: 12.5px; line-height: 1.8; color: var(--dr-text-2); white-space: pre-wrap; }

.mp-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.mp-chips { display: flex; gap: 6px; flex-wrap: wrap; flex: 1; align-items: center; }
.mp-chip {
  border: 1px solid var(--dr-line); background: transparent; color: var(--dr-text-2);
  font-size: 11.5px; padding: 3px 10px; border-radius: 6px; cursor: pointer;
}
.mp-chip.on { border-color: var(--dr-accent); color: var(--dr-accent); background: var(--dr-accent-soft); font-weight: 600; }
.mp-bar-ops { display: flex; gap: 6px; margin-left: auto; }

.mp-empty { display: flex; flex-direction: column; gap: 8px; }
.mp-empty b { font-size: 13.5px; color: var(--dr-text-1); }
.mp-empty p { margin: 0; font-size: 12.5px; line-height: 1.75; color: var(--dr-text-2); }

.mp-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(440px, 1fr)); gap: 10px; }
.mp-item { display: flex; flex-direction: column; min-width: 0; }
.mp-item-hd { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mp-item-hd b { font-size: 13px; color: var(--dr-text-1); }
.mp-kind { font-size: 11px; color: var(--dr-accent); border: 1px solid color-mix(in srgb, var(--dr-accent) 45%, transparent); border-radius: 4px; padding: 0 6px; }
.mp-src-ep { font-size: 11px; color: var(--dr-warn-text); }
.mp-item-btns { margin-left: auto; display: flex; gap: 6px; }
.mp-usage { margin-top: 8px; font-size: 12px; line-height: 1.6; color: var(--dr-text-2); }
.mp-usage span { color: var(--dr-text-3); }
.mp-meta { display: flex; flex-direction: column; gap: 4px; margin: 6px 0 10px; }
.mp-meta-chip { font-size: 11.5px; line-height: 1.55; color: var(--dr-text-2); background: var(--dr-surface-2); border-radius: 5px; padding: 4px 8px; }
.mp-meta-chip.forbid { color: var(--dr-warn-text); }
.mp-prompt {
  margin: 0; padding: 10px 12px; border-radius: 8px;
  background: var(--dr-code-bg); color: var(--dr-text-1); font-size: 12px; line-height: 1.65;
  white-space: pre-wrap; word-break: break-word; user-select: all;
}
.mp-warn { margin-top: 6px; font-size: 11.5px; color: var(--dr-warn-text); }
.mp-warn p { margin: 2px 0; }
.mp-foot-warn { font-size: 12px; color: var(--dr-warn-text); padding: 0 4px; line-height: 1.6; }

/* ---------- 落位单：时间轴（DAW 式单轨） ---------- */
.mp-tl-card { display: flex; flex-direction: column; gap: 9px; }
.mp-tl-hd { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; font-size: 13px; }
.mp-tl-hd b { color: var(--dr-text-1); }
.mp-tl-meta { font-size: 12px; color: var(--dr-text-3); }
.mp-tl-legend { display: flex; gap: 10px; flex-wrap: wrap; margin-left: auto; }
.mp-lg { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dr-text-3); }
.mp-lg i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }

.mp-tl-lane {
  display: flex; gap: 2px; height: 52px; border-radius: 8px; overflow: hidden;
  background: var(--dr-surface-2); border: 1px solid var(--dr-line);
}
.mp-tl-seg {
  position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center;
  min-width: 30px; overflow: hidden; font-size: 10.5px; line-height: 1.25; color: #fff;
  transition: filter .15s;
}
.mp-tl-seg:hover { filter: brightness(1.12); }
.mp-tl-seg-t { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 4px; }
.mp-tl-seg-s { font-size: 9.5px; opacity: .85; }
.mp-tl-seg.k-theme { background: #5b6ad8; }
.mp-tl-seg.k-char { background: #1c9c8f; }
.mp-tl-seg.k-mood { background: #d9922f; }
.mp-tl-seg.k-insert { background: #c94f6d; }
.mp-tl-seg.k-trans { background: #3f8fc4; }
.mp-tl-seg.k-other { background: #7b8290; }
.mp-tl-seg.k-gap {
  background: repeating-linear-gradient(45deg, rgba(127,127,127,.16) 0 6px, transparent 6px 12px);
  color: var(--dr-text-3);
}
.mp-tl-ruler { display: flex; justify-content: space-between; font-size: 10.5px; color: var(--dr-text-3); }

/* 预排预览 */
.mp-plan { display: flex; flex-direction: column; gap: 8px; }
.mp-plan-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; }
.mp-plan-list li { font-size: 12px; line-height: 1.6; color: var(--dr-text-2); }
.mp-plan-list li b { color: var(--dr-text-1); margin-right: 6px; }
.mp-plan-shots { color: var(--dr-text-3); font-size: 11.5px; }
.mp-plan-sec { color: var(--dr-accent); font-size: 11.5px; margin-left: 8px; }
.mp-plan-sug { color: var(--dr-text-2); font-size: 11.5px; margin-left: 8px; }
.mp-plan-why { color: var(--dr-text-3); font-size: 11.5px; margin-left: 8px; }
.mp-plan-note { font-size: 11.5px; color: var(--dr-warn-text); }

/* 色块图例色标 */
.mp-lg i.k-theme { background: #5b6ad8; }
.mp-lg i.k-char { background: #1c9c8f; }
.mp-lg i.k-mood { background: #d9922f; }
.mp-lg i.k-insert { background: #c94f6d; }
.mp-lg i.k-trans { background: #3f8fc4; }
.mp-lg i.k-gap { background: repeating-linear-gradient(45deg, rgba(127,127,127,.35) 0 4px, transparent 4px 8px); border: 1px solid var(--dr-line); }
</style>
