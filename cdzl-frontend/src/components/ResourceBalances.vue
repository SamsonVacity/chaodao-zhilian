<template>
  <section v-if="owner" aria-label="我的资源额度" :aria-busy="loading">
    <header><strong>我的资源额度</strong><button type="button" :disabled="loading" @click="reload">刷新额度</button></header>
    <p v-if="loading" role="status">正在查询额度…</p>
    <p v-else-if="failed" role="alert">暂时无法读取额度，请稍后刷新。</p>
    <p v-else-if="!rows.length">尚未配置个人资源额度</p>
    <article v-for="row in rows" :key="row.resource">
      <strong>{{ names[row.resource] }}</strong>
      <small v-if="row.period"> · {{ periods[row.period] }}</small>
      <dl><div v-for="field in fields" :key="field.key">
        <dt>{{ field.label }}</dt><dd>{{ format(row,field.key) }}</dd>
      </div></dl>
    </article>
  </section>
</template>
<script setup lang="ts">
import {ref,watch,onBeforeUnmount} from 'vue'
import request from '@/api/request'
const props=defineProps<{owner:string}>()
const names={meme_generation:'表情生成次数',drama_video:'短剧视频额度',storage_bytes:'存储空间（字节）'}
const fields=[{key:'capacity',label:'总额度'},{key:'reserved',label:'已预留'},{key:'settled',label:'已使用'},{key:'remaining',label:'可用'}] as const
type Field=typeof fields[number]['key']
const periods={lifetime:'长期累计',daily:'每日（北京时间）',monthly:'每月（北京时间）'}
type Balance={resource:keyof typeof names;period?:keyof typeof periods}&Record<Field,string>
const rows=ref<Balance[]>([])
const loading=ref(false),failed=ref(false)
const format=(row:Balance,field:Field)=>BigInt(row[field]).toLocaleString('zh-CN')
function validBalance(value: unknown): value is Balance {
  if (!value || typeof value !== 'object') return false
  const row=value as Record<string,unknown>
  if (row.period!==undefined && (typeof row.period!=='string'||!Object.prototype.hasOwnProperty.call(periods,row.period))) return false
  if (typeof row.resource !== 'string' || !Object.prototype.hasOwnProperty.call(names,row.resource)) return false
  for (const {key} of fields) {
    const amount=row[key]
    if (typeof amount !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(amount)) return false
  }
  const free=BigInt(String(row.capacity))-BigInt(String(row.reserved))-BigInt(String(row.settled))
  return BigInt(String(row.remaining)) === (free>0n ? free : 0n)
}
let pending:AbortController|undefined
async function reload(){
  pending?.abort()
  rows.value=[]
  failed.value=false
  loading.value=false
  if(!props.owner)return
  const controller=new AbortController()
  pending=controller
  loading.value=true
  try {
    const result=await request.get('/resources/me/balances',{signal:controller.signal})
    if(controller.signal.aborted)return
    const data=result.data??result
    if(!Array.isArray(data)||!data.every(validBalance)||
      new Set(data.map(row=>row.resource)).size!==data.length)throw Error('Invalid balances')
    rows.value=data
  } catch {
    if(!controller.signal.aborted)failed.value=true
  } finally {if(!controller.signal.aborted)loading.value=false}
}
watch(()=>props.owner,reload,{immediate:true,flush:'sync'})
onBeforeUnmount(()=>pending?.abort())
</script>
<style scoped>
section { color:var(--el-text-color-primary); padding:16px; border:1px solid var(--el-border-color); border-radius:12px }
header { display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap }
button { color:var(--el-color-primary); border:0; background:transparent; cursor:pointer; padding:8px }
article { margin-top:14px; padding-top:12px; border-top:1px solid var(--el-border-color-lighter) }
dl { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(130px,100%),1fr)); gap:12px; margin:12px 0 0 }
dt,p { color:var(--el-text-color-secondary); font-size:13px }
dd { margin:4px 0 0; font-variant-numeric:tabular-nums; overflow-wrap:anywhere }
dl div:last-child dd { color:var(--el-color-primary); font-weight:600 }
</style>
