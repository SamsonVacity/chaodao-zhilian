<template>
  <div class="meme-page">
    <header class="meme-topbar">
      <button class="meme-back" type="button" @click="router.push('/')" aria-label="返回首页">
        <el-icon><ArrowLeft /></el-icon>
      </button>
      <div class="meme-heading">
        <h1>表情工坊</h1>
        <p>挑个模板，填几句话，静态表情和 GIF 都能出</p>
      </div>
      <div class="meme-top-actions">
        <el-button plain :loading="checkingAccess" @click="refreshAccess">{{ accessLabel[access] }}</el-button>
        <button
          v-if="canOpen(access)"
          type="button"
          class="meme-quota"
          :disabled="usageLoading || !owner"
          @click="loadUsage"
          :title="queue ? `刷新用量与排队情况。${queue.policy}` : '刷新今日生成额度'"
        >
          <template v-if="usage">今日 {{ usage.used }} / {{ usage.limit }} · 剩余 {{ usage.remaining }}</template>
          <template v-else>{{ usageLoading ? '读取用量中…' : '用量暂不可用 · 重试' }}</template>
          <template v-if="queue"> · 排队 {{ queue.waiting }} · 在途 {{ queue.processing }}</template>
        </button>
        <el-button plain :disabled="!canOpen(access)" @click="openHistory">
          <el-icon><Clock /></el-icon>
          生成历史
        </el-button>
      </div>
    </header>

    <main v-if="!canOpen(access)" class="meme-panel" role="status">
      <h2>{{ checkingAccess ? '正在核对表情工坊权限…' : accessLabel[access] }}</h2>
      <p v-if="!checkingAccess">{{ access === 'denied' ? '请联系管理员申请表情工坊访问权限。' : '请稍后点击顶部权限按钮重新检查。' }}</p>
    </main>
    <main v-else class="meme-shell">
      <!-- 模板库 -->
      <section class="meme-panel meme-templates" aria-label="模板库">
        <div class="panel-head">
          <h2>模板库</h2>
          <span class="panel-count">{{ filteredTemplates.length }}</span>
        </div>
        <el-input v-model="templateQuery" placeholder="搜索模板" clearable class="meme-search">
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
        <div class="meme-filters" role="tablist" aria-label="模板类型">
          <button
            v-for="f in filters"
            :key="f.value"
            type="button"
            role="tab"
            :aria-selected="typeFilter === f.value"
            :class="['meme-filter', { active: typeFilter === f.value }]"
            @click="typeFilter = f.value"
          >
            {{ f.label }}
          </button>
        </div>

        <div v-if="templatesLoading" class="meme-template-grid">
          <div v-for="n in 6" :key="n" class="meme-template-skeleton">
            <div class="sk sk-image"></div>
            <div class="sk sk-line"></div>
          </div>
        </div>
        <div v-else-if="filteredTemplates.length" class="meme-template-grid">
          <button
            v-for="t in filteredTemplates"
            :key="t.key"
            type="button"
            :class="['meme-template-card', { selected: selectedKey === t.key }]"
            :aria-pressed="selectedKey === t.key"
            @click="selectTemplate(t)"
          >
            <span class="meme-template-image">
              <img :src="t.previewUrl" :alt="`${t.name} 模板预览`" loading="lazy" />
              <span v-if="t.type === 'gif'" class="meme-gif-badge">GIF</span>
              <span v-if="selectedKey === t.key" class="meme-selected-mark"><el-icon><Check /></el-icon></span>
            </span>
            <span class="meme-template-name">{{ t.name }}</span>
            <span class="meme-template-tags">{{ t.tags.slice(0, 2).join(' · ') || '表情模板' }}</span>
          </button>
        </div>
        <el-empty v-else description="没有匹配的模板" :image-size="70" />
      </section>

      <!-- 工作区 -->
      <section class="meme-stage" aria-label="编辑预览">
        <div class="stage-toolbar">
          <div>
            <span class="stage-eyebrow">当前模板</span>
            <strong>{{ selectedTemplate?.name || '尚未选择' }}</strong>
          </div>
          <span v-if="selectedTemplate" class="meme-type-tag" :class="selectedTemplate.type">
            {{ selectedTemplate.type === 'gif' ? '动图模板' : '静态模板' }}
          </span>
        </div>

        <div class="stage-canvas">
          <div class="canvas-grid" aria-hidden="true"></div>
          <div v-if="selectedTemplate && maxImages === 0" class="stage-placeholder">
            <el-icon><MagicStick /></el-icon>
            <b>此模板无需上传图片</b>
          </div>
          <template v-else-if="assets.length">
            <PrivateMemeImage class="stage-subject" :owner="owner" :url="assets[0]?.url" alt="上传的源图" />
          </template>
          <template v-else>
            <div class="stage-placeholder">
              <el-icon><UploadFilled /></el-icon>
              <b>还没有上传图片</b>
              <span>在右侧上传头像或照片</span>
            </div>
          </template>

          <div v-if="selectedTemplate" class="stage-caption-preview">
            <span
              v-for="(text, i) in normalizedTexts"
              :key="i"
              :class="['stage-caption-line', { empty: !text }]"
            >{{ text || `文案 ${i + 1}` }}</span>
          </div>
          <span class="stage-footnote">示意预览 · 最终排版由模板决定</span>
        </div>

        <div class="stage-bottom">
          <div class="stage-hint">
            <el-icon><MagicStick /></el-icon>
            <span>模板负责排版，你只管填文案。生成后可下载 PNG 或 GIF。</span>
          </div>
        </div>
      </section>

      <!-- 编辑面板 -->
      <aside class="meme-panel meme-inspector" aria-label="编辑面板">
        <div class="panel-head">
          <h2>编辑</h2>
          <span class="panel-sub">填文案、上传图、生成</span>
        </div>

        <div class="inspector-block">
          <label class="field-label">
            文案 <span>{{ filledTextCount }} / {{ textSlots }}</span>
            <em v-if="needsText" class="req-badge">必填 {{ selectedTemplate?.minTexts }} 段</em>
            <em v-else-if="textSlots === 0" class="req-badge">此模板不需要文案</em>
          </label>
          <div v-for="i in textSlots" :key="i" class="caption-row">
            <span class="caption-index">{{ i }}</span>
            <el-input
              v-model="texts[i - 1]"
              maxlength="30"
              show-word-limit
              :placeholder="`第 ${i} 条文案`"
              :disabled="!selectedTemplate"
              @keyup.enter="submitGeneration"
            />
            <button
              v-if="textSlots > 1"
              class="caption-clear"
              type="button"
              aria-label="清空这条文案"
              @click="texts[i - 1] = ''"
            ><el-icon><Close /></el-icon></button>
          </div>
          <el-button
            class="ai-caption-btn"
            plain
            :loading="captionLoading"
            :disabled="!writable || !selectedTemplate || textSlots === 0"
            @click="generateCaption"
          >
            <el-icon><MagicStick /></el-icon>
            AI 帮我想文案
          </el-button>
        </div>

        <div v-if="maxImages > 0" class="inspector-block">
          <label class="field-label">
            源图 <span>{{ assets.length ? `${assets.length}/${maxImages}` : (needsImage ? '必填' : '可选') }}</span>
            <em v-if="needsImage" class="req-badge">此模板需要 {{ selectedTemplate?.minImages }} 张图</em>
          </label>
          <div class="asset-grid">
            <div v-for="(a, i) in assets" :key="a.id" class="asset-thumb">
              <PrivateMemeImage :owner="owner" :url="a.url" :alt="`源图 ${i + 1}`" />
              <button type="button" :aria-label="`移除第 ${i + 1} 张图`" @click="removeAsset(i)">
                <el-icon><Close /></el-icon>
              </button>
            </div>
            <label v-if="assets.length < maxImages" class="upload-zone" for="meme-asset-input">
              <input
                id="meme-asset-input"
                :disabled="uploading || !writable"
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif"
                hidden
                @change="handleFileChange"
              />
              <el-icon><UploadFilled /></el-icon>
              <b>{{ assets.length ? '继续添加' : '点击上传图片' }}</b>
              <span>PNG / JPG / WebP / GIF，最多 10MB</span>
            </label>
          </div>
        </div>

        <div v-if="selectedTemplate?.type === 'gif'" class="inspector-block">
          <label class="field-label">动图选项</label>
          <div class="option-row">
            <span>循环播放</span>
            <el-switch v-model="loopGif" :disabled="!writable" />
          </div>
          <small role="status" class="loop-sync">
            {{ loopMessage }}
            <button v-if="loopDirty && !savingLoop && writable" type="button" @click="saveLoop">重试同步</button>
            <button v-if="loopDirty && !savingLoop" type="button" @click="readLoop(true)">改用云端设置</button>
          </small>
        </div>

        <div class="inspector-actions">
          <el-button
            type="primary"
            class="generate-btn"
            :loading="submitting"
            :disabled="!canGenerate"
            @click="submitGeneration"
          >
            {{ submitting ? '生成中…' : '生成表情包' }}
          </el-button>
          <div v-if="job && (job.status === 'queued' || job.status === 'processing')" class="job-progress">
            <div class="progress-track"><i></i></div>
            <span>{{ job.status === 'queued' ? '排队中…' : '渲染中…' }}</span>
          </div>
          <div v-if="job?.status === 'failed'" class="job-error">
            <el-icon><Warning /></el-icon> {{ job.error || '生成失败' }}
          </div>
        </div>

        <div v-if="result?.resultUrl" class="result-preview">
          <div class="result-head">
            <span>生成结果</span>
            <small>{{ formatSize(result.sizeBytes) }}</small>
          </div>
          <PrivateMemeImage :owner="owner" :url="result.resultUrl" :alt="`${selectedTemplate?.name || '表情包'} 生成结果`" download />
        </div>
      </aside>
    </main>

    <el-drawer v-model="historyOpen" title="生成历史" size="min(420px, 100vw)" direction="rtl" destroy-on-close>
      <section aria-label="个人表情存储" class="storage-summary">
        <strong>我的表情存储</strong>
        <el-button link type="primary" :disabled="storageBusy" @click="loadStorage">刷新用量</el-button>
        <p v-if="storageBusy" role="status">正在读取存储用量…</p>
        <template v-else-if="storage">
          <p>已登记 {{ storage.knownBytes.toLocaleString() }} 字节</p>
          <p>素材 {{ storage.assets.files }} 个 · 成品 {{ storage.outputs.files }} 个</p>
          <small v-if="storage.assets.unknown + storage.outputs.unknown">其中 {{ storage.assets.unknown + storage.outputs.unknown }} 个文件大小未知，未计入容量。</small>
        </template>
        <p v-else role="status">存储用量暂不可用，请刷新用量。</p>
      </section>
      <p v-if="historyFailed" role="alert">生成历史加载失败。<button type="button" @click="loadHistory">重新加载</button></p>
      <div v-else-if="history.length" class="history-list">
        <div v-for="item in history" :key="item.id" class="history-item">
          <PrivateMemeImage v-if="item.resultUrl" :owner="owner" :url="item.resultUrl" :alt="`${item.templateKey} 结果`" download />
          <div v-else class="history-placeholder"><el-icon><Clock /></el-icon></div>
          <div class="history-meta">
            <b>{{ templateName(item.templateKey) }}</b>
            <span>{{ statusText(item.status) }} · {{ formatTime(item.createdAt) }}</span>
          </div>
        </div>
      </div>
      <el-empty v-else description="还没有生成记录" />
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import request from '@/api/request'
import { accessLabel, canOpen, canCreate, createWorkshopAccessReader, type AccessState } from '@/api/workshop-access'
import { useAuthStore } from '@/stores/auth'
import PrivateMemeImage from '@/components/PrivateMemeImage.vue'
import { ElMessage } from 'element-plus'
import {
  ArrowLeft,
  Check,
  Clock,
  Close,
  MagicStick,
  Search,
  UploadFilled,
  Warning,
} from '@element-plus/icons-vue'
import {
  createMemeGeneration,
  getMemeGeneration,
  listMemeGenerations,
  listMemeTemplates,
  makeMemeCaption,
  uploadMemeAsset,
  type MemeAsset,
  type MemeGeneration,
  type MemeTemplate,
} from '@/api/meme'

