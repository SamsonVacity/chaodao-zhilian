<!--
  Vault 主机列表侧栏
  支持分组、搜索、收藏筛选、服务器状态显示
-->
<template>
  <div class="vault-sidebar">
    <!-- 搜索栏 -->
    <div class="vs-search">
      <el-input
        v-model="searchText"
        placeholder="搜索主机..."
        clearable
        size="small"
        :prefix-icon="Search"
        class="vs-search-input"
      />
    </div>

    <!-- 快捷筛选 -->
    <div class="vs-filters">
      <div
        class="vs-filter-chip"
        :class="{ active: activeFilter === 'all' }"
        @click="activeFilter = 'all'"
      >
        全部
        <span class="vs-filter-count">{{ hosts.length }}</span>
      </div>
      <div
        class="vs-filter-chip"
        :class="{ active: activeFilter === 'favorites' }"
        @click="activeFilter = 'favorites'"
      >
        收藏
        <span class="vs-filter-count">{{ favoriteCount }}</span>
      </div>
      <div
        v-for="group in groups"
        :key="group"
        class="vs-filter-chip"
        :class="{ active: activeFilter === group }"
        @click="activeFilter = group"
      >
        {{ group }}
        <span class="vs-filter-count">{{ groupCounts[group] }}</span>
      </div>
      <div
        class="vs-filter-chip refresh-chip"
        @click="refreshStatus"
        v-loading="statusLoading"
      >
        <el-icon><Refresh /></el-icon>
      </div>
    </div>

    <!-- 主机列表 -->
    <div class="vs-list" v-loading="loading">
      <template v-if="filteredHosts.length > 0">
        <div
          v-for="host in filteredHosts"
          :key="host.id"
          class="vs-host-item"
          :class="{ active: host.id === activeHostId }"
          @click="$emit('selectHost', host)"
          @dblclick="$emit('editHost', host)"
        >
          <div class="vs-host-icon">
            <el-icon :size="18"><Monitor /></el-icon>
          </div>
          <div class="vs-host-info">
            <div class="vs-host-name">
              <span>{{ host.name }}</span>
              <el-icon v-if="host.is_favorite" class="vs-host-fav" :size="12"><Star /></el-icon>
            </div>
            <div class="vs-host-detail">
              {{ host.username }}@{{ host.hostname }}:{{ host.port }}
            </div>
          </div>
          <!-- 服务器状态指示 -->
          <div
            v-if="hostStatus[host.hostname]"
            class="vs-host-status"
            @click.stop="showStatus(host)"
          >
            <el-tooltip placement="right" :show-after="200">
              <template #content>
                <div class="vs-status-tooltip">
                  <div>CPU: {{ hostStatus[host.hostname]?.cpu }}%</div>
                  <div>内存: {{ hostStatus[host.hostname]?.memory }}%</div>
                  <div>磁盘: {{ hostStatus[host.hostname]?.disk }}%</div>
                </div>
              </template>
              <span class="vs-status-dot" :class="getStatusClass(host.hostname)" />
            </el-tooltip>
          </div>
          <div class="vs-host-actions">
            <el-dropdown trigger="click" @command="(cmd: string) => handleCommand(cmd, host)">
              <el-icon class="vs-host-more" @click.stop><MoreFilled /></el-icon>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="connect">
                    <el-icon><Connection /></el-icon>连接
                  </el-dropdown-item>
                  <el-dropdown-item command="edit">
                    <el-icon><Edit /></el-icon>编辑
                  </el-dropdown-item>
                  <el-dropdown-item command="test">
                    <el-icon><Promotion /></el-icon>测试连接
                  </el-dropdown-item>
                  <el-dropdown-item divided command="delete" class="danger-item">
                    <el-icon><Delete /></el-icon>删除
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </div>
      </template>

      <!-- 空状态 -->
      <div v-else-if="!loading" class="vs-empty">
        <el-icon :size="36" color="rgba(255,255,255,0.15)"><Monitor /></el-icon>
        <p v-if="searchText">无匹配主机</p>
        <p v-else>暂无主机</p>
        <el-button v-if="!searchText" size="small" type="primary" text @click="$emit('refresh')">
          刷新列表
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { Search, Monitor, Star, MoreFilled, Connection, Edit, Promotion, Delete, Refresh } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { testHost, type SshHost } from '@/api/terminal'

