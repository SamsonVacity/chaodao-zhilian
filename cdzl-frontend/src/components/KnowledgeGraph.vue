<template>
  <div class="kg-container" ref="containerRef">
    <div class="kg-controls">
      <div class="kg-filters">
        <label v-for="f in entityTypes" :key="f.key" class="kg-filter-item">
          <input type="checkbox" :checked="f.active" @change="toggleFilter(f.key)" />
          <span class="filter-color" :style="{ background: f.color }"></span>
          <span>{{ f.label }}</span>
        </label>
      </div>
      <div class="kg-legend">
        <span v-for="r in relationTypes" :key="r.key" class="legend-item">
          <span class="legend-line" :style="{ background: r.color }"></span>
          {{ r.label }}
        </span>
      </div>
      <button class="kg-reset-btn" @click="resetView">重置视图</button>
    </div>
    <canvas ref="canvasRef" class="kg-canvas" @mousedown="onMouseDown" @mousemove="onMouseMove" @mouseup="onMouseUp" @mouseleave="onMouseUp" @wheel="onWheel" @click="onClick"></canvas>
    <div v-if="selectedNode" class="kg-detail-panel">
      <div class="detail-header">
        <h4>{{ selectedNode.label }}</h4>
        <button class="detail-close" @click="selectedNode = null">&times;</button>
      </div>
      <div class="detail-body">
        <p><strong>类型：</strong>{{ entityTypeLabel(selectedNode.type) }}</p>
        <p><strong>ID：</strong>{{ selectedNode.id }}</p>
        <p v-if="selectedNode.description"><strong>描述：</strong>{{ selectedNode.description }}</p>
        <div v-if="nodeRelations.length > 0" class="detail-relations">
          <p><strong>关联：</strong></p>
          <div v-for="(r, i) in nodeRelations" :key="i" class="detail-rel-item">
            <span class="rel-type-tag" :style="{ borderColor: relationColor(r.type) }">{{ r.type }}</span>
            <span>{{ r.targetLabel }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted, watch, nextTick } from 'vue'

interface GraphNode {
  id: string
  label: string
  type: string
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  color: string
  description?: string
}

interface GraphEdge {
  sourceId: string
  targetId: string
  type: string
  color: string
}

interface GraphData {
  nodes: Array<{
    id: string
    label: string
    type: string
    description?: string
  }>
  edges: Array<{
    sourceId: string
    targetId: string
    type: string
  }>
}

const props = defineProps<{
  data: GraphData
}>()

const emit = defineEmits<{
  (e: 'nodeClick', node: any): void
}>()

const containerRef = ref<HTMLDivElement>()
const canvasRef = ref<HTMLCanvasElement>()
const selectedNode = ref<GraphNode | null>(null)
const nodeRelations = ref<Array<{ type: string; targetLabel: string }>>([])

const entityTypes = reactive([
  { key: 'character', label: '角色', color: '#06b6d4', active: true },
  { key: 'location', label: '地点', color: '#10b981', active: true },
  { key: 'prop', label: '道具', color: '#f59e0b', active: true },
  { key: 'event', label: '事件', color: '#8b5cf6', active: true },
  { key: 'concept', label: '概念', color: '#ec4899', active: true },
])

const relationTypes = [
  { key: 'knows', label: '认识', color: '#06b6d4' },
  { key: 'located_at', label: '位于', color: '#10b981' },
  { key: 'owns', label: '拥有', color: '#f59e0b' },
  { key: 'participates', label: '参与', color: '#8b5cf6' },
  { key: 'related', label: '相关', color: '#94a3b8' },
  { key: 'enemy', label: '敌对', color: '#ef4444' },
  { key: 'family', label: '亲属', color: '#f97316' },
]

const entityTypeLabel = (type: string) => {
  const found = entityTypes.find(t => t.key === type)
  return found ? found.label : type
}

const relationColor = (type: string) => {
  const found = relationTypes.find(t => t.key === type)
  return found ? found.color : '#94a3b8'
}

// Force simulation state
const nodes = ref<GraphNode[]>([])
const edges = ref<GraphEdge[]>([])

let ctx: CanvasRenderingContext2D | null = null
let W = 0, H = 0
let animFrame = 0

// Interaction state
let dragging = false
let dragNode: GraphNode | null = null
let offsetX = 0, offsetY = 0
let panX = 0, panY = 0
let panning = false
let panStartX = 0, panStartY = 0
let panStartPanX = 0, panStartPanY = 0
let zoom = 1
let targetZoom = 1

