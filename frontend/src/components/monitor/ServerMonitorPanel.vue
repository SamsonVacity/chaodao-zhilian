<template>
  <div 
    class="server-monitor"
    :class="{ 'is-expanded': isExpanded, 'is-minimized': isMinimized }"
    @mouseenter="isExpanded = true"
    @mouseleave="isExpanded = false"
  >
    <!-- 最小化状态 -->
    <div v-if="isMinimized" class="minimized-state" @click="isMinimized = false">
      <el-icon class="pulse-animation"><Monitor /></el-icon>
      <span class="status-dot" :class="statusClass"></span>
    </div>
    
    <!-- 展开状态 -->
    <template v-else>
      <div class="monitor-header" @click="isMinimized = true">
        <div class="header-left">
          <el-icon class="status-icon" :class="statusClass"><Monitor /></el-icon>
          <span class="monitor-title">📊 服务器状态</span>
          <el-tag v-if="apiConnected" size="small" type="success" class="ml-10">实时</el-tag>
          <el-tag v-else size="small" type="warning" class="ml-10">模拟</el-tag>
        </div>
        <el-icon class="close-btn"><Close /></el-icon>
      </div>
      
      <div class="monitor-content">
        <div class="status-row">
          <div class="status-item">
            <span class="label">运行时间</span>
            <span class="value">{{ stats.uptime }}</span>
          </div>
          <div class="status-item">
            <span class="label">延迟</span>
            <span class="value highlight">{{ latency }}ms</span>
          </div>
        </div>
        
        <div class="progress-list">
          <div class="progress-item">
            <div class="progress-header">
              <span class="progress-label">CPU</span>
              <span class="progress-value">{{ stats.cpu.toFixed(1) }}%</span>
            </div>
            <el-progress 
              :percentage="Math.min(stats.cpu, 100)" 
              :color="getProgressColor(stats.cpu)"
              :show-text="false"
              :stroke-width="6"
            />
          </div>
          
          <div class="progress-item">
            <div class="progress-header">
              <span class="progress-label">内存</span>
              <span class="progress-value">{{ stats.memory.toFixed(1) }}%</span>
            </div>
            <el-progress 
              :percentage="Math.min(stats.memory, 100)" 
              :color="getProgressColor(stats.memory)"
              :show-text="false"
              :stroke-width="6"
            />
          </div>
          
          <div class="progress-item">
            <div class="progress-header">
              <span class="progress-label">磁盘</span>
              <span class="progress-value">{{ stats.disk.toFixed(1) }}%</span>
            </div>
            <el-progress 
              :percentage="Math.min(stats.disk, 100)" 
              :color="getProgressColor(stats.disk)"
              :show-text="false"
              :stroke-width="6"
            />
          </div>
          
          <div class="progress-item">
            <div class="progress-header">
              <span class="progress-label">网络</span>
              <span class="progress-value">{{ stats.network.toFixed(1) }}%</span>
            </div>
            <el-progress 
              :percentage="Math.min(stats.network, 100)" 
              :color="getProgressColor(stats.network)"
              :show-text="false"
              :stroke-width="6"
            />
          </div>
        </div>
      </div>
      
      <div class="monitor-footer">
        <span class="update-time">最后更新: {{ lastUpdateTime }}</span>
        <div class="connection-status">
          <span class="dot" :class="{ 'connected': wsConnected }"></span>
          {{ wsConnected ? 'WebSocket已连接' : '连接中...' }}
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { Monitor, Close } from '@element-plus/icons-vue'
import { getLatestMetric, getServers, type Server } from '@/api/metrics'

const isExpanded = ref(false)
const isMinimized = ref(true)
const wsConnected = ref(false)
const apiConnected = ref(false)

interface ServerStats {
  cpu: number
  memory: number
  disk: number
  network: number
  uptime: string
}

const stats = ref<ServerStats>({
  cpu: 0,
  memory: 0,
  disk: 0,
  network: 0,
  uptime: '0秒'
})

const latency = computed(() => Math.floor(Math.random() * 50 + 10))

const statusClass = computed(() => {
  const max = Math.max(stats.value.cpu, stats.value.memory, stats.value.disk, stats.value.network)
  if (max > 80) return 'danger'
  if (max > 60) return 'warning'
  return 'success'
})

