<template>
  <section class="renders" aria-label="本集成片">
    <header>
      <strong>本集成片 · {{ episode }}</strong>
      <button type="button" :disabled="loading || !!checking || submitting" @click="notice = ''; refresh()">刷新</button>
    </header>
    <div v-if="writable && catalog && !loading && !failed" class="job-list">
      <p v-if="uncertain || catalog.unreadableJobs || catalog.jobs?.length">本集有未核清的任务，请先核对记录，避免重复生成。</p>
      <p v-else-if="catalog.templateStatus !== 'compatible'" role="status">
        {{ templateHint[catalog.templateStatus ?? 'unavailable'] }}
      </p>
      <template v-else-if="confirming">
        <p>即将为 {{ episode }} 提交一次视频生成，使用本集已批准的工作流，可能消耗算力或产生费用。是否继续？</p>
        <button type="button" :disabled="submitting" @click="confirming = false">取消</button>
        <button type="button" :disabled="submitting" @click="submitRender">
          {{ submitting ? '正在提交…' : '确认提交一次' }}
        </button>
      </template>
      <button v-else type="button" :disabled="!!checking || submitting" @click="confirming = true">生成本集视频</button>
    </div>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="loading" role="status">正在读取成片…</p>
    <p v-else-if="failed" role="alert">成片列表暂时无法读取，请刷新重试。</p>
    <template v-else-if="catalog">
      <p v-if="catalog.unavailable" role="status">有 {{ catalog.unavailable }} 份清单不可用。</p>
      <p v-if="catalog.unreadableJobs" role="alert">有 {{ catalog.unreadableJobs }} 条任务记录无法读取，请先核对再生成。</p>
      <div v-if="catalog.jobs?.length" class="job-list" role="status">
        <strong>尚未登记成片的任务 · {{ catalog.jobs.length }}</strong>
        <p v-for="job in catalog.jobs" :key="job.taskId">
          <code :title="job.taskId">{{ job.taskId.slice(0, 8) }}</code> ·
          {{ job.state === 'unconfirmed' ? '未收到回执，可能已提交，请勿重复生成' : '已收到回执，生成结果待核对' }}
          <button v-if="writable && job.state === 'acknowledged'" type="button" :disabled="!!checking"
            :aria-label="`核对生成结果 ${job.taskId.slice(0, 8)}`" @click="reconcile(job.taskId)">
            {{ checking === job.taskId ? '核对中…' : '核对生成结果' }}
          </button>
        </p>
        <p>刷新只读取本地记录，不会重新提交生成任务。</p>
      </div>
      <p v-if="!catalog.items.length && !catalog.unavailable && !catalog.jobs?.length && !catalog.unreadableJobs">本集还没有已登记的成片。</p>
      <template v-if="selected">
        <label>选择生成批次
          <select v-model="index" aria-label="选择生成批次">
            <option v-for="(item, i) in catalog.items" :key="item.taskId + '/' + item.name" :value="i">
              {{ i + 1 }} · {{ item.taskId.slice(0, 8) }} · {{ item.name }}
            </option>
          </select>
        </label>
        <video :key="preview" :src="preview" controls playsinline preload="none" aria-label="预览本集成片"
          @error="onVideoError" @loadeddata="onVideoReady" />
        <p v-if="mediaFailed" role="alert">当前视频无法播放，请检查文件是否可用或尝试下载。</p>
        <a :href="renderVideoUrl(selected, true)" :download="selected.name">下载所选成片</a>
      </template>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { parseRenderCatalog } from '@/api/render-catalog'
import request from '@/api/request'
import { renderVideoUrl, type RenderCatalog } from '@/api/render-links'

