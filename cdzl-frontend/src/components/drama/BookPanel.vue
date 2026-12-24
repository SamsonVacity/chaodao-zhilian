<script setup lang="ts">
/** 全书汇总与分集地图面板（原著 tab 顶部）。默认收成单行，展开后看每集区间与对应拆解进度。 */
import { computed, ref, watch } from 'vue'
import { createDiscreteApi } from 'naive-ui'
import {
  startSourceExtract,
  unlockEpisodeMap,
  updateEpisodeMapRange,
  type EpisodeMapItem,
  type EpisodeMapStatus,
} from '@/api/drama'

const { message: msg } = createDiscreteApi(['message'])

const PRODUCTS = [
  { file: 'story-units.md', label: '剧情单元' },
  { file: 'characters.md', label: '人物' },
  { file: 'world.md', label: '世界观' },
  { file: 'adaptation-value.md', label: '改编价值' },
]

const props = defineProps<{
  projectId?: string
  bookStatus: { status?: string; ready?: boolean; message?: string }
  tagText: string
  running: boolean
  live?: { phase_label?: string; done_chunks?: number; total_chunks?: number; progress?: number } | null
  busy: boolean
  outputs: Record<string, { exists?: boolean; chars?: number }>
  candidates: number
  sourceDone: number
  mapInfo: EpisodeMapStatus | null
}>()

const emit = defineEmits<{
  (e: 'stop'): void
  (e: 'run', overwrite: boolean): void
  (e: 'go-develop'): void
  (e: 'changed'): void
  (e: 'open-episode', episode: string): void
}>()

const expanded = ref(false)
watch(
  () => props.running,
  (v) => { if (v) expanded.value = true },
)

const okCount = computed(() => PRODUCTS.filter((p) => props.outputs[p.file]?.exists).length + (props.outputs['episode-candidates.jsonl']?.exists ? 1 : 0))
const hasWarn = computed(() =>
  (props.mapInfo?.problems?.length || 0) > 0 || (props.mapInfo?.warnings?.length || 0) > 0,
)
const mapItems = computed(() => props.mapInfo?.items || [])
const mapPartial = computed(() => {
  const m = props.mapInfo
  return Boolean(m?.present && m.valid && m.planned_count > 0 && m.episode_count < m.planned_count)
})
const mapSummary = computed(() => {
  const m = props.mapInfo
  if (!m?.present) return '分集地图未生成'
  if (mapPartial.value) return `滚动地图已规划 ${m.episode_count}/${m.planned_count} 集（区间有效，随补拆延展）`
  if (m.matches_plan) return `地图 ${m.episode_count} 集（区间有效，与计划一致）`
  if (m.episode_count === m.planned_count) return `地图 ${m.episode_count} 集（区间未通过校验）`
  return `地图 ${m.episode_count} 集（计划 ${m.planned_count} 集，区间未过校验）`
})
const mapTagText = computed(() => {
  const m = props.mapInfo
  if (!m?.present) return ''
  if (mapPartial.value) return `已规划 ${m.episode_count}/${m.planned_count} 集 · 滚动有效`
  if (m.matches_plan) return `${m.episode_count} 集 · 区间有效`
  return `${m.episode_count} 集 · 区间校验未过`
})
/** 已拆全区间（可以写剧本）的集，按 EP 顺序列出 */
const readyItems = computed(() =>
  mapItems.value.filter((it) => (it.total || 0) > 0 && !(it.missing || []).length),
)
const readyLabel = computed(() => {
  const m = props.mapInfo
  if (!m?.present) return ''
  const list = readyItems.value.map((it) => it.episode_id)
  const head = list.length
    ? `${list.slice(0, 8).join('、')}${list.length > 8 ? ` 等 ${list.length} 集` : ''}区间已拆全，可写剧本`
    : '已拆章节还没能完整覆盖任何一集的区间'
  const emptyCount = mapItems.value.filter((it) => it.start == null).length
  const tail = emptyCount ? `；另有 ${emptyCount} 集未填区间` : ''
  return `${head}${tail}`
})
const lockedCount = computed(() => mapItems.value.filter((it) => it.locked).length)
const impact = computed(() => {
  const im = props.mapInfo?.extract_impact
  if (!im || !(im.affected_episodes || []).length || !(im.done_count || 0)) return null
  return im
})
const candList = computed(() => props.mapInfo?.candidates_list || [])
const showCands = ref(false)
const productSummaryTitle = computed(() =>
  [
    ...PRODUCTS.map((p) => `${p.label}：${props.outputs[p.file]?.exists ? props.outputs[p.file].chars + ' 字' : '未生成'}`),
    `分集候选：${props.candidates} 条`,
  ].join('\n'),
)

