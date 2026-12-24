<script setup lang="ts">
/** 成本质量周报 / 趋势报表：基线对比、按周趋势、按集明细（只读；无数据时显示简洁空态，不铺全 0 表格）。 */
import { computed, onMounted, ref, watch } from 'vue'
import { NButton } from 'naive-ui'
import { getDramaCostReport, type DramaCostReport } from '@/api/drama'

const props = defineProps<{ pid: string }>()

const data = ref<DramaCostReport | null>(null)
const busy = ref(false)
const err = ref('')

async function load() {
  if (!props.pid || busy.value) return
  busy.value = true
  err.value = ''
  try {
    data.value = await getDramaCostReport(props.pid)
  } catch (e: any) {
    err.value = e?.response?.data?.message || e?.message || '周报加载失败'
  } finally {
    busy.value = false
  }
}

onMounted(load)
watch(() => props.pid, () => { data.value = null; void load() })

defineExpose({ reload: load })

const hasData = computed(() => {
  const d = data.value
  if (!d) return false
  return d.summary.total_tokens > 0 || d.summary.manual_edits > 0 || (d.episodes || []).some((e) => e.runs > 0)
})

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`)
const tok = (n: number) => (n >= 1000000 ? `${(n / 1000000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))
const money = (v: number | null) => (v === null ? '未估算' : `¥${v.toFixed(2)}`)

function fmtMetric(key: string, v: number | null) {
  if (v === null || v === undefined) return '—'
  if (key.endsWith('_rate')) return pct(v)
  if (key === 'tokens_per_ep') return tok(Math.round(v))
  return v.toFixed(2)
}

function deltaText(key: string, d: number | null) {
  if (d === null || d === undefined) return '—'
  const sign = d > 0 ? '+' : ''
  if (key.endsWith('_rate')) return `${sign}${(d * 100).toFixed(1)} 个百分点`
  if (key === 'tokens_per_ep') return `${sign}${tok(Math.round(d))}`
  return `${sign}${d.toFixed(2)}`
}
</script>

