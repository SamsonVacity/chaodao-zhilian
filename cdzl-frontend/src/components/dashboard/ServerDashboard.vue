<!--
  ServerDashboard — 服务器可视化仪表盘
  左侧 25% 可折叠面板，深空毛玻璃风格
  三大模块：云服务器 / 本机 / NAS
-->
<template>
  <!-- 折叠态：边缘指示条 -->
  <div v-if="collapsed" class="dashboard-collapsed" @click="collapsed = false">
    <div class="collapsed-indicator">
      <div class="indicator-dot" :class="overallStatus"></div>
      <span class="indicator-label">S</span>
    </div>
  </div>

  <!-- 展开态：完整面板 -->
  <Transition name="slide">
    <div v-if="!collapsed" class="server-dashboard">
      <!-- 面板头部 -->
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

      <!-- 离线占位 -->
      <div v-if="!isOnline" class="offline-placeholder">
        <div class="offline-icon">⚠</div>
        <div class="offline-title">数据源离线</div>
        <div class="offline-desc">cdzl-metrics 服务不可用</div>
        <div class="offline-hint">主站功能不受影响</div>
        <button class="btn-retry" @click="retry">重试</button>
      </div>

      <!-- 加载中 -->
      <div v-else-if="loading" class="loading-state">
        <div class="loading-spinner"></div>
        <span>连接中…</span>
      </div>

      <!-- 数据面板 -->
      <div v-else-if="data" class="panel-body">
        <!-- 模块一：云服务器 -->
        <section class="server-section">
          <div class="section-header">
            <span class="section-icon">☁</span>
            <span class="section-title">云服务器</span>
            <span class="section-status" :class="data.cloud.status">
              {{ data.cloud.status === 'online' ? '● 在线' : '○ 离线' }}
            </span>
          </div>
          <div class="section-body">
            <MetricBar label="CPU" :percent="data.cloud.cpu.usage" :displayValue="data.cloud.cpu.usage.toFixed(1) + '%'" />
            <Sparkline :data="cpuHistory" color="#6366F1" :height="28" />
            <MetricBar label="内存" :percent="data.cloud.memory.percent" :displayValue="formatBytes(data.cloud.memory.used) + ' / ' + formatBytes(data.cloud.memory.total)" />
            <MetricBar label="磁盘" :percent="data.cloud.disk.percent" :displayValue="formatBytes(data.cloud.disk.used) + ' / ' + formatBytes(data.cloud.disk.total)" />
            <div class="network-row">
              <span class="net-label">网络</span>
              <span class="net-up">↑ {{ formatSpeed(data.cloud.network.up_speed) }}</span>
              <span class="net-down">↓ {{ formatSpeed(data.cloud.network.down_speed) }}</span>
            </div>
            <ServiceList
              v-if="data.cloud.services"
              title="容器"
              :running="data.cloud.services.running"
              :total="data.cloud.services.total"
              :items="data.cloud.services.containers"
            />
            <div class="net-sparkline">
              <div class="spark-label">网络波形</div>
              <div class="spark-row">
                <span class="spark-tag up">↑ 上行</span>
                <Sparkline :data="cloudNetUpHistory" color="#10B981" :height="24" />
              </div>
              <div class="spark-row">
                <span class="spark-tag down">↓ 下行</span>
                <Sparkline :data="cloudNetDownHistory" color="#6366F1" :height="24" />
              </div>
            </div>
          </div>
        </section>

        <!-- 模块二：本机 -->
        <section class="server-section">
          <div class="section-header">
            <span class="section-icon">⬡</span>
            <span class="section-title">本地服务器</span>
            <span class="section-status" :class="data.local.status">
              {{ data.local.status === 'online' ? '● 在线' : '○ 离线' }}
            </span>
          </div>
          <div class="section-body">
            <MetricBar label="CPU" :percent="data.local.cpu.usage" :displayValue="data.local.cpu.usage.toFixed(1) + '%'" />
            <MetricBar label="内存" :percent="data.local.memory.percent" :displayValue="formatBytes(data.local.memory.used) + ' / ' + formatBytes(data.local.memory.total)" />
            <MetricBar label="磁盘" :percent="data.local.disk.percent" :displayValue="formatBytes(data.local.disk.used) + ' / ' + formatBytes(data.local.disk.total)" />
            <div class="network-row">
              <span class="net-label">网络</span>
              <span class="net-up">↑ {{ formatSpeed(data.local.network.up_speed) }}</span>
              <span class="net-down">↓ {{ formatSpeed(data.local.network.down_speed) }}</span>
            </div>
            <ServiceList
              v-if="data.local.docker"
              title="Docker"
              :running="data.local.docker.running"
              :total="data.local.docker.total"
              :items="data.local.docker.containers"
            />
            <div class="net-sparkline">
              <div class="spark-label">网络波形</div>
              <div class="spark-row">
                <span class="spark-tag up">↑ 上行</span>
                <Sparkline :data="localNetUpHistory" color="#10B981" :height="24" />
              </div>
              <div class="spark-row">
                <span class="spark-tag down">↓ 下行</span>
                <Sparkline :data="localNetDownHistory" color="#6366F1" :height="24" />
              </div>
            </div>
          </div>
        </section>

        <!-- 模块三：NAS -->
        <section class="server-section">
          <div class="section-header">
            <span class="section-icon">◫</span>
            <span class="section-title">NAS数据库</span>
            <span class="section-status" :class="data.nas.status">
              {{ data.nas.status === 'online' ? '● 在线' : '○ 离线' }}
            </span>
          </div>
          <div class="section-body">
            <!-- 数据库连接 -->
            <div v-for="db in data.nas.databases.filter(d => d.status === 'connected')" :key="db.type + db.host" class="db-item">
              <span class="db-dot" :class="db.status === 'connected' ? 'db-ok' : 'db-err'"></span>
              <span class="db-type">{{ db.type.toUpperCase() }}</span>
              <span class="db-host">{{ db.host }}:{{ db.port }}</span>
              <span class="db-status" :class="db.status === 'connected' ? 'text-ok' : 'text-err'">
                {{ db.status === 'connected' ? '✓' : '✗' }}
              </span>
            </div>
            <div v-if="!data.nas.databases?.filter(d => d.status === 'connected').length" class="db-empty">暂无运行中的数据库</div>
            <!-- 存储 -->
            <MetricBar
              v-if="data.nas.storage"
              label="存储"
              :percent="data.nas.storage.percent"
              :displayValue="formatBytes(data.nas.storage.used) + ' / ' + formatBytes(data.nas.storage.total)"
            />
            <div class="net-sparkline">
              <div class="spark-label">网络波形</div>
              <div class="spark-row">
                <span class="spark-tag up">↑ 上行</span>
                <Sparkline :data="nasNetUpHistory" color="#10B981" :height="24" />
              </div>
              <div class="spark-row">
                <span class="spark-tag down">↓ 下行</span>
                <Sparkline :data="nasNetDownHistory" color="#6366F1" :height="24" />
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useMetrics } from '@/composables/useMetrics'
import MetricBar from './MetricBar.vue'
import Sparkline from './Sparkline.vue'
import ServiceList from './ServiceList.vue'

