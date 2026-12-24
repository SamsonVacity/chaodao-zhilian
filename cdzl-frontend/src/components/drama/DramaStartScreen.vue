<script setup lang="ts">
/**
 * 开工台：项目级首页（三屏之一）。
 * 展示跨集进度汇总、全季缺漏一览、下一步直达；明细点击再进流水线或交付台。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { NButton } from 'naive-ui'
import { getDramaDeliveryReport, type DramaDeliveryEp, type DramaDeliveryReport } from '@/api/drama'

const props = defineProps<{ pid: string; refreshToken?: number }>()

const emit = defineEmits<{
  (e: 'open-episode', ep: string, stageId?: string): void
  (e: 'go-screen', screen: 'pipeline' | 'delivery'): void
  (e: 'go-source'): void
}>()

const data = ref<DramaDeliveryReport | null>(null)
const busy = ref(false)
const err = ref('')
/**
 * 首屏唯一主行动：第一个还有「下一步」的分集。
 * 原来这里 primary 挂的是「去交付台」——项目 0/10 阶段时用户该去的是**流水线**，
 * 不是交付台；下一步信息散在左栏、表格、缺漏三处，要用户自己拼（摸排 P1-10）。
 */
const nextUp = computed(() => {
  const eps = (data.value?.episodes || []) as Array<{ ep: string; next_stage?: { id?: string; name?: string } | null }>
  return eps.find((e) => e.next_stage) || null
})

async function load() {
  if (!props.pid || busy.value) return
  busy.value = true
  err.value = ''
  try {
    data.value = await getDramaDeliveryReport(props.pid)
  } catch (e: any) {
    err.value = e?.response?.data?.message || e?.message || '开工台汇总加载失败'
  } finally {
    busy.value = false
  }
}

onMounted(load)
watch(() => props.pid, () => { data.value = null; void load() })
watch(() => props.refreshToken, () => { void load() })

const requiredStages = computed(() => {
  const d = data.value
  if (!d) return [] as { id: string; name: string }[]
  const req = new Set(d.required_stage_ids || [])
  const found = (d.stage_defs || []).filter((s) => req.has(s.id)).map((s) => s.id)
  return d.required_stage_ids.map((id) => ({
    id,
    name: (d.stage_defs.find((s) => s.id === id)?.name || id).replace('分集', ''),
    short: id,
  }))
})

const stateLabel = (st?: string) =>
  ({ passed: '通过', stale: '需重跑', draft: '草稿', locked: '锁住', ready: '可跑', running: '运行中' } as Record<string, string>)[st || ''] || st || '未动'

const gaps = computed<DramaDeliveryEp[]>(() =>
  (data.value?.episodes || []).filter((e) => !e.all_required_passed || e.unbound_count > 0 || e.music_missing_kinds.length || e.contract_blockers > 0),
)

function nextLabel(e: DramaDeliveryEp) {
  if (e.next_stage?.name) return `${e.next_stage.name} ›`
  return e.all_required_passed ? '已全过' : '查看进度'
}

function cellCls(st?: string) {
  return st || 'empty'
}
</script>

