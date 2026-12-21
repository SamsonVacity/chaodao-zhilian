<template>
  <section class="grants" aria-label="工坊授权" :aria-busy="busy">
    <header><strong>工坊授权 · {{ displayName }}</strong><el-button :disabled="busy || !!changed || !!pending" @click="reload">刷新</el-button></header>
    <small>仅调整应用使用权限，不授予查看他人私人作品的权限。</small>
    <p role="status" aria-live="polite">{{ message }}</p>
    <small v-if="changed && !pending">请先保存或放弃「{{ names[changed] }}」的修改，再调整另一个工坊。</small>
    <div v-for="app in apps" :key="app" class="grant">
      <div><b>{{ names[app] }}</b><div>当前：{{ accessLabel[summary[app]] }}</div></div>
      <select v-model="draft[app]" :aria-label="names[app] + '权限'" :disabled="busy || !editable(app) || !!pending || (!!changed && changed !== app)" @change="message = ''">
        <option value="denied">撤销授权</option><option value="read">仅可查看</option>
        <option value="write">可创作</option><option value="admin">应用管理</option>
      </select>
      <el-button :disabled="busy || !!pending || !editable(app) || draft[app] === summary[app]" @click="pending = app">调整</el-button>
      <el-button v-if="changed === app && !pending" link :disabled="busy" @click="apply(summary)">放弃修改</el-button>
    </div>
    <div v-if="pending" class="confirm" role="group" aria-label="确认授权变更">
      <p>确认将 {{ displayName }}（{{ userId }}）的{{ names[pending] }}权限从「{{ accessLabel[summary[pending]] }}」调整为「{{ draft[pending] === 'denied' ? '撤销授权' : accessLabel[draft[pending]] }}」？</p>
      <el-button :disabled="busy" @click="pending = null">取消</el-button>
      <el-button type="primary" :loading="busy" @click="save">确认变更</el-button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import request from '@/api/request'
import { adminWorkshopClient, accessLabel, parseWorkshopAccess, type Workshop, type WorkshopGrant, type WorkshopAccess } from '@/api/workshop-access'
const props = defineProps<{ userId: string; displayName: string }>()
const emit = defineEmits<{ (event: 'writeSettled'): void }>()
const api = adminWorkshopClient(request)
const apps = ['drama','meme'] as const
const names = {drama:'短剧工坊',meme:'表情工坊'}
const summary = ref<WorkshopAccess>(parseWorkshopAccess(null))
const draft = ref<Record<Workshop, Exclude<WorkshopGrant, null> | 'denied'>>({drama:'denied',meme:'denied'})
const pending = ref<Workshop | null>(null)
const changed = computed(() => apps.find(app => editable(app) && draft.value[app] !== summary.value[app]))
const busy = ref(false)
const message = ref('')
let revision = 0
let read: AbortController | undefined
function editable(app: Workshop) {
  return !['unavailable','unconfigured'].includes(summary.value[app])
}
function apply(result: WorkshopAccess) {
  summary.value = result
  for (const app of apps) {
    const state = result[app]
    draft.value[app] = state === 'write' || state === 'admin' || state === 'read' ? state : 'denied'
  }
}
async function reload() {
  const seq = ++revision
  read?.abort()
  read = new AbortController()
  pending.value = null
  apply(parseWorkshopAccess(null))
  busy.value = true
  message.value = '正在读取权限…'
  try {
    const data = await api.inspect(props.userId, read.signal)
    if (seq !== revision) return
    apply(data)
    message.value = apps.every(editable) ? '' : '部分应用未配置或无法读取，暂不可调整。'
  } catch {
    if (seq === revision) message.value = '权限读取失败，请刷新重试。'
  } finally { if (seq === revision) busy.value = false }
}
async function save() {
  const app = pending.value
  if (!app || busy.value || !editable(app)) return
  const seq = ++revision
  const next = draft.value[app]
  busy.value = true
  message.value = '正在保存…'
  let attempted = false
  try {
    // Recheck the confirmed snapshot before saving; another operator may have changed it.
    const current = await api.inspect(props.userId)
    if (seq !== revision) return
    if (current[app] !== summary.value[app]) {
      apply(current)
      message.value = '权限已变化，本次未提交。请核对最新权限后重新调整。'
      return
    }
    attempted = true
    const result = await api.change(props.userId, app, next === 'denied' ? null : next)
    if (seq !== revision) return
    apply(result.summary)
    message.value = result.effective ? '已核对当前生效权限。' : '实际权限与请求不一致，请检查账号状态或服务配置。'
  } catch {
    if (seq === revision) {
      apply(parseWorkshopAccess(null))
      message.value = '未能确认变更结果，请先刷新核对。'
    }
  } finally {
    if (seq === revision) {
      busy.value = false
      pending.value = null
      if (attempted) emit('writeSettled')
    }
  }
}
watch(() => props.userId, reload, {immediate:true,flush:'sync'})
onBeforeUnmount(() => { revision++; read?.abort() })
</script>
<style scoped>
.grants { display:grid; gap:12px; overflow-wrap:anywhere; color:var(--el-text-color-primary) }
header,.grant { display:flex; gap:10px; align-items:center; flex-wrap:wrap; justify-content:space-between }
.grant,.confirm { padding:14px; border:1px solid var(--el-border-color); border-radius:12px }
.grant>div { flex:1; min-width:100px }
select { color:inherit; background:var(--el-bg-color); padding:7px; border:1px solid var(--el-border-color); border-radius:6px }
small,.grant>div>div { font-size:13px; color:var(--el-text-color-secondary) }
p { margin:0 0 8px; line-height:1.6 }
p:empty { display:none }
</style>
