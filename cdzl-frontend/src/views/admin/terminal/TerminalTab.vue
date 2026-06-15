<!--
  单个终端标签页
  使用 xterm.js 渲染终端，通过 WebSocket 连接 SSH
-->
<template>
  <div
    ref="containerRef"
    class="terminal-tab"
    :class="{ active }"
    :style="{ display: active ? 'block' : 'none' }"
  >
    <div v-if="showReconnect" class="reconnect-overlay">
      <div class="reconnect-content">
        <el-icon :size="32" color="#E2A03F"><WarningFilled /></el-icon>
        <p>{{ reconnectMessage }}</p>
        <el-button type="primary" @click="manualReconnect" :loading="reconnecting">
          重新连接
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, inject } from 'vue'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebglAddon } from '@xterm/addon-webgl'
import { SearchAddon } from '@xterm/addon-search'
import '@xterm/xterm/css/xterm.css'
import { buildSshWsUrl, getAuthToken } from '@/api/terminal'
import { translateBackendMessage } from '@/utils/api-error'
import { WarningFilled } from '@element-plus/icons-vue'

interface Tab {
  id: string
  name: string
  hostname: string
  port: number
  username: string
  hostId: string
  status: 'connecting' | 'connected' | 'disconnected' | 'error'
}

const props = defineProps<{
  tab: Tab
  active: boolean
}>()

const containerRef = ref<HTMLDivElement>()
const updateTabStatus = inject<(tabId: string, status: Tab['status']) => void>('updateTabStatus')
const showReconnect = ref(false)
const reconnectMessage = ref('')
const reconnecting = ref(false)

let terminal: Terminal | null = null
let fitAddon: FitAddon | null = null
let searchAddon: SearchAddon | null = null
let ws: WebSocket | null = null
let resizeObserver: ResizeObserver | null = null
let reconnectAttempts = 0
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let manualClose = false
let sessionId = `tab-${props.tab.id}-${Date.now()}`
let pingInterval: ReturnType<typeof setInterval> | null = null
let lastActivity = Date.now()
let visibilityHandler: (() => void) | null = null
let connecting = false

const MAX_RECONNECT_ATTEMPTS = 10
const BASE_RECONNECT_DELAY = 1000
const PING_INTERVAL = 25000
const PONG_TIMEOUT = 5000
let pongTimer: ReturnType<typeof setTimeout> | null = null
let pongReceived = true

const THEME = {
  background: '#0A0A1A',
  foreground: '#E2E8F0',
  cursor: '#A5B4FC',
  cursorAccent: '#0A0A1A',
  selectionBackground: 'rgba(99, 102, 241, 0.3)',
  selectionForeground: '#fff',
  black: '#1E293B',
  red: '#F87171',
  green: '#34D399',
  yellow: '#FBBF24',
  blue: '#60A5FA',
  magenta: '#C084FC',
  cyan: '#22D3EE',
  white: '#E2E8F0',
  brightBlack: '#64748B',
  brightRed: '#FB7185',
  brightGreen: '#6EE7B7',
  brightYellow: '#FDE68A',
  brightBlue: '#93C5FD',
  brightMagenta: '#D8B4FE',
  brightCyan: '#67E8F9',
  brightWhite: '#F8FAFC',
}

function initTerminal() {
  if (!containerRef.value || terminal) return

  terminal = new Terminal({
    theme: THEME,
    fontFamily: '"Courier New", "Noto Sans Mono CJK SC", "Microsoft YaHei", "PingFang SC", monospace',
    fontSize: 14,
    lineHeight: 1.3,
    cursorBlink: true,
    cursorStyle: 'bar',
    scrollback: 5000,
    allowProposedApi: true,
  })

  fitAddon = new FitAddon()
  terminal.loadAddon(fitAddon)

  searchAddon = new SearchAddon()
  terminal.loadAddon(searchAddon)

  // Try WebGL for performance, fallback to canvas
  try {
    const webglAddon = new WebglAddon()
    webglAddon.onContextLoss(() => {
      webglAddon.dispose()
    })
    terminal.loadAddon(webglAddon)
  } catch {
    // WebGL not supported, fallback to canvas
  }

  terminal.open(containerRef.value)
  fitAddon.fit()

  // Connect WebSocket
  connectWs()

  // Handle terminal input → send to SSH
  terminal.onData((data) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'input', data }))
    }
  })

  // Handle resize
  terminal.onResize(({ cols, rows }) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'resize', cols, rows }))
    }
  })

  // ResizeObserver for auto-fit
  resizeObserver = new ResizeObserver(() => {
    if (fitAddon && terminal) {
      fitAddon.fit()
    }
  })
  resizeObserver.observe(containerRef.value)
}

