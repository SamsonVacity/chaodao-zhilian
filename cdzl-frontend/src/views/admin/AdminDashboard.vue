<!--
  管理后台仪表盘 v2
  布局：页面头 + KPI 卡片 + 用户角色分布 + 服务健康 + 操作审计统计
-->
<template>
  <div class="admin-dashboard">
    <!-- 页面标题栏 -->
    <div class="dash-header">
      <div class="dash-header-left">
        <h2 class="dash-title">仪表盘</h2>
        <span class="dash-updated" v-if="lastUpdated">{{ lastUpdatedText }}</span>
      </div>
      <el-button
        circle
        :icon="Refresh"
        :loading="loading"
        @click="fetchData"
        class="dash-refresh-btn"
      />
    </div>

    <!-- KPI 卡片 -->
    <div class="kpi-row">
      <div
        v-for="(kpi, idx) in kpiCards"
        :key="kpi.label"
        class="kpi-card"
        :class="{ 'kpi-loading': loading }"
        :style="{ animationDelay: idx * 80 + 'ms' }"
      >
        <div class="kpi-info">
          <div class="kpi-value-row">
            <span class="kpi-value">{{ loading ? '--' : kpi.value }}</span>
            <span class="kpi-label">{{ kpi.label }}</span>
          </div>
          <el-progress 
            :percentage="loading ? 0 : Math.min(100, (parseInt(kpi.value) || 0) / (kpi.max || 100) * 100)" 
            :stroke-width="6"
            :color="kpi.iconColor"
            :show-text="false"
          />
        </div>
      </div>
    </div>

    <!-- 图表区 -->
    <div class="chart-grid">
      <!-- 左：用户角色分布 -->
      <GlowCard glow-color="violet" padding="0" class="chart-glow-card" style="animation-delay: 320ms">
        <div class="chart-card-header">
          <h3 class="chart-title">用户角色分布</h3>
        </div>
        <div class="chart-body-wrap">
          <div ref="rolePieRef" class="chart-body"></div>
          <div v-if="loading" class="chart-skeleton">
            <div class="skeleton-circle"></div>
          </div>
        </div>
      </GlowCard>

      <!-- 右：服务健康状态 -->
      <GlowCard glow-color="cyan" padding="0" class="chart-glow-card" style="animation-delay: 400ms">
        <div class="chart-card-header">
          <h3 class="chart-title">服务健康状态</h3>
          <div class="svc-summary" v-if="services.length > 0">
            <span class="svc-badge svc-badge-green">{{ healthyCount }}</span>
            <span class="svc-divider">/</span>
            <span class="svc-badge svc-badge-total">{{ services.length }}</span>
            <span class="svc-label">在线</span>
          </div>
        </div>
        <div class="service-list">
          <div v-for="svc in services" :key="svc.id" class="service-row">
            <span class="svc-dot" :class="'dot-' + svc.status"></span>
            <span class="svc-name">{{ svc.displayName || svc.name }}</span>
            <span class="svc-status" :class="'status-' + svc.status">
              {{ statusLabel(svc.status) }}
            </span>
          </div>
          <div v-if="!loading && services.length === 0" class="empty-text">暂无服务数据</div>
          <div v-if="loading && services.length === 0" class="skeleton-list">
            <div v-for="n in 4" :key="n" class="skeleton-row"></div>
          </div>
        </div>
      </GlowCard>

      <!-- 操作趋势 -->
      <GlowCard glow-color="violet" padding="0" class="chart-glow-card" style="animation-delay: 480ms">
        <div class="chart-card-header">
          <h3 class="chart-title">操作趋势</h3>
        </div>
        <div class="chart-body-wrap">
          <div ref="trendChartRef" class="chart-body"></div>
          <div v-if="loading" class="chart-skeleton">
            <div class="skeleton-circle"></div>
          </div>
        </div>
      </GlowCard>

      <!-- 操作类型分布 -->
      <GlowCard glow-color="cyan" padding="0" class="chart-glow-card" style="animation-delay: 520ms">
        <div class="chart-card-header">
          <h3 class="chart-title">操作类型分布</h3>
        </div>
        <div class="chart-body-wrap">
          <div ref="actionChartRef" class="chart-body"></div>
          <div v-if="loading" class="chart-skeleton">
            <div class="skeleton-circle"></div>
          </div>
        </div>
      </GlowCard>

      <!-- 资源类型分布 -->
      <GlowCard glow-color="violet" padding="0" class="chart-glow-card" style="animation-delay: 560ms">
        <div class="chart-card-header">
          <h3 class="chart-title">资源类型分布</h3>
        </div>
        <div class="chart-body-wrap">
          <div ref="resourceChartRef" class="chart-body"></div>
          <div v-if="loading" class="chart-skeleton">
            <div class="skeleton-circle"></div>
          </div>
        </div>
      </GlowCard>

      <!-- 来源分布 -->
      <GlowCard glow-color="cyan" padding="0" class="chart-glow-card" style="animation-delay: 600ms">
        <div class="chart-card-header">
          <h3 class="chart-title">来源分布</h3>
        </div>
        <div class="chart-body-wrap">
          <div ref="sourceChartRef" class="chart-body"></div>
          <div v-if="loading" class="chart-skeleton">
            <div class="skeleton-circle"></div>
          </div>
        </div>
      </GlowCard>

      <!-- 活跃用户排行 -->
      <GlowCard glow-color="violet" padding="0" class="chart-glow-card user-ranking-card" style="animation-delay: 640ms">
        <div class="chart-card-header">
          <h3 class="chart-title">活跃用户 Top 10</h3>
        </div>
        <div class="ranking-list">
          <div v-for="(item, index) in auditStats?.byUser?.slice(0, 10) || []" :key="item.username" class="ranking-item">
            <span class="ranking-index" :class="{ 'top-3': index < 3 }">{{ index + 1 }}</span>
            <span class="ranking-name">{{ item.username }}</span>
            <span class="ranking-count">{{ item.count }} 次</span>
          </div>
          <div v-if="!loading && !auditStats?.byUser?.length" class="empty-text">暂无数据</div>
        </div>
      </GlowCard>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick, onUnmounted } from 'vue'
