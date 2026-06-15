<!--
  终端管理主页面
  左侧：Vault 主机列表
  右侧：终端标签页区域 + 密钥管理 + SFTP
-->
<template>
  <div class="terminal-view" @keydown="handleGlobalKeydown">
    <!-- 搜索栏 -->
    <div v-if="showSearch" class="tv-search-bar">
      <el-input
        ref="searchInputRef"
        v-model="searchQuery"
        size="small"
        placeholder="搜索终端内容..."
        @keyup.enter="searchNext"
        @keyup.escape="closeSearch"
        clearable
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
        <template #append>
          <el-button @click="searchPrevious" :icon="ArrowUp" />
          <el-button @click="searchNext" :icon="ArrowDown" />
        </template>
      </el-input>
      <el-button size="small" text @click="closeSearch">
        <el-icon><Close /></el-icon>
      </el-button>
    </div>

    <!-- 页面标题栏 -->
    <div class="tv-header">
      <div class="tv-header-left">
        <h2 class="tv-title">
          <el-icon><Monitor /></el-icon>
          终端管理
        </h2>
      </div>
      <div class="tv-header-right">
        <el-button type="primary" @click="showHostDialog = true">
          <el-icon><Plus /></el-icon>
          新建主机
        </el-button>
      </div>
    </div>

    <div class="tv-body">
      <!-- 左侧主机列表 -->
      <VaultSidebar
        :hosts="hosts"
        :loading="hostsLoading"
        :active-host-id="activeHostId"
        @select-host="connectHost"
        @edit-host="editHost"
        @delete-host="handleDeleteHost"
        @refresh="fetchHosts"
      />

      <!-- 右侧区域 -->
      <div class="tv-main">
        <!-- 顶部功能标签 -->
        <div class="tv-view-tabs">
          <div
            class="tv-view-tab"
            :class="{ active: activeView === 'terminal' }"
            @click="activeView = 'terminal'"
          >
            <el-icon><Monitor /></el-icon>
            <span>终端</span>
          </div>
          <div
            class="tv-view-tab"
            :class="{ active: activeView === 'keys' }"
            @click="activeView = 'keys'"
          >
            <el-icon><Key /></el-icon>
            <span>密钥管理</span>
          </div>
        </div>

        <!-- 终端视图 -->
        <template v-if="activeView === 'terminal'">
          <!-- 终端标签页 -->
          <div class="tv-tabs" v-if="tabs.length > 0">
          <div
            v-for="tab in tabs"
            :key="tab.id"
            class="tv-tab"
            :class="{ active: tab.id === activeTabId }"
            @click="switchTab(tab.id)"
            @mousedown.middle.prevent="closeTab(tab.id)"
            role="tab"
            :aria-selected="tab.id === activeTabId"
          >
            <span class="tv-tab-dot" :class="tab.status" :title="statusText(tab.status)" />
            <span class="tv-tab-name">{{ tab.name }}</span>
            <el-icon class="tv-tab-close" @click.stop="closeTab(tab.id)"><Close /></el-icon>
          </div>
          <div class="tv-tab-add" @click="showHostDialog = true">
            <el-icon><Plus /></el-icon>
          </div>
        </div>

        <!-- 工具栏：分屏 + SFTP -->
        <div class="tv-toolbar" v-if="activeTab">
          <div class="tv-toolbar-left">
            <el-tooltip content="横向分屏 (Ctrl+Shift+H)">
              <el-button size="small" circle @click="splitHorizontal">
                <el-icon><Rank /></el-icon>
              </el-button>
            </el-tooltip>
            <el-tooltip content="纵向分屏 (Ctrl+Shift+V)">
              <el-button size="small" circle @click="splitVertical">
                <el-icon><Grid /></el-icon>
              </el-button>
            </el-tooltip>
            <el-tooltip content="搜索 (Ctrl+F)">
              <el-button size="small" circle @click="openSearch">
                <el-icon><Search /></el-icon>
              </el-button>
            </el-tooltip>
          </div>
          <div class="tv-toolbar-right">
            <el-tooltip content="SFTP 文件管理">
              <el-button
                size="small"
                :type="showSftp ? 'primary' : 'default'"
                circle
                @click="showSftp = !showSftp"
              >
                <el-icon><Folder /></el-icon>
              </el-button>
            </el-tooltip>
          </div>
        </div>

        <!-- 终端 + SFTP 主内容区 -->
        <div class="tv-content" v-if="tabs.length > 0">
          <!-- 所有标签页的终端，仅活动标签可见 -->
          <div
            v-for="tab in tabs"
            :key="tab.id"
            class="tv-terminals-split"
            :class="{ 'with-sftp': showSftp && tab.id === activeTabId }"
            :style="{ display: tab.id === activeTabId ? 'flex' : 'none' }"
          >
            <div
              v-for="(pane, idx) in tab.panes"
              :key="pane.id"
              class="tv-pane"
              :class="{ active: tab.id === activeTabId && pane.id === activePaneId }"
              :style="getPaneStyleForTab(tab, idx)"
              @click="onPaneClick(tab, pane)"
            >
              <TerminalTab
                :tab="pane.tab"
                :active="tab.id === activeTabId && pane.id === activePaneId"
                ref="terminalTabRefs"
              />
              <el-icon
                v-if="tab.panes.length > 1"
                class="tv-pane-close"
                @click.stop="closePaneForTab(tab, pane.id)"
              >
                <Close />
              </el-icon>
              <div
                v-if="idx < tab.panes.length - 1"
                class="tv-pane-divider"
                :class="tab.splitDirection === 'horizontal' ? 'divider-h' : 'divider-v'"
                @mousedown.stop="startDragForTab($event, tab, idx)"
              />
            </div>
          </div>

          <!-- SFTP 面板 -->
          <div v-if="showSftp && activeTab" class="tv-sftp-area">
            <div class="tv-sftp-divider" @mousedown.stop="startSftpDrag" />
            <SftpPanel :host-id="activeTab.hostId" />
          </div>
        </div>

        <!-- 无活动终端时的空状态 -->
        <div v-if="tabs.length === 0" class="tv-empty-wrap">
          <div class="tv-empty">
            <el-icon :size="64" color="rgba(255,255,255,0.15)"><Monitor /></el-icon>
            <p class="tv-empty-text">从左侧选择主机开始连接</p>
            <p class="tv-empty-hint">或点击「新建主机」添加服务器</p>
            <p class="tv-empty-hint">快捷键: Ctrl+T 新建 · Ctrl+W 关闭 · Ctrl+Tab 切换</p>
          </div>
        </div>

        <!-- 底部状态栏 -->
        <div class="tv-status" v-if="activeTab">
          <span class="tv-status-item">
            <span class="tv-status-dot" :class="activeTab.status" />
            {{ statusText(activeTab.status) }}
          </span>
          <span class="tv-status-item">
            {{ activeTab.hostname }}:{{ activeTab.port }}
          </span>
          <span class="tv-status-item">{{ activeTab.username }}@{{ activeTab.name }}</span>
          <span class="tv-status-item" v-if="activeTabPanes.length > 1">
            分屏: {{ activeTabPanes.length }}
          </span>
          <span class="tv-status-item tv-status-hint">
            Ctrl+F 搜索 · Ctrl+Tab 切换
          </span>
        </div>
        </template>

        <!-- 密钥管理视图 -->
        <template v-if="activeView === 'keys'">
          <KeyManager />
        </template>
      </div>
    </div>

    <!-- 主机编辑弹窗 -->
    <HostDialog
      v-model="showHostDialog"
      :host="editingHost"
      :keys="sshKeys"
      @saved="onHostSaved"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick, provide, defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'
