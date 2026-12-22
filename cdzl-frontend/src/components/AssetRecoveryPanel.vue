<template>
  <section aria-label="已确认的孤立素材" :aria-busy="loading">
    <header><strong>已确认的孤立素材</strong><el-button :disabled="loading || !items.length" @click="reload">重新扫描</el-button></header>
    <p>只恢复已列入个人核对报告的普通文件，不会扫描目录、符号链接或大于 10MB 的文件。恢复后可重新用于表情生成，现有存储退款不会撤销。</p>
    <p v-if="loading" role="status">正在读取核对报告…</p>
    <p v-else-if="failed" role="alert">无法读取核对报告，请稍后重试。</p>
    <p v-else-if="!items.length">没有可安全恢复的孤立素材</p>
    <ul v-else>
      <li v-for="row in items" :key="row.name">
        <span>{{ row.name }} · {{ row.sizeBytes.toLocaleString('zh-CN') }} 字节</span>
        <el-button :disabled="busyName!==''" @click="recover(row)">{{ busyName===row.name?'正在恢复…':'恢复素材登记' }}</el-button>
      </li>
    </ul>
    <p v-if="notice" role="status">{{ notice }}</p>
  </section>
</template>
<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import request from '@/api/request'
const props=defineProps<{owner:string}>()
type Item={name:string;sizeBytes:number}
const items=ref<Item[]>([])
const loading=ref(false),failed=ref(false),busyName=ref(''),notice=ref('')
let controller:AbortController|undefined,serial=0
const safeName=(name:string)=>/^(asset|result)-[A-Za-z0-9-]{1,220}\.(png|gif|webp|jpg|jpeg)$/i.test(name)
async function reload(){
  controller?.abort();controller=new AbortController();const current=++serial
  loading.value=true;failed.value=false;notice.value='';items.value=[]
  try {
    const response=await request.get(`/admin/resource-budgets/${encodeURIComponent(props.owner)}/meme-storage-review`,{signal:controller.signal})
    if(controller.signal.aborted||current!==serial)return
    const data=response.data??response
    if(data.owner!==props.owner||!Array.isArray(data.orphans)||data.orphans.some((r:any)=>
      !r||typeof r.name!=='string'||!safeName(r.name)||!Number.isSafeInteger(r.sizeBytes)||r.sizeBytes<0||r.sizeBytes>10*1024*1024)) throw Error('invalid inventory')
    items.value=data.orphans
  } catch {if(!controller.signal.aborted&&current===serial)failed.value=true}
  finally {if(current===serial)loading.value=false}
}
async function recover(row:Item){
  if(busyName.value||!items.value.some(item=>item.name===row.name))return
  busyName.value=row.name;notice.value=''
  try {
    const response=await request.post(`/admin/resource-budgets/${encodeURIComponent(props.owner)}/meme-storage-review/recover`,{fileName:row.name,sizeBytes:row.sizeBytes})
    const data=response.data??response
    if(data?.owner!==props.owner||data?.fileName!==row.name)throw Error('unverified receipt')
    await reload();notice.value='素材已恢复登记。历史存储退款保持不变，新生成任务将按现行规则计量。'
  } catch {notice.value='未能确认恢复结果，请重新扫描后再操作。'}
  finally {busyName.value=''}
}
void reload()
onBeforeUnmount(()=>{serial++;controller?.abort()})
</script>
<style scoped>
section {padding:16px 0;border-top:1px solid var(--el-border-color-lighter);overflow-wrap:anywhere}
header,li {display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
ul {list-style:none;padding:0}li {padding:10px 0;border-top:1px solid var(--el-border-color-lighter)}p {font-size:13px;color:var(--el-text-color-secondary)}
</style>
