<!--
  数据看板（紧凑版）
  一屏内看完：核心指标条 → 调用趋势 + 模型排行并排
-->
<template>
  <div class="dashboard-view">
    <!-- 核心指标条：小卡横排，数值一眼可比 -->
    <div class="kpi-grid" v-loading="statsLoading" element-loading-background="transparent">
      <div class="kpi">
        <div class="kpi-top">
          <el-icon :size="13" color="#6366F1"><DataLine /></el-icon>
          <span>总调用量</span>
        </div>
        <div class="kpi-value">{{ formatNumber(stats.totalCalls) }}</div>
        <div class="kpi-sub">今日 {{ formatNumber(adminStats.todayRequests) }}</div>
      </div>

      <div class="kpi">
        <div class="kpi-top">
          <el-icon :size="13" color="#10B981"><Coin /></el-icon>
          <span>总成本</span>
        </div>
        <div class="kpi-value">${{ formatNumber(stats.totalCost, 2) }}</div>
        <div class="kpi-sub">今日 ${{ (adminStats.todayCost || 0).toFixed(4) }}</div>
      </div>

      <div class="kpi">
        <div class="kpi-top">
          <el-icon :size="13" color="#F59E0B"><Histogram /></el-icon>
          <span>Token 消耗</span>
        </div>
        <div class="kpi-value">{{ formatNumber(adminStats.todayTokens) }}</div>
        <div class="kpi-sub">今日累计</div>
      </div>

      <div class="kpi">
        <div class="kpi-top">
          <el-icon :size="13" color="#22D3EE"><CircleCheck /></el-icon>
          <span>成功率</span>
        </div>
        <div class="kpi-value" :class="successRate >= 95 ? 'text-success' : successRate > 0 ? 'text-warning' : ''">
          {{ successRate > 0 ? successRate + '%' : '—' }}
        </div>
        <div class="kpi-sub">{{ adminStats.todayRequests > 0 ? `今日 ${adminStats.todayRequests} 次` : '暂无请求' }}</div>
      </div>

      <div class="kpi">
        <div class="kpi-top">
          <el-icon :size="13" color="#A78BFA"><Timer /></el-icon>
          <span>平均延迟</span>
        </div>
        <div class="kpi-value">{{ adminStats.avgLatency > 0 ? Math.round(adminStats.avgLatency) + 'ms' : '—' }}</div>
        <div class="kpi-sub">今日均值</div>
      </div>

      <div class="kpi">
        <div class="kpi-top">
          <el-icon :size="13" color="#F472B6"><Key /></el-icon>
          <span>令牌</span>
        </div>
        <div class="kpi-value">{{ adminStats.tokensTotal }}</div>
        <div class="kpi-sub">{{ adminStats.tokensActive }} 个启用</div>
      </div>

      <div class="kpi">
        <div class="kpi-top">
          <el-icon :size="13" color="#FB923C"><Connection /></el-icon>
          <span>渠道</span>
        </div>
        <div class="kpi-value">{{ adminStats.channelsTotal }}</div>
        <div class="kpi-sub">{{ adminStats.channelsActive }} 个启用</div>
      </div>
    </div>

    <!-- 趋势 + 排行并排，减少纵向滚动 -->
    <div class="main-grid">
      <el-card class="panel" shadow="hover">
        <template #header>
          <div class="card-header">
            <div class="card-header-left">
              <span>调用趋势</span>
              <el-tag v-if="trendEmpty" size="small" type="info" effect="plain">近 {{ trendDays }} 天无调用</el-tag>
            </div>
            <div class="header-actions">
              <el-radio-group v-model="trendPeriod" size="small">
                <el-radio-button value="7d">7天</el-radio-button>
                <el-radio-button value="30d">30天</el-radio-button>
                <el-radio-button value="90d">90天</el-radio-button>
              </el-radio-group>
              <el-tooltip :content="autoRefresh ? '关闭自动刷新' : '开启自动刷新（30s）'" placement="top">
                <el-button size="small" circle @click="toggleAutoRefresh" :type="autoRefresh ? 'primary' : 'default'">
                  <el-icon><Refresh /></el-icon>
                </el-button>
              </el-tooltip>
            </div>
          </div>
        </template>
        <div class="chart-wrap">
          <div class="chart-container" ref="trendChartRef"></div>
          <div v-if="trendEmpty" class="chart-empty">近 {{ trendDays }} 天还没有调用记录</div>
        </div>
      </el-card>

      <el-card class="panel" shadow="hover">
        <template #header>
          <div class="card-header">
            <div class="card-header-left">
              <span>模型调用排行</span>
              <el-tag v-if="!modelRanking.length" size="small" type="info" effect="plain">暂无数据</el-tag>
            </div>
          </div>
        </template>
        <el-table
          :data="modelRanking"
          stripe
          border
          height="360"
          v-loading="rankingLoading"
          empty-text="还没有调用记录（渠道测试也会计入）"
        >
          <el-table-column type="index" label="#" width="50" />
          <el-table-column prop="model" label="模型" min-width="140" show-overflow-tooltip />
          <el-table-column prop="calls" label="调用" width="80">
            <template #default="{ row }">{{ formatNumber(row.calls) }}</template>
          </el-table-column>
          <el-table-column prop="cost" label="成本" width="90">
            <template #default="{ row }">${{ Number(row.cost || 0).toFixed(2) }}</template>
          </el-table-column>
          <el-table-column prop="percentage" label="占比" min-width="110">
            <template #default="{ row }">
              <div class="pct-cell">
                <el-progress :percentage="row.percentage" :stroke-width="6" :show-text="false" />
                <span>{{ row.percentage }}%</span>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </el-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, watch } from 'vue'
