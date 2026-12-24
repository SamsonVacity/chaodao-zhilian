<script setup lang="ts">
/**
 * 配乐提示词独立面板（MUSIC-* 纯文本）。
 * 边界：只整理与复制/导出提示词文本，不生成音频；生成入口复用「视频提示词」阶段。
 */
import { computed, ref, watch } from 'vue'
import type { DramaMusicEntry, DramaMusicStatus } from '@/api/drama'
import { getDramaMusic } from '@/api/drama'

const props = defineProps<{
  pid: string
  ep: string
  episodes: string[]
  music?: DramaMusicStatus | null
  vpChars: number
  vpStatus?: string
  canRun: boolean
  busy: boolean
  llmConfigured: boolean
  runBlockReason?: string
}>()

const emit = defineEmits<{
  (e: 'select-ep', ep: string): void
  (e: 'goto-vp'): void
  (e: 'run-vp'): void
}>()

const localMusic = ref<DramaMusicStatus | null>(null)
watch(
  () => props.music,
  (m) => { if (m) localMusic.value = m },
  { immediate: true },
)
watch(
  () => [props.pid, props.ep],
  () => { localMusic.value = null; filter.value = ''; void loadMusic() },
)

const status = computed(() => localMusic.value || props.music || null)
const kinds = computed(() => status.value?.kinds || ['主题曲', '插曲', '过渡音乐', '背景音乐'])
const filter = ref('')
const entries = computed(() => {
  const list = status.value?.entries || []
  return filter.value ? list.filter((e) => e.kind === filter.value) : list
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

const loading = ref(false)
const loadMusic = async () => {
  if (!props.pid || !props.ep) return
  loading.value = true
  try {
    localMusic.value = await getDramaMusic(props.pid, props.ep)
  } catch {
    /* 接口失败时退回 props.music 展示 */
  } finally {
    loading.value = false
  }
}

const toast = ref('')
let toastTimer: number | null = null
const showToast = (t: string) => {
  toast.value = t
  if (toastTimer) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { toast.value = '' }, 2600)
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
  showToast(ok ? `${label}已复制` : '复制失败，请手动选中提示词复制')
}

const blockMarkdown = (e: DramaMusicEntry) =>
  [
    `## ${e.id} · ${e.title || e.kind || '配乐'}`,
    `- 类型：${e.kind || '—'}`,
    `- 区间：${e.range || '—'}`,
    `- 剧情作用：${e.role || '—'}`,
    `- 情绪与乐器：${e.mood || '—'}`,
    `- 禁用：${e.forbid || '—'}`,
    '',
    '### 可复制提示词',
    `> ${e.prompt || ''}`,
  ].join('\n')

const fullMarkdown = computed(() => {
  const list = status.value?.entries || []
  const head = [
    `# ${props.ep} 配乐提示词（MUSIC-*）`,
    '',
    '> 纯文本提示词：复制到外部配乐模型（如 Suno / Udio）使用；工坊内不生成音频。',
    '',
  ].join('\n')
  return head + list.map(blockMarkdown).join('\n\n---\n\n') + '\n'
})

const downloadMarkdown = () => {
  const list = status.value?.entries || []
  if (!list.length) { showToast('当前还没有可导出的配乐提示词'); return }
  const blob = new Blob([fullMarkdown.value], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${props.ep}-music-prompts.md`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const copyAllPrompts = () => {
  const list = (status.value?.entries || []).filter((e) => e.prompt)
  if (!list.length) { showToast('当前还没有可复制的配乐提示词'); return }
  void copyText(list.map((e) => `${e.id} · ${e.title || e.kind}\n${e.prompt}`).join('\n\n'), `${list.length} 条配乐提示词（共 ${list.length} 条）`)
}
</script>

<template>
  <div class="mp-wrap">
    <div v-if="toast" class="mp-toast">{{ toast }}</div>

    <section class="mp-card mp-top">
      <div class="mp-top-l">
        <div class="mp-title-row">
          <b class="mp-title">配乐提示词（MUSIC-*）</b>
          <span class="mp-count" :class="{ ok: (status?.count || 0) > 0 }">{{ status?.count || 0 }} 条</span>
          <span class="mp-tag">纯文本 · 工坊不生成音频</span>
        </div>
        <p class="mp-desc">
          主题曲 / 插曲 / 过渡音乐 / 背景音乐四类英文提示词，随「视频提示词」阶段写在《视频提示词.md》末尾，可直接复制到 Suno、Udio 等外部配乐模型使用。
        </p>
      </div>
      <div class="mp-top-r">
        <button type="button" class="mp-btn" :disabled="loading || busy" @click="loadMusic">{{ loading ? '刷新中…' : '刷新' }}</button>
        <button type="button" class="mp-btn" :disabled="!(status?.count)" @click="copyAllPrompts">复制全部提示词</button>
        <button type="button" class="mp-btn" :disabled="!(status?.count)" @click="downloadMarkdown">下载本集配乐 .md</button>
        <button type="button" class="mp-btn" @click="emit('goto-vp')">打开《视频提示词》→</button>
      </div>
    </section>

    <!-- 集切换 + 四类筛选条 -->
    <div class="mp-bar">
      <div class="mp-eps" v-if="episodes.length">
        <span class="mp-bar-k">分集</span>
        <select class="mp-ep-sel" :value="ep" @change="emit('select-ep', ($event.target as HTMLSelectElement).value)">
          <option v-for="e in episodes" :key="e" :value="e">{{ e }}</option>
        </select>
      </div>
      <div class="mp-chips">
        <button type="button" class="mp-chip" :class="{ on: !filter }" @click="filter = ''">
          全部 {{ status?.count || 0 }}
        </button>
        <button
          v-for="k in kinds"
          :key="k"
          type="button"
          class="mp-chip"
          :class="{ on: filter === k, miss: !(status?.by_kind?.[k]) }"
          @click="filter = filter === k ? '' : k"
        >
          {{ k }} {{ status?.by_kind?.[k] || 0 }}
        </button>
      </div>
      <button
        v-if="status?.missing_kinds?.length || !(status?.count)"
        type="button"
        class="mp-btn primary"
        :disabled="busy || !canRun"
        :title="!llmConfigured ? '未接入模型' : (busy ? '有生成任务进行中' : (runBlockReason || '重跑视频提示词会在文末生成/补齐四类 MUSIC-* 配乐提示词，旧稿自动存历史版本'))"
        @click="emit('run-vp')"
      >
        {{ busy ? '生成进行中…' : (vpChars > 0 ? '重跑视频提示词补齐配乐' : '生成视频提示词（含配乐）') }}
      </button>
    </div>

    <div v-if="busy" class="mp-notice">
      正在后台生成（配乐提示词随「视频提示词」最后一段产出）。可留在本页等自动刷新，或点上方「打开《视频提示词》」看实时流式输出。
    </div>

    <!-- 空态：解释为什么还没有，以及怎么补 -->
    <section v-if="!(status?.count)" class="mp-card mp-empty">
      <b>当前 {{ ep }} 还没有配乐提示词（MUSIC-*）</b>
      <p v-if="vpChars > 0">
        本集《视频提示词.md》已有正文（{{ vpChars }} 字），但里面还没有 `## MUSIC-*` 条目——通常是旧稿在加入配乐要求之前生成。
        点上方「重跑视频提示词补齐配乐」即可在文末按四类生成（重跑前会自动保存历史版本）；也可以手动在文末按 `## MUSIC-{{ ep }}-01 · 名称` 格式添加。
      </p>
      <p v-else>
        配乐提示词不单独建流水线阶段，而是随「视频提示词」一起产出。需要先完成上游「分镜」后再跑「视频提示词」；
        也可以点「打开《视频提示词》」手动在文档末尾按 `## MUSIC-{{ ep }}-01 · 名称` 添加。
      </p>
      <div v-if="runBlockReason && !busy" class="mp-block-tip">
        <span>暂时不能自动跑：{{ runBlockReason }}</span>
        <button type="button" class="mp-btn" @click="emit('goto-vp')">去「视频提示词」处理卡点 →</button>
      </div>
      <div class="mp-empty-fmt">
        <span>每条包含：镜头区间 · 剧情作用 · 情绪与乐器 · 禁用项 · 英文提示词（默认纯音乐 instrumental, no vocals）</span>
      </div>
    </section>

    <!-- 配乐条目列表 -->
    <div v-else class="mp-list">
      <article v-for="m in entries" :key="m.id" class="mp-card mp-item">
        <div class="mp-item-hd">
          <b>{{ m.label || m.id }}</b>
          <span class="mp-kind">{{ m.kind }}</span>
          <div class="mp-item-btns">
            <button type="button" class="mp-btn" @click="copyText(blockMarkdown(m), `整条 ${m.id}`)">复制整条</button>
            <button type="button" class="mp-btn primary" :disabled="!m.prompt" @click="copyText(m.prompt, `「${m.title || m.id}」配乐提示词`)">
              复制配乐提示词
            </button>
          </div>
        </div>
        <div class="mp-meta">
          <span v-if="m.range" class="mp-meta-chip">区间：{{ m.range }}</span>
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

    <section v-if="status?.missing_kinds?.length && (status?.count || 0) > 0" class="mp-foot-warn">
      未覆盖类型：{{ status.missing_kinds.join('、') }}。可点上方「重跑视频提示词补齐配乐」补齐（若本片确实不需要某类，在文档中注明「本片不需要…」即可）。
    </section>
    <section v-if="(status?.count || 0) > 0 && issues.filter(i => !i.ref).length" class="mp-foot-warn">
      <p v-for="(it, i) in issues.filter(i => !i.ref)" :key="i">· {{ it.message }}</p>
    </section>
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
.mp-tag { font-size: 11px; color: var(--dr-accent); border: 1px solid color-mix(in srgb, var(--dr-accent) 45%, transparent); border-radius: 4px; padding: 0 6px; }
.mp-desc { margin: 6px 0 0; font-size: 12px; color: var(--dr-text-3); line-height: 1.6; }
.mp-top-r { display: flex; gap: 6px; flex-wrap: wrap; }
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
.mp-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.mp-bar-k { font-size: 12px; color: var(--dr-text-3); margin-right: 4px; }
.mp-eps { display: flex; align-items: center; }
.mp-ep-sel {
  border: 1px solid var(--dr-line-2);
  background: var(--dr-surface);
  color: var(--dr-text-1);
  border-radius: 6px;
  padding: 3px 8px;
  font-size: 12px;
}
.mp-chips { display: flex; gap: 6px; flex-wrap: wrap; flex: 1; }
.mp-chip {
  border: 1px solid var(--dr-line);
  background: transparent;
  color: var(--dr-text-2);
  font-size: 11.5px;
  padding: 3px 10px;
  border-radius: 6px;
  cursor: pointer;
}
.mp-chip.on { border-color: var(--dr-accent); color: var(--dr-accent); background: var(--dr-accent-soft); font-weight: 600; }
.mp-chip.miss:not(.on) { border-style: dashed; color: var(--dr-warn-text); }
.mp-notice {
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 12px;
  color: var(--dr-accent);
  background: var(--dr-sel-ring, var(--dr-accent-soft));
  border: 1px solid var(--dr-sel-bd, var(--dr-accent));
}
.mp-empty { display: flex; flex-direction: column; gap: 8px; }
.mp-empty b { font-size: 13.5px; color: var(--dr-text-1); }
.mp-empty p { margin: 0; font-size: 12.5px; line-height: 1.75; color: var(--dr-text-2); }
.mp-block-tip { font-size: 12px; color: var(--dr-warn-text); display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.mp-empty-fmt { font-size: 11.5px; color: var(--dr-text-3); }
.mp-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(440px, 1fr)); gap: 10px; }
.mp-item { display: flex; flex-direction: column; min-width: 0; }
.mp-item-hd { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mp-item-hd b { font-size: 13px; color: var(--dr-text-1); }
.mp-kind { font-size: 11px; color: var(--dr-accent); border: 1px solid color-mix(in srgb, var(--dr-accent) 45%, transparent); border-radius: 4px; padding: 0 6px; }
.mp-item-btns { margin-left: auto; display: flex; gap: 6px; }
.mp-meta { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.mp-meta-chip { font-size: 11px; color: var(--dr-text-2); background: var(--dr-surface-2); border-radius: 5px; padding: 2px 7px; }
.mp-meta-chip.forbid { color: var(--dr-warn-text); }
.mp-prompt {
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--dr-code-bg);
  color: var(--dr-text-1);
  font-size: 12px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
  user-select: all;
}
.mp-warn { margin-top: 6px; font-size: 11.5px; color: var(--dr-warn-text); }
.mp-warn p { margin: 2px 0; }
.mp-foot-warn { font-size: 12px; color: var(--dr-warn-text); padding: 0 4px; line-height: 1.6; }
</style>
