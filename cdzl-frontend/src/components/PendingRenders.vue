<template>
  <section aria-label="待核对视频" :aria-busy="loading">
    <button type="button" :aria-expanded="opened" @click="toggle">{{ opened ? '收起待核对视频' : '查看待核对视频' }}</button>
    <template v-if="opened">
      <button type="button" :disabled="loading" @click="load">刷新列表</button>
      <p v-if="loading" role="status">正在查询…</p>
      <p v-else-if="failed" role="alert">无法读取待核对视频，请稍后刷新。</p>
      <p v-else-if="!items.length">暂无待核对视频</p>
      <template v-else>
        <p>以下任务仍占用预留额度。查看列表不会重新生成或扣减额度。</p>
        <p v-if="more">仅显示等待最久的 50 条记录。</p>
        <ol>
          <li v-for="row in items" :key="row.operationId">
            <strong>{{ row.projectId }} · {{ row.ep }} · {{ phases[row.phase] }}</strong>
            <time :datetime="row.createdAt">{{ new Date(row.createdAt).toLocaleString('zh-CN') }}</time>
            <span>业务编号：{{ row.operationId }}</span>
            <span v-if="row.phase === 'unconfirmed'">任务编号：{{ row.taskId }}。渲染服务尚未确认受理，请勿重复提交。请向管理员提供业务编号。</span>
            <span v-else-if="row.canReconcile">任务编号：{{ row.taskId }}。请到短剧工坊对应分集核对结果。</span>
            <span v-else>尚未取得任务编号，请勿重复提交。若长时间未更新，请向管理员提供业务编号。</span>
          </li>
        </ol>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import request from '@/api/request'
const phases = { submitting: '等待提交回执', acknowledged: '已受理', unconfirmed: '提交待确认' }
type Pending = { operationId: string; projectId: string; ep: string; taskId: string | null;
  createdAt: string; phase: keyof typeof phases; canReconcile: boolean }
const items = ref<Pending[]>([])
const opened = ref(false), loading = ref(false), failed = ref(false), more = ref(false)
let pending: AbortController | undefined
function valid(row: Pending) {
  return row && [row.operationId,row.projectId,row.ep,row.createdAt,row.phase].every(v => typeof v === 'string' && v.trim()) &&
    Object.prototype.hasOwnProperty.call(phases,row.phase) && Number.isFinite(Date.parse(row.createdAt)) &&
    (row.phase === 'submitting' ? row.taskId === null && row.canReconcile === false :
      typeof row.taskId === 'string' && row.taskId.trim() && typeof row.canReconcile === 'boolean' &&
      (row.phase === 'unconfirmed' || row.canReconcile))
}
function toggle() {
  opened.value = !opened.value
  if (opened.value) void load()
  else { pending?.abort(); loading.value = false; items.value = [] }
}
async function load() {
  pending?.abort()
  const controller = new AbortController()
  pending = controller
  loading.value = true
  failed.value = false
  items.value = []
  try {
    const response = await request.get('/resources/me/pending-renders', {signal:controller.signal})
    if (controller.signal.aborted) return
    const data = response.data ?? response
    if (!Array.isArray(data.items) || data.items.length > 50 || !data.items.every(valid) || typeof data.hasMore !== 'boolean') throw Error('Invalid pending renders')
    items.value = data.items
    more.value = data.hasMore
  } catch { if (!controller.signal.aborted) failed.value = true }
  finally { if (!controller.signal.aborted) loading.value = false }
}
onBeforeUnmount(() => pending?.abort())
</script>
<style scoped>
section { margin-top:16px; padding:12px; border:1px solid var(--el-border-color); border-radius:12px; overflow-wrap:anywhere }
button { color:var(--el-color-primary); background:none; border:none; padding:8px; cursor:pointer }
ol { list-style:none; margin:0; padding:0 }
li { display:grid; gap:6px; padding:12px 4px; border-top:1px solid var(--el-border-color-lighter) }
span,time,p { font-size:13px; color:var(--el-text-color-secondary) }
</style>