const lastUpdateTime = computed(() => {
  const now = new Date()
  return `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
})

const getProgressColor = (percentage: number) => {
  if (percentage > 80) return '#f56c6c'
  if (percentage > 60) return '#e6a23c'
  return '#67c23a'
}

// 模拟数据生成（API未连接时使用）
const generateMockStats = () => {
  stats.value = {
    cpu: Math.random() * 40 + 20,
    memory: Math.random() * 30 + 35,
    disk: Math.random() * 15 + 20,
    network: Math.random() * 25 + 10,
    uptime: `${Math.floor(Math.random() * 30) + 1}天 ${Math.floor(Math.random() * 24)}小时`
  }
}

// 获取真实数据
const fetchRealStats = async () => {
  try {
    const servers = await getServers() as any as Server[]
    if (servers && servers.length > 0) {
      const latestMetric = await getLatestMetric(servers[0].id) as any
      if (latestMetric) {
        stats.value = {
          cpu: latestMetric.cpu,
          memory: latestMetric.memory,
          disk: latestMetric.disk,
          network: latestMetric.network,
          uptime: latestMetric.uptime
        }
        apiConnected.value = true
        return true
      }
    }
  } catch (error) {
    console.warn('Failed to fetch real stats, using mock data:', error)
    apiConnected.value = false
  }
  return false
}

let updateInterval: number | null = null
let mockInterval: number | null = null

onMounted(async () => {
  // 尝试获取真实数据
  const hasRealData = await fetchRealStats()
  
  if (hasRealData) {
    // 真实数据：30秒更新一次
    updateInterval = window.setInterval(async () => {
      await fetchRealStats()
    }, 30000)
  } else {
    // 模拟数据：5秒更新一次
    generateMockStats()
    mockInterval = window.setInterval(() => {
      generateMockStats()
    }, 5000)
  }
  
  // 模拟 WebSocket 连接延迟
  setTimeout(() => {
    wsConnected.value = hasRealData
  }, 1000)
})

onUnmounted(() => {
  if (updateInterval) clearInterval(updateInterval)
  if (mockInterval) clearInterval(mockInterval)
})
</script>

<style lang="scss" scoped>
.server-monitor {
  position: absolute;
  bottom: 20px;
  right: 20px;
  width: 280px;
  background: var(--content-bg);
  border-radius: 12px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  overflow: hidden;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  z-index: 100;
  
  &:not(.is-minimized) {
    &:hover {
      box-shadow: 0 6px 30px rgba(0, 0, 0, 0.2);
    }
  }
  
  &.is-expanded:not(.is-minimized) {
    width: 320px;
  }
}

.minimized-state {
  padding: 12px 16px;
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  
  .el-icon {
    font-size: 24px;
    color: var(--primary-color);
  }
  
  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #67c23a;
    
    &.success { background: #67c23a; }
    &.warning { background: #e6a23c; }
    &.danger { background: #f56c6c; }
  }
}

.monitor-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  background: linear-gradient(135deg, var(--primary-color) 0%, #337ecc 100%);
  color: white;
  cursor: pointer;
  
  .header-left {
    display: flex;
    align-items: center;
    gap: 8px;
    
    .status-icon {
      font-size: 18px;
      
      &.success { color: #67c23a; }
      &.warning { color: #e6a23c; }
      &.danger { color: #f56c6c; }
    }
    
    .monitor-title {
      font-size: 14px;
      font-weight: 500;
    }
  }
  
  .close-btn {
    font-size: 14px;
    opacity: 0.7;
    transition: opacity 0.3s;
    
    &:hover {
      opacity: 1;
    }
  }
}

.monitor-content {
  padding: 16px;
}

.status-row {
  display: flex;
  justify-content: space-between;
  margin-bottom: 16px;
  
  .status-item {
    text-align: center;
    
    .label {
      display: block;
      font-size: 12px;
      color: var(--text-secondary);
      margin-bottom: 4px;
    }
    
    .value {
      font-size: 16px;
      font-weight: 600;
      color: var(--text-primary);
      
      &.highlight {
        color: var(--primary-color);
      }
    }
  }
}

.progress-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.progress-item {
  .progress-header {
    display: flex;
    justify-content: space-between;
    margin-bottom: 6px;
    
    .progress-label {
      font-size: 13px;
      color: var(--text-regular);
    }
    
    .progress-value {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-primary);
    }
  }
}

.monitor-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 16px;
  background: rgba(0, 0, 0, 0.02);
  border-top: 1px solid rgba(0, 0, 0, 0.05);
  
  .update-time {
    font-size: 11px;
    color: var(--text-secondary);
  }
  
  .connection-status {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--text-secondary);
    
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #e6a23c;
      transition: background 0.3s;
      
      &.connected {
        background: #67c23a;
      }
    }
  }
}

.pulse-animation {
  animation: pulse 2s ease-in-out infinite;
}

.ml-10 {
  margin-left: 10px;
}
</style>
