<!--
  管理后台 — 操作审计
  包含：审计日志列表（增强筛选）、统计看板（图表化）
-->
<template>
  <div class="audit-log">
    <div class="page-header">
      <div>
        <h2><el-icon><Document /></el-icon> 操作审计</h2>
        <p class="subtitle">查看系统操作审计日志</p>
      </div>
      <el-button
        circle
        :icon="Refresh"
        :loading="loading"
        @click="refreshAll"
        class="refresh-btn"
      />
    </div>

    <el-tabs v-model="activeTab" class="page-tabs">
      <!-- Tab 1: 审计日志 -->
      <el-tab-pane label="审计日志" name="logs">
        <!-- 增强筛选栏 -->
        <div class="filter-bar">
          <el-date-picker
            v-model="filters.dateRange"
            type="daterange"
            range-separator="至"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            class="filter-date"
            @change="handleSearch"
          />
          <el-select
            v-model="filters.action"
            placeholder="操作类型"
            clearable
            class="filter-select"
            @change="handleSearch"
          >
            <el-option label="创建" value="create" />
            <el-option label="更新" value="update" />
            <el-option label="删除" value="delete" />
            <el-option label="登录" value="login" />
            <el-option label="登出" value="logout" />
          </el-select>
          <el-select
            v-model="filters.resource"
            placeholder="资源类型"
            clearable
            class="filter-select"
            @change="handleSearch"
          >
            <el-option label="用户" value="user" />
            <el-option label="角色" value="role" />
            <el-option label="服务" value="service" />
            <el-option label="权限" value="permission" />
            <el-option label="认证" value="auth" />
            <el-option label="渠道" value="channel" />
            <el-option label="令牌" value="token" />
            <el-option label="模型" value="model" />
          </el-select>
          <el-select
            v-model="filters.source"
            placeholder="来源"
            clearable
            class="filter-select"
            @change="handleSearch"
          >
            <el-option label="Web" value="web" />
            <el-option label="飞书" value="feishu" />
            <el-option label="API" value="api" />
          </el-select>
          <el-button type="primary" @click="handleSearch">
            <el-icon><Search /></el-icon>
            搜索
          </el-button>
          <el-button @click="resetFilters">重置</el-button>
        </div>

        <!-- 审计日志表格 -->
        <el-table v-loading="loading" :data="logs" class="audit-table" empty-text="暂无操作日志" stripe>
          <el-table-column label="时间" width="160" fixed="left">
            <template #default="{ row }">
              <span class="time-text">{{ formatTime(row.createdAt) }}</span>
            </template>
          </el-table-column>

          <el-table-column label="操作者" min-width="120">
            <template #default="{ row }">
              <div class="user-cell" v-if="row.user">
                <el-avatar :size="24" :icon="UserIcon" :src="row.user.avatar" />
                <span>{{ row.user.nickname || row.user.username }}</span>
              </div>
              <span v-else class="system-text">系统</span>
            </template>
          </el-table-column>

          <el-table-column label="操作" min-width="100">
            <template #default="{ row }">
              <el-tag :type="actionType(row.action)" size="small" effect="plain">
                {{ actionLabel(row.action) }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column label="资源类型" min-width="100">
            <template #default="{ row }">
              <span class="resource-text">{{ resourceLabel(row.resource) }}</span>
            </template>
          </el-table-column>

          <el-table-column label="资源ID" min-width="140">
            <template #default="{ row }">
              <code class="resource-id" v-if="row.resourceId">{{ row.resourceId }}</code>
              <span v-else class="no-data">—</span>
            </template>
          </el-table-column>

          <el-table-column label="来源" width="80">
            <template #default="{ row }">
              <el-tag v-if="row.source" size="small" type="info" effect="plain">
                {{ sourceLabel(row.source) }}
              </el-tag>
              <span v-else class="no-data">—</span>
            </template>
          </el-table-column>

          <el-table-column label="IP 地址" min-width="120">
            <template #default="{ row }">
              <code class="ip-text">{{ row.ip || '—' }}</code>
            </template>
          </el-table-column>

          <el-table-column label="详情" width="110" fixed="right">
            <template #default="{ row }">
              <div class="details-cell" v-if="row.details">
                <el-button link type="primary" size="small" @click="showDetails(row)">
                  <el-icon><View /></el-icon> 详情
                </el-button>
              </div>
              <span v-else class="no-data">—</span>
            </template>
          </el-table-column>
        </el-table>

        <!-- 分页 -->
        <div class="pagination-bar">
          <el-pagination
            v-model:current-page="filters.page"
            v-model:page-size="filters.limit"
            :total="total"
            :page-sizes="[20, 50, 100]"
            layout="total, sizes, prev, pager, next, jumper"
            @size-change="handleSearch"
            @current-change="fetchLogs"
          />
        </div>
      </el-tab-pane>

      <!-- Tab 2: 统计看板 -->
      <el-tab-pane label="统计看板" name="stats">
        <!-- 日期范围选择 -->
        <div class="stats-filter">
          <el-date-picker
            v-model="statsDateRange"
            type="daterange"
            range-separator="至"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            class="filter-date"
            @change="fetchStats"
          />
        </div>

        <!-- 概览卡片 -->
        <div class="overview-cards">
          <div class="overview-card">
            <div class="overview-value">{{ statsData?.total || 0 }}</div>
            <div class="overview-label">总操作数</div>
          </div>
          <div class="overview-card">
            <div class="overview-value">{{ statsData?.byUser?.length || 0 }}</div>
            <div class="overview-label">活跃用户</div>
          </div>
          <div class="overview-card">
            <div class="overview-value">{{ statsData?.byDate?.length || 0 }}</div>
            <div class="overview-label">活跃天数</div>
          </div>
          <div class="overview-card">
            <div class="overview-value">{{ todayCount }}</div>
            <div class="overview-label">今日操作</div>
          </div>
        </div>

        <!-- 图表区域 -->
        <div class="charts-grid">
          <!-- 趋势图 -->
          <div class="chart-card">
            <h3>操作趋势</h3>
            <div ref="trendChartRef" class="chart-container"></div>
          </div>

          <!-- 操作类型分布 -->
          <div class="chart-card">
            <h3>操作类型分布</h3>
            <div ref="actionChartRef" class="chart-container"></div>
          </div>

          <!-- 资源类型分布 -->
          <div class="chart-card">
            <h3>资源类型分布</h3>
            <div ref="resourceChartRef" class="chart-container"></div>
          </div>

          <!-- 来源分布 -->
          <div class="chart-card">
            <h3>来源分布</h3>
            <div ref="sourceChartRef" class="chart-container"></div>
          </div>

          <!-- 活跃用户排行 -->
          <div class="chart-card user-ranking">
            <h3>活跃用户 Top 10</h3>
            <div class="ranking-list">
              <div v-for="(item, index) in statsData?.byUser || []" :key="item.username" class="ranking-item">
                <span class="ranking-index" :class="{ 'top-3': index < 3 }">{{ index + 1 }}</span>
                <span class="ranking-name">{{ item.username }}</span>
                <span class="ranking-count">{{ item.count }} 次</span>
              </div>
              <div v-if="!statsData?.byUser?.length" class="no-data-text">暂无数据</div>
            </div>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 详情弹窗 -->
    <el-dialog v-model="detailsVisible" title="操作详情" width="600px">
      <div class="details-content">
        <div class="details-row">
          <span class="details-label">时间</span>
          <span>{{ formatTime(detailsLog?.createdAt) }}</span>
        </div>
        <div class="details-row">
          <span class="details-label">操作者</span>
          <span>{{ detailsLog?.user?.nickname || detailsLog?.user?.username || '系统' }}</span>
        </div>
        <div class="details-row">
          <span class="details-label">操作</span>
          <el-tag :type="actionType(detailsLog?.action)" size="small">{{ actionLabel(detailsLog?.action) }}</el-tag>
        </div>
        <div class="details-row">
          <span class="details-label">资源</span>
          <span>{{ resourceLabel(detailsLog?.resource) }}</span>
        </div>
        <div class="details-row" v-if="detailsLog?.resourceId">
          <span class="details-label">资源 ID</span>
          <code>{{ detailsLog?.resourceId }}</code>
        </div>
        <div class="details-row" v-if="detailsLog?.ip">
          <span class="details-label">IP 地址</span>
          <code>{{ detailsLog?.ip }}</code>
        </div>
        <div class="details-row" v-if="detailsLog?.source">
          <span class="details-label">来源</span>
          <span>{{ sourceLabel(detailsLog?.source) }}</span>
        </div>
        <div class="details-row" v-if="detailsLog?.userAgent">
          <span class="details-label">User Agent</span>
          <span class="ua-text">{{ detailsLog?.userAgent }}</span>
        </div>
        <div class="details-row" v-if="detailsLog?.details">
          <span class="details-label">详细数据</span>
          <pre class="details-json">{{ JSON.stringify(detailsLog?.details, null, 2) }}</pre>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { Refresh, User as UserIcon, Search, View, Document } from '@element-plus/icons-vue'
import { getAuditLogs, getAuditStats, type AuditLog, type AuditStats } from '@/api/admin'
import * as echarts from 'echarts'

const activeTab = ref('logs')
const loading = ref(false)
const logs = ref<AuditLog[]>([])
const total = ref(0)

const filters = reactive({
  action: '' as string,
  resource: '' as string,
  source: '' as string,
  dateRange: null as [string, string] | null,
  page: 1,
  limit: 20,
})

const statsDateRange = ref<[string, string] | null>(null)
const statsData = ref<AuditStats | null>(null)

const detailsVisible = ref(false)
const detailsLog = ref<AuditLog | null>(null)

// Chart refs
const trendChartRef = ref<HTMLElement>()
const actionChartRef = ref<HTMLElement>()
const resourceChartRef = ref<HTMLElement>()
const sourceChartRef = ref<HTMLElement>()

let trendChart: echarts.ECharts | null = null
let actionChart: echarts.ECharts | null = null
let resourceChart: echarts.ECharts | null = null
let sourceChart: echarts.ECharts | null = null

const todayCount = computed(() => {
  const today = new Date().toISOString().slice(0, 10)
  return statsData.value?.byDate?.find(d => d.date === today)?.count || 0
})

const formatTime = (dateStr: string | undefined) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

const actionType = (action: string | undefined) => {
  const map: Record<string, string> = { create: 'success', update: 'warning', delete: 'danger', login: '', logout: 'info' }
  return action ? map[action] || '' : ''
}

const actionLabel = (action: string | undefined) => {
  const map: Record<string, string> = { create: '创建', update: '更新', delete: '删除', login: '登录', logout: '登出' }
  return action ? map[action] || action : ''
}

const resourceLabel = (resource: string | undefined) => {
  const map: Record<string, string> = { user: '用户', role: '角色', service: '服务', permission: '权限', auth: '认证', channel: '渠道', token: '令牌', model: '模型' }
  return resource ? map[resource] || resource : ''
}

const sourceLabel = (source: string | undefined) => {
  const map: Record<string, string> = { web: 'Web', feishu: '飞书', api: 'API' }
  return source ? map[source] || source : ''
}

const fetchLogs = async () => {
  loading.value = true
  try {
    const params: any = {
      action: filters.action || undefined,
      resource: filters.resource || undefined,
      source: filters.source || undefined,
      page: filters.page,
      limit: filters.limit,
    }
    if (filters.dateRange) {
      params.startDate = filters.dateRange[0]
      params.endDate = filters.dateRange[1]
    }
    const res = await getAuditLogs(params) as any
    logs.value = res?.data || res?.items || (Array.isArray(res) ? res : [])
    total.value = res?.total || 0
  } catch (err) {
    console.error('获取审计日志失败', err)
  } finally {
    loading.value = false
  }
}

const fetchStats = async () => {
  try {
    const params: any = {}
    if (statsDateRange.value) {
      params.startDate = statsDateRange.value[0]
      params.endDate = statsDateRange.value[1]
    }
    statsData.value = await getAuditStats(params) as any
    await nextTick()
    renderCharts()
  } catch (err) {
    console.error('获取统计数据失败', err)
  }
}

const handleSearch = () => {
  filters.page = 1
  fetchLogs()
}

const resetFilters = () => {
  filters.action = ''
  filters.resource = ''
  filters.source = ''
  filters.dateRange = null
  handleSearch()
}

const refreshAll = () => {
  fetchLogs()
  fetchStats()
}

const showDetails = (log: AuditLog) => {
  detailsLog.value = log
  detailsVisible.value = true
}

const renderCharts = () => {
  if (!statsData.value) return

  // 趋势图
  if (trendChartRef.value) {
    if (!trendChart) {
      trendChart = echarts.init(trendChartRef.value)
    }
    const dates = statsData.value.byDate.map(d => d.date)
    const counts = statsData.value.byDate.map(d => d.count)
    trendChart.setOption({
      tooltip: { trigger: 'axis' },
      grid: { top: 20, right: 20, bottom: 30, left: 50 },
      xAxis: { type: 'category', data: dates, axisLabel: { rotate: 45, fontSize: 10 } },
      yAxis: { type: 'value', minInterval: 1 },
      series: [{
        type: 'line',
        data: counts,
        smooth: true,
        areaStyle: { color: 'rgba(99, 102, 241, 0.15)' },
        lineStyle: { color: '#6366F1', width: 2 },
        itemStyle: { color: '#6366F1' },
      }],
    })
  }

  // 操作类型饼图
  if (actionChartRef.value) {
    if (!actionChart) {
      actionChart = echarts.init(actionChartRef.value)
    }
    const colors: Record<string, string> = { create: '#10B981', update: '#F59E0B', delete: '#EF4444', login: '#6366F1', logout: '#6B7280' }
    actionChart.setOption({
      tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
      series: [{
        type: 'pie',
        radius: ['40%', '70%'],
        avoidLabelOverlap: false,
        itemStyle: { borderRadius: 6, borderColor: '#1a1a2e', borderWidth: 2 },
        label: { show: true, formatter: '{b}\n{c}次', fontSize: 11 },
        data: statsData.value.byAction.map(item => ({
          name: actionLabel(item.action),
          value: item.count,
          itemStyle: { color: colors[item.action as string] || '#6B7280' },
        })),
      }],
    })
  }

  // 资源类型饼图
  if (resourceChartRef.value) {
    if (!resourceChart) {
      resourceChart = echarts.init(resourceChartRef.value)
    }
    resourceChart.setOption({
      tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
      series: [{
        type: 'pie',
        radius: ['40%', '70%'],
        avoidLabelOverlap: false,
        itemStyle: { borderRadius: 6, borderColor: '#1a1a2e', borderWidth: 2 },
        label: { show: true, formatter: '{b}\n{c}次', fontSize: 11 },
        data: statsData.value.byResource.map(item => ({
          name: resourceLabel(item.resource),
          value: item.count,
        })),
      }],
    })
  }

  // 来源饼图
  if (sourceChartRef.value) {
    if (!sourceChart) {
      sourceChart = echarts.init(sourceChartRef.value)
    }
    sourceChart.setOption({
      tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
      series: [{
        type: 'pie',
        radius: ['40%', '70%'],
        avoidLabelOverlap: false,
        itemStyle: { borderRadius: 6, borderColor: '#1a1a2e', borderWidth: 2 },
        label: { show: true, formatter: '{b}\n{c}次', fontSize: 11 },
        data: statsData.value.bySource.map(item => ({
          name: sourceLabel(item.source),
          value: item.count,
        })),
      }],
    })
  }
}

const handleResize = () => {
  trendChart?.resize()
  actionChart?.resize()
  resourceChart?.resize()
  sourceChart?.resize()
}

watch(activeTab, (val) => {
  if (val === 'stats') {
    fetchStats()
  }
})

onMounted(() => {
  fetchLogs()
  window.addEventListener('resize', handleResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  trendChart?.dispose()
  actionChart?.dispose()
  resourceChart?.dispose()
  sourceChart?.dispose()
})
</script>

<style lang="scss" scoped>
.audit-log {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;

  h2 {
    font-size: 20px;
    font-weight: 700;
    color: #fff;
    margin: 0;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .subtitle {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.45);
    margin: 4px 0 0 0;
  }
}

.refresh-btn {
  --el-button-bg-color: rgba(255, 255, 255, 0.06);
  --el-button-border-color: rgba(255, 255, 255, 0.08);
  --el-button-text-color: rgba(255, 255, 255, 0.6);
  --el-button-hover-bg-color: rgba(99, 102, 241, 0.12);
  --el-button-hover-border-color: rgba(99, 102, 241, 0.3);
  --el-button-hover-text-color: #A5B4FC;
}

.page-tabs {
  :deep(.el-tabs__header) { margin-bottom: 20px; }
  :deep(.el-tabs__nav-wrap)::after { background: rgba(255, 255, 255, 0.06); }
  :deep(.el-tabs__item) {
    color: rgba(255, 255, 255, 0.55);
    font-size: 14px;
    height: 44px;
    line-height: 44px;
    &.is-active { color: #A5B4FC; font-weight: 500; }
    &:hover { color: rgba(255, 255, 255, 0.75); }
  }
  :deep(.el-tabs__active-bar) {
    background: linear-gradient(90deg, #6366F1, #818CF8);
    height: 3px;
    border-radius: 2px;
  }
}

.filter-bar {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  align-items: center;

  .filter-select {
    width: 140px;
  }

  .filter-date {
    width: 280px;
  }

  :deep(.el-select) {
    --el-select-border-color-hover: rgba(99, 102, 241, 0.3);
  }

  :deep(.el-button) {
    --el-button-bg-color: rgba(255, 255, 255, 0.06);
    --el-button-border-color: rgba(255, 255, 255, 0.08);
    --el-button-text-color: rgba(255, 255, 255, 0.6);
    --el-button-hover-bg-color: rgba(99, 102, 241, 0.12);
    --el-button-hover-border-color: rgba(99, 102, 241, 0.3);
    --el-button-hover-text-color: #A5B4FC;
  }

  :deep(.el-button--primary) {
    --el-button-bg-color: rgba(99, 102, 241, 0.2);
    --el-button-border-color: rgba(99, 102, 241, 0.3);
    --el-button-text-color: #A5B4FC;
    --el-button-hover-bg-color: rgba(99, 102, 241, 0.3);
    --el-button-hover-border-color: rgba(99, 102, 241, 0.5);
    --el-button-hover-text-color: #C7D2FE;
  }
}

.audit-table {
  background: rgba(255, 255, 255, 0.04);
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  padding: 20px;
  overflow: hidden;
  transition: border-color 0.3s;

  &:hover {
    border-color: rgba(99, 102, 241, 0.2);
  }

  :deep(.el-table__header th) {
    font-size: 12px;
    padding: 8px 0;
    color: rgba(255, 255, 255, 0.55);
  }

  :deep(.el-table__body td) {
    font-size: 13px;
    padding: 6px 0;
    color: rgba(255, 255, 255, 0.82);
  }

  :deep(.el-table__empty-text) {
    color: rgba(255, 255, 255, 0.35);
  }

  .time-text {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.65);
  }

  .user-cell {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.82);
  }

  .system-text {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.45);
    font-style: italic;
  }

  .resource-text {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.75);
  }

  .resource-id {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.5);
    font-family: monospace;
    word-break: break-all;
  }

  .ip-text {
    font-size: 12px;
    font-family: monospace;
    color: rgba(255, 255, 255, 0.55);
  }

  .no-data {
    color: rgba(255, 255, 255, 0.45);
  }
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
}

