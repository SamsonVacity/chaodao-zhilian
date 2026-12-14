<!--
  数据看板
  展示：调用量统计、成本统计、趋势图表
-->
<template>
  <div class="dashboard-view">
    <!-- 统计卡片 -->
    <div class="stats-grid" v-loading="statsLoading" element-loading-background="transparent">
      <el-card class="stats-card" shadow="hover">
        <div class="stats-icon" style="background: rgba(99, 102, 241, 0.15);">
          <el-icon :size="24" color="#6366F1"><DataLine /></el-icon>
        </div>
        <div class="stats-info">
          <div class="stats-value">{{ formatNumber(stats.totalCalls) }}</div>
          <div class="stats-label">总调用量</div>
        </div>
      </el-card>

      <el-card class="stats-card" shadow="hover">
        <div class="stats-icon" style="background: rgba(16, 185, 129, 0.15);">
          <el-icon :size="24" color="#10B981"><Coin /></el-icon>
        </div>
        <div class="stats-info">
          <div class="stats-value">${{ formatNumber(stats.totalCost, 2) }}</div>
          <div class="stats-label">总成本</div>
        </div>
      </el-card>

      <el-card class="stats-card" shadow="hover">
        <div class="stats-icon" style="background: rgba(245, 158, 11, 0.15);">
          <el-icon :size="24" color="#F59E0B"><User /></el-icon>
        </div>
        <div class="stats-info">
          <div class="stats-value">{{ formatNumber(stats.activeUsers) }}</div>
          <div class="stats-label">活跃用户</div>
        </div>
      </el-card>

      <el-card class="stats-card" shadow="hover">
        <div class="stats-icon" style="background: rgba(239, 68, 68, 0.15);">
          <el-icon :size="24" color="#EF4444"><Connection /></el-icon>
        </div>
        <div class="stats-info">
          <div class="stats-value">{{ formatNumber(stats.activeChannels) }}</div>
          <div class="stats-label">活跃渠道</div>
        </div>
      </el-card>
    </div>

    <!-- 今日统计 + 系统概览 -->
    <div class="stats-grid stats-grid-small" v-loading="adminStatsLoading" element-loading-background="transparent">
      <el-card class="stats-card stats-card-compact today-card" shadow="hover">
        <template #header>
          <div class="compact-header">
            <el-icon :size="14" color="#10B981"><Timer /></el-icon>
            <span>今日概览</span>
          </div>
        </template>
        <div class="today-grid">
          <div class="today-item">
            <span class="today-label">请求数</span>
            <span class="today-value">{{ formatNumber(adminStats.todayRequests) }}</span>
          </div>
          <div class="today-item">
            <span class="today-label">成功率</span>
            <span class="today-value" :class="adminStats.todayRequests > 0 && adminStats.todaySuccess / adminStats.todayRequests > 0.95 ? 'text-success' : 'text-warning'">
              {{ adminStats.todayRequests > 0 ? Math.round(adminStats.todaySuccess / adminStats.todayRequests * 100) + '%' : '—' }}
            </span>
          </div>
          <div class="today-item">
            <span class="today-label">Token 消耗</span>
            <span class="today-value">{{ formatNumber(adminStats.todayTokens) }}</span>
          </div>
          <div class="today-item">
            <span class="today-label">今日成本</span>
            <span class="today-value text-cost">${{ adminStats.todayCost.toFixed(4) }}</span>
          </div>
          <div class="today-item">
            <span class="today-label">平均延迟</span>
            <span class="today-value">{{ adminStats.avgLatency > 0 ? Math.round(adminStats.avgLatency) + 'ms' : '—' }}</span>
          </div>
        </div>
      </el-card>

      <el-card class="stats-card stats-card-compact" shadow="hover">
        <template #header>
          <div class="compact-header">
            <el-icon :size="14" color="#A5B4FC"><Monitor /></el-icon>
            <span>系统概览</span>
          </div>
        </template>
        <el-row :gutter="12">
          <el-col :span="12">
            <div class="system-stat">
              <div class="system-stat-value">{{ adminStats.channelsTotal }}</div>
              <div class="system-stat-label">渠道 ({{ adminStats.channelsActive }} 活跃)</div>
            </div>
          </el-col>
          <el-col :span="12">
            <div class="system-stat">
              <div class="system-stat-value">{{ adminStats.tokensTotal }}</div>
              <div class="system-stat-label">令牌 ({{ adminStats.tokensActive }} 活跃)</div>
            </div>
          </el-col>
          <el-col :span="12">
            <div class="system-stat">
              <div class="system-stat-value">{{ adminStats.modelsTotal }}</div>
              <div class="system-stat-label">模型费率</div>
            </div>
          </el-col>
          <el-col :span="12">
            <div class="system-stat">
              <div class="system-stat-value">{{ adminStats.webhooksActive }}/{{ adminStats.webhooksTotal }}</div>
              <div class="system-stat-label">Webhooks</div>
            </div>
          </el-col>
        </el-row>
      </el-card>
    </div>

    <!-- 路由健康概览 -->
    <el-card class="chart-card route-health-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <div class="card-header-left">
            <el-icon :size="16" color="#6366F1"><Connection /></el-icon>
            <span>路由健康概览</span>
            <el-tag size="small" type="info" effect="plain">令牌路由就绪状态</el-tag>
          </div>
          <div class="header-actions">
            <el-button size="small" @click="navigateTo('tokens')">查看令牌</el-button>
          </div>
        </div>
      </template>
      <div class="route-health-grid" v-loading="routeHealthLoading" element-loading-background="transparent">
        <div class="route-health-item route-ready" @click="navigateTo('tokens', 'ready')">
          <div class="route-health-count">{{ routeHealth.ready }}</div>
          <div class="route-health-label">路由就绪</div>
          <div class="route-health-desc">所有模型有活跃渠道</div>
        </div>
        <div class="route-health-item route-partial" @click="navigateTo('tokens', 'partial')">
          <div class="route-health-count">{{ routeHealth.partial }}</div>
          <div class="route-health-label">部分缺渠</div>
          <div class="route-health-desc">部分模型缺少渠道</div>
        </div>
        <div class="route-health-item route-no-channel" @click="navigateTo('tokens', 'no-channel')">
          <div class="route-health-count">{{ routeHealth.noChannel }}</div>
          <div class="route-health-label">完全缺渠</div>
          <div class="route-health-desc">所有模型无渠道</div>
        </div>
        <div class="route-health-item route-disabled" @click="navigateTo('tokens', 'disabled')">
          <div class="route-health-count">{{ routeHealth.disabled }}</div>
          <div class="route-health-label">已禁用</div>
          <div class="route-health-desc">令牌状态为禁用</div>
        </div>
      </div>
      <div v-if="routeHealth.noChannel > 0 || routeHealth.partial > 0" class="route-health-alert">
        <el-alert
          :title="`${routeHealth.noChannel + routeHealth.partial} 个令牌路由异常`"
          :description="routeHealth.noChannel > 0 ? `其中 ${routeHealth.noChannel} 个令牌完全无法路由请求，需要添加对应渠道` : `${routeHealth.partial} 个令牌部分模型缺少渠道支持，可能影响服务稳定性`"
          type="warning"
          :closable="false"
          show-icon
        />
      </div>
    </el-card>

    <!-- 趋势图表 -->
    <el-card class="chart-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <span>调用趋势</span>
          <div class="header-actions">
            <el-radio-group v-model="trendPeriod" size="small">
              <el-radio-button value="7d">近7天</el-radio-button>
              <el-radio-button value="30d">近30天</el-radio-button>
              <el-radio-button value="90d">近90天</el-radio-button>
            </el-radio-group>
            <el-tooltip :content="autoRefresh ? '关闭自动刷新' : '开启自动刷新'" placement="top">
              <el-button size="small" circle @click="toggleAutoRefresh" :type="autoRefresh ? 'primary' : 'default'">
                <el-icon><Timer /></el-icon>
              </el-button>
            </el-tooltip>
            <el-button size="small" circle @click="refreshAll" :loading="statsLoading">
              <el-icon><Refresh /></el-icon>
            </el-button>
          </div>
        </div>
      </template>
      <div class="chart-container" ref="trendChartRef"></div>
    </el-card>

    <!-- 模型调用排行 -->
    <el-card class="chart-card" shadow="hover">
      <template #header>
        <div class="card-header">
          <span>模型调用排行</span>
        </div>
      </template>
      <el-table :data="modelRanking" stripe border v-loading="rankingLoading" empty-text="暂无调用数据">
        <el-table-column type="index" label="排名" width="80" />
        <el-table-column prop="model" label="模型名称" min-width="150" />
        <el-table-column prop="calls" label="调用次数" width="120">
          <template #default="{ row }">
            {{ formatNumber(row.calls) }}
          </template>
        </el-table-column>
        <el-table-column prop="cost" label="成本" width="120">
          <template #default="{ row }">
            ${{ formatNumber(row.cost, 2) }}
          </template>
        </el-table-column>
        <el-table-column prop="percentage" label="占比" width="120">
          <template #default="{ row }">
            <el-progress :percentage="row.percentage" :stroke-width="8" :show-text="false" />
            <span style="margin-left: 8px;">{{ row.percentage }}%</span>
          </template>
        </el-table-column>
      </el-table>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted, watch, inject } from 'vue'