// ---------- 改区间 / 解锁 / 补拆 ----------
const editingEp = ref('')
const rangeDraft = ref('')
const rangeBusy = ref(false)
const epExtractBusy = ref('')

function startEdit(it: EpisodeMapItem) {
  editingEp.value = it.episode_id
  rangeDraft.value = it.chapter_range || (it.start != null && it.end != null ? `第${it.start}-${it.end}章` : '')
}

async function saveRange(it: EpisodeMapItem) {
  if (!props.projectId || rangeBusy.value) return
  const draft = rangeDraft.value.trim()
  if (!draft) {
    msg.warning('请填写章节区间，例如 第1-5章')
    return
  }
  if (it.locked && !window.confirm(
    `${it.episode_id} 的大纲或剧本已过门禁，区间已锁定。\n\n改成「${draft}」后，该集已产出的大纲/剧本会自动标记为「需重跑」。确认修改？`,
  )) return
  rangeBusy.value = true
  try {
    await updateEpisodeMapRange(props.projectId, {
      episode_id: it.episode_id,
      chapter_range: draft,
      unlock: !!it.locked,
    })
    editingEp.value = ''
    msg.success(`${it.episode_id} 区间已更新${it.locked || it.gate_locked ? '，相关旧稿已标记需重跑并重新锁定区间' : ''}`)
    emit('changed')
  } catch (e: any) {
    msg.error(e?.response?.data?.message || e?.response?.data?.error || e?.message || '修改区间失败')
  } finally {
    rangeBusy.value = false
  }
}

async function unlockOne(ep: string) {
  if (!props.projectId || rangeBusy.value) return
  rangeBusy.value = true
  try {
    await unlockEpisodeMap(props.projectId, { episode_id: ep })
    msg.success(`已解锁 ${ep}：之后重跑「故事开发」可以重新切分它的区间`)
    emit('changed')
  } catch (e: any) {
    msg.error(e?.response?.data?.message || e?.message || '解锁失败')
  } finally {
    rangeBusy.value = false
  }
}

async function unlockAll() {
  if (!props.projectId || rangeBusy.value) return
  if (!window.confirm('解锁全部已锁定区间后，重跑「故事开发」会重新规划这些集的章节区间。确认解锁？')) return
  rangeBusy.value = true
  try {
    await unlockEpisodeMap(props.projectId, { all: true })
    msg.success('已解锁全部已过门禁集区间')
    emit('changed')
  } catch (e: any) {
    msg.error(e?.response?.data?.message || e?.message || '解锁失败')
  } finally {
    rangeBusy.value = false
  }
}

async function extractRange(it: EpisodeMapItem) {
  if (!props.projectId || it.start == null || it.end == null || epExtractBusy.value) return
  epExtractBusy.value = it.episode_id
  try {
    await startSourceExtract(props.projectId, { from: it.start, to: it.end })
    msg.success(`${it.episode_id} 所需区间（第 ${it.start}–${it.end} 章）已开始后台拆解，已拆的章自动跳过`)
    emit('changed')
  } catch (e: any) {
    const text = e?.response?.data?.message || e?.response?.data?.error || e?.message || ''
    if (e?.response?.status === 409 && /没有需要拆解/.test(text)) msg.info(text)
    else msg.error(text || '发起拆解失败')
  } finally {
    epExtractBusy.value = ''
  }
}
</script>

