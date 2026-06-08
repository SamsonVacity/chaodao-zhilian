<!--
  管理后台仪表盘
  四象限布局：KPI 卡片 + 用户趋势 + 服务健康 + 审计日志
-->
<template>
  <div class="admin-dashboard">
    <!-- 顶栏 KPI 卡片 -->
    <div class="kpi-row">
      <div class="kpi-card" v-for="kpi in kpiCards" :key="kpi.label">
        <div class="kpi-icon" :style="{ background: kpi.bgColor }">{{ kpi.icon }}</div>
        <div class="kpi-info">
          <span class="kpi-value">{{ kpi.value }}</span>
          <span class="kpi-label">{{ kpi.label }}</span>
        </div>
      </div>
    </div>

    <!-- 图表区 -->
    <div class="chart-grid">
      <!-- 左：用户角色分布饼图 -->
      <div class="chart-card">
        <h3 class="chart-title">用户角色分布</h3>
        <div ref="rolePieRef" class="chart-body"></div>
      </div>

      <!-- 右：服务健康状态 -->
      <div class="chart-card">
        <h3 class="chart-title">服务健康状态</h3>
        <div class="service-list">
          <div v-for="svc in services" :key="svc.id" class="service-row">
            <span class="svc-dot" :class="svc.status === 'healthy' ? 'dot-green' : svc.status === 'warning' ? 'dot-yellow' : 'dot-red'"></span>
            <span class="svc-name">{{ svc.displayName || svc.name }}</span>
            <span class="svc-status" :class="'status-' + svc.status">{{ svc.status }}</span>
          </div>
          <div v-if="services.length === 0" class="empty-text">暂无服务数据</div>
        </div>
      </div>

      <!-- 底部：最近审计日志 -->
      <div class="chart-card full-width">
        <h3 class="chart-title">最近操作日志</h3>
        <el-table :data="auditLogs" stripe size="small" class="audit-table" empty-text="暂无日志">
          <el-table-column label="用户" width="120">
            <template #default="{ row }">{{ row.user?.nickname || row.user?.username || '-' }}</template>
          </el-table-column>
          <el-table-column prop="action" label="操作" width="100" />
          <el-table-column prop="resource" label="资源" width="120" />
          <el-table-column label="详情" min-width="200">
            <template #default="{ row }">
              <span class="detail-text">{{ formatDetails(row.details) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="时间" width="160">
            <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
          </el-table-column>
        </el-table>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, nextTick } from 'vue'
import { getAdminUsers, getAdminServices, getAuditLogs, type AdminService, type AuditLog } from '@/api/admin'
import adminRequest from '@/api/admin'

// KPI
const kpiCards = ref([
  { label: '总用户', icon: '👥', value: '-', bgColor: 'rgba(96,165,250,0.15)' },
  { label: '活跃用户', icon: '✅', value: '-', bgColor: 'rgba(103,194,58,0.15)' },
  { label: '服务数', icon: '🖥️', value: '-', bgColor: 'rgba(167,139,250,0.15)' },
  { label: '健康服务', icon: '💚', value: '-', bgColor: 'rgba(45,212,191,0.15)' },
])

// 角色饼图
const rolePieRef = ref<HTMLDivElement | null>(null)
const roleData = ref<{ name: string; value: number }[]>([])

// 服务列表
const services = ref<AdminService[]>([])

// 审计日志
const auditLogs = ref<AuditLog[]>([])

const formatTime = (d: string) => d ? new Date(d).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''
const formatDetails = (d: any) => {
  if (!d) return '-'
  if (typeof d === 'string') return d
  return Object.entries(d).map(([k, v]) => `${k}: ${v}`).join(', ')
}

const fetchData = async () => {
  // 并行请求
  const [usersRes, servicesRes, auditRes] = await Promise.allSettled([
    adminRequest.get('/admin/users/stats'),
    getAdminServices(),
    getAuditLogs({ page: 1, limit: 20 }),
  ])

  // 用户统计 — 后端返回 { code, message, data: { total, active, byRole }, timestamp }
  if (usersRes.status === 'fulfilled') {
    const raw = usersRes.value as any
    const stats = raw?.data ?? raw  // unwrap TransformInterceptor 包装
    kpiCards.value[0].value = String(stats.total ?? '-')
    kpiCards.value[1].value = String(stats.active ?? '-')
    roleData.value = (Array.isArray(stats.byRole) ? stats.byRole : []).map((r: any) => ({
      name: roleLabels[r.role] || r.role,
      value: Number(r.count),
    }))
  }

  // 服务 — 后端返回 { code, message, data: Service[], timestamp }
  if (servicesRes.status === 'fulfilled') {
    const raw = servicesRes.value as any
    const svcData = raw?.data ?? raw  // unwrap
    services.value = Array.isArray(svcData) ? svcData : (svcData?.data || svcData?.items || [])
    kpiCards.value[2].value = String(services.value.length)
    kpiCards.value[3].value = String(services.value.filter(s => s.status === 'healthy').length)
  }

  // 审计日志 — 后端返回 { code, message, data: { data: AuditLog[], total, page, limit }, timestamp }
  if (auditRes.status === 'fulfilled') {
    const raw = auditRes.value as any
    const paginated = raw?.data ?? raw  // unwrap 外层
    auditLogs.value = Array.isArray(paginated) ? paginated : (paginated?.data || paginated?.items || [])
  }

  // 渲染饼图
  await nextTick()
  renderRolePie()
}

const roleLabels: Record<string, string> = {
  admin: '管理员', maintainer: '维护者', senior: '高级用户', user: '普通用户', guest: '访客',
}

const renderRolePie = async () => {
  if (!rolePieRef.value || roleData.value.length === 0) return
  const echarts = await import('echarts/core')
  const { PieChart } = await import('echarts/charts')
  const { TooltipComponent, LegendComponent } = await import('echarts/components')
  const { CanvasRenderer } = await import('echarts/renderers')

  echarts.use([PieChart, TooltipComponent, LegendComponent, CanvasRenderer])

  const chart = echarts.init(rolePieRef.value)
  chart.setOption({
    tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
    legend: { bottom: 0, textStyle: { color: 'rgba(255,255,255,0.6)', fontSize: 12 } },
    color: ['#F56C6C', '#E6A23C', '#409EFF', '#67C23A', '#909399'],
    series: [{
      type: 'pie',
      radius: ['40%', '65%'],
      center: ['50%', '45%'],
      label: { color: 'rgba(255,255,255,0.7)', fontSize: 12 },
      data: roleData.value,
      emphasis: { itemStyle: { shadowBlur: 10, shadowColor: 'rgba(0,0,0,0.3)' } },
    }],
  })

  // 响应式
  const ro = new ResizeObserver(() => chart.resize())
  ro.observe(rolePieRef.value)
}

onMounted(fetchData)
</script>

<style lang="scss" scoped>
.admin-dashboard {
  padding: 0;
}

.kpi-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
  margin-bottom: 24px;
}

