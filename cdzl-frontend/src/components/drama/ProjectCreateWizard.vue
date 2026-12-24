<script setup lang="ts">
/**
 * 建项目 5 步向导（新建专用；编辑仍走原弹窗）：
 *  ① 题材 → ② 集数/单集时长/画幅 → ③ 原著导入（自动给出建议拆章数 + 一键开始拆解）
 *  → ④ 模型体检（文本探活 + 图片检查 + 推荐阶段模型分配）→ ⑤ 直接开跑。
 * 每步都有默认值可跳过；需要项目 id 的操作（上传原著/导入/拆解）会惰性先创建项目并复用同一 id。
 */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage as msg } from 'element-plus'
import {
  createDramaEpisode,
  createDramaProject,
  getDramaProject,
  getSourceExtract,
  importPlotPilotNovel,
  listPlotPilotNovels,
  previewDramaRoutePreset,
  probeDramaImage,
  probeDramaLlm,
  startSourceExtract,
  updateDramaProject,
  uploadSourceChunk,
  type DramaProjectDetail,
  type PlotPilotNovel,
  type SourceExtractStatus,
  type SourceScan,
  type SourceEstimate,
} from '@/api/drama'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void
  (e: 'created', projectId: string): void
  (e: 'refresh-list'): void
}>()

const TEMPLATES = [
  { key: 'urban', label: '都市逆袭', desc: '快节奏 · 强反转', genre: '都市逆袭', logline: '我是一名被豪门退婚的外卖员，意外觉醒读心术后，从底层一路逆袭翻盘……', episode_count: 12, target_seconds: 60 },
  { key: 'suspense', label: '悬疑推理', desc: '冷峻 · 多重反转', genre: '悬疑推理', logline: '雨夜孤岛，七位陌生人被一封匿名信聚到旧灯塔，命案接连发生，而凶手就在他们之中……', episode_count: 12, target_seconds: 60 },
  { key: 'xianxia', label: '古装仙侠', desc: '东方美学 · 宿命', genre: '古装仙侠', logline: '被逐出师门的少年在禁地捡到一枚残破剑灵，从此背着全宗的秘密踏上问道之路……', episode_count: 16, target_seconds: 60 },
  { key: 'sweet', label: '甜宠情感', desc: '高密度 · 强情绪', genre: '甜宠情感', logline: '契约婚姻到期当天，冰山总裁却撕毁了离婚协议，把她重新拉回身边……', episode_count: 12, target_seconds: 60 },
]

const step = ref(0)
const stepNames = ['题材', '集数与画幅', '原著导入', '模型体检', '开跑']
const activeTemplate = ref('')
const form = reactive({
  genre: '原创短剧',
  title: '',
  logline: '',
  language: 'zh-CN',
  aspect_ratio: '9:16',
  episode_count: 12 as number,
  target_seconds: 60 as number,
  director_style: '',
})

const createdId = ref('')
const createBusy = ref(false)
const syncBusy = ref(false)
const finishBusy = ref(false)
const prebuildEpisodes = ref(true)
const prebuildProgress = ref('')

