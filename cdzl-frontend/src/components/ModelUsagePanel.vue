<template>
  <section aria-label="模型用量" :aria-busy="loading">
    <header>
      <strong>{{ owner ? '模型用量 · 目标账号' : '我的模型用量' }}</strong>
      <button type="button" :disabled="loading" @click="reload">刷新用量</button>
    </header>
    <p v-if="loading" role="status">正在读取模型用量…</p>
    <p v-else-if="failed" role="alert">模型用量读取失败，请稍后刷新。</p>
    <p v-else-if="report && !report.available" role="status">模型用量账本尚未启用，接入模型网关后可在此查看。</p>
    <template v-else-if="report">
      <dl class="totals">
        <div><dt>请求次数</dt><dd>{{ number(report.totals.requests) }}</dd></div>
        <div><dt>成功次数</dt><dd>{{ number(report.totals.succeeded) }}</dd></div>
        <div><dt>Token（含估算）</dt><dd>{{ number(report.totals.tokenQuantity) }}</dd></div>
        <div><dt>其中本地估算</dt><dd>{{ number(report.totals.estimatedTokenQuantity) }}</dd></div>
        <div><dt>图片张数</dt><dd>{{ number(report.totals.imageQuantity) }}</dd></div>
        <div><dt>参考成本</dt><dd>{{ money(report.totals.ratedCost) }}</dd></div>
        <div><dt>未知用量请求</dt><dd>{{ number(report.totals.unknownQuantityRequests) }}</dd></div>
        <div><dt>未知成本请求</dt><dd>{{ number(report.totals.unknownCostRequests) }}</dd></div>
      </dl>
      <p class="hint">参考成本只累计有费率的调用，不等于账单；上游未报告的用量单独列为未知，不按 0 处理。</p>
      <h3>按模型</h3>
      <p v-if="!report.byModel.length">暂无模型用量记录</p>
      <table v-else>
        <thead><tr><th>模型</th><th>类型</th><th>请求数</th><th>数量</th><th>其中估算</th><th>未知</th><th>参考成本</th><th>最近使用</th></tr></thead>
        <tbody>
          <tr v-for="row in report.byModel" :key="`${row.model}|${row.kind}|${row.unit}`">
            <td>{{ row.model }}</td><td>{{ kindLabel(row) }}</td>
            <td>{{ number(row.requests) }}</td><td>{{ number(row.quantity) }} {{ unitLabel(row.unit) }}</td>
            <td>{{ number(row.estimatedQuantity) }}</td><td>{{ number(row.unknownQuantityRequests) }}</td>
            <td>{{ money(row.ratedCost) }}</td><td>{{ time(row.lastUsed) }}</td>
          </tr>
        </tbody>
      </table>
      <h3>最近记录 · 最近 50 条</h3>
      <p v-if="!report.recent.length">暂无模型调用记录</p>
      <ol v-else>
        <li v-for="row in report.recent" :key="row.id">
          <strong>{{ row.model }} · {{ row.success ? '成功' : '失败' }}</strong>
          <span>{{ sourceLabel(row.source) }}{{ row.quantity !== null ? ` · ${number(row.quantity)} ${unitLabel(row.unit)}` : ' · 用量未知' }}{{ row.ratedCost !== null ? ` · ${money(row.ratedCost)}` : ' · 成本未知' }}</span>
          <time :datetime="row.createdAt">{{ time(row.createdAt) }}</time>
        </li>
      </ol>
    </template>
  </section>
</template>
<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import request from '@/api/request'

const props = defineProps<{ owner?: string }>()
const digits = (v: unknown): v is string => typeof v === 'string' && /^\d{1,38}$/.test(v)
const decimal = (v: unknown): v is string => typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v)
const nullableNumber = (v: unknown) => v === null || digits(v)
const nullableCost = (v: unknown) => v === null || decimal(v)
const stamp = (v: unknown) => v === null || (typeof v === 'string' && Number.isFinite(Date.parse(v)))
const sources = new Set(['reported', 'estimated', 'unknown'])
const units = new Set(['tokens', 'images'])

type Totals = Record<'requests'|'succeeded'|'tokenQuantity'|'imageQuantity'|'estimatedTokenQuantity'|'unknownQuantityRequests'|'ratedCost'|'unknownCostRequests', string> & { lastUsed: string | null }
type Group = Partial<Record<'model'|'kind'|'unit'|'app', string>> & Record<'requests'|'succeeded'|'quantity'|'estimatedQuantity'|'unknownQuantityRequests'|'ratedCost'|'unknownCostRequests', string> & { lastUsed: string | null }
type Recent = { id: string; model: string; kind: string; unit: string; success: boolean; quantity: string | null; source: string; ratedCost: string | null; createdAt: string }
type Report = { available: boolean; totals: Totals; byModel: Group[]; byApp: Group[]; recent: Recent[] }