import { DataLine, Coin, Connection, Refresh, Timer, Histogram, CircleCheck, Key } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'

// 统计数据
const stats = ref({
  totalCalls: 0,
  totalCost: 0,
  activeUsers: 0,
  activeChannels: 0,
})
const statsLoading = ref(false)

// 趋势周期
const trendPeriod = ref('7d')
const trendDays = computed(() => parseInt((trendPeriod.value || '7d').replace('d', ''), 10) || 7)
const trendEmpty = ref(true)

// 模型排行
const modelRanking = ref<any[]>([])
const rankingLoading = ref(false)

// 自动刷新
const autoRefresh = ref(false)
let autoRefreshTimer: ReturnType<typeof setInterval> | null = null
const AUTO_REFRESH_INTERVAL = 30000

// 管理员统计
const adminStats = reactive({
  channelsTotal: 0,
  channelsActive: 0,
  tokensTotal: 0,
  tokensActive: 0,
  todayRequests: 0,
  todaySuccess: 0,
  todayTokens: 0,
  todayCost: 0,
  avgLatency: 0,
})
const adminStatsLoading = ref(false)

const successRate = computed(() => {
  if (!adminStats.todayRequests) return 0
  return Math.round((adminStats.todaySuccess / adminStats.todayRequests) * 100)
})

const fetchAdminStats = async () => {
  adminStatsLoading.value = true
  try {
    const data = await request.get('/models/admin/stats')
    if (data) {
      adminStats.channelsTotal = data.channels?.total || 0
      adminStats.channelsActive = data.channels?.active || 0
      adminStats.tokensTotal = data.tokens?.total || 0
      adminStats.tokensActive = data.tokens?.active || 0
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

const toggleAutoRefresh = () => {
  autoRefresh.value = !autoRefresh.value
  if (autoRefresh.value) {
    autoRefreshTimer = setInterval(() => refreshAll(), AUTO_REFRESH_INTERVAL)
    ElMessage.success('已开启自动刷新（每 30 秒）')
  } else {
    if (autoRefreshTimer) {
      clearInterval(autoRefreshTimer)
      autoRefreshTimer = null
    }
    ElMessage.info('已关闭自动刷新')
  }
}

const fetchRanking = async () => {
  rankingLoading.value = true
  try {
    const data = await request.get('/models/dashboard/ranking', { params: { limit: 10 } })
    modelRanking.value = Array.isArray(data) ? data : []
  } catch {
    ElMessage.error('获取模型排行失败')
  } finally {
    rankingLoading.value = false
  }
}

// 图表引用
const trendChartRef = ref<HTMLElement>()
let trendChart: any = null

const formatNumber = (num: number, decimals = 0) => {
  const n = Number(num) || 0
  if (n >= 1000000) return (n / 1000000).toFixed(decimals) + 'M'
  if (n >= 1000) return (n / 1000).toFixed(decimals) + 'K'
  return n.toFixed(decimals)
}

const fetchStats = async () => {
  statsLoading.value = true
  try {
    const data = await request.get('/models/dashboard/stats')
    stats.value = {
      totalCalls: data.totalRequests ?? 0,
      totalCost: data.totalCost ?? 0,
      activeUsers: data.activeTokens ?? 0,
      activeChannels: data.activeChannels ?? 0,
    }
  } catch {
    ElMessage.error('获取统计数据失败')
  } finally {
    statsLoading.value = false
  }
}

// 获取趋势数据（后端已按天补 0）
const fetchTrend = async () => {
  try {
    const data = await request.get('/models/dashboard/trend', { params: { period: trendPeriod.value } })
    if (Array.isArray(data)) {
      updateTrendChart({
        dates: data.map((r: any) => String(r.date).slice(5)),
        calls: data.map((r: any) => r.requests),
        costs: data.map((r: any) => r.cost),
      })
    } else if (data) {
      updateTrendChart(data)
    }
  } catch {
    ElMessage.error('获取趋势数据失败')
  }
}

const updateTrendChart = (data: any) => {
  const calls: number[] = data.calls || []
  const costs: number[] = data.costs || []
  trendEmpty.value = !calls.some((v) => Number(v) > 0) && !costs.some((v) => Number(v) > 0)
  if (!trendChart) return

  trendChart.setOption({
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(10, 10, 26, 0.9)',
      borderColor: 'rgba(255, 255, 255, 0.1)',
      textStyle: { color: '#fff' },
    },
    legend: {
      data: ['调用量', '成本'],
      right: 8,
      top: 0,
      itemWidth: 10,
      itemHeight: 10,
      textStyle: { color: 'rgba(255, 255, 255, 0.6)', fontSize: 11 },
    },
    grid: { left: 4, right: 4, bottom: 0, top: 30, containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: data.dates,
      axisLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.1)' } },
      axisTick: { show: false },
      axisLabel: { color: 'rgba(255, 255, 255, 0.55)', fontSize: 11 },
    },
    yAxis: [
      {
        type: 'value',
        splitNumber: 4,
        minInterval: 1,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: 'rgba(255, 255, 255, 0.5)', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(255, 255, 255, 0.06)' } },
      },
      {
        type: 'value',
        splitNumber: 4,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: 'rgba(16, 185, 129, 0.75)', fontSize: 11, formatter: (v: number) => '$' + v },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '调用量',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 4,
        data: calls,
        itemStyle: { color: '#6366F1' },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(99, 102, 241, 0.3)' },
              { offset: 1, color: 'rgba(99, 102, 241, 0.02)' },
            ],
          },
        },
      },
      {
        name: '成本',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 4,
        yAxisIndex: 1,
        data: costs,
        itemStyle: { color: '#10B981' },
      },
    ],
  })
}