import { DataLine, Coin, User, Connection, Refresh, Timer, Monitor } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'

// 跨 Tab 导航
const switchTab = inject<(tabName: string) => void>('modelsSwitchTab', () => {})
const navigateTo = (tab: string, status?: string) => {
  switchTab(tab)
}

// 统计数据
const stats = ref({
  totalCalls: 0,
  totalCost: 0,
  activeUsers: 0,
  activeChannels: 0
})

// 趋势周期
const trendPeriod = ref('7d')

// 模型排行（从后端获取）
const modelRanking = ref<any[]>([])
const statsLoading = ref(false)
const rankingLoading = ref(false)

// 自动刷新
const autoRefresh = ref(false)
let autoRefreshTimer: ReturnType<typeof setInterval> | null = null
const AUTO_REFRESH_INTERVAL = 30000 // 30秒

// 管理员统计
const adminStats = reactive({
  channelsTotal: 0,
  channelsActive: 0,
  tokensTotal: 0,
  tokensActive: 0,
  modelsTotal: 0,
  webhooksTotal: 0,
  webhooksActive: 0,
  todayRequests: 0,
  todaySuccess: 0,
  todayTokens: 0,
  todayCost: 0,
  avgLatency: 0,
})
const adminStatsLoading = ref(false)

const fetchAdminStats = async () => {
  adminStatsLoading.value = true
  try {
    const res = await request.get('/models/admin/stats')
    const data = res
    if (data) {
      adminStats.channelsTotal = data.channels?.total || 0
      adminStats.channelsActive = data.channels?.active || 0
      adminStats.tokensTotal = data.tokens?.total || 0
      adminStats.tokensActive = data.tokens?.active || 0
      // modelRates = 费率条数（卡片「模型费率」）；models 为旧字段名，保留兼容
      adminStats.modelsTotal = data.modelRates ?? data.models ?? 0
      adminStats.webhooksTotal = data.webhooks?.total || 0
      adminStats.webhooksActive = data.webhooks?.active || 0
      adminStats.todayRequests = data.today?.requests || 0
      adminStats.todaySuccess = data.today?.success || 0
      adminStats.todayTokens = data.today?.tokens || 0
      adminStats.todayCost = data.today?.cost || 0
      adminStats.avgLatency = data.today?.avgLatency || 0
    }
  } catch {
    // 静默处理
  } finally {
    adminStatsLoading.value = false
  }
}

