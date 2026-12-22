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
      <div v-if="report.unmeteredFiles!=='0'" class="actions">
        <el-button :loading="backfilling || busy" @click="previewBackfill">补记未计量用量</el-button>
        <small>先预览再执行；补记会把这些历史文件计入当前账号已用量。</small>
      </div>
      <p v-if="backfillError" role="alert">{{ backfillError }}</p>
      <p v-else-if="backfillNotice" role="status">{{ backfillNotice }}</p>
      <div v-if="preview && preview.count>0" class="confirm">
        <strong>确认补记 {{ preview.count }} 个文件，共 {{ BigInt(preview.totalBytes).toLocaleString('zh-CN') }} 字节？</strong>
        <p v-if="preview.remaining===null">该账号未配置存储预算，无法补记。</p>
        <template v-else>
          <p>补记后可用余额：{{ remainingAfter.toLocaleString('zh-CN') }} 字节</p>
          <p v-if="!preview.fits" class="warning">补记后将超出存储预算，请先调整额度。</p>
        </template>
        <el-button v-if="preview.fits" type="primary" :loading="backfilling" @click="applyBackfill">确认补记</el-button>
        <el-button :disabled="backfilling" @click="clearBackfill">取消</el-button>
      </div>
      <p v-else-if="preview" role="status">没有可补记的记录，超出单文件上限的记录需人工核对。</p>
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
type Preview = { dryRun:true; count:number; totalBytes:string; remaining:string|null; fits:boolean|null;
  candidates:{operationId:string;bytes:string}[] }
const preview = ref<Preview>()
const backfilling = ref(false), backfillError = ref(''), backfillNotice = ref('')
const digits = (v:unknown) => typeof v === 'string' && /^(0|[1-9]\d{0,37})$/.test(v)
const controller = new AbortController()
onBeforeUnmount(()=>controller.abort())
const remainingAfter = computed(()=>{
  const p=preview.value
  if(!p||p.remaining===null)return 0n
  const left=BigInt(p.remaining)-BigInt(p.totalBytes)
  return left>0n?left:0n
})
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
function clearBackfill(){ preview.value=undefined; backfillError.value=''; backfillNotice.value='' }
async function previewBackfill(){
  if(busy.value || backfilling.value || !props.owner)return
  clearBackfill(); backfilling.value=true
  try {
    const response=await request.post(`/admin/resource-budgets/${encodeURIComponent(props.owner)}/meme-storage-review/backfill`,
      {dryRun:true},{signal:controller.signal})
    if(controller.signal.aborted)return
    const data=response.data??response
    if(data?.dryRun!==true || !Number.isInteger(data.count) || data.count<0 || !digits(data.totalBytes) ||
       !(data.remaining===null||digits(data.remaining)) || !(data.fits===null||typeof data.fits==='boolean') ||
       !Array.isArray(data.candidates) || data.candidates.length!==data.count ||
       data.candidates.some((c:any)=>!c || typeof c.operationId!=='string' || !digits(c.bytes))) throw Error('Invalid preview')
    preview.value=data
  } catch { if(!controller.signal.aborted)backfillError.value='预览补记失败，请重新核对后再试。' }
  finally {backfilling.value=false}
}
async function applyBackfill(){
  const p=preview.value
  if(!p || !p.fits || backfilling.value)return
  backfilling.value=true; backfillError.value=''
  try {
    const response=await request.post(`/admin/resource-budgets/${encodeURIComponent(props.owner)}/meme-storage-review/backfill`,
      {confirm:true},{signal:controller.signal})
    if(controller.signal.aborted)return
    const data=response.data??response
    if(data?.dryRun!==false || !Number.isInteger(data.charged) || data.charged!==p.count || !digits(data.totalBytes)) {
      throw Error('Invalid receipt')
    }
    clearBackfill()
    backfillNotice.value=`已补记 ${data.charged} 个文件，共 ${BigInt(data.totalBytes).toLocaleString('zh-CN')} 字节。`
    await review()
  } catch { if(!controller.signal.aborted)backfillError.value='未能确认补记结果，请重新核对后再试。' }
  finally {backfilling.value=false}
}
</script>
<style scoped>
section {padding:16px 0;border-top:1px solid var(--el-border-color-lighter)}
p,dt {font-size:13px;color:var(--el-text-color-secondary)}
.warning {color:var(--el-color-warning)}
dl {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr));gap:12px}
dd {margin:4px 0 0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.actions,.confirm {display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px}
.confirm {padding:12px;border:1px solid var(--el-border-color);border-radius:8px}
small {font-size:12px;color:var(--el-text-color-secondary)}
</style>
