<script setup lang="ts">
/** 引导档「下一步该干什么」行动卡：紧凑一句话 + 主/次行动按钮（门禁阻断时由 GateCard 承接，不重复显示）。 */
import { NButton } from 'naive-ui'

defineProps<{
  kind: string
  title: string
  desc: string
  primaryLabel: string
  secondaryLabel?: string
  primaryDisabled?: boolean
  secondaryDisabled?: boolean
}>()

const emit = defineEmits<{ (e: 'primary'): void; (e: 'secondary'): void }>()
</script>

<template>
  <div class="wb-nextcard" :class="`k-${kind}`">
    <div class="wb-nextcard-main">
      <div class="wb-nextcard-head">
        <span class="wb-nextcard-k">下一步</span>
        <span class="wb-nextcard-t">{{ title }}</span>
      </div>
      <div class="wb-nextcard-d" :title="desc">{{ desc }}</div>
    </div>
    <div class="wb-nextcard-act">
      <n-button size="small" type="primary" :disabled="primaryDisabled" @click="emit('primary')">
        {{ primaryLabel }}
      </n-button>
      <n-button
        v-if="secondaryLabel"
        size="small"
        quaternary
        :disabled="secondaryDisabled"
        @click="emit('secondary')"
      >
        {{ secondaryLabel }}
      </n-button>
    </div>
  </div>
</template>

<style scoped>
.wb-nextcard {
  margin: 0 0 8px;
  padding: 9px 14px;
  border-radius: 10px;
  border: 1px solid var(--wb-line);
  border-left: 3px solid var(--wb-accent);
  background: var(--dr-surface, #fff);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
.wb-nextcard.k-gate, .wb-nextcard.k-blocked { border-left-color: var(--wb-bad, #c42b1c); }
.wb-nextcard.k-stale { border-left-color: var(--wb-warn); }
.wb-nextcard-main { flex: 1 1 360px; min-width: 0; }
.wb-nextcard-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.wb-nextcard-k {
  flex: none;
  font-size: 10.5px;
  color: var(--wb-accent);
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--dr-sel-ring, rgba(79, 110, 247, 0.1));
}
.wb-nextcard-t { font-size: 13.5px; font-weight: 600; color: var(--wb-t1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wb-nextcard-d {
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--wb-t3);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.wb-nextcard-act { display: flex; align-items: center; gap: 6px; flex: none; }
</style>
