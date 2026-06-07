<template>
  <canvas ref="canvasRef" class="sparkline" :width="width" :height="height"></canvas>
</template>

<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'

const props = defineProps<{
  data: number[]
  color?: string
  width?: number
  height?: number
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)

function draw() {
  const canvas = canvasRef.value
  if (!canvas || !props.data.length) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const w = canvas.width
  const h = canvas.height
  const dpr = window.devicePixelRatio || 1

  canvas.width = w * dpr
  canvas.height = h * dpr
  canvas.style.width = w + 'px'
  canvas.style.height = h + 'px'
  ctx.scale(dpr, dpr)

  ctx.clearRect(0, 0, w, h)

  const points = props.data
  const max = 100
  const stepX = w / (points.length - 1 || 1)

  // Fill gradient
  const gradient = ctx.createLinearGradient(0, 0, 0, h)
  const color = props.color || '#6366F1'
  gradient.addColorStop(0, color + '40')
  gradient.addColorStop(1, color + '00')

  ctx.beginPath()
  ctx.moveTo(0, h)
  points.forEach((v, i) => {
    const x = i * stepX
    const y = h - (v / max) * h * 0.9
    if (i === 0) ctx.lineTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.lineTo(w, h)
  ctx.closePath()
  ctx.fillStyle = gradient
  ctx.fill()

  // Line
  ctx.beginPath()
  points.forEach((v, i) => {
    const x = i * stepX
    const y = h - (v / max) * h * 0.9
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.stroke()
}

watch(() => props.data, draw, { deep: true })
onMounted(draw)
</script>

<style scoped>
.sparkline {
  display: block;
  width: 100%;
  opacity: 0.8;
}
</style>
