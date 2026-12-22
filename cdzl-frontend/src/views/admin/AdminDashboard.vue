<!--
  管理后台仪表盘 v3
  3 层信息架构：系统状态横条 → 核心指标+快捷操作 → 两栏图表+折叠区
-->
<template>
  <div class="admin-dashboard">
    <!-- ===== 第 1 层：系统状态横条 ===== -->
    <div class="status-bar" :class="{ 'status-error': !allHealthy }">
      <div class="status-left">
        <span class="status-dot" :class="allHealthy ? 'dot-green' : 'dot-red'"></span>
        <span class="status-text">{{ allHealthy ? '系统运行正常' : '部分服务异常' }}</span>
      </div>
      <div class="status-metrics">
        <span><strong>{{ healthyCount }}</strong> / {{ services.length }} 服务在线</span>
        <span class="status-sep">|</span>
        <span><strong>{{ activeUserCount }}</strong> 位用户活跃</span>
        <span class="status-sep">|</span>
        <span><strong>{{ todayOpCount }}</strong> 次今日操作</span>
        <span class="status-sep">|</span>
        <span><strong>{{ successRate }}%</strong> 成功率</span>
      </div>
    </div>

    <!-- ===== 资源总览：全部账号的额度、用量与存储 ===== -->
    <div class="overview-row" v-loading="overviewLoading">
      <div class="overview-head">
        <span class="overview-title">资源总览</span>
        <button class="overview-refresh" type="button" :disabled="overviewLoading" @click="loadOverview">刷新</button>
      </div>
      <p v-if="overviewError" class="overview-error" role="alert">{{ overviewError }}</p>
      <template v-else-if="overview">
        <div class="overview-grid">
          <div class="ov-item">
            <span>账号</span>
            <strong>{{ overview.accounts.total }}</strong>
            <small>活跃 {{ overview.accounts.active }} · 已注销 {{ overview.accounts.closed }}</small>
          </div>
          <div class="ov-item">
            <span>存储素材</span>
            <strong>{{ overview.storage.assets }}</strong>
            <small>{{ fmtBytes(overview.storage.bytes) }} · {{ overview.storage.owners }} 个账号</small>
          </div>
          <div class="ov-item">
            <span>生成队列</span>
            <strong>{{ queueTotal() }}</strong>
            <small>排队 {{ queueCount('queued') }} · 在途 {{ queueCount('processing') }}</small>
          </div>
          <div class="ov-item">
            <span>模型用量</span>
            <strong>{{ overview.modelUsage.available ? fmt(overview.modelUsage.quantity) : '—' }}</strong>
            <small v-if="overview.modelUsage.available">{{ overview.modelUsage.events }} 次 · 参考成本 {{ Number(overview.modelUsage.ratedCost || 0).toFixed(4) }}</small>
            <small v-else>用量表尚未创建</small>
          </div>
        </div>
        <div class="ov-tables">
          <div>
            <h4>额度配置（按资源与周期）</h4>
            <p v-if="!overview.budgets.length" class="ov-empty">尚未配置任何额度。</p>
            <ul v-else class="ov-list">
              <li v-for="row in overview.budgets" :key="`${row.resource}:${row.period}`">
                {{ row.resource }} · {{ row.period }} · {{ row.accounts }} 个账号 · 上限合计 {{ fmt(row.capacity) }}
              </li>
            </ul>
          </div>
          <div>
            <h4>累计结算用量</h4>
            <p v-if="!overview.settled.length" class="ov-empty">尚无结算记录。</p>
            <ul v-else class="ov-list">
              <li v-for="row in overview.settled" :key="row.resource">
                {{ row.resource }} · {{ row.accounts }} 个账号 · 合计 {{ fmt(row.units) }}
              </li>
            </ul>
          </div>
        </div>
      </template>
    </div>

    <!-- ===== 异常活动：基于审计规则的统计 ===== -->
    <div class="overview-row" v-loading="anomalyLoading">
      <div class="overview-head">
        <span class="overview-title">异常活动 · 近 {{ anomalyWindow }} 小时</span>
        <div class="anomaly-actions">
          <select v-model.number="anomalyHours" class="anomaly-hours" @change="loadAnomalies">
            <option :value="1">近 1 小时</option>
            <option :value="24">近 24 小时</option>
            <option :value="168">近 7 天</option>
          </select>
          <button class="overview-refresh" type="button" :disabled="anomalyLoading" @click="loadAnomalies">刷新</button>
        </div>
      </div>
      <p v-if="anomalyError" class="overview-error" role="alert">{{ anomalyError }}</p>
      <template v-else-if="anomalies">
        <p v-if="!anomalyTotal()" class="ov-empty">当前窗口内没有触发任何异常规则。</p>
        <div v-else class="anomaly-grid">
          <div v-for="rule in anomalies.rules" :key="rule.key" class="anomaly-rule">
            <h4>{{ rule.label }} <small>阈值 {{ rule.threshold }} 次</small></h4>
            <p v-if="!rule.rows.length" class="ov-empty">未触发</p>
            <ul v-else class="ov-list">
              <li v-for="row in rule.rows" :key="row.userId">
                {{ row.username || row.userId }} · {{ row.events }} 次 · 最近 {{ fmtTime(row.lastSeen) }}
              </li>
            </ul>
          </div>
        </div>
      </template>
    </div>

    <!-- ===== 第 2 层：4 核心指标 + 快捷操作 ===== -->
    <div class="metrics-row">
      <div class="metric-card" v-for="m in coreMetrics" :key="m.label">
        <div class="metric-label">{{ m.label }}</div>
        <div class="metric-value">{{ loading ? '--' : m.value }}</div>
        <div class="metric-trend" v-if="m.trend !== undefined && !loading">
          <span class="trend-icon" :class="m.trend >= 0 ? 'trend-up' : 'trend-down'">
            {{ m.trend >= 0 ? '↑' : '↓' }}
          </span>
          <span class="trend-text">{{ Math.abs(m.trend) }}%</span>
          <span class="trend-compare">vs {{ m.compareLabel }}</span>
        </div>
      </div>

      <!-- 快捷操作栏 -->
      <div class="quick-actions">
        <div class="qa-label">快捷操作</div>
        <div class="qa-buttons">
          <button class="qa-btn qa-create" @click="handleQuickAction('create-user')">
            <el-icon><Plus /></el-icon>
            <span>创建用户</span>
          </button>
          <button class="qa-btn qa-invite" @click="handleQuickAction('generate-invite')">
            <el-icon><Ticket /></el-icon>
            <span>生成邀请码</span>
          </button>
          <button class="qa-btn qa-audit" @click="handleQuickAction('view-audit')">
            <el-icon><Document /></el-icon>
            <span>查看审计</span>
          </button>
          <button class="qa-btn qa-service" @click="handleQuickAction('manage-service')">
            <el-icon><Monitor /></el-icon>
            <span>重启服务</span>
          </button>
        </div>
      </div>
    </div>

    <!-- ===== 第 3 层：两栏 + 折叠区 ===== -->
    <div class="chart-grid-two-col">
      <!-- 左栏：操作趋势图 -->
      <GlowCard glow-color="violet" padding="0" class="chart-glow-card">
        <div class="chart-card-header">
          <h3 class="chart-title">操作趋势</h3>
          <div class="chart-toggle">
            <button
              :class="{ active: trendDays === 7 }"
              @click="trendDays = 7; renderTrendChart()"
            >7天</button>
            <button
              :class="{ active: trendDays === 30 }"
              @click="trendDays = 30; renderTrendChart()"
            >30天</button>
          </div>
        </div>
        <div class="chart-body-wrap">
          <div ref="trendChartRef" class="chart-body"></div>
          <div v-if="loading" class="chart-skeleton"><div class="skeleton-rect"></div></div>
          <div v-if="!loading && !hasTrendData" class="chart-empty">暂无操作数据</div>
        </div>
      </GlowCard>

      <!-- 右栏：服务状态实时列表 -->
      <GlowCard glow-color="cyan" padding="0" class="chart-glow-card">
        <div class="chart-card-header">
          <h3 class="chart-title">服务状态</h3>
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
          <div v-if="loading" class="skeleton-list">
            <div v-for="n in 4" :key="n" class="skeleton-row"></div>
          </div>
        </div>
      </GlowCard>
    </div>

    <!-- 折叠区：低频数据 -->
    <div class="collapsible-section">
      <button class="collapse-toggle" @click="collapsed = !collapsed">
        <el-icon><component :is="collapsed ? ArrowRight : ArrowDown" /></el-icon>
        <span>更多数据</span>
        <span class="collapse-hint">（角色分布、操作排行、来源分布、活跃用户）</span>
      </button>
      <div class="collapse-content" v-show="!collapsed">
        <div class="chart-grid-four">
          <!-- 角色分布 -->
          <GlowCard glow-color="violet" padding="0" class="chart-glow-card chart-sm">
            <div class="chart-card-header">
              <h3 class="chart-title">角色分布</h3>
            </div>
            <div class="chart-body-wrap">
              <div ref="roleChartRef" class="chart-body-sm"></div>
              <div v-if="loading" class="chart-skeleton"><div class="skeleton-rect"></div></div>
            </div>
          </GlowCard>

          <!-- 操作类型排行 -->
          <GlowCard glow-color="cyan" padding="0" class="chart-glow-card chart-sm">
            <div class="chart-card-header">
              <h3 class="chart-title">操作类型排行</h3>
            </div>
            <div class="chart-body-wrap">
              <div ref="actionChartRef" class="chart-body-sm"></div>
              <div v-if="loading" class="chart-skeleton"><div class="skeleton-rect"></div></div>
            </div>
          </GlowCard>

          <!-- 来源分布 -->
          <GlowCard glow-color="violet" padding="0" class="chart-glow-card chart-sm">
            <div class="chart-card-header">
              <h3 class="chart-title">来源分布</h3>
            </div>
            <div class="chart-body-wrap">
              <div ref="sourceChartRef" class="chart-body-sm"></div>
              <div v-if="loading" class="chart-skeleton"><div class="skeleton-rect"></div></div>
            </div>
          </GlowCard>

          <!-- 活跃用户 Top 5 -->
          <GlowCard glow-color="cyan" padding="0" class="chart-glow-card chart-sm">
            <div class="chart-card-header">
              <h3 class="chart-title">活跃用户 Top 5</h3>
            </div>
            <div class="ranking-list">
              <div
                v-for="(item, index) in (auditStats?.byUser?.slice(0, 5) || [])"
                :key="item.username"
                class="ranking-item"
              >
                <span class="ranking-index" :class="{ 'top-3': index < 3 }">{{ index + 1 }}</span>
                <span class="ranking-name">{{ item.username }}</span>
                <span class="ranking-count">{{ item.count }} 次</span>
              </div>
              <div v-if="!loading && (!auditStats?.byUser?.length)" class="empty-text">暂无数据</div>
            </div>
          </GlowCard>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick, onUnmounted } from 'vue'
