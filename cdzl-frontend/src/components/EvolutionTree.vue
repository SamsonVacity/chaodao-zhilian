<template>
  <div class="evo-container" ref="containerRef">
    <div class="evo-header">
      <h4 class="evo-title">演化树</h4>
      <div class="evo-legend">
        <span class="evo-legend-item">
          <span class="evo-dot" style="background:#06b6d4"></span>活跃分支
        </span>
        <span class="evo-legend-item">
          <span class="evo-dot" style="background:rgba(148,163,184,0.5)"></span>已合并
        </span>
        <span class="evo-legend-item">
          <span class="evo-dot" style="background:rgba(239,68,68,0.5)"></span>已废弃
        </span>
      </div>
      <button class="evo-reset-btn" @click="resetView">重置视图</button>
    </div>
    <div class="evo-viewport" ref="viewportRef">
      <svg ref="svgRef" class="evo-svg" :style="{ transform: `scale(${zoom}) translate(${panX}px, ${panY}px)` }"
        :viewBox="`0 0 ${svgW} ${svgH}`" preserveAspectRatio="xMidYMid meet"
        @mousedown="onSvgMouseDown" @mousemove="onSvgMouseMove" @mouseup="onSvgMouseUp" @mouseleave="onSvgMouseUp">
        <defs>
          <filter id="evoGlow">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <marker id="arrowActive" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
            <polygon points="0 0, 8 3, 0 6" fill="#06b6d4" />
          </marker>
          <marker id="arrowMerged" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
            <polygon points="0 0, 8 3, 0 6" fill="rgba(148,163,184,0.5)" />
          </marker>
          <marker id="arrowDead" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
            <polygon points="0 0, 8 3, 0 6" fill="rgba(239,68,68,0.5)" />
          </marker>
        </defs>

        <!-- Edges -->
        <g v-for="(edge, i) in layoutEdges" :key="'edge'+i">
          <path :d="edgePath(edge)" fill="none"
            :stroke="edge.status === 'active' ? '#06b6d4' : edge.status === 'merged' ? 'rgba(148,163,184,0.4)' : 'rgba(239,68,68,0.3)'"
            :stroke-width="edge.status === 'active' ? 2 : 1.5"
            :stroke-dasharray="edge.status === 'dead' ? '6,3' : 'none'"
            :marker-end="edge.status === 'active' ? 'url(#arrowActive)' : edge.status === 'merged' ? 'url(#arrowMerged)' : 'url(#arrowDead)'"
          />
        </g>

        <!-- Nodes -->
        <g v-for="node in layoutNodes" :key="node.id" class="evo-node-group"
          :transform="`translate(${node.x}, ${node.y})`" @click.stop="selectNode(node)">
          <!-- Glow for active -->
          <rect v-if="node.status === 'active'"
            :x="-node.width / 2 - 6" :y="-node.height / 2 - 6"
            :width="node.width + 12" :height="node.height + 12"
            rx="10" fill="rgba(6,182,212,0.08)" filter="url(#evoGlow)" />

          <!-- Node rect -->
          <rect
            :x="-node.width / 2" :y="-node.height / 2"
            :width="node.width" :height="node.height"
            rx="8"
            :fill="node.status === 'active' ? 'rgba(6,182,212,0.15)' : 'rgba(255,255,255,0.04)'"
            :stroke="node.status === 'active' ? '#06b6d4' : 'rgba(255,255,255,0.1)'"
            :stroke-width="node.status === 'active' ? 1.5 : 1"
            class="evo-node-rect"
          />

          <!-- Node label -->
          <text text-anchor="middle" dominant-baseline="middle"
            :fill="node.status === 'active' ? '#fff' : 'rgba(255,255,255,0.55)'"
            font-size="12" font-weight="500"
          >{{ node.label.length > 10 ? node.label.slice(0, 10) + '..' : node.label }}</text>
        </g>
      </svg>

      <!-- Detail panel -->
      <div v-if="selectedNode" class="evo-detail">
        <div class="evo-detail-header">
          <h4>{{ selectedNode.label }}</h4>
          <button @click="selectedNode = null">&times;</button>
        </div>
        <div class="evo-detail-body">
          <p><strong>ID：</strong>{{ selectedNode.id }}</p>
          <p><strong>状态：</strong>
            <span :class="'status-tag status-' + selectedNode.status">{{ statusLabel(selectedNode.status) }}</span>
          </p>
          <p v-if="selectedNode.description"><strong>描述：</strong>{{ selectedNode.description }}</p>
          <p v-if="selectedNode.parentId"><strong>父节点：</strong>{{ parentLabel(selectedNode.parentId) }}</p>
          <div v-if="childLabels(selectedNode.id).length > 0" class="evo-children">
            <strong>子分支：</strong>
            <div v-for="(c, i) in childLabels(selectedNode.id)" :key="i" class="child-item">
              {{ c }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, reactive, onMounted, onUnmounted, nextTick } from 'vue'

