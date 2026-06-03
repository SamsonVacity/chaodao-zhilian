<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="character-tooltip"
      :style="{ left: pos.x + 'px', top: pos.y + 'px' }"
    >
      <div class="tooltip-header">
        <span class="char-name">{{ character?.name }}</span>
        <el-tag size="small" :type="roleType">{{ character?.role }}</el-tag>
      </div>
      <p v-if="character?.description" class="char-desc">{{ character.description }}</p>
      <div v-if="character?.personality" class="char-traits">
        <span v-if="character.personality.traits" class="trait-label">性格：</span>
        <el-tag v-for="t in (character.personality.traits || [])" :key="t" size="small" class="trait-tag" type="info">{{ t }}</el-tag>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
// @ts-nocheck
import type { Character } from '@/api/cloudweave';

defineProps<{
  visible: boolean;
  pos: { x: number; y: number };
  character?: Character | null;
}>();

const roleType = (role?: string) => {
  const map: Record<string, string> = { protagonist: 'danger', antagonist: '', supporting: 'warning' };
  return map[role || ''] || 'info';
};
</script>

<style scoped>
.character-tooltip {
  position: fixed; z-index: 9998;
  max-width: 280px; background: #1f2937;
  border: 1px solid #374151; border-radius: 10px;
  padding: 14px; box-shadow: 0 8px 30px rgba(0,0,0,.4);
  animation: fadeIn .15s ease-out;
}
@keyframes fadeIn { from{opacity:0} to{opacity:1} }
.tooltip-header { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.char-name { font-size: 15px; font-weight: 600; color: #f3f4f6; }
.char-desc { font-size: 13px; color: #9ca3af; line-height: 1.5; margin: 0; }
.char-traits { margin-top: 8px; }
.trait-label { font-size: 12px; color: #6b7280; }
.trait-tag { margin-right: 4px; margin-top: 4px; }
</style>
