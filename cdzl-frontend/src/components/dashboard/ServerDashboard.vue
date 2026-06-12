<!--
  ServerDashboard — 服务器可视化仪表盘 v2
  左侧 25% 可折叠面板，深空毛玻璃风格，卡片化布局
-->
<template>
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
        <section class="server-card animate-in" style="animation-delay: 80ms">
          <div class="card-header">
            <div class="card-title-row">
              <span class="card-icon cloud">☁</span>
              <span class="card-title">云服务器</span>
            </div>
            <div class="card-meta">
              <span v-if="data.cloud.status === 'online'" class="status-badge online">● 在线</span>
              <span v-else-if="data.cloud.status === 'offline'" class="status-badge offline">○ 离线</span>
              <span v-else class="status-badge unknown">○ 未连接</span>
            </div>
          </div>
          <div v-if="data.cloud.status === 'online' && data.cloud.network" class="net-bar">
            <span class="net-up">↑ {{ formatSpeed(data.cloud.network.up_speed) }}</span>
            <span class="net-down">↓ {{ formatSpeed(data.cloud.network.down_speed) }}</span>
          </div>
          <div class="card-body">
            <template v-if="data.cloud.status === 'online' && data.cloud.cpu && data.cloud.memory && data.cloud.disk">
              <MetricBar label="CPU" :percent="data.cloud.cpu.usage" :displayValue="data.cloud.cpu.usage.toFixed(1) + '%'" />
              <MetricBar label="内存" :percent="data.cloud.memory.percent" :displayValue="formatBytes(data.cloud.memory.used) + ' / ' + formatBytes(data.cloud.memory.total)" />
              <MetricBar label="磁盘" :percent="data.cloud.disk.percent" :displayValue="formatBytes(data.cloud.disk.used) + ' / ' + formatBytes(data.cloud.disk.total)" />
              <ServiceList
                v-if="data.cloud.docker && data.cloud.docker.total > 0"
                title="Docker"
                :running="data.cloud.docker.running"
                :total="data.cloud.docker.total"
                :items="data.cloud.docker.containers"
              />
            </template>
            <div v-else class="card-empty">{{ data.cloud.note || '暂未配置云服务器连接' }}</div>
          </div>
        </section>

        <!-- 本地服务器 -->
        <section class="server-card animate-in" style="animation-delay: 160ms">
          <div class="card-header">
            <div class="card-title-row">
              <span class="card-icon local">⬡</span>
              <span class="card-title clickable" @click="navigateToTerminal">本地服务器</span>
            </div>
            <div class="card-meta">
              <span class="status-badge" :class="data.local.status">
                {{ data.local.status === 'online' ? '● 在线' : '○ 离线' }}
              </span>
            </div>
          </div>
          <div v-if="data.local.network" class="net-bar">
            <span class="net-up">↑ {{ formatSpeed(data.local.network.up_speed) }}</span>
            <span class="net-down">↓ {{ formatSpeed(data.local.network.down_speed) }}</span>
          </div>
          <div class="card-body">
            <MetricBar label="CPU" :percent="data.local.cpu.usage" :displayValue="data.local.cpu.usage.toFixed(1) + '%'" />
            <MetricBar label="内存" :percent="data.local.memory.percent" :displayValue="formatBytes(data.local.memory.used) + ' / ' + formatBytes(data.local.memory.total)" />
            <MetricBar label="磁盘" :percent="data.local.disk.percent" :displayValue="formatBytes(data.local.disk.used) + ' / ' + formatBytes(data.local.disk.total)" />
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
        <section class="server-card animate-in" style="animation-delay: 240ms">
          <div class="card-header">
            <div class="card-title-row">
              <span class="card-icon nas">◫</span>
              <span class="card-title">NAS 服务器</span>
            </div>
            <div class="card-meta">
              <span class="status-badge" :class="data.nas.status">
                {{ data.nas.status === 'online' ? '● 在线' : data.nas.status === 'offline' ? '○ 离线' : '○ 未连接' }}
              </span>
            </div>
          </div>
          <div v-if="data.nas.status === 'online' && data.nas.network" class="net-bar">
            <span class="net-up">↑ {{ formatSpeed(data.nas.network.up_speed) }}</span>
            <span class="net-down">↓ {{ formatSpeed(data.nas.network.down_speed) }}</span>
          </div>
          <div class="card-body">
            <template v-if="data.nas.status === 'online' && data.nas.cpu && data.nas.memory && data.nas.disk">
              <MetricBar label="CPU" :percent="data.nas.cpu.usage" :displayValue="data.nas.cpu.usage.toFixed(1) + '%'" />
              <MetricBar label="内存" :percent="data.nas.memory.percent" :displayValue="formatBytes(data.nas.memory.used) + ' / ' + formatBytes(data.nas.memory.total)" />
              <MetricBar label="磁盘" :percent="data.nas.disk.percent" :displayValue="formatBytes(data.nas.disk.used) + ' / ' + formatBytes(data.nas.disk.total)" />
              <ServiceList
                v-if="data.nas.docker && data.nas.docker.total > 0"
                title="Docker"
                :running="data.nas.docker.running"
                :total="data.nas.docker.total"
                :items="data.nas.docker.containers"
              />
            </template>
            <div v-else class="card-empty">{{ data.nas.note || '暂未收到 NAS 数据' }}</div>
          </div>
        </section>
      </div>
    </div>
  </Transition>
  </template>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useMetrics } from '@/composables/useMetrics'
