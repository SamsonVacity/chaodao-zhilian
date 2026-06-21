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
    @contextmenu.prevent="showContextMenu"
    @mousedown="handleMouseDown"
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

    <!-- 右键菜单 -->
    <Teleport to="body">
      <div
        v-if="contextMenu.visible"
        class="terminal-context-menu"
        :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
        @click.stop
      >
        <div class="context-menu-item" @click="copySelection">
          <span class="menu-label">复制</span>
          <span class="menu-shortcut">Ctrl+Insert</span>
        </div>
        <div class="context-menu-item" @click="pasteFromClipboard">
          <span class="menu-label">粘贴</span>
          <span class="menu-shortcut">Shift+Insert</span>
        </div>
        <div class="context-menu-divider"></div>
        <div class="context-menu-item" @click="selectAll">
          <span class="menu-label">全选</span>
          <span class="menu-shortcut">Ctrl+A</span>
        </div>
        <div class="context-menu-item" @click="clearSelection">
          <span class="menu-label">清除选区</span>
          <span class="menu-shortcut">Escape</span>
        </div>
        <div class="context-menu-divider"></div>
        <div class="context-menu-item" @click="clearTerminal">
          <span class="menu-label">清屏</span>
          <span class="menu-shortcut">Ctrl+L</span>
        </div>
        <div class="context-menu-item" @click="scrollToTop">
          <span class="menu-label">回到顶部</span>
          <span class="menu-shortcut">Ctrl+Home</span>
        </div>
        <div class="context-menu-item" @click="scrollToBottom">
          <span class="menu-label">回到底部</span>
          <span class="menu-shortcut">Ctrl+End</span>
        </div>
      </div>
    </Teleport>

    <!-- 粘贴确认对话框 -->
    <el-dialog
      v-model="pasteConfirm.visible"
      title="粘贴确认"
      width="420px"
      :close-on-click-modal="false"
      :close-on-press-escape="true"
      class="paste-confirm-dialog"
    >
      <div class="paste-confirm-content">
        <el-icon :size="24" color="#FBBF24"><WarningFilled /></el-icon>
        <div class="paste-info">
          <p class="paste-warning">即将粘贴以下内容到终端：</p>
          <div class="paste-preview">{{ pasteConfirm.preview }}</div>
          <p class="paste-hint">包含 {{ pasteConfirm.lineCount }} 行内容，请确认是否执行</p>
        </div>
      </div>
      <template #footer>
        <el-button @click="pasteConfirm.visible = false">取消</el-button>
        <el-button type="primary" @click="confirmPaste">确认粘贴</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, watch, onMounted, onUnmounted, inject } from 'vue'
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

// 右键菜单状态
const contextMenu = reactive({
  visible: false,
  x: 0,
  y: 0,
})

// 粘贴确认状态
const pasteConfirm = reactive({
  visible: false,
  text: '',
  preview: '',
  lineCount: 0,
})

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
let contextMenuHandler: ((e: MouseEvent) => void) | null = null
let keyDownHandler: ((e: KeyboardEvent) => void) | null = null

const MAX_RECONNECT_ATTEMPTS = 10
const BASE_RECONNECT_DELAY = 1000
const PING_INTERVAL = 25000
const PONG_TIMEOUT = 5000
const PASTE_LINE_THRESHOLD = 3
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
    rightClickSelectsWord: false,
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

  // 注册全局键盘快捷键
  keyDownHandler = handleKeyDown
  document.addEventListener('keydown', keyDownHandler)
}

// 键盘快捷键处理
function handleKeyDown(e: KeyboardEvent) {
  if (!terminal || !props.active) return

  // Ctrl+Insert: 复制
  if (e.ctrlKey && e.key === 'Insert') {
    e.preventDefault()
    copySelection()
    return
  }

  // Shift+Insert: 粘贴
  if (e.shiftKey && e.key === 'Insert') {
    e.preventDefault()
    pasteFromClipboard()
    return
  }

  // Ctrl+Shift+C: 复制（备选方案，避免与终端 Ctrl+C 冲突）
  if (e.ctrlKey && e.shiftKey && e.key === 'C') {
    e.preventDefault()
    copySelection()
    return
  }

  // Ctrl+L: 清屏
  if (e.ctrlKey && e.key === 'l') {
    e.preventDefault()
    clearTerminal()
    return
  }

  // Ctrl+Home: 回到顶部
  if (e.ctrlKey && e.key === 'Home') {
    e.preventDefault()
    scrollToTop()
    return
  }

  // Ctrl+End: 回到底部
  if (e.ctrlKey && e.key === 'End') {
    e.preventDefault()
    scrollToBottom()
    return
  }

  // Escape: 清除选区/关闭菜单
  if (e.key === 'Escape') {
    contextMenu.visible = false
    terminal.clearSelection()
    return
  }
}

// 鼠标事件处理
function handleMouseDown(e: MouseEvent) {
  // 鼠标中键粘贴（Linux 习惯）
  if (e.button === 1) {
    e.preventDefault()
    pasteFromClipboard()
    return
  }

  // 点击其他地方关闭菜单
  if (contextMenu.visible) {
    contextMenu.visible = false
  }
}

