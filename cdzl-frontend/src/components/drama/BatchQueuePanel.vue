<script setup lang="ts">
/**
 * 勾选集数批量队列：
 *  - 任意勾选 EP001–EPxxx 排队跑（auto 必需阶段，跳过已通过）
 *  - 单集卡住/失败自动跳过继续下一集，最终汇总成功/失败清单
 *  - 绝不强开云端 use_cloud（是否走云端升级仍由用户自己的 cloud_mode 决定）
 *  - 可停止（走 pipeline/stop，置位 _series 停止事件）；刷新页面后自动从 pipeline 快照恢复队列状态
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { NButton, NDrawer, NDrawerContent, createDiscreteApi } from 'naive-ui'
import { useDramaTheme } from '@/composables/useDramaTheme'
import {
  getDramaDeliveryReport,
  getDramaPipeline,
  preflightDrama,
  runDramaPipeline,
  stopDramaPipeline,
  type DramaPreflightResult,
  type DramaSseEvent,
} from '@/api/drama'

const { message: msg } = createDiscreteApi(['message'])
const { notification } = createDiscreteApi(['notification'])
const { theme } = useDramaTheme()

interface BqItem { ep: string; status: string; ok: boolean; reason: string; ran?: string[]; passed?: number }

const props = defineProps<{
  show?: boolean
  pid: string
  episodes: string[]
  pipeBusy?: boolean
  llmConfigured?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
  (e: 'started'): void
  (e: 'finished'): void
  (e: 'open-episode', ep: string): void
  (e: 'state-change', s: { running: boolean; currentEp: string; doneCount: number; totalCount: number }): void
  /** 把批量队列自己的 SSE 事件同步透传给工作台主视图，让流水线正文区也能实时吐字（关闭抽屉也不断流） */
  (e: 'pipeline-event', ev: DramaSseEvent): void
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
        emit('pipeline-event', e)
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
    emit('pipeline-event', { event: 'local_stream_end', data: {} } as DramaSseEvent)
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

watch(
  () => [activeQueueRunning.value, currentEp.value, queue.value.length, displayItems.value.length],
  () => {
    emit('state-change', {
      running: activeQueueRunning.value,
      currentEp: currentEp.value,
      doneCount: displayItems.value.length,
      totalCount: queue.value.length || selected.value.length,
    })
  },
  { immediate: true },
)
</script>

