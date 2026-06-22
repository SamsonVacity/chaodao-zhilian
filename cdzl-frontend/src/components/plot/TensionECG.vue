<template>
  <div class="ecg-container" ref="containerRef">
    <div class="ecg-header">
      <h4 class="ecg-title">张力心电图</h4>
      <div class="ecg-legend">
        <span class="ecg-legend-item">
          <span class="ecg-dot" style="background:#10b981"></span>平静
        </span>
        <span class="ecg-legend-item">
          <span class="ecg-dot" style="background:#f59e0b"></span>上升
        </span>
        <span class="ecg-legend-item">
          <span class="ecg-dot" style="background:#ef4444"></span>高潮
        </span>
      </div>
    </div>
    <svg ref="svgRef" class="ecg-svg" :viewBox="`0 0 ${svgW} ${svgH}`" preserveAspectRatio="xMidYMid meet">
      <!-- Gradient definition -->
      <defs>
        <linearGradient id="ecgLineGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#10b981" />
          <stop offset="50%" stop-color="#f59e0b" />
          <stop offset="100%" stop-color="#ef4444" />
        </linearGradient>
        <linearGradient id="ecgAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(239, 68, 68, 0.2)" />
          <stop offset="100%" stop-color="rgba(16, 185, 129, 0.02)" />
        </linearGradient>
        <filter id="ecgGlow">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <!-- Grid lines -->
      <g v-for="i in 5" :key="'grid'+i">
        <line
          :x1="padding.left" :y1="padding.top + (chartH / 4) * (i - 1)"
          :x2="padding.left + chartW" :y2="padding.top + (chartH / 4) * (i - 1)"
          stroke="rgba(255,255,255,0.04)" stroke-dasharray="4,4"
        />
      </g>

      <!-- Y axis labels -->
      <text v-for="val in [10,8,6,4,2]" :key="'y'+val"
        :x="padding.left - 10" :y="padding.top + chartH * (1 - val / 10)"
        text-anchor="end" dominant-baseline="middle"
        fill="rgba(255,255,255,0.3)" font-size="10"
      >{{ val }}</text>

      <!-- Area fill -->
      <path v-if="areaPath" :d="areaPath" fill="url(#ecgAreaGrad)" />

      <!-- Tension line -->
      <path v-if="smoothPath" :d="smoothPath" fill="none" stroke="url(#ecgLineGrad)"
        stroke-width="3" stroke-linecap="round" stroke-linejoin="round" filter="url(#ecgGlow)" />

      <!-- Beat markers -->
      <g v-for="(beat, i) in beatPositions" :key="'beat'+i">
        <circle
          :cx="beat.x" :cy="beat.y" r="6"
          :fill="tensionColor(beat.tension)"
          stroke="#fff" stroke-width="1.5"
          class="beat-dot"
        />
        <text
          :x="beat.x" :y="beat.y - 14"
          text-anchor="middle" fill="rgba(255,255,255,0.6)" font-size="10"
          class="beat-label"
        >{{ beat.label }}</text>
      </g>

      <!-- X axis labels (chapter names) -->
      <text v-for="(ch, i) in chapterLabels" :key="'x'+i"
        :x="padding.left + chartW * (i / Math.max(chapterLabels.length - 1, 1))"
        :y="padding.top + chartH + 30"
        text-anchor="middle" fill="rgba(255,255,255,0.35)" font-size="10"
        class="x-label"
      >{{ ch.length > 6 ? ch.slice(0, 6) + '..' : ch }}</text>

      <!-- X axis line -->
      <line :x1="padding.left" :y1="padding.top + chartH"
        :x2="padding.left + chartW" :y2="padding.top + chartH"
        stroke="rgba(255,255,255,0.1)" stroke-width="1" />
      <line :x1="padding.left" :y1="padding.top"
        :x2="padding.left" :y2="padding.top + chartH"
        stroke="rgba(255,255,255,0.1)" stroke-width="1" />
    </svg>

    <!-- Tooltip -->
    <div v-if="tooltip.visible" class="ecg-tooltip" :style="{ left: tooltip.x + 'px', top: tooltip.y + 'px' }">
      <div class="tooltip-title">{{ tooltip.chapter }}</div>
      <div class="tooltip-value">
        张力值：<strong>{{ tooltip.tension }}</strong>
      </div>
      <div class="tooltip-bar">
        <div class="tooltip-bar-fill" :style="{ width: tooltip.tension * 10 + '%', background: tensionColor(tooltip.tension) }"></div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'

interface TensionPoint {
  chapter: string
  tension: number // 1-10
  beat?: string
}

const props = defineProps<{
  data: TensionPoint[]
}>()

const containerRef = ref<HTMLDivElement>()
const svgRef = ref<SVGSVGElement>()

const svgW = 800
const svgH = 400
const padding = { top: 30, right: 30, bottom: 60, left: 50 }
const chartW = svgW - padding.left - padding.right
const chartH = svgH - padding.top - padding.bottom