<template>
  <div class="cr-wrap">
    <div class="cr-top">
      <span class="cr-sub">数据来源：每次生成的步骤记录与人工保存日志（只统计文本生成，不含图片/音视频）。</span>
      <n-button size="tiny" quaternary :loading="busy" @click="load">刷新</n-button>
    </div>

    <div v-if="err" class="cr-err">{{ err }}</div>
    <div v-else-if="!data" class="cr-empty">读取中…</div>
    <div v-else-if="!hasData" class="cr-empty">
      还没有可统计的生成记录。在流水线里跑过阶段后，这里会自动累计一次通过率、人工干预次数、截断率、token 消耗与云端费用。
    </div>
    <template v-else>
      <div class="cr-summary">
        <div class="cr-stat"><span>一次通过率</span><b>{{ pct(data.summary.first_pass_rate) }}</b></div>
        <div class="cr-stat"><span>人工保存干预</span><b>{{ data.summary.manual_edits }} 次</b></div>
        <div class="cr-stat"><span>截断率</span><b>{{ pct(data.summary.truncation_rate) }}</b></div>
        <div class="cr-stat"><span>累计 tokens</span><b>{{ tok(data.summary.total_tokens) }}</b></div>
        <div class="cr-stat"><span>云端 token 占比</span><b>{{ pct(data.summary.cloud_share) }}</b></div>
        <div class="cr-stat"><span>估算云端花费</span><b>{{ money(data.summary.est_cost) }}</b></div>
      </div>
      <p v-if="data.summary.est_cost === null" class="cr-note">
        未填写云端单价，暂不估算费用。需要算钱时到「统一设置 → 云端增强与单价」填入输入/输出单价（元/百万 tokens）。
      </p>

      <div class="cr-base" :class="data.baseline.ready ? 'ready' : 'prov'">
        <div class="cr-base-hd">
          <b>{{ data.baseline.ready ? '两周基线 vs 近 7 天' : '基线 vs 近 7 天（初步对比）' }}</b>
          <span class="cr-pill" :class="data.baseline.ready ? 'ok' : 'warn'">{{ data.baseline.ready ? '基线已满 14 天' : '初步基线 · 未满 14 天' }}</span>
        </div>
        <p class="cr-note">{{ data.baseline.note }}</p>
        <div v-if="data.baseline.compare.length" class="cr-cmp">
          <div class="cr-cmp-row cr-cmp-th"><span>指标</span><span>基线</span><span>近 7 天</span><span>变化</span></div>
          <div v-for="c in data.baseline.compare" :key="c.key" class="cr-cmp-row">
            <span class="cr-cmp-label">{{ c.label }}</span>
            <span>{{ fmtMetric(c.key, c.baseline) }}</span>
            <span>{{ fmtMetric(c.key, c.current) }}</span>
            <b :class="{ good: c.better === true, bad: c.better === false }">{{ deltaText(c.key, c.delta) }}</b>
          </div>
        </div>
      </div>

      <div class="cr-tables" :class="{ one: data.weeks.length <= 1 }">
        <div v-if="data.weeks.length > 1" class="cr-sec">
          <b class="cr-sec-t">按周趋势</b>
          <div class="cr-scroll">
            <table class="cr-tbl">
              <thead><tr><th>周</th><th>一次通过率</th><th>趋势</th><th>干预</th><th>截断率</th><th>tokens</th><th>云端费用</th></tr></thead>
              <tbody>
                <tr v-for="w in data.weeks" :key="w.week">
                  <td>{{ w.week }} <span class="cr-dim">{{ w.label }}</span></td>
                  <td>{{ pct(w.first_pass_rate) }}</td>
                  <td><div class="cr-bar"><i :style="{ width: `${Math.round((w.first_pass_rate || 0) * 100)}%` }" /></div></td>
                  <td>{{ w.manual_edits }}</td>
                  <td>{{ pct(w.truncation_rate) }}</td>
                  <td>{{ tok(w.total_tokens) }}</td>
                  <td>{{ money(w.est_cost) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="cr-sec">
          <b class="cr-sec-t">按集对比</b>
          <div v-if="data.episodes.length" class="cr-scroll">
            <table class="cr-tbl">
              <thead><tr><th>分集</th><th>运行步数</th><th>一次通过率</th><th>干预次数</th><th>截断次数</th><th>tokens</th><th>云端费用</th></tr></thead>
              <tbody>
                <tr v-for="e in data.episodes" :key="e.ep">
                  <td>{{ e.ep }}</td>
                  <td>{{ e.runs }}</td>
                  <td>{{ pct(e.first_pass_rate) }}</td>
                  <td>{{ e.manual_edits }}</td>
                  <td>{{ e.truncations }}</td>
                  <td>{{ tok(e.total_tokens) }}</td>
                  <td>{{ money(e.est_cost) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="cr-note">还没有按集运行记录。</p>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.cr-wrap { display: flex; flex-direction: column; gap: 10px; color: var(--wb-t1, #1f2328); }
.cr-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.cr-sub { font-size: 11.5px; color: var(--wb-t3, #888); line-height: 1.5; }
.cr-dim { font-size: 11px; color: var(--wb-t3, #888); }
.cr-err { color: var(--wb-bad, #c42b1c); font-size: 12px; }
.cr-empty { padding: 22px 16px; text-align: center; font-size: 12px; color: var(--wb-t3); background: var(--dr-surface-2, rgba(127, 127, 127, 0.05)); border-radius: 8px; line-height: 1.7; }
.cr-summary { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); border: 1px solid var(--wb-line-2); border-radius: 10px; background: var(--dr-surface); overflow: hidden; }
@media (max-width: 1100px) { .cr-summary { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.cr-stat { padding: 10px 12px; display: flex; flex-direction: column; gap: 3px; border-right: 1px solid var(--wb-line-2); }
.cr-stat:last-child { border-right: none; }
.cr-stat span { font-size: 11px; color: var(--wb-t3); }
.cr-stat b { font-size: 18px; font-variant-numeric: tabular-nums; font-weight: 600; }
.cr-note { font-size: 11.5px; color: var(--wb-t3); margin: 0; line-height: 1.55; }
.cr-base { border: 1px solid var(--wb-line-2); border-radius: 10px; padding: 10px 12px; background: var(--dr-surface); }
.cr-base-hd { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; font-size: 12.5px; }
.cr-pill { font-size: 10.5px; padding: 1px 6px; border-radius: 4px; font-weight: 500; }
.cr-pill.ok { color: var(--dr-ok-text); background: var(--dr-ok-bg); }
.cr-pill.warn { color: var(--dr-warn-text); background: var(--dr-warn-bg); }
.cr-cmp { margin-top: 8px; display: flex; flex-direction: column; font-size: 12px; }
.cr-cmp-row { display: grid; grid-template-columns: 1.4fr 1fr 1fr 1.2fr; gap: 12px; padding: 5px 0; border-bottom: 1px solid var(--wb-line-2); font-variant-numeric: tabular-nums; }
.cr-cmp-row:last-child { border-bottom: none; }
.cr-cmp-th { color: var(--wb-t3); font-size: 11px; border-bottom: 1px solid var(--wb-line); }
.cr-cmp-label { color: var(--wb-t2); }
.good { color: var(--dr-ok-text); }
.bad { color: var(--dr-bad-text); }
.cr-tables { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.cr-tables.one { grid-template-columns: 1fr; }
.cr-sec { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.cr-sec-t { font-size: 12.5px; font-weight: 600; }
.cr-scroll { overflow-x: auto; border: 1px solid var(--wb-line-2); border-radius: 8px; background: var(--dr-surface); }
.cr-tbl { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
.cr-tbl th, .cr-tbl td { text-align: left; padding: 6px 10px; border-bottom: 1px solid var(--wb-line-2); white-space: nowrap; }
.cr-tbl tbody tr:last-child td { border-bottom: none; }
.cr-tbl th { color: var(--wb-t3); font-weight: 500; font-size: 11px; background: var(--dr-surface-2); }
.cr-bar { width: 72px; height: 6px; background: var(--wb-line-2); border-radius: 4px; overflow: hidden; }
.cr-bar i { display: block; height: 100%; background: var(--wb-ok); }
</style>
