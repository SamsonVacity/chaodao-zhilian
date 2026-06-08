<template>
  <div class="metric-bar" :class="{ 'is-warning': percent >= 60, 'is-critical': percent >= 80 }">
    <div class="bar-header">
      <span class="bar-label">{{ label }}</span>
      <div class="bar-right">
        <span class="bar-value" :style="{ color: statusColor }">{{ displayValue }}</span>
        <svg v-if="sparklinePoints" class="sparkline" viewBox="0 0 100 20" preserveAspectRatio="none">
          <polyline :points="sparklinePoints" fill="none" :stroke="sparklineColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>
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
  history?: number[]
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

const history = computed(() => props.history || [])

const sparklinePoints = computed(() => {
  const h = history.value
  if (h.length < 2) return ''
  const max = Math.max(...h, 100)
  const step = 100 / (h.length - 1)
  return h.map((v, i) => `${i * step},${20 - (v / max) * 18}`).join(' ')
})

const sparklineColor = computed(() => {
  if (props.percent >= 80) return '#EF4444'
  if (props.percent >= 60) return '#F59E0B'
  return '#818CF8'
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
.bar-right {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bar-value {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  transition: color 0.3s;
}
.sparkline {
  width: 48px;
  height: 14px;
  opacity: 0.6;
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
  transition: width 0.6s ease-out, background 0.3s;
}
.is-warning .bar-value {
  color: #FBBF24 !important;
}
.is-critical .bar-value {
  color: #F87171 !important;
  animation: pulse-warn 1.5s ease-in-out infinite;
}
@keyframes pulse-warn {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}
</style>
