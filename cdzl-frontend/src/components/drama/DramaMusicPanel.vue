<script setup lang="ts">
/**
 * 全剧配乐工作台（项目级《配乐方案.md》，贯穿整部剧所有分集共用一份）。
 * 边界：只生成、整理、编辑与导出配乐提示词文本，不生成音频文件；
 * AI 生成走书级可选阶段 `music`，不再写入各集《视频提示词.md》。
 */
import { computed, ref, watch } from 'vue'
import type { DramaMusicEntry, DramaMusicStatus } from '@/api/drama'
import { getDramaMusic, getDramaStageDoc, saveDramaStageDoc } from '@/api/drama'

const props = defineProps<{
  pid: string
  music?: DramaMusicStatus | null
  busy: boolean
  llmConfigured: boolean
  cloudAllow?: boolean
  streamText?: string
  pipeCur?: { stage: string; name: string; index?: number; total?: number } | null
  pipeThinkingChars?: number
  pipeNotice?: { kind: 'info' | 'ok' | 'warn' | 'bad'; text: string } | null
}>()

const emit = defineEmits<{
  (e: 'run-music', opts: { useCloud: boolean; instruction: string }): void
  (e: 'stop-music'): void
  (e: 'open-doc'): void
  (e: 'saved'): void
}>()

const FALLBACK_KINDS = ['主题曲', '角色主题', '情绪配乐', '插曲', '转场音乐']

const localMusic = ref<DramaMusicStatus | null>(null)
watch(
  () => props.music,
  (m) => { if (m) localMusic.value = m },
  { immediate: true },
)
watch(
  () => props.pid,
  () => {
    localMusic.value = null
    filter.value = ''
    editing.value = false
    void loadMusic()
  },
)

const status = computed(() => localMusic.value || props.music || null)
const kinds = computed(() => status.value?.kinds?.length ? status.value.kinds : FALLBACK_KINDS)
const filter = ref('')
const kindOf = (e: DramaMusicEntry) => e.kind_bucket || e.kind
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
  return !!(n && /配乐|音乐|方案|门禁/.test(String(n.text || '')))
})

const loading = ref(false)
const loadMusic = async () => {
  if (!props.pid) return
  loading.value = true
  try {
    localMusic.value = await getDramaMusic(props.pid)
  } catch {
    /* 接口失败时退回 props.music 展示 */
  } finally {
    loading.value = false
  }
}

// ---------- AI 生成全剧配乐 ----------
const extraInstruction = ref('')
const useCloud = ref(false)
watch(
  () => props.cloudAllow,
  (v) => { if (v === false) useCloud.value = false },
)

const startGenerate = () => {
  emit('run-music', { useCloud: useCloud.value, instruction: extraInstruction.value.trim() })
}

const isMusicRunning = computed(() =>
  props.busy && (!props.pipeCur || props.pipeCur.stage === 'music'),
)

// ---------- 在线编辑《配乐方案.md》 ----------
const editing = ref(false)
const draftText = ref('')
const editSaving = ref(false)
const editError = ref('')

const startEdit = async () => {
  if (!props.pid || editing.value) return
  editError.value = ''
  editSaving.value = true
  try {
    const d = await getDramaStageDoc(props.pid, 'music')
    draftText.value = d?.text || ''
    editing.value = true
  } catch (e: any) {
    editError.value = e?.response?.data?.message || e?.message || '读取配乐方案原文失败'
  } finally {
    editSaving.value = false
  }
}

const saveEdit = async () => {
  if (!props.pid || editSaving.value) return
  editSaving.value = true
  editError.value = ''
  try {
    await saveDramaStageDoc(props.pid, 'music', undefined, draftText.value)
    editing.value = false
    await loadMusic()
    emit('saved')
    showToast('全剧配乐方案已保存（旧版本已自动快照，可在文档历史回退）')
  } catch (e: any) {
    editError.value = e?.response?.data?.message || e?.message || '保存失败'
  } finally {
    editSaving.value = false
  }
}