<template>
  <section class="wb-book" :class="{ compact: !expanded }" aria-label="全书汇总与分集地图">
    <div class="wb-book-bar">
      <div class="wb-book-hd">
        <b>全书汇总</b>
        <span class="wb-book-tag" :class="bookStatus.status">{{ tagText }}</span>
        <span v-if="running && live" class="wb-book-prog">
          {{ live.phase_label || '处理中' }} · {{ live.done_chunks }}/{{ live.total_chunks }}
          <template v-if="live.progress"> · {{ Math.round(live.progress * 100) }}%</template>
        </span>
        <template v-else>
          <span class="wb-book-muted" :title="productSummaryTitle">产物 {{ okCount }}/5 · 候选 {{ candidates }}</span>
          <span class="wb-book-sep">·</span>
          <span
            class="wb-book-muted"
            :class="{ warn: hasWarn || (mapInfo?.present && !mapInfo.matches_plan) }"
            :title="mapPartial ? '滚动规划：当前只给已拆原文能支撑的集划定了区间；补拆更多章节后重跑「故事开发」即可向后延展' : undefined"
          >{{ mapSummary }}</span>
          <span v-if="mapInfo?.present && mapItems.length" class="wb-book-muted" :title="readyLabel">
            · 可写剧本 {{ readyItems.length }}/{{ mapItems.length }} 集
          </span>
        </template>
      </div>
      <div class="wb-book-act">
        <button v-if="running" type="button" class="wb-book-btn stop" :disabled="busy" @click="emit('stop')">停止汇总</button>
        <button
          v-else
          type="button"
          class="wb-book-btn go"
          :disabled="busy || sourceDone <= 0"
          :title="sourceDone <= 0 ? '先在下面的章节目录里拆解至少几章' : '按已拆章节生成 / 补齐汇总；已完成的段自动复用，可断点续跑'"
          @click="emit('run', false)"
        >{{ bookStatus.ready ? '补齐 / 更新汇总' : '生成全书汇总' }}</button>
        <button type="button" class="wb-book-btn" @click="expanded = !expanded">
          {{ expanded ? '收起 ▴' : '详情 ▾' }}
        </button>
      </div>
    </div>

    <template v-if="expanded">
      <div class="wb-book-hint">
        链路：逐章拆解 →（可选：全书汇总切分集候选）→「故事开发」滚动定分集地图（拆到哪就先规划到哪，随补拆向后延展，已锁区间不动）→ 按本集区间喂提取写大纲和剧本。
        写哪一集大纲/剧本前，它的 chapter_range 区间内的章必须先拆全。
      </div>
      <div class="wb-book-row2">
        <span
          v-for="p in PRODUCTS"
          :key="p.file"
          class="wb-book-chip"
          :class="{ ok: outputs[p.file]?.exists }"
        >
          {{ p.label }}
          <template v-if="outputs[p.file]?.exists"> {{ outputs[p.file].chars }} 字</template>
          <template v-else> 未生成</template>
        </span>
        <span class="wb-book-chip" :class="{ ok: outputs['episode-candidates.jsonl']?.exists }">
          分集候选 {{ candidates }} 条
        </span>
      </div>
      <div v-if="bookStatus.message" class="wb-book-msg" :class="bookStatus.status">
        {{ bookStatus.message }}
      </div>
      <div class="wb-book-row map">
        <div class="wb-book-hd">
          <b>分集地图（集 ↔ 原著区间）</b>
          <template v-if="mapInfo?.present">
            <span class="wb-book-tag" :class="mapInfo.matches_plan ? 'done' : 'error'">
              {{ mapTagText }}
            </span>
            <span class="wb-book-muted">{{ mapInfo.covered }} · 更新于 {{ mapInfo.updated_at }}</span>
          </template>
          <span v-else class="wb-book-muted">还没生成：跑「故事开发」时会在分集大纲末尾输出地图区块并落盘</span>
        </div>
        <div class="wb-book-act">
          <button
            v-if="bookStatus.ready"
            type="button"
            class="wb-book-btn"
            :disabled="busy || running"
            title="忽略已缓存的分段局部摘要，重新汇总全部已拆章节"
            @click="emit('run', true)"
          >全部重算</button>
          <button v-if="lockedCount > 0" type="button" class="wb-book-btn" :disabled="rangeBusy" title="解锁后重跑故事开发可重新切分已过门禁集的区间" @click="unlockAll">
            全部解锁（{{ lockedCount }}）
          </button>
          <button type="button" class="wb-book-btn go" @click="emit('go-develop')">
            {{ mapInfo?.present && !mapInfo.valid ? '去「故事开发」修区间' : '去「故事开发」' }}
          </button>
        </div>
      </div>
      <div v-if="mapInfo?.present && ((mapInfo.problems || []).length || (mapInfo.warnings || []).length)" class="wb-book-msg">
        <span v-for="(t, i) in (mapInfo.problems || []).slice(0, 3)" :key="'p' + i" class="bad">阻断：{{ t }}</span>
        <span v-for="(t, i) in (mapInfo.warnings || []).slice(0, 2)" :key="'w' + i" class="warn">提示：{{ t }}</span>
      </div>

      <template v-if="mapItems.length">
        <div class="wb-map-ready">{{ readyLabel }}</div>
        <div class="wb-map-table" role="table" aria-label="分集区间表">
          <div class="wb-map-tr wb-map-th" role="row">
            <span>剧集</span>
            <span>原著区间 chapter_range</span>
            <span>区间拆解</span>
            <span>门禁 / 锁定</span>
            <span>操作</span>
          </div>
          <div v-for="it in mapItems" :key="it.episode_id" class="wb-map-tr" role="row">
            <span class="wb-map-ep">
              <a class="wb-map-link" title="切到这一集" @click="emit('open-episode', it.episode_id)">{{ it.episode_id }}</a>
              <small :title="it.title">{{ it.title || '—' }}</small>
            </span>
            <span class="wb-map-cr">
              <template v-if="editingEp === it.episode_id">
                <input v-model="rangeDraft" class="wb-map-input" placeholder="如 第1-5章" @keyup.enter="saveRange(it)" />
                <button type="button" class="wb-book-btn go" :disabled="rangeBusy" @click="saveRange(it)">存</button>
                <button type="button" class="wb-book-btn" @click="editingEp = ''">取消</button>
              </template>
              <template v-else>
                <b :class="{ warn: it.start == null }">{{ it.chapter_range || '未填写' }}</b>
                <button type="button" class="wb-book-btn sm" title="手动改本集原著区间（已锁定集需确认解锁）" @click="startEdit(it)">改</button>
              </template>
            </span>
            <span class="wb-map-prog">
              <template v-if="it.start != null && (it.total || 0) > 0">
                <span :class="(it.missing || []).length ? 'warn' : 'ok'">{{ it.done || 0 }}/{{ it.total }} 章</span>
                <small v-if="(it.missing || []).length" :title="'未拆：ch-' + (it.missing || []).join('、ch-')">
                  缺 {{ (it.missing || []).length }} 章
                </small>
              </template>
              <span v-else class="wb-book-muted">—</span>
            </span>
            <span class="wb-map-lock">
              <span v-if="it.write_passed" class="wb-book-chip ok">剧本已过</span>
              <span v-else-if="it.develop_passed" class="wb-book-chip ok">大纲已过</span>
              <span v-if="it.locked" class="wb-book-tag running" title="已过门禁，重跑故事开发时系统强制保留本集区间">已锁</span>
              <span v-else-if="it.gate_locked" class="wb-book-tag stopped" title="已临时解锁，重跑故事开发可改本集区间">已解锁</span>
              <span v-else class="wb-book-muted">未锁</span>
            </span>
            <span class="wb-map-ops">
              <button
                v-if="(it.missing || []).length && it.start != null"
                type="button"
                class="wb-book-btn go"
                :disabled="!!epExtractBusy"
                :title="`拆解第 ${it.start}–${it.end} 章里还没拆的章（写本集剧本前必须拆全）`"
                @click="extractRange(it)"
              >{{ epExtractBusy === it.episode_id ? '提交中' : '补拆' }}</button>
              <button v-if="it.locked" type="button" class="wb-book-btn" :disabled="rangeBusy" @click="unlockOne(it.episode_id)">解锁</button>
            </span>
          </div>
        </div>
      </template>

      <div v-if="impact" class="wb-book-msg warn">
        最近一轮拆解处理了 {{ impact.done_count }} 章，涉及 {{ (impact.affected_episodes || []).join('、') }} 的区间；若这些集已有大纲或剧本，请对照新拆解复核。
      </div>

      <div v-if="candList.length" class="wb-cand-box">
        <button type="button" class="wb-book-btn" @click="showCands = !showCands">
          {{ showCands ? '收起' : '展开' }}全书汇总切出的分集候选（{{ candList.length }} 条参考区间）
        </button>
        <div v-if="showCands" class="wb-cand-list">
          <div v-for="(c, i) in candList" :key="c.candidate_id || i" class="wb-cand-row">
            <b>{{ c.candidate_id || `CAND-${i + 1}` }}</b>
            <span class="wb-cand-rng">{{ c.chapter_range }}</span>
            <span class="wb-cand-jdg">{{ c.screen_judgement }}</span>
            <span v-if="c.promise_paid" class="wb-cand-txt" :title="c.promise_paid">兑现：{{ c.promise_paid }}</span>
            <span v-if="c.exit_pressure" class="wb-cand-txt" :title="c.exit_pressure">悬念：{{ c.exit_pressure }}</span>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.wb-book {
  flex: none;
  margin: 8px 12px 8px;
  padding: 6px 10px;
  border: 1px solid var(--wb-line);
  border-radius: 8px;
  background: var(--dr-surface);
  font-size: 12px;
  line-height: 1.45;
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--wb-t2);
  max-height: 48vh;
  overflow-y: auto;
}
.wb-book.compact { overflow: visible; max-height: none; }
.wb-book-bar, .wb-book-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.wb-book-hd { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1; min-width: 0; }
.wb-book-hd b { color: var(--wb-t1); font-size: 12px; font-weight: 600; }
.wb-book-tag { padding: 1px 6px; border-radius: 4px; border: 1px solid color-mix(in srgb, currentColor 40%, transparent); color: var(--wb-t3); font-size: 10.5px; white-space: nowrap; }
.wb-book-tag.running { color: var(--wb-accent); }
.wb-book-tag.done { color: var(--wb-ok); }
.wb-book-tag.error { color: var(--wb-warn); }
.wb-book-tag.stopped, .wb-book-tag.interrupted { color: var(--wb-warn); }
.wb-book-prog { color: var(--wb-accent); font-variant-numeric: tabular-nums; font-size: 11.5px; }
.wb-book-muted { color: var(--wb-t3); font-size: 11.5px; min-width: 0; }
.wb-book-muted.warn { color: var(--wb-warn); }
.wb-book-sep { color: var(--wb-t3); font-size: 11px; }
.wb-book-hint { color: var(--wb-t3); font-size: 11px; }
.wb-book-act { display: flex; align-items: center; gap: 6px; flex: none; }
.wb-book-btn { border: 1px solid var(--wb-line); background: transparent; color: var(--wb-t2); border-radius: 6px; padding: 2px 8px; font-size: 11.5px; cursor: pointer; white-space: nowrap; }
.wb-book-btn.sm { padding: 0 5px; font-size: 10.5px; }
.wb-book-btn:hover:not(:disabled) { background: var(--wb-line-2); color: var(--wb-t1); }
.wb-book-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.wb-book-btn.go { color: var(--wb-accent); border-color: currentColor; }
.wb-book-btn.stop { color: var(--wb-warn); border-color: currentColor; }
.wb-book-row2 { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.wb-book-chip { padding: 1px 7px; border-radius: 4px; border: 1px solid var(--wb-line); color: var(--wb-t3); font-size: 11px; white-space: nowrap; }
.wb-book-chip.ok { color: var(--wb-ok); border-color: color-mix(in srgb, var(--wb-ok) 40%, transparent); }
.wb-book-msg { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--wb-t2); font-size: 11.5px; }
.wb-book-msg.warn { color: var(--wb-warn); }
.wb-book-msg .bad { color: var(--wb-warn); }
.wb-book-msg .warn { color: var(--wb-t3); }