// 路由健康概览
const routeHealth = reactive({
  ready: 0,
  partial: 0,
  noChannel: 0,
  disabled: 0,
})
const routeHealthLoading = ref(false)

const fetchRouteHealth = async () => {
  routeHealthLoading.value = true
  try {
    // 获取所有活跃渠道的模型集合
    const channelRes = await request.get('/models/channels', { params: { pageSize: 1000 } })
    const channelList = channelRes?.data || []
    const activeChannelModels = new Set<string>()
    for (const ch of channelList) {
      if (ch.status !== 1) continue
      const models = typeof ch.models === 'string' ? JSON.parse(ch.models || '[]') : (ch.models || [])
      models.filter((m: string) => m).forEach((m: string) => activeChannelModels.add(m))
    }

    // 获取所有令牌并分类
    const tokenRes = await request.get('/models/tokens', { params: { pageSize: 1000 } })
    const tokenList = tokenRes?.data || tokenRes || []

    routeHealth.ready = 0
    routeHealth.partial = 0
    routeHealth.noChannel = 0
    routeHealth.disabled = 0

    for (const token of tokenList) {
      if (token.status !== 1) {
        routeHealth.disabled++
        continue
      }
      const tokenModels = token.models
        ? (typeof token.models === 'string' ? token.models.split(',').map((m: string) => m.trim()).filter(Boolean) : token.models)
        : []
      // 令牌无模型限制 → 检查是否有任何活跃渠道
      if (tokenModels.length === 0) {
        routeHealth.ready += activeChannelModels.size > 0 ? 1 : 0
        if (activeChannelModels.size === 0) routeHealth.noChannel++
        continue
      }
      const covered = tokenModels.filter((m: string) => activeChannelModels.has(m))
      if (covered.length === 0) routeHealth.noChannel++
      else if (covered.length < tokenModels.length) routeHealth.partial++
      else routeHealth.ready++
    }
  } catch {
    // 静默处理
  } finally {
    routeHealthLoading.value = false
  }
}