import { Refresh, User, UserFilled, Monitor, CircleCheck, Document } from '@element-plus/icons-vue'
import { getAdminServices, getAuditStats, type AdminService, type AuditStats } from '@/api/admin'
import adminRequest from '@/api/admin'
import GlowCard from '@/components/GlowCard.vue'

const loading = ref(false)
const lastUpdated = ref<Date | null>(null)
let refreshTimer: ReturnType<typeof setInterval> | null = null
let textUpdateTimer: ReturnType<typeof setInterval> | null = null

const lastUpdatedText = ref('')

const updateLastUpdatedText = () => {
  if (!lastUpdated.value) return
  const diff = Math.floor((Date.now() - lastUpdated.value.getTime()) / 1000)
  if (diff < 10) lastUpdatedText.value = '刚刚更新'
  else if (diff < 60) lastUpdatedText.value = `${diff}秒前更新`
  else if (diff < 3600) lastUpdatedText.value = `${Math.floor(diff / 60)}分钟前更新`
  else lastUpdatedText.value = `${Math.floor(diff / 3600)}小时前更新`
}

// KPI
const kpiCards = ref([
  { label: '总用户', icon: User, value: '-', bgColor: 'rgba(124,58,237,0.1)', iconColor: '#A78BFA', max: 1000 },
  { label: '近7天活跃', icon: CircleCheck, value: '-', bgColor: 'rgba(6,182,212,0.1)', iconColor: '#22D3EE', max: 100 },
  { label: '服务数', icon: Monitor, value: '-', bgColor: 'rgba(245,158,11,0.1)', iconColor: '#FBBF24', max: 20 },
  { label: '健康服务', icon: UserFilled, value: '-', bgColor: 'rgba(16,185,129,0.1)', iconColor: '#34D399', max: 20 },
  { label: '总操作数', icon: Document, value: '-', bgColor: 'rgba(99,102,241,0.1)', iconColor: '#818CF8', max: 10000 },
  { label: '活跃用户', icon: User, value: '-', bgColor: 'rgba(236,72,153,0.1)', iconColor: '#F472B6', max: 100 },
  { label: '活跃天数', icon: CircleCheck, value: '-', bgColor: 'rgba(14,165,233,0.1)', iconColor: '#38BDF8', max: 30 },
  { label: '今日操作', icon: Document, value: '-', bgColor: 'rgba(251,146,60,0.1)', iconColor: '#FB923C', max: 500 },
])

