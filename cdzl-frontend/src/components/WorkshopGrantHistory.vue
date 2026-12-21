<template>
  <section aria-label="工坊授权记录" :aria-busy="loading">
    <header><strong>授权变更 · 最近 30 条</strong><el-button link type="primary" :disabled="loading" @click="reload">刷新记录</el-button></header>
    <p v-if="loading" role="status">正在读取授权记录…</p>
    <p v-else-if="failed" role="alert">授权记录暂不可用，请刷新记录重试。</p>
    <p v-else-if="!rows.length">暂无工坊授权变更记录</p>
    <label v-if="rows.length">筛选最近记录
      <select v-model="filter" aria-label="筛选授权记录">
        <option value="all">全部工坊</option><option value="drama">短剧工坊</option><option value="meme">表情工坊</option><option value="errors">异常记录</option>
      </select>
    </label>
    <p v-if="rows.length && !visible.length">最近记录中没有符合条件的变更</p>
    <article v-for="row in visible" :key="row.id">
      <strong>{{ row.app === 'drama' ? '短剧工坊' : '表情工坊' }} · {{ actions[row.action] }}</strong>
      <span>{{ row.operatorName || '未知操作人' }}<template v-if="row.actorId">（{{ row.actorId }}）</template> · {{ new Date(row.createdAt).toLocaleString('zh-CN') }}</span>
      <span>变更前：{{ describe(row.before) }} · {{ row.outcome === 'write_completed' ? '变更后：' + describe(row.after) : '申请：' + requested(row) }}</span>
      <small>{{ outcomes[row.outcome] || '写入状态未知' }}{{ row.status === 'failure' ? ' · 请求失败' : '' }}</small>
    </article>
  </section>
</template>
<script setup lang="ts">
import {computed, ref, watch, onBeforeUnmount} from 'vue'
import request from '@/api/request'
import {accessLabel, type WorkshopGrant} from '@/api/workshop-access'
const props=defineProps<{userId:string}>()
const actions={create:'授予',update:'调整',revoke:'撤销'}
const outcomes={write_completed:'已写入',write_error:'写入失败',snapshot_error:'原权限读取失败，未提交'}
type Snapshot={level:WorkshopGrant}|null
interface Entry {
  id:string; targetUserId:string; app:'drama'|'meme'; actorId:string; operatorName:string; createdAt:string
  action:keyof typeof actions; outcome:keyof typeof outcomes; status:string; before:Snapshot; after:Snapshot; requestedLevel:WorkshopGrant | 'unknown'
}
function requested(row: Entry) {
  if (row.requestedLevel === null) return row.action === 'revoke' ? '撤销授权' : '未知'
  if (row.requestedLevel === 'unknown') return '未知'
  return describe({level:row.requestedLevel})
}
function describe(snapshot:Snapshot) {
  if (!snapshot) return '未知'
  return snapshot.level === null ? '未授权' : accessLabel[snapshot.level] || '未知'
}
const rows=ref<Entry[]>([])
const filter=ref('all')
const visible=computed(()=>rows.value.filter(row=>filter.value==='errors'
  ? row.status==='failure'||row.outcome!=='write_completed'
  : filter.value==='all'||row.app===filter.value))
const loading=ref(false), failed=ref(false)
let pending:AbortController|undefined
async function reload(){
  pending?.abort()
  const controller=new AbortController()
  pending=controller
  const id=props.userId
  rows.value=[]
  loading.value=true
  failed.value=false
  try {
    const response=await request.get(`/admin/audit/workshops/${encodeURIComponent(id)}`,{signal:controller.signal})
    if(controller.signal.aborted || props.userId!==id)return
    const list=response.data??response
    if(!Array.isArray(list)||list.some(row=>row?.targetUserId!==id || !['drama','meme'].includes(row.app)))throw new Error('Invalid history')
    rows.value=list
  } catch {
    if(!controller.signal.aborted)failed.value=true
  } finally {if(!controller.signal.aborted)loading.value=false}
}
watch(()=>props.userId,()=>{filter.value='all';void reload()},{immediate:true,flush:'sync'})
onBeforeUnmount(()=>pending?.abort())
</script>
<style scoped>
section { margin-top:24px; overflow-wrap:anywhere; color:var(--el-text-color-primary) }
header { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap }
article { display:grid; gap:6px; padding:14px 0; border-top:1px solid var(--el-border-color) }
span,small,p { font-size:13px; color:var(--el-text-color-secondary) }
</style>
