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
  />
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, inject } from 'vue'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebglAddon } from '@xterm/addon-webgl'
import '@xterm/xterm/css/xterm.css'
import { buildSshWsUrl } from '@/api/terminal'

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

let terminal: Terminal | null = null
let fitAddon: FitAddon | null = null
let ws: WebSocket | null = null
let resizeObserver: ResizeObserver | null = null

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
    fontFamily: '"Cascadia Code", "JetBrains Mono", "Noto Sans CJK SC", "WenQuanYi Micro Hei", "Microsoft YaHei", monospace',$
    fontSize: 14,
    lineHeight: 1.3,
    cursorBlink: true,
    cursorStyle: 'bar',
    scrollback: 5000,
    allowProposedApi: true,
  })

  fitAddon = new FitAddon()
  terminal.loadAddon(fitAddon)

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
  if (!terminal) return

  const wsUrl = buildSshWsUrl(props.tab.hostId)
  ws = new WebSocket(wsUrl)

  ws.onopen = () => {
    console.log('[WebSocket] 连接成功:', wsUrl)
    updateTabStatus?.(props.tab.id, 'connecting')
    // 通知后端发起 SSH 连接
    ws?.send(JSON.stringify({ type: 'connect', hostId: props.tab.hostId }))
  }

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data)
      if (msg.type === 'output') {
        terminal?.write(msg.data)
      } else if (msg.type === 'connected') {
        updateTabStatus?.(props.tab.id, 'connected')
        terminal?.focus()
        // Send initial resize
        if (terminal) {
          ws?.send(JSON.stringify({
            type: 'resize',
            cols: terminal.cols,
            rows: terminal.rows,
          }))
        }
      } else if (msg.type === 'error') {
        updateTabStatus?.(props.tab.id, 'error')
        terminal?.write(`\r\n\x1b[31m连接错误: ${msg.message}\x1b[0m\r\n`)
      } else if (msg.type === 'disconnected') {
        updateTabStatus?.(props.tab.id, 'disconnected')
        terminal?.write('\r\n\x1b[33m连接已断开\x1b[0m\r\n')
      }
    } catch { /* ignore parse errors */ }
  }

  ws.onclose = (e) => {
    console.log('[WebSocket] 连接关闭:', e.code, e.reason)
    updateTabStatus?.(props.tab.id, 'disconnected')
    if (e.code !== 1000) {
      terminal?.write(`\r\n\x1b[33m连接关闭: code=${e.code} reason=${e.reason || 'none'}\x1b[0m\r\n`)
    }
  }

  ws.onerror = (e) => {
    updateTabStatus?.(props.tab.id, 'error')
    console.error('[WebSocket] 连接失败:', wsUrl, e)
    terminal?.write('\r\n\x1b[31mWebSocket 连接失败\x1b[0m\r\n')
    terminal?.write(`\x1b[90mURL: ${wsUrl}\x1b[0m\r\n`)
  }
}

function cleanup() {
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
}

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
})

onUnmounted(() => {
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
</style>
