<script setup lang="ts">
/** 门禁卡点卡：告诉用户卡在哪、为什么卡，以及「AI 修 / 云端强模型修 / 自己改」三条出路。 */
import { NButton } from 'naive-ui'

export interface GateCardIssue {
  id: string
  ref?: string
  doc?: string
  message: string
  fix?: string
}

defineProps<{
  block: { name: string; reasons: string[]; issues: GateCardIssue[] }
  fixBusy?: boolean
  pipeBusy?: boolean
}>()

const emit = defineEmits<{
  (e: 'fix-ai'): void
  (e: 'fix-cloud'): void
  (e: 'edit-self'): void
}>()
</script>

<template>
  <div class="wb-ask wb-block" role="alert">
    <div class="wb-ask-t">
      <strong>
        「{{ block.name }}」门禁未通过，流水线卡在这一步
        <span v-if="fixBusy" class="wb-block-busy">· AI 修复中…</span>
      </strong>
      <span v-if="block.reasons.length" class="wb-block-reasons">
        {{ block.reasons.slice(0, 3).join('；') }}
      </span>
      <ul v-if="block.issues.length" class="wb-block-iss">
        <li v-for="(it, i) in block.issues.slice(0, 4)" :key="it.id + '|' + it.ref + '|' + i">
          <code>{{ it.id }}</code>
          <span v-if="it.ref || it.doc" class="wb-block-ref">{{ it.ref || it.doc }}</span>
          {{ it.message }}
          <em v-if="it.fix">改法：{{ it.fix }}</em>
        </li>
        <li v-if="block.issues.length > 4" class="wb-block-more">
          还有 {{ block.issues.length - 4 }} 条，见下方完整问题单
        </li>
      </ul>
      <span class="wb-block-tip">
        可以自己点「编辑」改完保存（会自动重查门禁并接着跑），也可以让 AI 按问题单替你修。
      </span>
    </div>
    <div class="wb-ask-act">
      <n-button size="small" type="warning" :loading="fixBusy" :disabled="pipeBusy || fixBusy" @click="emit('fix-ai')">
        {{ fixBusy ? 'AI 修复中…' : '让 AI 修复并继续' }}
      </n-button>
      <n-button
        size="small"
        type="warning"
        ghost
        title="先出确认卡（写明原因与预计 token），确认后才发云端请求"
        :disabled="fixBusy || pipeBusy"
        @click="emit('fix-cloud')"
      >
        云端强模型修
      </n-button>
      <n-button size="small" :disabled="fixBusy || pipeBusy" @click="emit('edit-self')">
        我自己改
      </n-button>
    </div>
  </div>
</template>

<style scoped>
.wb-ask { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; flex: none; margin: 0 0 10px; padding: 10px 12px; border: 1px solid var(--dr-warn-bd); background: var(--dr-warn-bg); border-radius: 10px; }
.wb-ask-t { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 200px; font-size: 12px; line-height: 1.55; color: var(--dr-warn-text); }
.wb-ask-t strong { font-size: 12.5px; }
.wb-ask-act { display: flex; align-items: center; gap: 6px; flex: none; flex-wrap: wrap; }
.wb-block .wb-ask-t { gap: 4px; }
.wb-block-busy { font-weight: 400; opacity: 0.85; }
.wb-block-reasons { font-size: 11.5px; line-height: 1.55; opacity: 0.95; word-break: break-word; }
.wb-block-iss { list-style: none; margin: 2px 0 0; padding: 0; display: flex; flex-direction: column; gap: 2px; font-size: 11.5px; line-height: 1.5; }
.wb-block-iss li { word-break: break-word; }
.wb-block-iss code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; padding: 0 4px; border-radius: 4px; background: rgba(0, 0, 0, 0.12); margin-right: 4px; }
.wb-block-ref { opacity: 0.8; margin-right: 4px; }
.wb-block-iss em { font-style: normal; opacity: 0.85; margin-left: 4px; }
.wb-block-more, .wb-block-tip { font-size: 11px; opacity: 0.8; }
.wb-block-tip { display: block; margin-top: 2px; }
</style>