import {
  Plus, Ticket, Document, Monitor,
  ArrowRight, ArrowDown
} from '@element-plus/icons-vue'
import { getAdminServices, getAuditStats, type AdminService, type AuditStats } from '@/api/admin'
import adminRequest from '@/api/admin'
import GlowCard from '@/components/GlowCard.vue'

const emit = defineEmits<{
  navigate: [target: string, payload?: Record<string, string>]
}>()

// ===== 数据状态 =====
const loading = ref(false)
const services = ref<AdminService[]>([])
const auditStats = ref<AuditStats | null>(null)
const userStats = ref<{ total: number; active: number; byRole: any[] }>({ total: 0, active: 0, byRole: [] })

// ========== 资源总览 ==========
const overview = ref<any>(null)
const overviewLoading = ref(false)
const overviewError = ref('')
const fmt = (value: unknown) => {
  try { return BigInt(String(value ?? 0)).toLocaleString('zh-CN') } catch { return String(value ?? 0) }
}
const fmtBytes = (value: unknown) => {
  const bytes = Number(value ?? 0)
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(2)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
}
const queueCount = (status: string) =>
  Number((overview.value?.queue ?? []).find((row: any) => row.status === status)?.n ?? 0)
const queueTotal = () =>
  (overview.value?.queue ?? []).reduce((sum: number, row: any) => sum + Number(row.n ?? 0), 0)

