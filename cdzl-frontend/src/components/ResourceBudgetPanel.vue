<template>
  <section aria-label="资源预算管理" :aria-busy="busy">
    <header><strong>{{ username }} · 资源预算</strong><el-button :disabled="busy" @click="load()">刷新预算</el-button></header>
    <p>调整总上限，不清除已用或预留额度。设为 0 会阻止启用计量的资源新增预留。</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="notice" role="status">{{ notice }}</p>
    <template v-if="snapshot">
      <div v-for="(name, key) in labels" :key="key" class="budget">
        <span>{{ name }}<template v-if="current(key)"> · {{ periods[current(key)?.period ?? 'lifetime'] }}</template></span><strong>{{ format(current(key)?.capacity) }}</strong>
        <el-button :disabled="busy || !!resource" @click="edit(key)">调整{{ name }}</el-button>
      </div>
      <form v-if="resource" @submit.prevent="review">
        <strong>{{ labels[resource] }} · {{ username }}（{{ owner }}）</strong>
        <template v-if="!confirming">
          <label v-if="resource!=='storage_bytes'">额度周期
            <select v-model="period" aria-label="额度周期"><option v-for="(label,id) in periods" :key="id" :value="id">{{ label }}</option></select>
          </label>
          <label>新总额度<el-input v-model="amount" inputmode="numeric" maxlength="19" placeholder="非负整数" /></label>
          <label>调整原因<el-input v-model="reason" maxlength="200" placeholder="必填，记录在调整历史中" /></label>
          <el-button type="primary" native-type="submit" :disabled="!valid">核对调整</el-button>
        </template>
        <template v-else>
          <p>{{ format(current(resource)?.capacity) }} {{ current(resource) ? periods[current(resource)?.period ?? 'lifetime'] : '' }} → {{ format(amount) }} {{ periods[period] }} · 原因：{{ reason.trim() }}</p>
          <p v-if="resource!=='storage_bytes'">保存后立即按新周期重算余额。按北京时间的预留日期归账，历史记录保留。</p>
          <el-button type="primary" :loading="busy" @click="save">确认保存</el-button>
        </template>
        <el-button :disabled="busy" @click="cancel">取消</el-button>
      </form>
      <StorageReview v-if="!resource" :key="owner" :owner="owner" />
      <AssetRecoveryPanel v-if="!resource" :key="`recovery:${owner}`" :owner="owner" />
      <ModelUsagePanel v-if="!resource" :key="`model:${owner}`" :owner="owner" />
      <ModelBudgetPanel v-if="!resource" :key="`model-budget:${owner}`" :owner="owner" />
      <h3>调整记录 · 最近 30 条</h3>
      <p v-if="!snapshot.changes.length">暂无调整记录</p>
      <article v-for="row in snapshot.changes" :key="`${row.resource}:${row.revision}`">
        <strong>{{ labels[row.resource] }}：{{ format(row.previousCapacity) }} {{ row.previousPeriod ? periods[row.previousPeriod] : '' }} → {{ format(row.capacity) }} {{ periods[row.period] }}</strong>
        <span>{{ row.reason }}</span>
        <small>{{ new Date(row.changedAt).toLocaleString('zh-CN') }} · 操作人 {{ row.actorId }}</small>
      </article>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import request from '@/api/request'