const initGraph = () => {
  const c = canvasRef.value
  if (!c) return
  ctx = c.getContext('2d')

  const rect = c.parentElement!.getBoundingClientRect()
  W = c.width = rect.width
  H = c.height = rect.height

  buildGraph()
}

const buildGraph = () => {
  const data = props.data
  if (!data) return

  const cx = W / 2
  const cy = H / 2
  const spread = Math.min(W, H) * 0.35

  const nodeMap = new Map<string, GraphNode>()

  data.nodes.forEach((n, i) => {
    const angle = (i / Math.max(data.nodes.length, 1)) * Math.PI * 2
    const r = spread * (0.4 + Math.random() * 0.6)
    const eType = entityTypes.find(t => t.key === n.type)
    nodeMap.set(n.id, {
      id: n.id,
      label: n.label,
      type: n.type,
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      vx: 0,
      vy: 0,
      radius: 28,
      color: eType ? eType.color : '#94a3b8',
      description: n.description,
    })
  })

  edges.value = data.edges.map(e => ({
    sourceId: e.sourceId,
    targetId: e.targetId,
    type: e.type,
    color: relationColor(e.type),
  }))

  nodes.value = Array.from(nodeMap.values())
}

// Force simulation tick
const REPULSION = 8000
const ATTRACTION = 0.005
const DAMPING = 0.85

const tick = () => {
  const ns = nodes.value
  if (ns.length === 0) return

  // Repulsion between all nodes
  for (let i = 0; i < ns.length; i++) {
    for (let j = i + 1; j < ns.length; j++) {
      const dx = ns[i].x - ns[j].x
      const dy = ns[i].y - ns[j].y
      const dist = Math.sqrt(dx * dx + dy * dy) || 1
      const force = REPULSION / (dist * dist)
      const fx = (dx / dist) * force
      const fy = (dy / dist) * force
      ns[i].vx += fx
      ns[i].vy += fy
      ns[j].vx -= fx
      ns[j].vy -= fy
    }
  }

  // Attraction along edges
  edges.value.forEach(e => {
    const s = ns.find(n => n.id === e.sourceId)
    const t = ns.find(n => n.id === e.targetId)
    if (!s || !t) return
    const dx = t.x - s.x
    const dy = t.y - s.y
    const dist = Math.sqrt(dx * dx + dy * dy) || 1
    const force = dist * ATTRACTION
    const fx = (dx / dist) * force
    const fy = (dy / dist) * force
    s.vx += fx
    s.vy += fy
    t.vx -= fx
    t.vy -= fy
  })

  // Center gravity
  const cx = W / 2 + panX
  const cy = H / 2 + panY
  ns.forEach(n => {
    n.vx += (cx - n.x) * 0.001
    n.vy += (cy - n.y) * 0.001
    n.vx *= DAMPING
    n.vy *= DAMPING
    n.x += n.vx
    n.y += n.vy
  })
}

