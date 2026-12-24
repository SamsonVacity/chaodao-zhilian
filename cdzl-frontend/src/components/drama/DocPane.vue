<script setup lang="ts">
/**
 * 文档面板容器：统一承载「正在生成 / 读取中 / 已有内容」状态头 + 右侧动作插槽 + 正文插槽。
 * 具体编辑器、流式输出、门禁问题单由父视图通过插槽放入，保留既有滚动与编辑状态绑定。
 */
defineProps<{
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
        <button
          v-if="liveLinkName && !liveStage"
          type="button"
          class="wb-doc-live-link"
          title="回到正在生成的那一步看实时正文"
          @click="emit('follow-live')"
        >
          「{{ liveLinkName }}」正在生成 · 点此查看 →
        </button>
        <span v-if="liveStage" class="wb-doc-live">正在生成 · {{ streamChars }} 字</span>
        <span v-else-if="docLoading">读取中…</span>
        <span v-else>{{ hasText ? '已有内容' : '还没有内容' }}</span>
      </div>
      <div class="wb-doc-act">
        <slot name="actions" />
      </div>
    </div>
    <slot />
  </section>
</template>

<style scoped>
.wb-doc-live { color: var(--wb-accent); }
.wb-doc-live-link { border: none; background: none; padding: 0; font-size: 11px; color: var(--wb-accent); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.wb-doc-hd { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-bottom: 9px; border-bottom: 1px solid var(--wb-line-2); }
.wb-doc-t { display: flex; align-items: baseline; gap: 8px; font-size: 13px; color: var(--wb-t1); }
.wb-doc-t span { font-size: 11px; color: var(--wb-t3); }
.wb-doc-act { display: flex; gap: 2px; flex-wrap: wrap; }
</style>