const router = useRouter()
const auth = useAuthStore()
const owner = computed(() => auth.isLoggedIn && auth.user?.id ? String(auth.user.id) : null)
let epoch = 0
const reader = createWorkshopAccessReader()
const access = ref<AccessState>('unavailable')
const checkingAccess = ref(false)
const writable = computed(() => !!owner.value && !checkingAccess.value && canCreate(access.value))
async function refreshAccess() {
  const id = owner.value
  reader.clear()
  if (!id) access.value = 'unavailable'
  checkingAccess.value = !!id
  if (!id) return
  const summary = await reader.read(id)
  if (!summary || id !== owner.value) return
  const previouslyOpen = canOpen(access.value)
  access.value = summary.meme
  checkingAccess.value = false
  if (!previouslyOpen && canOpen(access.value)) {
    void loadUsage()
    void readLoop()
    void loadTemplates()
    void loadHistory()
  }
  if (!canOpen(access.value)) {
    loopRevision++
    loopSession++
    loopAbort.abort()
    loopAbort = new AbortController()
    // Invalidate pending editor requests and release all private image components.
    epoch++
    editVersion++
    stopPolling()
    historyOpen.value = false
    history.value = []
    assets.value = []
    job.value = result.value = null
    texts.value = ['']
    usage.value = null
    usageLoading.value = false
    uploading.value = submitting.value = captionLoading.value = false
  }
}
watch(owner, () => {
  access.value = 'unavailable'
  void refreshAccess()
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => reader.clear())

const templates = ref<MemeTemplate[]>([])
const templatesLoading = ref(true)
const templateQuery = ref('')
const typeFilter = ref<'all' | 'static' | 'gif'>('all')
const filters = [
  { label: '全部', value: 'all' as const },
  { label: '静态', value: 'static' as const },
  { label: '动图', value: 'gif' as const },
]

const selectedKey = ref('')
const texts = ref<string[]>([''])
const assets = ref<MemeAsset[]>([])
const loopGif = ref(true)
// Store only a Boolean preference, scoped to the current account. Never retain drafts.
const loopKey = computed(() => owner.value ? `cdzl:meme:loop:${encodeURIComponent(owner.value)}` : null)
let applyingPreference = false
function restoreLoopPreference() {
  const key = loopKey.value
  applyingPreference = true
  try {
    loopGif.value = !key || localStorage.getItem(key) !== '0'
  } catch {
    loopGif.value = true
  } finally {
    applyingPreference = false
  }
}
const loopMessage = ref('')
const loopDirty = ref(false)
const savingLoop = ref(false)
let loopRevision = 0
let loopSession = 0
let loopAbort = new AbortController()
const loopEndpoint = '/memes/preferences/loop'
async function readLoop(useCloud = false) {
  if (!canOpen(access.value)) return
  const key = loopKey.value
  if (!key || (loopDirty.value && !useCloud) || savingLoop.value) return
  const version = ++loopRevision
  const localValue = loopGif.value
  try {
    const res = await request.get(loopEndpoint, { signal: loopAbort.signal })
    if (version !== loopRevision) return
    const value = (res.data ?? res).loopGif
    if (value === null) {
      loopMessage.value = useCloud ? '云端尚无设置，已保留本机修改' : '尚未设置云端偏好'
      return
    }
    if (typeof value !== 'boolean') throw new Error('Invalid preference')
    if (useCloud) {
      const pendingKey = `${key}:pending`
      const pending = localStorage.getItem(pendingKey)
      if (pending !== null && pending !== (localValue ? '1' : '0')) {
        loopMessage.value = '其他标签页有新修改，请刷新后核对'
        return
      }
      localStorage.removeItem(pendingKey)
      loopDirty.value = false
    }
    applyingPreference = true
    try {
      loopGif.value = value
      try { localStorage.setItem(key, value ? '1' : '0') } catch { /* optional cache */ }
    } finally { applyingPreference = false }
    loopMessage.value = '已同步'
  } catch {
    if (version === loopRevision) loopMessage.value = '偏好暂时无法同步，使用本机设置'
  }
}
async function saveLoop() {
  if (!writable.value || !loopKey.value || savingLoop.value || !loopDirty.value) return
  loopRevision++
  const active = loopSession
  savingLoop.value = true
  loopMessage.value = '正在同步…'
  try {
    while (active === loopSession && loopDirty.value) {
      const value = loopGif.value
      const res = await request.put(loopEndpoint, { loopGif: value }, { signal: loopAbort.signal })
      if (active !== loopSession) return
      if ((res.data ?? res).loopGif !== value) throw new Error('Preference not confirmed')
      if (value === loopGif.value) {
        loopDirty.value = false
        const key = loopKey.value
        try {
          if (key && localStorage.getItem(`${key}:pending`) === (value ? '1' : '0')) {
            localStorage.removeItem(`${key}:pending`)
          }
        } catch { /* optional cache */ }
      }
    }
    if (active === loopSession) loopMessage.value = '已同步'
  } catch {
    if (active === loopSession) loopMessage.value = '未同步到其他设备'
  } finally {
    if (active === loopSession) savingLoop.value = false
  }
}
watch(loopKey, () => {
  loopSession++
  loopRevision++
  loopAbort.abort()
  loopAbort = new AbortController()
  loopDirty.value = savingLoop.value = false
  loopMessage.value = ''
  restoreLoopPreference()
  // Restore an unconfirmed local edit without automatically overwriting another device.
  try {
    const pending = loopKey.value && localStorage.getItem(`${loopKey.value}:pending`)
    if (pending === '0' || pending === '1') {
      applyingPreference = true
      loopGif.value = pending === '1'
      loopDirty.value = true
      loopMessage.value = '本机有未同步的修改，请确认后重试'
      return
    }
  } catch { /* optional cache */ } finally { applyingPreference = false }
  void readLoop()
}, { immediate: true })
onBeforeUnmount(() => { loopRevision++; loopSession++; loopAbort.abort() })
watch(loopGif, value => {
  const key = loopKey.value
  if (applyingPreference || !key) return
  try {
    localStorage.setItem(`${key}:pending`, value ? '1' : '0')
    localStorage.setItem(key, value ? '1' : '0')
  } catch { /* session-only preference */ }
  loopRevision++
  loopDirty.value = true
  void saveLoop()
}, { flush: 'sync' })
function syncLoopPreference(event: StorageEvent) {
  if (loopDirty.value || !loopKey.value || (event.key !== loopKey.value && event.key !== null)) return
  // An older GET cannot supersede a more recent edit from another tab.
  loopRevision++
  restoreLoopPreference()
  loopMessage.value = '已更新本机设置，等待核对云端偏好'
}
onMounted(() => window.addEventListener('storage', syncLoopPreference))
onBeforeUnmount(() => window.removeEventListener('storage', syncLoopPreference))
const submitting = ref(false)
const captionLoading = ref(false)
const job = ref<MemeGeneration | null>(null)
const result = ref<MemeGeneration | null>(null)

const historyOpen = ref(false)
type StorageGroup = { files: number; bytes: number; unknown: number }
const storage = ref<{ assets: StorageGroup; outputs: StorageGroup; knownBytes: number } | null>(null)
const storageBusy = ref(false)
let storageRequest = 0
async function loadStorage() {
  if (!owner.value || !historyOpen.value) return
  const active = epoch
  const seq = ++storageRequest
  storageBusy.value = true
  try {
    const res = await request.get('/memes/usage/storage')
    if (active !== epoch || seq !== storageRequest) return
    const data = res.data ?? res
    for (const group of [data.assets, data.outputs]) {
      if (!group || ![group.files, group.bytes, group.unknown].every(n => Number.isSafeInteger(n) && n >= 0)
          || group.unknown > group.files) throw new Error('Invalid storage count')
    }
    if (!Number.isSafeInteger(data.knownBytes) || data.knownBytes !== data.assets.bytes + data.outputs.bytes) throw new Error('Invalid storage total')
    storage.value = data
  } catch {
    if (active === epoch && seq === storageRequest) storage.value = null
  } finally {
    if (active === epoch && seq === storageRequest) storageBusy.value = false
  }
}
watch(historyOpen, open => {
  if (open) void loadStorage()
  else { storageRequest++; storage.value = null; storageBusy.value = false }
}, { flush: 'sync' })
const historyFailed = ref(false)
let historyRequest = 0
const history = ref<MemeGeneration[]>([])

const usage = ref<{ used: number; limit: number; remaining: number } | null>(null)
const usageLoading = ref(false)
let usageRequest = 0

const queue = ref<{
  waiting: number
  processing: number
  policy: string
  mine: { active: number; limit: number; waiting: number }
} | null>(null)
let queueRequest = 0

/** 排队与在途数量：数量来自服务端查库统计，多实例看到的是同一个队列。 */
async function loadQueue() {
  if (!owner.value || !canOpen(access.value)) return
  const active = epoch
  const sequence = ++queueRequest
  try {
    const response = await request.get('/memes/queue')
    if (active !== epoch || sequence !== queueRequest) return
    const data = response.data ?? response
    const mine = data?.mine
    if (!Number.isSafeInteger(data?.waiting) || !Number.isSafeInteger(data?.processing) ||
        typeof data?.policy !== 'string' || !mine ||
        ![mine.active, mine.limit, mine.waiting].every((v: unknown) => Number.isSafeInteger(v))) {
      throw new Error('Invalid queue')
    }
    queue.value = {
      waiting: data.waiting,
      processing: data.processing,
      policy: data.policy,
      mine: { active: mine.active, limit: mine.limit, waiting: mine.waiting },
    }
  } catch {
    if (active === epoch && sequence === queueRequest) queue.value = null
  }
}

async function loadUsage() {
  if (!owner.value || !canOpen(access.value)) return
  const active = epoch
  const sequence = ++usageRequest
  usageLoading.value = true
  try {
    const response = await request.get('/memes/usage/daily')
    if (active !== epoch || sequence !== usageRequest) return
    const { used, limit, remaining } = response.data ?? response
    if (![used, limit, remaining].every(v => Number.isSafeInteger(v) && v >= 0) ||
        remaining !== Math.max(0, limit - used)) throw new Error('Invalid usage')
    usage.value = { used, limit, remaining }
  } catch {
    if (active === epoch && sequence === usageRequest) usage.value = null
  } finally {
    if (active === epoch && sequence === usageRequest) usageLoading.value = false
    void loadQueue()
  }
}
function refreshVisibleUsage() {
  if (document.visibilityState === 'visible') void refreshAccess()
  if (document.visibilityState === 'visible') void readLoop()
  if (document.visibilityState === 'visible' && historyOpen.value && !storageBusy.value) void loadStorage()
  if (owner.value && document.visibilityState === 'visible' && !usageLoading.value) void loadUsage()
}
onMounted(() => {
  document.addEventListener('visibilitychange', refreshVisibleUsage)
  window.addEventListener('online', refreshVisibleUsage)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', refreshVisibleUsage)
  window.removeEventListener('online', refreshVisibleUsage)
})

let pollTimer: ReturnType<typeof setTimeout> | undefined
let pollAttempts = 0

const filteredTemplates = computed(() => {
  const kw = templateQuery.value.trim().toLowerCase()
  return templates.value.filter((t) => {
    if (typeFilter.value !== 'all' && t.type !== typeFilter.value) return false
    if (!kw) return true
    return [t.key, t.name, t.description, ...t.tags].some((v) => String(v || '').toLowerCase().includes(kw))
  })
})

const selectedTemplate = computed(() => templates.value.find((t) => t.key === selectedKey.value) || null)
const textSlots = computed(() => selectedTemplate.value?.textSlots ?? 1)
const normalizedTexts = computed(() => {
  const list = texts.value.slice(0, textSlots.value)
  while (list.length < textSlots.value) list.push('')
  return list
})
const filledTextCount = computed(() => normalizedTexts.value.filter((t) => t.trim()).length)
const maxImages = computed(() => Math.max(0, selectedTemplate.value?.maxImages ?? 1))
const needsText = computed(() => (selectedTemplate.value?.minTexts || 0) > 0)
const needsImage = computed(() => (selectedTemplate.value?.minImages || 0) > 0)
const canGenerate = computed(() => {
  if (!writable.value || !selectedTemplate.value || submitting.value || usage.value?.remaining === 0) return false
  if (filledTextCount.value < (selectedTemplate.value?.minTexts ?? 0)) return false
  if (assets.value.length < (selectedTemplate.value?.minImages || 0)) return false
  return true
})

let editVersion = 0
const uploading = ref(false)
watch(selectedKey, () => {
  editVersion++
  uploading.value = captionLoading.value = false
  stopPolling()
  submitting.value = false
  job.value = null
  result.value = null
  const slots = textSlots.value
  const defaults = selectedTemplate.value?.defaultTexts || []
  const next = texts.value.slice(0, slots)
  while (next.length < slots) next.push(defaults[next.length] || '')
  texts.value = next
  if (assets.value.length > maxImages.value) assets.value = assets.value.slice(0, maxImages.value)
})

watch(owner, id => {
  epoch++
  uploading.value = false
  usage.value = null
  usageLoading.value = false
  if (id) void loadUsage()
  stopPolling()
  assets.value = []
  history.value = []
  historyFailed.value = false
  historyOpen.value = false
  texts.value = ['']
  templateQuery.value = ''
  job.value = result.value = null
  submitting.value = captionLoading.value = false
  if (id) void loadHistory()
}, { flush: 'sync' })

onBeforeUnmount(() => {
  epoch++
  stopPolling()
})

async function loadTemplates() {
  const active = epoch
  templatesLoading.value = true
  try {
    const list = await listMemeTemplates()
    if (active !== epoch) return
    templates.value = Array.isArray(list) ? list : []
    if (!selectedKey.value && templates.value.length) {
      const firstGif = templates.value.find((t) => t.type === 'gif')
      selectTemplate(firstGif || templates.value[0])
    }
  } catch (error: any) {
    if (active === epoch) ElMessage.error(error?.message || '模板加载失败')
  } finally {
    if (active === epoch) templatesLoading.value = false
  }
}

async function loadHistory() {
  if (!owner.value || !canOpen(access.value)) return
  const active = epoch
  const sequence = ++historyRequest
  try {
    const rows = await listMemeGenerations(50)
    if (active !== epoch || sequence !== historyRequest) return
    if (!Array.isArray(rows)) throw new Error('Invalid history')
    history.value = rows
    historyFailed.value = false
  } catch {
    if (active !== epoch || sequence !== historyRequest) return
    historyFailed.value = true
  }
}

function selectTemplate(template: MemeTemplate) {
  selectedKey.value = template.key
}

let pollVersion = 0
function stopPolling() {
  pollVersion++
  if (pollTimer) clearTimeout(pollTimer)
  pollTimer = undefined
}

function schedulePoll(id: string) {
  const active = epoch
  stopPolling()
  const version = pollVersion
  pollAttempts = 0
  const tick = async () => {
    pollAttempts += 1
    try {
      const row = await getMemeGeneration(id)
      if (active !== epoch || version !== pollVersion) return
      job.value = row
      if (row.status === 'succeeded' || row.status === 'failed') {
        if (row.status === 'succeeded') {
          result.value = row
          void loadStorage()
          ElMessage.success('表情包生成好了')
          await loadHistory()
        } else {
          ElMessage.error(row.error || '生成失败')
        }
        if (active === epoch && version === pollVersion) stopPolling()
        return
      }
    } catch {
      if (active === epoch && version === pollVersion) stopPolling()
      return
    }
    if (pollAttempts < 80) pollTimer = setTimeout(tick, 1200)
  }
  pollTimer = setTimeout(tick, 900)
}

async function submitGeneration() {
  if (!owner.value || !canGenerate.value) return
  const active = epoch
  stopPolling()
  const version = pollVersion
  submitting.value = true
  result.value = null
  try {
    const created = await createMemeGeneration({
      templateKey: selectedKey.value,
      texts: normalizedTexts.value,
      assetIds: assets.value.slice(0, maxImages.value).map((a) => a.id),
      options: selectedTemplate.value?.type === 'gif' ? { loop: loopGif.value } : {},
    })
    if (active !== epoch || version !== pollVersion) return
    job.value = created
    if (created.status === 'succeeded') {
      result.value = created
      void loadStorage()
      await loadHistory()
    } else {
      submitting.value = false
      schedulePoll(created.id)
      const queue = (created as { queue?: { active: number; limit: number; waiting: number } }).queue
      if (queue && Number(queue.active) >= Number(queue.limit)) {
        const ahead = Math.max(0, Number(queue.waiting) - 1)
        ElMessage.info(ahead > 0
          ? `已达个人并发上限（${queue.limit}），任务已排队，前面还有 ${ahead} 个`
          : `已达个人并发上限（${queue.limit}），任务已排队等待空位`)
      }
    }
  } catch (error: any) {
    if (active === epoch && version === pollVersion) ElMessage.error(error?.message || '提交失败')
  } finally {
    if (active === epoch) void loadUsage()
    if (active === epoch && version === pollVersion) submitting.value = false
  }
}

async function generateCaption() {
  if (!writable.value || !selectedTemplate.value) return
  const active = epoch
  const version = editVersion
  captionLoading.value = true
  try {
    const scene = `${selectedTemplate.value.name} ${selectedTemplate.value.description || ''} ${normalizedTexts.value.join(' ')}`.trim()
    const lines = await makeMemeCaption(scene, textSlots.value, '沙雕')
    if (active !== epoch || version !== editVersion) return
    if (Array.isArray(lines) && lines.length) {
      const next = normalizedTexts.value.slice()
      lines.slice(0, next.length).forEach((line, i) => { next[i] = String(line) })
      texts.value = next
      ElMessage.success('文案已填好，可以直接生成')
    }
  } catch (error: any) {
    if (active !== epoch || version !== editVersion) return
    const msg = String(error?.message || '')
    if (msg.includes('未配置') || msg.includes('503')) {
      ElMessage.warning('AI 配文未配置，先手动填文案吧')
    } else {
      ElMessage.error(msg || 'AI 配文失败')
    }
  } finally {
    if (active === epoch && version === editVersion) captionLoading.value = false
  }
}

async function handleFileChange(event: Event) {
  if (!writable.value) return
  const active = epoch
  const version = editVersion
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || [])
  // Release the selection immediately; a previous upload must not clear a new account's input.
  input.value = ''
  if (!files.length || uploading.value) return
  uploading.value = true
  const room = maxImages.value - assets.value.length
  if (files.length > room) {
    ElMessage.warning(`这个模板最多 ${maxImages.value} 张图，只取前 ${room} 张`)
  }
  try {
    for (const file of files.slice(0, room)) {
      if (file.size > 10 * 1024 * 1024) {
        ElMessage.error(`${file.name} 超过 10MB，已跳过`)
        continue
      }
      const uploaded = await uploadMemeAsset(file)
      if (active !== epoch || version !== editVersion) return
      assets.value.push(uploaded)
      void loadStorage()
    }
    if (assets.value.length) ElMessage.success('图片上传好了')
  } catch (error: any) {
    if (active === epoch && version === editVersion) ElMessage.error(error?.message || '上传失败')
  } finally {
    if (active === epoch && version === editVersion) uploading.value = false
  }
}