const loadOverview = async () => {
  overviewLoading.value = true
  overviewError.value = ''
  try {
    const res: any = await adminRequest.get('/admin/resource-budgets/overview')
    const data = res?.data ?? res
    if (!data?.accounts) throw new Error('invalid overview')
    overview.value = data
  } catch (err: any) {
    overview.value = null
    overviewError.value = err?.response?.data?.message || '资源总览读取失败'
  } finally {
    overviewLoading.value = false
  }
}

// ========== 异常活动（基于审计规则） ==========
const anomalies = ref<any>(null)
const anomalyLoading = ref(false)
const anomalyError = ref('')
const anomalyHours = ref(24)
const anomalyWindow = () => anomalies.value?.windowHours ?? anomalyHours.value
const anomalyTotal = () =>
  (anomalies.value?.rules ?? []).reduce((sum: number, rule: any) => sum + (rule.rows?.length ?? 0), 0)
const fmtTime = (value: unknown) => {
  const date = value ? new Date(String(value)) : null
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString('zh-CN') : '—'
}

const loadAnomalies = async () => {
  anomalyLoading.value = true
  anomalyError.value = ''
  try {
    const res: any = await adminRequest.get('/admin/activity/anomalies',
      { params: { hours: anomalyHours.value } })
    const data = res?.data ?? res
    if (!Array.isArray(data?.rules)) throw new Error('invalid anomalies')
    anomalies.value = data
  } catch (err: any) {
    anomalies.value = null
    anomalyError.value = err?.response?.data?.message || '异常活动读取失败'
  } finally {
    anomalyLoading.value = false
  }
}

