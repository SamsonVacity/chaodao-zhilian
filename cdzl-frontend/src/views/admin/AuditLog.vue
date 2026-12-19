<!--
  管理后台 — 操作审计
  ------------------------------------------------------------
  两层信息：
    1. 审计日志：谁、何时、从哪、对什么、做了什么、成功还是失败、改了什么
    2. 统计分析：趋势、分布、异常来源（IP / 失败 / 高风险）
  详情用右侧抽屉展示，变更内容按字段做「前 → 后」对照，不用用户自己比 JSON。
-->
<template>
  <div class="audit-page">
    <div class="page-header">
      <div>
        <h2>
          <el-icon><Document /></el-icon>
          操作审计
        </h2>
        <p class="subtitle">
          全量记录管理操作，可追溯到具体请求、变更内容与失败原因
        </p>
      </div>
      <div class="header-actions">
        <el-switch
          v-model="autoRefresh"
          inline-prompt
          active-text="实时"
          inactive-text="手动"
          @change="toggleAutoRefresh"
        />
        <el-button :icon="Download" :loading="exporting" @click="handleExport">导出 CSV</el-button>
        <el-button :icon="Checked" @click="handleVerify">完整性校验</el-button>
        <el-button :icon="Refresh" :loading="loading" circle @click="refreshAll" />
      </div>
    </div>

    <!-- 概览卡片 -->
    <div class="stat-cards">
      <div class="stat-card">
        <div class="stat-label">今日操作</div>
        <div class="stat-value">{{ stats?.today?.total ?? 0 }}</div>
        <div class="stat-hint">累计 {{ stats?.total ?? 0 }} 条</div>
      </div>
      <div class="stat-card" :class="{ warn: (stats?.today?.failure ?? 0) > 0 }">
        <div class="stat-label">今日失败</div>
        <div class="stat-value">{{ stats?.today?.failure ?? 0 }}</div>
        <div class="stat-hint">成功率 {{ stats?.successRate ?? 100 }}%</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">活跃操作者</div>
        <div class="stat-value">{{ stats?.today?.operators ?? 0 }}</div>
        <div class="stat-hint">今日去重</div>
      </div>
      <div class="stat-card" :class="{ danger: (stats?.highRiskTotal ?? 0) > 0 }">
        <div class="stat-label">高危操作</div>
        <div class="stat-value">{{ stats?.highRiskTotal ?? 0 }}</div>
        <div class="stat-hint">高 + 严重风险</div>
      </div>
    </div>

    <el-tabs v-model="activeTab" class="page-tabs">
      <!-- ==================== 日志列表 ==================== -->
      <el-tab-pane label="审计日志" name="logs">
        <div class="filter-bar">
          <el-input
            v-model="filters.keyword"
            placeholder="搜索操作者 / 对象 / IP / 路径 / 详情"
            clearable
            class="filter-keyword"
            :prefix-icon="Search"
            @keyup.enter="handleSearch"
            @clear="handleSearch"
          />
          <el-date-picker
            v-model="filters.dateRange"
            type="daterange"
            range-separator="至"
            start-placeholder="开始"
            end-placeholder="结束"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            class="filter-date"
            @change="handleSearch"
          />
          <el-select v-model="filters.action" placeholder="操作类型" clearable filterable class="filter-select" @change="handleSearch">
            <el-option v-for="o in filterOptions.actions" :key="o.value" :label="`${o.label} (${o.count})`" :value="o.value" />
          </el-select>
          <el-select v-model="filters.resource" placeholder="资源类型" clearable filterable class="filter-select" @change="handleSearch">
            <el-option v-for="o in filterOptions.resources" :key="o.value" :label="`${o.label} (${o.count})`" :value="o.value" />
          </el-select>
          <el-select v-model="filters.status" placeholder="结果" clearable class="filter-select-sm" @change="handleSearch">
            <el-option label="成功" value="success" />
            <el-option label="失败" value="failure" />
          </el-select>
          <el-select v-model="filters.severity" placeholder="风险" clearable class="filter-select-sm" @change="handleSearch">
            <el-option label="严重" value="critical" />
            <el-option label="高" value="high" />
            <el-option label="中" value="medium" />
            <el-option label="低" value="low" />
          </el-select>
          <el-button type="primary" @click="handleSearch">
            <el-icon><Search /></el-icon> 搜索
          </el-button>
          <el-button @click="resetFilters">重置</el-button>
        </div>

        <el-table
          v-loading="loading"
          :data="logs"
          class="audit-table"
          empty-text="暂无操作日志"
          stripe
          @row-click="openDetail"
        >
          <el-table-column label="时间" width="165" fixed="left">
            <template #default="{ row }">
              <span class="time-text">{{ formatTime(row.createdAt) }}</span>
            </template>
          </el-table-column>

          <el-table-column label="操作者" min-width="150">
            <template #default="{ row }">
              <div class="operator-cell">
                <el-avatar v-if="row.user?.avatar" :size="22" :src="row.user.avatar" />
                <el-icon v-else class="operator-icon"><UserIcon /></el-icon>
                <div class="operator-info">
                  <span class="operator-name">{{ operatorOf(row) }}</span>
                  <span v-if="row.operatorRole" class="operator-role">{{ roleLabel(row.operatorRole) }}</span>
                </div>
              </div>
            </template>
          </el-table-column>

          <el-table-column label="操作" width="110">
            <template #default="{ row }">
              <el-tag :type="actionTagType(row.action)" size="small" effect="plain">
                {{ row.actionLabel || actionLabel(row.action) }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column label="对象" min-width="200">
            <template #default="{ row }">
              <div class="target-cell">
                <span class="target-resource">{{ row.resourceLabel || resourceLabel(row.resource) }}</span>
                <span v-if="row.targetName" class="target-name">{{ row.targetName }}</span>
                <code v-else-if="row.resourceId" class="target-id">{{ shortId(row.resourceId) }}</code>
              </div>
            </template>
          </el-table-column>

          <el-table-column label="结果" width="86">
            <template #default="{ row }">
              <span class="status-pill" :class="row.status === 'failure' ? 'fail' : 'ok'">
                {{ row.status === 'failure' ? '失败' : '成功' }}
              </span>
            </template>
          </el-table-column>

          <el-table-column label="风险" width="76">
            <template #default="{ row }">
              <span class="severity-dot" :class="row.severity || 'low'">
                {{ severityLabel(row.severity) }}
              </span>
            </template>
          </el-table-column>

          <el-table-column label="IP" min-width="125">
            <template #default="{ row }">
              <button v-if="row.ip" type="button" class="audit-source" :title="`用 ${row.ip} 搜索日志`"
                @click.stop="searchAuditSource(row.ip)">{{ row.ip }}</button>
              <span v-else>—</span>
            </template>
          </el-table-column>

          <el-table-column label="耗时" width="82">
            <template #default="{ row }">
              <span v-if="row.durationMs !== null && row.durationMs !== undefined" class="duration-text" :class="{ slow: row.durationMs > 1000 }">
                {{ row.durationMs }}ms
              </span>
              <span v-else class="no-data">—</span>
            </template>
          </el-table-column>

          <el-table-column label="详情" width="70" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click.stop="openDetail(row)">
                <el-icon><View /></el-icon>
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="pagination-bar">
          <el-pagination
            v-model:current-page="filters.page"
            v-model:page-size="filters.limit"
            :total="total"
            :page-sizes="[20, 50, 100, 200]"
            layout="total, sizes, prev, pager, next, jumper"
            @size-change="handleSearch"
            @current-change="fetchLogs"
          />
        </div>
      </el-tab-pane>

      <!-- ==================== 统计分析 ==================== -->
      <el-tab-pane label="统计分析" name="stats">
        <div class="chart-grid">
          <div class="chart-card wide">
            <div class="chart-title">操作趋势（近 30 天）</div>
            <div ref="trendRef" class="chart-body" />
          </div>
          <div class="chart-card">
            <div class="chart-title">操作类型分布</div>
            <div ref="actionRef" class="chart-body" />
          </div>
          <div class="chart-card">
            <div class="chart-title">资源类型分布</div>
            <div ref="resourceRef" class="chart-body" />
          </div>
          <div class="chart-card">
            <div class="chart-title">风险等级分布</div>
            <div ref="severityRef" class="chart-body" />
          </div>
          <div class="chart-card">
            <div class="chart-title">操作时间分布（0-23 时）</div>
            <div ref="hourRef" class="chart-body" />
          </div>

          <div class="chart-card list-card">
            <div class="chart-title">操作者 Top 10</div>
            <div class="rank-list">
              <div v-for="(u, i) in stats?.byUser || []" :key="u.username" class="rank-item">
                <span class="rank-no" :class="{ top: i < 3 }">{{ i + 1 }}</span>
                <span class="rank-name">{{ u.username }}</span>
                <span class="rank-count">{{ u.count }}</span>
              </div>
              <div v-if="!stats?.byUser?.length" class="rank-empty">暂无数据</div>
            </div>
          </div>

          <div class="chart-card list-card">
            <div class="chart-title">来源 IP Top 10</div>
            <div class="rank-list">
              <div v-for="(u, i) in stats?.byIp || []" :key="u.ip" class="rank-item">
                <span class="rank-no" :class="{ top: i < 3 }">{{ i + 1 }}</span>
                <button v-if="u.ip" type="button" class="rank-name mono audit-source"
                  :title="`用 ${u.ip} 搜索日志`" @click="searchAuditSource(u.ip)">{{ u.ip }}</button>
                <span v-else class="rank-name">—</span>
                <span class="rank-count">{{ u.count }}</span>
              </div>
              <div v-if="!stats?.byIp?.length" class="rank-empty">暂无数据</div>
            </div>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- ==================== 详情抽屉 ==================== -->
    <el-drawer v-model="drawerVisible" size="620px" :with-header="false" class="audit-drawer">
      <div v-if="detail" class="drawer-inner">
        <div class="drawer-head">
          <div class="drawer-title">
            <el-tag :type="actionTagType(detail.action)" size="small" effect="dark">
              {{ detail.actionLabel || actionLabel(detail.action) }}
            </el-tag>
            <span>{{ detail.resourceLabel || resourceLabel(detail.resource) }}</span>
            <span v-if="detail.targetName" class="drawer-target">{{ detail.targetName }}</span>
          </div>
          <div class="drawer-sub">
            <span class="status-pill" :class="detail.status === 'failure' ? 'fail' : 'ok'">
              {{ detail.status === 'failure' ? '失败' : '成功' }}
            </span>
            <span class="severity-dot" :class="detail.severity || 'low'">{{ severityLabel(detail.severity) }}</span>
            <span class="mono muted">{{ formatTime(detail.createdAt) }}</span>
          </div>
          <el-button class="drawer-close" link :icon="Close" @click="drawerVisible = false" />
        </div>

        <!-- 失败原因单独强调 -->
        <div v-if="detail.errorMessage" class="error-block">
          <el-icon><WarningFilled /></el-icon>
          <div>
            <div class="error-label">失败原因</div>
            <div class="error-text">{{ detail.errorMessage }}</div>
          </div>
        </div>

        <el-descriptions :column="2" border size="small" class="detail-desc">
          <el-descriptions-item label="操作者">{{ operatorOf(detail) }}</el-descriptions-item>
          <el-descriptions-item label="角色">{{ roleLabel(detail.operatorRole) || '—' }}</el-descriptions-item>
          <el-descriptions-item label="IP 地址">
            <code>{{ detail.ip || '—' }}</code>
          </el-descriptions-item>
          <el-descriptions-item label="来源">{{ sourceLabel(detail.source) }}</el-descriptions-item>
          <el-descriptions-item label="请求">
            <code>{{ detail.method || '—' }} {{ detail.path || '' }}</code>
          </el-descriptions-item>
          <el-descriptions-item label="状态码 / 耗时">
            <span :class="{ 'code-bad': (detail.statusCode || 0) >= 400 }">{{ detail.statusCode ?? '—' }}</span>
            <span class="muted"> / {{ detail.durationMs ?? '—' }}ms</span>
          </el-descriptions-item>
          <el-descriptions-item label="资源 ID" :span="2">
            <code class="wrap">{{ detail.resourceId || '—' }}</code>
          </el-descriptions-item>
          <el-descriptions-item label="请求 ID" :span="2">
            <code class="wrap">{{ detail.requestId || '—' }}</code>
            <el-button v-if="detail.requestId" link type="primary" size="small" @click="filterByRequestId(detail.requestId)">
              查看同请求记录
            </el-button>
          </el-descriptions-item>
          <el-descriptions-item label="User Agent" :span="2">
            <span class="ua-text">{{ detail.userAgent || '—' }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <!-- 变更对比 -->
        <div v-if="changeRows.length" class="section">
          <div class="section-title">变更内容</div>
          <div class="change-table">
            <div v-for="row in changeRows" :key="row.field" class="change-row" :class="{ changed: row.changed }">
              <span class="change-field">
                {{ row.label }}
                <span v-if="row.label !== row.field" class="field-key">{{ row.field }}</span>
              </span>
              <span class="change-from" :class="{ empty: row.from === '—' }">{{ row.from }}</span>
              <span class="change-arrow">→</span>
              <span class="change-to" :class="{ empty: row.to === '—' }">{{ row.to }}</span>
            </div>
          </div>
        </div>

        <!-- 附加详情 -->
        <div v-if="detail.details && Object.keys(detail.details).length" class="section">
          <div class="section-title">附加详情</div>
          <pre class="code-block">{{ prettyJson(detail.details) }}</pre>
        </div>

        <!-- 同请求关联记录 -->
        <div v-if="detail.related && detail.related.length" class="section">
          <div class="section-title">同一次请求的其他记录（{{ detail.related.length }}）</div>
          <div class="related-list">
            <div v-for="r in detail.related" :key="r.id" class="related-item">
              <el-tag size="small" effect="plain">{{ r.actionLabel || r.action }}</el-tag>
              <span class="muted">{{ r.resourceLabel || r.resource }}</span>
              <span class="muted mono">{{ r.statusCode }} · {{ r.durationMs }}ms</span>
            </div>
          </div>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Refresh,
  Search,
  View,
  Document,
  Download,
  Checked,
  Close,
  WarningFilled,
  User as UserIcon,
} from '@element-plus/icons-vue'
import {
  getAuditLogs,
  getAuditStats,
  getAuditFilters,
  getAuditDetail,
  exportAuditLogs,
  verifyAuditIntegrity,
  type AuditLog,
  type AuditStats,
  type AuditFilters,
} from '@/api/admin'

// ===== 状态 =====
const activeTab = ref('logs')
const loading = ref(false)
const exporting = ref(false)
const logs = ref<AuditLog[]>([])
const total = ref(0)
const stats = ref<AuditStats | null>(null)
const filterOptions = ref<AuditFilters>({ actions: [], resources: [], statuses: [], severities: [] })

const drawerVisible = ref(false)
const detail = ref<AuditLog | null>(null)

const autoRefresh = ref(false)
let timer: number | null = null

const filters = reactive({
  keyword: '',
  action: '',
  resource: '',
  status: '',
  severity: '',
  dateRange: null as [string, string] | null,
  page: 1,
  limit: 50,
})

// ===== 文案映射 =====
const ACTION_LABELS: Record<string, string> = {
  create: '创建', update: '更新', delete: '删除', login: '登录', logout: '登出',
  register: '注册', refreshToken: '刷新令牌', updateRole: '修改角色',
  updateStatus: '变更状态', updatePassword: '修改密码', batch: '批量操作',
  batchCreate: '批量创建', revoke: '撤销权限', validate: '校验', read: '查看',
  export: '导出', reset: '重置', access_denied: '鉴权失败',
  mfa_setup: '开启两步验证', mfa_enable: '启用两步验证', mfa_disable: '关闭两步验证',
  login_mfa_challenge: '两步验证', login_failed: '登录失败',
}
const RESOURCE_LABELS: Record<string, string> = {
  user: '用户', role: '角色', service: '服务', permission: '权限', invite: '邀请码',
  announcement: '公告', category: '分类', product: '产品', drama: '短剧',
  terminal: '终端', auth: '认证', metric: '指标', model: '模型', config: '配置',
  audit: '审计', system: '系统',
}
const ROLE_LABELS: Record<string, string> = {
  admin: '管理员', maintainer: '维护者', editor: '编辑者',
  senior: '高级用户', user: '普通用户', guest: '访客', vip: 'VIP',
}
const SEVERITY_LABELS: Record<string, string> = { low: '低', medium: '中', high: '高', critical: '严重' }

/** 快照字段的中文名，让「变更内容」一眼能看懂 */
const FIELD_LABELS: Record<string, string> = {
  username: '用户名', nickname: '昵称', email: '邮箱', role: '角色', roleId: '角色 ID',
  isActive: '启用状态', mfaEnabled: '两步验证', name: '名称', displayName: '显示名',
  description: '描述', permissions: '权限列表', sortOrder: '排序', price: '价格',
  sku: 'SKU', status: '状态', categoryId: '分类', level: '授权级别', maxUses: '最大使用次数',
  expiresAt: '过期时间', title: '标题', isPublished: '发布状态', parentId: '上级分类',
  code: '邀请码', commitRange: '提交范围',
}

const actionLabel = (a?: string) => (a ? ACTION_LABELS[a] || a : '—')
const resourceLabel = (r?: string) => (r ? RESOURCE_LABELS[r] || r : '—')
const roleLabel = (r?: string) => (r ? ROLE_LABELS[r] || r : '')
const severityLabel = (s?: string) => SEVERITY_LABELS[s || 'low'] || s || '低'
const sourceLabel = (s?: string) =>
  ({ web: 'Web', api: 'API', feishu: '飞书', system: '系统' } as Record<string, string>)[s || ''] || s || '—'

const actionTagType = (action?: string) => {
  if (!action) return 'info'
  if (action === 'delete') return 'danger'
  if (['updateRole', 'revoke', 'access_denied', 'mfa_disable'].includes(action)) return 'warning'
  if (action.startsWith('login') || action === 'logout') return 'info'
  if (action === 'create') return 'success'
  return ''
}

const formatTime = (v?: string) => {
  if (!v) return '—'
  return new Date(v).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  })
}

