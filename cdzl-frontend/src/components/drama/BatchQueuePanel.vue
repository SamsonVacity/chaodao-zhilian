<script setup lang="ts">
/**
 * 勾选集数批量队列：
 *  - 任意勾选 EP001–EPxxx 排队跑（auto 必需阶段，跳过已通过）
 *  - 单集卡住/失败自动跳过继续下一集，最终汇总成功/失败清单
 *  - 绝不强开云端 use_cloud（是否走云端升级仍由用户自己的 cloud_mode 决定）
 *  - 可停止（走 pipeline/stop，置位 _series 停止事件）；刷新页面后自动从 pipeline 快照恢复队列状态
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NButton, createDiscreteApi } from 'naive-ui'
import {
  getDramaDeliveryReport,
  getDramaPipeline,
  preflightDrama,
  runDramaPipeline,
  stopDramaPipeline,
  type DramaPreflightResult,
} from '@/api/drama'

const { message: msg } = createDiscreteApi(['message'])
const { notification } = createDiscreteApi(['notification'])

interface BqItem { ep: string; status: string; ok: boolean; reason: string; ran?: string[]; passed?: number }

const props = defineProps<{
  pid: string
  episodes: string[]
  pipeBusy?: boolean
  llmConfigured?: boolean
}>()

const emit = defineEmits<{
  (e: 'started'): void
  (e: 'finished'): void
  (e: 'open-episode', ep: string): void
}>()

const STORAGE_KEY = () => `drama-batch-selected:${props.pid}`
const selected = ref<string[]>([])
const instruction = ref('')
const includeOptional = ref(false)
const streaming = ref(false)
const abortCtrl = ref<AbortController | null>(null)

const queue = ref<string[]>([])
const currentEp = ref('')
const curStageName = ref('')
const streamChars = ref(0)
const items = ref<BqItem[]>([])
const summary = ref<{ status: string; reason: string; succeeded?: number; failed?: number; unrun?: number } | null>(null)
const serverQueue = ref<any>(null)
const serverRunning = ref(false)

const pfOpen = ref(false)
const pfBusy = ref(false)
const pfData = ref<DramaPreflightResult | null>(null)

const allChecked = computed(() => props.episodes.length > 0 && selected.value.length === props.episodes.length)
const activeQueueRunning = computed(() => serverQueue.value?.running === true || (streaming.value && queue.value.length > 0))

const statusLabel = (st: string) =>
  ({ done: '已通过', partial: '部分未过', blocked: '卡住跳过', error: '出错跳过', stopped: '已停止', running: '运行中', awaiting: '待确认' } as Record<string, string>)[st] || st

function saveSelection() {
  try { localStorage.setItem(STORAGE_KEY(), JSON.stringify(selected.value)) } catch { /* ignore */ }
}

function toggleAll() {
  selected.value = allChecked.value ? [] : [...props.episodes]
  saveSelection()
}

async function selectUnpassed() {
  try {
    const r = await getDramaDeliveryReport(props.pid)
    const notDone = r.episodes.filter((e) => !e.all_required_passed).map((e) => e.ep)
    selected.value = notDone.length ? notDone : [...props.episodes]
  } catch {
    selected.value = [...props.episodes]
  }
  saveSelection()
}


function toggleOneKeepOrder(ep: string, checked: boolean) {
  if (checked) selected.value = props.episodes.filter((e) => selected.value.includes(e) || e === ep)
  else selected.value = selected.value.filter((e) => e !== ep)
  saveSelection()
}

async function syncFromServer() {
  if (!props.pid) return
  try {
    const snap = await getDramaPipeline(props.pid, props.episodes[0])
    serverRunning.value = !!snap?.running
    const bq = (snap as any)?.batch_queue
    if (bq && typeof bq === 'object') {
      serverQueue.value = bq
      if (!streaming.value) {
        if (Array.isArray(bq.queue)) queue.value = bq.queue
        if (bq.current_ep) currentEp.value = bq.current_ep
        if (Array.isArray(bq.items)) items.value = bq.items
        if (!bq.running && bq.status && bq.status !== 'running') {
          summary.value = {
            status: bq.status, reason: bq.reason || '',
            succeeded: (bq.items || []).filter((x: any) => x.ok).length,
            failed: (bq.items || []).filter((x: any) => !x.ok).length,
            unrun: Math.max(0, (bq.queue || []).length - (bq.items || []).length),
          }
        }
      }
    }
  } catch { /* 快照读失败不影响手动重试 */ }
}