const collapsed = ref(false)

const { data, isOnline, loading, lastUpdate, cpuHistory, cloudNetUpHistory, cloudNetDownHistory, localNetUpHistory, localNetDownHistory, nasNetUpHistory, nasNetDownHistory, retry } = useMetrics(5000)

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
/* 折叠态指示条 */
.dashboard-collapsed {
  position: fixed;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  z-index: 999;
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
.indicator-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.indicator-dot.status-ok { background: #10B981; box-shadow: 0 0 8px rgba(16,185,129,0.5); }
.indicator-dot.status-offline { background: #EF4444; }
.indicator-dot.status-unknown { background: #6B7280; }
.indicator-label {
  font-size: 10px;
  color: rgba(255,255,255,0.4);
  writing-mode: vertical-rl;
  letter-spacing: 2px;
}

/* 展开态面板 */
.server-dashboard {
  position: fixed;
  left: 0;
  top: 0;
  bottom: 0;
  width: 25%;
  min-width: 280px;
  max-width: 400px;
  z-index: 998;
  background: rgba(20, 20, 40, 0.6);
  backdrop-filter: blur(20px);
  border-right: 1px solid rgba(255,255,255,0.06);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* 滑入动画 */
.slide-enter-active, .slide-leave-active {
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
}
.slide-enter-from, .slide-leave-to {
  transform: translateX(-100%);
}

/* 面板头部 */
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
.title-icon {
  color: #6366F1;
  font-size: 16px;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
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
  border-color: rgba(255,255,255,0.25);
}

/* 离线占位 */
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
  transition: all 0.2s;
}
.btn-retry:hover {
  background: rgba(99, 102, 241, 0.25);
}

/* 加载态 */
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

/* 数据面板 */
.panel-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px 16px;
}
.panel-body::-webkit-scrollbar { width: 3px; }
.panel-body::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); border-radius: 3px; }

/* 服务器模块 */
.server-section {
  margin-bottom: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid rgba(255,255,255,0.04);
}
.server-section:last-child {
  border-bottom: none;
  margin-bottom: 0;
}
.section-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.section-icon {
  font-size: 14px;
  color: #818CF8;
}
.section-title {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255,255,255,0.85);
  letter-spacing: 0.5px;
}
.section-status {
  margin-left: auto;
  font-size: 11px;
}
.section-status.online { color: #10B981; }
.section-status.offline { color: #EF4444; }

/* 网络波形 */
.net-sparkline {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid rgba(255,255,255,0.04);
}
.spark-label {
  font-size: 11px;
  color: rgba(255,255,255,0.4);
  letter-spacing: 1px;
  text-transform: uppercase;
  margin-bottom: 6px;
}
.spark-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.spark-tag {
  font-size: 10px;
  flex-shrink: 0;
  width: 42px;
}
.spark-tag.up { color: #10B981; }
.spark-tag.down { color: #6366F1; }

/* 网络行 */
.network-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 0;
  font-size: 12px;
}
.net-label { color: rgba(255,255,255,0.55); }
.net-up { color: #10B981; font-variant-numeric: tabular-nums; }
.net-down { color: #6366F1; font-variant-numeric: tabular-nums; }

/* 数据库连接 */
.db-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 0;
  font-size: 12px;
}
.db-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
.db-ok { background: #10B981; box-shadow: 0 0 6px rgba(16,185,129,0.4); }
.db-err { background: #EF4444; }
.db-type { color: rgba(255,255,255,0.6); font-weight: 600; min-width: 60px; }
.db-host { color: rgba(255,255,255,0.4); font-variant-numeric: tabular-nums; flex: 1; }
.db-status { font-size: 13px; }
.text-ok { color: #10B981; }
.text-err { color: #EF4444; }
.db-empty { color: rgba(255,255,255,0.2); font-size: 12px; text-align: center; padding: 8px 0; }

/* 移动端 */
@media (max-width: 767px) {
  .server-dashboard {
    width: 85%;
    min-width: unset;
    max-width: unset;
  }
}
</style>