const props = defineProps<{
  hosts: SshHost[]
  loading: boolean
  activeHostId: string
}>()

const emit = defineEmits<{
  selectHost: [host: SshHost]
  editHost: [host: SshHost]
  deleteHost: [host: SshHost]
  refresh: []
}>()

const searchText = ref('')
const activeFilter = ref('all')
const statusLoading = ref(false)
const hostStatus = ref<Record<string, { cpu: number; memory: number; disk: number; online: boolean }>>({})

const favoriteCount = computed(() => props.hosts.filter(h => h.is_favorite).length)

const groups = computed(() => {
  const g = new Set(props.hosts.map(h => h.group_name).filter(Boolean))
  return Array.from(g).sort()
})

const groupCounts = computed(() => {
  const counts: Record<string, number> = {}
  for (const h of props.hosts) {
    if (h.group_name) {
      counts[h.group_name] = (counts[h.group_name] || 0) + 1
    }
  }
  return counts
})

const filteredHosts = computed(() => {
  let list = props.hosts
  if (activeFilter.value === 'favorites') {
    list = list.filter(h => h.is_favorite)
  } else if (activeFilter.value !== 'all') {
    list = list.filter(h => h.group_name === activeFilter.value)
  }
  if (searchText.value) {
    const q = searchText.value.toLowerCase()
    list = list.filter(h =>
      h.name.toLowerCase().includes(q) ||
      h.hostname.toLowerCase().includes(q) ||
      h.username.toLowerCase().includes(q) ||
      h.group_name?.toLowerCase().includes(q)
    )
  }
  return list
})

const refreshStatus = async () => {
  statusLoading.value = true
  try {
    const metricsBase = import.meta.env.VITE_METRICS_API_URL || '/metrics-api'

    const fetchServerStatus = async (url: string) => {
      try {
        const res = await fetch(`${metricsBase}${url}`)
        if (!res.ok) return null
        return await res.json()
      } catch { return null }
    }

    // 获取本地服务器状态
    const localData = await fetchServerStatus('/v1/local')
    if (localData?.cpu) {
      // 查找本地主机（hostname 包含 localhost 或 127.0.0.1 或内网 IP）
      const localHost = props.hosts.find(h => 
        h.hostname === 'localhost' || 
        h.hostname === '127.0.0.1' ||
        h.hostname.startsWith('192.168.') ||
        h.hostname.startsWith('10.') ||
        h.hostname.startsWith('172.')
      )
      if (localHost) {
        hostStatus.value[localHost.hostname] = {
          cpu: localData.cpu.percent || 0,
          memory: localData.memory?.percent || 0,
          disk: localData.disk?.percent || 0,
          online: true,
        }
      }
    }

    // 获取云服务器状态
    const cloudData = await fetchServerStatus('/v1/cloud')
    if (cloudData?.cpu) {
      // 查找云服务器（公网 IP）
      const cloudHost = props.hosts.find(h => 
        !h.hostname.startsWith('192.168.') &&
        !h.hostname.startsWith('10.') &&
        !h.hostname.startsWith('172.') &&
        h.hostname !== 'localhost' &&
        h.hostname !== '127.0.0.1'
      )
      if (cloudHost) {
        hostStatus.value[cloudHost.hostname] = {
          cpu: cloudData.cpu.percent || 0,
          memory: cloudData.memory?.percent || 0,
          disk: cloudData.disk?.percent || 0,
          online: true,
        }
      }
    }
  } catch (e: any) {
    console.warn('Failed to refresh server status:', e?.message)
  } finally {
    statusLoading.value = false
  }
}

const getStatusClass = (hostname: string) => {
  const s = hostStatus.value[hostname]
  if (!s || !s.online) return 'offline'
  if (s.cpu > 90 || s.memory > 90) return 'warning'
  return 'online'
}

const showStatus = (host: SshHost) => {
  const s = hostStatus.value[host.hostname]
  if (s) {
    ElMessage.info(`${host.name}: CPU ${s.cpu}% | 内存 ${s.memory}% | 磁盘 ${s.disk}%`)
  }
}