const tooltip = ref({
  visible: false,
  x: 0,
  y: 0,
  chapter: '',
  tension: 0,
})

const clamp = (val: number) => Math.max(1, Math.min(10, val))

const validData = computed(() =>
  (props.data || []).map(p => ({
    chapter: p.chapter || '--',
    tension: clamp(p.tension),
    beat: p.beat || '',
  }))
)

const chapterLabels = computed(() => validData.value.map(d => d.chapter))

const points = computed(() =>
  validData.value.map((d, i) => {
    const x = padding.left + chartW * (i / Math.max(validData.value.length - 1, 1))
    const y = padding.top + chartH * (1 - (d.tension - 1) / 9)
    return { x, y, ...d }
  })
)

const smoothPath = computed(() => {
  const pts = points.value
  if (pts.length === 0) return ''
  if (pts.length === 1) return `M${pts[0].x},${pts[0].y}`

  let d = `M${pts[0].x},${pts[0].y}`
  for (let i = 0; i < pts.length - 1; i++) {
    const cp1x = pts[i].x + (pts[i + 1].x - pts[i].x) / 3
    const cp2x = pts[i].x + (pts[i + 1].x - pts[i].x) * 2 / 3
    d += ` C${cp1x},${pts[i].y} ${cp2x},${pts[i + 1].y} ${pts[i + 1].x},${pts[i + 1].y}`
  }
  return d
})

const areaPath = computed(() => {
  const lineD = smoothPath.value
  if (!lineD) return ''
  const pts = points.value
  if (pts.length === 0) return ''
  const baseY = padding.top + chartH
  return `${lineD} L${pts[pts.length - 1].x},${baseY} L${pts[0].x},${baseY} Z`
})

const beatPositions = computed(() =>
  points.value.filter(p => p.beat).map(p => ({
    x: p.x,
    y: p.y,
    label: p.beat!,
    tension: p.tension,
  }))
)

const tensionColor = (t: number) => {
  if (t >= 8) return '#ef4444'
  if (t >= 5) return '#f59e0b'
  return '#10b981'
}

const onMouseMove = (e: MouseEvent) => {
  const svg = svgRef.value
  if (!svg) return
  const rect = svg.getBoundingClientRect()
  const mx = e.clientX - rect.left
  const my = e.clientY - rect.top

  // Scale to SVG coordinates
  const scaleX = svgW / rect.width
  const scaleY = svgH / rect.height
  const svgX = mx * scaleX
  const svgY = my * scaleY

  // Find nearest point
  let nearest: typeof points.value[0] | null = null
  let minDist = Infinity
  for (const p of points.value) {
    const dist = Math.sqrt((svgX - p.x) ** 2 + (svgY - p.y) ** 2)
    if (dist < minDist && dist < 40) {
      minDist = dist
      nearest = p
    }
  }

  if (nearest) {
    tooltip.value = {
      visible: true,
      x: mx + 12,
      y: my - 60,
      chapter: nearest.chapter,
      tension: nearest.tension,
    }
  } else {
    tooltip.value.visible = false
  }
}

const onMouseLeave = () => {
  tooltip.value.visible = false
}

onMounted(() => {
  nextTick(() => {
    svgRef.value?.addEventListener('mousemove', onMouseMove)
    svgRef.value?.addEventListener('mouseleave', onMouseLeave)
  })
})

onUnmounted(() => {
  svgRef.value?.removeEventListener('mousemove', onMouseMove)
  svgRef.value?.removeEventListener('mouseleave', onMouseLeave)
})
</script>

<style scoped>
.ecg-container {
  width: 100%;
  background: rgba(10, 10, 26, 0.5);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  overflow: hidden;
  position: relative;
}

.ecg-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.ecg-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  color: #fff;
  letter-spacing: 1px;
}

.ecg-legend {
  display: flex;
  gap: 16px;
}

.ecg-legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

.ecg-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.ecg-svg {
  width: 100%;
  height: auto;
  display: block;
}

.beat-dot {
  transition: r 0.2s;
  cursor: pointer;
}

.beat-dot:hover {
  r: 9;
}

.ecg-tooltip {
  position: absolute;
  pointer-events: none;
  background: rgba(17, 17, 40, 0.95);
  border: 1px solid rgba(6, 182, 212, 0.3);
  border-radius: 8px;
  padding: 10px 14px;
  min-width: 120px;
  z-index: 10;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
}

.tooltip-title {
  font-size: 13px;
  font-weight: 500;
  color: #fff;
  margin-bottom: 4px;
}

.tooltip-value {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
}

.tooltip-value strong {
  color: #06b6d4;
  font-size: 16px;
  margin-left: 2px;
}

.tooltip-bar {
  margin-top: 6px;
  height: 4px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 2px;
  overflow: hidden;
}

.tooltip-bar-fill {
  height: 100%;
  border-radius: 2px;
  transition: width 0.3s;
}

@media (max-width: 768px) {
  .ecg-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
}
</style>