import { useAuthStore } from '@/stores/auth'
import MetricBar from './MetricBar.vue'
import ServiceList from './ServiceList.vue'

const router = useRouter()
const authStore = useAuthStore()

const navigateToTerminal = () => {
  router.push('/admin/terminal')
}
const isAdmin = computed(() => authStore.user?.role === 'admin')

const collapsed = ref(true)

const { data, isOnline, loading, lastUpdate, history, retry, start, stop } = useMetrics(5000)

watch(collapsed, (val) => {
  if (!val) {
    start()
  } else {
    stop()
  }
})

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

<style lang="scss" scoped>
// ========================================
// 折叠态
// ========================================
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
  background: rgba(15, 15, 35, 0.75);
  backdrop-filter: blur(16px);
  border-radius: 0 10px 10px 0;
  border: 1px solid rgba(255,255,255,0.06);
  border-left: none;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);

  &:hover {
    background: rgba(25, 25, 55, 0.9);
    padding-right: 10px;
    border-color: rgba(99, 102, 241, 0.2);
  }
}

.indicator-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  transition: all 0.3s;

  &.status-ok {
    background: #34D399;
    box-shadow: 0 0 10px rgba(52, 211, 153, 0.6);
  }
  &.status-offline {
    background: #EF4444;
    box-shadow: 0 0 8px rgba(239, 68, 68, 0.4);
  }
  &.status-unknown {
    background: #64748B;
  }
}

.indicator-label {
  font-size: 10px;
  color: rgba(255,255,255,0.4);
  writing-mode: vertical-rl;
  letter-spacing: 2px;
}