import StorageReview from './StorageReview.vue'
import AssetRecoveryPanel from './AssetRecoveryPanel.vue'
import ModelUsagePanel from './ModelUsagePanel.vue'
import ModelBudgetPanel from './ModelBudgetPanel.vue'
const props = defineProps<{owner:string; username:string}>()
const labels = {meme_generation:'表情生成次数', drama_video:'短剧视频次数', storage_bytes:'存储空间（字节）'}
type Key = keyof typeof labels
const periods={lifetime:'长期',daily:'每日',monthly:'每月'}
type Period=keyof typeof periods
const period=ref<Period>('lifetime')
type Budget = {resource:Key; capacity:string; revision:string; period:Period; previousPeriod?:Period|null}
type Snapshot = {owner:string; budgets:Budget[]; changes:(Budget & {previousCapacity:string|null; actorId:string; reason:string; changedAt:string})[]}
const snapshot = ref<Snapshot>()
const resource = ref<Key>()
const busy = ref(false), confirming = ref(false)
const amount = ref(''), reason = ref(''), error = ref(''), notice = ref('')
const current = (key:Key) => snapshot.value?.budgets.find(row=>row.resource===key)
const decimal = (n:unknown) => typeof n==='string' && /^(0|[1-9]\d{0,18})$/.test(n) && BigInt(n)<=9223372036854775807n
const format = (n?:string|null) => n==null ? '未配置' : BigInt(n).toLocaleString('zh-CN')
const valid = computed(()=>resource.value && decimal(amount.value) && !!reason.value.trim() &&
  (amount.value!==current(resource.value)?.capacity || period.value!==current(resource.value)?.period))
let generation=0
function cancel(){ resource.value=undefined; confirming.value=false; reason.value=''; amount.value='' }
function edit(key:Key){ cancel(); notice.value=''; resource.value=key; amount.value=current(key)?.capacity??''; period.value=current(key)?.period??'lifetime' }
function review(){ if(valid.value && !busy.value) confirming.value=true }
const path=()=>`/admin/resource-budgets/${encodeURIComponent(props.owner)}`
async function load(saved?:Budget){
  const seq=++generation
  cancel(); snapshot.value=undefined; busy.value=true; error.value=''; notice.value=''
  try {
    const response=await request.get(path())
    if(seq!==generation)return
    const data:Snapshot=response.data??response
    if(data.owner!==props.owner || !Array.isArray(data.budgets) || !Array.isArray(data.changes) ||
       [...data.budgets,...data.changes].some(r=>!Object.prototype.hasOwnProperty.call(labels,r.resource)||!decimal(r.capacity)||!decimal(r.revision)||
         !Object.prototype.hasOwnProperty.call(periods,r.period)||(r.resource==='storage_bytes' && r.period!=='lifetime')) ||
       data.changes.some(r=>r.previousCapacity!==null&&!decimal(r.previousCapacity))) throw Error('Invalid budget')
    snapshot.value=data
    if(saved)notice.value=data.budgets.some(r=>r.resource===saved.resource && r.capacity===saved.capacity && r.revision===saved.revision && r.period===saved.period)
      ? '已保存并核对最新预算' : '预算已再次变化，请核对最新记录。'
  } catch { if(seq===generation)error.value=saved?'保存已返回，读取最新记录失败，请刷新核对。':'读取预算失败，请刷新重试。' }
  finally {if(seq===generation)busy.value=false}
}
async function save(){
  const key=resource.value
  if(!key || !valid.value || !confirming.value || busy.value)return
  const seq=generation
  busy.value=true
  try {
    const result=await request.put(`${path()}/${key}`,{capacity:amount.value,period:period.value,reason:reason.value.trim(),revision:current(key)?.revision??'0'})
    if(seq!==generation)return
    const saved=result.data??result
    if(saved.owner!==props.owner || saved.resource!==key || saved.capacity!==amount.value || saved.period!==period.value || !decimal(saved.revision)) throw Error('Unexpected receipt')
    await load(saved)
  } catch(e:any){
    if(seq!==generation)return
    cancel(); snapshot.value=undefined; busy.value=false
    error.value=e?.response?.status===409?'预算已被其他管理员修改，请刷新后重新确认。':'未能确认保存结果，请刷新核对后再操作。'
  }
}
watch(()=>props.owner,()=>load(),{immediate:true,flush:'sync'})
onBeforeUnmount(()=>{generation++})
</script>
<style scoped>
section {overflow-wrap:anywhere} header,.budget {display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.budget,article,form {border-top:1px solid var(--el-border-color-lighter);padding:14px 0}
article,label {display:grid;gap:6px} label {margin:12px 0} small,p {color:var(--el-text-color-secondary)}
[role=alert] {color:var(--el-color-danger)} strong {font-variant-numeric:tabular-nums}
</style>
