<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="inline-ai-menu"
      :style="{ left: pos.x + 'px', top: pos.y + 'px' }"
    >
      <button @click="$emit('action', 'polish')" :disabled="loading">
        ✨ 润色
      </button>
      <button @click="$emit('action', 'expand')" :disabled="loading">
        📝 扩写
      </button>
      <button @click="$emit('action', 'shorten')" :disabled="loading">
        📄 缩写
      </button>
      <button @click="$emit('action', 'continue')" :disabled="loading">
        ▶ 续写
      </button>
      <span v-if="loading" class="loading-hint">AI 处理中...</span>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
// @ts-nocheck
defineProps<{
  visible: boolean;
  pos: { x: number; y: number };
  loading?: boolean;
}>();

defineEmits<{
  action: [type: 'polish' | 'expand' | 'shorten' | 'continue'];
}>();
</script>

<style scoped>
.inline-ai-menu {
  position: fixed; z-index: 9999;
  background: #1f2937; border: 1px solid #374151;
  border-radius: 10px; padding: 6px;
  display: flex; gap: 2px; align-items: center;
  box-shadow: 0 8px 30px rgba(0,0,0,.4);
  animation: slideUp .15s ease-out;
}
@keyframes slideUp {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}
.inline-ai-menu button {
  background: transparent; color: #d1d5db; border: none;
  padding: 6px 12px; border-radius: 6px; cursor: pointer;
  font-size: 13px; white-space: nowrap;
  transition: background .15s;
}
.inline-ai-menu button:hover { background: #374151; color: #fff; }
.inline-ai-menu button:disabled { opacity: .5; cursor: not-allowed; }
.loading-hint {
  color: #9ca3af; font-size: 12px; margin-left: 8px;
  animation: pulse 1s infinite;
}
@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.5} }
</style>
