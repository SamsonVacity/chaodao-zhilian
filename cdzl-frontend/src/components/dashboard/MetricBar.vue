<template>
  <div class="metric-bar">
    <div class="bar-header">
      <span class="bar-label">{{ label }}</span>
      <span class="bar-value" :style="{ color: statusColor }">{{ displayValue }}</span>
    </div>
    <div class="bar-track">
      <div class="bar-fill" :style="{ width: percent + '%', background: fillGradient }"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  label: string
  percent: number
  displayValue: string
}>()

const statusColor = computed(() => {
  if (props.percent >= 80) return '#EF4444'
  if (props.percent >= 60) return '#F59E0B'
  return '#10B981'
})

const fillGradient = computed(() => {
  if (props.percent >= 80) return 'linear-gradient(90deg, #EF4444, #F87171)'
  if (props.percent >= 60) return 'linear-gradient(90deg, #F59E0B, #FBBF24)'
  return 'linear-gradient(90deg, #6366F1, #818CF8)'
})
</script>

<style scoped>
.metric-bar {
  margin-bottom: 10px;
}
.bar-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}
.bar-label {
  font-size: 12px;
  color: rgba(255,255,255,0.55);
  letter-spacing: 0.5px;
}
.bar-value {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.bar-track {
  height: 4px;
  background: rgba(255,255,255,0.04);
  border-radius: 4px;
  overflow: hidden;
}
.bar-fill {
  height: 100%;
  border-radius: 4px;
  transition: width 0.6s ease-out;
}
</style>