import { Monitor, Plus, Close, Rank, Grid, Folder, Search, ArrowUp, ArrowDown, Key } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { parseApiError } from '@/utils/api-error'
import VaultSidebar from './VaultSidebar.vue'
const TerminalTab = defineAsyncComponent(() => import('./TerminalTab.vue'))
import HostDialog from './HostDialog.vue'
const SftpPanel = defineAsyncComponent(() => import('./SftpPanel.vue'))
const KeyManager = defineAsyncComponent(() => import('./KeyManager.vue'))
import {
  getHosts, deleteHost, getKeys,
  type SshHost, type SshKey
} from '@/api/terminal'

interface Tab {
  id: string
  name: string
  hostname: string
  port: number
  username: string
  hostId: string
  status: 'connecting' | 'connected' | 'disconnected' | 'error'
  panes: TabPane[]
  splitDirection: 'horizontal' | 'vertical'
}

interface TabPane {
  id: string
  tab: Tab
  size: number
}

const hosts = ref<SshHost[]>([])
const hostsLoading = ref(false)
const route = useRoute()
const sshKeys = ref<SshKey[]>([])
const tabs = ref<Tab[]>([])
const activeTabId = ref('')
const activeHostId = ref('')
const activePaneId = ref('')
const showHostDialog = ref(false)
const editingHost = ref<SshHost | null>(null)
const showSftp = ref(false)
const showSearch = ref(false)
const searchQuery = ref('')
const searchInputRef = ref()
const terminalTabRefs = ref<any[]>([])
const activeView = ref<'terminal' | 'keys'>('terminal')

