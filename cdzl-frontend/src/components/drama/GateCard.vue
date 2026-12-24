<script setup lang="ts">
/** 门禁卡点卡：告诉用户卡在哪、为什么卡，以及「AI 修 / 云端强模型修 / 自己改」三条出路；问题单默认折叠只露 3 条。 */
import { ref } from 'vue'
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

const expanded = ref(false)
</script>

<template>
  <div class="wb-gc" role="alert">
    <div class="wb-gc-hd">
      <div class="wb-gc-title">
        <span class="wb-gc-dot" />
        <strong>「{{ block.name }}」门禁未通过</strong>
        <span v-if="fixBusy" class="wb-gc-busy">AI 修复中…</span>
        <span v-if="block.reasons.length" class="wb-gc-reason" :title="block.reasons.join('；')">{{ block.reasons[0] }}</span>
      </div>
      <div class="wb-gc-act">
        <n-button size="small" type="primary" :loading="fixBusy" :disabled="pipeBusy || fixBusy" @click="emit('fix-ai')">
          让 AI 修复并继续
        </n-button>
        <n-button
          size="small"
          secondary
          title="先出确认卡（写明原因与预计 token），确认后才发云端请求"
          :disabled="fixBusy || pipeBusy"
          @click="emit('fix-cloud')"
        >
          云端强模型修
        </n-button>
        <n-button size="small" quaternary :disabled="fixBusy || pipeBusy" title="自己编辑文档，保存后会自动重查门禁" @click="emit('edit-self')">
          我自己改
        </n-button>
      </div>
    </div>

    <ul v-if="block.issues.length" class="wb-gc-list">
      <li v-for="(it, i) in block.issues.slice(0, expanded ? block.issues.length : 3)" :key="it.id + '|' + it.ref + '|' + i">
        <div class="wb-gc-item-top">
          <code>{{ it.id }}</code>
          <span v-if="it.ref || it.doc" class="wb-gc-ref">{{ it.ref || it.doc }}</span>
          <span class="wb-gc-msg">{{ it.message }}</span>
        </div>
        <div v-if="it.fix" class="wb-gc-fix">改法：{{ it.fix }}</div>
      </li>
    </ul>
    <div class="wb-gc-ft">
      <button v-if="block.issues.length > 3" type="button" class="wb-gc-more" @click="expanded = !expanded">
        {{ expanded ? '收起问题单' : `展开其余 ${block.issues.length - 3} 条问题` }}
      </button>
      <span v-else class="wb-gc-tip">共 {{ block.issues.length }} 条需改</span>
      <span class="wb-gc-tip">· 保存修改会自动重查门禁并接着跑，完整问题单见下方门禁结果</span>
    </div>
  </div>
</template>

<style scoped>
.wb-gc {
  flex: none;
  margin: 0 0 10px;
  padding: 10px 12px;
  border: 1px solid var(--dr-bad-bd, rgba(196, 43, 28, 0.3));
  background: var(--dr-bad-bg, rgba(196, 43, 28, 0.06));
  border-radius: 10px;
  color: var(--wb-t1, #1f2328);
  font-size: 12px;
}
.wb-gc-hd { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.wb-gc-title { display: flex; align-items: center; gap: 7px; flex: 1 1 300px; min-width: 0; flex-wrap: wrap; }
.wb-gc-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--wb-bad, #c42b1c); flex: none; }
.wb-gc-title strong { font-size: 12.5px; color: var(--dr-bad-text, #c42b1c); }
.wb-gc-busy { font-size: 11.5px; color: var(--wb-accent); }
.wb-gc-reason {
  font-size: 11.5px;
  color: var(--wb-t2);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wb-gc-act { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.wb-gc-list { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 5px; max-height: 240px; overflow-y: auto; }
.wb-gc-list li { background: var(--dr-surface, #fff); border: 1px solid var(--wb-line-2); border-radius: 7px; padding: 6px 9px; line-height: 1.55; }
.wb-gc-item-top { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.wb-gc-list code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--wb-line-2, rgba(127, 127, 127, 0.14));
  color: var(--wb-t1);
  flex: none;
}
.wb-gc-ref { font-size: 11px; font-weight: 600; color: var(--wb-t2); }
.wb-gc-msg { font-size: 12px; color: var(--wb-t1); word-break: break-word; }
.wb-gc-fix { font-size: 11px; color: var(--wb-t3); margin-top: 2px; padding-left: 2px; word-break: break-word; }
.wb-gc-ft { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
.wb-gc-more { border: none; background: none; color: var(--wb-accent); font-size: 11.5px; cursor: pointer; padding: 0; font-weight: 500; }
.wb-gc-more:hover { text-decoration: underline; }
.wb-gc-tip { font-size: 11px; color: var(--wb-t3); }
</style>