<template>
  <div class="st-screen">
    <div class="st-hd">
      <div>
        <h3>开工台 · 项目总览</h3>
        <p>跨集进度与全季缺漏一览；点任意一集的「下一步」直接落到对应集和阶段开跑。</p>
      </div>
      <div class="st-hd-act">
        <!--
          首屏只有一个主行动：有下一步就「继续」，全部做完才退回交付台。
          主按钮原来固定是「去交付台」，0/10 阶段时点它只会扑空。
        -->
        <n-button
          v-if="nextUp"
          size="small"
          type="primary"
          :title="`落到 ${nextUp.ep} 的「${nextUp.next_stage?.name || '下一步'}」并进流水线开跑`"
          @click="emit('open-episode', nextUp.ep, nextUp.next_stage?.id)"
        >▶ 继续：{{ nextUp.next_stage?.name || '下一步' }}（{{ nextUp.ep }}）</n-button>
        <n-button v-else size="small" type="primary" @click="emit('go-screen', 'delivery')">去交付台 →</n-button>
        <n-button size="small" secondary @click="emit('go-source')">去原著拆解</n-button>
        <n-button size="small" quaternary :loading="busy" @click="load">刷新汇总</n-button>
      </div>
    </div>

    <div v-if="err" class="st-err">{{ err }}</div>
    <div v-else-if="!data" class="st-empty">正在汇总各集门禁与缺漏…</div>
    <template v-else>
      <div class="st-stats">
        <div class="st-stat"><span>全季必需阶段全过</span><b>{{ data.totals.all_required_passed_episodes }}/{{ data.totals.episodes }} 集</b></div>
        <div class="st-stat"><span>已导出交付包</span><b>{{ data.totals.exported_episodes }}/{{ data.totals.episodes }} 集</b></div>
        <div class="st-stat"><span>已确认图片</span><b>{{ data.totals.saved_images }} 张</b></div>
        <!-- 分母为0 时不报百分比：一张图都没有时显示100% 是假阳性，会让人以为绑定已就绪 -->
        <div class="st-stat"><span>首帧绑定覆盖率</span><b>{{ data.totals.saved_images ? Math.round((data.totals.first_frame_coverage || 0) * 100) + '%' : '—' }}</b></div>
        <div class="st-stat"><span>未绑定条目</span><b>{{ data.totals.unbound_items }}</b></div>
        <div class="st-stat"><span>MUSIC 缺类集数</span><b>{{ data.totals.music_incomplete_episodes }}</b></div>
        <div class="st-stat"><span>契约必须改（B）</span><b>{{ data.totals.contract_blockers }}</b></div>
      </div>

      <div class="st-block">
        <div class="st-b-hd">
          <b>下一步直达（按分集）</b>
          <span>点右侧阶段名直达该集；阶段格只作状态投影，判定以门禁为准</span>
        </div>
        <div class="st-scroll">
          <table class="st-tbl">
            <thead>
              <tr>
                <th>分集</th>
                <th v-for="s in requiredStages" :key="s.id" :title="s.name">{{ s.name.slice(0, 2) }}</th>
                <th>未绑图</th>
                <th>MUSIC 缺类</th>
                <th>契约 B/W</th>
                <th>下一步</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="e in data.episodes" :key="e.ep" :class="{ done: e.all_required_passed }">
                <td class="st-ep">
                  <a href="javascript:void(0)" @click="emit('open-episode', e.ep)">{{ e.ep }}</a>
                  <span v-if="e.stale_ids.length" class="st-stale-tag" :title="`上游改动建议重跑：${(e.stale_names || []).join('、')}`">需重跑{{ e.stale_ids.length }}</span>
                </td>
                <td v-for="s in requiredStages" :key="s.id">
                  <span class="st-cell" :class="cellCls(e.stage_states[s.id])" :title="`${e.ep} · ${s.name}：${stateLabel(e.stage_states[s.id])}`">{{ e.stage_states[s.id] === 'passed' ? '✓' : '' }}</span>
                </td>
                <td :title="e.unbound_keys.slice(0, 10).join('、')">{{ e.unbound_count || '—' }}</td>
                <td class="st-dim">{{ e.music_missing_kinds.length ? e.music_missing_kinds.join('、') : '齐' }}</td>
                <td :class="{ 'st-bad-txt': e.contract_blockers > 0 }">{{ e.contract_blockers }}/{{ e.contract_warnings }}</td>
                <td>
                  <n-button
                    size="tiny"
                    quaternary
                    :type="e.all_required_passed ? 'default' : 'primary'"
                    :title="e.next_stage && !e.next_stage.can_run ? (e.next_stage.block_reason || '') : ''"
                    @click="emit('open-episode', e.ep, e.next_stage?.id)"
                  >{{ nextLabel(e) }}</n-button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="st-block">
        <div class="st-b-hd"><b>全季缺漏一览</b><span>{{ gaps.length }} 集还有缺漏项</span></div>
        <div v-if="!gaps.length" class="st-ok-box">全季必需阶段、图片绑定与配乐类别都已齐，去交付台一键打包吧。</div>
        <ul v-else class="st-gaps">
          <li v-for="e in gaps" :key="e.ep">
            <b>{{ e.ep }}</b>
            <span v-if="!e.all_required_passed">必需阶段仅过 {{ e.required_passed }}/{{ e.required_total }}</span>
            <span v-if="e.unbound_count">· {{ e.unbound_count }} 个图项未绑定</span>
            <span v-if="e.shot_first_total > 0 && e.first_frame_coverage < 1">· 首帧 {{ e.shot_first_bound }}/{{ e.shot_first_total }}</span>
            <span v-if="e.music_missing_kinds.length">· MUSIC 缺：{{ e.music_missing_kinds.join('、') }}</span>
            <span v-if="e.contract_blockers">· 契约 {{ e.contract_blockers }} 个必须改</span>
            <n-button size="tiny" quaternary type="primary" @click="emit('open-episode', e.ep, e.next_stage?.id)">去处理 ›</n-button>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<style scoped>
