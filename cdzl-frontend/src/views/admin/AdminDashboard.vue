<!--
  管理后台仪表盘 v2
  布局：页面头 + KPI 卡片 + 用户角色分布 + 服务健康 + 最近操作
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
        <div class="kpi-icon" :style="{ background: kpi.bgColor }">
          <el-icon :size="22" :color="kpi.iconColor"><component :is="kpi.icon" /></el-icon>
        </div>
        <div class="kpi-info">
          <div class="kpi-value-row">
            <span class="kpi-value">{{ loading ? '--' : kpi.value }}</span>
          </div>
          <span class="kpi-label">{{ kpi.label }}</span>
        </div>
      </div>
    </div>

    <!-- 图表区 -->
    <div class="chart-grid">
      <!-- 左：用户角色分布 -->
      <div class="chart-card animate-in" style="animation-delay: 320ms">
        <div class="chart-card-header">
          <h3 class="chart-title">用户角色分布</h3>
        </div>
        <div class="chart-body-wrap">
          <div ref="rolePieRef" class="chart-body"></div>
          <div v-if="loading" class="chart-skeleton">
            <div class="skeleton-circle"></div>
          </div>
        </div>
      </div>

      <!-- 右：服务健康状态 -->
      <div class="chart-card animate-in" style="animation-delay: 400ms">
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
      </div>
    </div>

    <!-- 最近操作 -->
    <div class="chart-card animate-in full-width" style="animation-delay: 480ms">
      <div class="chart-card-header">
        <h3 class="chart-title">最近操作</h3>
        <el-button link type="primary" size="small" @click="$router.push('/admin/audit')">
          查看全部
        </el-button>
      </div>
      <div class="audit-list" v-if="recentAudits.length > 0">
        <div v-for="log in recentAudits" :key="log.id" class="audit-row">
          <div class="audit-avatar">
            {{ log.user?.nickname?.[0] || log.user?.username?.[0] || '?' }}
          </div>
          <div class="audit-info">
            <span class="audit-action">{{ log.user?.nickname || log.user?.username || '未知' }}</span>
            <span class="audit-detail">{{ auditActionLabel(log.action) }} {{ log.resource }}</span>
          </div>
          <span class="audit-time">{{ formatTime(log.createdAt) }}</span>
        </div>
      </div>
      <div v-else-if="loading" class="skeleton-list">
        <div v-for="n in 3" :key="n" class="skeleton-row audit-skeleton"></div>
      </div>
      <div v-else class="empty-text">暂无操作记录</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, nextTick, onUnmounted } from 'vue'
import { Refresh, User, UserFilled, Monitor, CircleCheck } from '@element-plus/icons-vue'
import { getAdminServices, getAuditLogs, type AdminService, type AuditLog } from '@/api/admin'
import adminRequest from '@/api/admin'

const loading = ref(false)
const lastUpdated = ref<Date | null>(null)
let refreshTimer: ReturnType<typeof setInterval> | null = null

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
  { label: '总用户', icon: User, value: '-', bgColor: 'rgba(99,102,241,0.12)', iconColor: '#818CF8' },
  { label: '近7天活跃', icon: CircleCheck, value: '-', bgColor: 'rgba(16,185,129,0.12)', iconColor: '#34D399' },
  { label: '服务数', icon: Monitor, value: '-', bgColor: 'rgba(245,158,11,0.12)', iconColor: '#FBBF24' },
  { label: '健康服务', icon: UserFilled, value: '-', bgColor: 'rgba(236,72,153,0.12)', iconColor: '#F472B6' },
])

// 角色饼图
const rolePieRef = ref<HTMLDivElement | null>(null)
const roleData = ref<{ name: string; value: number }[]>([])

// 服务列表
const services = ref<AdminService[]>([])
const healthyCount = ref(0)

// 最近操作
const recentAudits = ref<AuditLog[]>([])

const statusLabel = (s: string) => {
  const map: Record<string, string> = { healthy: '正常', warning: '告警', error: '异常', unknown: '未知' }
  return map[s] || s
}

const auditActionLabel = (action: string) => {
  const map: Record<string, string> = {
    create: '创建', update: '更新', delete: '删除', login: '登录',
    logout: '登出', grant: '授权', revoke: '撤销',
  }
  return map[action] || action
}