function defaultTitle() {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${form.genre || '新'}短剧-${mm}${dd}-${hh}${mi}`
}

function briefPayload() {
  return {
    language: form.language,
    aspect_ratio: form.aspect_ratio,
    episode_count: Number(form.episode_count) || 12,
    target_seconds: Number(form.target_seconds) || 60,
    logline: form.logline.trim(),
    director_style: form.director_style.trim(),
    director_notes: '',
  }
}

async function ensureProject(): Promise<string> {
  if (createdId.value) return createdId.value
  if (createBusy.value) throw new Error('正在创建项目，请稍候')
  createBusy.value = true
  try {
    const r = await createDramaProject({ title: form.title.trim() || defaultTitle(), brief: briefPayload() as any })
    createdId.value = r.id
    emit('refresh-list')
    return r.id
  } finally {
    createBusy.value = false
  }
}

async function syncMeta() {
  if (!createdId.value) return
  if (syncBusy.value) return
  syncBusy.value = true
  try {
    await updateDramaProject(createdId.value, {
      title: form.title.trim() || defaultTitle(),
      brief: briefPayload() as any,
    })
  } finally {
    syncBusy.value = false
  }
}

function applyTemplate(t: (typeof TEMPLATES)[number]) {
  activeTemplate.value = t.key
  form.genre = t.genre
  form.logline = t.logline
  form.episode_count = t.episode_count
  form.target_seconds = t.target_seconds
}

// ---------- 第 3 步：原著导入与建议拆解 ----------
const sourceMode = ref<'none' | 'file' | 'plotpilot'>('none')
const impBusy = ref(false)
const impProgress = ref('')
const sourceInfo = ref<SourceScan | null>(null)
const estimateInfo = ref<SourceEstimate | null>(null)
const projDetail = ref<DramaProjectDetail | null>(null)
const ppList = ref<PlotPilotNovel[]>([])
const ppLoading = ref(false)
const ppSelected = ref('')

const exStatus = ref<SourceExtractStatus | null>(null)
const exBusy = ref(false)
let exTimer: number | null = null

function clearExTimer() {
  if (exTimer) window.clearInterval(exTimer)
  exTimer = null
}

async function refreshSourceState() {
  if (!createdId.value) return
  try {
    const d = await getDramaProject(createdId.value)
    projDetail.value = d
    sourceInfo.value = d.source || null
    estimateInfo.value = d.source_estimate || (d.source as any)?.estimate || null
  } catch { /* ignore */ }
}

function decodeText(buf: ArrayBuffer): string {
  const u8 = new Uint8Array(buf)
  const utf = new TextDecoder('utf-8').decode(u8)
  // UTF-8 解码出现大量替换字符时回退 GB18030（中文小说常见编码）
  const bad = (utf.match(/�/g) || []).length
  if (bad > 20) {
    try { return new TextDecoder('gb18030').decode(u8) } catch { /* ignore */ }
  }
  return utf
}

async function onSourceFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  impBusy.value = true
  impProgress.value = '正在读取文件…'
  try {
    const text = decodeText(await file.arrayBuffer())
    if (!text.trim()) throw new Error('文件内容为空')
    const pid = await ensureProject()
    const CHUNK = 20000
    const uploadId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const total = Math.max(1, Math.ceil(text.length / CHUNK))

    const sendAll = async (confirm: boolean) => {
      for (let seq = 0; ; seq++) {
        const from = seq * CHUNK
        const last = from + CHUNK >= text.length
        impProgress.value = `上传分片 ${Math.min(seq + 1, total)}/${total}…`
        const r: any = await uploadSourceChunk(pid, {
          upload_id: uploadId, name: file.name, seq,
          text: text.slice(from, from + CHUNK), last, confirm,
        })
        if (last) return r
      }
    }
    try {
      await sendAll(false)
    } catch (err: any) {
      const code = err?.response?.status
      const m = err?.response?.data?.message || err?.message || ''
      if (code === 409 || /覆盖|已有|冲突|confirm/i.test(m)) {
        if (!window.confirm('该项目已有原著内容，换书上传会覆盖旧索引。确定覆盖吗？')) throw err
        impProgress.value = '覆盖重传中…'
        // 换 upload_id 重新整本传
        const up2 = `${Date.now().toString(36)}-re`
        for (let seq = 0; ; seq++) {
          const from = seq * CHUNK
          const last = from + CHUNK >= text.length
          await uploadSourceChunk(pid, { upload_id: up2, name: file.name, seq, text: text.slice(from, from + CHUNK), last, confirm: true })
          if (last) break
        }
      } else {
        throw err
      }
    }
    impProgress.value = `已导入《${file.name}》`
    msg.success('原著已导入并建好索引')
    await refreshSourceState()
  } catch (err: any) {
    impProgress.value = ''
    msg.error('原著导入失败：' + (err?.response?.data?.message || err?.message || err))
  } finally {
    impBusy.value = false
  }
}

async function loadPpList() {
  ppLoading.value = true
  try {
    const r = await listPlotPilotNovels(false)
    ppList.value = r.novels || []
  } catch (e: any) {
    msg.error('读取 PlotPilot 书单失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    ppLoading.value = false
  }
}

const importedPpId = ref('')

/** 当前下拉里选中的 PlotPilot 小说是否已经真正落盘到本项目（仅在下拉里选了不算导入） */
const ppImported = computed(() => {
  const id = ppSelected.value
  if (!id || sourceInfo.value?.state !== 'ready') return false
  const origin = sourceInfo.value?.origin
  if (origin?.kind === 'plotpilot' && origin?.novel_id) return origin.novel_id === id
  return importedPpId.value === id
})

async function importPp(silent = false): Promise<boolean> {
  if (!ppSelected.value || impBusy.value) return false
  impBusy.value = true
  impProgress.value = '正在从 PlotPilot 拉取章节并建索引（大书可能要 1–2 分钟）…'
  try {
    const pid = await ensureProject()
    try {
      await importPlotPilotNovel(pid, ppSelected.value, false)
    } catch (e: any) {
      if (e?.response?.status === 409) {
        if (!window.confirm('项目已绑定其它原著，确定换成这本吗？')) throw e
        await importPlotPilotNovel(pid, ppSelected.value, true)
      } else throw e
    }
    importedPpId.value = ppSelected.value
    impProgress.value = 'PlotPilot 原著已导入'
    if (!silent) msg.success('已导入 PlotPilot 原著')
    await refreshSourceState()
    return true
  } catch (e: any) {
    const reason = e?.response?.data?.message || e?.message || String(e)
    impProgress.value = '导入失败：' + reason
    msg.error('导入失败：' + reason)
    return false
  } finally {
    impBusy.value = false
  }
}

function onPpChange() {
  // 与「选择文件即上传」一致：下拉里选中一本就直接导入，不再要求额外点一次「导入」按钮
  if (ppSelected.value && !ppImported.value) void importPp(true)
}

const suggestRange = computed(() => {
  const est = estimateInfo.value
  const done = sourceInfo.value?.done || 0
  if (!est) return null
  const totalCh = sourceInfo.value?.chapter_count || est.chapter_count || est.high
  const from = Math.min(totalCh, done > 0 ? Math.max(1, done + 1) : 1)
  const to = Math.max(from, Math.min(totalCh, est.low))
  return { from, to, count: to - from + 1, low: est.low, high: est.high, totalCh }
})

async function startSuggestedExtract() {
  const r = suggestRange.value
  if (!r || exBusy.value) return
  exBusy.value = true
  try {
    const pid = await ensureProject()
    exStatus.value = await startSourceExtract(pid, { from: r.from, to: r.to })
    msg.success(exStatus.value.running ? `已开始后台拆解第 ${r.from}–${r.to} 章（可离开本向导，后台继续跑）` : (exStatus.value.message || '拆解已开始'))
    watchExtractProgress()
  } catch (e: any) {
    msg.error('启动拆解失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    exBusy.value = false
  }
}

function watchExtractProgress() {
  clearExTimer()
  exTimer = window.setInterval(async () => {
    if (!createdId.value) return clearExTimer()
    try {
      const s = await getSourceExtract(createdId.value)
      exStatus.value = s
      if (!s.running) {
        clearExTimer()
        await refreshSourceState()
      }
    } catch { clearExTimer() }
  }, 2500)
}

watch(sourceMode, (m) => {
  if (m === 'plotpilot' && !ppList.value.length) void loadPpList()
})

// ---------- 第 4 步：模型体检与路由推荐 ----------
const textProbe = ref<{ ok: boolean; models?: string[]; error?: string } | null>(null)
const imgProbe = ref<{ ok: boolean; configured: boolean; model: string; message?: string } | null>(null)
const probeBusy = ref(false)
const rpPreset = ref<'local-first' | 'quality-first'>('local-first')
const rpSmall = ref('')
const rpMid = ref('')
const rpStrong = ref('')
const rpCoreMode = ref<'local' | 'cloud'>('local')
const rpApply = ref(false)
const rpApplied = ref(false)
const rpApplying = ref(false)
const rpPreviewText = ref('')

function guessModel(models: string[], kind: 'small' | 'mid' | 'strong'): string {
  const lc = (s: string) => s.toLowerCase()
  if (kind === 'small') return models.find((m) => /7b|8b|mini|small|lite|flash|haiku/.test(lc(m))) || ''
  if (kind === 'mid') return models.find((m) => /32b|35b|30b|14b|plus|turbo/.test(lc(m))) || ''
  return models.find((m) => /max|pro|deepseek|claude|opus|sonnet|r1|reasoner/.test(lc(m))) || ''
}

async function runModelProbe() {
  if (probeBusy.value) return
  probeBusy.value = true
  try {
    const [t, im] = await Promise.allSettled([probeDramaLlm(), probeDramaImage()])
    if (t.status === 'fulfilled') textProbe.value = t.value
    else textProbe.value = { ok: false, error: String((t as any).reason?.message || t) }
    if (im.status === 'fulfilled') imgProbe.value = im.value as any
    else imgProbe.value = { ok: false, configured: false, model: '', message: String((im as any).reason?.message || im) }
    const models = textProbe.value.models || []
    if (!rpSmall.value) rpSmall.value = guessModel(models, 'small')
    if (!rpMid.value) rpMid.value = guessModel(models, 'mid')
    if (!rpStrong.value) rpStrong.value = guessModel(models, 'strong')
    void refreshRpPreview()
  } finally {
    probeBusy.value = false
  }
}

async function refreshRpPreview() {
  try {
    const r = await previewDramaRoutePreset({
      preset: rpPreset.value,
      small_model: rpSmall.value,
      mid_model: rpMid.value,
      strong_model: rpStrong.value,
      core_mode: rpCoreMode.value,
      apply: false,
    })
    rpPreviewText.value = r.groups.map((g) => `${g.label} → ${g.model}${g.follow_global ? '（跟随全局）' : ''}`).join('\n')
    rpApplied.value = false
  } catch {
    rpPreviewText.value = '（填写模型名后自动生成预览）'
  }
}

watch([rpPreset, rpSmall, rpMid, rpStrong, rpCoreMode], () => {
  if (step.value === 3) void refreshRpPreview()
})

async function applyRecommended() {
  if (rpApplying.value) return
  if (!rpSmall.value.trim() || !rpStrong.value.trim()) {
    msg.warning('小模型和强模型名不能为空（质量优先档至少填小模型与强模型）')
    return
  }
  rpApplying.value = true
  try {
    await previewDramaRoutePreset({
      preset: rpPreset.value,
      small_model: rpSmall.value.trim(),
      mid_model: rpMid.value.trim(),
      strong_model: rpStrong.value.trim(),
      core_mode: rpCoreMode.value,
      apply: true,
    })
    rpApplied.value = true
    msg.success('推荐模型分配已写入工坊阶段模型配置（全局生效）')
  } catch (e: any) {
    msg.error('套用失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    rpApplying.value = false
  }
}

// ---------- 步骤切换与收尾 ----------
async function nextStep() {
  if (step.value === 0 && !form.title.trim() && !form.logline.trim()) {
    msg.warning('可以选一个题材模板，或填个剧名 / 一句话故事（也可以直接跳过）')
    return
  }
  if (step.value === 2) {
    if (impBusy.value) {
      msg.warning('原著正在导入中，请等导入完成再下一步')
      return
    }
    // 兜底：用户选了下拉的书但还没成功导入就点「下一步」时，先替他把书导进来；失败留在本步
    if (sourceMode.value === 'plotpilot' && ppSelected.value && !ppImported.value) {
      const ok = await importPp(true)
      if (!ok) return
    }
  }
  if (step.value === 1 && createdId.value) await syncMeta()
  step.value += 1
  if (step.value === 3 && !textProbe.value) void runModelProbe()
}

function prevStep() {
  if (step.value > 0) step.value -= 1
}

async function finish() {
  if (finishBusy.value) return
  finishBusy.value = true
  try {
    if (sourceMode.value === 'plotpilot' && ppSelected.value && !ppImported.value && !impBusy.value) {
      const ok = await importPp(true)
      if (!ok) return
    }
    const pid = await ensureProject()
    await syncMeta()
    if (rpApply.value && !rpApplied.value && rpSmall.value && rpStrong.value) {
      await applyRecommended()
    }
    if (prebuildEpisodes.value) {
      const targetN = Math.min(Math.max(1, Number(form.episode_count) || 12), 30)
      const existing = new Set(projDetail.value?.episodes || [])
      let created = 0
      for (let i = 1; i <= targetN; i++) {
        const ep = `EP${String(i).padStart(3, '0')}`
        if (existing.has(ep)) continue
        prebuildProgress.value = `正在预建分集骨架 ${ep}…`
        try {
          await createDramaEpisode(pid, ep)
          created++
        } catch { /* 已存在或并发跳过 */ }
      }
      prebuildProgress.value = created ? `已补齐 ${created} 个分集骨架` : ''
    }
    emit('update:modelValue', false)
    emit('created', pid)
    resetState()
  } catch (e: any) {
    msg.error('完成创建失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    finishBusy.value = false
    prebuildProgress.value = ''
  }
}

function onDialogClose() {
  emit('update:modelValue', false)
  if (createdId.value) emit('refresh-list')
}

function resetState() {
  clearExTimer()
  step.value = 0
  activeTemplate.value = ''
  createdId.value = ''
  sourceMode.value = 'none'
  ppSelected.value = ''
  importedPpId.value = ''
  impProgress.value = ''
  sourceInfo.value = null
  estimateInfo.value = null
  projDetail.value = null
  exStatus.value = null
  textProbe.value = null
  imgProbe.value = null
  rpApplied.value = false
  rpApply.value = false
  form.title = ''
  form.logline = ''
  form.director_style = ''
  form.genre = '原创短剧'
  form.aspect_ratio = '9:16'
  form.episode_count = 12
  form.target_seconds = 60
}

watch(() => props.modelValue, (open) => {
  if (open) resetState()
})
onBeforeUnmount(clearExTimer)

const ratioLabel = computed(() => ({ '9:16': '竖屏 9:16', '16:9': '横屏 16:9', '1:1': '方形 1:1' } as Record<string, string>)[form.aspect_ratio] || form.aspect_ratio)
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="新建短剧项目 · 5 步向导"
    width="min(820px, 95vw)"
    top="4vh"
    :close-on-click-modal="false"
    @update:model-value="(v: boolean) => !v && onDialogClose()"
  >
    <el-steps :active="step" align-center finish-status="success" process-status="process" style="margin-bottom: 20px">
      <el-step v-for="s in stepNames" :key="s" :title="s" />
    </el-steps>

    <!-- ① 题材 -->
    <div v-if="step === 0" class="wz-body">
      <p class="wz-tip">选个题材模板一键起步，也可以直接手填；剧名留空会自动给个默认名（下一步到工坊可改）。</p>
      <div class="wz-tpls">
        <button v-for="t in TEMPLATES" :key="t.key" type="button" class="wz-tpl" :class="{ on: activeTemplate === t.key }" @click="applyTemplate(t)">
          <b>{{ t.label }}</b>
          <span>{{ t.desc }}</span>
        </button>
      </div>
      <div class="wz-form">
        <label>剧名<input v-model="form.title" class="wz-in" placeholder="例如：时空合成师（留空自动生成）" /></label>
        <label>一句话故事<textarea v-model="form.logline" class="wz-ta" rows="3" placeholder="一句话说清主角、金手指与核心冲突"></textarea></label>
        <div class="wz-row2">
          <label>作品语言
            <select v-model="form.language" class="wz-sel">
              <option value="zh-CN">简体中文 (zh-CN)</option>
              <option value="zh-TW">繁体中文 (zh-TW)</option>
              <option value="en-US">English (en-US)</option>
            </select>
          </label>
          <label>导演风格（可留空自动）<input v-model="form.director_style" class="wz-in" placeholder="留空 = 按题材自动推荐" /></label>
        </div>
      </div>
    </div>

    <!-- ② 集数/时长/画幅 -->
    <div v-if="step === 1" class="wz-body">
      <p class="wz-tip">都有默认值可直接下一步。画幅与单集时长会同步进项目简报，影响分镜时长档位与导演定调。</p>
      <div class="wz-row3">
        <label class="wz-lb">计划集数<el-input-number v-model="form.episode_count" :min="1" :max="200" style="width: 100%" /></label>
        <label class="wz-lb">单集时长（秒）<el-input-number v-model="form.target_seconds" :min="10" :max="1800" style="width: 100%" /></label>
        <label class="wz-lb">画幅
          <el-select v-model="form.aspect_ratio" style="width: 100%">
            <el-option label="竖屏 9:16（短剧常用）" value="9:16" />
            <el-option label="横屏 16:9" value="16:9" />
            <el-option label="方形 1:1" value="1:1" />
          </el-select>
        </label>
      </div>
    </div>

    <!-- ③ 原著导入 -->
    <div v-if="step === 2" class="wz-body">
      <p class="wz-tip">有原著小说可以现在导入并先拆一批章；纯原创项目直接下一步跳过。</p>
      <el-radio-group v-model="sourceMode" style="margin-bottom: 12px">
        <el-radio value="none">暂不导入（纯原创 / 稍后再传）</el-radio>
        <el-radio value="file">上传 TXT / MD 文件</el-radio>
        <el-radio value="plotpilot">从 PlotPilot 导入</el-radio>
      </el-radio-group>

      <div v-if="sourceMode === 'file'" class="wz-subbox">
        <label class="wz-file-btn">{{ impBusy ? '上传中…' : '选择 .txt / .md 小说文件' }}<input type="file" accept=".txt,.md,text/plain,text/markdown" :disabled="impBusy" @change="onSourceFile" /></label>
        <span v-if="impProgress" class="wz-sub">{{ impProgress }}</span>
      </div>

      <div v-if="sourceMode === 'plotpilot'" class="wz-subbox">
        <div class="wz-pp-row">
          <el-select v-model="ppSelected" placeholder="选择 PlotPilot 里的书（选中即自动导入）" style="flex: 1" :loading="ppLoading" @change="onPpChange">
            <el-option v-for="n in ppList" :key="n.id" :label="`${n.title}（${n.chapter_count} 章 · ${n.total_word_count} 字）`" :value="n.id" />
          </el-select>
          <el-button size="small" :type="ppImported ? 'default' : 'primary'" :loading="impBusy" :disabled="!ppSelected" @click="importPp(false)">
            {{ ppImported ? '重新同步' : '导入' }}
          </el-button>
        </div>
        <p v-if="impProgress" class="wz-sub" :style="impProgress.startsWith('导入失败') ? 'color: var(--dr-bad-text)' : ''">{{ impProgress }}</p>
        <p v-else-if="!ppSelected" class="wz-sub">选中一本后自动导入到本项目；若没点导入直接点「下一步」，也会自动帮你导入。</p>
        <p v-else-if="ppImported && sourceInfo" class="wz-sub" style="color: var(--dr-ok-text)">✓ 已导入本项目，可直接下一步或先拆一批章节。</p>
      </div>

      <div v-if="sourceInfo && sourceInfo.state === 'ready'" class="wz-srcsum">
        <div>
          原著《{{ sourceInfo.source_name }}》共 {{ sourceInfo.chapter_count }} 章，已拆 <b>{{ sourceInfo.done }}</b> 章。
          <template v-if="suggestRange">
            按 {{ form.episode_count }} 集 × {{ form.target_seconds }} 秒估算，建议拆到第 <b>{{ suggestRange.low }}</b>–{{ suggestRange.high }} 章。
          </template>
        </div>
        <div class="wz-ex-act">
          <el-button v-if="suggestRange" size="small" type="primary" :loading="exBusy || exStatus?.running" @click="startSuggestedExtract">
            {{ exStatus?.running ? '后台拆解中…' : `一键开始拆解（第 ${suggestRange.from}–${suggestRange.to} 章，共 ${suggestRange.count} 章）` }}
          </el-button>
          <span class="wz-sub">模型消耗按上方设置的「原著拆解」模型计，默认走大模型或路由小模型</span>
        </div>
        <el-progress v-if="exStatus" :percentage="Math.round((exStatus.progress || 0) * 100)" style="margin-top: 8px" />
        <p v-if="exStatus" class="wz-sub">{{ exStatus.message }} <template v-if="exStatus.current">· 正在拆：第 {{ exStatus.current.seq }} 章 {{ exStatus.current.title }}</template></p>
      </div>
    </div>

    <!-- ④ 模型体检 -->
    <div v-if="step === 3" class="wz-body">
      <p class="wz-tip">检查文本与图片模型是否可用，并给出「省钱本地档 / 质量优先档」推荐分配（可选套用）。</p>
      <div class="wz-probe-row">
        <el-button size="small" :loading="probeBusy" @click="runModelProbe">重新体检</el-button>
        <span v-if="textProbe" :class="textProbe.ok ? 'wz-ok' : 'wz-bad'">
          文本模型：{{ textProbe.ok ? `✓ 可用（网关列出 ${(textProbe.models || []).length} 个模型）` : `✗ ${textProbe.error || '探活未过'}` }}
        </span>
        <span v-if="imgProbe" :class="imgProbe.ok ? 'wz-ok' : 'wz-warn'">
          图片模型：{{ imgProbe.ok ? `✓ ${imgProbe.model} 可用` : (imgProbe.message || '未配置或不可用（可先跳过，到配图阶段再配）') }}
        </span>
      </div>

      <div class="wz-rp">
        <div class="wz-row2">
          <label class="wz-lb">路由方案
            <el-select v-model="rpPreset">
              <el-option label="省钱本地档（高频轻任务本地小模型）" value="local-first" />
              <el-option label="质量优先档（核心阶段走强模型）" value="quality-first" />
            </el-select>
          </label>
          <label class="wz-lb">核心 5 阶段模式
            <el-select v-model="rpCoreMode" :disabled="rpPreset === 'quality-first'">
              <el-option label="本地模型 + 质量升级兜底" value="local" />
              <el-option label="云端强模型" value="cloud" />
            </el-select>
          </label>
        </div>
        <div class="wz-row3">
          <label class="wz-lb">小模型（拆解/翻译）<input v-model="rpSmall" class="wz-in" placeholder="如 qwen2.5-7b" /></label>
          <label class="wz-lb">中模型（分析/图提示词）<input v-model="rpMid" class="wz-in" placeholder="如 qwen2.5-32b" /></label>
          <label class="wz-lb">强模型（核心创作）<input v-model="rpStrong" class="wz-in" placeholder="如 deepseek-chat" /></label>
        </div>
        <pre class="wz-prev">{{ rpPreviewText }}</pre>
        <div class="wz-act-row">
          <el-button size="small" @click="refreshRpPreview">刷新预览</el-button>
          <el-button size="small" type="primary" secondary :loading="rpApplying" :disabled="rpApplied" @click="applyRecommended">
            {{ rpApplied ? '已应用到全局配置 ✓' : '立即套用推荐模型分配' }}
          </el-button>
          <el-checkbox v-model="rpApply" label="点完成开跑时若未套用则自动套用（注意：整表替换全局阶段模型覆盖）" />
        </div>
      </div>
    </div>

    <!-- ⑤ 开跑 -->
    <div v-if="step === 4" class="wz-body">
      <p class="wz-tip">都准备好了，点下方按钮进入项目「开工台」直接开跑。每一步产出都会过质量门禁，卡住随时可回退。</p>
      <ul class="wz-sum">
        <li><b>剧名</b>：{{ form.title || defaultTitle() }}</li>
        <li><b>规格</b>：{{ form.episode_count }} 集 × {{ form.target_seconds }} 秒 · {{ ratioLabel }}</li>
        <li><b>原著</b>：{{ sourceInfo?.state === 'ready' ? `已导入《${sourceInfo.source_name}》共 ${sourceInfo.chapter_count} 章（已拆 ${sourceInfo.done} 章）` : (sourceMode !== 'none' && (ppSelected || sourceMode === 'file') ? '未成功导入（可上一步到第 3 步重试，或改选暂不导入）' : '未导入（纯原创）') }}</li>
        <li><b>故事逻辑</b>：{{ form.logline || '（未填，故事开发阶段由模型起草）' }}</li>
      </ul>
      <el-checkbox v-model="prebuildEpisodes" :label="`预建分集骨架（最多先建 ${Math.min(form.episode_count || 12, 30)} 集，后续故事开发门禁通过也会自动补齐）`" />
      <p v-if="prebuildProgress" class="wz-sub">{{ prebuildProgress }}</p>
    </div>

    <template #footer>
      <div class="wz-foot">
        <el-button size="small" text :disabled="finishBusy" @click="onDialogClose">取消{{ createdId ? '（已建项目保留在列表）' : '' }}</el-button>
        <span style="flex: 1" />
        <el-button v-if="step > 0" size="small" :disabled="finishBusy" @click="prevStep">上一步</el-button>
        <el-button v-if="step < 4" size="small" type="primary" :loading="createBusy || syncBusy || (step === 2 && impBusy)" @click="nextStep">
          {{ step === 0 ? '下一步' : step === 2 ? (sourceMode === 'none' ? '跳过原著，下一步' : '下一步') : '下一步' }}
        </el-button>
        <el-button v-else size="small" type="primary" :loading="finishBusy" @click="finish">创建完成，进入开工台开跑 →</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style scoped>
.wz-body { font-size: 13px; color: var(--dr-text-1); min-height: 280px; }
.wz-tip { font-size: 12.5px; color: var(--dr-text-2); margin: 0 0 12px; line-height: 1.6; }
.wz-sub { font-size: 12px; color: var(--dr-text-3); line-height: 1.6; }
.wz-tpls { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; }
.wz-tpl { border: 1px solid var(--dr-line); background: var(--dr-surface); color: var(--dr-text-1); border-radius: 10px; padding: 12px 10px; cursor: pointer; display: flex; flex-direction: column; gap: 4px; text-align: left; transition: border-color .15s, background .15s; }
.wz-tpl:hover { border-color: var(--dr-line-hover); }
.wz-tpl.on { border-color: var(--dr-accent); background: var(--dr-accent-soft); }
.wz-tpl b { font-size: 13.5px; font-weight: 600; }
.wz-tpl span { font-size: 11.5px; color: var(--dr-text-3); }
.wz-form { display: flex; flex-direction: column; gap: 10px; }
.wz-form label, .wz-lb { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; color: var(--dr-text-2); }
.wz-in, .wz-sel { border: 1px solid var(--dr-line); border-radius: 6px; padding: 7px 10px; font-size: 13px; background: var(--dr-bg); color: var(--dr-text-1); }
.wz-in:focus, .wz-sel:focus, .wz-ta:focus { outline: none; border-color: var(--dr-accent); }
.wz-ta { border: 1px solid var(--dr-line); border-radius: 6px; padding: 8px 10px; font-size: 13px; font-family: inherit; resize: vertical; background: var(--dr-bg); color: var(--dr-text-1); }
.wz-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.wz-row3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; margin-bottom: 10px; }
.wz-subbox { border: 1px dashed var(--dr-line); border-radius: 10px; padding: 12px; margin-bottom: 12px; }
.wz-file-btn { display: inline-block; padding: 7px 14px; border: 1px solid var(--dr-accent); color: var(--dr-accent); border-radius: 6px; cursor: pointer; font-size: 12.5px; margin-right: 10px; }
.wz-file-btn:hover { background: var(--dr-accent-soft); }
.wz-file-btn input { display: none; }
.wz-pp-row { display: flex; gap: 8px; align-items: center; }
.wz-srcsum { border: 1px solid var(--dr-line); background: var(--dr-surface-2); border-radius: 10px; padding: 12px; font-size: 12.5px; line-height: 1.7; }
.wz-ex-act { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; margin-top: 8px; }
.wz-probe-row { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; margin-bottom: 12px; font-size: 12.5px; }
.wz-ok { color: var(--dr-ok-text); }
.wz-bad { color: var(--dr-bad-text); }
.wz-warn { color: var(--dr-warn-text); }
.wz-rp { border: 1px solid var(--dr-line); border-radius: 10px; padding: 12px; }
.wz-prev { background: var(--dr-code-bg); border-radius: 8px; padding: 8px 10px; font-size: 12px; white-space: pre-wrap; line-height: 1.6; margin: 8px 0; color: var(--dr-text-1); }
.wz-act-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.wz-sum { list-style: none; padding: 0; margin: 0 0 14px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; background: var(--dr-surface-2); border-radius: 10px; padding: 12px 14px; }
.wz-foot { display: flex; align-items: center; gap: 8px; }
@media (max-width: 680px) { .wz-tpls { grid-template-columns: repeat(2, 1fr); } .wz-row2, .wz-row3 { grid-template-columns: 1fr; } }
</style>
