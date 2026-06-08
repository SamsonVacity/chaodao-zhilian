<!--
  ServerDashboard — 服务器可视化仪表盘
  左侧 25% 可折叠面板，深空毛玻璃风格
-->
<template>
  <!-- 管理员才显示 -->
  <template v-if="isAdmin">
  <!-- 折叠态：迷你状态栏 -->
  <div v-if="collapsed" class="dashboard-collapsed" @click="collapsed = false">
    <div class="collapsed-indicator">
      <div class="indicator-dot" :class="overallStatus"></div>
      <template v-if="data">
        <span class="mini-val" :class="getThresholdClass(data.local?.cpu?.usage)">{{ data.local?.cpu?.usage ?? '-' }}%</span>
        <span class="mini-label">CPU</span>
        <span class="mini-val" :class="getThresholdClass(data.local?.memory?.percent)">{{ data.local?.memory?.percent ?? '-' }}%</span>
        <span class="mini-label">MEM</span>
      </template>
      <span v-else class="indicator-label">S</span>
    </div>
  </div>

  <!-- 展开态：完整面板 -->
  <Transition name="slide">
    <div v-if="!collapsed" class="server-dashboard">
      <div class="panel-header">
        <div class="header-title">
          <span class="title-icon">◉</span>
          <span>服务器监控</span>
        </div>
        <div class="header-actions">
          <span v-if="lastUpdate" class="update-time">{{ formatTime(lastUpdate) }}</span>
          <button class="btn-collapse" @click="collapsed = true" title="收起">◀</button>
        </div>
      </div>

      <div v-if="!isOnline" class="offline-placeholder">
        <div class="offline-icon">⚠</div>
        <div class="offline-title">数据源离线</div>
        <div class="offline-desc">cdzl-metrics 服务不可用</div>
        <div class="offline-hint">主站功能不受影响</div>
        <button class="btn-retry" @click="retry">重试</button>
      </div>

      <div v-else-if="loading" class="loading-state">
        <div class="loading-spinner"></div>
        <span>连接中…</span>
      </div>

      <div v-else-if="data" class="panel-body">
        <!-- 云服务器 -->
        <section class="server-section">
          <div class="section-header">
            <span class="section-icon">☁</span>
            <span class="section-title">云服务器</span>
            <span v-if="data.cloud.status === 'online'" class="section-status online">● 在线</span>
            <span v-else-if="data.cloud.status === 'offline'" class="section-status warning">○ 离线</span>
            <span v-else class="section-status offline">○ 未连接</span>
            <div v-if="data.cloud.status === 'online' && data.cloud.network" class="header-net">
              <span class="net-up">↑ {{ formatSpeed(data.cloud.network.up_speed) }}</span>
              <span class="net-down">↓ {{ formatSpeed(data.cloud.network.down_speed) }}</span>
            </div>
          </div>
          <div class="section-body">
            <template v-if="data.cloud.status === 'online' && data.cloud.cpu && data.cloud.memory && data.cloud.disk">
              <MetricBar label="CPU" :history="history.cloud.cpu" :percent="data.cloud.cpu.usage" :displayValue="data.cloud.cpu.usage.toFixed(1) + '%'" />
              <MetricBar label="内存" :history="history.cloud.memory" :percent="data.cloud.memory.percent" :displayValue="formatBytes(data.cloud.memory.used) + ' / ' + formatBytes(data.cloud.memory.total)" />
              <MetricBar label="磁盘" :history="history.cloud.disk" :percent="data.cloud.disk.percent" :displayValue="formatBytes(data.cloud.disk.used) + ' / ' + formatBytes(data.cloud.disk.total)" />
              <ServiceList
                v-if="data.cloud.docker && data.cloud.docker.total > 0"
                title="Docker"
                :running="data.cloud.docker.running"
                :total="data.cloud.docker.total"
                :items="data.cloud.docker.containers"
              />
            </template>
            <div v-else class="db-empty">{{ data.cloud.note || '暂未配置云服务器连接' }}</div>
          </div>
        </section>

        <!-- 本地服务器 -->
        <section class="server-section">
          <div class="section-header">
            <span class="section-icon">⬡</span>
            <span class="section-title">本地服务器</span>
            <span class="section-status" :class="data.local.status">
              {{ data.local.status === 'online' ? '● 在线' : '○ 离线' }}
            </span>
            <div v-if="data.local.network" class="header-net">
              <span class="net-up">↑ {{ formatSpeed(data.local.network.up_speed) }}</span>
              <span class="net-down">↓ {{ formatSpeed(data.local.network.down_speed) }}</span>
            </div>
          </div>
          <div class="section-body">
            <MetricBar label="CPU" :history="history.local.cpu" :percent="data.local.cpu.usage" :displayValue="data.local.cpu.usage.toFixed(1) + '%'" />
            <MetricBar label="内存" :history="history.local.memory" :percent="data.local.memory.percent" :displayValue="formatBytes(data.local.memory.used) + ' / ' + formatBytes(data.local.memory.total)" />
            <MetricBar label="磁盘" :history="history.local.disk" :percent="data.local.disk.percent" :displayValue="formatBytes(data.local.disk.used) + ' / ' + formatBytes(data.local.disk.total)" />
            <ServiceList
              v-if="data.local.docker"
              title="Docker"
              :running="data.local.docker.running"
              :total="data.local.docker.total"
              :items="data.local.docker.containers"
            />
          </div>
        </section>

        <!-- NAS -->
        <section class="server-section">
          <div class="section-header">
            <span class="section-icon">◫</span>
            <span class="section-title">NAS</span>
            <span class="section-status" :class="data.nas.status">
              {{ data.nas.status === 'online' ? '● 在线' : data.nas.status === 'offline' ? '○ 离线' : '○ 未连接' }}
            </span>
            <div v-if="data.nas.status === 'online' && data.nas.network" class="header-net">
              <span class="net-up">↑ {{ formatSpeed(data.nas.network.up_speed) }}</span>
              <span class="net-down">↓ {{ formatSpeed(data.nas.network.down_speed) }}</span>
            </div>
          </div>
          <div class="section-body">
            <template v-if="data.nas.status === 'online' && data.nas.cpu && data.nas.memory && data.nas.disk">
              <MetricBar label="CPU" :history="history.nas.cpu" :percent="data.nas.cpu.usage" :displayValue="data.nas.cpu.usage.toFixed(1) + '%'" />
              <MetricBar label="内存" :history="history.nas.memory" :percent="data.nas.memory.percent" :displayValue="formatBytes(data.nas.memory.used) + ' / ' + formatBytes(data.nas.memory.total)" />
              <MetricBar label="磁盘" :history="history.nas.disk" :percent="data.nas.disk.percent" :displayValue="formatBytes(data.nas.disk.used) + ' / ' + formatBytes(data.nas.disk.total)" />
              <ServiceList
                v-if="data.nas.docker && data.nas.docker.total > 0"
                title="Docker"
                :running="data.nas.docker.running"
                :total="data.nas.docker.total"
                :items="data.nas.docker.containers"
              />
            </template>
            <div v-else class="db-empty">{{ data.nas.note || '暂未收到 NAS 数据' }}</div>
          </div>
        </section>
      </div>
    </div>
  </Transition>
  </template>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useMetrics } from '@/composables/useMetrics'
