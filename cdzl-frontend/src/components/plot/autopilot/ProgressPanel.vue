<template>
  <div class="progress-panel">
    <h4 class="panel-title">写作进度</h4>
    <div class="progress-header">
      <span class="chapter-label">第 {{ current }} / {{ total }} 章</span>
      <span class="pct-label">{{ pct }}%</span>
    </div>
    <el-progress :percentage="pct" :color="progressColor" :stroke-width="10" :show-text="false" />
    <div class="progress-meta" v-if="lastUpdate">
      <span class="meta-item">最后更新: {{ lastUpdate }}</span>
      <span v-if="status === 'writing'" class="auto-badge">🔄 自动刷新 (3s)</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  current: number
  total: number
  status?: string
  lastUpdate?: string
}>()

const pct = computed(() => (props.total ? Math.round((props.current / props.total) * 100) : 0))

const progressColor = computed(() => {
  if (pct.value >= 100) return '#8b5cf6'
  if (pct.value >= 50) return '#10b981'
  return '#6c5ce7'
})
</script>

<style scoped>
.progress-panel {
  padding: 16px 20px;
  border-radius: 12px;
  background: rgba(20, 20, 50, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.panel-title { margin: 0 0 12px 0; color: rgba(255,255,255,0.7); font-size: 14px; font-weight: 500; }
.progress-header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; }
.chapter-label { color: rgba(255,255,255,0.6); font-size: 13px; }
.pct-label { color: rgba(255,255,255,0.4); font-size: 13px; font-variant-numeric: tabular-nums; }
.progress-meta { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; font-size: 12px; }
.meta-item { color: rgba(255,255,255,0.3); }
.auto-badge { color: #10b981; background: rgba(16,185,129,0.1); padding: 1px 8px; border-radius: 4px; font-size: 11px; }
</style>
