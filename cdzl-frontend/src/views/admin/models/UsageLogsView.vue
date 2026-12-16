<!--
  使用日志
  展示模型调用日志
-->
<template>
  <div class="usage-logs-view">
    <!-- 筛选栏 -->
    <div class="filter-bar">
      <el-date-picker
        v-model="dateRange"
        type="daterange"
        range-separator="至"
        start-placeholder="开始日期"
        end-placeholder="结束日期"
        format="YYYY-MM-DD"
        value-format="YYYY-MM-DD"
        @change="handleSearch"
      />
      <el-select v-model="filterModel" class="f-model" placeholder="模型" clearable filterable @change="handleSearch">
        <el-option
          v-for="model in models"
          :key="model"
          :label="model"
          :value="model"
        />
      </el-select>
      <el-select v-model="filterStatus" class="f-status" placeholder="状态" clearable @change="handleSearch">
        <el-option label="成功" value="success" />
        <el-option label="失败" value="error" />
      </el-select>
      <label class="auto-refresh-toggle" title="每 5 秒自动拉取最新日志；页面切到后台或正在看详情时暂停">
        <el-switch v-model="autoRefresh" size="small" />
        <span>自动刷新</span>
      </label>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索令牌、模型、用途..."
          clearable
          @clear="handleSearch"
          @keyup.enter="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
      </div>
      <el-button circle @click="handleSearch" :loading="loading">
        <el-icon><Refresh /></el-icon>
      </el-button>
      <el-button @click="handleExport" :loading="exporting">
        <el-icon><Download /></el-icon>
        导出
      </el-button>
    </div>

    <!-- 统计卡片 -->
    <div class="stats-grid">
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ formatNumber(stats.totalCalls) }}</div>
        <div class="stats-label">总调用次数</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ formatNumber(stats.totalTokens) }}</div>
        <div class="stats-label">总 Token 数</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">${{ formatNumber(stats.totalCost, 2) }}</div>
        <div class="stats-label">总成本</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ stats.avgLatency }}ms</div>
        <div class="stats-label">平均延迟</div>
      </el-card>
    </div>

    <!-- 日志列表 -->
    <el-card class="table-card" shadow="hover">
      <el-table
        :data="decoratedLogs"
        stripe
        border
        v-loading="loading"
        empty-text="暂无日志数据"
      >
        <!-- 后端返回的字段是 createdAt（以前这里写 timestamp，时间列一直空白） -->
        <el-table-column prop="createdAt" label="时间" width="170">
          <template #default="{ row }">
            {{ formatTime(row.createdAt || row.timestamp) }}
          </template>
        </el-table-column>
        <!-- 谁调用的：令牌 = 调用方应用/身份 -->
        <el-table-column prop="tokenName" label="调用方" width="140" show-overflow-tooltip>
          <template #default="{ row }">
            <span v-if="row.tokenName">{{ row.tokenName }}</span>
            <span v-else class="tag-empty">—</span>
          </template>
        </el-table-column>
        <el-table-column prop="model" label="模型" width="150" show-overflow-tooltip />
        <!-- 干什么：把 X-CDZL-Tag 解析成「应用 · 项目 · 阶段 · 集/章」 -->
        <el-table-column prop="tag" label="用途" min-width="260">
          <template #default="{ row }">
            <span v-if="row._purpose" class="usage-purpose" :title="`原始标签：${row.tag}`">
              <el-tag size="small" effect="plain" type="info" class="purpose-app">{{ row._purpose.app }}</el-tag>
              <span v-if="row._purpose.project" class="purpose-part">{{ row._purpose.project }}</span>
              <span v-if="row._purpose.stage" class="purpose-part">{{ row._purpose.stage }}</span>
              <span v-if="row._purpose.episode" class="purpose-part">{{ row._purpose.episode }}</span>
            </span>
            <span v-else class="tag-empty">未标注</span>
          </template>
        </el-table-column>
        <!-- 调用类型：图片按张计费，token 列显示张数 -->
        <el-table-column prop="type" label="类型" width="100">
          <template #default="{ row }">
            <el-tag
              size="small"
              effect="plain"
              :type="row.type === 'image' ? 'warning' : row.type === 'test' ? 'success' : row.type === 'grant' ? 'primary' : 'info'"
            >
              {{ logTypeName(row.type) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="promptTokens" label="输入 Token" width="100">
          <template #default="{ row }">
            <span v-if="row.type === 'image'">{{ row.imageCount || 1 }} 张</span>
            <span v-else>{{ formatNumber(row.promptTokens) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="completionTokens" label="输出 Token" width="100">
          <template #default="{ row }">
            <span v-if="row.type === 'image'" class="tag-empty">—</span>
            <span v-else>{{ formatNumber(row.completionTokens) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="cost" label="成本" width="100">
          <template #default="{ row }">
            ${{ (row.cost || 0).toFixed(4) }}
          </template>
        </el-table-column>
        <el-table-column prop="latencyMs" label="延迟" width="100">
          <template #default="{ row }">
            {{ row.latencyMs ? row.latencyMs + 'ms' : '-' }}
          </template>
        </el-table-column>
        <el-table-column prop="success" label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.success ? 'success' : 'danger'">
              {{ row.success ? '成功' : '失败' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="handleDetail(row)">
              <el-icon><View /></el-icon>
              详情
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-box">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :page-sizes="[20, 50, 100, 200]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </el-card>

    <!-- 详情对话框 -->
    <el-dialog
      v-model="detailVisible"
      title="调用详情"
      width="800px"
    >
      <el-descriptions :column="2" border v-if="currentLog">
        <el-descriptions-item label="请求 ID">{{ currentLog.id }}</el-descriptions-item>
        <el-descriptions-item label="时间">{{ formatTime(currentLog.createdAt) }}</el-descriptions-item>
        <el-descriptions-item label="调用方">
          {{ currentLog.tokenName || '—' }}
          <span v-if="currentLog.tokenId" class="detail-muted">（令牌 #{{ currentLog.tokenId }}）</span>
        </el-descriptions-item>
        <el-descriptions-item label="模型">{{ currentLog.model }}</el-descriptions-item>
        <el-descriptions-item label="用途" :span="2">
          <template v-if="currentLog._purpose">
            <el-tag size="small" effect="plain" type="info">{{ currentLog._purpose.app }}</el-tag>
            <span v-if="currentLog._purpose.project" class="detail-purpose-part">{{ currentLog._purpose.project }}</span>
            <span v-if="currentLog._purpose.stage" class="detail-purpose-part">{{ currentLog._purpose.stage }}</span>
            <span v-if="currentLog._purpose.episode" class="detail-purpose-part">{{ currentLog._purpose.episode }}</span>
            <span class="detail-muted detail-raw">原始标签：{{ currentLog.tag }}</span>
          </template>
          <span v-else class="tag-empty">未标注</span>
        </el-descriptions-item>
        <el-descriptions-item label="类型">{{ logTypeName(currentLog.type) }}</el-descriptions-item>
        <el-descriptions-item label="输入 Token">
          <span v-if="currentLog.type === 'image'">{{ currentLog.imageCount || 1 }} 张</span>
          <span v-else>{{ formatNumber(currentLog.promptTokens) }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="输出 Token">
          <span v-if="currentLog.type === 'image'" class="tag-empty">—</span>
          <span v-else>{{ formatNumber(currentLog.completionTokens) }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="成本">${{ (currentLog.cost || 0).toFixed(4) }}</el-descriptions-item>
        <el-descriptions-item label="延迟">{{ currentLog.latencyMs ? currentLog.latencyMs + 'ms' : '-' }}</el-descriptions-item>
        <el-descriptions-item label="状态">
          <el-tag :type="currentLog.success ? 'success' : 'danger'">
            {{ currentLog.success ? '成功' : '失败' }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="IP / 操作人">{{ currentLog.userIp || '—' }}</el-descriptions-item>
        <el-descriptions-item label="错误信息" :span="2" v-if="currentLog.errorMessage">
          <pre class="content-pre">{{ currentLog.errorMessage }}</pre>
        </el-descriptions-item>
      </el-descriptions>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import { Search, View, Refresh, Download } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'
import { fetchAllCustomModels } from '@/api/models'
import { listDramaProjects } from '@/api/drama'

// 模型列表（从 API 动态获取）
const models = ref<string[]>([])

const fetchModels = async () => {
  try {
    const list = await fetchAllCustomModels()
    models.value = list.map((m: any) => m.name).filter(Boolean)
  } catch (error) {
    ElMessage.error('获取模型列表失败')
  }
}

// 列表数据
const logs = ref([])
const loading = ref(false)
const searchQuery = ref('')
const dateRange = ref([])
const filterModel = ref('')
const filterStatus = ref('')
const currentPage = ref(1)
const pageSize = ref(50)
const total = ref(0)

// 统计数据
const stats = reactive({
  totalCalls: 0,
  totalTokens: 0,
  totalCost: 0,
  avgLatency: 0
})

// 导出状态
const exporting = ref(false)

// 详情对话框
const detailVisible = ref(false)
const currentLog = ref<any>(null)

// 格式化数字
const formatNumber = (num: number, decimals = 0) => {
  if (num >= 1000000) {
    return (num / 1000000).toFixed(decimals) + 'M'
  } else if (num >= 1000) {
    return (num / 1000).toFixed(decimals) + 'K'
  }
  return num?.toFixed(decimals) || '0'
}

// 日志类型名称
const logTypeName = (type?: string) => {
  const map: Record<string, string> = {
    chat: '对话',
    image: '图像',
    audio: '音频',
    video: '视频',
    embedding: '嵌入',
    multimodal: '多模态',
    test: '渠道测试',
    grant: '网关授权',
  }
  return map[type || 'chat'] || '对话'
}

// ---------- 用途解析：把 X-CDZL-Tag 变成人话 ----------
// 约定：drama:<项目>:<阶段>[:<分集>]（短剧工坊 llm.usage_tag 生成），channel:test=渠道测试
const STAGE_LABELS: Record<string, string> = {
  analyze: '原著分析',
  breakdown: '对标拆解',
  develop: '故事开发',
  write: '分集剧本',
  assets: '视觉设定',
  'image-prompts': '图片提示词',
  director: '导演定调',
  storyboard: '分镜与首帧',
  'video-prompts': '视频提示词',
  review: '成片审查',
  extract: '原著拆解',
  render: '渲染',
}

interface UsagePurpose {
  app: string
  project?: string
  stage?: string
  episode?: string
  raw: string
}

// 短剧项目 ID → 剧名（拿不到列表也不影响显示，退回项目 ID）
const projectTitles = ref<Record<string, string>>({})
const fetchProjectTitles = async () => {
  try {
    const res: any = await listDramaProjects()
    const map: Record<string, string> = {}
    for (const p of res?.projects || []) {
      if (p?.id && p?.title) map[p.id] = p.title
    }
    projectTitles.value = map
  } catch {
    // 侧车不可用或权限不足时沉默，用途列显示项目 ID
  }
}

const safeDecodePart = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

const formatEpisode = (ep: string) => {
  if (!ep) return ''
  const mEp = /^EP(\d+)$/i.exec(ep)
  if (mEp) return `第${parseInt(mEp[1], 10)}集`
  const mCh = /^ch(\d+)$/i.exec(ep)
  if (mCh) return `第${parseInt(mCh[1], 10)}章`
  return ep
}

const parseUsageTag = (tag?: string | null): UsagePurpose | null => {
  if (!tag) return null
  if (tag === 'channel:test') return { app: '渠道测试', raw: tag }
  const parts = tag.split(':')
  if (parts[0] === 'drama' && parts.length >= 3) {
    const pid = safeDecodePart(parts[1] || '')
    const stageId = parts[2] || ''
    const title = projectTitles.value[pid]
    return {
      app: '短剧工坊',
      project: title ? `《${title}》` : pid,
      stage: STAGE_LABELS[stageId] || stageId,
      episode: formatEpisode(safeDecodePart(parts.slice(3).join(':'))),
      raw: tag,
    }
  }
  // 其它应用/未知标签：原样显示
  return { app: tag, raw: tag }
}

// 表格行附上解析后的用途；项目名加载完成后自动重算
const decoratedLogs = computed(() =>
  (logs.value as any[]).map((row) => ({ ...row, _purpose: parseUsageTag(row.tag) })),
)

// 纯文本用途（导出 CSV / 其它地方用）
const purposeText = (tag?: string | null) => {
  const p = parseUsageTag(tag)
  if (!p) return ''
  return [p.app, p.project, p.stage, p.episode].filter(Boolean).join(' · ')
}

const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
}

// 获取日志列表（silent=true 时静默刷新：不显示 loading，失败也不弹错）
let logsFetching = false
const fetchLogs = async (silent = false) => {
  if (logsFetching) return
  logsFetching = true
  if (!silent) loading.value = true
  try {
    const res = await request.get('/models/logs/usage', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value,
        startDate: dateRange.value?.[0],
        endDate: dateRange.value?.[1],
        model: filterModel.value,
        status: filterStatus.value
      }
    })
    // cdzl-models 返回 { data: Log[], total, page, pageSize }
    const data = res
    logs.value = Array.isArray(data) ? data : (data?.data || data?.list || [])
    total.value = data?.total ?? logs.value.length
  } catch (error) {
    if (!silent) ElMessage.error('获取日志失败')
  } finally {
    logsFetching = false
    if (!silent) loading.value = false
  }
}

// 获取统计数据
const fetchStats = async (silent = false) => {
  try {
    const res = await request.get('/models/logs/usage/stats', {
      params: {
        startDate: dateRange.value?.[0],
        endDate: dateRange.value?.[1]
      }
    })
    const data = res
    // 后端返回 { totalRequests, totalTokens, totalCost, ... }，前端期望 { totalCalls, totalTokens, totalCost, avgLatency }
    Object.assign(stats, {
      totalCalls: data.totalRequests ?? 0,
      totalTokens: data.totalTokens ?? 0,
      totalCost: data.totalCost ?? 0,
      avgLatency: data.avgLatency ?? 0,
    })
  } catch (error) {
    if (!silent) ElMessage.error('获取统计失败')
  }
}

// ---------- 自动刷新：有应用在调模型时不用手动点刷新 ----------
const autoRefresh = ref(true)
const AUTO_REFRESH_MS = 5000
let pollTimer: number | undefined

const silentRefresh = () => {
  if (!autoRefresh.value || detailVisible.value) return
  if (document.visibilityState !== 'visible') return
  void fetchLogs(true)
  void fetchStats(true)
}

const startPolling = () => {
  stopPolling()
  pollTimer = window.setInterval(silentRefresh, AUTO_REFRESH_MS)
}

const stopPolling = () => {
  if (pollTimer !== undefined) {
    clearInterval(pollTimer)
    pollTimer = undefined
  }
}

// 从后台切回来时立刻补一次
const onVisibilityChange = () => {
  if (document.visibilityState === 'visible' && autoRefresh.value) {
    void fetchLogs(true)
    void fetchStats(true)
  }
}

// 导出 CSV
const handleExport = async () => {
  exporting.value = true
  try {
    // 获取所有数据（不分页）
    const res = await request.get('/models/logs/usage', {
      params: {
        page: 1,
        pageSize: 10000, // 最大导出量
        query: searchQuery.value,
        startDate: dateRange.value?.[0],
        endDate: dateRange.value?.[1],
        model: filterModel.value,
        status: filterStatus.value
      }
    })
    const data = res
    // 后端返回 { data, total, page, pageSize }，与列表接口保持一致
    const logsData = Array.isArray(data) ? data : (data?.data || data?.list || [])
    
    if (!logsData.length) {
      ElMessage.warning('没有可导出的数据')
      return
    }
    
    // 生成 CSV
    const headers = ['时间', '调用方', '模型', '用途', '原始标签', '类型', '输入Token/张数', '输出Token', '成本', '延迟(ms)', '状态']
    const rows = logsData.map((row: any) => [
      formatTime(row.createdAt || row.timestamp),
      row.tokenName || '',
      row.model || '',
      purposeText(row.tag),
      row.tag || '',
      logTypeName(row.type),
      row.type === 'image' ? `${row.imageCount || 1} 张` : (row.promptTokens || 0),
      row.completionTokens || 0,
      row.cost?.toFixed(4) || '0',
      row.latencyMs || 0,
      row.success ? '成功' : '失败'
    ])
    
    const csvContent = [headers, ...rows]
      .map(row => row.map((cell: string | number) => `"${cell}"`).join(','))
      .join('\n')
    
    // 下载文件
    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `使用日志_${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
    
    ElMessage.success(`导出成功，共 ${logsData.length} 条记录`)
  } catch (error) {
    ElMessage.error('导出失败')
  } finally {
    exporting.value = false
  }
}

// 搜索
const handleSearch = () => {
  currentPage.value = 1
  fetchLogs()
  fetchStats()
}

// 分页
const handleSizeChange = (val: number) => {
  pageSize.value = val
  currentPage.value = 1
  fetchLogs()
}

const handleCurrentChange = (val: number) => {
  currentPage.value = val
  fetchLogs()
}

// 查看详情
const handleDetail = (row: any) => {
  currentLog.value = row
  detailVisible.value = true
}

// 初始化
onMounted(() => {
  fetchModels()
  fetchProjectTitles()
  fetchLogs()
  fetchStats()
  startPolling()
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onUnmounted(() => {
  stopPolling()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<style lang="scss" scoped>
.usage-logs-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

// 筛选栏
.filter-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: nowrap;

  // Element Plus 的日期区间/下拉默认 width:100%，在 flex 里会各自霸占一整行
  :deep(.el-date-editor--daterange) {
    width: 280px;
    flex: 0 0 280px;
  }

  :deep(.el-select.f-model) {
    width: 180px;
    flex: 0 0 180px;
  }

  :deep(.el-select.f-status) {
    width: 120px;
    flex: 0 0 120px;
  }

  .search-box {
    margin-left: auto;
    width: 240px;
    flex: 0 1 240px;
    min-width: 150px;
  }

  :deep(.el-button) {
    flex: 0 0 auto;
  }
}

// 统计卡片
.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

.stats-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
  text-align: center;
  padding: 16px;

  .stats-value {
    font-size: 24px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 4px;
  }

  .stats-label {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.45);
  }
}

// 表格卡片
.table-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
}

.tag-empty {
  color: rgba(255, 255, 255, 0.3);
}

// 自动刷新开关
.auto-refresh-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
}

// 用途列：应用标签 + 项目/阶段/分集
.usage-purpose {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  line-height: 1.5;
}

.purpose-app {
  flex: none;
}

.purpose-part {
  color: rgba(255, 255, 255, 0.82);
  white-space: nowrap;
}

.detail-muted {
  color: rgba(255, 255, 255, 0.4);
  font-size: 12px;
  margin-left: 6px;
}

.detail-purpose-part {
  margin-left: 8px;
  color: rgba(255, 255, 255, 0.85);
}

.detail-raw {
  display: inline-block;
  margin-left: 14px;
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

// 分页
.pagination-box {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

// 内容预览
.content-pre {
  background: rgba(0, 0, 0, 0.3);
  padding: 12px;
  border-radius: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.75);
  overflow-x: auto;
  max-height: 200px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-all;
}

// 对话框样式
:deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);

  .el-dialog__header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  .el-dialog__title {
    color: #fff;
  }

  .el-dialog__body {
    padding: 20px;
  }

  .el-descriptions__label {
    color: rgba(255, 255, 255, 0.65);
  }

  .el-descriptions__content {
    color: rgba(255, 255, 255, 0.85);
  }
}

// 移动端适配
@media (max-width: 1100px) {
  .filter-bar {
    flex-wrap: wrap;

    .search-box {
      margin-left: 0;
      width: 100%;
      flex: 1 1 100%;
    }
  }
}

@media (max-width: 767px) {
  .filter-bar {
    :deep(.el-date-editor--daterange) {
      width: 100%;
      flex: 1 1 100%;
    }

    :deep(.el-select.f-model),
    :deep(.el-select.f-status) {
      width: calc(50% - 5px);
      flex: 1 1 calc(50% - 5px);
    }
  }

  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