const draw = () => {
  const c = canvasRef.value
  if (!c || !ctx) return
  ctx.clearRect(0, 0, W, H)

  // Smooth zoom
  zoom += (targetZoom - zoom) * 0.1

  ctx.save()
  ctx.translate(W / 2, H / 2)
  ctx.scale(zoom, zoom)
  ctx.translate(-W / 2, -H / 2)

  // Draw edges
  edges.value.forEach(e => {
    const s = nodes.value.find(n => n.id === e.sourceId)
    const t = nodes.value.find(n => n.id === e.targetId)
    if (!s || !t) return
    if (!isNodeVisible(s) || !isNodeVisible(t)) return

    ctx!.beginPath()
    ctx!.moveTo(s.x, s.y)
    ctx!.lineTo(t.x, t.y)
    ctx!.strokeStyle = e.color + '44'
    ctx!.lineWidth = 1.5
    ctx!.stroke()

    // Arrow at midpoint
    const mx = (s.x + t.x) / 2
    const my = (s.y + t.y) / 2
    const angle = Math.atan2(t.y - s.y, t.x - s.x)
    const arrowSize = 6
    ctx!.fillStyle = e.color + '88'
    ctx!.beginPath()
    ctx!.moveTo(mx, my)
    ctx!.lineTo(
      mx - arrowSize * Math.cos(angle - Math.PI / 6),
      my - arrowSize * Math.sin(angle - Math.PI / 6)
    )
    ctx!.lineTo(
      mx - arrowSize * Math.cos(angle + Math.PI / 6),
      my - arrowSize * Math.sin(angle + Math.PI / 6)
    )
    ctx!.closePath()
    ctx!.fill()
  })

  // Draw nodes
  nodes.value.forEach(n => {
    if (!isNodeVisible(n)) return

    const isSelected = selectedNode.value?.id === n.id

    // Glow
    if (isSelected) {
      const glow = ctx!.createRadialGradient(n.x, n.y, n.radius * 0.5, n.x, n.y, n.radius * 2)
      glow.addColorStop(0, n.color + '44')
      glow.addColorStop(1, 'transparent')
      ctx!.beginPath()
      ctx!.arc(n.x, n.y, n.radius * 2, 0, Math.PI * 2)
      ctx!.fillStyle = glow
      ctx!.fill()
    }

    // Node circle
    ctx!.beginPath()
    ctx!.arc(n.x, n.y, n.radius, 0, Math.PI * 2)
    const grad = ctx!.createRadialGradient(n.x - n.radius * 0.3, n.y - n.radius * 0.3, 0, n.x, n.y, n.radius)
    grad.addColorStop(0, n.color + 'cc')
    grad.addColorStop(1, n.color + '66')
    ctx!.fillStyle = grad
    ctx!.fill()
    ctx!.strokeStyle = isSelected ? '#fff' : n.color + 'aa'
    ctx!.lineWidth = isSelected ? 2.5 : 1.5
    ctx!.stroke()

    // Icon based on type
    ctx!.font = '14px sans-serif'
    ctx!.textAlign = 'center'
    ctx!.textBaseline = 'middle'
    const icon = getNodeIcon(n.type)
    ctx!.fillStyle = '#fff'
    ctx!.fillText(icon, n.x, n.y)

    // Label
    ctx!.font = '11px sans-serif'
    ctx!.fillStyle = 'rgba(255,255,255,0.85)'
    ctx!.fillText(n.label.length > 6 ? n.label.slice(0, 6) + '..' : n.label, n.x, n.y + n.radius + 14)
  })

  ctx.restore()
}

const getNodeIcon = (type: string) => {
  const icons: Record<string, string> = {
    character: '👤',
    location: '📍',
    prop: '🔧',
    event: '⚡',
    concept: '💡',
  }
  return icons[type] || '●'
}

const isNodeVisible = (n: GraphNode) => {
  return entityTypes.find(t => t.key === n.type)?.active ?? true
}

const toggleFilter = (key: string) => {
  const ft = entityTypes.find(t => t.key === key)
  if (ft) ft.active = !ft.active
}

const resetView = () => {
  panX = 0
  panY = 0
  targetZoom = 1
  selectedNode.value = null
  buildGraph()
}

// Mouse interactions
const getMousePos = (e: MouseEvent) => {
  const c = canvasRef.value
  if (!c) return { x: 0, y: 0 }
  const rect = c.getBoundingClientRect()
  return {
    x: (e.clientX - rect.left - W / 2) / zoom + W / 2,
    y: (e.clientY - rect.top - H / 2) / zoom + H / 2,
  }
}

const findNodeAt = (x: number, y: number): GraphNode | null => {
  for (let i = nodes.value.length - 1; i >= 0; i--) {
    const n = nodes.value[i]
    if (!isNodeVisible(n)) continue
    const dx = x - n.x
    const dy = y - n.y
    if (dx * dx + dy * dy <= (n.radius + 4) * (n.radius + 4)) {
      return n
    }
  }
  return null
}

const onMouseDown = (e: MouseEvent) => {
  const pos = getMousePos(e)
  const node = findNodeAt(pos.x, pos.y)
  if (node) {
    dragging = true
    dragNode = node
    offsetX = node.x - pos.x
    offsetY = node.y - pos.y
  } else {
    panning = true
    panStartX = e.clientX
    panStartY = e.clientY
    panStartPanX = panX
    panStartPanY = panY
  }
}

const onMouseMove = (e: MouseEvent) => {
  if (dragging && dragNode) {
    const pos = getMousePos(e)
    dragNode.x = pos.x + offsetX
    dragNode.y = pos.y + offsetY
  } else if (panning) {
    const dx = e.clientX - panStartX
    const dy = e.clientY - panStartY
    panX = panStartPanX + dx
    panY = panStartPanY + dy
  }

  // Cursor style
  const pos = getMousePos(e)
  const node = findNodeAt(pos.x, pos.y)
  if (canvasRef.value) {
    canvasRef.value.style.cursor = node ? 'pointer' : panning ? 'grabbing' : 'grab'
  }
}