.mini-val {
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.mini-label {
  font-size: 10px;
  color: rgba(255,255,255,0.3);
  letter-spacing: 0.5px;
}

.val-ok { color: #34D399; }
.val-warning { color: #FBBF24; }
.val-critical {
  color: #F87171;
  animation: pulse-warn 1.5s ease-in-out infinite;
}

@keyframes pulse-warn {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}

// ========================================
// 展开态面板
// ========================================
.server-dashboard {
  position: fixed;
  left: 0;
  top: 0;
  bottom: 0;
  width: 25%;
  min-width: 280px;
  max-width: 380px;
  z-index: 1002;
  background: rgba(12, 12, 30, 0.65);
  backdrop-filter: blur(24px);
  border-right: 1px solid rgba(255,255,255,0.06);
  display: flex;
  flex-direction: column;
  overflow: hidden;

  &::before {
    content: '';
    position: absolute;
    top: 0;
    right: 0;
    width: 1px;
    height: 100%;
    background: linear-gradient(180deg, rgba(99,102,241,0.3) 0%, transparent 30%, transparent 70%, rgba(99,102,241,0.15) 100%);
    pointer-events: none;
  }
}

.slide-enter-active,
.slide-leave-active {
  transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1);
}
.slide-enter-from,
.slide-leave-to {
  transform: translateX(-100%);
}

// ========================================
// 面板头部
// ========================================
.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 18px 18px 14px;
  border-bottom: 1px solid rgba(255,255,255,0.06);
  flex-shrink: 0;
  position: relative;

  &::after {
    content: '';
    position: absolute;
    bottom: -1px;
    left: 18px;
    right: 18px;
    height: 1px;
    background: linear-gradient(90deg, rgba(99,102,241,0.4), transparent);
  }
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

.title-icon {
  color: #818CF8;
  font-size: 16px;
  text-shadow: 0 0 8px rgba(129, 140, 248, 0.5);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.update-time {
  font-size: 12px;
  color: rgba(255,255,255,0.3);
  font-variant-numeric: tabular-nums;
}

.btn-collapse {
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.1);
  color: rgba(255,255,255,0.6);
  width: 28px;
  height: 28px;
  border-radius: 8px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  transition: all 0.2s;

  &:hover {
    background: rgba(99, 102, 241, 0.15);
    border-color: rgba(99, 102, 241, 0.3);
    color: #A5B4FC;
  }
}

// ========================================
// 离线 / 加载态
// ========================================
.offline-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 32px;
}

.offline-icon {
  font-size: 36px;
  color: #F59E0B;
  filter: drop-shadow(0 0 8px rgba(245, 158, 11, 0.4));
}

.offline-title {
  font-size: 15px;
  font-weight: 600;
  color: rgba(255,255,255,0.8);
}

.offline-desc {
  font-size: 12px;
  color: rgba(255,255,255,0.4);
}

.offline-hint {
  font-size: 11px;
  color: rgba(255,255,255,0.25);
}

.btn-retry {
  margin-top: 10px;
  padding: 7px 24px;
  background: rgba(99, 102, 241, 0.12);
  border: 1px solid rgba(99, 102, 241, 0.3);
  color: #A5B4FC;
  border-radius: 8px;
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  transition: all 0.2s;

  &:hover {
    background: rgba(99, 102, 241, 0.22);
    border-color: rgba(99, 102, 241, 0.5);
    transform: translateY(-1px);
  }
}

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
  width: 28px;
  height: 28px;
  border: 2.5px solid rgba(99, 102, 241, 0.15);
  border-top-color: #818CF8;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

// ========================================
// 面板主体
// ========================================
.panel-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.panel-body::-webkit-scrollbar { width: 3px; }
.panel-body::-webkit-scrollbar-thumb {
  background: rgba(255,255,255,0.06);
  border-radius: 3px;
}

// ========================================
// 服务器卡片
// ========================================
.server-card {
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 14px 16px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  animation: slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;

  &:hover {
    border-color: rgba(99, 102, 241, 0.2);
    background: rgba(255, 255, 255, 0.05);
  }

  &:last-child {
    margin-bottom: 0;
  }
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.card-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.card-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  flex-shrink: 0;

  &.cloud {
    background: rgba(99, 102, 241, 0.12);
    color: #818CF8;
  }
  &.local {
    background: rgba(16, 185, 129, 0.12);
    color: #34D399;
  }
  &.nas {
    background: rgba(245, 158, 11, 0.12);
    color: #FBBF24;
  }
}

.card-title {
  font-size: 14px;
  font-weight: 600;
  color: rgba(255,255,255,0.88);
  letter-spacing: 0.3px;

  &.clickable {
    cursor: pointer;
    transition: color 0.2s;
    &:hover {
      color: #A5B4FC;
    }
  }
}

.card-meta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-badge {
  font-size: 11px;
  font-weight: 500;
  padding: 2px 8px;
  border-radius: 6px;
  background: rgba(255,255,255,0.05);

  &.online {
    color: #34D399;
    background: rgba(52, 211, 153, 0.1);
  }
  &.offline {
    color: #F87171;
    background: rgba(248, 113, 113, 0.1);
  }
  &.unknown {
    color: #94A3B8;
    background: rgba(148, 163, 184, 0.08);
  }
}

.net-bar {
  display: flex;
  gap: 12px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  margin-bottom: 10px;
  padding: 4px 10px;
  background: rgba(255,255,255,0.03);
  border-radius: 6px;
}

.net-up { color: #34D399; }
.net-down { color: #818CF8; }

.card-body {
  display: flex;
  flex-direction: column;
  gap: 0;
}

.card-empty {
  color: rgba(255,255,255,0.2);
  font-size: 12px;
  text-align: center;
  padding: 12px 0;
}

// ========================================
// 动画
// ========================================
@keyframes slideUp {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

// ========================================
// 响应式
// ========================================
@media (max-width: 767px) {
  .server-dashboard {
    width: 85%;
    min-width: unset;
    max-width: unset;
  }
}
</style>