// 统计看板样式
.stats-filter {
  margin-bottom: 20px;

  .filter-date {
    width: 280px;
  }
}

.overview-cards {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 24px;
}

.overview-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 14px;
  padding: 20px;
  text-align: center;
  backdrop-filter: blur(12px);

  .overview-value {
    font-size: 28px;
    font-weight: 700;
    color: #A5B4FC;
    line-height: 1.2;
  }

  .overview-label {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.55);
    margin-top: 8px;
  }
}

.charts-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}

.chart-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 14px;
  padding: 20px;
  backdrop-filter: blur(12px);

  h3 {
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
    margin: 0 0 16px 0;
  }

  .chart-container {
    height: 240px;
  }
}

.user-ranking {
  grid-column: span 2;

  .ranking-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .ranking-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
    background: rgba(255, 255, 255, 0.03);
    border-radius: 8px;

    .ranking-index {
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.55);
      background: rgba(255, 255, 255, 0.06);

      &.top-3 {
        background: rgba(99, 102, 241, 0.2);
        color: #A5B4FC;
      }
    }

    .ranking-name {
      flex: 1;
      font-size: 13px;
      color: rgba(255, 255, 255, 0.82);
    }

    .ranking-count {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.55);
    }
  }

  .no-data-text {
    text-align: center;
    color: rgba(255, 255, 255, 0.45);
    padding: 20px;
  }
}

