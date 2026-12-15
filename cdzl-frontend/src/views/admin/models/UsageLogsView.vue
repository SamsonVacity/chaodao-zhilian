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
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索用户或模型..."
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
        :data="logs"
        stripe
        border
        v-loading="loading"
        empty-text="暂无日志数据"
      >
        <!-- 后端返回的字段是 createdAt（以前这里写 timestamp，时间列一直空白） -->
        <el-table-column prop="createdAt" label="时间" width="180">
          <template #default="{ row }">
            {{ formatTime(row.createdAt || row.timestamp) }}
          </template>
        </el-table-column>
        <el-table-column prop="tokenName" label="令牌名称" width="120" />
        <!-- 来源标签：调用方在 X-CDZL-Tag 里给的「哪个应用/项目/阶段」，没有就留空 -->
        <el-table-column prop="tag" label="来源" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">
            <span v-if="row.tag">{{ row.tag }}</span>
            <span v-else class="tag-empty">—</span>
          </template>
        </el-table-column>
        <el-table-column prop="model" label="模型" width="150" />
        <!-- 调用类型：图片按张计费，token 列显示张数 -->
        <el-table-column prop="type" label="类型" width="90">
          <template #default="{ row }">
            <el-tag
              size="small"
              effect="plain"
              :type="row.type === 'image' ? 'warning' : row.type === 'test' ? 'success' : 'info'"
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
        <el-descriptions-item label="令牌名称">{{ currentLog.tokenName }}</el-descriptions-item>
        <el-descriptions-item label="模型">{{ currentLog.model }}</el-descriptions-item>
        <el-descriptions-item label="类型">{{ logTypeName(currentLog.type) }}</el-descriptions-item>
        <el-descriptions-item label="来源标签" v-if="currentLog.tag">{{ currentLog.tag }}</el-descriptions-item>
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
        <el-descriptions-item label="IP 地址">{{ currentLog.userIp }}</el-descriptions-item>
        <el-descriptions-item label="错误信息" :span="2" v-if="currentLog.errorMessage">
          <pre class="content-pre">{{ currentLog.errorMessage }}</pre>
        </el-descriptions-item>
      </el-descriptions>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { Search, View, Refresh, Download } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'
import { fetchAllCustomModels } from '@/api/models'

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
  }
  return map[type || 'chat'] || '对话'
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

// 获取日志列表
const fetchLogs = async () => {
  loading.value = true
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
    ElMessage.error('获取日志失败')
  } finally {
    loading.value = false
  }
}

// 获取统计数据
const fetchStats = async () => {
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
    ElMessage.error('获取统计失败')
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
    const headers = ['时间', '令牌名称', '模型', '类型', '输入Token/张数', '输出Token', '成本', '延迟(ms)', '状态']
    const rows = logsData.map((row: any) => [
      formatTime(row.createdAt || row.timestamp),
      row.tokenName || '',
      row.model || '',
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
  fetchLogs()
  fetchStats()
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