// ---------- 复制与导出 ----------
const toast = ref('')
let toastTimer: number | null = null
const showToast = (t: string) => {
  toast.value = t
  if (toastTimer) window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { toast.value = '' }, 2800)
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

const downloadMarkdown = () => {
  const list = status.value?.entries || []
  if (!list.length) { showToast('当前还没有可导出的配乐提示词'); return }
  const blob = new Blob([fullMarkdown.value], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '全剧配乐方案-music-prompts.md'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const copyAllPrompts = () => {
  const list = (status.value?.entries || []).filter((e) => e.prompt)
  if (!list.length) { showToast('当前还没有可复制的配乐提示词'); return }
  void copyText(
    list.map((e) => `${e.id} · ${e.title || kindOf(e)}\n${e.prompt}`).join('\n\n'),
    `${list.length} 条全剧配乐提示词`,
  )
}
</script>

<template>
  <div class="mp-wrap">
    <div v-if="toast" class="mp-toast">{{ toast }}</div>

    <section class="mp-card mp-top">
      <div class="mp-top-l">
        <div class="mp-title-row">
          <b class="mp-title">全剧配乐方案</b>
          <span class="mp-tag">全剧共用 · 跨集不变</span>
          <span class="mp-count" :class="{ ok: isBookReady }">
            {{ isBookReady ? `${status?.count} 首已就绪` : '尚未建立全剧方案' }}
          </span>
          <span class="mp-dim-tag">纯文本 · 不生成音频</span>
        </div>
        <p class="mp-desc">
          配乐是贯穿整部剧的听觉标识，统一保存在项目级《配乐方案.md》里，<b>不再随每集《视频提示词.md》重复生成</b>。
          在这里一次设计好主题曲、角色主题、情绪配乐、插曲与转场音乐，整部剧共用；英文提示词可直接复制到 Suno、Udio 等模型生成音频母带，导出每集提示词包时也会自动附带这份全剧曲库。
        </p>
      </div>
      <div class="mp-top-r">
        <button type="button" class="mp-btn" :disabled="loading || busy" @click="loadMusic">{{ loading ? '刷新中…' : '刷新' }}</button>
        <button type="button" class="mp-btn" :disabled="!(status?.count) || editing" @click="copyAllPrompts">复制全部提示词</button>
        <button type="button" class="mp-btn" :disabled="!(status?.count) || editing" @click="downloadMarkdown">下载全剧配乐 .md</button>
        <button type="button" class="mp-btn" :disabled="busy" @click="editing ? (editing = false) : startEdit()">
          {{ editSaving ? '读取中…' : (editing ? '退出编辑' : '手工编辑原文') }}
        </button>
        <button type="button" class="mp-btn" title="在文档编辑器中查看、跑门禁或回退历史版本" @click="emit('open-doc')">文档与历史 →</button>
      </div>
    </section>

    <!-- AI 生成全剧配乐操作条 -->
    <section class="mp-card mp-gen-box">
      <div class="mp-gen-row">
        <input
          v-model="extraInstruction"
          class="mp-inp"
          type="text"
          :disabled="busy"
          placeholder="可选补充要求：如「更国风」「主角与反派共用变奏动机」「整体偏冷峻电子」「片头曲更燃一点」…"
        />
        <label class="mp-cloud-chk" title="使用统一设置里的云端强模型生成本次全剧配乐（不影响其它阶段）">
          <input v-model="useCloud" type="checkbox" :disabled="busy || !llmConfigured" />
          用云端模型
        </label>
        <button
          v-if="!busy"
          type="button"
          class="mp-btn primary mp-gen-btn"
          :disabled="!llmConfigured || editing"
          :title="!llmConfigured ? '请先接入模型' : '为整部剧生成统一的《配乐方案.md》，所有集共用；覆盖前自动保存历史快照'"
          @click="startGenerate"
        >
          {{ isBookReady ? '重新生成全剧配乐' : (status?.from_legacy ? 'AI 生成统一全剧配乐' : 'AI 生成全剧配乐') }}
        </button>
        <button v-else type="button" class="mp-btn mp-stop-btn" @click="emit('stop-music')">■ 停止生成</button>
      </div>
      <div class="mp-gen-hint">
        不卡前置门禁：有项目简报就能生成；若已有分集大纲、剧本、导演定调或对标拆解，会自动读入作为音乐气质依据。覆盖旧版时自动存历史快照。
      </div>
      <div v-if="editError" class="mp-warn-line">{{ editError }}</div>
    </section>

    <!-- 生成进度与实时流式预览 -->
    <section v-if="busy && isMusicRunning" class="mp-card mp-live">
      <div class="mp-live-hd">
        <b>正在生成全剧《配乐方案.md》…</b>
        <span v-if="pipeCur?.stage === 'music'" class="mp-live-meta">{{ pipeCur.name }} 生成中</span>
        <span v-else-if="(pipeThinkingChars || 0) > 0" class="mp-live-meta">模型思考中（已思考 {{ pipeThinkingChars }} 字）</span>
        <span v-else class="mp-live-meta">准备中 / 连接模型…</span>
        <span class="mp-live-count">{{ (streamText || '').length }} 字</span>
      </div>
      <pre v-if="streamText" class="mp-live-pre">{{ streamText }}</pre>
    </section>
    <div v-if="pipeNotice && tabNoticeVisible" :class="['mp-notice', `is-${pipeNotice.kind}`]">{{ pipeNotice.text }}</div>

    <!-- 手工编辑区 -->
    <section v-if="editing" class="mp-card mp-edit-box">
      <div class="mp-edit-hd">
        <b>编辑《配乐方案.md》原文（全剧共用）</b>
        <div class="mp-edit-ops">
          <button type="button" class="mp-btn" :disabled="editSaving" @click="editing = false">取消</button>
          <button type="button" class="mp-btn primary" :disabled="editSaving" @click="saveEdit">{{ editSaving ? '保存中…' : '保存全剧配乐' }}</button>
        </div>
      </div>
      <p class="mp-desc">提示：保留 `## 音乐总纲` 与 `## MUSIC-01 · <名称>` 结构、每条的 5 个字段与 `### 可复制提示词` 引用块，方便解析与导出。</p>
      <textarea v-model="draftText" class="mp-textarea" spellcheck="false" />
    </section>

    <template v-else>
      <!-- 旧项目兼容提示：还没建全剧文档但旧视频提示词里有按集配乐 -->
      <section v-if="status?.from_legacy && !status?.exists" class="mp-card mp-legacy-tip">
        <b>当前展示的是从各集旧《视频提示词.md》里汇集的配乐（{{ status.legacy_count }} 条），还不是统一的全剧方案</b>
        <p>这些条目编号带集号、按单集镜头区间铺乐。点上方「AI 生成统一全剧配乐」即可整合提炼为一套跨集共用的曲库，旧稿仍保留在原集文档中不受影响。</p>
      </section>

      <!-- 音乐总纲 -->
      <section v-if="status?.overview" class="mp-card mp-overview">
        <div class="mp-sec-hd"><b>音乐总纲（全剧声音基调与核心动机）</b></div>
        <div class="mp-overview-body">{{ status.overview }}</div>
      </section>

      <!-- 五类筛选条 -->
      <div class="mp-bar">
        <div class="mp-chips">
          <button type="button" class="mp-chip" :class="{ on: !filter }" @click="filter = ''">
            全部 {{ status?.count || 0 }}
          </button>
          <button
            v-for="k in kinds"
            :key="k"
            type="button"
            class="mp-chip"
            :class="{ on: filter === k }"
            @click="filter = filter === k ? '' : k"
          >
            {{ k }} {{ status?.by_kind?.[k] || 0 }}
          </button>
        </div>
      </div>

      <!-- 空态 -->
      <section v-if="!(status?.count)" class="mp-card mp-empty">
        <b>还没有全剧配乐方案</b>
        <p>配乐是整部剧共用的曲库，点上方「AI 生成全剧配乐」即可一次产出「音乐总纲 + 主题曲 / 角色主题 / 情绪配乐 / 插曲 / 转场音乐」。</p>
        <p>也可以点右上角「手工编辑原文」自己编写；不建议为每一集单独重做一套主题曲。</p>
        <div class="mp-empty-fmt">
          <span>每个条目包含：类型 · 使用时机（全剧情境而非镜头区间）· 剧情作用 · 情绪与乐器 · 禁用项 · 英文提示词（默认纯音乐 instrumental, no vocals）</span>
        </div>
      </section>

      <!-- 全剧曲库列表 -->
      <div v-else class="mp-list">
        <article v-for="m in entries" :key="m.id + (m.source_ep || '')" class="mp-card mp-item">
          <div class="mp-item-hd">
            <b>{{ m.label || m.id }}</b>
            <span class="mp-kind">{{ kindOf(m) }}</span>
            <span v-if="m.source_ep" class="mp-src-ep" title="来自旧版按集配乐文档">来自 {{ m.source_ep }}</span>
            <div class="mp-item-btns">
              <button type="button" class="mp-btn" @click="copyText(blockMarkdown(m), `整条 ${m.id}`)">复制整条</button>
              <button type="button" class="mp-btn primary" :disabled="!m.prompt" @click="copyText(m.prompt, `「${m.title || m.id}」配乐提示词`)">
                复制配乐提示词
              </button>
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
.mp-desc { margin: 6px 0 0; font-size: 12px; color: var(--dr-text-3); line-height: 1.65; }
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
.mp-cloud-chk { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--dr-text-2); cursor: pointer; white-space: nowrap; }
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

.mp-edit-box { display: flex; flex-direction: column; gap: 8px; }
.mp-edit-hd { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.mp-edit-ops { display: flex; gap: 6px; }
.mp-textarea {
  width: 100%; min-height: 420px; box-sizing: border-box; resize: vertical;
  border: 1px solid var(--dr-line-2); border-radius: 8px; padding: 10px 12px;
  background: var(--dr-code-bg); color: var(--dr-text-1); font-size: 12.5px; line-height: 1.7; font-family: monospace;
}

.mp-legacy-tip { display: flex; flex-direction: column; gap: 6px; border-color: color-mix(in srgb, var(--dr-warn-text) 40%, transparent); }
.mp-legacy-tip b { font-size: 12.5px; color: var(--dr-warn-text); }
.mp-legacy-tip p { margin: 0; font-size: 12px; color: var(--dr-text-2); line-height: 1.65; }

.mp-overview { display: flex; flex-direction: column; gap: 8px; }
.mp-sec-hd b { font-size: 13px; color: var(--dr-text-1); }
.mp-overview-body { font-size: 12.5px; line-height: 1.8; color: var(--dr-text-2); white-space: pre-wrap; }

.mp-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.mp-chips { display: flex; gap: 6px; flex-wrap: wrap; flex: 1; }
.mp-chip {
  border: 1px solid var(--dr-line); background: transparent; color: var(--dr-text-2);
  font-size: 11.5px; padding: 3px 10px; border-radius: 6px; cursor: pointer;
}
.mp-chip.on { border-color: var(--dr-accent); color: var(--dr-accent); background: var(--dr-accent-soft); font-weight: 600; }

.mp-empty { display: flex; flex-direction: column; gap: 8px; }
.mp-empty b { font-size: 13.5px; color: var(--dr-text-1); }
.mp-empty p { margin: 0; font-size: 12.5px; line-height: 1.75; color: var(--dr-text-2); }
.mp-empty-fmt { font-size: 11.5px; color: var(--dr-text-3); }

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
</style>