// 角色饼图
const rolePieRef = ref<HTMLDivElement | null>(null)
const roleData = ref<{ name: string; value: number }[]>([])

// 服务列表
const services = ref<AdminService[]>([])
const healthyCount = ref(0)

// 审计统计
const auditStats = ref<AuditStats | null>(null)
const todayCount = computed(() => {
  const today = new Date().toISOString().slice(0, 10)
  return auditStats.value?.byDate?.find(d => d.date === today)?.count || 0
})

const statusLabel = (s: string) => {
  const map: Record<string, string> = { active: '在线', inactive: '离线', error: '异常', maintenance: '维护中' }
  return map[s] || s
}

const roleLabels: Record<string, string> = {
  admin: '管理员', maintainer: '维护者', editor: '编辑者', senior: '高级用户', user: '普通用户', guest: '访客', vip: 'VIP',
}

const fetchData = async () => {
  loading.value = true
  try {
    const [usersRes, servicesRes, auditRes] = await Promise.allSettled([
      adminRequest.get('/admin/users/stats'),
      getAdminServices(),
      getAuditStats(),
    ])

    // 用户统计
    if (usersRes.status === 'fulfilled') {
      const raw = usersRes.value as any
      const stats = raw?.data ?? raw
      kpiCards.value[0].value = String(stats.total ?? '-')
      kpiCards.value[1].value = String(stats.active ?? '-')
      roleData.value = (Array.isArray(stats.byRole) ? stats.byRole : []).map((r: any) => ({
        name: roleLabels[r.role] || r.role,
        value: Number(r.count),
      }))
    }

    // 服务
    if (servicesRes.status === 'fulfilled') {
      const raw = servicesRes.value as any
      const svcData = raw?.data ?? raw
      services.value = Array.isArray(svcData) ? svcData : (svcData?.data || svcData?.items || [])
      kpiCards.value[2].value = String(services.value.length)
      healthyCount.value = services.value.filter(s => s.status === 'active').length
      kpiCards.value[3].value = String(healthyCount.value)
    }

    // 审计统计
    if (auditRes.status === 'fulfilled') {
      const raw = auditRes.value as any
      auditStats.value = raw?.data ?? raw
      kpiCards.value[4].value = String(auditStats.value?.total ?? '-')
      kpiCards.value[5].value = String(auditStats.value?.byUser?.length ?? '-')
      kpiCards.value[6].value = String(auditStats.value?.byDate?.length ?? '-')
      kpiCards.value[7].value = String(todayCount.value)
    }

    lastUpdated.value = new Date()
    updateLastUpdatedText()

    await nextTick()
    renderRolePie()
    renderAuditCharts()
  } finally {
    loading.value = false
  }
}

let resizeHandler: (() => void) | null = null
let chartInstance: any = null

// 审计图表
const trendChartRef = ref<HTMLDivElement | null>(null)
const actionChartRef = ref<HTMLDivElement | null>(null)
const resourceChartRef = ref<HTMLDivElement | null>(null)
const sourceChartRef = ref<HTMLDivElement | null>(null)
let trendChart: any = null
let actionChart: any = null
let resourceChart: any = null
let sourceChart: any = null