.st-screen { padding: 4px 0 20px; color: var(--wb-t1, #1f2328); }
.st-hd { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
.st-hd h3 { margin: 0; font-size: 16px; font-weight: 600; }
.st-hd p { margin: 4px 0 0; font-size: 12px; color: var(--wb-t3, #888); }
.st-hd-act { display: flex; gap: 8px; flex-wrap: wrap; }
.st-err, .st-empty { padding: 24px; text-align: center; color: var(--wb-t3, #888); font-size: 12.5px; }
.st-err { color: var(--wb-bad, #c42b1c); }
.st-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); border: 1px solid var(--wb-line, #e5e7eb); border-radius: 10px; background: var(--dr-surface, #fff); margin-bottom: 16px; overflow: hidden; }
.st-stat { padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; border-left: 1px solid var(--wb-line-2, #f0f0f0); min-width: 0; }
.st-stat:first-child { border-left: 0; }
.st-stat span { font-size: 11px; color: var(--wb-t3, #888); }
.st-stat b { font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -0.01em; }
.st-block { border: 1px solid var(--wb-line, #e5e7eb); border-radius: 12px; padding: 16px; margin-bottom: 16px; background: var(--dr-surface, #fff); }
.st-b-hd { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; font-size: 13px; }
.st-b-hd span { font-size: 11.5px; color: var(--wb-t3, #888); }
.st-scroll { overflow-x: auto; }
.st-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.st-tbl th, .st-tbl td { border-bottom: 1px solid var(--wb-line-2, #f0f0f0); padding: 8px; text-align: center; white-space: nowrap; }
.st-tbl th { color: var(--wb-t3, #888); font-weight: 500; font-size: 11px; }
.st-ep { text-align: left !important; font-weight: 600; }
.st-ep a { color: var(--wb-t1); text-decoration: none; margin-right: 6px; }
.st-ep a:hover { color: var(--wb-accent, #b45309); }
.st-stale-tag { font-size: 10px; color: var(--wb-warn, #b76e00); font-weight: 400; }
.st-cell { display: inline-flex; width: 18px; height: 18px; border-radius: 5px; align-items: center; justify-content: center; font-size: 11px; background: var(--wb-line-2, #f2f3f5); color: transparent; }
.st-cell.passed { background: var(--dr-ok-bg, rgba(22, 128, 58, 0.14)); color: var(--wb-ok, #16803a); }
.st-cell.stale { background: var(--dr-warn-bg, rgba(230, 160, 30, 0.18)); }
.st-cell.draft { background: var(--dr-sel-ring); }
.st-cell.locked { background: transparent; border: 1px dashed var(--wb-line, #ddd); }
.st-dim { font-size: 11px; color: var(--wb-t3, #888); max-width: 130px; overflow: hidden; text-overflow: ellipsis; }
.st-bad-txt { color: var(--wb-bad, #c42b1c); font-weight: 600; }
.st-ok-box { font-size: 12.5px; color: var(--wb-ok, #16803a); padding: 8px 0; }
.st-gaps { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
.st-gaps li { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 7px 2px; border-bottom: 1px solid var(--wb-line-2); }
.st-gaps li:last-child { border-bottom: none; }
.st-gaps li b { margin-right: 4px; font-variant-numeric: tabular-nums; }
.st-gaps li > .n-button { margin-left: auto; }
</style>