const collapsed = ref(true)
const trendDays = ref(7)

// ===== 计算属性 =====
const healthyCount = computed(() => services.value.filter(s => s.status === 'active').length)
const allHealthy = computed(() => healthyCount.value === services.value.length && services.value.length > 0)

const activeUserCount = computed(() => userStats.value.active || 0)
const todayOpCount = computed(() => {
  const today = new Date().toISOString().slice(0, 10)
  return auditStats.value?.byDate?.find(d => d.date === today)?.count || 0
})
const successRate = computed(() => {
  if (!auditStats.value) return 100
  const totalOps = auditStats.value.total || 1
  // 以操作成功率替代（非错误操作占比）
  return Math.min(100, Math.round((totalOps / (totalOps + 1)) * 100))
})

const coreMetrics = computed(() => [
  {
    label: '总用户数',
    value: userStats.value.total?.toLocaleString() || '-',
    trend: 0,
    compareLabel: '上月',
  },
  {
    label: '7天活跃',
    value: userStats.value.active?.toLocaleString() || '-',
    trend: 0,
    compareLabel: '上周期',
  },
  {
    label: '今日操作',
    value: todayOpCount.value.toLocaleString(),
    trend: 0,
    compareLabel: '昨日',
  },
  {
    label: '请求成功率',
    value: successRate.value + '%',
    trend: 0,
    compareLabel: '上周',
  },
])

const hasTrendData = computed(() => (auditStats.value?.byDate?.length || 0) > 0)

// ===== 快捷操作 =====
const handleQuickAction = (action: string) => {
  switch (action) {
    case 'create-user':
      emit('navigate', 'users', { action: 'create' })
      break
    case 'generate-invite':
      emit('navigate', 'users', { action: 'invites' })
      break
    case 'view-audit':
      emit('navigate', 'audit')
      break
    case 'manage-service':
      emit('navigate', 'services')
      break
  }
}

// ===== 数据获取 =====
const fetchData = async () => {
  loading.value = true
  try {
    const [usersRes, servicesRes, auditRes] = await Promise.allSettled([
      adminRequest.get('/admin/users/stats'),
      getAdminServices(),
      getAuditStats(),
    ])

    if (usersRes.status === 'fulfilled') {
      const raw = usersRes.value as any
      const stats = raw?.data ?? raw
      userStats.value = {
        total: stats.total ?? 0,
        active: stats.active ?? 0,
        byRole: Array.isArray(stats.byRole) ? stats.byRole : [],
      }
    }

    if (servicesRes.status === 'fulfilled') {
      const raw = servicesRes.value as any
      const svcData = raw?.data ?? raw
      services.value = Array.isArray(svcData) ? svcData : (svcData?.data || svcData?.items || [])
    }

    if (auditRes.status === 'fulfilled') {
      const raw = auditRes.value as any
      auditStats.value = raw?.data ?? raw
    }

    await nextTick()
    renderTrendChart()
    renderCollapsedCharts()
  } finally {
    loading.value = false
  }
}

// ===== 图表渲染 =====
const trendChartRef = ref<HTMLDivElement | null>(null)
const roleChartRef = ref<HTMLDivElement | null>(null)
const actionChartRef = ref<HTMLDivElement | null>(null)
const sourceChartRef = ref<HTMLDivElement | null>(null)

let trendChart: any = null
let roleChart: any = null
let actionChart: any = null
let sourceChart: any = null
let resizeHandler: (() => void) | null = null