const renderRolePie = async () => {
  if (!rolePieRef.value || roleData.value.length === 0) return
  const echarts = await import('echarts/core')
  const { BarChart } = await import('echarts/charts')
  const { TooltipComponent, GridComponent } = await import('echarts/components')
  const { CanvasRenderer } = await import('echarts/renderers')

  echarts.use([BarChart, TooltipComponent, GridComponent, CanvasRenderer])

  if (chartInstance) {
    chartInstance.dispose()
  }
  chartInstance = echarts.init(rolePieRef.value)

  chartInstance.setOption({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: 'rgba(8, 8, 20, 0.94)',
      borderColor: 'rgba(124, 58, 237, 0.25)',
      borderWidth: 1,
      textStyle: { color: '#fff', fontSize: 13 },
    },
    grid: { top: 8, right: 40, bottom: 8, left: 10, containLabel: true },
    xAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 11 },
      splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
    },
    yAxis: {
      type: 'category',
      data: roleData.value.map(d => d.name),
      axisLabel: { color: 'rgba(255,255,255,0.65)', fontSize: 12 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [{
      type: 'bar',
      data: roleData.value.map((d, i) => ({
        value: d.value,
        itemStyle: {
          color: ['#8B5CF6', '#22D3EE', '#FBBF24', '#34D399', '#94A3B8'][i % 5],
          borderRadius: [0, 6, 6, 0],
        },
      })),
      barWidth: 18,
      label: {
        show: true,
        position: 'right',
        color: 'rgba(255,255,255,0.55)',
        fontSize: 12,
      },
      animationDuration: 600,
      animationEasing: 'cubicOut',
    }],
  })

  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler)
  }
  resizeHandler = () => {
    chartInstance?.resize()
    trendChart?.resize()
    actionChart?.resize()
    resourceChart?.resize()
    sourceChart?.resize()
  }
  window.addEventListener('resize', resizeHandler)
}

const actionLabels: Record<string, string> = { create: '创建', update: '更新', delete: '删除', login: '登录', logout: '登出' }
const resourceLabels: Record<string, string> = { user: '用户', role: '角色', service: '服务', permission: '权限', auth: '认证', channel: '渠道', token: '令牌', model: '模型' }
const sourceLabels: Record<string, string> = { web: 'Web', feishu: '飞书', api: 'API' }

