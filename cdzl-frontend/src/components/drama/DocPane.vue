<script setup lang="ts">
/**
 * 文档面板容器：统一承载标题与状态 + 右侧动作插槽 + 正文插槽。
 * 自带完整 scoped 布局样式（抽成子组件后不能依赖父组件对内部 class 的 scoped 命中）。
 */
defineProps<{
  title?: string
  liveStage: boolean
  liveLinkName?: string
  docLoading: boolean
  hasText: boolean
  streamChars: number
}>()

const emit = defineEmits<{ (e: 'follow-live'): void }>()
</script>

<template>
  <section class="wb-doc">
    <div class="wb-doc-hd">
      <div class="wb-doc-t">
        <b v-if="title" class="wb-doc-name">{{ title }}</b>
        <span v-if="liveStage" class="wb-doc-state live">正在生成 · {{ streamChars }} 字</span>
        <span v-else-if="docLoading" class="wb-doc-state">读取中…</span>
        <span v-else class="wb-doc-state" :class="{ ok: hasText }">{{ hasText ? '已有内容' : '还没有内容' }}</span>
        <button
          v-if="liveLinkName && !liveStage"
          type="button"
          class="wb-doc-live-link"
          title="回到正在生成的那一步看实时正文"
          @click="emit('follow-live')"
        >
          「{{ liveLinkName }}」正在生成 · 点此查看 →
        </button>
      </div>
      <div class="wb-doc-act">
        <slot name="actions" />
      </div>
    </div>
    <div class="wb-doc-body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.wb-doc.wb-doc {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 380px;
  border: 1px solid var(--wb-line);
  border-radius: 10px;
  background: var(--dr-surface);
  padding: 10px 14px 12px;
  box-sizing: border-box;
  overflow: hidden;
}
.wb-doc-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--wb-line-2);
  flex: none;
}
.wb-doc-t { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.wb-doc-name { font-size: 13px; font-weight: 600; color: var(--wb-t1); }
.wb-doc-state { font-size: 11px; color: var(--wb-t3); }
.wb-doc-state.ok { color: var(--wb-t2); }
.wb-doc-state.live { color: var(--wb-accent); font-weight: 500; }
.wb-doc-live-link { border: none; background: none; padding: 0; font-size: 11px; color: var(--wb-accent); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.wb-doc-act { display: flex; align-items: center; gap: 2px; flex-wrap: wrap; }
/*
 * 必须同时是 flex 纵向容器：
 * 若这里退回 display:block，流式直播的 .wb-stream 会被内容无限撑高，
 * 导致内层 .wb-stream-b（scrollBodyRef 所在）clientHeight===scrollHeight、
 * scrollTop 永远是 0（计数器在涨、页面却卡在开头不动）。
 */
.wb-doc-body { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; overflow-y: auto; }
.wb-doc-body > :deep(.wb-editor) { flex: 1 0 auto; min-height: 320px; width: 100%; box-sizing: border-box; }
.wb-doc-body > :deep(.wb-stream) { flex: 1 1 0; min-height: 200px; }
.wb-doc-body > :deep(.wb-stream .wb-stream-b) { min-height: 0; overflow-y: auto; }
.wb-doc-body > :deep(.wb-md:not(.wb-stream-b)) { flex: 0 0 auto; }
</style>
