<!--
  终端管理主页面
  左侧：Vault 主机列表
  右侧：终端标签页区域
-->
<template>
  <div class="terminal-view">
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

        <!-- 终端内容区 -->
        <div class="tv-terminals">
          <TerminalTab
            v-for="tab in tabs"
            :key="tab.id"
            :tab="tab"
            :active="tab.id === activeTabId"
          />
          <!-- 空状态 -->
          <div v-if="tabs.length === 0" class="tv-empty">
            <el-icon :size="64" color="rgba(255,255,255,0.15)"><Monitor /></el-icon>
            <p class="tv-empty-text">从左侧选择主机开始连接</p>
            <p class="tv-empty-hint">或点击「新建主机」添加服务器</p>
          </div>
        </div>

        <!-- 底部状态栏 -->
        <div class="tv-status" v-if="activeTab">
          <span class="tv-status-item">
            <span class="tv-status-dot" :class="activeTab.status" />
            {{ activeTab.hostname }}:{{ activeTab.port }}
          </span>
          <span class="tv-status-item">{{ activeTab.username }}@{{ activeTab.name }}</span>
        </div>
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
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { Monitor, Plus, Close } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import VaultSidebar from './VaultSidebar.vue'
import TerminalTab from './TerminalTab.vue'
import HostDialog from './HostDialog.vue'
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
}

const hosts = ref<SshHost[]>([])
const hostsLoading = ref(false)
const sshKeys = ref<SshKey[]>([])
const tabs = ref<Tab[]>([])
const activeTabId = ref('')
const activeHostId = ref('')
const showHostDialog = ref(false)
const editingHost = ref<SshHost | null>(null)

const activeTab = computed(() => tabs.value.find(t => t.id === activeTabId.value))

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

const connectHost = (host: SshHost) => {
  // Check if already connected
  const existing = tabs.value.find(t => t.hostId === host.id)
  if (existing) {
    activeTabId.value = existing.id
    activeHostId.value = host.id
    return
  }

  const tab: Tab = {
    id: `tab-${Date.now()}`,
    name: host.name,
    hostname: host.hostname,
    port: host.port,
    username: host.username,
    hostId: host.id,
    status: 'connecting',
  }
  tabs.value.push(tab)
  activeTabId.value = tab.id
  activeHostId.value = host.id
}

const closeTab = (tabId: string) => {
  const idx = tabs.value.findIndex(t => t.id === tabId)
  if (idx === -1) return
  tabs.value.splice(idx, 1)
  if (activeTabId.value === tabId) {
    activeTabId.value = tabs.value.length > 0
      ? tabs.value[Math.min(idx, tabs.value.length - 1)].id
      : ''
    activeHostId.value = activeTab.value?.hostId || ''
  }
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
    // Close related tabs
    const relatedTabs = tabs.value.filter(t => t.hostId === host.id)
    relatedTabs.forEach(t => closeTab(t.id))
  } catch { /* cancelled */ }
}

const onHostSaved = () => {
  showHostDialog.value = false
  editingHost.value = null
  fetchHosts()
}

// Watch tab status changes from TerminalTab
const updateTabStatus = (tabId: string, status: Tab['status']) => {
  const tab = tabs.value.find(t => t.id === tabId)
  if (tab) tab.status = status
}

// Provide tab status updater to child
import { provide } from 'vue'
provide('updateTabStatus', updateTabStatus)

onMounted(() => {
  fetchHosts()
  fetchKeys()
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

// Terminal area
.tv-terminals {
  flex: 1;
  position: relative;
  min-height: 0;
}

.tv-empty {
  position: absolute;
  inset: 0;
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

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

@media (max-width: 767px) {
  .terminal-view {
    margin: -16px;
    height: calc(100vh - 56px - 44px);
  }

  .tv-status {
    display: none;
  }
}
</style>