const renderAuditCharts = async () => {
  if (!auditStats.value) return
  const echarts = await import('echarts/core')
  const { LineChart, BarChart } = await import('echarts/charts')
  const { TooltipComponent, GridComponent, LegendComponent } = await import('echarts/components')
  const { CanvasRenderer } = await import('echarts/renderers')
  echarts.use([LineChart, BarChart, TooltipComponent, GridComponent, CanvasRenderer])

  const tooltipBase = {
    backgroundColor: 'rgba(8, 8, 20, 0.94)',
    borderColor: 'rgba(99, 102, 241, 0.25)',
    borderWidth: 1,
    textStyle: { color: '#fff', fontSize: 13 },
  }

  // 趋势图
  if (trendChartRef.value && auditStats.value.byDate?.length) {
    if (trendChart) trendChart.dispose()
    trendChart = echarts.init(trendChartRef.value)
    trendChart.setOption({
      tooltip: { ...tooltipBase, trigger: 'axis' },
      grid: { top: 20, right: 20, bottom: 30, left: 50 },
      xAxis: { type: 'category', data: auditStats.value.byDate.map(d => d.date), axisLabel: { rotate: 45, fontSize: 10, color: 'rgba(255,255,255,0.4)' }, axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } } },
      yAxis: { type: 'value', minInterval: 1, axisLabel: { color: 'rgba(255,255,255,0.4)' }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } } },
      series: [{
        type: 'line',
        data: auditStats.value.byDate.map(d => d.count),
        smooth: true,
        areaStyle: { color: 'rgba(99, 102, 241, 0.15)' },
        lineStyle: { color: '#6366F1', width: 2 },
        itemStyle: { color: '#6366F1' },
      }],
    })
  }

  // 操作类型条形图
  if (actionChartRef.value && auditStats.value.byAction?.length) {
    if (actionChart) actionChart.dispose()
    actionChart = echarts.init(actionChartRef.value)
    const colors: Record<string, string> = { create: '#10B981', update: '#F59E0B', delete: '#EF4444', login: '#6366F1', logout: '#6B7280' }
    const sorted = [...auditStats.value.byAction].sort((a, b) => b.count - a.count)
    actionChart.setOption({
      tooltip: { ...tooltipBase, trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { top: 8, right: 40, bottom: 8, left: 10, containLabel: true },
      xAxis: { type: 'value', minInterval: 1, axisLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 11 }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } } },
      yAxis: { type: 'category', data: sorted.map(d => actionLabels[d.action] || d.action), axisLabel: { color: 'rgba(255,255,255,0.65)', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
      series: [{ type: 'bar', data: sorted.map(d => ({ value: d.count, itemStyle: { color: colors[d.action as string] || '#6B7280', borderRadius: [0, 6, 6, 0] } })), barWidth: 18, label: { show: true, position: 'right', color: 'rgba(255,255,255,0.55)', fontSize: 12 } }],
    })
  }

  // 资源类型条形图
  if (resourceChartRef.value && auditStats.value.byResource?.length) {
    if (resourceChart) resourceChart.dispose()
    resourceChart = echarts.init(resourceChartRef.value)
    const sorted = [...auditStats.value.byResource].sort((a, b) => b.count - a.count)
    resourceChart.setOption({
      tooltip: { ...tooltipBase, trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { top: 8, right: 40, bottom: 8, left: 10, containLabel: true },
      xAxis: { type: 'value', minInterval: 1, axisLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 11 }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } } },
      yAxis: { type: 'category', data: sorted.map(d => resourceLabels[d.resource] || d.resource), axisLabel: { color: 'rgba(255,255,255,0.65)', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
      series: [{ type: 'bar', data: sorted.map((d, i) => ({ value: d.count, itemStyle: { color: ['#22D3EE', '#8B5CF6', '#FBBF24', '#34D399', '#F87171', '#FB923C'][i % 6], borderRadius: [0, 6, 6, 0] } })), barWidth: 18, label: { show: true, position: 'right', color: 'rgba(255,255,255,0.55)', fontSize: 12 } }],
    })
  }

  // 来源条形图
  if (sourceChartRef.value && auditStats.value.bySource?.length) {
    if (sourceChart) sourceChart.dispose()
    sourceChart = echarts.init(sourceChartRef.value)
    const sorted = [...auditStats.value.bySource].sort((a, b) => b.count - a.count)
    sourceChart.setOption({
      tooltip: { ...tooltipBase, trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { top: 8, right: 40, bottom: 8, left: 10, containLabel: true },
      xAxis: { type: 'value', minInterval: 1, axisLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 11 }, splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } } },
      yAxis: { type: 'category', data: sorted.map(d => sourceLabels[d.source] || d.source), axisLabel: { color: 'rgba(255,255,255,0.65)', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
      series: [{ type: 'bar', data: sorted.map((d, i) => ({ value: d.count, itemStyle: { color: ['#8B5CF6', '#22D3EE', '#FBBF24'][i % 3], borderRadius: [0, 6, 6, 0] } })), barWidth: 18, label: { show: true, position: 'right', color: 'rgba(255,255,255,0.55)', fontSize: 12 } }],
    })
  }
}

onMounted(async () => {
  await fetchData()
  // 60秒自动刷新
  refreshTimer = setInterval(() => {
    fetchData()
    updateLastUpdatedText()
  }, 60000)
  // 更新时间文本（每10秒）
  textUpdateTimer = setInterval(updateLastUpdatedText, 10000)
})