import { useAuthStore } from '@/stores/auth'
import MetricBar from './MetricBar.vue'
import ServiceList from './ServiceList.vue'

const authStore = useAuthStore()
const isAdmin = computed(() => authStore.user?.role === 'admin')

const collapsed = ref(true) // 默认折叠

const { data, isOnline, loading, lastUpdate, history, retry, start, stop } = useMetrics(5000)

// 展开时开始轮询，折叠时停止
watch(collapsed, (val) => {
  if (!val) {
    start()
  } else {
    stop()
  }
})

// 阈值判断
function getThresholdClass(val?: number) {
  if (!val) return ''
  if (val >= 80) return 'val-critical'
  if (val >= 60) return 'val-warning'
  return 'val-ok'
}

const overallStatus = computed(() => {
  if (!isOnline.value) return 'status-offline'
  if (!data.value) return 'status-unknown'
  return 'status-ok'
})

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  return (bytes / Math.pow(1024, i)).toFixed(i > 1 ? 1 : 0) + ' ' + units[i]
}

function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec < 1024) return bytesPerSec.toFixed(0) + ' B/s'
  if (bytesPerSec < 1048576) return (bytesPerSec / 1024).toFixed(1) + ' KB/s'
  return (bytesPerSec / 1048576).toFixed(1) + ' MB/s'
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}
</script>

