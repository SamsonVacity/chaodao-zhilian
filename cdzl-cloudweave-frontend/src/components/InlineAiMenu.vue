<template>
  <Teleport to="body">
    <div class="inline-ai-menu" :style="menuStyle" v-if="visible" @click.stop>
      <div class="menu-item" @click="$emit('action', 'polish')">✨ 润色</div>
      <div class="menu-item" @click="$emit('action', 'expand')">📝 扩写</div>
      <div class="menu-item" @click="$emit('action', 'shorten')">📄 缩写</div>
      <div class="menu-item" @click="$emit('action', 'continue')">▶ 续写</div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';

const props = defineProps<{
  selectedText: string;
  position: { x: number; y: number };
}>();
const emit = defineEmits(['action', 'close']);

const visible = computed(() => props.selectedText.length > 0);

const menuStyle = computed(() => ({
  position: 'fixed' as const,
  left: Math.min(props.position.x + 10, window.innerWidth - 140) + 'px',
  top: Math.min(props.position.y + 10, window.innerHeight - 180) + 'px',
  zIndex: 9999,
}));

const handleClickOutside = () => emit('close');
onMounted(() => document.addEventListener('click', handleClickOutside));
onUnmounted(() => document.removeEventListener('click', handleClickOutside));
</script>

<style scoped>
.inline-ai-menu {
  background: #fff;
  border: 1px solid #e4e7ed;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0,0,0,0.15);
  padding: 4px 0;
  min-width: 120px;
}
.menu-item {
  padding: 8px 16px;
  cursor: pointer;
  font-size: 14px;
  transition: background 0.15s;
}
.menu-item:hover { background: #ecf5ff; color: #409eff; }
</style>
