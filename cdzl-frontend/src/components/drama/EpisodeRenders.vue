<template>
  <section class="renders" aria-label="本集成片">
    <header>
      <strong>本集成片 · {{ episode }}</strong>
      <button type="button" :disabled="loading" @click="refresh">刷新</button>
    </header>
    <p v-if="loading" role="status">正在读取成片…</p>
    <p v-else-if="failed" role="alert">成片列表暂时无法读取，请刷新重试。</p>
    <template v-else-if="catalog">
      <p v-if="catalog.unavailable" role="status">有 {{ catalog.unavailable }} 份清单不可用。</p>
      <p v-if="!catalog.items.length && !catalog.unavailable">本集还没有已登记的成片。</p>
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
import { renderVideoUrl, type RenderCatalog } from '@/api/render-links'

const props = defineProps<{
  projectId: string
  episode: string
  readCatalog: (projectId: string, episode: string, signal: AbortSignal) => Promise<unknown>
}>()
const catalog = ref<RenderCatalog>()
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
watch(() => [props.projectId, props.episode], refresh, { immediate: true })
onBeforeUnmount(() => pending?.abort())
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
button:disabled { opacity:.65; cursor:wait; }
</style>