function removeAsset(index: number) {
  assets.value.splice(index, 1)
}

async function openHistory() {
  historyOpen.value = true
  await loadHistory()
}

function download(row: MemeGeneration) {
  if (!row.resultUrl) return
  const a = document.createElement('a')
  a.href = row.resultUrl
  a.download = `meme-${row.id}${row.mimeType?.includes('gif') ? '.gif' : '.png'}`
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function downloadResult() {
  if (result.value) download(result.value)
}

function templateName(key: string) {
  return templates.value.find((t) => t.key === key)?.name || key
}

function statusText(status: MemeGeneration['status']) {
  return ({ queued: '排队中', processing: '生成中', succeeded: '已完成', failed: '失败' } as const)[status] || status
}

function isToday(value: string) {
  const d = new Date(value)
  const now = new Date()
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
}

function formatSize(bytes: number | null) {
  if (!bytes) return '—'
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`
}

function formatTime(value: string) {
  const d = new Date(value)
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
</script>

<style scoped>
.meme-page {
  min-height: 100vh;
  padding: 24px clamp(16px, 4vw, 56px) 40px;
  background: var(--bg-color);
  color: var(--text-primary);
}

.meme-topbar {
  display: flex;
  align-items: center;
  gap: 16px;
  max-width: 1600px;
  margin: 0 auto 22px;
}

.meme-back {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--bg-card-hover);
  border-radius: 12px;
  background: var(--bg-card);
  color: var(--text-regular);
  cursor: pointer;
  transition: background .18s ease, transform .18s ease;
}
.meme-back:hover { background: var(--bg-card-hover); transform: translateX(-2px); }

.meme-heading h1 { margin: 0; font-size: 22px; font-weight: 600; letter-spacing: .2px; }
.meme-heading p { margin: 4px 0 0; color: var(--text-secondary); font-size: 13px; }
.meme-top-actions { margin-left: auto; display: flex; align-items: center; gap: 12px; }
.meme-quota {
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 12px;
}

.meme-shell {
  display: grid;
  grid-template-columns: 280px minmax(380px, 1fr) 330px;
  gap: 18px;
  max-width: 1600px;
  margin: 0 auto;
  align-items: start;
}

.meme-panel,
.meme-stage {
  border: 1px solid var(--bg-card-hover);
  border-radius: 18px;
  background: var(--bg-surface);
  overflow: hidden;
}

.meme-panel { padding: 18px; }
.panel-head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 14px; }
.panel-head h2 { margin: 0; font-size: 15px; font-weight: 600; }
.panel-count { color: var(--text-muted); font-size: 12px; }
.panel-sub { color: var(--text-muted); font-size: 12px; }

.meme-search { margin-bottom: 12px; }
.meme-filters { display: flex; gap: 6px; margin-bottom: 14px; }
.meme-filter {
  flex: 1;
  padding: 7px 0;
  border: 1px solid transparent;
  border-radius: 9px;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: 12px;
  cursor: pointer;
}
.meme-filter.active {
  border-color: var(--accent-color, #ec4899);
  background: var(--bg-card-hover);
  color: var(--text-primary);
}

.meme-template-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  max-height: calc(100vh - 250px);
  overflow-y: auto;
  padding-right: 4px;
}
.meme-template-card {
  position: relative;
  padding: 8px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: var(--bg-card);
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color .18s ease, background .18s ease, transform .18s ease;
}
.meme-template-card:hover { background: var(--bg-card-hover); transform: translateY(-2px); }
.meme-template-card.selected { border-color: #ec4899; background: rgba(236, 72, 153, .1); }
.meme-template-image {
  position: relative;
  display: block;
  aspect-ratio: 1 / 1;
  border-radius: 9px;
  overflow: hidden;
  background: var(--bg-input);
}
.meme-template-image img { width: 100%; height: 100%; object-fit: cover; display: block; }
.meme-gif-badge {
  position: absolute;
  right: 5px;
  bottom: 5px;
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(0, 0, 0, .7);
  color: #fff;
  font-size: 10px;
  font-weight: 600;
}
.meme-selected-mark {
  position: absolute;
  top: 5px;
  right: 5px;
  display: inline-flex;
  width: 18px;
  height: 18px;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: #ec4899;
  color: #fff;
}
.meme-template-name { display: block; margin-top: 7px; font-size: 12px; font-weight: 500; }
.meme-template-tags { display: block; margin-top: 2px; color: var(--text-muted); font-size: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.meme-template-skeleton { padding: 8px; border-radius: 12px; background: var(--bg-card); }
.sk { background: var(--bg-card-hover); border-radius: 8px; animation: meme-pulse 1.4s infinite; }
.sk-image { aspect-ratio: 1 / 1; }
.sk-line { height: 10px; margin-top: 8px; }
@keyframes meme-pulse { 50% { opacity: .45; } }

.meme-stage { padding: 0; display: flex; flex-direction: column; min-height: 620px; }
.stage-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid var(--bg-card-hover);
}
.stage-eyebrow { display: block; color: var(--text-muted); font-size: 11px; }
.stage-toolbar strong { font-size: 14px; font-weight: 600; }
.meme-type-tag { padding: 4px 9px; border-radius: 999px; font-size: 11px; background: var(--bg-card); color: var(--text-secondary); }
.meme-type-tag.gif { color: #f472b6; }

.stage-canvas {
  position: relative;
  flex: 1;
  min-height: 430px;
  margin: 20px;
  border: 1px dashed var(--bg-card-hover);
  border-radius: 16px;
  background: var(--bg-input);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.canvas-grid {
  position: absolute;
  inset: 0;
  background-image: linear-gradient(45deg, var(--bg-card) 25%, transparent 25%),
    linear-gradient(-45deg, var(--bg-card) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, var(--bg-card) 75%),
    linear-gradient(-45deg, transparent 75%, var(--bg-card) 75%);
  background-size: 24px 24px;
  background-position: 0 0, 0 12px, 12px -12px, -12px 0;
  opacity: .35;
}
.stage-subject {
  position: relative;
  max-width: 74%;
  max-height: 72%;
  object-fit: contain;
  border-radius: 12px;
  box-shadow: 0 16px 44px rgba(0, 0, 0, .28);
}
.stage-placeholder {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  color: var(--text-muted);
}
.stage-placeholder .el-icon { font-size: 34px; }
.stage-placeholder b { color: var(--text-secondary); font-size: 13px; }
.stage-placeholder span { font-size: 12px; }
.stage-caption-preview {
  position: absolute;
  left: 50%;
  bottom: 48px;
  transform: translateX(-50%);
  width: min(80%, 420px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  text-align: center;
  pointer-events: none;
}
.stage-caption-line {
  max-width: 100%;
  padding: 4px 12px;
  border-radius: 8px;
  background: rgba(0, 0, 0, .55);
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  text-shadow: 0 2px 4px rgba(0, 0, 0, .8);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.stage-caption-line.empty { opacity: .45; font-weight: 500; }
.stage-footnote {
  position: absolute;
  left: 14px;
  bottom: 12px;
  color: var(--text-muted);
  font-size: 11px;
}
.stage-bottom { padding: 0 20px 18px; }
.stage-hint { display: flex; align-items: center; gap: 8px; color: var(--text-secondary); font-size: 12px; }

.meme-inspector { display: flex; flex-direction: column; gap: 18px; }
.inspector-block { display: flex; flex-direction: column; gap: 10px; }
.field-label { display: flex; justify-content: space-between; color: var(--text-regular); font-size: 13px; font-weight: 500; }
.field-label span { color: var(--text-muted); font-weight: 400; font-size: 11px; }
.req-badge { font-style: normal; font-size: 10px; color: var(--accent-pink, #EC4899); opacity: .85; white-space: nowrap; }
.caption-row { display: flex; align-items: center; gap: 8px; }
.caption-index {
  flex: 0 0 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--bg-card-hover);
  color: var(--text-muted);
  font-size: 10px;
}
.caption-clear { border: 0; background: transparent; color: var(--text-muted); cursor: pointer; padding: 4px; }
.caption-clear:hover { color: var(--text-primary); }
.ai-caption-btn { width: 100%; }

.asset-grid { display: flex; flex-wrap: wrap; gap: 8px; }
.asset-grid .upload-zone { flex: 1 1 130px; min-width: 120px; }
.asset-thumb { position: relative; width: 92px; height: 92px; border: 1px solid var(--bg-card-hover); border-radius: 10px; background: var(--bg-input); overflow: hidden; }
.asset-thumb img { width: 100%; height: 100%; object-fit: contain; }
.asset-thumb button { position: absolute; top: 3px; right: 3px; width: 20px; height: 20px; display: grid; place-items: center; border: 0; border-radius: 50%; background: rgba(0, 0, 0, .6); color: #fff; cursor: pointer; }
.asset-thumb button:hover { background: #ec4899; }

.upload-zone {
  min-height: 128px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px dashed var(--bg-card-hover);
  border-radius: 12px;
  background: var(--bg-input);
  color: var(--text-muted);
  cursor: pointer;
  transition: border-color .18s ease, background .18s ease;
}
.upload-zone:hover { border-color: #ec4899; background: var(--bg-card-hover); }
.upload-zone .el-icon { font-size: 26px; }
.upload-zone b { color: var(--text-regular); font-size: 12px; }
.upload-zone span { font-size: 11px; }
.upload-zone.has-file { padding: 10px; }
.upload-zone img { max-width: 100%; max-height: 92px; object-fit: contain; border-radius: 8px; }
.upload-name { color: var(--text-secondary); font-size: 11px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.remove-asset { align-self: flex-start; border: 0; background: transparent; color: var(--text-muted); font-size: 11px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
.remove-asset:hover { color: #f472b6; }
.option-row { display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: var(--text-secondary); }

.inspector-actions { display: flex; flex-direction: column; gap: 10px; }
.generate-btn { width: 100%; }
.download-btn { width: 100%; }
.job-progress { font-size: 11px; color: var(--text-secondary); }
.progress-track { height: 4px; border-radius: 999px; background: var(--bg-card-hover); overflow: hidden; margin-bottom: 5px; }
.progress-track i { display: block; width: 40%; height: 100%; background: #ec4899; animation: meme-progress 1.2s infinite ease-in-out; }
@keyframes meme-progress { 0% { margin-left: -40%; } 100% { margin-left: 100%; } }
.job-error { display: flex; gap: 6px; color: #f87171; font-size: 11px; line-height: 1.5; }

.result-preview { border-top: 1px solid var(--bg-card-hover); padding-top: 14px; }
.result-head { display: flex; justify-content: space-between; color: var(--text-secondary); font-size: 12px; margin-bottom: 8px; }
.result-head small { color: var(--text-muted); }
.result-preview img { width: 100%; max-height: 220px; object-fit: contain; border-radius: 10px; background: var(--bg-input); }

.history-list { display: flex; flex-direction: column; gap: 10px; }
.history-item { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 10px; background: var(--bg-card); }
.history-item img,
.history-placeholder { width: 48px; height: 48px; border-radius: 8px; object-fit: cover; background: var(--bg-input); display: flex; align-items: center; justify-content: center; color: var(--text-muted); }
.history-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.history-meta b { font-size: 12px; font-weight: 500; }
.history-meta span { font-size: 10px; color: var(--text-muted); }

@media (max-width: 1280px) {
  .meme-shell { grid-template-columns: 240px minmax(320px, 1fr) 300px; gap: 12px; }
}
@media (max-width: 1024px) {
  .meme-shell { grid-template-columns: 1fr 320px; }
  .meme-templates { grid-column: 1 / -1; }
  .meme-template-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); max-height: 260px; }
}
@media (max-width: 720px) {
  .meme-page { padding: 16px 12px 32px; }
  .meme-shell { grid-template-columns: 1fr; }
  .meme-template-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .meme-stage { min-height: 460px; }
  .meme-top-actions .meme-quota { display: none; }
}
</style>