watch(trendPeriod, () => fetchTrend())

const refreshAll = () => {
  fetchStats()
  fetchRanking()
  fetchTrend()
  fetchAdminStats()
}

let resizeHandler: (() => void) | null = null

onMounted(async () => {
  fetchStats()
  fetchRanking()
  fetchAdminStats()

  if (trendChartRef.value) {
    const echarts = await import('echarts/core')
    const { LineChart } = await import('echarts/charts')
    const { GridComponent, TooltipComponent, LegendComponent } = await import('echarts/components')
    const { CanvasRenderer } = await import('echarts/renderers')
    echarts.use([LineChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer])

    trendChart = echarts.init(trendChartRef.value)
    fetchTrend()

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
    fetchTrend()
  },
})
</script>

<style lang="scss" scoped>
.dashboard-view {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* ===== 核心指标：小卡横排，自适应换行 ===== */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(146px, 1fr));
  gap: 10px;

  .kpi {
    padding: 10px 12px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.06);
    min-width: 0;
    transition: border-color 0.2s, transform 0.2s;

    &:hover {
      border-color: rgba(99, 102, 241, 0.35);
      transform: translateY(-1px);
    }
  }

  .kpi-top {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.45);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .kpi-value {
    margin-top: 4px;
    font-size: 19px;
    font-weight: 600;
    line-height: 1.15;
    color: #fff;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .kpi-sub {
    margin-top: 2px;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.35);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .text-success { color: #10B981; }
  .text-warning { color: #F59E0B; }
}

/* ===== 趋势 + 排行并排 ===== */
.main-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  gap: 12px;
}

.panel {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);

  :deep(.el-card__header) {
    padding: 10px 14px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  :deep(.el-card__body) {
    padding: 10px 14px 12px;
  }
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.8);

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

.chart-wrap {
  position: relative;

  .chart-container {
    height: 360px;
    width: 100%;
  }

  .chart-empty {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.3);
    pointer-events: none;
  }
}

.pct-cell {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.55);

  :deep(.el-progress) {
    flex: 1;
    min-width: 40px;
  }
}

/* ===== 表格暗色适配 ===== */
:deep(.el-table) {
  background: transparent;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.04);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.6);

  .el-table__header th {
    font-weight: 500;
    padding: 6px 0;
  }

  .el-table__cell {
    padding: 5px 0;
  }
}

/* ===== 响应式 ===== */
@media (max-width: 1180px) {
  .main-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 767px) {
  .kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .chart-wrap .chart-container {
    height: 240px;
  }
}
</style>
