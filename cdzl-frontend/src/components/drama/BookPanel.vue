<script setup lang="ts">
/** 全书汇总与分集地图面板（原著 tab 顶部的书级面板）。 */

const PRODUCTS = [
  { file: 'story-units.md', label: '剧情单元' },
  { file: 'characters.md', label: '人物' },
  { file: 'world.md', label: '世界观' },
  { file: 'adaptation-value.md', label: '改编价值' },
]

defineProps<{
  bookStatus: { status?: string; ready?: boolean; message?: string }
  tagText: string
  running: boolean
  live?: { phase_label?: string; done_chunks?: number; total_chunks?: number; progress?: number } | null
  busy: boolean
  outputs: Record<string, { exists?: boolean; chars?: number }>
  candidates: number
  sourceDone: number
  mapInfo: {
    present?: boolean; matches_plan?: boolean; episode_count?: number
    planned_count?: number; covered?: string; updated_at?: string
    problems?: string[]; warnings?: string[]
  } | null
}>()

const emit = defineEmits<{
  (e: 'stop'): void
  (e: 'run', overwrite: boolean): void
  (e: 'go-develop'): void
}>()
</script>

<template>
  <section class="wb-book" aria-label="全书汇总与分集地图">
    <div class="wb-book-row">
      <div class="wb-book-hd">
        <b>全书汇总</b>
        <span class="wb-book-tag" :class="bookStatus.status">{{ tagText }}</span>
        <span v-if="running && live" class="wb-book-prog">
          {{ live.phase_label || '处理中' }} · 分段 {{ live.done_chunks }}/{{ live.total_chunks }}
          <template v-if="live.progress"> · {{ Math.round(live.progress * 100) }}%</template>
        </span>
        <span class="wb-book-muted">整本书做一次：剧情单元 / 人物 / 世界观 / 改编价值 / 分集候选；「原著分析」与「故事开发」共用，不再每集重做</span>
      </div>
      <div class="wb-book-act">
        <button v-if="running" type="button" class="wb-book-btn stop" :disabled="busy" @click="emit('stop')">停止汇总</button>
        <template v-else>
          <button
            type="button"
            class="wb-book-btn go"
            :disabled="busy || sourceDone <= 0"
            :title="sourceDone <= 0 ? '先在下面的章节目录里拆解至少几章' : '按已拆章节生成 / 补齐汇总；已完成的段自动复用，可断点续跑'"
            @click="emit('run', false)"
          >{{ bookStatus.ready ? '补齐 / 更新汇总' : '生成全书汇总' }}</button>
          <button
            v-if="bookStatus.ready"
            type="button"
            class="wb-book-btn"
            :disabled="busy"
            title="忽略已缓存的分段局部摘要，重新汇总全部已拆章节"
            @click="emit('run', true)"
          >全部重算</button>
        </template>
      </div>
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
        <b>分集地图</b>
        <template v-if="mapInfo?.present">
          <span class="wb-book-tag" :class="mapInfo.matches_plan ? 'done' : 'error'">
            {{ mapInfo.episode_count }} 集 · {{ mapInfo.matches_plan ? '与计划一致' : `与计划 ${mapInfo.planned_count} 集不一致` }}
          </span>
          <span class="wb-book-muted">{{ mapInfo.covered }} · 更新于 {{ mapInfo.updated_at }}</span>
        </template>
        <span v-else class="wb-book-muted">还没生成：跑「故事开发」时会在分集大纲末尾输出地图区块并落盘</span>
      </div>
      <div class="wb-book-act">
        <button type="button" class="wb-book-btn" @click="emit('go-develop')">去「故事开发」</button>
      </div>
    </div>
    <div v-if="mapInfo?.present && ((mapInfo.problems || []).length || (mapInfo.warnings || []).length)" class="wb-book-msg">
      <span v-for="(t, i) in (mapInfo.problems || []).slice(0, 2)" :key="'p' + i" class="bad">阻断：{{ t }}</span>
      <span v-for="(t, i) in (mapInfo.warnings || []).slice(0, 2)" :key="'w' + i" class="warn">提示：{{ t }}</span>
    </div>
  </section>
</template>

<style scoped>
.wb-book { flex: none; margin: 0 16px 10px; padding: 9px 12px; border: 1px solid var(--wb-line); border-radius: 8px; background: var(--dr-surface-2, transparent); font-size: 12px; line-height: 1.5; display: flex; flex-direction: column; gap: 6px; }
.wb-book-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.wb-book-hd { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1; min-width: 0; }
.wb-book-hd b { color: var(--wb-t1); font-size: 12.5px; }
.wb-book-tag { padding: 1px 6px; border-radius: 999px; border: 0.5px solid currentColor; color: var(--wb-t3); font-size: 11px; white-space: nowrap; }
.wb-book-tag.running { color: var(--wb-accent); }
.wb-book-tag.done { color: var(--wb-ok); }
.wb-book-tag.error { color: var(--wb-warn); }
.wb-book-tag.stopped, .wb-book-tag.interrupted { color: var(--wb-warn); }
.wb-book-prog { color: var(--wb-t2); font-variant-numeric: tabular-nums; }
.wb-book-muted { color: var(--wb-t3); font-size: 11.5px; min-width: 0; }
.wb-book-act { display: flex; align-items: center; gap: 6px; flex: none; }
.wb-book-btn { border: 0.5px solid var(--wb-line); background: transparent; color: var(--wb-t2); border-radius: 6px; padding: 3px 9px; font-size: 12px; cursor: pointer; }
.wb-book-btn:hover:not(:disabled) { background: var(--wb-line-2); color: var(--wb-t1); }
.wb-book-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.wb-book-btn.go { color: var(--wb-accent); border-color: currentColor; }
.wb-book-btn.stop { color: var(--wb-warn); border-color: currentColor; }
.wb-book-row2 { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.wb-book-chip { padding: 1px 7px; border-radius: 6px; border: 0.5px solid var(--wb-line); color: var(--wb-t3); font-size: 11px; white-space: nowrap; }
.wb-book-chip.ok { color: var(--wb-ok); border-color: currentColor; }
.wb-book-msg { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--wb-t2); }
.wb-book-msg .bad { color: var(--wb-warn); }
.wb-book-msg .warn { color: var(--wb-t3); }
</style>