<style scoped>
.dashboard-collapsed {
  position: fixed;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  z-index: 1002;
  cursor: pointer;
}
.collapsed-indicator {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 12px 6px;
  background: rgba(20, 20, 40, 0.7);
  backdrop-filter: blur(12px);
  border-radius: 0 8px 8px 0;
  border: 1px solid rgba(255,255,255,0.06);
  border-left: none;
  transition: all 0.3s;
}
.collapsed-indicator:hover {
  background: rgba(30, 30, 60, 0.85);
  padding-right: 10px;
}
.indicator-dot { width: 8px; height: 8px; border-radius: 50%; }
.indicator-dot.status-ok { background: #10B981; box-shadow: 0 0 8px rgba(16,185,129,0.5); }
.indicator-dot.status-offline { background: #EF4444; }
.indicator-dot.status-unknown { background: #6B7280; }
.indicator-label {
  font-size: 10px;
  color: rgba(255,255,255,0.4);
  writing-mode: vertical-rl;
  letter-spacing: 2px;
}
.mini-val {
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.mini-label {
  font-size: 8px;
  color: rgba(255,255,255,0.3);
  letter-spacing: 0.5px;
}
.val-ok { color: #10B981; }
.val-warning { color: #FBBF24; }
.val-critical { color: #F87171; animation: pulse-warn 1.5s ease-in-out infinite; }
@keyframes pulse-warn { 0%, 100% { opacity: 1; } 50% { opacity: 0.6; } }

.server-dashboard {
  position: fixed;
  left: 0;
  top: 0;
  bottom: 0;
  width: 25%;
  min-width: 280px;
  max-width: 400px;
  z-index: 1002;
  background: rgba(20, 20, 40, 0.6);
  backdrop-filter: blur(20px);
  border-right: 1px solid rgba(255,255,255,0.06);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.slide-enter-active, .slide-leave-active {
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}
.slide-enter-from, .slide-leave-to {
  transform: translateX(-100%);
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 16px 12px;
  border-bottom: 1px solid rgba(255,255,255,0.06);
  flex-shrink: 0;
}
.header-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: rgba(255,255,255,0.9);
  letter-spacing: 0.5px;
}
.title-icon { color: #6366F1; font-size: 16px; }
.header-actions { display: flex; align-items: center; gap: 10px; }
.update-time {
  font-size: 11px;
  color: rgba(255,255,255,0.3);
  font-variant-numeric: tabular-nums;
}
.btn-collapse {
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.15);
  color: rgba(255,255,255,0.6);
  width: 28px;
  height: 28px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  transition: all 0.2s;
}
.btn-collapse:hover {
  background: rgba(255,255,255,0.12);
  color: rgba(255,255,255,0.9);
}

.offline-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 32px;
}
.offline-icon { font-size: 32px; color: #F59E0B; }
.offline-title { font-size: 15px; font-weight: 600; color: rgba(255,255,255,0.8); }
.offline-desc { font-size: 12px; color: rgba(255,255,255,0.4); }
.offline-hint { font-size: 11px; color: rgba(255,255,255,0.25); }
.btn-retry {
  margin-top: 8px;
  padding: 6px 20px;
  background: rgba(99, 102, 241, 0.15);
  border: 1px solid rgba(99, 102, 241, 0.3);
  color: #818CF8;
  border-radius: 6px;
  cursor: pointer;
  font-size: 12px;
}
.btn-retry:hover { background: rgba(99, 102, 241, 0.25); }

.loading-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: rgba(255,255,255,0.4);
  font-size: 13px;
}
.loading-spinner {
  width: 24px;
  height: 24px;
  border: 2px solid rgba(99, 102, 241, 0.2);
  border-top-color: #6366F1;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

.panel-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px 16px;
}
.panel-body::-webkit-scrollbar { width: 3px; }
.panel-body::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); border-radius: 3px; }

.server-section {
  margin-bottom: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid rgba(255,255,255,0.04);
}
.server-section:last-child { border-bottom: none; margin-bottom: 0; }
.section-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
}
.section-icon { font-size: 14px; color: #818CF8; }
.section-title {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255,255,255,0.85);
  letter-spacing: 0.5px;
}
.section-status { font-size: 11px; margin-left: auto; }
.section-status.online { color: #10B981; }
.section-status.offline { color: #EF4444; }

.header-net {
  display: flex;
  gap: 6px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  margin-left: 8px;
}
.net-up { color: #10B981; }
.net-down { color: #6366F1; }

.db-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 0;
  font-size: 12px;
}
.db-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
.db-ok { background: #10B981; box-shadow: 0 0 6px rgba(16,185,129,0.4); }
.db-type { color: rgba(255,255,255,0.6); font-weight: 600; min-width: 60px; }
.db-host { color: rgba(255,255,255,0.4); font-variant-numeric: tabular-nums; flex: 1; }
.db-conn { color: rgba(255,255,255,0.35); font-size: 11px; }
.db-status { font-size: 13px; }
.text-ok { color: #10B981; }
.db-empty { color: rgba(255,255,255,0.2); font-size: 12px; text-align: center; padding: 8px 0; }

@media (max-width: 767px) {
  .server-dashboard { width: 85%; min-width: unset; max-width: unset; }
}
</style>