const onMouseUp = () => {
  dragging = false
  dragNode = null
  panning = false
  if (canvasRef.value) {
    canvasRef.value.style.cursor = 'grab'
  }
}

const onWheel = (e: WheelEvent) => {
  e.preventDefault()
  const delta = e.deltaY > 0 ? 0.9 : 1.1
  targetZoom = Math.max(0.3, Math.min(3, targetZoom * delta))
}

const onClick = (e: MouseEvent) => {
  const pos = getMousePos(e)
  const node = findNodeAt(pos.x, pos.y)
  if (node) {
    selectedNode.value = node
    // Find relations for this node
    nodeRelations.value = edges.value
      .filter(ed => ed.sourceId === node.id || ed.targetId === node.id)
      .map(ed => {
        const targetId = ed.sourceId === node.id ? ed.targetId : ed.sourceId
        const target = nodes.value.find(n => n.id === targetId)
        return { type: ed.type, targetLabel: target?.label || targetId }
      })
    emit('nodeClick', { id: node.id, label: node.label, type: node.type })
  }
}

const animate = () => {
  tick()
  draw()
  animFrame = requestAnimationFrame(animate)
}

const handleResize = () => {
  const c = canvasRef.value
  if (!c) return
  const rect = c.parentElement!.getBoundingClientRect()
  W = c.width = rect.width
  H = c.height = rect.height
}

watch(() => props.data, () => {
  buildGraph()
}, { deep: true })

onMounted(() => {
  nextTick(() => {
    initGraph()
    animFrame = requestAnimationFrame(animate)
    window.addEventListener('resize', handleResize)
  })
})

onUnmounted(() => {
  cancelAnimationFrame(animFrame)
  window.removeEventListener('resize', handleResize)
})
</script>

<style scoped>
.kg-container {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 500px;
  background: rgba(10, 10, 26, 0.5);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.kg-controls {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 16px;
  background: rgba(10, 10, 26, 0.8);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-wrap: wrap;
  z-index: 2;
}

.kg-filters {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.kg-filter-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
  user-select: none;
}

.kg-filter-item input {
  accent-color: #06b6d4;
  cursor: pointer;
}

.filter-color {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.kg-legend {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-left: auto;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.5);
}

.legend-line {
  display: inline-block;
  width: 16px;
  height: 3px;
  border-radius: 2px;
}

.kg-reset-btn {
  padding: 4px 12px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
  color: rgba(255, 255, 255, 0.6);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}

.kg-reset-btn:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: #06b6d4;
  color: #06b6d4;
}

.kg-canvas {
  flex: 1;
  width: 100%;
  cursor: grab;
}

.kg-detail-panel {
  position: absolute;
  top: 56px;
  right: 12px;
  width: 260px;
  max-height: calc(100% - 80px);
  overflow-y: auto;
  background: rgba(17, 17, 40, 0.95);
  border: 1px solid rgba(6, 182, 212, 0.2);
  border-radius: 10px;
  padding: 0;
  z-index: 5;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
}

.detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.detail-header h4 {
  margin: 0;
  font-size: 15px;
  color: #fff;
  font-weight: 500;
}

.detail-close {
  background: none;
  border: none;
  color: rgba(255, 255, 255, 0.4);
  font-size: 20px;
  cursor: pointer;
  padding: 0 4px;
  line-height: 1;
}

.detail-close:hover {
  color: #e94560;
}

.detail-body {
  padding: 12px 16px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.65);
  line-height: 1.8;
}

.detail-body p {
  margin: 0 0 8px;
}

.detail-body strong {
  color: rgba(255, 255, 255, 0.8);
  margin-right: 4px;
}

.detail-relations {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.detail-rel-item {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.rel-type-tag {
  display: inline-block;
  padding: 1px 8px;
  border: 1px solid;
  border-radius: 4px;
  font-size: 11px;
  white-space: nowrap;
}

@media (max-width: 768px) {
  .kg-detail-panel {
    width: 220px;
    right: 4px;
  }

  .kg-controls {
    padding: 8px 12px;
    gap: 8px;
  }
}
</style>