interface EvoNode {
  id: string
  label: string
  parentId?: string
  status: 'active' | 'merged' | 'dead'
  description?: string
}

interface EvoData {
  nodes: EvoNode[]
}

const props = defineProps<{
  data: EvoData
}>()

const emit = defineEmits<{
  (e: 'nodeClick', node: EvoNode): void
}>()

const containerRef = ref<HTMLDivElement>()
const svgRef = ref<SVGSVGElement>()
const viewportRef = ref<HTMLDivElement>()
const selectedNode = ref<EvoNode | null>(null)

const svgW = 1200
const svgH = 800

// Interaction
const zoom = ref(1)
const panX = ref(0)
const panY = ref(0)
let panning = false
let panStartX = 0
let panStartY = 0
let panStartPanX = 0
let panStartPanY = 0

interface LayoutNode extends EvoNode {
  x: number
  y: number
  width: number
  height: number
  children: string[]
}

interface LayoutEdge {
  fromId: string
  toId: string
  fromX: number
  fromY: number
  toX: number
  toY: number
  status: string
}

const layoutNodes = ref<LayoutNode[]>([])
const layoutEdges = ref<LayoutEdge[]>([])

const statusLabel = (s: string) => {
  const m: Record<string, string> = { active: '活跃', merged: '已合并', dead: '已废弃' }
  return m[s] || s
}

const computeLayout = () => {
  const data = props.data
  if (!data || !data.nodes || data.nodes.length === 0) {
    layoutNodes.value = []
    layoutEdges.value = []
    return
  }

  // Build tree structure
  const nodeMap = new Map<string, EvoNode>()
  const childrenMap = new Map<string, EvoNode[]>()
  const roots: EvoNode[] = []

  data.nodes.forEach(n => {
    nodeMap.set(n.id, n)
    if (!childrenMap.has(n.id)) childrenMap.set(n.id, [])
  })

  data.nodes.forEach(n => {
    if (n.parentId && nodeMap.has(n.parentId)) {
      if (!childrenMap.has(n.parentId)) childrenMap.set(n.parentId, [])
      childrenMap.get(n.parentId)!.push(n)
    } else if (!n.parentId) {
      roots.push(n)
    }
  })

  // Find actual roots (nodes whose parent is not in the data)
  if (roots.length === 0) {
    // All nodes have parents - use the first one as root
    roots.push(data.nodes[0])
  }

  const NODE_W = 130
  const NODE_H = 40
  const H_GAP = 80
  const V_GAP = 100
  const START_X = 60
  const START_Y = 60

  const nodes: LayoutNode[] = []
  const edges: LayoutEdge[] = []

  // Assign positions using BFS
  const visited = new Set<string>()

  const assignPos = (node: EvoNode, depth: number, y: number): number => {
    if (visited.has(node.id)) return y
    visited.add(node.id)

    const children = childrenMap.get(node.id) || []
    let childY = y

    if (children.length === 0) {
      // Leaf node
      nodes.push({
        ...node,
        x: START_X + depth * (NODE_W + H_GAP),
        y: y,
        width: NODE_W,
        height: NODE_H,
        children: [],
      })
      return y + NODE_H + V_GAP
    }

    // Process children first to know their y positions
    const childPositions: Array<{ child: EvoNode; y: number }> = []
    for (const child of children) {
      const nextY = assignPos(child, depth + 1, childY)
      childPositions.push({ child, y: childY })
      childY = nextY
    }

    // Position this node at the center of its children
    const firstChildY = childPositions[0].y
    const lastChildY = childPositions[childPositions.length - 1].y
    const centerY = (firstChildY + lastChildY + NODE_H) / 2

    const nx = START_X + depth * (NODE_W + H_GAP)
    nodes.push({
      ...node,
      x: nx,
      y: centerY,
      width: NODE_W,
      height: NODE_H,
      children: children.map(c => c.id),
    })

    // Add edges
    for (const cp of childPositions) {
      const childNode = nodes.find(n => n.id === cp.child.id)
      if (childNode) {
        edges.push({
          fromId: node.id,
          toId: cp.child.id,
          fromX: nx + NODE_W / 2,
          fromY: centerY,
          toX: childNode.x - NODE_W / 2,
          toY: childNode.y,
          status: cp.child.status,
        })
      }
    }

    return childY
  }

  roots.forEach(r => {
    assignPos(r, 0, START_Y)
  })

  layoutNodes.value = nodes
  layoutEdges.value = edges
}

const edgePath = (edge: LayoutEdge) => {
  const mx = (edge.fromX + edge.toX) / 2
  return `M${edge.fromX},${edge.fromY} C${mx},${edge.fromY} ${mx},${edge.toY} ${edge.toX},${edge.toY}`
}

const selectNode = (node: LayoutNode) => {
  selectedNode.value = {
    id: node.id,
    label: node.label,
    status: node.status,
    parentId: node.parentId,
    description: node.description,
  }
  emit('nodeClick', selectedNode.value)
}