const toggleAutoRefresh = () => {
  autoRefresh.value = !autoRefresh.value
  if (autoRefresh.value) {
    autoRefreshTimer = setInterval(() => {
      refreshAll()
    }, AUTO_REFRESH_INTERVAL)
    ElMessage.success('已开启自动刷新（每30秒）')
  } else {
    if (autoRefreshTimer) {
      clearInterval(autoRefreshTimer)
      autoRefreshTimer = null
    }
    ElMessage.info('已关闭自动刷新')
  }
}

// 获取模型排行
const fetchRanking = async () => {
  rankingLoading.value = true
  try {
    const res = await request.get('/models/dashboard/ranking', { params: { limit: 10 } })
    const data = res
    modelRanking.value = Array.isArray(data) ? data : []
  } catch (error) {
    ElMessage.error('获取模型排行失败')
  } finally {
    rankingLoading.value = false
  }
}

// 图表引用
const trendChartRef = ref<HTMLElement>()
let trendChart: any = null

// 格式化数字
const formatNumber = (num: number, decimals = 0) => {
  if (num >= 1000000) {
    return (num / 1000000).toFixed(decimals) + 'M'
  } else if (num >= 1000) {
    return (num / 1000).toFixed(decimals) + 'K'
  }
  return num.toFixed(decimals)
}

// 获取统计数据
const fetchStats = async () => {
  statsLoading.value = true
  try {
    const res = await request.get('/models/dashboard/stats')
    const data = res
    stats.value = {
      totalCalls: data.totalRequests ?? 0,
      totalCost: data.totalCost ?? 0,
      activeUsers: data.activeTokens ?? 0,
      activeChannels: data.activeChannels ?? 0,
    }
  } catch (error) {
    ElMessage.error('获取统计数据失败')
  } finally {
    statsLoading.value = false
  }
}

// 获取趋势数据
const fetchTrend = async () => {
  try {
    const res = await request.get('/models/dashboard/trend', {
      params: { period: trendPeriod.value }
    })
    const data = res
    // 后端返回 [{ date, requests, tokens, cost }]，前端期望 { dates, calls, costs }
    if (Array.isArray(data)) {
      updateTrendChart({
        dates: data.map((r: any) => r.date),
        calls: data.map((r: any) => r.requests),
        costs: data.map((r: any) => r.cost),
      })
    } else {
      updateTrendChart(data)
    }
  } catch (error) {
    ElMessage.error('获取趋势数据失败')
  }
}

// 更新趋势图表
const updateTrendChart = (data: any) => {
  if (!trendChart) return

  const option = {
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(10, 10, 26, 0.9)',
      borderColor: 'rgba(255, 255, 255, 0.1)',
      textStyle: { color: '#fff' }
    },
    legend: {
      data: ['调用量', '成本'],
      textStyle: { color: 'rgba(255, 255, 255, 0.65)' }
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '3%',
      containLabel: true
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: data.dates,
      axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.1)' } },
      axisLabel: { color: 'rgba(255, 255, 255, 0.65)' }
    },
    yAxis: [
      {
        type: 'value',
        name: '调用量',
        axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.1)' } },
        axisLabel: { color: 'rgba(255, 255, 255, 0.65)' },
        splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.06)' } }
      },
      {
        type: 'value',
        name: '成本 ($)',
        axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.1)' } },
        axisLabel: { color: 'rgba(255, 255, 255, 0.65)' },
        splitLine: { show: false }
      }
    ],
    series: [
      {
        name: '调用量',
        type: 'line',
        smooth: true,
        data: data.calls,
        itemStyle: { color: '#6366F1' },
        areaStyle: {
          color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(99, 102, 241, 0.3)' },
              { offset: 1, color: 'rgba(99, 102, 241, 0.05)' }
            ]
          }
        }
      },
      {
        name: '成本',
        type: 'line',
        smooth: true,
        yAxisIndex: 1,
        data: data.costs,
        itemStyle: { color: '#10B981' },
        areaStyle: {
          color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(16, 185, 129, 0.3)' },
              { offset: 1, color: 'rgba(16, 185, 129, 0.05)' }
            ]
          }
        }
      }
    ]
  }

  trendChart.setOption(option)
}

// 监听周期变化
watch(trendPeriod, () => {
  fetchTrend()
})

// 刷新全部数据
const refreshAll = () => {
  fetchStats()
  fetchRanking()
  fetchTrend()
  fetchAdminStats()
  fetchRouteHealth()
}

let resizeHandler: (() => void) | null = null

