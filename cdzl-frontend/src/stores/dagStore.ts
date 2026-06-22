/**
 * DAG Store — PlotPilot workflow DAG state management
 * Manages DAG nodes, edges, selection, and execution state
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface DAGNode {
  id: string
  label: string
  type: string
  status: 'idle' | 'running' | 'completed' | 'failed' | 'skipped'
  x: number
  y: number
  width?: number
  height?: number
  config?: Record<string, any>
  error?: string
  duration?: number
}

export interface DAGEdge {
  id: string
  source: string
  target: string
  label?: string
  condition?: string
}

export interface DAGRun {
  id: string
  novelId: string
  dagId: string
  status: 'idle' | 'running' | 'paused' | 'completed' | 'failed'
  currentNodeId?: string
  progress: number
  startedAt?: string
  completedAt?: string
  error?: string
}

export const useDagStore = defineStore('plot-dag', () => {
  // DAG data
  const dagId = ref<string>('')
  const novelId = ref<string>('')
  const nodes = ref<DAGNode[]>([])
  const edges = ref<DAGEdge[]>([])
  const currentRun = ref<DAGRun | null>(null)

  // Selection
  const selectedNodeId = ref<string | null>(null)
  const selectedEdgeId = ref<string | null>(null)

  // Execution
  const isRunning = ref(false)
  const sseConnected = ref(false)

  // Computed
  const selectedNode = computed(() =>
    nodes.value.find(n => n.id === selectedNodeId.value) || null
  )

  const nodeCount = computed(() => nodes.value.length)
  const completedCount = computed(() =>
    nodes.value.filter(n => n.status === 'completed').length
  )
  const failedCount = computed(() =>
    nodes.value.filter(n => n.status === 'failed').length
  )

  const progress = computed(() =>
    nodeCount.value > 0
      ? Math.round((completedCount.value / nodeCount.value) * 100)
      : 0
  )

  const upstreamNodes = computed(() => {
    if (!selectedNodeId.value) return []
    const nodeIds = new Set<string>()
    const queue = [selectedNodeId.value]
    while (queue.length) {
      const current = queue.shift()!
      edges.value
        .filter(e => e.target === current)
        .forEach(e => {
          if (!nodeIds.has(e.source)) {
            nodeIds.add(e.source)
            queue.push(e.source)
          }
        })
    }
    return nodes.value.filter(n => nodeIds.has(n.id))
  })

  // Actions
  function setDAG(id: string, nid: string, n: DAGNode[], e: DAGEdge[]) {
    dagId.value = id
    novelId.value = nid
    nodes.value = n
    edges.value = e
  }

  function addNode(node: DAGNode) {
    nodes.value.push(node)
  }

  function updateNodeStatus(nodeId: string, status: DAGNode['status'], error?: string) {
    const node = nodes.value.find(n => n.id === nodeId)
    if (node) {
      node.status = status
      if (error) node.error = error
    }
  }

  function selectNode(nodeId: string | null) {
    selectedNodeId.value = nodeId
    selectedEdgeId.value = null
  }

  function selectEdge(edgeId: string | null) {
    selectedEdgeId.value = edgeId
    selectedNodeId.value = null
  }

  function setRun(run: DAGRun | null) {
    currentRun.value = run
    isRunning.value = run?.status === 'running'
  }

  function setSSEConnected(connected: boolean) {
    sseConnected.value = connected
  }

  function reset() {
    dagId.value = ''
    novelId.value = ''
    nodes.value = []
    edges.value = []
    currentRun.value = null
    selectedNodeId.value = null
    selectedEdgeId.value = null
    isRunning.value = false
    sseConnected.value = false
  }

  return {
    dagId, novelId, nodes, edges, currentRun,
    selectedNodeId, selectedEdgeId,
    isRunning, sseConnected,
    selectedNode, nodeCount, completedCount, failedCount, progress, upstreamNodes,
    setDAG, addNode, updateNodeStatus, selectNode, selectEdge,
    setRun, setSSEConnected, reset,
  }
})