const handleCommand = async (cmd: string, host: SshHost) => {
  if (cmd === 'connect') {
    emit('selectHost', host)
  } else if (cmd === 'edit') {
    emit('editHost', host)
  } else if (cmd === 'delete') {
    emit('deleteHost', host)
  } else if (cmd === 'test') {
    try {
      const res = await testHost(host.id)
      if (res.status === 'ok') {
        ElMessage.success('连接测试成功')
      } else {
        ElMessage.error(`连接失败: ${res.message}`)
      }
    } catch {
      ElMessage.error('测试连接失败')
    }
  }
}

onMounted(() => {
  refreshStatus()
})
</script>

<style lang="scss" scoped>
.vault-sidebar {
  width: 280px;
  min-width: 280px;
  display: flex;
  flex-direction: column;
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(0, 0, 0, 0.2);
}

.vs-search {
  padding: 12px;
  flex-shrink: 0;

  :deep(.vs-search-input) {
    .el-input__wrapper {
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.08);
      box-shadow: none;
      border-radius: 8px;

      &:hover, &.is-focus {
        border-color: rgba(99, 102, 241, 0.3);
      }
    }

    .el-input__inner {
      color: rgba(255, 255, 255, 0.8);
      &::placeholder { color: rgba(255, 255, 255, 0.3); }
    }

    .el-input__prefix .el-icon {
      color: rgba(255, 255, 255, 0.3);
    }
  }
}

.vs-filters {
  display: flex;
  gap: 6px;
  padding: 0 12px 12px;
  flex-shrink: 0;
}

.vs-filter-chip {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
  cursor: pointer;
  transition: all 0.2s;
  background: rgba(255, 255, 255, 0.04);

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.7);
  }

  &.active {
    background: rgba(99, 102, 241, 0.15);
    color: #A5B4FC;
  }

  &.refresh-chip {
    padding: 4px 8px;
    margin-left: auto;
  }

  .vs-filter-count {
    font-size: 11px;
    opacity: 0.6;
  }
}

.vs-list {
  flex: 1;
  overflow-y: auto;
  padding: 0 8px;

  &::-webkit-scrollbar { width: 4px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.1);
    border-radius: 2px;
  }
}

.vs-host-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s;
  border: 1px solid transparent;
  margin-bottom: 2px;

  &:hover {
    background: rgba(99, 102, 241, 0.08);
    border-color: rgba(99, 102, 241, 0.15);

    .vs-host-more { opacity: 1; }
  }

  &.active {
    background: linear-gradient(90deg, rgba(99, 102, 241, 0.15), rgba(99, 102, 241, 0.05));
    border-color: rgba(99, 102, 241, 0.25);
    border-left: 3px solid #6366F1;
  }
}

.vs-host-icon {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: rgba(99, 102, 241, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #818CF8;
  flex-shrink: 0;
}

.vs-host-info {
  flex: 1;
  min-width: 0;
}

.vs-host-name {
  font-size: 13px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.85);
  display: flex;
  align-items: center;
  gap: 4px;

  .vs-host-fav {
    color: #FBBF24;
  }
}

.vs-host-detail {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.35);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-top: 2px;
}

.vs-host-actions {
  flex-shrink: 0;
}

.vs-host-status {
  flex-shrink: 0;
  cursor: pointer;
  padding: 4px;
}

.vs-status-dot {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #64748B;

  &.online { background: #34D399; }
  &.warning { background: #FBBF24; }
  &.offline { background: #64748B; }
}

.vs-status-tooltip {
  font-size: 12px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.85);
}

.vs-host-more {
  opacity: 0;
  transition: opacity 0.15s;
  color: rgba(255, 255, 255, 0.4);
  cursor: pointer;
  padding: 4px;

  &:hover { color: rgba(255, 255, 255, 0.8); }
}

.vs-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  gap: 8px;

  p {
    color: rgba(255, 255, 255, 0.3);
    font-size: 13px;
    margin: 0;
  }
}

.danger-item {
  color: #F87171 !important;
}

@media (max-width: 767px) {
  .vault-sidebar {
    width: 220px;
    min-width: 220px;
  }
}
</style>