const formatTime = (ts: string) => {
  const d = new Date(ts)
  const now = Date.now()
  const diff = now - d.getTime()
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const roleLabels: Record<string, string> = {
  admin: '管理员', maintainer: '维护者', senior: '高级用户', user: '普通用户', guest: '访客',
}

const fetchData = async () => {
  loading.value = true
  try {
    const [usersRes, servicesRes, auditRes] = await Promise.allSettled([
      adminRequest.get('/admin/users/stats'),
      getAdminServices(),
      getAuditLogs({ page: 1, limit: 5 }),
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
      healthyCount.value = services.value.filter(s => s.status === 'healthy').length
      kpiCards.value[3].value = String(healthyCount.value)
    }

    // 最近操作
    if (auditRes.status === 'fulfilled') {
      const raw = auditRes.value as any
      const auditData = raw?.data ?? raw
      recentAudits.value = Array.isArray(auditData?.data) ? auditData.data : (Array.isArray(auditData) ? auditData : [])
    }

    lastUpdated.value = new Date()
    updateLastUpdatedText()

    await nextTick()
    renderRolePie()
  } finally {
    loading.value = false
  }
}

let resizeHandler: (() => void) | null = null
let chartInstance: any = null

const renderRolePie = async () => {
  if (!rolePieRef.value || roleData.value.length === 0) return
  const echarts = await import('echarts/core')
  const { PieChart } = await import('echarts/charts')
  const { TooltipComponent, LegendComponent } = await import('echarts/components')
  const { CanvasRenderer } = await import('echarts/renderers')

  echarts.use([PieChart, TooltipComponent, LegendComponent, CanvasRenderer])

  if (chartInstance) {
    chartInstance.dispose()
  }
  chartInstance = echarts.init(rolePieRef.value)

  const total = roleData.value.reduce((sum, d) => sum + d.value, 0)

  chartInstance.setOption({
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(10, 10, 26, 0.92)',
      borderColor: 'rgba(99, 102, 241, 0.3)',
      borderWidth: 1,
      textStyle: { color: '#fff', fontSize: 13 },
      formatter: '{b}: {c} ({d}%)',
    },
    legend: {
      bottom: 8,
      textStyle: { color: 'rgba(255,255,255,0.55)', fontSize: 12 },
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 16,
    },
    color: ['#818CF8', '#F472B6', '#FBBF24', '#34D399', '#94A3B8'],
    series: [{
      type: 'pie',
      radius: ['42%', '68%'],
      center: ['50%', '44%'],
      avoidLabelOverlap: true,
      itemStyle: {
        borderRadius: 6,
        borderColor: 'rgba(10,10,26,0.6)',
        borderWidth: 2,
      },
      label: {
        show: true,
        color: 'rgba(255,255,255,0.7)',
        fontSize: 12,
        formatter: '{b}\n{d}%',
      },
      emphasis: {
        scaleSize: 6,
        itemStyle: {
          shadowBlur: 16,
          shadowColor: 'rgba(99,102,241,0.3)',
        },
      },
      data: roleData.value,
      animationType: 'scale',
      animationDuration: 600,
      animationEasing: 'cubicOut',
    }],
    graphic: [{
      type: 'text',
      left: 'center',
      top: '38%',
      style: {
        text: String(total),
        textAlign: 'center',
        fill: '#fff',
        fontSize: 22,
        fontWeight: 700,
      },
    }, {
      type: 'text',
      left: 'center',
      top: '48%',
      style: {
        text: '总用户',
        textAlign: 'center',
        fill: 'rgba(255,255,255,0.4)',
        fontSize: 12,
      },
    }],
  })

  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler)
  }
  resizeHandler = () => chartInstance?.resize()
  window.addEventListener('resize', resizeHandler)
}

onMounted(async () => {
  await fetchData()
  // 60秒自动刷新
  refreshTimer = setInterval(() => {
    fetchData()
    updateLastUpdatedText()
  }, 60000)
  // 更新时间文本
  setInterval(updateLastUpdatedText, 10000)
})

onUnmounted(() => {
  if (refreshTimer) clearInterval(refreshTimer)
  if (resizeHandler) window.removeEventListener('resize', resizeHandler)
  if (chartInstance) chartInstance.dispose()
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

.kpi-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 20px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  animation: slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;
  cursor: default;

  &:hover {
    border-color: rgba(99, 102, 241, 0.25);
    background: rgba(255, 255, 255, 0.06);
    transform: translateY(-2px);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.15);
  }

  &.kpi-loading .kpi-value {
    opacity: 0.3;
  }

  .kpi-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: transform 0.3s;
  }

  &:hover .kpi-icon {
    transform: scale(1.08);
  }

  .kpi-info {
    display: flex;
    flex-direction: column;
    min-width: 0;

    .kpi-value-row {
      display: flex;
      align-items: baseline;
      gap: 6px;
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
      margin-top: 2px;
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

.chart-card {
  background: rgba(255, 255, 255, 0.04);
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  padding: 20px;
  animation: slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;
  transition: border-color 0.3s;

  &:hover {
    border-color: rgba(99, 102, 241, 0.2);
  }

  &.full-width {
    grid-column: 1 / -1;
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
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.04);
  transition: all 0.2s;
  cursor: default;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(99, 102, 241, 0.15);
  }

  .svc-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;

    &.dot-healthy {
      background: #34D399;
      box-shadow: 0 0 8px rgba(52, 211, 153, 0.4);
    }
    &.dot-warning {
      background: #FBBF24;
      box-shadow: 0 0 8px rgba(251, 191, 36, 0.4);
      animation: pulse-yellow 2s infinite;
    }
    &.dot-error {
      background: #F87171;
      box-shadow: 0 0 8px rgba(248, 113, 113, 0.4);
      animation: pulse-red 1.5s infinite;
    }
    &.dot-unknown {
      background: #64748B;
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

    &.status-healthy { color: #34D399; }
    &.status-warning { color: #FBBF24; }
    &.status-error { color: #F87171; }
    &.status-unknown { color: #64748B; }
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
    background: linear-gradient(135deg, rgba(99, 102, 241, 0.2), rgba(168, 85, 247, 0.2));
    color: #A5B4FC;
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
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 767px) {
  .kpi-row {
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
  }

  .kpi-card {
    padding: 16px;
    gap: 12px;

    .kpi-icon {
      width: 40px;
      height: 40px;
    }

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
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;

    .kpi-icon {
      width: 36px;
      height: 36px;
    }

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