function connectWs() {
  if (!terminal || connecting) return
  connecting = true

  showReconnect.value = false
  manualClose = false

  const wsUrl = buildSshWsUrl(props.tab.hostId, sessionId)
  ws = new WebSocket(wsUrl)

  ws.onopen = () => {
    const token = getAuthToken()
    if (!token) {
      terminal?.write('\r\n\x1b[31m未找到认证令牌\x1b[0m\r\n')
      connecting = false
      updateTabStatus?.(props.tab.id, 'error')
      return
    }
    ws?.send(JSON.stringify({ type: 'auth', token }))
  }

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data)
      if (msg.type === 'auth_ok') {
        reconnectAttempts = 0
        reconnecting.value = false
        updateTabStatus?.(props.tab.id, 'connecting')
        ws?.send(JSON.stringify({ type: 'connect', hostId: props.tab.hostId }))
        startPing()
      } else if (msg.type === 'auth_error') {
        connecting = false
        updateTabStatus?.(props.tab.id, 'error')
        terminal?.write(`\r\n\x1b[31m${translateBackendMessage(msg.message) || '认证失败'}\x1b[0m\r\n`)
      } else if (msg.type === 'output') {
        terminal?.write(msg.data)
        lastActivity = Date.now()
      } else if (msg.type === 'connected') {
        updateTabStatus?.(props.tab.id, 'connected')
        terminal?.focus()
        if (terminal) {
          ws?.send(JSON.stringify({
            type: 'resize',
            cols: terminal.cols,
            rows: terminal.rows,
          }))
        }
      } else if (msg.type === 'error') {
        updateTabStatus?.(props.tab.id, 'error')
        terminal?.write(`\r\n\x1b[31m连接错误: ${translateBackendMessage(msg.message)}\x1b[0m\r\n`)
      } else if (msg.type === 'disconnected') {
        updateTabStatus?.(props.tab.id, 'disconnected')
        terminal?.write('\r\n\x1b[33m连接已断开\x1b[0m\r\n')
        if (!manualClose) scheduleReconnect()
      } else if (msg.type === 'pong') {
        pongReceived = true
        if (pongTimer) {
          clearTimeout(pongTimer)
          pongTimer = null
        }
      }
    } catch { /* ignore parse errors */ }
  }

  ws.onclose = () => {
    connecting = false
    stopPing()
    updateTabStatus?.(props.tab.id, 'disconnected')
    if (!manualClose) scheduleReconnect()
  }

  ws.onerror = () => {
    connecting = false
    stopPing()
    updateTabStatus?.(props.tab.id, 'error')
    terminal?.write('\r\n\x1b[31mWebSocket 连接失败\x1b[0m\r\n')
  }
}

function startPing() {
  stopPing()
  pongReceived = true
  pingInterval = setInterval(() => {
    if (!pongReceived) {
      if (pongTimer) clearTimeout(pongTimer)
      pongTimer = setTimeout(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.close()
        }
      }, PONG_TIMEOUT)
      return
    }
    pongReceived = false
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'ping' }))
    }
  }, PING_INTERVAL)
}

function stopPing() {
  if (pingInterval) {
    clearInterval(pingInterval)
    pingInterval = null
  }
  if (pongTimer) {
    clearTimeout(pongTimer)
    pongTimer = null
  }
  pongReceived = true
}

function scheduleReconnect() {
  if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
    reconnectMessage.value = '连接已断开，自动重连失败'
    showReconnect.value = true
    return
  }

  reconnectAttempts++
  const delay = BASE_RECONNECT_DELAY * Math.pow(2, reconnectAttempts - 1)
  reconnectMessage.value = `连接断开，${Math.ceil(delay / 1000)}秒后重连 (${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`
  showReconnect.value = true

  if (reconnectTimer) clearTimeout(reconnectTimer)
  reconnectTimer = setTimeout(() => {
    reconnecting.value = true
    terminal?.write('\r\n\x1b[36m正在重连...\x1b[0m\r\n')
    connectWs()
  }, delay)
}

function manualReconnect() {
  if (reconnectTimer) clearTimeout(reconnectTimer)
  reconnectAttempts = 0
  reconnecting.value = true
  terminal?.write('\r\n\x1b[36m正在重连...\x1b[0m\r\n')
  connectWs()
}

function cleanup() {
  manualClose = true
  stopPing()
  if (reconnectTimer) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
  if (ws) {
    ws.close()
    ws = null
  }
  if (terminal) {
    terminal.dispose()
    terminal = null
  }
  fitAddon = null
  searchAddon = null
}

function findNext(query: string) {
  searchAddon?.findNext?.(query)
}

function findPrevious(query: string) {
  searchAddon?.findPrevious?.(query)
}

defineExpose({ findNext, findPrevious })

// Reconnect when tab becomes active
watch(() => props.active, (isActive) => {
  if (isActive && terminal) {
    setTimeout(() => {
      fitAddon?.fit()
      terminal?.focus()
    }, 50)
  }
})

onMounted(() => {
  initTerminal()

  visibilityHandler = () => {
    if (document.visibilityState === 'visible') {
      if (ws && ws.readyState === WebSocket.CLOSED && !manualClose && !connecting) {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer)
          reconnectTimer = null
        }
        reconnectAttempts = 0
        terminal?.write('\r\n\x1b[36m页面重新可见，正在重连...\x1b[0m\r\n')
        connectWs()
      } else if (ws && ws.readyState === WebSocket.OPEN) {
        fitAddon?.fit()
        terminal?.focus()
      }
    }
  }
  document.addEventListener('visibilitychange', visibilityHandler)
})

onUnmounted(() => {
  if (visibilityHandler) {
    document.removeEventListener('visibilitychange', visibilityHandler)
  }
  cleanup()
})
</script>

<style lang="scss" scoped>
.terminal-tab {
  position: absolute;
  inset: 0;
  background: #0A0A1A;

  :deep(.xterm) {
    padding: 8px;
    font-family: 'Courier New', 'PingFang SC', 'Microsoft YaHei', 'SimHei', monospace !important;
  }

  :deep(.xterm-helper-textarea) {
    font-family: 'Courier New', 'PingFang SC', 'Microsoft YaHei', 'SimHei', monospace !important;
  }

  :deep(.xterm-viewport) {
    &::-webkit-scrollbar { width: 6px; }
    &::-webkit-scrollbar-track { background: transparent; }
    &::-webkit-scrollbar-thumb {
      background: rgba(255, 255, 255, 0.1);
      border-radius: 3px;
    }
  }
}

.reconnect-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(10, 10, 26, 0.85);
  z-index: 10;

  .reconnect-content {
    text-align: center;
    color: #E2E8F0;

    p {
      margin: 12px 0 16px;
      font-size: 14px;
    }
  }
}
</style>
