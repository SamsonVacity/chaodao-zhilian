<template>
  <section aria-label="模型额度" :aria-busy="loading">
    <header>
      <strong>模型额度</strong>
      <button v-if="owner && snapshot && !editing" type="button" :disabled="loading" @click="startEdit">调整额度</button>
    </header>
    <p v-if="loading" role="status">正在读取模型额度…</p>
    <p v-else-if="failed" role="alert">模型额度读取失败，请稍后刷新。</p>
    <p v-else-if="unavailable" role="status">模型额度表尚未创建，接入网关额度配置后可在此查看。</p>
    <template v-else-if="snapshot">
      <p v-if="!snapshot.budget">尚未配置模型额度。</p>
      <template v-else>
        <p>周期：{{ periods[snapshot.budget.period] }} · 最后修改 {{ time(snapshot.budget.updatedAt) }}</p>
        <dl>
          <div v-for="unit in snapshot.units" :key="unit.unit">
            <dt>{{ unit.unit === 'tokens' ? 'Token 额度' : '图片额度' }}</dt>
            <dd v-if="unit.capacity === null">不限 · 已用 {{ number(unit.used) }}</dd>
            <dd v-else>已用 {{ number(unit.used) }} / 上限 {{ number(unit.capacity) }} · 剩余 {{ number(unit.remaining ?? '0') }}</dd>
          </div>
        </dl>
      </template>
      <form v-if="editing" class="edit">
        <label>额度周期
          <select v-model="form.period" aria-label="额度周期">
            <option value="lifetime">长期</option><option value="daily">每日</option><option value="monthly">每月</option>
          </select>
        </label>
        <label>Token 上限（留空为不限）
          <input v-model="form.tokenCapacity" inputmode="numeric" maxlength="19" placeholder="非负整数" />
        </label>
        <label>图片上限（留空为不限）
          <input v-model="form.imageCapacity" inputmode="numeric" maxlength="19" placeholder="非负整数" />
        </label>
        <label>变更原因
          <input v-model="form.reason" maxlength="200" placeholder="必填，写入调整历史" />
        </label>
        <template v-if="!confirming">
          <button type="button" :disabled="!editValid" @click="confirming = true">核对修改</button>
        </template>
        <template v-else>
          <p class="summary">{{ summary }}</p>
          <button type="button" :disabled="saving" @click="save">确认保存</button>
          <button type="button" :disabled="saving" @click="cancelEdit">取消</button>
        </template>
      </form>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="notice" role="status">{{ notice }}</p>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import request from '@/api/request'

const props = defineProps<{ owner?: string }>()
type Period = 'lifetime' | 'daily' | 'monthly'
const periods: Record<Period, string> = { lifetime: '长期', daily: '每日', monthly: '每月' }
type Budget = { period: Period; tokenCapacity: string | null; imageCapacity: string | null;
  revision: string; updatedBy: string | null; updatedAt: string | null }
type Unit = { unit: 'tokens' | 'images'; used: string; capacity: string | null; remaining: string | null }
type Snapshot = { available: boolean; budget: Budget | null; units: Unit[] }

const snapshot = ref<Snapshot>()
const loading = ref(false), failed = ref(false), unavailable = ref(false)
const editing = ref(false), confirming = ref(false), saving = ref(false)
const error = ref(''), notice = ref('')
const form = reactive({ period: 'lifetime' as Period, tokenCapacity: '', imageCapacity: '', reason: '' })
let pending: AbortController | undefined, serial = 0

const digits = (v: unknown) => typeof v === 'string' && /^(0|[1-9]\d{0,18})$/.test(v)
const number = (v: string) => BigInt(v).toLocaleString('zh-CN')
const time = (v: string | null) => v && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleString('zh-CN') : '—'
const editValid = computed(() => (form.tokenCapacity === '' || digits(form.tokenCapacity)) &&
  (form.imageCapacity === '' || digits(form.imageCapacity)) && !!form.reason.trim() && form.reason.length <= 200)
