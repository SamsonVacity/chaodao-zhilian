/**
 * Node Editor Store — PlotPilot workflow node editor state
 * Manages node editing, drag operations, and canvas state
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface EditorNode {
  id: string
  label: string
  type: string
  x: number
  y: number
  width: number
  height: number
  config: Record<string, any>
  isSelected: boolean
  isEditing: boolean
}

export interface EditorConnection {
  id: string
  sourceId: string
  targetId: string
  sourceHandle: string
  targetHandle: string
  label?: string
}

export interface EditorState {
  mode: 'select' | 'drag' | 'connect' | 'pan'
  zoom: number
  offsetX: number
  offsetY: number
  gridSize: number
  snapToGrid: boolean
}

export const useNodeEditorStore = defineStore('plot-node-editor', () => {
  const nodes = ref<EditorNode[]>([])
  const connections = ref<EditorConnection[]>([])
  const editorState = ref<EditorState>({
    mode: 'select',
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    gridSize: 20,
    snapToGrid: true,
  })

  const selectedNodeIds = ref<Set<string>>(new Set())
  const editingNodeId = ref<string | null>(null)
  const connectingFrom = ref<{ nodeId: string; handleId: string } | null>(null)

  // Computed
  const selectedNodes = computed(() =>
    nodes.value.filter(n => selectedNodeIds.value.has(n.id))
  )

  const editingNode = computed(() =>
    editingNodeId.value ? nodes.value.find(n => n.id === editingNodeId.value) : null
  )

  const nodeCount = computed(() => nodes.value.length)
  const connectionCount = computed(() => connections.value.length)

  // Node CRUD
  function addNode(node: EditorNode) {
    nodes.value.push(node)
  }

  function removeNode(nodeId: string) {
    nodes.value = nodes.value.filter(n => n.id !== nodeId)
    connections.value = connections.value.filter(
      c => c.sourceId !== nodeId && c.targetId !== nodeId
    )
    selectedNodeIds.value.delete(nodeId)
    if (editingNodeId.value === nodeId) editingNodeId.value = null
  }

  function updateNode(nodeId: string, updates: Partial<EditorNode>) {
    const node = nodes.value.find(n => n.id === nodeId)
    if (node) Object.assign(node, updates)
  }

  function moveNode(nodeId: string, x: number, y: number) {
    const node = nodes.value.find(n => n.id === nodeId)
    if (node) {
      if (editorState.value.snapToGrid) {
        const g = editorState.value.gridSize
        node.x = Math.round(x / g) * g
        node.y = Math.round(y / g) * g
      } else {
        node.x = x
        node.y = y
      }
    }
  }

  // Connection CRUD
  function addConnection(conn: EditorConnection) {
    connections.value.push(conn)
  }

  function removeConnection(connId: string) {
    connections.value = connections.value.filter(c => c.id !== connId)
  }

  // Selection
  function selectNode(nodeId: string, multi = false) {
    if (!multi) selectedNodeIds.value.clear()
    selectedNodeIds.value.add(nodeId)
  }

  function deselectAll() {
    selectedNodeIds.value.clear()
    editingNodeId.value = null
  }

  function toggleSelectNode(nodeId: string) {
    if (selectedNodeIds.value.has(nodeId)) {
      selectedNodeIds.value.delete(nodeId)
    } else {
      selectedNodeIds.value.add(nodeId)
    }
  }

  // Editing
  function startEditing(nodeId: string) {
    editingNodeId.value = nodeId
  }

  function stopEditing() {
    editingNodeId.value = null
  }

  // Connection mode
  function startConnecting(nodeId: string, handleId: string) {
    connectingFrom.value = { nodeId, handleId }
    editorState.value.mode = 'connect'
  }

  function cancelConnecting() {
    connectingFrom.value = null
    editorState.value.mode = 'select'
  }

  // View state
  function setZoom(zoom: number) {
    editorState.value.zoom = Math.max(0.1, Math.min(3, zoom))
  }

  function pan(dx: number, dy: number) {
    editorState.value.offsetX += dx
    editorState.value.offsetY += dy
  }

  function setMode(mode: EditorState['mode']) {
    editorState.value.mode = mode
    if (mode !== 'connect') connectingFrom.value = null
  }

  function fitView(padding = 50) {
    if (nodes.value.length === 0) return
    const xs = nodes.value.map(n => n.x)
    const ys = nodes.value.map(n => n.y)
    const minX = Math.min(...xs) - padding
    const minY = Math.min(...ys) - padding
    const maxX = Math.max(...xs) + padding
    const maxY = Math.max(...ys) + padding
    editorState.value.offsetX = -minX
    editorState.value.offsetY = -minY
  }

  function reset() {
    nodes.value = []
    connections.value = []
    selectedNodeIds.value.clear()
    editingNodeId.value = null
    connectingFrom.value = null
    editorState.value = {
      mode: 'select', zoom: 1, offsetX: 0, offsetY: 0,
      gridSize: 20, snapToGrid: true,
    }
  }

  return {
    nodes, connections, editorState,
    selectedNodeIds, editingNodeId, connectingFrom,
    selectedNodes, editingNode, nodeCount, connectionCount,
    addNode, removeNode, updateNode, moveNode,
    addConnection, removeConnection,
    selectNode, deselectAll, toggleSelectNode,
    startEditing, stopEditing,
    startConnecting, cancelConnecting,
    setZoom, pan, setMode, fitView, reset,
  }
})