const shortId = (id?: string) => (!id ? '' : id.length > 12 ? id.slice(0, 8) + '…' : id)
const operatorOf = (row: AuditLog) =>
  row.operatorName || row.user?.nickname || row.user?.username || (row.userId ? '未知用户' : '系统')

const prettyJson = (v: any) => {
  try {
    return JSON.stringify(v, null, 2)
  } catch {
    return String(v)
  }
}

/** 变更对比：优先用后端算好的 changed，缺失时前端自算 */
const changeRows = computed(() => {
  const d = detail.value
  if (!d) return []
  const before = d.before || {}
  const after = d.after || {}
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))
  return keys.map(k => {
    const fmt = (v: any) => {
      if (v === null || v === undefined) return '—'
      if (typeof v === 'object') return JSON.stringify(v)
      if (typeof v === 'boolean') return v ? '是' : '否'
      return String(v)
    }
    const from = fmt(before[k])
    const to = fmt(after[k])
    return { field: k, label: FIELD_LABELS[k] || k, from, to, changed: from !== to }
  })
})

// ===== 数据加载 =====
const buildParams = () => {
  const p: any = {
    keyword: filters.keyword || undefined,
    action: filters.action || undefined,
    resource: filters.resource || undefined,
    status: filters.status || undefined,
    severity: filters.severity || undefined,
    page: filters.page,
    limit: filters.limit,
  }
  if (filters.dateRange) {
    p.startDate = filters.dateRange[0]
    p.endDate = filters.dateRange[1]
  }
  return p
}