onUnmounted(() => {
  if (refreshTimer) clearInterval(refreshTimer)
  if (textUpdateTimer) clearInterval(textUpdateTimer)
  if (resizeHandler) window.removeEventListener('resize', resizeHandler)
  if (chartInstance) chartInstance.dispose()
  if (trendChart) trendChart.dispose()
  if (actionChart) actionChart.dispose()
  if (resourceChart) resourceChart.dispose()
  if (sourceChart) sourceChart.dispose()
})
</script>

<style lang="scss" scoped>
.admin-dashboard {
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

// ========================================
// 页面标题栏
// ========================================
.dash-header {
  display: flex;
  align-items: center;
  justify-content: space-between;

  .dash-header-left {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  .dash-title {
    font-size: 20px;
    font-weight: 700;
    color: #fff;
    margin: 0;
  }

  .dash-updated {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.35);
  }
}

.dash-refresh-btn {
  --el-button-bg-color: rgba(255, 255, 255, 0.06);
  --el-button-border-color: rgba(255, 255, 255, 0.08);
  --el-button-text-color: rgba(255, 255, 255, 0.6);
  --el-button-hover-bg-color: rgba(99, 102, 241, 0.12);
  --el-button-hover-border-color: rgba(99, 102, 241, 0.3);
  --el-button-hover-text-color: #A5B4FC;
}

// ========================================
// KPI 卡片
// ========================================
.kpi-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

@media (min-width: 1201px) {
  .kpi-row {
    grid-template-columns: repeat(8, 1fr);
  }
}

.kpi-card {
  display: flex;
  flex-direction: column;
  padding: 20px;
  border-radius: 14px;
  background: rgba(12, 12, 29, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(16px);
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  animation: slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;
  cursor: default;

  &:hover {
    border-color: rgba(124, 58, 237, 0.2);
    background: rgba(12, 12, 29, 0.75);
    transform: translateY(-2px);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2), 0 0 24px rgba(124, 58, 237, 0.1);
  }

  &.kpi-loading .kpi-value {
    opacity: 0.3;
  }

  .kpi-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
    width: 100%;

    .kpi-value-row {
      display: flex;
      align-items: baseline;
      gap: 8px;
      margin-bottom: 8px;
    }

    .kpi-value {
      font-size: 26px;
      font-weight: 700;
      color: #fff;
      line-height: 1.2;
      transition: opacity 0.3s;
      font-variant-numeric: tabular-nums;
    }

    .kpi-label {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.45);
    }

    :deep(.el-progress) {
      margin-top: 4px;
      
      .el-progress-bar__outer {
        background-color: rgba(255, 255, 255, 0.06);
      }
    }
  }
}

// ========================================
// 图表区
// ========================================
.chart-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.chart-glow-card {
  animation: slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;

  :deep(.glow-card__inner) {
    padding: 20px;
  }

  .chart-card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
  }

  .chart-title {
    font-size: 15px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.88);
    margin: 0;
  }
}

.chart-body-wrap {
  position: relative;
}

.chart-body {
  width: 100%;
  height: 260px;
}

// 服务状态摘要
.svc-summary {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;

  .svc-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 22px;
    height: 22px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    padding: 0 6px;
  }

  .svc-badge-green {
    background: rgba(16, 185, 129, 0.15);
    color: #34D399;
  }

  .svc-badge-total {
    background: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.6);
  }

  .svc-divider {
    color: rgba(255, 255, 255, 0.25);
  }

  .svc-label {
    color: rgba(255, 255, 255, 0.4);
    margin-left: 4px;
  }
}

