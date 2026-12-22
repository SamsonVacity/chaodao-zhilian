<template>
  <section aria-label="表情存储核对" :aria-busy="busy">
    <el-button :loading="busy" @click="review">核对表情存储</el-button>
    <p>仅比较已登记的素材、成功作品与存储账本，不扫描磁盘或调整额度。</p>
    <p v-if="failed" role="alert">未能核对当前账号，请重新查询。</p>
    <template v-if="report">
      <p role="status" :class="{warning: needsReview}">{{ needsReview ? '存在待核实记录，请勿直接按差额补扣或返还。' : '登记记录与账本未发现差异。' }}</p>
      <dl>
        <div v-for="(label,key) in labels" :key="key">
          <dt>{{ label }}</dt><dd>{{ BigInt(report[key]).toLocaleString('zh-CN') }}</dd>
        </div>
      </dl>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import request from '@/api/request'

const props = defineProps<{owner:string}>()
const labels = {
  registeredFiles:'登记文件数', knownBytes:'已知容量（字节）', settledBytes:'已结算（字节）',
  unmeteredFiles:'未计量文件数', unmeteredBytes:'未计量（字节）', unknownSizes:'大小未知文件数',
  unmatchedCharges:'无对应登记的扣减笔数', conflicts:'冲突记录数',
}
type Report = Record<keyof typeof labels,string>
const report = ref<Report>()
const busy = ref(false), failed = ref(false)
const controller = new AbortController()
onBeforeUnmount(()=>controller.abort())
const needsReview = computed(()=>{
  const r=report.value
  return r && (r.knownBytes!==r.settledBytes || [r.unmeteredFiles,r.unknownSizes,r.unmatchedCharges,r.conflicts].some(n=>n!=='0'))
})
async function review(){
  if(busy.value || !props.owner)return
  busy.value=true
  failed.value=false
  report.value=undefined
  try {
    const response=await request.get(`/admin/resource-budgets/${encodeURIComponent(props.owner)}/meme-storage-review`,{signal:controller.signal})
    if(controller.signal.aborted)return
    const data=response.data??response
    if(data.owner!==props.owner || !Object.keys(labels).every(key=>typeof data[key]==='string' && /^(0|[1-9]\d{0,37})$/.test(data[key]))) {
      throw Error('Invalid storage review')
    }
    report.value=data
  } catch { if(!controller.signal.aborted)failed.value=true }
  finally {busy.value=false}
}
</script>
<style scoped>
section {padding:16px 0;border-top:1px solid var(--el-border-color-lighter)}
p,dt {font-size:13px;color:var(--el-text-color-secondary)}
.warning {color:var(--el-color-warning)}
dl {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr));gap:12px}
dd {margin:4px 0 0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
</style>
