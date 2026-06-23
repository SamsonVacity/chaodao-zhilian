<template>
  <div class="tree-node" :style="{ paddingLeft: depth * 20 + 'px' }">
    <div class="node-row" @click="toggle">
      <span class="node-toggle" v-if="hasChildren">▶</span>
      <span class="node-toggle" v-else> </span>
      <span class="node-icon">{{ typeIcon }}</span>
      <span class="node-title">{{ node.title }}</span>
      <span class="node-type-tag">{{ node.node_type }}</span>
      <span v-if="node.chapter_count" class="node-chapters">{{ node.chapter_count }} 章</span>
      <span class="node-actions">
        <el-button size="small" text @click.stop="$emit('add-child', node)">+子节点</el-button>
        <el-button size="small" text @click.stop="$emit('edit', node)">编辑</el-button>
      </span>
    </div>
    <div v-if="expanded && hasChildren" class="node-children">
      <TreeNode v-for="child in node.children" :key="child.id" :node="child" :novel-id="novelId" @edit="$emit('edit', $event)" @add-child="$emit('add-child', $event)" @refresh="$emit('refresh')" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import type { StoryNode } from '@/api/plot-structure'

const props = defineProps<{ node: StoryNode; novelId: string }>()
defineEmits(['edit', 'add-child', 'refresh'])

const expanded = ref(true)
const hasChildren = computed(() => !!(props.node.children && props.node.children.length > 0))
const depth = computed(() => {
  const t = props.node.node_type
  return t === 'part' ? 0 : t === 'volume' ? 1 : t === 'act' ? 2 : 3
})
const typeIcon = computed(() => ({
  part: '📘', volume: '📗', act: '📙', chapter: '📄'
}[props.node.node_type] || '📄'))

function toggle() { if (hasChildren.value) expanded.value = !expanded.value }
</script>

<style scoped>
.tree-node { }
.node-row { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 6px; cursor: pointer; }
.node-row:hover { background: rgba(167,139,250,0.06); }
.node-toggle { font-size: 10px; color: #666; width: 12px; }
.node-icon { font-size: 14px; }
.node-title { font-weight: 600; }
.node-type-tag { font-size: 10px; color: #888; background: rgba(255,255,255,0.05); padding: 1px 6px; border-radius: 3px; }
.node-chapters { font-size: 11px; color: #666; margin-left: auto; }
.node-actions { display: flex; gap: 4px; margin-left: 8px; }
.node-children { border-left: 1px solid rgba(167,139,250,0.15); margin-left: 10px; }
</style>
