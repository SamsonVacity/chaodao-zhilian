<template>
  <div class="metric-bar" :class="{ 'is-warning': percent >= 60, 'is-critical': percent >= 80 }">
    <div class="bar-header">
      <span class="bar-label">{{ label }}</span>
      <div class="bar-right">
        <span class="bar-value" :style="{ color: statusColor }">{{ displayValue }}</span>
        <svg v-if="sparklinePoints" class="sparkline" viewBox="0 0 100 24" preserveAspectRatio="none">
          <defs>
            <linearGradient :id="'spk-grad-' + label" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" :stop-color="sparklineColor" stop-opacity="0.3" />
              <stop offset="100%" :stop-color="sparklineColor" stop-opacity="0" />
            </linearGradient>
          </defs>
          <polygon :points="sparklineAreaPoints" :fill="`url(#spk-grad-${label})`" />
          <polyline :points="sparklinePoints" fill="none" :stroke="sparklineColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>
    </div>
    <div class="bar-track">
      <div class="bar-fill" :style="{ width: percent + '%', background: fillGradient }">
        <div class="bar-glow"></div>
      </div>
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
  if (props.percent >= 60) return '#FBBF24'
  return '#10B981'
})

const fillGradient = computed(() => {
  if (props.percent >= 80) return 'linear-gradient(90deg, #DC2626, #EF4444, #F87171)'
  if (props.percent >= 60) return 'linear-gradient(90deg, #D97706, #F59E0B, #FBBF24)'
  return 'linear-gradient(90deg, #4F46E5, #6366F1, #818CF8)'
})

const history = computed(() => props.history || [])

const sparklinePoints = computed(() => {
  const h = history.value
  if (h.length < 2) return ''
  const max = Math.max(...h, 100)
  const step = 100 / (h.length - 1)
  return h.map((v, i) => `${i * step},${22 - (v / max) * 20}`).join(' ')
})

const sparklineAreaPoints = computed(() => {
  const h = history.value
  if (h.length < 2) return ''
  const max = Math.max(...h, 100)
  const step = 100 / (h.length - 1)
  const pts = h.map((v, i) => `${i * step},${22 - (v / max) * 20}`).join(' ')
  return `0,24 ${pts} 100,24`
})

const sparklineColor = computed(() => {
  if (props.percent >= 80) return '#EF4444'
  if (props.percent >= 60) return '#FBBF24'
  return '#818CF8'
})
</script>

<style scoped>
.metric-bar {
  margin-bottom: 12px;
  transition: all 0.3s;
}
.metric-bar:last-child {
  margin-bottom: 0;
}
.bar-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 5px;
}
.bar-label {
  font-size: 12px;
  color: rgba(255,255,255,0.55);
  letter-spacing: 0.5px;
  font-weight: 500;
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
  width: 52px;
  height: 16px;
  opacity: 0.7;
}
.bar-track {
  height: 6px;
  background: rgba(255,255,255,0.05);
  border-radius: 6px;
  overflow: hidden;
  position: relative;
}
.bar-fill {
  height: 100%;
  border-radius: 6px;
  transition: width 0.8s cubic-bezier(0.16, 1, 0.3, 1), background 0.3s;
  position: relative;
  overflow: hidden;
}
.bar-glow {
  position: absolute;
  top: 0;
  right: 0;
  width: 20px;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255,255,255,0.3));
  border-radius: 0 6px 6px 0;
}
.is-warning .bar-value {
  color: #FBBF24 !important;
}
.is-critical .bar-value {
  color: #F87171 !important;
  animation: pulse-warn 1.5s ease-in-out infinite;
}
.is-critical .bar-fill {
  animation: bar-pulse 2s ease-in-out infinite;
}
@keyframes pulse-warn {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}
@keyframes bar-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.75; }
}
</style>