const activeTab = computed(() => tabs.value.find(t => t.id === activeTabId.value))

const activeTabPanes = computed(() => {
  if (!activeTab.value) return []
  return activeTab.value.panes
})

const splitDirection = computed(() => activeTab.value?.splitDirection || 'horizontal')

const getPaneStyleForTab = (tab: Tab, idx: number) => {
  const panes = tab.panes
  const total = panes.reduce((s, p) => s + p.size, 0)
  const pct = (panes[idx].size / total) * 100
  if (tab.splitDirection === 'horizontal') {
    return { width: `${pct}%`, height: '100%' }
  }
  return { height: `${pct}%`, width: '100%' }
}

const onPaneClick = (tab: Tab, pane: TabPane) => {
  activeTabId.value = tab.id
  activeHostId.value = tab.hostId
  activePaneId.value = pane.id
}

const statusText = (status: Tab['status']) => {
  const map = { connecting: '连接中', connected: '已连接', disconnected: '已断开', error: '连接错误' }
  return map[status] || status
}

// ========== Error Handling ==========
const fetchHosts = async () => {
  hostsLoading.value = true
  try {
    const res = await getHosts()
    hosts.value = res.data
  } catch (e: any) {
    ElMessage.error(`获取主机列表失败: ${parseApiError(e) || '未知错误'}`)
  } finally {
    hostsLoading.value = false
  }
}

const fetchKeys = async () => {
  try {
    const res = await getKeys()
    sshKeys.value = res.data
  } catch (e: any) {
    ElMessage.warning(`获取密钥列表失败: ${parseApiError(e) || '未知错误'}`)
  }
}