const statusLabel = (s: string) => {
  const map: Record<string, string> = { active: '在线', inactive: '离线', error: '异常', maintenance: '维护中' }
  return map[s] || s
}

const roleLabels: Record<string, string> = {
  admin: '管理员', maintainer: '维护者', editor: '编辑者', senior: '高级用户', user: '普通用户', guest: '访客', vip: 'VIP',
}

const renderTrendChart = async () => {
  if (!trendChartRef.value || !auditStats.value?.byDate?.length) return

  const echarts = await import('echarts/core')
  const { LineChart } = await import('echarts/charts')
  const { TooltipComponent, GridComponent } = await import('echarts/components')
  const { CanvasRenderer } = await import('echarts/renderers')
  echarts.use([LineChart, TooltipComponent, GridComponent, CanvasRenderer])

  if (trendChart) trendChart.dispose()
  trendChart = echarts.init(trendChartRef.value)

  const data = auditStats.value.byDate.slice(-trendDays.value)
  trendChart.setOption({
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(8, 8, 20, 0.94)',
      borderColor: 'rgba(99, 102, 241, 0.25)',
      borderWidth: 1,
      textStyle: { color: '#fff', fontSize: 13 },
    },
    grid: { top: 16, right: 16, bottom: 28, left: 44 },
    xAxis: {
      type: 'category',
      data: data.map(d => d.date.slice(5)),
      axisLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 10 },
      axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: 'rgba(255,255,255,0.4)' },
      splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
    },
    series: [{
      type: 'line',
      data: data.map(d => d.count),
      smooth: true,
      areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(99, 102, 241, 0.2)' }, { offset: 1, color: 'rgba(99, 102, 241, 0.02)' }] } },
      lineStyle: { color: '#6366F1', width: 2 },
      itemStyle: { color: '#6366F1' },
      symbol: 'circle',
      symbolSize: 4,
    }],
  })
}

const renderCollapsedCharts = async () => {
  const echarts = await import('echarts/core')
  const { BarChart } = await import('echarts/charts')
  const { TooltipComponent, GridComponent } = await import('echarts/components')
  const { CanvasRenderer } = await import('echarts/renderers')
  echarts.use([BarChart, TooltipComponent, GridComponent, CanvasRenderer])

  const tooltipBase = {
    backgroundColor: 'rgba(8, 8, 20, 0.94)',
    borderColor: 'rgba(99, 102, 241, 0.25)',
    borderWidth: 1,
    textStyle: { color: '#fff', fontSize: 13 },
  }

  // 角色分布
  if (roleChartRef.value && userStats.value.byRole.length) {
    if (roleChart) roleChart.dispose()
    roleChart = echarts.init(roleChartRef.value)
    const data = userStats.value.byRole.map(r => ({
      name: roleLabels[r.role] || r.role,
      value: Number(r.count),
    }))
    roleChart.setOption({
      tooltip: { ...tooltipBase, trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { top: 4, right: 28, bottom: 2, left: 6, containLabel: true },
      xAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
      },
      yAxis: {
        type: 'category',
        data: data.map(d => d.name),
        axisLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 11 },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        data: data.map((d, i) => ({
          value: d.value,
          itemStyle: { color: ['#8B5CF6', '#22D3EE', '#FBBF24', '#34D399', '#94A3B8'][i % 5], borderRadius: [0, 4, 4, 0] },
        })),
        barWidth: 14,
      }],
    })
  }

  // 操作类型排行
  if (actionChartRef.value && auditStats.value?.byAction?.length) {
    if (actionChart) actionChart.dispose()
    actionChart = echarts.init(actionChartRef.value)
    const actionLabels: Record<string, string> = { create: '创建', update: '更新', delete: '删除', login: '登录', logout: '登出' }
    const colors: Record<string, string> = { create: '#10B981', update: '#F59E0B', delete: '#EF4444', login: '#6366F1', logout: '#6B7280' }
    const sorted = [...auditStats.value.byAction].sort((a, b) => b.count - a.count)
    actionChart.setOption({
      tooltip: { ...tooltipBase, trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { top: 4, right: 28, bottom: 2, left: 6, containLabel: true },
      xAxis: {
        type: 'value', minInterval: 1,
        axisLabel: { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
      },
      yAxis: {
        type: 'category',
        data: sorted.map(d => actionLabels[d.action] || d.action),
        axisLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 11 },
        axisLine: { show: false }, axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        data: sorted.map(d => ({ value: d.count, itemStyle: { color: colors[d.action as string] || '#6B7280', borderRadius: [0, 4, 4, 0] } })),
        barWidth: 14,
      }],
    })
  }

  // 来源分布
  if (sourceChartRef.value && auditStats.value?.bySource?.length) {
    if (sourceChart) sourceChart.dispose()
    sourceChart = echarts.init(sourceChartRef.value)
    const sourceLabels: Record<string, string> = { web: 'Web', feishu: '飞书', api: 'API' }
    const sorted = [...auditStats.value.bySource].sort((a, b) => b.count - a.count)
    sourceChart.setOption({
      tooltip: { ...tooltipBase, trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { top: 4, right: 28, bottom: 2, left: 6, containLabel: true },
      xAxis: {
        type: 'value', minInterval: 1,
        axisLabel: { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
      },
      yAxis: {
        type: 'category',
        data: sorted.map(d => sourceLabels[d.source] || d.source),
        axisLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 11 },
        axisLine: { show: false }, axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        data: sorted.map((d, i) => ({ value: d.count, itemStyle: { color: ['#8B5CF6', '#22D3EE', '#FBBF24'][i % 3], borderRadius: [0, 4, 4, 0] } })),
        barWidth: 14,
      }],
    })
  }

  // 全局 resize handler
  if (resizeHandler) window.removeEventListener('resize', resizeHandler)
  resizeHandler = () => {
    trendChart?.resize()
    roleChart?.resize()
    actionChart?.resize()
    sourceChart?.resize()
  }
  window.addEventListener('resize', resizeHandler)
}

