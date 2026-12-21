<template>
  <section aria-label="用量明细" :aria-busy="loading">
    <header><strong>用量明细</strong><button type="button" :disabled="loading" @click="load(null)">刷新明细</button></header>
    <p>预留暂时占用额度，结算显示实际用量，不会重复扣减。</p>
    <ol v-if="rows.length">
      <li v-for="row in rows" :key="row.id">
        <strong>{{ labels[row.resource] }} · {{ description(row) }}</strong>
        <time :datetime="row.createdAt">{{ new Date(row.createdAt).toLocaleString('zh-CN') }}</time>
        <small>业务编号：{{ row.operationId }}</small>
      </li>
    </ol>
    <p v-if="loading" role="status">正在读取明细…</p>
    <p v-else-if="failed" role="alert">明细读取失败。<button type="button" @click="load(cursor)">重试</button></p>
    <p v-else-if="!rows.length">暂无用量记录</p>
    <button v-else-if="cursor" type="button" @click="load(cursor)">加载更早记录</button>
  </section>
</template>
<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue'
import request from '@/api/request'
const props = defineProps<{owner:string}>()
const labels = {meme_generation:'表情生成', drama_video:'短剧视频', storage_bytes:'存储空间'}
type Entry = { id:string; resource:keyof typeof labels; operationId:string; createdAt:string;
  state:'reserved'|'settled'|'released'; units:string; delta:string }
const rows = ref<Entry[]>([])
const cursor = ref<string|null>(null)
const loading = ref(false), failed = ref(false)
let pending: AbortController | undefined
function description(row:Entry) {
  const unit = row.resource==='storage_bytes' ? ' 字节' : row.resource==='meme_generation' ? ' 次' : ' 单位'
  const amount = (n:bigint) => n.toLocaleString('zh-CN') + unit
  const returned = -BigInt(row.delta)
  if (row.state==='released') return '返还 ' + amount(returned)
  if (row.state==='reserved') return '预留 ' + amount(BigInt(row.units))
  return '结算 ' + amount(BigInt(row.units)) + (returned>0n ? '，返还 ' + amount(returned) : '')
}
function valid(row:Entry, before:string|null) {
  if (!row || typeof row.id!=='string' || !/^[1-9]\d{0,18}$/.test(row.id) || (before && BigInt(row.id)>=BigInt(before)) ||
      typeof row.resource!=='string' || !Object.prototype.hasOwnProperty.call(labels,row.resource) ||
      typeof row.operationId!=='string' || !row.operationId.trim() || typeof row.createdAt!=='string' || !Number.isFinite(Date.parse(row.createdAt)) ||
      typeof row.units!=='string' || !/^\d{1,19}$/.test(row.units) || typeof row.delta!=='string' || !/^-?\d{1,19}$/.test(row.delta)) return false
  const n=BigInt(row.units), d=BigInt(row.delta)
  return (row.state==='reserved' && n>0n && d===n) || (row.state==='released' && n===0n && d<0n) || (row.state==='settled' && d<=0n)
}
async function load(before:string|null) {
  pending?.abort()
  if (!before) { rows.value=[]; cursor.value=null }
  failed.value=false
  loading.value=!!props.owner
  if (!props.owner) return
  const controller=new AbortController()
  pending=controller
  try {
    const response=await request.get('/resources/me/history',{signal:controller.signal,params:before?{before}:{}})
    if (controller.signal.aborted) return
    const {items,nextBefore}=response.data??response
    if (!Array.isArray(items) || items.length>30) throw Error('Invalid page')
    let previous=before
    for(const item of items) {
      if (!valid(item,previous)) throw Error('Invalid record')
      previous=item.id
    }
    if (nextBefore!==null && (!items.length || nextBefore!==previous)) throw Error('Invalid cursor')
    rows.value.push(...items)
    cursor.value=nextBefore
  } catch { if (!controller.signal.aborted) failed.value=true }
  finally { if (!controller.signal.aborted) loading.value=false }
}
watch(()=>props.owner,()=>load(null),{immediate:true,flush:'sync'})
onBeforeUnmount(()=>pending?.abort())
</script>
<style scoped>
section {margin-top:16px;padding:16px;border:1px solid var(--el-border-color);border-radius:12px;overflow-wrap:anywhere}
header,li {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px}
ol {list-style:none;padding:0} li {padding:12px 0;border-top:1px solid var(--el-border-color-lighter)}
small {width:100%} time,small,p {font-size:13px;color:var(--el-text-color-secondary)}
button {cursor:pointer;color:var(--el-color-primary);background:none;border:none;padding:8px}
</style>