// ========== Tab Management ==========
const createTabFromHost = (host: SshHost): Tab => {
  const now = Date.now()
  const tab: Tab = {
    id: `tab-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: host.name,
    hostname: host.hostname,
    port: host.port,
    username: host.username,
    hostId: host.id,
    status: 'connecting',
    panes: [],
    splitDirection: 'horizontal',
  }
  const paneId = `pane-${now}-${Math.random().toString(36).slice(2, 6)}`
  tab.panes = [{ id: paneId, tab, size: 1 }]
  return tab
}

const connectHost = (host: SshHost) => {
  // Allow multiple tabs for the same host
  const tab = createTabFromHost(host)
  tabs.value.push(tab)
  activeTabId.value = tab.id
  activeHostId.value = host.id
  activePaneId.value = tab.panes[0].id
}

const switchTab = (tabId: string) => {
  activeTabId.value = tabId
  const tab = tabs.value.find(t => t.id === tabId)
  if (tab) {
    activeHostId.value = tab.hostId
    activePaneId.value = tab.panes[0]?.id || ''
  }
}

const closeTab = async (tabId: string) => {
  const tab = tabs.value.find(t => t.id === tabId)
  if (!tab) return

  // Confirm if connected
  if (tab.status === 'connected') {
    try {
      await ElMessageBox.confirm(
        `主机「${tab.name}」的 SSH 连接仍在活动，确定关闭吗？`,
        '关闭终端',
        { type: 'warning', confirmButtonText: '关闭', cancelButtonText: '取消' }
      )
    } catch {
      return // cancelled
    }
  }

  const idx = tabs.value.findIndex(t => t.id === tabId)
  tabs.value.splice(idx, 1)
  if (activeTabId.value === tabId) {
    activeTabId.value = tabs.value.length > 0
      ? tabs.value[Math.min(idx, tabs.value.length - 1)].id
      : ''
    activeHostId.value = activeTab.value?.hostId || ''
    activePaneId.value = activeTab.value?.panes[0]?.id || ''
  }
}

const splitHorizontal = () => {
  if (!activeTab.value) return
  const dir = activeTab.value.splitDirection
  if (dir !== 'horizontal') {
    activeTab.value.splitDirection = 'horizontal'
    activeTab.value.panes.forEach(p => p.size = 1)
    return
  }
  const now = Date.now()
  const newPaneId = `pane-${now}-${Math.random().toString(36).slice(2, 6)}`
  activeTab.value.panes.push({
    id: newPaneId,
    tab: activeTab.value,
    size: 1,
  })
  activePaneId.value = newPaneId
}

const splitVertical = () => {
  if (!activeTab.value) return
  const dir = activeTab.value.splitDirection
  if (dir !== 'vertical') {
    activeTab.value.splitDirection = 'vertical'
    activeTab.value.panes.forEach(p => p.size = 1)
    return
  }
  const now = Date.now()
  const newPaneId = `pane-${now}-${Math.random().toString(36).slice(2, 6)}`
  activeTab.value.panes.push({
    id: newPaneId,
    tab: activeTab.value,
    size: 1,
  })
  activePaneId.value = newPaneId
}

const closePaneForTab = (tab: Tab, paneId: string) => {
  const idx = tab.panes.findIndex(p => p.id === paneId)
  if (idx === -1) return
  tab.panes.splice(idx, 1)
  if (activePaneId.value === paneId) {
    activePaneId.value = tab.panes[Math.min(idx, tab.panes.length - 1)]?.id || ''
  }
}

// ========== Search ==========
const openSearch = () => {
  showSearch.value = true
  nextTick(() => searchInputRef.value?.focus())
}

const closeSearch = () => {
  showSearch.value = false
  searchQuery.value = ''
}

const searchNext = () => {
  if (!searchQuery.value) return
  terminalTabRefs.value?.forEach((ref: any) => {
    ref?.findNext?.(searchQuery.value)
  })
}

const searchPrevious = () => {
  if (!searchQuery.value) return
  terminalTabRefs.value?.forEach((ref: any) => {
    ref?.findPrevious?.(searchQuery.value)
  })
}

// ========== Keyboard Shortcuts ==========
const handleGlobalKeydown = (e: KeyboardEvent) => {
  // Ctrl+F: Search
  if (e.ctrlKey && e.key === 'f') {
    e.preventDefault()
    openSearch()
    return
  }

  // Ctrl+T: New host dialog
  if (e.ctrlKey && e.key === 't') {
    e.preventDefault()
    showHostDialog.value = true
    return
  }

  // Ctrl+W: Close current tab
  if (e.ctrlKey && e.key === 'w') {
    e.preventDefault()
    if (activeTabId.value) closeTab(activeTabId.value)
    return
  }

  // Ctrl+Tab: Next tab
  if (e.ctrlKey && e.key === 'Tab') {
    e.preventDefault()
    if (tabs.value.length > 1) {
      const idx = tabs.value.findIndex(t => t.id === activeTabId.value)
      const next = e.shiftKey
        ? (idx - 1 + tabs.value.length) % tabs.value.length
        : (idx + 1) % tabs.value.length
      switchTab(tabs.value[next].id)
    }
    return
  }

  // Ctrl+Shift+H: Split horizontal
  if (e.ctrlKey && e.shiftKey && e.key === 'H') {
    e.preventDefault()
    splitHorizontal()
    return
  }

  // Ctrl+Shift+V: Split vertical
  if (e.ctrlKey && e.shiftKey && e.key === 'V') {
    e.preventDefault()
    splitVertical()
    return
  }

  // Escape: Close search
  if (e.key === 'Escape' && showSearch.value) {
    closeSearch()
    return
  }
}

// ========== Drag Resize ==========
let dragStartX = 0
let dragStartY = 0
let dragPaneIdx = -1
let dragTab: Tab | null = null

const startDragForTab = (e: MouseEvent, tab: Tab, idx: number) => {
  dragStartX = e.clientX
  dragStartY = e.clientY
  dragPaneIdx = idx
  dragTab = tab
  document.addEventListener('mousemove', onDrag)
  document.addEventListener('mouseup', stopDrag)
}

const onDrag = (e: MouseEvent) => {
  if (dragPaneIdx < 0 || !dragTab) return
  const panes = dragTab.panes
  const idx = dragPaneIdx
  if (idx >= panes.length - 1) return

  const container = (e.target as HTMLElement).closest('.tv-terminals-split')
  if (!container) return
  const rect = container.getBoundingClientRect()

  if (dragTab.splitDirection === 'horizontal') {
    const dx = e.clientX - dragStartX
    const totalWidth = rect.width
    const delta = (dx / totalWidth) * (panes.reduce((s, p) => s + p.size, 0))
    panes[idx].size = Math.max(0.1, panes[idx].size + delta)
    panes[idx + 1].size = Math.max(0.1, panes[idx + 1].size - delta)
  } else {
    const dy = e.clientY - dragStartY
    const totalHeight = rect.height
    const delta = (dy / totalHeight) * (panes.reduce((s, p) => s + p.size, 0))
    panes[idx].size = Math.max(0.1, panes[idx].size + delta)
    panes[idx + 1].size = Math.max(0.1, panes[idx + 1].size - delta)
  }
  dragStartX = e.clientX
  dragStartY = e.clientY
}

const stopDrag = () => {
  dragPaneIdx = -1
  dragTab = null
  document.removeEventListener('mousemove', onDrag)
  document.removeEventListener('mouseup', stopDrag)
}

// SFTP panel drag resize
let sftpDragStartX = 0
let sftpWidth = 400

const startSftpDrag = (e: MouseEvent) => {
  sftpDragStartX = e.clientX
  document.addEventListener('mousemove', onSftpDrag)
  document.addEventListener('mouseup', stopSftpDrag)
}

const onSftpDrag = (e: MouseEvent) => {
  const dx = sftpDragStartX - e.clientX
  sftpWidth = Math.max(300, Math.min(600, sftpWidth + dx))
  const sftpArea = document.querySelector('.tv-sftp-area') as HTMLElement
  if (sftpArea) sftpArea.style.width = `${sftpWidth}px`
  sftpDragStartX = e.clientX
}

const stopSftpDrag = () => {
  document.removeEventListener('mousemove', onSftpDrag)
  document.removeEventListener('mouseup', stopSftpDrag)
}

// ========== Host Management ==========
const editHost = (host: SshHost) => {
  editingHost.value = host
  showHostDialog.value = true
}

const handleDeleteHost = async (host: SshHost) => {
  try {
    await ElMessageBox.confirm(
      `确定删除主机「${host.name}」吗？`,
      '删除主机',
      { type: 'warning' }
    )
    await deleteHost(host.id)
    ElMessage.success('主机已删除')
    fetchHosts()
    const relatedTabIds = tabs.value.filter(t => t.hostId === host.id).map(t => t.id)
    relatedTabIds.forEach(tabId => {
      const idx = tabs.value.findIndex(t => t.id === tabId)
      if (idx !== -1) tabs.value.splice(idx, 1)
    })
    if (relatedTabIds.includes(activeTabId.value)) {
      activeTabId.value = tabs.value.length > 0 ? tabs.value[0].id : ''
      activeHostId.value = activeTab.value?.hostId || ''
      activePaneId.value = activeTab.value?.panes[0]?.id || ''
    }
  } catch (e: any) {
    if (e !== 'cancel' && e?.message) {
      ElMessage.error(`删除失败: ${parseApiError(e)}`)
    }
  }
}

const onHostSaved = () => {
  showHostDialog.value = false
  editingHost.value = null
  fetchHosts()
}

const updateTabStatus = (tabId: string, status: Tab['status']) => {
  const tab = tabs.value.find(t => t.id === tabId)
  if (tab) tab.status = status
}

provide('updateTabStatus', updateTabStatus)

onMounted(() => {
  fetchHosts()
  fetchKeys()

  // URL 参数自动连接（从服务器监控跳转）
  const queryHost = route.query.host as string
  if (queryHost) {
    const checkHosts = () => {
      const found = hosts.value.find(h => h.hostname === queryHost || h.name === queryHost)
      if (found) {
        connectHost(found)
      } else if (hosts.value.length > 0) {
        const byId = hosts.value.find(h => h.id === queryHost)
        if (byId) connectHost(byId)
      }
    }
    const unwatch = watch(hosts, () => {
      if (hosts.value.length > 0) {
        checkHosts()
        unwatch()
      }
    }, { immediate: true })
    setTimeout(() => { unwatch() }, 10000)
  }
})

onUnmounted(() => {
  document.removeEventListener('mousemove', onDrag)
  document.removeEventListener('mouseup', stopDrag)
  document.removeEventListener('mousemove', onSftpDrag)
  document.removeEventListener('mouseup', stopSftpDrag)
})
</script>

<style lang="scss" scoped>
.terminal-view {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 56px - 48px);
  margin: -24px;
  background: rgba(10, 10, 26, 0.4);
}

// Search bar
.tv-search-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  background: rgba(0, 0, 0, 0.4);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;

  .el-input {
    max-width: 360px;
  }
}

.tv-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;

  .tv-header-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .tv-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    margin: 0;
    display: flex;
    align-items: center;
    gap: 8px;
  }
}

.tv-body {
  display: flex;
  flex: 1;
  min-height: 0;
}

.tv-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

// View tabs (Terminal / Keys)
.tv-view-tabs {
  display: flex;
  gap: 0;
  background: rgba(0, 0, 0, 0.3);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;

  .tv-view-tab {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 20px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.45);
    border-bottom: 2px solid transparent;
    transition: all 0.2s;

    &:hover {
      color: rgba(255, 255, 255, 0.7);
      background: rgba(255, 255, 255, 0.03);
    }

    &.active {
      color: #A5B4FC;
      border-bottom-color: #6366F1;
    }
  }
}

// Tabs
.tv-tabs {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 8px;
  background: rgba(0, 0, 0, 0.3);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  overflow-x: auto;
  flex-shrink: 0;

  &::-webkit-scrollbar { height: 3px; }
  &::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 2px; }
}

.tv-tab {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.55);
  transition: all 0.2s;
  white-space: nowrap;
  user-select: none;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    color: rgba(255, 255, 255, 0.8);
  }

  &.active {
    background: rgba(99, 102, 241, 0.15);
    color: #A5B4FC;
  }

  .tv-tab-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;

    &.connecting { background: #FBBF24; animation: pulse 1s infinite; }
    &.connected { background: #34D399; }
    &.disconnected { background: #64748B; }
    &.error { background: #F87171; }
  }

  .tv-tab-close {
    opacity: 0;
    transition: opacity 0.15s;
    font-size: 12px;

    &:hover { color: #F87171; }
  }

  &:hover .tv-tab-close { opacity: 1; }
}

.tv-tab-add {
  padding: 6px 10px;
  border-radius: 8px;
  cursor: pointer;
  color: rgba(255, 255, 255, 0.35);
  transition: all 0.2s;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    color: rgba(255, 255, 255, 0.7);
  }
}

// Toolbar
.tv-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 12px;
  background: rgba(0, 0, 0, 0.2);
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  flex-shrink: 0;

  .el-button {
    background: rgba(255, 255, 255, 0.04);
    border-color: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.5);

    &:hover {
      background: rgba(99, 102, 241, 0.12);
      border-color: rgba(99, 102, 241, 0.3);
      color: #A5B4FC;
    }
  }
}

.tv-toolbar-left, .tv-toolbar-right {
  display: flex;
  gap: 4px;
}

// Content area with split panes + SFTP
.tv-content {
  flex: 1;
  display: flex;
  min-height: 0;
}

.tv-terminals-split {
  flex: 1;
  display: flex;
  position: relative;
  min-height: 0;
  min-width: 0;
  background: #0A0A1A;

  &.with-sftp {
    flex: 1;
  }
}

.tv-pane {
  position: relative;
  min-width: 0;
  min-height: 0;
  border: 1px solid rgba(255, 255, 255, 0.03);

  &.active {
    border-color: rgba(99, 102, 241, 0.2);
  }
}

.tv-pane-close {
  position: absolute;
  top: 4px;
  right: 4px;
  z-index: 10;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.5);
  color: rgba(255, 255, 255, 0.4);
  cursor: pointer;
  font-size: 12px;
  transition: all 0.15s;

  &:hover {
    background: rgba(248, 113, 113, 0.3);
    color: #F87171;
  }
}

.tv-pane-divider {
  position: absolute;
  z-index: 20;
  background: transparent;
  transition: background 0.15s;

  &:hover { background: rgba(99, 102, 241, 0.4); }

  &.divider-h {
    right: -3px;
    top: 0;
    bottom: 0;
    width: 6px;
    cursor: col-resize;
  }

  &.divider-v {
    bottom: -3px;
    left: 0;
    right: 0;
    height: 6px;
    cursor: row-resize;
  }
}

// SFTP panel
.tv-sftp-area {
  width: 400px;
  min-width: 300px;
  display: flex;
  flex-shrink: 0;
  border-left: 1px solid rgba(255, 255, 255, 0.06);
}

.tv-sftp-divider {
  width: 4px;
  cursor: col-resize;
  background: transparent;
  transition: background 0.15s;
  flex-shrink: 0;

  &:hover { background: rgba(99, 102, 241, 0.4); }
}

// Empty state
.tv-empty-wrap {
  flex: 1;
  display: flex;
}

.tv-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;

  .tv-empty-text {
    color: rgba(255, 255, 255, 0.3);
    font-size: 16px;
    margin: 0;
  }

  .tv-empty-hint {
    color: rgba(255, 255, 255, 0.2);
    font-size: 13px;
    margin: 0;
  }
}

// Status bar
.tv-status {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 4px 16px;
  background: rgba(0, 0, 0, 0.4);
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  flex-shrink: 0;

  .tv-status-item {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .tv-status-hint {
    margin-left: auto;
    opacity: 0.5;
  }

  .tv-status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;

    &.connected { background: #34D399; }
    &.connecting { background: #FBBF24; animation: pulse 1s infinite; }
    &.disconnected { background: #64748B; }
    &.error { background: #F87171; }
  }
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

@media (max-width: 767px) {
  .terminal-view {
    margin: -16px;
    height: calc(100vh - 56px - 44px);
  }

  .tv-toolbar {
    padding: 2px 8px;
    .tv-toolbar-left { display: none; }
  }

  .tv-sftp-area {
    display: none;
  }

  .tv-status {
    .tv-status-hint { display: none; }
  }
}
</style>