// 服务列表
.service-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.service-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.04);
  transition: all 0.2s;
  cursor: default;

  &:hover {
    background: rgba(255, 255, 255, 0.05);
    border-color: rgba(124, 58, 237, 0.12);
  }

  .svc-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;

    &.dot-active {
      background: #34D399;
      box-shadow: 0 0 8px rgba(52, 211, 153, 0.4);
    }
    &.dot-inactive {
      background: #64748B;
    }
    &.dot-error {
      background: #F87171;
      box-shadow: 0 0 8px rgba(248, 113, 113, 0.4);
      animation: pulse-red 1.5s infinite;
    }
    &.dot-maintenance {
      background: #FBBF24;
      box-shadow: 0 0 8px rgba(251, 191, 36, 0.4);
      animation: pulse-yellow 2s infinite;
    }
  }

  .svc-name {
    flex: 1;
    font-size: 14px;
    color: rgba(255, 255, 255, 0.82);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .svc-status {
    font-size: 12px;
    font-weight: 500;
    flex-shrink: 0;

    &.status-active { color: #34D399; }
    &.status-inactive { color: #64748B; }
    &.status-error { color: #F87171; }
    &.status-maintenance { color: #FBBF24; }
  }
}

// 最近操作
.audit-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.audit-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.04);
  transition: background 0.2s;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
  }

  .audit-avatar {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    background: linear-gradient(135deg, rgba(124, 58, 237, 0.2), rgba(6, 182, 212, 0.15));
    color: #A78BFA;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 600;
    flex-shrink: 0;
  }

  .audit-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;

    .audit-action {
      font-size: 13px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.82);
    }

    .audit-detail {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.4);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  .audit-time {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.3);
    flex-shrink: 0;
    white-space: nowrap;
  }
}

// 空状态
.empty-text {
  text-align: center;
  color: rgba(255, 255, 255, 0.35);
  font-size: 13px;
  padding: 24px 20px;
}

// 用户排行
.user-ranking-card {
  grid-column: span 2;
}

.ranking-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ranking-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 12px;
  background: rgba(255, 255, 255, 0.025);
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.04);

  &:hover {
    background: rgba(255, 255, 255, 0.05);
  }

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
    flex-shrink: 0;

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
    flex-shrink: 0;
  }
}

// ========================================
// 骨架屏
// ========================================
.chart-skeleton {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.02);
  border-radius: 8px;
}

.skeleton-circle {
  width: 140px;
  height: 140px;
  border-radius: 50%;
  background: linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}

.skeleton-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.skeleton-row {
  height: 40px;
  border-radius: 8px;
  background: linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;

  &.audit-skeleton {
    height: 52px;
  }
}

// ========================================
// 动画
// ========================================
@keyframes slideUp {
  from {
    opacity: 0;
    transform: translateY(16px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes shimmer {
  0% { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}

@keyframes pulse-yellow {
  0%, 100% { box-shadow: 0 0 4px rgba(251, 191, 36, 0.3); }
  50% { box-shadow: 0 0 12px rgba(251, 191, 36, 0.6); }
}

@keyframes pulse-red {
  0%, 100% { box-shadow: 0 0 4px rgba(248, 113, 113, 0.3); }
  50% { box-shadow: 0 0 12px rgba(248, 113, 113, 0.6); }
}

// ========================================
// 响应式
// ========================================
@media (max-width: 1200px) {
  .kpi-row {
    grid-template-columns: repeat(4, 1fr);
  }
}

@media (max-width: 767px) {
  .kpi-row {
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
  }

  .kpi-card {
    padding: 16px;

    .kpi-value {
      font-size: 22px;
    }
  }

  .chart-grid {
    grid-template-columns: 1fr;
  }

  .chart-body {
    height: 220px;
  }

  .user-ranking-card {
    grid-column: span 1;
  }

  .audit-row {
    padding: 8px 12px;
    gap: 10px;
  }

  .audit-avatar {
    width: 28px;
    height: 28px;
    font-size: 12px;
  }

  .audit-time {
    display: none;
  }
}

@media (max-width: 480px) {
  .kpi-row {
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .kpi-card {
    padding: 14px;

    .kpi-value {
      font-size: 20px;
    }
  }

  .chart-card {
    padding: 16px;
  }

  .chart-body {
    height: 200px;
  }

  .svc-summary {
    display: none;
  }
}
</style>