.wb-map-ready { font-size: 11.5px; color: var(--wb-accent); }
.wb-map-table { display: flex; flex-direction: column; border: 0.5px solid var(--wb-line); border-radius: 6px; overflow: hidden; }
.wb-map-tr {
  display: grid;
  grid-template-columns: minmax(130px, 1.2fr) minmax(170px, 1.6fr) minmax(110px, 1fr) minmax(120px, 1.1fr) minmax(110px, 0.9fr);
  gap: 8px;
  align-items: center;
  padding: 4px 8px;
  font-size: 11.5px;
  border-top: 0.5px solid var(--wb-line);
}
.wb-map-tr:first-child { border-top: 0; }
.wb-map-th { background: var(--wb-line-2); color: var(--wb-t3); font-size: 11px; }
.wb-map-ep { display: flex; align-items: center; gap: 6px; min-width: 0; }
.wb-map-ep small { color: var(--wb-t3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-map-link { color: var(--wb-accent); cursor: pointer; font-weight: 600; white-space: nowrap; }
.wb-map-cr { display: flex; align-items: center; gap: 6px; min-width: 0; flex-wrap: wrap; }
.wb-map-cr b { font-weight: 500; color: var(--wb-t1); }
.wb-map-cr b.warn { color: var(--wb-warn); font-weight: 500; }
.wb-map-input { width: 110px; border: 0.5px solid var(--wb-line); border-radius: 4px; padding: 1px 5px; background: transparent; color: var(--wb-t1); font-size: 11.5px; }
.wb-map-prog { display: flex; flex-direction: column; line-height: 1.25; }
.wb-map-prog .ok { color: var(--wb-ok); }
.wb-map-prog .warn, .wb-map-prog small { color: var(--wb-warn); font-size: 10.5px; }
.wb-map-lock { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.wb-map-ops { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }

.wb-cand-box { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
.wb-cand-list { width: 100%; max-height: 180px; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
.wb-cand-row { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 11px; padding: 2px 6px; border-radius: 4px; background: var(--wb-line-2); }
.wb-cand-rng { color: var(--wb-accent); }
.wb-cand-jdg { color: var(--wb-ok); }
.wb-cand-txt { color: var(--wb-t3); }
</style>
