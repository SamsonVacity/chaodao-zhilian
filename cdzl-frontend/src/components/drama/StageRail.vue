<script setup lang="ts">
/** 阶段轨道：左栏本集阶段列表（状态点、状态标签、必须改问题数徽标），支持作为二级菜单折叠。 */
import { ref } from 'vue'

export interface RailStage {
  id: string
  name: string
  status: string
}

withDefaults(defineProps<{
  stages: RailStage[]
  selectedId: string
  statusMeta: Record<string, { label?: string; cls?: string }>
  titleOf: (s: any) => string
  blockersOf: (s: any) => number
  /** true 时标题可点击折叠/展开列表（作为分集下的二级菜单使用） */
  collapsible?: boolean
}>(), { collapsible: false })

const open = ref(true)
const emit = defineEmits<{ (e: 'select', id: string): void }>()
</script>

<template>
  <div class="sr-wrap" :class="{ 'sr-in-sub': collapsible }">
    <div
      class="wb-rail-hd wb-rail-hd2"
      :class="{ 'wb-rail-hd-click': collapsible }"
      role="button"
      :aria-expanded="collapsible ? open : undefined"
      @click="collapsible && (open = !open)"
    >
      <span class="wb-rail-hd-l">
        <span v-if="collapsible" class="sr-caret" :class="{ open }" aria-hidden="true">▸</span>
        <span>本集阶段</span>
      </span>
      <span class="wb-rail-n">{{ stages.filter((s) => s.status === 'passed' || s.status === 'stale').length }}/{{ stages.length }}</span>
    </div>
    <div v-show="!collapsible || open" class="sr-list">
      <button
        v-for="s in stages"
        :key="s.id"
        class="wb-stg"
        :class="[statusMeta[s.status]?.cls || '', { on: s.id === selectedId }]"
        :title="titleOf(s)"
        @click="emit('select', s.id)"
      >
        <span class="wb-stg-d" />
        <span class="wb-stg-n">{{ s.name }}</span>
        <span class="wb-stg-s">{{ statusMeta[s.status]?.label || s.status }}</span>
        <span
          v-if="blockersOf(s)"
          class="wb-stg-i"
          :title="`${blockersOf(s)} 个必须改的问题，点开看门禁面板`"
        >{{ blockersOf(s) }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.wb-rail-hd { display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: var(--wb-t3); padding: 2px 6px 8px; letter-spacing: 0.04em; }
.wb-rail-hd2 { margin-top: 14px; }
.sr-in-sub .wb-rail-hd2 { margin-top: 2px; padding: 6px 6px 6px 8px; }
.wb-rail-hd-l { display: inline-flex; align-items: center; gap: 5px; }
.wb-rail-hd-click { cursor: pointer; user-select: none; border-radius: 6px; transition: background 0.12s, color 0.12s; }
.wb-rail-hd-click:hover { background: var(--wb-line-2); color: var(--wb-t2); }
.sr-caret { display: inline-block; font-size: 10px; line-height: 1; transition: transform 0.14s; }
.sr-caret.open { transform: rotate(90deg); }
.wb-rail-n { font-size: 10.5px; color: var(--wb-t3); font-variant-numeric: tabular-nums; }
.wb-stg { display: flex; align-items: center; gap: 7px; width: 100%; border: 1px solid transparent; border-radius: 7px; background: transparent; font: inherit; font-size: 12px; color: var(--wb-t2); padding: 5px 7px; cursor: pointer; text-align: left; transition: background 0.12s, border-color 0.12s; }
.wb-stg:hover { background: var(--wb-line-2); }
.wb-stg.on { background: var(--dr-sel-ring); border-color: var(--dr-sel-bd); color: var(--wb-t1); }
.wb-stg-d { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--wb-t3); }
.wb-stg-n { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-stg-s { flex: none; font-size: 10px; color: var(--wb-t3); }
.wb-stg.ok .wb-stg-d { background: var(--wb-ok); }
.wb-stg.ok .wb-stg-s { color: var(--wb-ok); }
.wb-stg.draft .wb-stg-d { background: var(--wb-warn); }
.wb-stg.draft .wb-stg-s { color: var(--wb-warn); }
.wb-stg.ready .wb-stg-d { background: var(--wb-accent); }
.wb-stg.ready .wb-stg-s { color: var(--wb-accent); }
.wb-stg.locked { opacity: 0.55; }
.wb-stg.stale .wb-stg-d { background: var(--wb-warn); }
.wb-stg.stale .wb-stg-s { color: var(--wb-warn); font-weight: 600; }
.wb-stg-i { flex: none; min-width: 15px; height: 15px; padding: 0 4px; border-radius: 8px; background: var(--dr-bad-text); color: var(--dr-surface); font-size: 9.5px; font-weight: 500; line-height: 15px; text-align: center; font-variant-numeric: tabular-nums; }
</style>