const fetchLogs = async () => {
  loading.value = true
  try {
    const res: any = await getAuditLogs(buildParams())
    logs.value = res?.data || []
    total.value = res?.total || 0
  } catch (e) {
    console.error('获取审计日志失败', e)
  } finally {
    loading.value = false
  }
}

const fetchStats = async () => {
  try {
    const p: any = {}
    if (filters.dateRange) {
      p.startDate = filters.dateRange[0]
      p.endDate = filters.dateRange[1]
    }
    stats.value = await getAuditStats(p)
    // 图表所在的 Tab 没激活时容器是 display:none，echarts 会按 0 尺寸初始化，
    // 所以只有当前就在「统计分析」页才立即绘制
    if (activeTab.value === 'stats') {
      await nextTick()
      renderCharts()
    }
  } catch (e) {
    console.error('获取审计统计失败', e)
  }
}

const fetchFilterOptions = async () => {
  try {
    filterOptions.value = await getAuditFilters()
  } catch {
    /* 筛选项拉取失败不影响主流程 */
  }
}

const refreshAll = async () => {
  await Promise.all([fetchLogs(), fetchStats(), fetchFilterOptions()])
}
const handleSearch = () => {
  filters.page = 1
  fetchLogs()
}
const resetFilters = () => {
  filters.keyword = ''
  filters.action = ''
  filters.resource = ''
  filters.status = ''
  filters.severity = ''
  filters.dateRange = null
  handleSearch()
}