const summary = computed(() => `周期 ${periods[form.period]} · Token ${form.tokenCapacity || '不限'} · 图片 ${form.imageCapacity || '不限'} · 原因「${form.reason.trim()}」`)

function validSnapshot(data: any): data is Snapshot {
  if (!data || typeof data.available !== 'boolean' || !Array.isArray(data.units)) return false
  if (!data.available || data.budget === null) return data.budget === null && Array.isArray(data.units)
  const b = data.budget
  if (!b || !Object.prototype.hasOwnProperty.call(periods, b.period) ||
      (b.tokenCapacity !== null && !digits(b.tokenCapacity)) ||
      (b.imageCapacity !== null && !digits(b.imageCapacity)) || !digits(b.revision)) return false
  return data.units.length === 2 && data.units.every((u: any) => u &&
    (u.unit === 'tokens' || u.unit === 'images') && digits(u.used) &&
    (u.capacity === null || digits(u.capacity)) && (u.remaining === null || digits(u.remaining)))
}
const path = () => props.owner ? `/models/budgets/${encodeURIComponent(props.owner)}` : '/models/budgets/me'

async function reload() {
  pending?.abort()
  const controller = new AbortController()
  pending = controller
  const current = ++serial
  loading.value = true; failed.value = false; unavailable.value = false
  try {
    const response = await request.get(path(), { signal: controller.signal })
    if (controller.signal.aborted || current !== serial) return
    const data = response.data ?? response
    if (data?.available === false) { unavailable.value = true; snapshot.value = undefined; return }
    if (!validSnapshot(data)) throw Error('invalid budget')
    snapshot.value = data
  } catch {
    if (!controller.signal.aborted && current === serial) failed.value = true
  } finally { if (current === serial) loading.value = false }
}
function startEdit() {
  const b = snapshot.value?.budget
  form.period = b?.period ?? 'lifetime'
  form.tokenCapacity = b?.tokenCapacity ?? ''
  form.imageCapacity = b?.imageCapacity ?? ''
  form.reason = ''; confirming.value = false; error.value = ''; notice.value = ''
  editing.value = true
}
function cancelEdit() { editing.value = false; confirming.value = false; error.value = ''; notice.value = '' }
async function save() {
  if (!editValid.value || saving.value || !props.owner) return
  saving.value = true; error.value = ''; notice.value = ''
  try {
    const response = await request.put(path(), {
      period: form.period,
      tokenCapacity: form.tokenCapacity === '' ? null : form.tokenCapacity,
      imageCapacity: form.imageCapacity === '' ? null : form.imageCapacity,
      reason: form.reason.trim(),
      revision: snapshot.value?.budget?.revision ?? '0',
    })
    const data = response.data ?? response
    if (data?.changed !== true && data?.changed !== false) throw Error('invalid receipt')
    cancelEdit()
    notice.value = data.changed ? '额度已保存。' : '额度未变化，未产生新的调整记录。'
    await reload()
  } catch (e: any) {
    error.value = e?.response?.status === 409
      ? '额度已被其他管理员修改，请刷新后重新确认。'
      : '保存失败，请刷新后重试。'
    if (e?.response?.status === 409) { confirming.value = false }
  } finally { saving.value = false }
}
void reload()
onBeforeUnmount(() => { serial++; pending?.abort() })
</script>
<style scoped>
section { padding: 16px 0; border-top: 1px solid var(--el-border-color-lighter); overflow-wrap: anywhere }
header { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap }
button { color: var(--el-color-primary); background: none; border: none; padding: 8px; cursor: pointer }
p, dt, small, .summary { font-size: 13px; color: var(--el-text-color-secondary) }
dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: 12px; margin: 12px 0 }
dd { margin: 4px 0 0; font-variant-numeric: tabular-nums }
.form, .edit { display: grid; gap: 10px; margin-top: 12px; padding: 12px; border: 1px solid var(--el-border-color); border-radius: 8px }
label { display: grid; gap: 6px; font-size: 13px }
input, select { padding: 8px; border: 1px solid var(--el-border-color); border-radius: 6px; background: transparent; color: inherit }
[role='alert'] { color: var(--el-color-danger) }
</style>