// 复制选中文本
async function copySelection() {
  if (!terminal) return

  const selection = terminal.getSelection()
  if (!selection) return

  try {
    await navigator.clipboard.writeText(selection)
    // 可选：显示复制成功提示
  } catch {
    // 降级方案：使用 execCommand
    const textarea = document.createElement('textarea')
    textarea.value = selection
    textarea.style.position = 'fixed'
    textarea.style.left = '-9999px'
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    document.body.removeChild(textarea)
  }
}

// 从剪贴板粘贴
async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText()
    if (!text) return

    // 多行内容需要确认
    const lines = text.split('\n').filter(l => l.trim())
    if (lines.length > PASTE_LINE_THRESHOLD) {
      showPasteConfirm(text)
    } else {
      doPaste(text)
    }
  } catch {
    // 剪贴板访问被拒绝，提示用户
    console.warn('无法访问剪贴板，请使用 Ctrl+Shift+V 粘贴')
  }
}

// 显示粘贴确认对话框
function showPasteConfirm(text: string) {
  const lines = text.split('\n')
  pasteConfirm.text = text
  pasteConfirm.lineCount = lines.filter(l => l.trim()).length
  pasteConfirm.preview = lines.slice(0, 5).join('\n') + (lines.length > 5 ? '\n...' : '')
  pasteConfirm.visible = true
}

// 确认粘贴
function confirmPaste() {
  pasteConfirm.visible = false
  doPaste(pasteConfirm.text)
}

// 执行粘贴
function doPaste(text: string) {
  if (!terminal || !ws || ws.readyState !== WebSocket.OPEN) return

  // 逐字符发送，模拟真实输入
  for (const char of text) {
    ws.send(JSON.stringify({ type: 'input', data: char }))
  }
}

// 全选
function selectAll() {
  if (!terminal) return
  terminal.selectAll()
}

// 清除选区
function clearSelection() {
  if (!terminal) return
  terminal.clearSelection()
}

// 清屏
function clearTerminal() {
  if (!terminal) return
  terminal.clear()
}

// 回到顶部
function scrollToTop() {
  if (!terminal) return
  terminal.scrollToTop()
}

// 回到底部
function scrollToBottom() {
  if (!terminal) return
  terminal.scrollToBottom()
}

// 显示右键菜单
function showContextMenu(e: MouseEvent) {
  e.preventDefault()
  contextMenu.x = e.clientX
  contextMenu.y = e.clientY
  contextMenu.visible = true
}

// 关闭右键菜单
function closeContextMenu() {
  contextMenu.visible = false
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
        reconnectAttempts = 0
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
  if (keyDownHandler) {
    document.removeEventListener('keydown', keyDownHandler)
    keyDownHandler = null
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

  // 点击页面其他地方关闭右键菜单
  contextMenuHandler = closeContextMenu
  document.addEventListener('click', contextMenuHandler)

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
  if (contextMenuHandler) {
    document.removeEventListener('click', contextMenuHandler)
  }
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

<style lang="scss">
/* 右键菜单样式 */
.terminal-context-menu {
  position: fixed;
  min-width: 180px;
  background: #1E293B;
  border: 1px solid rgba(99, 102, 241, 0.3);
  border-radius: 8px;
  padding: 4px 0;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  z-index: 10000;
  animation: contextMenuFadeIn 0.15s ease-out;

  .context-menu-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 16px;
    color: #E2E8F0;
    font-size: 13px;
    cursor: pointer;
    transition: all 0.15s ease;

    &:hover {
      background: rgba(99, 102, 241, 0.2);
      color: #A5B4FC;
    }

    .menu-shortcut {
      color: #64748B;
      font-size: 12px;
      margin-left: 24px;
    }
  }

  .context-menu-divider {
    height: 1px;
    background: rgba(99, 102, 241, 0.2);
    margin: 4px 8px;
  }
}

@keyframes contextMenuFadeIn {
  from {
    opacity: 0;
    transform: scale(0.95);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

/* 粘贴确认对话框样式 */
.paste-confirm-dialog {
  .el-dialog {
    background: #1E293B;
    border: 1px solid rgba(99, 102, 241, 0.3);
    border-radius: 12px;
  }

  .el-dialog__header {
    border-bottom: 1px solid rgba(99, 102, 241, 0.2);
    padding: 16px 20px;
    margin: 0;
  }

  .el-dialog__title {
    color: #E2E8F0;
    font-size: 16px;
    font-weight: 600;
  }

  .el-dialog__body {
    padding: 20px;
  }

  .paste-confirm-content {
    display: flex;
    gap: 16px;
    align-items: flex-start;

    .paste-info {
      flex: 1;

      .paste-warning {
        color: #FBBF24;
        font-weight: 500;
        margin-bottom: 12px;
      }

      .paste-preview {
        background: #0A0A1A;
        border: 1px solid rgba(99, 102, 241, 0.2);
        border-radius: 8px;
        padding: 12px;
        color: #E2E8F0;
        font-family: 'Courier New', monospace;
        font-size: 13px;
        line-height: 1.5;
        max-height: 150px;
        overflow-y: auto;
        white-space: pre-wrap;
        word-break: break-all;
      }

      .paste-hint {
        color: #64748B;
        font-size: 12px;
        margin-top: 12px;
      }
    }
  }

  .el-dialog__footer {
    border-top: 1px solid rgba(99, 102, 241, 0.2);
    padding: 12px 20px;
  }

  .el-button--primary {
    background: #6366F1;
    border-color: #6366F1;

    &:hover {
      background: #818CF8;
      border-color: #818CF8;
    }
  }
}
</style>
