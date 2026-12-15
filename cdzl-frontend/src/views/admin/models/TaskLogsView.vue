<!--
  任务日志
  展示异步任务日志
-->
<template>
  <div class="task-logs-view">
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
      <el-select v-model="filterType" class="f-type" placeholder="任务类型" clearable @change="handleSearch">
        <el-option label="文本生成" value="text" />
        <el-option label="图像生成" value="image" />
        <el-option label="音频处理" value="audio" />
        <el-option label="视频处理" value="video" />
      </el-select>
      <el-select v-model="filterStatus" class="f-status" placeholder="状态" clearable @change="handleSearch">
        <el-option label="等待中" value="pending" />
        <el-option label="处理中" value="processing" />
        <el-option label="已完成" value="completed" />
        <el-option label="失败" value="failed" />
      </el-select>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索任务 ID 或用户..."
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
    </div>

    <!-- 统计卡片 -->
    <div class="stats-grid">
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ formatNumber(stats.totalTasks) }}</div>
        <div class="stats-label">总任务数</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ stats.pendingTasks }}</div>
        <div class="stats-label">等待中</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ stats.processingTasks }}</div>
        <div class="stats-label">处理中</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ stats.successRate }}%</div>
        <div class="stats-label">成功率</div>
      </el-card>
    </div>

    <!-- 日志列表 -->
    <el-card class="table-card" shadow="hover">
      <el-table
        :data="logs"
        stripe
        border
        v-loading="loading"
        empty-text="暂无任务日志"
      >
        <el-table-column prop="id" label="ID" width="80" />
        <el-table-column prop="createdAt" label="创建时间" width="180">
          <template #default="{ row }">
            {{ formatTime(row.createdAt) }}
          </template>
        </el-table-column>
        <el-table-column prop="tokenName" label="令牌名称" width="120" />
        <el-table-column prop="type" label="类型" width="100">
          <template #default="{ row }">
            <el-tag :type="getTypeTag(row.type)">{{ getTypeName(row.type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="model" label="模型" width="150" />
        <el-table-column prop="latencyMs" label="延迟" width="100">
          <template #default="{ row }">
            {{ row.latencyMs ? row.latencyMs + 'ms' : '-' }}
          </template>
        </el-table-column>
        <el-table-column prop="success" label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.success ? 'success' : 'danger'">{{ row.success ? '成功' : '失败' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right">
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
      title="任务详情"
      width="800px"
    >
      <el-descriptions :column="2" border v-if="currentLog">
        <el-descriptions-item label="任务 ID">{{ currentLog.taskId }}</el-descriptions-item>
        <el-descriptions-item label="创建时间">{{ formatTime(currentLog.timestamp) }}</el-descriptions-item>
        <el-descriptions-item label="用户">{{ currentLog.user }}</el-descriptions-item>
        <el-descriptions-item label="类型">{{ getTypeName(currentLog.type) }}</el-descriptions-item>
        <el-descriptions-item label="模型">{{ currentLog.model }}</el-descriptions-item>
        <el-descriptions-item label="状态">
          <el-tag :type="getStatusTag(currentLog.status)">{{ getStatusName(currentLog.status) }}</el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="进度">
          <el-progress :percentage="currentLog.progress" :status="getProgressStatus(currentLog.status)" />
        </el-descriptions-item>
        <el-descriptions-item label="耗时">{{ currentLog.duration ? currentLog.duration + 's' : '-' }}</el-descriptions-item>
        <el-descriptions-item label="请求参数" :span="2">
          <pre class="content-pre">{{ currentLog.params }}</pre>
        </el-descriptions-item>
        <el-descriptions-item label="响应结果" :span="2">
          <pre class="content-pre">{{ currentLog.result }}</pre>
        </el-descriptions-item>
        <el-descriptions-item label="错误信息" :span="2" v-if="currentLog.error">
          <pre class="content-pre error">{{ currentLog.error }}</pre>
        </el-descriptions-item>
      </el-descriptions>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { Search, View, Refresh } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'

// 列表数据
const logs = ref([])
const loading = ref(false)
const searchQuery = ref('')
const dateRange = ref([])
const filterType = ref('')
const filterStatus = ref('')
const currentPage = ref(1)
const pageSize = ref(50)
const total = ref(0)

// 统计数据
const stats = reactive({
  totalTasks: 0,
  pendingTasks: 0,
  processingTasks: 0,
  successRate: 0
})

// 详情对话框
const detailVisible = ref(false)
const currentLog = ref<any>(null)

// 获取类型标签
const getTypeTag = (type: string) => {
  const map: Record<string, string> = {
    text: '',
    image: 'success',
    audio: 'warning',
    video: 'danger'
  }
  return map[type] || 'info'
}

// 获取类型名称
const getTypeName = (type: string) => {
  const map: Record<string, string> = {
    text: '文本生成',
    image: '图像生成',
    audio: '音频处理',
    video: '视频处理'
  }
  return map[type] || type
}

// 获取状态标签
const getStatusTag = (status: string) => {
  const map: Record<string, string> = {
    pending: 'info',
    processing: 'warning',
    completed: 'success',
    failed: 'danger'
  }
  return map[status] || 'info'
}

// 获取状态名称
const getStatusName = (status: string) => {
  const map: Record<string, string> = {
    pending: '等待中',
    processing: '处理中',
    completed: '已完成',
    failed: '失败'
  }
  return map[status] || status
}

// 获取进度状态
const getProgressStatus = (status: string) => {
  if (status === 'completed') return 'success'
  if (status === 'failed') return 'exception'
  return undefined
}

// 格式化数字
const formatNumber = (num: number, decimals = 0) => {
  if (num >= 1000000) {
    return (num / 1000000).toFixed(decimals) + 'M'
  } else if (num >= 1000) {
    return (num / 1000).toFixed(decimals) + 'K'
  }
  return num?.toString() || '0'
}

// 格式化时间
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
    const res = await request.get('/models/logs/task', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value,
        startDate: dateRange.value?.[0],
        endDate: dateRange.value?.[1],
        type: filterType.value,
        status: filterStatus.value
      }
    })
    // cdzl-models 返回 { data: Log[], total, page, pageSize }
    const data = res
    logs.value = Array.isArray(data) ? data : (data?.list || [])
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
    const res = await request.get('/models/logs/task/stats', {
      params: {
        startDate: dateRange.value?.[0],
        endDate: dateRange.value?.[1]
      }
    })
    const data = res
    Object.assign(stats, data)
  } catch (error) {
    ElMessage.error('获取统计失败')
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
  fetchLogs()
  fetchStats()
})
</script>

<style lang="scss" scoped>
.task-logs-view {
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

  :deep(.el-select.f-type) {
    width: 140px;
    flex: 0 0 140px;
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

  &.error {
    color: #EF4444;
  }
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

    :deep(.el-select.f-type),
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