const props = defineProps<{
  writable: boolean
  projectId: string
  episode: string
  /** 项目简报里的画幅比例与单集时长，随提交一起上报用于按规格核算 */
  spec?: string
  durationSeconds?: number
  readCatalog: (projectId: string, episode: string, signal: AbortSignal) => Promise<unknown>
}>()
const catalog = ref<RenderCatalog>()
const templateHint = {
  disabled: '视频生成尚未配置，已登记的成片仍可查看。',
  missing: '本集尚未配置已批准的工作流，请联系管理员。',
  incompatible: '本集工作流格式或视频输出节点不兼容，请联系管理员。',
  unavailable: '暂时无法确认工作流配置，请稍后刷新。',
}
const checking = ref('')
const notice = ref('')
const confirming = ref(false)
const submitting = ref(false)
const uncertain = ref(false)
let submission: AbortController | undefined

async function submitRender() {
  if (!props.writable) return
  if (!confirming.value || submitting.value || loading.value || checking.value || uncertain.value ||
      catalog.value?.templateStatus !== 'compatible' || catalog.value.jobs?.length || catalog.value.unreadableJobs) return
  const controller = new AbortController()
  submission = controller
  submitting.value = true
  notice.value = ''
  try {
    const payload: Record<string, unknown> = {
      projectId: props.projectId, ep: props.episode, confirm: true,
    }
    if (props.spec) payload.spec = props.spec
    if (Number.isInteger(props.durationSeconds) && Number(props.durationSeconds) > 0) {
      payload.durationSeconds = props.durationSeconds
    }
    const raw: unknown = await request.post('/drama/renders/submit', payload,
      { signal: controller.signal, timeout: 40000 })
    if (controller.signal.aborted) return
    const data = raw && typeof raw === 'object' && 'data' in raw ? raw.data : raw
    if (!data || typeof data !== 'object' || !('state' in data) || !('taskId' in data) ||
        typeof data.taskId !== 'string' || !/^[0-9a-f]{12}4[0-9a-f]{3}[89ab][0-9a-f]{15}$/.test(data.taskId)) throw new Error()
    uncertain.value = true
    notice.value = data.state === 'acknowledged' ? '已收到回执，请稍后核对生成结果。' : '未确认是否提交成功，请勿重复生成。'
    await refresh()
    if (!controller.signal.aborted && catalog.value?.items.some(item => item.taskId === data.taskId)) uncertain.value = false
  } catch (err: unknown) {
    if (controller.signal.aborted) return
    const status = (err as { response?: { status?: number } })?.response?.status
    if (status === 409) {
      uncertain.value = true
      notice.value = '本集已有任务正在提交或等待核对。已拦截重复请求，请查看任务记录。'
      await refresh()
      return
    }
    uncertain.value = ![400, 404, 422].includes(status ?? 0)
    notice.value = uncertain.value ? '提交结果不确定，请刷新核对，不要重复提交。' : '无法提交，请检查本集工作流和配置。'
  } finally {
    if (submission === controller) submitting.value = confirming.value = false
  }
}
let check: AbortController | undefined

async function reconcile(taskId: string) {
  if (!props.writable) return
  if (checking.value || loading.value || !catalog.value?.jobs?.some(job => job.taskId === taskId && job.state === 'acknowledged')) return
  const controller = new AbortController()
  check = controller
  checking.value = taskId
  notice.value = ''
  try {
    const raw: unknown = await request.post('/drama/renders/reconcile', {
      projectId: props.projectId, ep: props.episode, taskId,
    }, { signal: controller.signal, timeout: 40000 })
    if (controller.signal.aborted) return
    const data = raw && typeof raw === 'object' && 'data' in raw ? raw.data : raw
    const state = data && typeof data === 'object' && 'state' in data ? data.state : null
    if (state === 'registered') {
      await refresh()
      if (!controller.signal.aborted && catalog.value?.items.some(item => item.taskId === taskId)) uncertain.value = false
      if (!controller.signal.aborted) notice.value = catalog.value?.items.some(item => item.taskId === taskId)
        ? '成片已登记，可在下方选择批次。' : '结果已登记，请刷新列表确认。'
    } else if (state === 'pending') notice.value = '暂未取得成片，请稍后再次核对。'
    else if (state === 'failed') {
      notice.value = '生成服务报告任务失败，本次未重新提交。'
      uncertain.value = false
      await refresh()
    } else if (state === 'unconfirmed') notice.value = '回执尚未确认，请勿重复提交。'
    else notice.value = '无法识别任务状态，请稍后再试。'
  } catch {
    if (!controller.signal.aborted) notice.value = '核对失败，请稍后重试。未重新提交任务。'
  } finally {
    if (check === controller) checking.value = ''
  }
}
const index = ref(0)
const selected = computed(() => catalog.value?.items[index.value])
const preview = computed(() => selected.value ? renderVideoUrl(selected.value) : undefined)
const loading = ref(false)
const failed = ref(false)
const mediaFailed = ref(false)
let pending: AbortController | undefined