const filterByRequestId = (rid: string) => {
  drawerVisible.value = false
  filters.keyword = rid
  handleSearch()
}

// ===== 详情 =====
const openDetail = async (row: AuditLog) => {
  // 先用列表已有的字段秒开抽屉，再补关联记录
  detail.value = row
  drawerVisible.value = true
  try {
    const full: any = await getAuditDetail(row.id)
    if (full) detail.value = full
  } catch {
    /* 详情拉取失败就沿用列表数据 */
  }
}

// ===== 导出 / 校验 =====
const handleExport = async () => {
  exporting.value = true
  try {
    await exportAuditLogs(buildParams())
    ElMessage.success('导出已开始')
  } catch (e: any) {
    ElMessage.error('导出失败：' + (e?.message || '未知错误'))
  } finally {
    exporting.value = false
  }
}

const handleVerify = async () => {
  try {
    const res: any = await verifyAuditIntegrity()
    if (!res?.supported) {
      ElMessage.warning(res?.message || '当前环境不支持链式校验')
      return
    }
    if (res.valid) {
      ElMessage.success(`校验通过，共检查 ${res.checked} 条记录，链条完整`)
    } else {
      ElMessageBox.alert(
        `发现 ${res.broken.length} 处异常：\n` +
          res.broken.slice(0, 5).map((b: any) => `#${b.seq} ${b.reason}`).join('\n'),
        '审计日志完整性异常',
        { type: 'error' },
      )
    }
  } catch (e: any) {
    ElMessage.error('校验失败：' + (e?.message || '未知错误'))
  }
}