async function startPreflight() {
  if (!selected.value.length) {
    msg.warning('先勾选要排队的分集')
    return
  }
  if (!props.llmConfigured) {
    msg.warning('还没接入文本模型，请先在统一设置里配置')
    return
  }
  pfBusy.value = true
  try {
    pfData.value = await preflightDrama(props.pid, selected.value[0], {
      mode: 'auto',
      batch_episodes: selected.value,
      include_optional: includeOptional.value,
    })
    pfOpen.value = true
  } catch (e: any) {
    // 预检接口异常不硬卡开跑，提示后可选择跳过体检直接开跑
    msg.warning('体检请求失败：' + (e?.response?.data?.message || e?.message || e))
    pfData.value = null
    pfOpen.value = true
  } finally {
    pfBusy.value = false
  }
}

async function confirmStart() {
  pfOpen.value = false
  await runQueue()
}

async function runQueue() {
  const list = selected.value.filter((e) => props.episodes.includes(e))
  if (!list.length) return
  streaming.value = true
  summary.value = null
  items.value = []
  queue.value = [...list]
  currentEp.value = list[0]
  curStageName.value = ''
  streamChars.value = 0
  abortCtrl.value = new AbortController()
  emit('started')

  try {
    await runDramaPipeline(
      props.pid,
      list[0],
      {
        mode: 'auto',
        batch_episodes: list,
        instruction: instruction.value,
        include_optional: includeOptional.value,
      },
      (e) => {
        const d = e.data || {}
        if (e.event === 'batch_queue_start') {
          queue.value = d.queue || list
        } else if (e.event === 'series_episode_start') {
          currentEp.value = d.ep || ''
          curStageName.value = ''
        } else if (e.event === 'step_start') {
          if (d.ep && !currentEp.value) currentEp.value = d.ep
          curStageName.value = d.name || d.stage || ''
          streamChars.value = 0
        } else if (e.event === 'delta') {
          streamChars.value += String(d.text || '').length
        } else if (e.event === 'step_error') {
          // 单步失败由流水线自愈或最终门禁判定，这里只在最后 batch_episode_done 汇总
        } else if (e.event === 'batch_episode_done') {
          const row: BqItem = { ep: d.ep, status: d.status || 'error', ok: !!d.ok, reason: d.reason || '' }
          const idx = items.value.findIndex((x) => x.ep === d.ep)
          if (idx >= 0) items.value[idx] = row
          else items.value.push(row)
        } else if (e.event === 'pipeline_done') {
          if (d.scope === 'batch') {
            streaming.value = false
            summary.value = {
              status: d.status || 'done', reason: d.reason || '',
              succeeded: d.succeeded ?? items.value.filter((x) => x.ok).length,
              failed: d.failed ?? items.value.filter((x) => !x.ok).length,
              unrun: d.unrun ?? 0,
            }
            currentEp.value = ''
            curStageName.value = ''
            const okAll = d.status === 'done'
            notification[okAll ? 'success' : 'warning']({
              title: okAll ? '批量队列跑完：全部通过' : '批量队列结束（含跳过/未过）',
              content: d.reason || summary.value.status,
              duration: 10000,
            })
            emit('finished')
            void syncFromServer()
          }
        } else if (e.event === 'error') {
          streaming.value = false
          msg.error(d.message || '批量队列出错')
          emit('finished')
        }
      },
      abortCtrl.value.signal,
    )
  } catch (err: any) {
    if (!abortCtrl.value?.signal.aborted) {
      msg.error('批量队列中断：' + (err?.message || err))
    }
  } finally {
    streaming.value = false
    abortCtrl.value = null
    void syncFromServer()
  }
}

async function stopQueue() {
  const ep = currentEp.value || queue.value[0] || selected.value[0] || props.episodes[0] || ''
  try {
    await stopDramaPipeline(props.pid, ep)
    msg.info('已发送停止指令：当前步收尾后队列结束，不会开跑后续分集')
  } catch (e: any) {
    msg.error('停止失败：' + (e?.message || e))
  }
  // 若 3 秒后本地仍在流式，主动断开（服务端写 SSE 失败也会触发 stop）
  window.setTimeout(() => {
    if (streaming.value) abortCtrl.value?.abort()
  }, 3000)
}

let timer: number | null = null
onMounted(() => {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY()) || 'null')
    if (Array.isArray(raw) && raw.length) selected.value = raw.filter((x) => typeof x === 'string')
  } catch { /* ignore */ }
  void syncFromServer()
  timer = window.setInterval(() => {
    // 本地没开流时轮询服务端队列快照：刷新页面/别的窗口开跑都能恢复进度与结果
    if (!streaming.value) void syncFromServer()
  }, 4000)
})