function onVideoError(event: Event) {
  if ((event.currentTarget as HTMLVideoElement).getAttribute('src') === preview.value) mediaFailed.value = true
}
function onVideoReady(event: Event) {
  if ((event.currentTarget as HTMLVideoElement).getAttribute('src') === preview.value) mediaFailed.value = false
}
watch(preview, () => { mediaFailed.value = false })
async function refresh() {
  // A refreshed catalog may refer to a different approved workflow.
  confirming.value = false
  pending?.abort()
  const controller = new AbortController()
  pending = controller
  const { projectId, episode } = props
  const previous = selected.value
  catalog.value = undefined
  index.value = 0
  loading.value = true
  failed.value = false
  try {
    if (!projectId || !episode) throw new Error('Missing episode')
    const raw = await props.readCatalog(projectId, episode, controller.signal)
    if (controller.signal.aborted) return
    const next = parseRenderCatalog(raw, projectId, episode)
    if (previous && previous.projectId === projectId && previous.episode === episode) {
      index.value = Math.max(0, next.items.findIndex(item => item.taskId === previous.taskId && item.name === previous.name))
    }
    catalog.value = next
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}
// Losing write access invalidates any open confirmation, even if access is restored later.
watch(() => props.writable, writable => {
  if (writable) return
  const inFlight = submitting.value || !!checking.value
  submission?.abort()
  check?.abort()
  confirming.value = submitting.value = false
  checking.value = ''
  if (inFlight) {
    uncertain.value = true
    notice.value = '权限已变化，请刷新核对任务。已提交的生成任务不会自动取消。'
  }
}, { flush: 'sync' })
watch(() => [props.projectId, props.episode], () => {
  submission?.abort()
  submission = undefined
  confirming.value = submitting.value = uncertain.value = false
  check?.abort()
  checking.value = notice.value = ''
  void refresh()
}, { immediate: true })
onBeforeUnmount(() => { submission?.abort(); check?.abort(); pending?.abort() })
</script>

<style scoped>
.renders { display:grid; min-width:0; grid-template-columns:minmax(0,1fr); gap:12px; color:var(--dr-text-1); }
header { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; overflow-wrap:anywhere; }
header strong { font-size:13px; font-weight:600; color:var(--dr-text-1); }
button, select, a { color:var(--dr-text-1); font:inherit; font-size:12px; background:var(--dr-surface); border:1px solid var(--dr-line); border-radius:8px; padding:6px 10px; cursor:pointer; transition:border-color .15s, background .15s; }
button:hover:not(:disabled), select:hover { border-color:var(--dr-line-hover); background:var(--dr-hover); }
select { display:block; margin-top:6px; width:100%; box-sizing:border-box; }
video { width:100%; max-height:48vh; border-radius:10px; background:var(--dr-video-bg); border:1px solid var(--dr-line); }
a { display:block; text-align:center; color:var(--dr-accent); text-decoration:none; font-weight:500; }
a:hover { background:var(--dr-accent-soft); border-color:color-mix(in srgb, var(--dr-accent) 45%, transparent); }
p,label { margin:0; font-size:12.5px; line-height:1.6; color:var(--dr-text-2); }
[role=alert] { color:var(--dr-bad-text); }
.job-list { padding:10px 12px; border:1px solid var(--dr-line-2); border-radius:10px; background:var(--dr-surface-2); font-size:12px; display:flex; flex-direction:column; gap:6px; }
.job-list code { color:var(--dr-accent); font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
button:disabled { opacity:.55; cursor:not-allowed; }
</style>