// ===== 自动刷新 =====
const toggleAutoRefresh = (on: boolean) => {
  if (timer) {
    window.clearInterval(timer)
    timer = null
  }
  if (on) {
    timer = window.setInterval(() => {
      fetchLogs()
      fetchStats()
    }, 20000)
  }
}

// ===== 图表 =====
const trendRef = ref<HTMLDivElement | null>(null)
const actionRef = ref<HTMLDivElement | null>(null)
const resourceRef = ref<HTMLDivElement | null>(null)
const severityRef = ref<HTMLDivElement | null>(null)
const hourRef = ref<HTMLDivElement | null>(null)
const charts: Record<string, any> = {}

const tooltipBase = {
  backgroundColor: 'rgba(8, 8, 20, 0.94)',
  borderColor: 'rgba(99, 102, 241, 0.25)',
  borderWidth: 1,
  textStyle: { color: '#fff', fontSize: 12 },
}

const renderCharts = async () => {
  const echarts = await import('echarts/core')
  const { LineChart, BarChart } = await import('echarts/charts')
  const { TooltipComponent, GridComponent } = await import('echarts/components')
  const { CanvasRenderer } = await import('echarts/renderers')
  echarts.use([LineChart, BarChart, TooltipComponent, GridComponent, CanvasRenderer])

  const dispose = (k: string) => {
    if (charts[k]) {
      charts[k].dispose()
      delete charts[k]
    }
  }

  // 趋势
  if (trendRef.value && stats.value?.byDate?.length) {
    dispose('trend')
    charts.trend = echarts.init(trendRef.value)
    charts.trend.setOption({
      tooltip: { ...tooltipBase, trigger: 'axis' },
      legend: { right: 8, top: 0, textStyle: { color: 'rgba(255,255,255,0.55)', fontSize: 11 }, itemWidth: 12, itemHeight: 8 },
      grid: { top: 28, right: 16, bottom: 24, left: 40 },
      xAxis: {
        type: 'category',
        data: stats.value.byDate.map(d => d.date.slice(5)),
        axisLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 10 },
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: 'rgba(255,255,255,0.4)', fontSize: 10 },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.06)' } },
      },
      series: [
        {
          name: '操作数',
          type: 'line',
          smooth: true,
          data: stats.value.byDate.map(d => d.count),
          lineStyle: { color: '#6366F1', width: 2 },
          itemStyle: { color: '#6366F1' },
          areaStyle: {
            color: {
              type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(99, 102, 241, 0.25)' },
                { offset: 1, color: 'rgba(99, 102, 241, 0.02)' },
              ],
            },
          },
        },
        {
          name: '失败数',
          type: 'line',
          smooth: true,
          data: stats.value.byDate.map(d => d.failCount || 0),
          lineStyle: { color: '#F56C6C', width: 2 },
          itemStyle: { color: '#F56C6C' },
        },
      ],
    })
  }

  const barOption = (items: { name: string; value: number }[], color: string) => ({
    tooltip: { ...tooltipBase, trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { top: 12, right: 16, bottom: 8, left: 8, containLabel: true },
    xAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
      splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
    },
    yAxis: {
      type: 'category',
      data: items.map(i => i.name),
      axisLabel: { color: 'rgba(255,255,255,0.55)', fontSize: 11 },
      axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
    },
    series: [
      {
        type: 'bar',
        data: items.map(i => i.value),
        barWidth: 12,
        itemStyle: { color, borderRadius: [0, 4, 4, 0] },
      },
    ],
  })

  if (actionRef.value && stats.value?.byAction?.length) {
    dispose('action')
    charts.action = echarts.init(actionRef.value)
    charts.action.setOption(
      barOption(
        stats.value.byAction.slice(0, 8).map(a => ({ name: a.label || actionLabel(a.action), value: a.count })),
        '#6366F1',
      ),
    )
  }

  if (resourceRef.value && stats.value?.byResource?.length) {
    dispose('resource')
    charts.resource = echarts.init(resourceRef.value)
    charts.resource.setOption(
      barOption(
        stats.value.byResource.slice(0, 8).map(a => ({ name: a.label || resourceLabel(a.resource), value: a.count })),
        '#22D3EE',
      ),
    )
  }

  if (severityRef.value && stats.value?.bySeverity?.length) {
    dispose('severity')
    charts.severity = echarts.init(severityRef.value)
    const colorMap: Record<string, string> = { low: '#94A3B8', medium: '#409EFF', high: '#E6A23C', critical: '#F56C6C' }
    const items = stats.value.bySeverity.map(s => ({
      name: severityLabel(s.severity),
      value: s.count,
      itemStyle: { color: colorMap[s.severity] || '#6366F1' },
    }))
    charts.severity.setOption({
      ...barOption(items.map(i => ({ name: i.name, value: i.value })), '#E6A23C'),
      series: [{ type: 'bar', data: items, barWidth: 14, itemStyle: { borderRadius: [0, 4, 4, 0] } }],
    })
  }

  if (hourRef.value && stats.value?.byHour?.length) {
    dispose('hour')
    charts.hour = echarts.init(hourRef.value)
    // 补齐 0-23 时，避免非工作时间没数据时图表错位
    const map = new Map<number, number>()
    stats.value.byHour.forEach(h => map.set(Number(h.hour), h.count))
    const data = Array.from({ length: 24 }, (_, h) => map.get(h) || 0)
    charts.hour.setOption({
      tooltip: { ...tooltipBase, trigger: 'axis' },
      grid: { top: 12, right: 12, bottom: 24, left: 34 },
      xAxis: {
        type: 'category',
        data: Array.from({ length: 24 }, (_, h) => `${h}`),
        axisLabel: { color: 'rgba(255,255,255,0.35)', fontSize: 9, interval: 2 },
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.08)' } },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: 'rgba(255,255,255,0.35)', fontSize: 10 },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
      },
      series: [
        {
          type: 'bar',
          data,
          barWidth: '58%',
          itemStyle: {
            color: (p: any) => (p.dataIndex >= 0 && p.dataIndex <= 6 ? '#F56C6C' : '#6366F1'),
            borderRadius: [3, 3, 0, 0],
          },
        },
      ],
    })
  }
}