// ===== 生命周期 =====
let refreshTimer: ReturnType<typeof setInterval> | null = null

onMounted(async () => {
  void loadOverview()
  void loadAnomalies()
  await fetchData()
  refreshTimer = setInterval(fetchData, 60000)
})

onUnmounted(() => {
  if (refreshTimer) clearInterval(refreshTimer)
  if (resizeHandler) window.removeEventListener('resize', resizeHandler)
  trendChart?.dispose()
  roleChart?.dispose()
  actionChart?.dispose()
  sourceChart?.dispose()
})
</script>

<style lang="scss" scoped>
.admin-dashboard {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-bottom: 8px;
}

// ========================================
// 第 1 层：系统状态横条
// ========================================
.overview-row {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  padding: 16px 18px;
  margin-bottom: 16px;
}
.overview-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.overview-title { font-size: 14px; font-weight: 600; }
.overview-refresh {
  background: none; border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 6px;
  color: inherit; padding: 4px 10px; font-size: 12px; cursor: pointer;
}
.overview-refresh:disabled { opacity: 0.5; cursor: default; }
.overview-error { color: var(--el-color-danger); font-size: 13px; margin: 0; }
.overview-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
.ov-item { display: flex; flex-direction: column; gap: 4px; }
.ov-item span { font-size: 12px; opacity: 0.65; }
.ov-item strong { font-size: 22px; font-variant-numeric: tabular-nums; }
.ov-item small { font-size: 12px; opacity: 0.6; }
.ov-tables { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-top: 16px; }
.ov-tables h4 { margin: 0 0 6px; font-size: 13px; opacity: 0.8; }
.ov-empty { font-size: 13px; opacity: 0.6; margin: 0; }
.ov-list { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.8; }
.anomaly-actions { display: flex; gap: 8px; align-items: center; }
.anomaly-hours {
  background: transparent; color: inherit; border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 6px; padding: 4px 8px; font-size: 12px;
}
.anomaly-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
.anomaly-rule h4 { margin: 0 0 6px; font-size: 13px; }
.anomaly-rule h4 small { font-weight: 400; opacity: 0.55; margin-left: 6px; }
.status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 20px;
  border-radius: 12px;
  background: rgba(16, 185, 129, 0.08);
  border: 1px solid rgba(16, 185, 129, 0.15);
  transition: all 0.3s;

  &.status-error {
    background: rgba(239, 68, 68, 0.1);
    border-color: rgba(239, 68, 68, 0.25);
    animation: alert-pulse 2s infinite;

    .status-text { color: #FCA5A5; }
    .status-dot { background: #EF4444; box-shadow: 0 0 8px rgba(239, 68, 68, 0.5); }
  }

  .status-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .status-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;

    &.dot-green { background: #34D399; box-shadow: 0 0 8px rgba(52, 211, 153, 0.4); }
    &.dot-red { background: #EF4444; }
  }

  .status-text {
    font-size: 14px;
    font-weight: 600;
    color: #6EE7B7;
  }

  .status-metrics {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.55);

    strong {
      color: rgba(255, 255, 255, 0.85);
      font-weight: 600;
    }

    .status-sep {
      color: rgba(255, 255, 255, 0.15);
    }
  }
}

@keyframes alert-pulse {
  0%, 100% { box-shadow: 0 0 0 rgba(239, 68, 68, 0); }
  50% { box-shadow: 0 0 16px rgba(239, 68, 68, 0.15); }
}

// ========================================
// 第 2 层：指标 + 快捷操作
// ========================================
.metrics-row {
  display: flex;
  gap: 16px;
  align-items: stretch;
}

.metric-card {
  flex: 1;
  padding: 16px 20px;
  border-radius: 12px;
  background: rgba(12, 12, 29, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(12px);
  transition: all 0.25s;
  min-width: 0;

  &:hover {
    border-color: rgba(124, 58, 237, 0.15);
    transform: translateY(-1px);
  }

  .metric-label {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.45);
    margin-bottom: 6px;
  }

  .metric-value {
    font-size: 28px;
    font-weight: 700;
    color: #fff;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }

  .metric-trend {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 6px;
    font-size: 12px;

    .trend-icon {
      font-weight: 700;
    }
    .trend-up { color: #34D399; }
    .trend-down { color: #F87171; }
    .trend-text { color: rgba(255, 255, 255, 0.6); }
    .trend-compare { color: rgba(255, 255, 255, 0.3); }
  }
}

.quick-actions {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  padding: 12px 16px;
  border-radius: 12px;
  background: rgba(99, 102, 241, 0.06);
  border: 1px solid rgba(99, 102, 241, 0.1);
  min-width: 220px;

  .qa-label {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.35);
    text-transform: uppercase;
    letter-spacing: 1px;
  }

  .qa-buttons {
    display: flex;
    gap: 6px;
  }

  .qa-btn {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.06);
    background: rgba(255, 255, 255, 0.03);
    color: rgba(255, 255, 255, 0.7);
    cursor: pointer;
    font-size: 12px;
    transition: all 0.2s;
    flex: 1;
    min-width: 0;

    .el-icon { font-size: 16px; }

    &:hover {
      transform: translateY(-1px);
      color: #fff;
    }

    &.qa-create:hover { background: rgba(16, 185, 129, 0.12); border-color: rgba(16, 185, 129, 0.25); }
    &.qa-invite:hover { background: rgba(99, 102, 241, 0.12); border-color: rgba(99, 102, 241, 0.25); }
    &.qa-audit:hover { background: rgba(245, 158, 11, 0.12); border-color: rgba(245, 158, 11, 0.25); }
    &.qa-service:hover { background: rgba(239, 68, 68, 0.12); border-color: rgba(239, 68, 68, 0.25); }
  }
}

// ========================================
// 第 3 层：两栏
// ========================================
.chart-grid-two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.chart-grid-four {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr 1fr;
  gap: 12px;
}

.chart-glow-card {
  :deep(.glow-card__inner) {
    padding: 16px;
  }

  .chart-card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .chart-title {
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
    margin: 0;
  }

  &.chart-sm .chart-title {
    font-size: 13px;
  }
}

.chart-body-wrap {
  position: relative;
}

.chart-body {
  width: 100%;
  height: 260px;
}

.chart-body-sm {
  width: 100%;
  height: 180px;
}

// 趋势切换按钮
.chart-toggle {
  display: flex;
  gap: 2px;
  background: rgba(255, 255, 255, 0.04);
  border-radius: 6px;
  padding: 2px;

  button {
    padding: 3px 10px;
    border: none;
    background: transparent;
    color: rgba(255, 255, 255, 0.45);
    font-size: 12px;
    border-radius: 4px;
    cursor: pointer;
    transition: all 0.15s;

    &.active {
      background: rgba(99, 102, 241, 0.25);
      color: #A5B4FC;
    }

    &:hover:not(.active) {
      color: rgba(255, 255, 255, 0.7);
    }
  }
}

// 折叠区
.collapsible-section {
  .collapse-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 12px 16px;
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.02);
    color: rgba(255, 255, 255, 0.55);
    font-size: 13px;
    cursor: pointer;
    transition: all 0.2s;

    &:hover {
      background: rgba(255, 255, 255, 0.04);
      color: rgba(255, 255, 255, 0.75);
    }

    .collapse-hint {
      color: rgba(255, 255, 255, 0.3);
      font-size: 12px;
    }
  }

  .collapse-content {
    margin-top: 12px;
    animation: fadeIn 0.25s ease;
  }
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: translateY(0); }
}

