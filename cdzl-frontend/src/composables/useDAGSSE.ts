/**
 * useDAGSSE — PlotPilot DAG SSE real-time push composable
 * Connects to SSE endpoint for live DAG workflow updates
 */
import { ref, onUnmounted } from 'vue'
import { useDagStore } from '@/stores/dagStore'

export interface DAGSSEEvent {
  type: 'node_update' | 'edge_update' | 'run_progress' | 'run_complete' | 'run_error' | 'heartbeat'
  data: any
  timestamp: string
}

export interface UseDAGSSEOptions {
  onNodeUpdate?: (nodeId: string, status: string, data?: any) => void
  onRunComplete?: (runId: string) => void
  onRunError?: (runId: string, error: string) => void
  onError?: (error: Event) => void
}

export function useDAGSSE(novelId: string, dagId: string, options: UseDAGSSEOptions = {}) {
  const connected = ref(false)
  const lastEvent = ref<DAGSSEEvent | null>(null)
  const eventCount = ref(0)
  const reconnectAttempts = ref(0)

  let eventSource: EventSource | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  const MAX_RECONNECT_DELAY = 30000

  function getSSEUrl(): string {
    // Build SSE URL from API base
    const base = import.meta.env.VITE_API_URL || window.location.origin
    return `${base}/api/v1/plot/engine/sse/dag/${novelId}/${dagId}`
  }

  function connect() {
    if (eventSource) return
    
    const dagStore = useDagStore()
    dagStore.setSSEConnected(false)

    try {
      const url = getSSEUrl()
      eventSource = new EventSource(url)

      eventSource.onopen = () => {
        connected.value = true
        reconnectAttempts.value = 0
        dagStore.setSSEConnected(true)
      }

      eventSource.addEventListener('node_update', (e: MessageEvent) => {
        try {
          const payload = JSON.parse(e.data)
          lastEvent.value = { type: 'node_update', data: payload, timestamp: new Date().toISOString() }
          eventCount.value++
          dagStore.updateNodeStatus(payload.nodeId, payload.status, payload.error)
          options.onNodeUpdate?.(payload.nodeId, payload.status, payload)
        } catch {}
      })

      eventSource.addEventListener('run_progress', (e: MessageEvent) => {
        try {
          const payload = JSON.parse(e.data)
          lastEvent.value = { type: 'run_progress', data: payload, timestamp: new Date().toISOString() }
          eventCount.value++
          if (payload.currentNodeId) {
            dagStore.selectNode(payload.currentNodeId)
          }
        } catch {}
      })

      eventSource.addEventListener('run_complete', (e: MessageEvent) => {
        try {
          const payload = JSON.parse(e.data)
          lastEvent.value = { type: 'run_complete', data: payload, timestamp: new Date().toISOString() }
          eventCount.value++
          dagStore.setSSEConnected(false)
          options.onRunComplete?.(payload.runId)
        } catch {}
      })

      eventSource.addEventListener('run_error', (e: MessageEvent) => {
        try {
          const payload = JSON.parse(e.data)
          lastEvent.value = { type: 'run_error', data: payload, timestamp: new Date().toISOString() }
          eventCount.value++
          dagStore.setSSEConnected(false)
          options.onRunError?.(payload.runId, payload.error)
        } catch {}
      })

      eventSource.addEventListener('heartbeat', () => {
        // Keep alive, no action needed
      })

      eventSource.onerror = (err: Event) => {
        connected.value = false
        dagStore.setSSEConnected(false)
        disconnect()
        attemptReconnect()
        options.onError?.(err)
      }
    } catch (err) {
      console.error('[useDAGSSE] Connection failed:', err)
      attemptReconnect()
    }
  }

  function disconnect() {
    if (eventSource) {
      eventSource.close()
      eventSource = null
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    connected.value = false
  }

  function attemptReconnect() {
    if (reconnectTimer) return
    const delayMs = Math.min(1000 * Math.pow(2, reconnectAttempts.value), MAX_RECONNECT_DELAY)
    reconnectAttempts.value++
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, delayMs)
  }

  function send(message: any) {
    if (eventSource && eventSource.readyState === EventSource.OPEN) {
      // SSE is one-way; use separate fetch for sending
      const base = import.meta.env.VITE_API_URL || window.location.origin
      fetch(`${base}/api/v1/plot/engine/sse/dag/${novelId}/${dagId}/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
      }).catch(() => {})
    }
  }

  onUnmounted(() => {
    disconnect()
  })

  return {
    connected, lastEvent, eventCount,
    connect, disconnect, send,
  }
}