const handleResize = () => {
  Object.values(charts).forEach((c: any) => c?.resize())
}

onMounted(async () => {
  await Promise.all([fetchFilterOptions(), fetchLogs(), fetchStats()])
  window.addEventListener('resize', handleResize)
})

// 切到统计页时补绘（首次进入该 Tab 才拿得到真实尺寸）
watch(activeTab, async (tab) => {
  if (tab === 'stats') {
    if (!stats.value) await fetchStats()
    await nextTick()
    renderCharts()
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  if (timer) window.clearInterval(timer)
  Object.values(charts).forEach((c: any) => c?.dispose())
})

// 复用关键词查询，不引入仅过滤当前页的第二套筛选逻辑。
function searchAuditSource(ip: string) {
  filters.keyword = ip
  activeTab.value = 'logs'
  handleSearch()
}
</script>

<style lang="scss" scoped>
.audit-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;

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
    margin: 6px 0 0 0;
  }
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;

  :deep(.el-button) {
    --el-button-bg-color: rgba(255, 255, 255, 0.06);
    --el-button-border-color: rgba(255, 255, 255, 0.08);
    --el-button-text-color: rgba(255, 255, 255, 0.7);
    --el-button-hover-bg-color: rgba(99, 102, 241, 0.14);
    --el-button-hover-border-color: rgba(99, 102, 241, 0.3);
    --el-button-hover-text-color: #c7d2fe;
  }
}