const report = ref<Report>()
const loading = ref(false), failed = ref(false)
let pending: AbortController | undefined, serial = 0

function validTotals(t: any): t is Totals {
  return !!t && ['requests','succeeded','tokenQuantity','imageQuantity','estimatedTokenQuantity','unknownQuantityRequests','unknownCostRequests'].every(k=>digits(t[k]))
    && decimal(t.ratedCost) && stamp(t.lastUsed)
}
function validGroup(g: any): g is Group {
  return !!g && ['requests','succeeded','quantity','estimatedQuantity','unknownQuantityRequests','unknownCostRequests'].every(k=>digits(g[k]))
    && decimal(g.ratedCost) && stamp(g.lastUsed)
}
function validRecent(r: any): r is Recent {
  return !!r && typeof r.id === 'string' && r.id.length > 0 && typeof r.model === 'string' && r.model.length > 0
    && typeof r.kind === 'string' && typeof r.unit === 'string' && units.has(r.unit)
    && typeof r.success === 'boolean' && nullableNumber(r.quantity) && sources.has(r.source)
    && nullableCost(r.ratedCost) && typeof r.createdAt === 'string' && Number.isFinite(Date.parse(r.createdAt))
}
function validReport(data: any): data is Report {
  if (!data || typeof data.available !== 'boolean') return false
  if (!data.available) return Array.isArray(data.byModel) && Array.isArray(data.byApp) && Array.isArray(data.recent)
  return validTotals(data.totals) && Array.isArray(data.byModel) && data.byModel.length <= 50
    && data.byModel.every((g: any) => validGroup(g) && typeof g.model === 'string' && typeof g.kind === 'string' && units.has(g.unit ?? ''))
    && Array.isArray(data.byApp) && data.byApp.length <= 50 && data.byApp.every((g: any) => validGroup(g) && typeof g.app === 'string')
    && Array.isArray(data.recent) && data.recent.length <= 50 && data.recent.every(validRecent)
}
const number = (v: string) => BigInt(v).toLocaleString('zh-CN')
const money = (v: string) => Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 6 })
const time = (v: string | null) => v ? new Date(v).toLocaleString('zh-CN') : '—'
const kindLabel = (row: Group) => row.kind === 'chat' ? '文本' : row.kind === 'image' ? '图片' : (row.kind || '未知')
const unitLabel = (unit?: string) => unit === 'tokens' ? 'Token' : unit === 'images' ? '张' : (unit || '未知')
const sourceLabel = (source: string) => source === 'reported' ? '上游报告' : source === 'estimated' ? '本地估算' : '用量未知'

async function reload() {
  pending?.abort()
  const controller = new AbortController()
  pending = controller
  const current = ++serial
  loading.value = true
  failed.value = false
  try {
    const path = props.owner ? `/models/logs/usage/by-owner?owner=${encodeURIComponent(props.owner)}` : '/models/logs/usage/me'
    const response = await request.get(path, { signal: controller.signal })
    if (controller.signal.aborted || current !== serial) return
    const data = response.data ?? response
    if (!validReport(data)) throw Error('invalid usage report')
    report.value = data
  } catch {
    if (!controller.signal.aborted && current === serial) failed.value = true
  } finally {
    if (current === serial) loading.value = false
  }
}
void reload()
onBeforeUnmount(() => { serial++; pending?.abort() })
</script>
<style scoped>
section { padding: 16px 0; border-top: 1px solid var(--el-border-color-lighter); overflow-wrap: anywhere }
header { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap }
button { color: var(--el-color-primary); background: none; border: none; padding: 8px; cursor: pointer }
.totals { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr)); gap: 12px; margin: 12px 0 }
dt, p, time, td, th { font-size: 13px; color: var(--el-text-color-secondary) }
dd { margin: 4px 0 0; font-weight: 600; font-variant-numeric: tabular-nums }
h3 { font-size: 14px; margin: 18px 0 8px }
table { width: 100%; border-collapse: collapse; font-size: 13px }
th, td { text-align: left; padding: 8px 6px; border-top: 1px solid var(--el-border-color-lighter); font-variant-numeric: tabular-nums }
ol { list-style: none; margin: 0; padding: 0 }
li { display: grid; gap: 4px; padding: 10px 0; border-top: 1px solid var(--el-border-color-lighter) }
[role="alert"] { color: var(--el-color-danger) }
</style>