.kpi-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 20px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(8px);

  .kpi-icon {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 22px;
    flex-shrink: 0;
  }

  .kpi-info {
    display: flex;
    flex-direction: column;

    .kpi-value {
      font-size: 24px;
      font-weight: 700;
      color: #fff;
      line-height: 1.2;
    }

    .kpi-label {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.55);
      margin-top: 2px;
    }
  }
}

.chart-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.chart-card {
  background: rgba(255, 255, 255, 0.05);
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(8px);
  padding: 20px;

  &.full-width {
    grid-column: 1 / -1;
  }

  .chart-title {
    font-size: 15px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.9);
    margin: 0 0 16px;
  }
}

.chart-body {
  width: 100%;
  height: 260px;
}

// 服务健康列表
.service-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.service-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.06);

  .svc-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;

    &.dot-green { background: #67C23A; }
    &.dot-yellow { background: #E6A23C; }
    &.dot-red { background: #F56C6C; }
  }

  .svc-name {
    flex: 1;
    font-size: 14px;
    color: rgba(255, 255, 255, 0.85);
  }

  .svc-status {
    font-size: 12px;
    font-weight: 500;

    &.status-healthy { color: #67C23A; }
    &.status-warning { color: #E6A23C; }
    &.status-error { color: #F56C6C; }
  }
}

.empty-text {
  text-align: center;
  color: rgba(255, 255, 255, 0.4);
  font-size: 13px;
  padding: 20px;
}

.audit-table {
  :deep(.el-table__header th) {
    font-size: 13px;
    background: transparent !important;
    color: rgba(255, 255, 255, 0.6);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  :deep(.el-table__body td) {
    background: transparent !important;
    color: rgba(255, 255, 255, 0.75);
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  }
  :deep(.el-table__row) {
    background: transparent !important;
  }
  :deep(.el-table__row--striped td) {
    background: rgba(255, 255, 255, 0.02) !important;
  }
  :deep(.el-table__empty-text) {
    color: rgba(255, 255, 255, 0.4);
  }
  :deep(.el-table) {
    --el-table-bg-color: transparent;
    --el-table-tr-bg-color: transparent;
    --el-table-header-bg-color: transparent;
    --el-table-row-hover-bg-color: rgba(255, 255, 255, 0.04);
    --el-table-text-color: rgba(255, 255, 255, 0.75);
    --el-table-header-text-color: rgba(255, 255, 255, 0.6);
    --el-table-border-color: rgba(255, 255, 255, 0.06);
    --el-table-empty-text-color: rgba(255, 255, 255, 0.4);
  }
}

.detail-text {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
  word-break: break-all;
}

@media (max-width: 767px) {
  .chart-grid {
    grid-template-columns: 1fr;
  }
}
</style>