// ===== 概览卡片 =====
.stat-cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.stat-card {
  padding: 16px 18px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  transition: border-color 0.3s;

  &:hover {
    border-color: rgba(99, 102, 241, 0.25);
  }

  &.warn {
    border-color: rgba(230, 162, 60, 0.3);
    .stat-value { color: #e6a23c; }
  }

  &.danger {
    border-color: rgba(245, 108, 108, 0.3);
    .stat-value { color: #f56c6c; }
  }

  .stat-label {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.45);
    margin-bottom: 6px;
  }

  .stat-value {
    font-size: 26px;
    font-weight: 700;
    color: #fff;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }

  .stat-hint {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.35);
    margin-top: 4px;
  }
}

// ===== Tabs =====
.page-tabs {
  :deep(.el-tabs__header) { margin-bottom: 16px; }
  :deep(.el-tabs__nav-wrap)::after { background: rgba(255, 255, 255, 0.06); }
  :deep(.el-tabs__item) {
    color: rgba(255, 255, 255, 0.55);
    font-size: 14px;
    height: 44px;
    line-height: 44px;
    &.is-active { color: #a5b4fc; font-weight: 500; }
    &:hover { color: rgba(255, 255, 255, 0.75); }
  }
  :deep(.el-tabs__active-bar) {
    background: linear-gradient(90deg, #6366f1, #818cf8);
    height: 3px;
    border-radius: 2px;
  }
}

// ===== 筛选 =====
.filter-bar {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  align-items: center;
  margin-bottom: 14px;

  .filter-keyword { width: 260px; }
  .filter-date { width: 240px; }
  .filter-select { width: 150px; }
  .filter-select-sm { width: 110px; }

  :deep(.el-button) {
    --el-button-bg-color: rgba(255, 255, 255, 0.06);
    --el-button-border-color: rgba(255, 255, 255, 0.08);
    --el-button-text-color: rgba(255, 255, 255, 0.6);
    --el-button-hover-bg-color: rgba(99, 102, 241, 0.12);
    --el-button-hover-border-color: rgba(99, 102, 241, 0.3);
    --el-button-hover-text-color: #a5b4fc;
  }

  :deep(.el-button--primary) {
    --el-button-bg-color: rgba(99, 102, 241, 0.2);
    --el-button-border-color: rgba(99, 102, 241, 0.3);
    --el-button-text-color: #a5b4fc;
    --el-button-hover-bg-color: rgba(99, 102, 241, 0.3);
    --el-button-hover-text-color: #c7d2fe;
  }
}

// ===== 表格 =====
.audit-table {
  background: rgba(255, 255, 255, 0.04);
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  padding: 12px 16px;
  overflow: hidden;

  :deep(.el-table__header th) {
    font-size: 12px;
    padding: 8px 0;
    color: rgba(255, 255, 255, 0.5);
    background: transparent;
  }

  :deep(.el-table__body td) {
    font-size: 13px;
    padding: 7px 0;
    color: rgba(255, 255, 255, 0.82);
    cursor: pointer;
  }

  :deep(.el-table__empty-text) {
    color: rgba(255, 255, 255, 0.35);
  }

  :deep(.el-table tr:hover > td) {
    background: rgba(99, 102, 241, 0.06) !important;
  }

  .time-text {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.6);
    font-variant-numeric: tabular-nums;
  }

  .operator-cell {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  .operator-icon {
    color: rgba(255, 255, 255, 0.35);
    font-size: 15px;
  }

  .operator-info {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }

  .operator-name {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.85);
  }

  .operator-role {
    font-size: 10px;
    color: rgba(255, 255, 255, 0.35);
  }

  .target-cell {
    display: flex;
    flex-direction: column;
    gap: 2px;
    line-height: 1.25;
  }

  .target-resource {
    font-size: 10px;
    color: rgba(255, 255, 255, 0.38);
  }

  .target-name {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.85);
  }

  .target-id {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.5);
    font-family: monospace;
  }

  .ip-text {
    font-size: 12px;
    font-family: monospace;
    color: rgba(255, 255, 255, 0.55);
  }

  .duration-text {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.5);
    font-variant-numeric: tabular-nums;

    &.slow { color: #e6a23c; }
  }

  .no-data {
    color: rgba(255, 255, 255, 0.3);
  }
}

.status-pill {
  display: inline-block;
  padding: 1px 8px;
  border-radius: 10px;
  font-size: 11px;
  line-height: 18px;

  &.ok {
    color: #6ee7b7;
    background: rgba(52, 211, 153, 0.12);
  }

  &.fail {
    color: #fca5a5;
    background: rgba(248, 113, 113, 0.14);
  }
}

.severity-dot {
  display: inline-block;
  padding: 1px 7px;
  border-radius: 8px;
  font-size: 11px;
  line-height: 18px;
  color: rgba(255, 255, 255, 0.55);
  background: rgba(255, 255, 255, 0.06);

  &.medium { color: #93c5fd; background: rgba(64, 158, 255, 0.14); }
  &.high { color: #fcd34d; background: rgba(230, 162, 60, 0.16); }
  &.critical { color: #fca5a5; background: rgba(245, 108, 108, 0.18); }
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 14px;
}

// ===== 图表 =====
.chart-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.chart-card {
  padding: 16px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);

  &.wide { grid-column: span 2; }

  .chart-title {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.65);
    margin-bottom: 10px;
  }

  .chart-body {
    height: 200px;
  }

  &.wide .chart-body { height: 240px; }
}

.list-card {
  .rank-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 220px;
    overflow-y: auto;
  }

  .rank-item {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    padding: 4px 6px;
    border-radius: 6px;

    &:hover { background: rgba(255, 255, 255, 0.04); }
  }

  .rank-no {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    border-radius: 50%;
    text-align: center;
    line-height: 18px;
    font-size: 10px;
    color: rgba(255, 255, 255, 0.5);
    background: rgba(255, 255, 255, 0.06);

    &.top { color: #1e1b4b; background: #a5b4fc; font-weight: 700; }
  }

  .rank-name {
    flex: 1;
    color: rgba(255, 255, 255, 0.75);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;

    &.mono { font-family: monospace; font-size: 11px; }
  }

  .rank-count {
    color: rgba(255, 255, 255, 0.5);
    font-variant-numeric: tabular-nums;
  }

  .rank-empty {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.3);
    padding: 8px 4px;
  }
}

