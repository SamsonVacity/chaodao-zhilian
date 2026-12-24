<script setup lang="ts">
/** 引导档「下一步该干什么」行动卡：一句话人话 + 主/次行动按钮。 */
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
      <div class="wb-nextcard-k">下一步该干什么</div>
      <div class="wb-nextcard-t">{{ title }}</div>
      <div class="wb-nextcard-d">{{ desc }}</div>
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
.wb-nextcard { margin: 0 0 12px; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--dr-sel-bd, var(--wb-line)); background: var(--dr-surface, #fff); display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.wb-nextcard.k-gate, .wb-nextcard.k-blocked { border-color: var(--dr-bad-bd, var(--wb-warn)); }
.wb-nextcard.k-stale { border-color: var(--dr-warn-bd); background: var(--dr-warn-bg); }
.wb-nextcard-k { font-size: 10.5px; color: var(--wb-accent); font-weight: 600; letter-spacing: 0.06em; margin-bottom: 3px; }
.wb-nextcard-t { font-size: 15px; font-weight: 700; color: var(--wb-t1); margin-bottom: 4px; }
.wb-nextcard-d { font-size: 12px; color: var(--wb-t2); line-height: 1.6; max-width: 760px; }
.wb-nextcard-act { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
</style>