<template>
  <n-drawer :show="show" :width="680" placement="right" @update:show="(v: boolean) => emit('update:show', v)">
    <n-drawer-content title="多集批量队列" closable body-content-style="padding: 14px 18px 24px;">
      <div class="drama-root bq-drawer" :data-drama-theme="theme">
        <div class="bq-topline">
          <span class="bq-badge" :class="{ on: activeQueueRunning }">{{ activeQueueRunning ? '批量运行中' : '空闲' }}</span>
          <span class="bq-sub">按勾选顺序逐集跑必需阶段（已通过自动跳过）；单集卡住/失败自动跳过继续下一集，跑完出汇总。绝不强开云端增强。</span>
        </div>

        <!-- 1. 选集 -->
        <div class="bq-sec">
          <div class="bq-sec-hd">
            <b>选择要排队的分集</b>
            <div class="bq-sec-ops">
              <button type="button" class="bq-link" :disabled="activeQueueRunning || pipeBusy" @click="toggleAll">{{ allChecked ? '清空全选' : '全选' }}</button>
              <button type="button" class="bq-link" :disabled="activeQueueRunning || pipeBusy" @click="selectUnpassed">只选未全过集</button>
              <span class="bq-cnt">已选 <b>{{ selected.length }}</b> / {{ episodes.length }} 集</span>
            </div>
          </div>
          <div class="bq-eps">
            <label v-for="ep in episodes" :key="ep" class="bq-ep" :class="{ on: selected.includes(ep) }">
              <input type="checkbox" :checked="selected.includes(ep)" :disabled="activeQueueRunning || pipeBusy" @change="(ev: Event) => toggleOneKeepOrder(ep, (ev.target as HTMLInputElement).checked)" />
              {{ ep }}
            </label>
          </div>
        </div>

        <!-- 2. 运行设置 -->
        <div class="bq-sec">
          <div class="bq-sec-hd"><b>本次批量设置</b></div>
          <input v-model="instruction" class="bq-instr" placeholder="可选：本次批量的额外指令（只作用于批量队列，留空即可）" :disabled="activeQueueRunning" />
          <div class="bq-runrow">
            <label class="bq-chk" title="勾选后连可选阶段（如对标拆解）一起跑">
              <input v-model="includeOptional" type="checkbox" :disabled="activeQueueRunning" /> 含可选阶段
            </label>
            <div class="bq-act">
              <n-button size="small" type="primary" :loading="pfBusy" :disabled="activeQueueRunning || pipeBusy || !selected.length || !llmConfigured" @click="startPreflight">
                体检并开跑批量队列
              </n-button>
              <n-button v-if="activeQueueRunning" size="small" type="error" @click="stopQueue">停止批量队列</n-button>
            </div>
          </div>
          <p v-if="pipeBusy" class="bq-sub">当前有单步/本集任务在跑，等它结束或先停止后再开批量队列。</p>
        </div>

        <!-- 体检确认（内嵌展开） -->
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
          <div class="bq-act bq-pf-act">
            <n-button size="small" type="primary" :disabled="activeQueueRunning" @click="confirmStart">
              {{ pfData?.blockers?.length ? '忽略拦项强制尝试（仍受门禁约束）' : '确认开跑批量队列' }}
            </n-button>
            <n-button size="small" quaternary @click="pfOpen = false">再改改勾选</n-button>
          </div>
        </div>

        <!-- 3. 进度与汇总 -->
        <div v-if="activeQueueRunning || queue.length || summary || displayItems.length" class="bq-sec bq-live">
          <div class="bq-sec-hd"><b>进度与结果汇总</b></div>
          <div v-if="activeQueueRunning" class="bq-cur">
            正在跑 <b>{{ currentEp || '…' }}</b>
            <template v-if="curStageName"> · {{ curStageName }}（已输出 {{ streamChars }} 字）</template>
            <template v-if="serverQueue?.index"> · 队列第 {{ serverQueue.index }}/{{ serverQueue.total }} 集</template>
            <template v-if="pendingEps.length"> · 后面还有 {{ pendingEps.length }} 集</template>
          </div>
          <div v-if="summary" class="bq-sum" :class="summary.status === 'done' ? 'ok' : 'warn'">
            <b>{{ summary.status === 'done' ? '✓ 批量队列完成' : summary.status === 'stopped' ? '■ 批量队列已停止' : '⚠ 批量队列跑完（有跳过/未过）' }}</b>
            <span>{{ summary.reason }}</span>
          </div>
          <div v-if="pendingEps.length && activeQueueRunning" class="bq-pending">待跑：{{ pendingEps.join('、') }}</div>
          <div v-if="displayItems.length" class="bq-res">
            <button v-for="it in displayItems" :key="it.ep" type="button" class="bq-res-chip" :class="it.ok ? 'ok' : 'bad'" :title="it.reason || statusLabel(it.status)" @click="emit('open-episode', it.ep); emit('update:show', false)">
              {{ it.ep }} · {{ statusLabel(it.status) }}
            </button>
          </div>
        </div>
      </div>
    </n-drawer-content>
  </n-drawer>
</template>