// ===== 抽屉 =====
:deep(.audit-drawer) {
  background: rgba(16, 16, 28, 0.98);
  border-left: 1px solid rgba(255, 255, 255, 0.08);

  .el-drawer__body {
    padding: 0;
    overflow-y: auto;
  }
}

.drawer-inner {
  padding: 22px 24px 40px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.drawer-head {
  position: relative;
  padding-bottom: 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);

  .drawer-title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    color: #fff;
    padding-right: 32px;
  }

  .drawer-target {
    font-weight: 600;
    color: #c7d2fe;
  }

  .drawer-sub {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 10px;
    font-size: 12px;
  }

  .drawer-close {
    position: absolute;
    top: -2px;
    right: -6px;
    color: rgba(255, 255, 255, 0.5);
  }
}

.error-block {
  display: flex;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(245, 108, 108, 0.1);
  border: 1px solid rgba(245, 108, 108, 0.25);
  color: #fca5a5;

  .error-label {
    font-size: 11px;
    opacity: 0.7;
    margin-bottom: 3px;
  }

  .error-text {
    font-size: 13px;
    line-height: 1.4;
    word-break: break-all;
  }
}

.detail-desc {
  :deep(.el-descriptions__body) {
    background: transparent;
  }

  :deep(.el-descriptions__label) {
    color: rgba(255, 255, 255, 0.45) !important;
    font-weight: 400 !important;
    background: rgba(255, 255, 255, 0.03) !important;
    font-size: 12px;
  }

  :deep(.el-descriptions__content) {
    color: rgba(255, 255, 255, 0.8) !important;
    font-size: 12px;
    background: transparent !important;
  }

  :deep(.el-descriptions__cell) {
    border-color: rgba(255, 255, 255, 0.07) !important;
  }

  code {
    font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.75);
    background: rgba(255, 255, 255, 0.06);
    padding: 1px 5px;
    border-radius: 4px;
  }

  .wrap {
    word-break: break-all;
  }

  .code-bad { color: #f56c6c; }
  .ua-text {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.5);
    word-break: break-all;
  }
}

.section {
  display: flex;
  flex-direction: column;
  gap: 8px;

  .section-title {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.45);
    letter-spacing: 0.5px;
  }
}

.change-table {
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  overflow: hidden;
}

.change-row {
  display: grid;
  grid-template-columns: 110px 1fr auto 1fr;
  gap: 8px;
  align-items: center;
  padding: 8px 12px;
  font-size: 12px;
  background: rgba(255, 255, 255, 0.02);

  & + & { border-top: 1px solid rgba(255, 255, 255, 0.05); }

  &.changed {
    background: rgba(99, 102, 241, 0.08);
  }

  .change-field {
    color: rgba(255, 255, 255, 0.55);
    font-size: 12px;
    display: flex;
    flex-direction: column;
    line-height: 1.3;

    .field-key {
      font-family: monospace;
      font-size: 10px;
      color: rgba(255, 255, 255, 0.28);
    }
  }

  .change-from {
    color: #fca5a5;
    word-break: break-all;
  }

  .change-arrow {
    color: rgba(255, 255, 255, 0.25);
  }

  .change-to {
    color: #6ee7b7;
    word-break: break-all;
  }

  .empty { color: rgba(255, 255, 255, 0.25); }
}

.code-block {
  margin: 0;
  padding: 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
  font-size: 11px;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.72);
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 280px;
  overflow: auto;
}

.related-list {
  display: flex;
  flex-direction: column;
  gap: 6px;

  .related-item {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    padding: 6px 10px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.03);
  }
}

.muted { color: rgba(255, 255, 255, 0.4); }
.mono { font-family: monospace; }

@media (max-width: 1100px) {
  .stat-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .chart-grid { grid-template-columns: 1fr; }
  .chart-card.wide { grid-column: span 1; }
}

@media (max-width: 767px) {
  .page-header { flex-direction: column; }
  .header-actions { flex-wrap: wrap; }
  .audit-page .filter-bar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    align-items: stretch;

    > * { min-width: 0; width: 100%; margin: 0; }
    .filter-keyword, .filter-date { grid-column: 1 / -1; }
    .filter-date { box-sizing: border-box; }
    :deep(.el-range-input) { min-width: 0; flex: 1; }
    :deep(.el-range-separator) { padding: 0 4px; flex: none; }
    .el-button { min-height: 40px; }
  }
}

.audit-page button.audit-source {
  min-width: 0;
  max-width: 100%;
  padding: 5px 0;
  border: 0;
  background: transparent;
  color: #a5b4fc;
  font: 12px/1.5 ui-monospace, Consolas, monospace;
  text-align: left;
  overflow-wrap: anywhere;
  white-space: normal;
  text-decoration: underline dotted;
  text-underline-offset: 4px;
  cursor: pointer;
}
.audit-page button.audit-source:hover { color: #67e8f9; }
.audit-page button.audit-source:focus-visible { outline: 2px solid #a5b4fc; outline-offset: 2px; }
</style>