const parentLabel = (parentId: string) => {
  return layoutNodes.value.find(n => n.id === parentId)?.label || parentId
}

const childLabels = (nodeId: string) => {
  const node = layoutNodes.value.find(n => n.id === nodeId)
  if (!node || !node.children) return []
  return node.children.map(cid => layoutNodes.value.find(n => n.id === cid)?.label || cid)
}

// Zoom
const onWheel = (e: WheelEvent) => {
  e.preventDefault()
  zoom.value = Math.max(0.3, Math.min(2, zoom.value - e.deltaY * 0.001))
}

const onSvgMouseDown = (e: MouseEvent) => {
  if ((e.target as HTMLElement).closest('.evo-node-group')) return
  panning = true
  panStartX = e.clientX
  panStartY = e.clientY
  panStartPanX = panX.value
  panStartPanY = panY.value
}

const onSvgMouseMove = (e: MouseEvent) => {
  if (panning) {
    panX.value = panStartPanX + (e.clientX - panStartX) / zoom.value
    panY.value = panStartPanY + (e.clientY - panStartY) / zoom.value
  }
}

const onSvgMouseUp = () => {
  panning = false
}

const resetView = () => {
  zoom.value = 1
  panX.value = 0
  panY.value = 0
  selectedNode.value = null
}

onMounted(() => {
  nextTick(() => {
    computeLayout()
    viewportRef.value?.addEventListener('wheel', onWheel, { passive: false })
  })
})

onUnmounted(() => {
  viewportRef.value?.removeEventListener('wheel', onWheel)
})

// Recompute when data changes
import { watch } from 'vue'
watch(() => props.data, () => computeLayout(), { deep: true })
</script>

<style scoped>
.evo-container {
  width: 100%;
  background: rgba(10, 10, 26, 0.5);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  overflow: hidden;
  position: relative;
}

.evo-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-wrap: wrap;
}

.evo-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  color: #fff;
  letter-spacing: 1px;
}

.evo-legend {
  display: flex;
  gap: 16px;
  margin-left: auto;
}

.evo-legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

.evo-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.evo-reset-btn {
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

.evo-reset-btn:hover {
  background: rgba(255, 255, 255, 0.1);
  border-color: #06b6d4;
  color: #06b6d4;
}

.evo-viewport {
  width: 100%;
  height: 500px;
  overflow: hidden;
  position: relative;
}

.evo-svg {
  width: 100%;
  height: 100%;
  transform-origin: 0 0;
  transition: none;
  cursor: grab;
}

.evo-svg:active {
  cursor: grabbing;
}

.evo-node-group {
  cursor: pointer;
}

.evo-node-rect {
  transition: stroke 0.2s, fill 0.2s;
}

.evo-node-group:hover .evo-node-rect {
  stroke: #06b6d4 !important;
  fill: rgba(6, 182, 212, 0.12) !important;
}

.evo-detail {
  position: absolute;
  bottom: 16px;
  left: 16px;
  width: 280px;
  max-height: 240px;
  overflow-y: auto;
  background: rgba(17, 17, 40, 0.95);
  border: 1px solid rgba(6, 182, 212, 0.2);
  border-radius: 10px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  z-index: 5;
}

.evo-detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.evo-detail-header h4 {
  margin: 0;
  font-size: 14px;
  color: #fff;
  font-weight: 500;
}

.evo-detail-header button {
  background: none;
  border: none;
  color: rgba(255, 255, 255, 0.4);
  font-size: 20px;
  cursor: pointer;
  padding: 0 4px;
  line-height: 1;
}

.evo-detail-header button:hover {
  color: #e94560;
}

.evo-detail-body {
  padding: 10px 14px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.6);
  line-height: 1.8;
}

.evo-detail-body p {
  margin: 0 0 6px;
}

.evo-detail-body strong {
  color: rgba(255, 255, 255, 0.8);
  margin-right: 4px;
}

.status-tag {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 4px;
  font-size: 11px;
}

.status-active {
  background: rgba(6, 182, 212, 0.15);
  color: #06b6d4;
  border: 1px solid rgba(6, 182, 212, 0.3);
}

.status-merged {
  background: rgba(148, 163, 184, 0.15);
  color: #94a3b8;
  border: 1px solid rgba(148, 163, 184, 0.3);
}

.status-dead {
  background: rgba(239, 68, 68, 0.15);
  color: #ef4444;
  border: 1px solid rgba(239, 68, 68, 0.3);
}

.evo-children {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.child-item {
  padding: 2px 0;
  padding-left: 12px;
  color: rgba(255, 255, 255, 0.5);
}

.child-item::before {
  content: '├ ';
  color: rgba(6, 182, 212, 0.4);
}

@media (max-width: 768px) {
  .evo-detail {
    width: 240px;
    left: 8px;
    bottom: 8px;
  }

  .evo-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
}
</style>