<style scoped>
.bq-drawer {
  /* 抽屉 teleport 到 body 后脱离 .wb 作用域，把 --wb-* 映射回全局 --dr-* 令牌 */
  --wb-t1: var(--dr-text-1);
  --wb-t2: var(--dr-text-2);
  --wb-t3: var(--dr-text-3);
  --wb-line: var(--dr-line);
  --wb-line-2: var(--dr-line-2);
  --wb-accent: var(--dr-accent);
  --wb-ok: var(--dr-ok);
  --wb-warn: var(--dr-warn);
  --wb-bad: var(--dr-bad-text);
  color: var(--dr-text-1);
  font-size: 12.5px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.bq-topline { display: flex; align-items: flex-start; gap: 8px; background: var(--dr-surface-2); border: 1px solid var(--dr-line-2); border-radius: 8px; padding: 8px 10px; }
.bq-sub { font-size: 11.5px; color: var(--wb-t3); line-height: 1.55; margin: 0; }
.bq-badge { flex: none; font-size: 11px; padding: 1px 7px; border-radius: 4px; border: 1px solid var(--wb-line); color: var(--wb-t3); }
.bq-badge.on { color: var(--wb-accent); border-color: color-mix(in srgb, var(--wb-accent) 45%, transparent); background: var(--dr-accent-soft); }
.bq-sec { border: 1px solid var(--wb-line); border-radius: 10px; padding: 12px 14px; background: var(--dr-surface); }
.bq-sec-hd { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; font-size: 13px; }
.bq-sec-hd b, .bq-pf-hd b { color: var(--wb-t1); font-weight: 600; }
.bq-sec-ops { display: flex; align-items: center; gap: 12px; }
.bq-cnt { font-size: 11.5px; color: var(--wb-t3); font-variant-numeric: tabular-nums; }
.bq-cnt b { color: var(--wb-t1); }
.bq-chk { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; cursor: pointer; color: var(--wb-t2); }
.bq-link { border: none; background: none; color: var(--wb-accent); font-size: 12px; cursor: pointer; padding: 0; }
.bq-link:hover:not(:disabled) { text-decoration: underline; text-underline-offset: 2px; }
.bq-link:disabled { opacity: 0.5; cursor: not-allowed; }
.bq-instr { width: 100%; box-sizing: border-box; border: 1px solid var(--wb-line); border-radius: 8px; background: var(--dr-bg); color: inherit; padding: 7px 10px; font-size: 12px; margin-bottom: 10px; }
.bq-instr:focus { outline: none; border-color: var(--wb-accent); }
.bq-eps { display: flex; flex-wrap: wrap; gap: 6px; max-height: 240px; overflow-y: auto; }
.bq-ep { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border: 1px solid var(--wb-line); border-radius: 6px; font-size: 12px; cursor: pointer; font-variant-numeric: tabular-nums; color: var(--wb-t2); transition: border-color 0.15s, background 0.15s, color 0.15s; }
.bq-ep:hover { border-color: var(--dr-line-hover); color: var(--wb-t1); }
.bq-ep input { accent-color: var(--wb-accent); margin: 0; }
.bq-ep.on { border-color: color-mix(in srgb, var(--wb-accent) 55%, transparent); background: var(--dr-accent-soft); color: var(--wb-t1); }
.bq-runrow { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
.bq-act { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.bq-cur { font-size: 12px; color: var(--wb-accent); margin-bottom: 6px; }
.bq-sum { display: flex; flex-wrap: wrap; gap: 8px; font-size: 12px; padding: 8px 10px; border-radius: 8px; margin-bottom: 8px; line-height: 1.55; border: 1px solid transparent; }
.bq-sum.warn { background: var(--dr-warn-bg); border-color: var(--dr-warn-bd); }
.bq-sum.ok { background: var(--dr-ok-bg); border-color: var(--dr-ok-bd); }
.bq-pending { font-size: 11.5px; color: var(--wb-t3); margin-bottom: 8px; }
.bq-res { display: flex; flex-wrap: wrap; gap: 6px; }
.bq-res-chip { border: 1px solid currentColor; border-radius: 6px; background: transparent; padding: 3px 9px; font-size: 11.5px; cursor: pointer; }
.bq-res-chip.ok { color: var(--wb-ok); }
.bq-res-chip.bad { color: var(--wb-bad); }
.bq-pf { border: 1px dashed var(--wb-line-hover); border-radius: 10px; padding: 12px 14px; background: var(--dr-surface-2); }
.bq-pf-hd { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; font-size: 13px; }
.bq-pf-list { margin: 6px 0; padding-left: 18px; font-size: 12px; line-height: 1.6; max-height: 180px; overflow-y: auto; }
.bq-pf-list.bad { color: var(--wb-bad); }
.bq-pf-list.warn { color: var(--wb-warn); }
.bq-pf-act { margin-top: 8px; }
.bq-warn { font-size: 11.5px; color: var(--wb-accent); margin: 4px 0; }
</style>