watch(() => props.episodes, (eps) => {
  if (!selected.value.length && eps.length) selected.value = [...eps]
  else selected.value = selected.value.filter((e) => eps.includes(e))
}, { immediate: true })

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer)
  abortCtrl.value?.abort()
})

const displayItems = computed<BqItem[]>(() => {
  // 队列中尚未完成的集不放进结果表；结果表只显示已跑完/跳过的集
  return items.value
})
const pendingEps = computed(() => {
  const doneSet = new Set(displayItems.value.map((x) => x.ep))
  const q = queue.value.length ? queue.value : selected.value
  return q.filter((e) => !doneSet.has(e) && e !== currentEp.value)
})
</script>

<template>
  <section class="bq-card">
    <div class="bq-hd">
      <div>
        <b>勾选集数批量队列</b>
        <span class="bq-sub">按勾选顺序逐集跑必需阶段（已通过自动跳过）；单集卡住/失败自动跳过继续，跑完出汇总。绝不强开云端增强。</span>
      </div>
      <span class="bq-badge" :class="{ on: activeQueueRunning }">{{ activeQueueRunning ? '批量运行中' : '空闲' }}</span>
    </div>

    <div class="bq-ops">
      <label class="bq-chk"><input type="checkbox" :checked="allChecked" :disabled="activeQueueRunning || pipeBusy" @change="toggleAll" /> 全选</label>
      <button type="button" class="bq-link" :disabled="activeQueueRunning || pipeBusy" @click="selectUnpassed">只选未全过集</button>
      <span class="bq-sub">已选 {{ selected.length }} 集</span>
      <input v-model="instruction" class="bq-instr" placeholder="可选：本次批量额外指令（留空即可）" :disabled="activeQueueRunning" />
      <label class="bq-chk"><input v-model="includeOptional" type="checkbox" :disabled="activeQueueRunning" /> 含可选阶段</label>
    </div>

    <div class="bq-eps">
      <label v-for="ep in episodes" :key="ep" class="bq-ep" :class="{ on: selected.includes(ep) }">
        <input type="checkbox" :checked="selected.includes(ep)" :disabled="activeQueueRunning || pipeBusy" @change="(ev: Event) => toggleOneKeepOrder(ep, (ev.target as HTMLInputElement).checked)" />
        {{ ep }}
      </label>
    </div>

    <div class="bq-act">
      <n-button size="small" type="primary" :loading="pfBusy" :disabled="activeQueueRunning || pipeBusy || !selected.length || !llmConfigured" @click="startPreflight">
        体检并开跑批量队列
      </n-button>
      <n-button v-if="activeQueueRunning" size="small" type="error" @click="stopQueue">停止批量队列</n-button>
    </div>

    <!-- 进度与汇总 -->
    <div v-if="activeQueueRunning || queue.length || summary || displayItems.length" class="bq-live">
      <div v-if="activeQueueRunning" class="bq-cur">
        正在跑 <b>{{ currentEp || '…' }}</b>
        <template v-if="curStageName"> · 当前阶段：{{ curStageName }}（已输出 {{ streamChars }} 字）</template>
        <template v-if="serverQueue?.index"> · 队列第 {{ serverQueue.index }}/{{ serverQueue.total }} 集</template>
        <template v-if="pendingEps.length"> · 后面还有 {{ pendingEps.length }} 集</template>
      </div>
      <div v-if="summary" class="bq-sum" :class="summary.status === 'done' ? 'ok' : summary.status === 'stopped' ? 'warn' : 'warn'">
        <b>{{ summary.status === 'done' ? '✓ 批量队列完成' : summary.status === 'stopped' ? '■ 批量队列已停止' : '⚠ 批量队列跑完（有跳过/未过）' }}</b>
        <span>{{ summary.reason }}</span>
      </div>
      <div v-if="displayItems.length" class="bq-res">
        <button v-for="it in displayItems" :key="it.ep" type="button" class="bq-res-chip" :class="it.ok ? 'ok' : 'bad'" :title="it.reason || statusLabel(it.status)" @click="emit('open-episode', it.ep)">
          {{ it.ep }} · {{ statusLabel(it.status) }}
        </button>
      </div>
    </div>

    <!-- 体检确认弹层（内嵌展开，不抢全局 modal） -->
    <div v-if="pfOpen" class="bq-pf">
      <div class="bq-pf-hd">
        <b>批量开跑体检（{{ selected.length }} 集）</b>
        <button type="button" class="bq-link" @click="pfOpen = false">收起</button>
      </div>
      <template v-if="pfData">
        <p class="bq-sub">{{ pfData.summary_text }}</p>
        <p v-if="pfData.estimate.pass_rate_adjusted" class="bq-warn">已按该项目历史「门禁一次通过率」上调耗时与 token 预估。</p>
        <p v-if="pfData.quota?.message" class="bq-sub">网关额度：{{ pfData.quota.message }}</p>
        <ul v-if="pfData.blockers.length" class="bq-pf-list bad">
          <li v-for="(b, i) in pfData.blockers" :key="'b' + i">【拦】{{ b.message }}</li>
        </ul>
        <ul v-if="pfData.warnings.length" class="bq-pf-list warn">
          <li v-for="(w, i) in pfData.warnings.slice(0, 8)" :key="'w' + i">{{ w.message }}</li>
        </ul>
        <ul v-if="pfData.notices.length" class="bq-pf-list">
          <li v-for="(n, i) in pfData.notices.slice(0, 5)" :key="'n' + i">{{ n }}</li>
        </ul>
      </template>
      <p v-else class="bq-sub">体检接口暂不可用，可直接尝试开跑（依赖与并发锁仍由服务端把关）。</p>
      <div class="bq-act">
        <n-button size="small" type="primary" :disabled="activeQueueRunning" @click="confirmStart">
          {{ pfData?.blockers?.length ? '忽略拦项强制尝试（仍受门禁约束）' : '确认开跑批量队列' }}
        </n-button>
        <n-button size="small" quaternary @click="pfOpen = false">再改改勾选</n-button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.bq-card { border: 1px solid var(--wb-line, #e5e7eb); border-radius: 12px; padding: 12px 14px; background: var(--dr-surface, #fff); color: var(--wb-t1, #1f2328); margin-bottom: 12px; font-size: 12.5px; }
.bq-hd { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
.bq-hd b { font-size: 13.5px; }
.bq-sub { font-size: 11.5px; color: var(--wb-t3, #888); line-height: 1.6; margin-top: 3px; }
.bq-badge { font-size: 11px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--wb-line, #ddd); color: var(--wb-t3, #888); }
.bq-badge.on { color: var(--wb-accent, #4f6ef7); border-color: var(--wb-accent, #4f6ef7); }
.bq-ops { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 10px; }
.bq-chk { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; cursor: pointer; }
.bq-link { border: none; background: none; color: var(--wb-accent, #4f6ef7); font-size: 12px; cursor: pointer; padding: 0; }
.bq-link:disabled { opacity: 0.5; cursor: not-allowed; }
.bq-instr { flex: 1; min-width: 180px; border: 1px solid var(--wb-line, #ddd); border-radius: 6px; background: transparent; color: inherit; padding: 5px 8px; font-size: 12px; }
.bq-eps { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0; }
.bq-ep { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border: 1px solid var(--wb-line, #ddd); border-radius: 6px; font-size: 12px; cursor: pointer; }
.bq-ep.on { border-color: var(--wb-accent, #4f6ef7); background: var(--dr-sel-ring, rgba(79, 110, 247, 0.08)); }
.bq-act { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.bq-live { margin-top: 10px; border-top: 1px solid var(--wb-line-2, #eee); padding-top: 8px; display: flex; flex-direction: column; gap: 6px; }
.bq-cur { font-size: 12px; color: var(--wb-accent, #4f6ef7); }
.bq-sum { display: flex; flex-wrap: wrap; gap: 8px; font-size: 12px; padding: 6px 10px; border-radius: 8px; background: var(--dr-ok-bg, rgba(22, 128, 58, 0.08)); }
.bq-sum.warn { background: var(--dr-warn-bg, rgba(230, 160, 30, 0.1)); }
.bq-sum.ok { background: var(--dr-ok-bg, rgba(22, 128, 58, 0.08)); }
.bq-res { display: flex; flex-wrap: wrap; gap: 6px; }
.bq-res-chip { border: 1px solid currentColor; border-radius: 6px; background: transparent; padding: 2px 8px; font-size: 11.5px; cursor: pointer; }
.bq-res-chip.ok { color: var(--wb-ok, #16803a); }
.bq-res-chip.bad { color: #c42b1c; }
.bq-pf { margin-top: 10px; border: 1px dashed var(--wb-line, #ccc); border-radius: 10px; padding: 10px 12px; }
.bq-pf-hd { display: flex; justify-content: space-between; align-items: center; }
.bq-pf-list { margin: 4px 0; padding-left: 18px; font-size: 12px; }
.bq-pf-list.bad { color: #c42b1c; }
.bq-pf-list.warn { color: var(--wb-warn, #b76e00); }
.bq-warn { font-size: 11.5px; color: var(--wb-accent, #4f6ef7); margin: 4px 0; }
</style>
