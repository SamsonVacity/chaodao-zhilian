<script setup lang="ts">
/** 成本质量周报 / 趋势报表：基线对比、按周趋势、按集明细（只读，来自流水线真实步骤记录与人工保存日志）。 */
import { onMounted, ref, watch } from 'vue'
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

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(1)}%`)
const tok = (n: number) => (n >= 1000000 ? `${(n / 1000000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))
const money = (v: number | null) => (v === null ? '未填单价' : `¥${v.toFixed(2)}`)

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
  <section class="cr-card">
    <div class="cr-hd">
      <div>
        <b>成本质量周报与趋势</b>
        <span class="cr-sub">门禁一次通过率 · 人工干预 · 截断/格式崩 · token 与云端花费（自上线起累计，埋点随每次生成落盘）</span>
      </div>
      <n-button size="tiny" quaternary :loading="busy" @click="load">刷新</n-button>
    </div>

    <div v-if="err" class="cr-err">{{ err }}</div>
    <div v-else-if="!data" class="cr-sub">读取中…</div>
    <template v-else>
      <div class="cr-summary">
        <div class="cr-stat"><span>一次通过率</span><b>{{ pct(data.summary.first_pass_rate) }}</b></div>
        <div class="cr-stat"><span>人工保存干预</span><b>{{ data.summary.manual_edits }} 次</b></div>
        <div class="cr-stat"><span>截断率（length）</span><b>{{ pct(data.summary.truncation_rate) }}</b></div>
        <div class="cr-stat"><span>累计 tokens</span><b>{{ tok(data.summary.total_tokens) }}</b></div>
        <div class="cr-stat"><span>云端 token 占比</span><b>{{ pct(data.summary.cloud_share) }}</b></div>
        <div class="cr-stat"><span>估算云端花费</span><b>{{ money(data.summary.est_cost) }}</b></div>
      </div>
      <p v-if="data.summary.est_cost === null" class="cr-note">未填写云端单价，暂不估算费用；到「统一设置 → 云端增强与单价」填入输入/输出单价（元/百万 tokens）后自动按云端用量算钱。</p>

      <div class="cr-base" :class="data.baseline.ready ? 'ready' : 'prov'">
        <div class="cr-base-t">
          {{ data.baseline.ready ? '两周基线 vs 近 7 天' : '基线积累中（对比值暂作参考）' }}
        </div>
        <p class="cr-note">{{ data.baseline.note }}</p>
        <div v-if="data.baseline.compare.length" class="cr-cmp">
          <div v-for="c in data.baseline.compare" :key="c.key" class="cr-cmp-row">
            <span>{{ c.label }}</span>
            <span>基线 {{ fmtMetric(c.key, c.baseline) }}</span>
            <span>近 7 天 {{ fmtMetric(c.key, c.current) }}</span>
            <b :class="{ good: c.better === true, bad: c.better === false }">{{ deltaText(c.key, c.delta) }}</b>
          </div>
        </div>
      </div>

      <div v-if="data.weeks.length" class="cr-sec">
        <b>按周趋势（周一开始，倒序）</b>
        <div class="cr-scroll">
          <table class="cr-tbl">
            <thead><tr><th>周</th><th>一次通过率</th><th>趋势</th><th>干预</th><th>截断率</th><th>tokens</th><th>云端占比</th><th>云端费用</th></tr></thead>
            <tbody>
              <tr v-for="w in data.weeks" :key="w.week">
                <td>{{ w.week }} <span class="cr-dim">{{ w.label }}</span></td>
                <td>{{ pct(w.first_pass_rate) }}</td>
                <td><div class="cr-bar"><i :style="{ width: `${Math.round((w.first_pass_rate || 0) * 100)}%` }" /></div></td>
                <td>{{ w.manual_edits }}</td>
                <td>{{ pct(w.truncation_rate) }}</td>
                <td>{{ tok(w.total_tokens) }}</td>
                <td>{{ pct(w.cloud_share) }}</td>
                <td>{{ money(w.est_cost) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="cr-sec">
        <b>按集对比</b>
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
        <p v-else class="cr-note">还没有流水线运行记录：跑过阶段后会自动汇总到这里。</p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.cr-card { border: 1px solid var(--wb-line, #e5e7eb); border-radius: 12px; padding: 14px 16px; background: var(--dr-surface, #fff); color: var(--wb-t1, #1f2328); }
.cr-hd { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 10px; }
.cr-hd b { font-size: 14px; }
.cr-sub { display: block; font-size: 11.5px; color: var(--wb-t3, #888); margin-top: 3px; }
.cr-dim { font-size: 11px; color: var(--wb-t3, #888); }
.cr-err { color: var(--wb-warn, #c42b1c); font-size: 12px; }
.cr-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(125px, 1fr)); gap: 8px; margin-bottom: 8px; }
.cr-stat { border: 1px solid var(--wb-line-2, #eee); border-radius: 8px; padding: 8px 10px; display: flex; flex-direction: column; gap: 3px; }
.cr-stat span { font-size: 11px; color: var(--wb-t3, #888); }
.cr-stat b { font-size: 16px; }
.cr-note { font-size: 11.5px; color: var(--wb-t3, #888); margin: 4px 0 8px; line-height: 1.6; }
.cr-base { border: 1px solid var(--wb-line-2, #eee); border-radius: 10px; padding: 10px 12px; margin: 8px 0 12px; }
.cr-base.prov { background: var(--dr-warn-bg, rgba(240, 180, 40, 0.06)); }
.cr-base.ready { background: var(--dr-ok-bg, rgba(40, 170, 90, 0.06)); }
.cr-base-t { font-weight: 600; font-size: 12.5px; }
.cr-cmp { display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
.cr-cmp-row { display: grid; grid-template-columns: 1.2fr 1fr 1fr 1fr; gap: 8px; }
.good { color: var(--wb-ok, #16803a); }
.bad { color: #c42b1c; }
.cr-sec { margin-top: 12px; font-size: 12.5px; display: flex; flex-direction: column; gap: 6px; }
.cr-scroll { overflow-x: auto; }
.cr-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.cr-tbl th, .cr-tbl td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--wb-line-2, #eee); white-space: nowrap; }
.cr-tbl th { color: var(--wb-t3, #888); font-weight: 500; font-size: 11.5px; }
.cr-bar { width: 90px; height: 7px; background: var(--wb-line-2, #eee); border-radius: 4px; overflow: hidden; }
.cr-bar i { display: block; height: 100%; background: var(--wb-ok, #16803a); }
</style>
