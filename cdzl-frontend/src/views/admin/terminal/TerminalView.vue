<!--
  终端管理主页面
  Tab 1: 终端连接（左侧 Vault 主机列表 + 右侧终端标签页区域 + 分屏 + SFTP）
  Tab 2: 主机管理（主机列表表格）
-->
<template>
  <div class="terminal-view">
    <!-- 统一页面标题栏 -->
    <div class="page-header">
      <div>
        <h2><el-icon><Monitor /></el-icon> 终端管理</h2>
        <p class="subtitle">WebSSH 远程终端连接</p>
      </div>
      <el-button @click="fetchHosts" :loading="hostsLoading">
        <el-icon><Refresh /></el-icon>
        刷新
      </el-button>
    </div>

    <el-tabs v-model="activeTab" class="page-tabs">
      <!-- Tab 1: 终端连接 -->
      <el-tab-pane label="终端连接" name="terminal">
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

          <!-- 右侧终端区域 -->
          <div class="tv-main">
            <!-- 终端标签页 -->
            <div class="tv-tabs" v-if="tabs.length > 0">
              <div
                v-for="tab in tabs"
                :key="tab.id"
                class="tv-tab"
                :class="{ active: tab.id === activeTabId }"
                @click="activeTabId = tab.id"
              >
                <span class="tv-tab-dot" :class="tab.status" />
                <span class="tv-tab-name">{{ tab.name }}</span>
                <el-icon class="tv-tab-close" @click.stop="closeTab(tab.id)"><Close /></el-icon>
              </div>
              <div class="tv-tab-add" @click="showHostDialog = true">
                <el-icon><Plus /></el-icon>
              </div>
            </div>

            <!-- 工具栏：分屏 + SFTP -->
            <div class="tv-toolbar" v-if="activeTerminalTab">
              <div class="tv-toolbar-left">
                <el-tooltip content="横向分屏">
                  <el-button size="small" circle @click="splitHorizontal">
                    <el-icon><Rank /></el-icon>
                  </el-button>
                </el-tooltip>
                <el-tooltip content="纵向分屏">
                  <el-button size="small" circle @click="splitVertical">
                    <el-icon><Grid /></el-icon>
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
            <div class="tv-content" v-if="activeTerminalTab">
              <!-- 终端分屏区 -->
              <div class="tv-terminals-split" :class="{ 'with-sftp': showSftp }">
                <template v-if="activeTerminalTab">
                  <!-- 分屏布局 -->
                  <div
                    v-for="(pane, idx) in activeTerminalTabPanes"
                    :key="pane.id"
                    class="tv-pane"
                    :class="{ active: pane.id === activePaneId }"
                    :style="getPaneStyle(idx)"
                    @click="activePaneId = pane.id"
                  >
                    <TerminalTab
                      :tab="pane.tab"
                      :active="pane.id === activePaneId"
                    />
                    <!-- 分屏关闭按钮 -->
                    <el-icon
                      v-if="activeTerminalTabPanes.length > 1"
                      class="tv-pane-close"
                      @click.stop="closePane(pane.id)"
                    >
                      <Close />
                    </el-icon>
                    <!-- 拖拽分割线 -->
                    <div
                      v-if="idx < activeTerminalTabPanes.length - 1"
                      class="tv-pane-divider"
                      :class="splitDirection === 'horizontal' ? 'divider-h' : 'divider-v'"
                      @mousedown.stop="startDrag($event, idx)"
                    />
                  </div>
                </template>
              </div>

              <!-- SFTP 面板 -->
              <div v-if="showSftp" class="tv-sftp-area">
                <div class="tv-sftp-divider" @mousedown.stop="startSftpDrag" />
                <SftpPanel :host-id="activeTerminalTab.hostId" />
              </div>
            </div>

            <!-- 无活动终端时的空状态 -->
            <div v-if="tabs.length === 0" class="tv-empty-wrap">
              <div class="tv-empty">
                <el-icon :size="64" color="rgba(255,255,255,0.15)"><Monitor /></el-icon>
                <p class="tv-empty-text">从左侧选择主机开始连接</p>
                <p class="tv-empty-hint">或点击「新建主机」添加服务器</p>
              </div>
            </div>

            <!-- 底部状态栏 -->
            <div class="tv-status" v-if="activeTerminalTab">
              <span class="tv-status-item">
                <span class="tv-status-dot" :class="activeTerminalTab.status" />
                {{ activeTerminalTab.hostname }}:{{ activeTerminalTab.port }}
              </span>
              <span class="tv-status-item">{{ activeTerminalTab.username }}@{{ activeTerminalTab.name }}</span>
              <span class="tv-status-item" v-if="activeTerminalTabPanes.length > 1">
                分屏: {{ activeTerminalTabPanes.length }}
              </span>
            </div>
          </div>
        </div>
      </el-tab-pane>

      <!-- Tab 2: 主机管理 -->
      <el-tab-pane label="主机管理" name="hosts">
        <div class="hosts-panel">
          <div class="hosts-toolbar">
            <el-button type="primary" @click="showHostDialog = true">
              <el-icon><Plus /></el-icon>
              新建主机
            </el-button>
          </div>
          <el-table
            :data="hosts"
            v-loading="hostsLoading"
            stripe
            class="hosts-table"
          >
            <el-table-column prop="name" label="主机名称" min-width="150" show-overflow-tooltip />
            <el-table-column prop="hostname" label="地址" min-width="160" show-overflow-tooltip />
            <el-table-column prop="port" label="端口" width="80" align="center" />
            <el-table-column prop="username" label="用户名" width="120" show-overflow-tooltip />
            <el-table-column prop="auth_type" label="认证方式" width="100" align="center">
              <template #default="{ row }">
                <el-tag size="small" :type="row.auth_type === 'key' ? 'success' : 'info'">
                  {{ row.auth_type === 'key' ? '密钥' : '密码' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="group_name" label="分组" width="120" show-overflow-tooltip />
            <el-table-column label="操作" width="200" fixed="right" align="center">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="connectHost(row)">
                  连接
                </el-button>
                <el-button link type="primary" size="small" @click="editHost(row)">
                  编辑
                </el-button>
                <el-button link type="danger" size="small" @click="handleDeleteHost(row)">
                  删除
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>
    </el-tabs>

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
import { ref, computed, onMounted, onUnmounted, reactive, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Monitor, Plus, Close, Rank, Grid, Folder, Refresh } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import VaultSidebar from './VaultSidebar.vue'
import TerminalTab from './TerminalTab.vue'
import HostDialog from './HostDialog.vue'
import SftpPanel from './SftpPanel.vue'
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

const activeTab = ref('terminal')
const hosts = ref<SshHost[]>([])
const hostsLoading = ref(false)
const sshKeys = ref<SshKey[]>([])
const tabs = ref<Tab[]>([])
const activeTabId = ref('')
const activeHostId = ref('')
const activePaneId = ref('')
const showHostDialog = ref(false)
const editingHost = ref<SshHost | null>(null)
const showSftp = ref(false)

const activeTerminalTab = computed(() => tabs.value.find(t => t.id === activeTabId.value))

const activeTerminalTabPanes = computed(() => {
  if (!activeTerminalTab.value) return []
  return activeTerminalTab.value.panes
})

const splitDirection = computed(() => activeTerminalTab.value?.splitDirection || 'horizontal')

const getPaneStyle = (idx: number) => {
  if (!activeTerminalTab.value) return {}
  const panes = activeTerminalTab.value.panes
  const total = panes.reduce((s, p) => s + p.size, 0)
  const pct = (panes[idx].size / total) * 100
  if (activeTerminalTab.value.splitDirection === 'horizontal') {
    return { width: `${pct}%`, height: '100%' }
  }
  return { height: `${pct}%`, width: '100%' }
}

const fetchHosts = async () => {
  hostsLoading.value = true
  try {
    const res = await getHosts()
    hosts.value = res.data
  } catch {
    // silently fail
  } finally {
    hostsLoading.value = false
  }
}

const fetchKeys = async () => {
  try {
    const res = await getKeys()
    sshKeys.value = res.data
  } catch { /* ignore */ }
}

const createTabFromHost = (host: SshHost): Tab => {
  const tab: Tab = {
    id: `tab-${Date.now()}`,
    name: host.name,
    hostname: host.hostname,
    port: host.port,
    username: host.username,
    hostId: host.id,
    status: 'connecting',
    panes: [],
    splitDirection: 'horizontal',
  }
  const paneId = `pane-${Date.now()}`
  tab.panes = [{ id: paneId, tab, size: 1 }]
  return tab
}

const connectHost = (host: SshHost) => {
  const existing = tabs.value.find(t => t.hostId === host.id)
  if (existing) {
    activeTabId.value = existing.id
    activeHostId.value = host.id
    activePaneId.value = existing.panes[0]?.id || ''
    activeTab.value = 'terminal'
    return
  }

  const tab = createTabFromHost(host)
  tabs.value.push(tab)
  activeTabId.value = tab.id
  activeHostId.value = host.id
  activePaneId.value = tab.panes[0].id
  activeTab.value = 'terminal'
}

const closeTab = (tabId: string) => {
  const idx = tabs.value.findIndex(t => t.id === tabId)
  if (idx === -1) return
  tabs.value.splice(idx, 1)
  if (activeTabId.value === tabId) {
    activeTabId.value = tabs.value.length > 0
      ? tabs.value[Math.min(idx, tabs.value.length - 1)].id
      : ''
    activeHostId.value = activeTerminalTab.value?.hostId || ''
    activePaneId.value = activeTerminalTab.value?.panes[0]?.id || ''
  }
}

const splitHorizontal = () => {
  if (!activeTerminalTab.value) return
  const dir = activeTerminalTab.value.splitDirection
  if (dir !== 'horizontal') {
    activeTerminalTab.value.splitDirection = 'horizontal'
    activeTerminalTab.value.panes.forEach(p => p.size = 1)
    return
  }
  const newPaneId = `pane-${Date.now()}`
  activeTerminalTab.value.panes.push({
    id: newPaneId,
    tab: activeTerminalTab.value,
    size: 1,
  })
  activePaneId.value = newPaneId
}

const splitVertical = () => {
  if (!activeTerminalTab.value) return
  const dir = activeTerminalTab.value.splitDirection
  if (dir !== 'vertical') {
    activeTerminalTab.value.splitDirection = 'vertical'
    activeTerminalTab.value.panes.forEach(p => p.size = 1)
    return
  }
  const newPaneId = `pane-${Date.now()}`
  activeTerminalTab.value.panes.push({
    id: newPaneId,
    tab: activeTerminalTab.value,
    size: 1,
  })
  activePaneId.value = newPaneId
}

const closePane = (paneId: string) => {
  if (!activeTerminalTab.value) return
  const idx = activeTerminalTab.value.panes.findIndex(p => p.id === paneId)
  if (idx === -1) return
  activeTerminalTab.value.panes.splice(idx, 1)
  if (activePaneId.value === paneId) {
    activePaneId.value = activeTerminalTab.value.panes[Math.min(idx, activeTerminalTab.value.panes.length - 1)]?.id || ''
  }
}

// Drag resize for split panes
let dragStartX = 0
let dragStartY = 0
let dragPaneIdx = -1

const startDrag = (e: MouseEvent, idx: number) => {
  dragStartX = e.clientX
  dragStartY = e.clientY
  dragPaneIdx = idx
  document.addEventListener('mousemove', onDrag)
  document.addEventListener('mouseup', stopDrag)
}

const onDrag = (e: MouseEvent) => {
  if (dragPaneIdx < 0 || !activeTerminalTab.value) return
  const panes = activeTerminalTab.value.panes
  const idx = dragPaneIdx
  if (idx >= panes.length - 1) return

  const container = (e.target as HTMLElement).closest('.tv-terminals-split')
  if (!container) return
  const rect = container.getBoundingClientRect()

  if (activeTerminalTab.value.splitDirection === 'horizontal') {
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
    const relatedTabs = tabs.value.filter(t => t.hostId === host.id)
    relatedTabs.forEach(t => closeTab(t.id))
  } catch { /* cancelled */ }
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

import { provide } from 'vue'
provide('updateTabStatus', updateTabStatus)

const route = useRoute()

const route = useRoute()

onMounted(() => {
  fetchHosts()
  fetchKeys()

  const queryHost = route.query.host as string
  if (queryHost) {
    const checkHosts = () => {
      const found = hosts.value.find(h => h.hostname === queryHost || h.name === queryHost)
      if (found) {
        activeTab.value = 'terminal'
        connectHost(found)
      }
    }
    watch(hosts, checkHosts, { once: true })
  }
})
</script>

<style lang="scss" scoped>
.terminal-view {
  display: flex;
  flex-direction: column;
  margin: -24px;
  background: rgba(10, 10, 26, 0.4);
}

.page-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
  h2 { font-size: 18px; font-weight: 600; color: #fff; display: flex; align-items: center; gap: 8px; margin: 0 0 4px; }
  .subtitle { font-size: 12px; color: rgba(255, 255, 255, 0.45); margin: 0; }
}

.page-tabs {
  padding: 0 20px;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;

  :deep(.el-tabs__header) { margin-bottom: 0; }
  :deep(.el-tabs__nav-wrap)::after { background: rgba(255, 255, 255, 0.06); }
  :deep(.el-tabs__item) { color: rgba(255, 255, 255, 0.55); font-size: 14px; height: 44px; line-height: 44px; &.is-active { color: #A5B4FC; font-weight: 500; } &:hover { color: rgba(255, 255, 255, 0.75); } }
  :deep(.el-tabs__active-bar) { background: linear-gradient(90deg, #6366F1, #818CF8); height: 3px; border-radius: 2px; }
  :deep(.el-tabs__content) { flex: 1; min-height: 0; }
  :deep(.el-tab-pane) { height: 100%; }
}

.hosts-management {
  padding: 0;
}

.hosts-table {
  background: rgba(255, 255, 255, 0.04);
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  overflow: hidden;

  .host-name { font-weight: 500; color: rgba(255, 255, 255, 0.85); }
  .host-addr { font-size: 12px; color: rgba(255, 255, 255, 0.6); font-family: monospace; }
}

.tv-body {
  display: flex;
  flex: 1;
  min-height: 0;
  height: 100%;
}

.tv-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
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

  &::-webkit-scrollbar { height: 0; }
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
    width: 6px;
    height: 6px;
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

  .tv-status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;

    &.connected { background: #34D399; }
    &.connecting { background: #FBBF24; }
    &.disconnected { background: #64748B; }
    &.error { background: #F87171; }
  }
}

// Hosts panel
.hosts-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.hosts-toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 16px;
}

.hosts-table {
  flex: 1;

  :deep(.el-table__header th) {
    background: rgba(0, 0, 0, 0.3);
    color: rgba(255, 255, 255, 0.7);
  }

  :deep(.el-table__row) {
    background: transparent;
    color: rgba(255, 255, 255, 0.75);

    &:hover > td {
      background: rgba(99, 102, 241, 0.08);
    }
  }

  :deep(.el-table__body tr.el-table__row--striped td.el-table__cell) {
    background: rgba(255, 255, 255, 0.02);
  }

  :deep(td.el-table__cell),
  :deep(th.el-table__cell) {
    border-bottom-color: rgba(255, 255, 255, 0.06);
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

  .tv-status { display: none; }
  .tv-toolbar { display: none; }

  .tv-sftp-area {
    display: none;
  }
}
</style>