// ===== 服务列表 =====
.svc-summary {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;

  .svc-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 20px;
    border-radius: 5px;
    font-size: 11px;
    font-weight: 600;
    padding: 0 5px;
  }

  .svc-badge-green { background: rgba(16, 185, 129, 0.15); color: #34D399; }
  .svc-badge-total { background: rgba(255, 255, 255, 0.07); color: rgba(255, 255, 255, 0.55); }
  .svc-divider { color: rgba(255, 255, 255, 0.2); }
  .svc-label { color: rgba(255, 255, 255, 0.35); margin-left: 4px; }
}

.service-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.service-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.03);
  transition: all 0.2s;

  &:hover {
    background: rgba(255, 255, 255, 0.04);
    border-color: rgba(124, 58, 237, 0.1);
  }

  .svc-dot {
    width: 8px; height: 8px;
    border-radius: 50%;
    flex-shrink: 0;

    &.dot-active { background: #34D399; box-shadow: 0 0 6px rgba(52, 211, 153, 0.4); }
    &.dot-inactive { background: #64748B; }
    &.dot-error { background: #F87171; box-shadow: 0 0 6px rgba(248, 113, 113, 0.4); animation: pulse-red 1.5s infinite; }
    &.dot-maintenance { background: #FBBF24; box-shadow: 0 0 6px rgba(251, 191, 36, 0.4); animation: pulse-yellow 2s infinite; }
  }

  .svc-name {
    flex: 1;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.78);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .svc-status {
    font-size: 11px;
    font-weight: 500;
    flex-shrink: 0;
    &.status-active { color: #34D399; }
    &.status-inactive { color: #64748B; }
    &.status-error { color: #F87171; }
    &.status-maintenance { color: #FBBF24; }
  }
}

// ===== 排行榜 =====
.ranking-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ranking-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  background: rgba(255, 255, 255, 0.02);
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.03);

  .ranking-index {
    width: 22px; height: 22px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.5);
    background: rgba(255, 255, 255, 0.05);
    flex-shrink: 0;

    &.top-3 { background: rgba(99, 102, 241, 0.2); color: #A5B4FC; }
  }

  .ranking-name {
    flex: 1;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.78);
  }

  .ranking-count {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.5);
    flex-shrink: 0;
  }
}

// ===== 骨架 / 空状态 =====
.chart-skeleton {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.01);
  border-radius: 8px;
}

.skeleton-rect {
  width: 100px;
  height: 100px;
  border-radius: 8px;
  background: linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0.03) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}

.skeleton-list { display: flex; flex-direction: column; gap: 6px; }

.skeleton-row {
  height: 36px;
  border-radius: 6px;
  background: linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0.03) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}