// 详情弹窗样式
:deep(.el-dialog) {
  background: rgba(20, 20, 40, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(16px);
  border-radius: 14px;

  .el-dialog__header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    padding: 16px 20px;

    .el-dialog__title {
      color: rgba(255, 255, 255, 0.88);
      font-size: 15px;
      font-weight: 600;
    }
  }

  .el-dialog__body {
    padding: 20px;
  }
}

.details-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.details-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;

  .details-label {
    width: 80px;
    flex-shrink: 0;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.55);
  }

  code {
    font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.75);
    background: rgba(255, 255, 255, 0.06);
    padding: 2px 6px;
    border-radius: 4px;
  }

  .ua-text {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.65);
    word-break: break-all;
  }
}

.details-json {
  font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.04);
  padding: 12px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 300px;
  overflow-y: auto;
  margin: 0;
}

@media (max-width: 767px) {
  .page-header {
    flex-direction: column;
    gap: 12px;
    align-items: flex-start;
  }

  .filter-bar {
    flex-direction: column;

    .filter-select,
    .filter-date {
      width: 100%;
    }
  }

  .audit-table {
    padding: 16px;
    display: block;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
  }

  .pagination-bar {
    justify-content: center;
  }

  .overview-cards {
    grid-template-columns: repeat(2, 1fr);
  }

  .charts-grid {
    grid-template-columns: 1fr;
  }

  .user-ranking {
    grid-column: span 1;
  }
}
</style>