// 初始化
onMounted(async () => {
  fetchStats()
  fetchRanking()
  fetchAdminStats()
  fetchRouteHealth()

  // 初始化图表
  if (trendChartRef.value) {
    const echarts = await import('echarts/core')
    const { LineChart } = await import('echarts/charts')
    const { GridComponent, TooltipComponent, LegendComponent } = await import('echarts/components')
    const { CanvasRenderer } = await import('echarts/renderers')
    echarts.use([LineChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer])

    trendChart = echarts.init(trendChartRef.value)
    fetchTrend()

    // 响应式
    resizeHandler = () => trendChart?.resize()
    window.addEventListener('resize', resizeHandler)
  }
})

onUnmounted(() => {
  if (autoRefreshTimer) {
    clearInterval(autoRefreshTimer)
    autoRefreshTimer = null
  }
  if (resizeHandler) window.removeEventListener('resize', resizeHandler)
  if (trendChart) {
    trendChart.dispose()
    trendChart = null
  }
})

// 供「数据看板」页签切回时重新取数
defineExpose({
  refresh: () => {
    fetchStats()
    fetchRanking()
    fetchAdminStats()
    fetchRouteHealth()
    fetchTrend()
  },
})
</script>

<style lang="scss" scoped>
.dashboard-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

// 统计卡片网格
.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.stats-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);

  :deep(.el-card__body) {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 20px;
  }

  .stats-icon {
    width: 56px;
    height: 56px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .stats-info {
    .stats-value {
      font-size: 24px;
      font-weight: 600;
      color: #fff;
      line-height: 1.2;
    }

    .stats-label {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.45);
      margin-top: 4px;
    }
  }
}

// 图表卡片
.chart-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);

  .card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;

    .card-header-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
  }

  .chart-container {
    height: 300px;
    width: 100%;
  }
}

// 路由健康概览
.route-health-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.route-health-item {
  text-align: center;
  padding: 16px 12px;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s;

  &:hover {
    transform: translateY(-2px);
  }

  .route-health-count {
    font-size: 28px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .route-health-label {
    font-size: 13px;
    font-weight: 500;
    margin-top: 4px;
  }

  .route-health-desc {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.4);
    margin-top: 2px;
  }
}

.route-ready {
  background: rgba(16, 185, 129, 0.1);
  border: 1px solid rgba(16, 185, 129, 0.2);
  .route-health-count { color: #10B981; }
  .route-health-label { color: rgba(255, 255, 255, 0.75); }
}

.route-partial {
  background: rgba(245, 158, 11, 0.1);
  border: 1px solid rgba(245, 158, 11, 0.2);
  .route-health-count { color: #F59E0B; }
  .route-health-label { color: rgba(255, 255, 255, 0.75); }
}

.route-no-channel {
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.2);
  .route-health-count { color: #EF4444; }
  .route-health-label { color: rgba(255, 255, 255, 0.75); }
}

.route-disabled {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  .route-health-count { color: rgba(255, 255, 255, 0.5); }
  .route-health-label { color: rgba(255, 255, 255, 0.5); }
}

.route-health-alert {
  margin-top: 12px;
}

// 表格样式
:deep(.el-table) {
  background: transparent;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.04);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.65);

  .el-table__header th {
    font-weight: 500;
  }
}

// 移动端适配
@media (max-width: 767px) {
  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .route-health-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .chart-container {
    height: 200px !important;
  }
}

// ===== 今日统计 + 系统概览 =====
.stats-grid-small {
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.stats-card-compact {
  :deep(.el-card__header) {
    padding: 12px 16px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }
  :deep(.el-card__body) {
    padding: 16px;
  }
}

.compact-header {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.7);
}

.today-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.today-item {
  flex: 1;
  min-width: 80px;
  text-align: center;
  padding: 8px;
  background: rgba(255, 255, 255, 0.03);
  border-radius: 8px;

  .today-label {
    display: block;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.4);
    margin-bottom: 4px;
  }

  .today-value {
    font-size: 16px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
    font-variant-numeric: tabular-nums;

    &.text-success { color: #10B981; }
    &.text-warning { color: #F59E0B; }
    &.text-cost { color: #F59E0B; font-size: 14px; }
  }
}

.system-stat {
  text-align: center;
  padding: 12px 8px;
  margin-bottom: 8px;
  background: rgba(255, 255, 255, 0.03);
  border-radius: 8px;

  .system-stat-value {
    font-size: 20px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
    font-variant-numeric: tabular-nums;
  }

  .system-stat-label {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.4);
    margin-top: 2px;
  }
}

@media (max-width: 767px) {
  .stats-grid-small {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 480px) {
  .stats-grid {
    grid-template-columns: 1fr;
  }
}
</style>