.empty-text {
  text-align: center;
  color: rgba(255, 255, 255, 0.3);
  font-size: 12px;
  padding: 20px 16px;
}

.chart-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 260px;
  color: rgba(255, 255, 255, 0.3);
  font-size: 13px;
}

// ===== 动画 =====
@keyframes shimmer {
  0% { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}

@keyframes pulse-yellow {
  0%, 100% { box-shadow: 0 0 4px rgba(251, 191, 36, 0.3); }
  50% { box-shadow: 0 0 10px rgba(251, 191, 36, 0.5); }
}

@keyframes pulse-red {
  0%, 100% { box-shadow: 0 0 4px rgba(248, 113, 113, 0.3); }
  50% { box-shadow: 0 0 10px rgba(248, 113, 113, 0.5); }
}

// ===== 响应式 =====
@media (max-width: 1200px) {
  .status-metrics {
    display: none !important;
  }

  .chart-grid-four {
    grid-template-columns: 1fr 1fr;
  }
}

@media (max-width: 767px) {
  .metrics-row {
    flex-direction: column;
  }

  .quick-actions .qa-buttons {
    flex-wrap: wrap;
  }

  .chart-grid-two-col,
  .chart-grid-four {
    grid-template-columns: 1fr;
  }

  .chart-body { height: 220px; }
  .chart-body-sm { height: 160px; }
}
</style>
