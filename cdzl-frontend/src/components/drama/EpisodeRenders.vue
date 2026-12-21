<template>
  <section class="renders" aria-label="本集成片">
    <header>
      <strong>本集成片 · {{ episode }}</strong>
      <button type="button" :disabled="loading || !!checking" @click="notice = ''; refresh()">刷新</button>
    </header>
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
          <button v-if="job.state === 'acknowledged'" type="button" :disabled="!!checking"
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
  projectId: string
  episode: string
  readCatalog: (projectId: string, episode: string, signal: AbortSignal) => Promise<unknown>
}>()
const catalog = ref<RenderCatalog>()
const checking = ref('')
const notice = ref('')
let check: AbortController | undefined

async function reconcile(taskId: string) {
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
      if (!controller.signal.aborted) notice.value = catalog.value?.items.some(item => item.taskId === taskId)
        ? '成片已登记，可在下方选择批次。' : '结果已登记，请刷新列表确认。'
    } else if (state === 'pending') notice.value = '暂未取得成片，请稍后再次核对。'
    else if (state === 'failed') notice.value = '生成服务报告任务失败，本次未重新提交。'
    else if (state === 'unconfirmed') notice.value = '回执尚未确认，请勿重复提交。'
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
watch(() => [props.projectId, props.episode], () => {
  check?.abort()
  checking.value = notice.value = ''
  void refresh()
}, { immediate: true })
onBeforeUnmount(() => { check?.abort(); pending?.abort() })
</script>

<style scoped>
.renders { display:grid; min-width:0; grid-template-columns:minmax(0,1fr); gap:14px; color:var(--dr-text-1); }
header { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; overflow-wrap:anywhere; }
button, select, a { color:inherit; font:inherit; background:var(--dr-bg); border:1px solid var(--dr-line-2); border-radius:10px; padding:9px 12px; cursor:pointer; }
select { display:block; margin-top:6px; width:100%; box-sizing:border-box; }
video { width:100%; max-height:48vh; border-radius:14px; background:#080e1b; }
a { text-align:center; color:var(--dr-accent); text-decoration:none; }
p,label { margin:0; font-size:13px; line-height:1.6; color:var(--dr-text-2); }
[role=alert] { color:var(--dr-bad-text); }
.job-list { padding:12px; border:1px solid var(--dr-line-2); border-radius:12px; font-size:13px; }
.job-list code { color:var(--dr-accent); }
button:disabled { opacity:.65; cursor:wait; }
</style>
