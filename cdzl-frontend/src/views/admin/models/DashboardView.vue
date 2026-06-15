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
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { DataLine, Coin, User, Connection, Refresh, Timer } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'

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
    const data = res?.data ?? res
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
    const data = res?.data ?? res  // cdzl-models 无 wrapper，直接返回原始数据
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
    const data = res?.data ?? res  // cdzl-models 无 wrapper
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
}

let resizeHandler: (() => void) | null = null

// 初始化
onMounted(async () => {
  fetchStats()
  fetchRanking()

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

  .chart-container {
    height: 200px !important;
  }
}

@media (max-width: 480px) {
  .stats-grid {
    grid-template-columns: 1fr;
  }
}
</style>
