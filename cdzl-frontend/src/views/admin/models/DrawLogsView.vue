<!--
  绘图日志
  展示图像生成日志
-->
<template>
  <div class="draw-logs-view">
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
          v-for="model in imageModels"
          :key="model"
          :label="model"
          :value="model"
        />
      </el-select>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索用户..."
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
        <div class="stats-value">{{ formatNumber(stats.totalImages) }}</div>
        <div class="stats-label">出图请求次数</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">${{ formatNumber(stats.totalCost, 2) }}</div>
        <div class="stats-label">总成本</div>
      </el-card>
      <el-card class="stats-card" shadow="hover">
        <div class="stats-value">{{ stats.avgTime }}s</div>
        <div class="stats-label">平均生成时间</div>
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
        empty-text="暂无绘图日志"
      >
        <el-table-column prop="createdAt" label="时间" width="180">
          <template #default="{ row }">
            {{ formatTime(row.createdAt) }}
          </template>
        </el-table-column>
        <el-table-column prop="tokenName" label="令牌名称" width="110" show-overflow-tooltip />
        <el-table-column prop="model" label="模型" width="170" show-overflow-tooltip />
        <el-table-column prop="imageCount" label="张数" width="70" />
        <el-table-column prop="tag" label="来源" min-width="130" show-overflow-tooltip>
          <template #default="{ row }">{{ row.tag || '-' }}</template>
        </el-table-column>
        <el-table-column prop="cost" label="成本" width="95">
          <template #default="{ row }">
            ${{ (row.cost || 0).toFixed(4) }}
          </template>
        </el-table-column>
        <el-table-column prop="latencyMs" label="延迟" width="95">
          <template #default="{ row }">
            {{ row.latencyMs ? (row.latencyMs / 1000).toFixed(1) + 's' : '-' }}
          </template>
        </el-table-column>
        <el-table-column prop="success" label="状态" width="80">
          <template #default="{ row }">
            <el-tag :type="row.success ? 'success' : 'danger'">
              {{ row.success ? '成功' : '失败' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="errorMessage" label="失败原因" min-width="220" show-overflow-tooltip>
          <template #default="{ row }">
            <span :style="row.errorMessage ? 'color:#f56c6c' : ''">{{ row.errorMessage || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="95" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="handlePreview(row)">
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

    <!-- 调用详情对话框（网关只存文本与计费日志，不存图片文件本身） -->
    <el-dialog
      v-model="previewVisible"
      title="出图调用详情"
      width="760px"
    >
      <div class="preview-content" v-if="currentLog">
        <el-descriptions :column="2" border class="preview-info">
          <el-descriptions-item label="时间">{{ formatTime(currentLog.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="模型">{{ currentLog.model }}</el-descriptions-item>
          <el-descriptions-item label="令牌">{{ currentLog.tokenName }}</el-descriptions-item>
          <el-descriptions-item label="成功张数">{{ currentLog.imageCount ?? 0 }}</el-descriptions-item>
          <el-descriptions-item label="成本">${{ (currentLog.cost || 0).toFixed(4) }}</el-descriptions-item>
          <el-descriptions-item label="耗时">{{ currentLog.latencyMs ? (currentLog.latencyMs / 1000).toFixed(2) + 's' : '-' }}</el-descriptions-item>
          <el-descriptions-item label="HTTP 状态码">{{ currentLog.statusCode ?? '-' }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="currentLog.success ? 'success' : 'danger'">
              {{ currentLog.success ? '成功' : '失败' }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="来源标签" :span="2">{{ currentLog.tag || '-' }}</el-descriptions-item>
          <el-descriptions-item v-if="currentLog.errorMessage" label="失败原因" :span="2">
            <span style="color:#f56c6c; word-break:break-all">{{ currentLog.errorMessage }}</span>
          </el-descriptions-item>
        </el-descriptions>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { Search, View, Refresh } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'
import { fetchAllCustomModels } from '@/api/models'

// 图像模型（从 API 动态获取）
const imageModels = ref<string[]>([])

const fetchImageModels = async () => {
  try {
    const list = await fetchAllCustomModels({ type: 'image' })
    imageModels.value = list.map((m: any) => m.name).filter(Boolean)
  } catch (error) {
    ElMessage.error('获取图像模型列表失败')
  }
}

// 列表数据
const logs = ref([])
const loading = ref(false)
const searchQuery = ref('')
const dateRange = ref([])
const filterModel = ref('')
const currentPage = ref(1)
const pageSize = ref(50)
const total = ref(0)

// 统计数据
const stats = reactive({
  totalImages: 0,
  totalCost: 0,
  avgTime: 0,
  successRate: 0
})

// 预览对话框
const previewVisible = ref(false)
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
    const res = await request.get('/models/logs/draw', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value,
        startDate: dateRange.value?.[0],
        endDate: dateRange.value?.[1],
        model: filterModel.value
      }
    })
    // cdzl-models 返回 { data: Log[], total, page, pageSize }（与使用日志一致）
    const data: any = res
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
    const res = await request.get('/models/logs/draw/stats', {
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

// 预览图片
const handlePreview = (row: any) => {
  currentLog.value = row
  previewVisible.value = true
}

// 初始化
onMounted(() => {
  fetchImageModels()
  fetchLogs()
  fetchStats()
})
</script>

<style lang="scss" scoped>
.draw-logs-view {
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

// 预览内容
.preview-content {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.preview-image {
  width: 100%;
  max-height: 400px;
  overflow: hidden;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.3);

  .el-image {
    width: 100%;
    height: 100%;
  }

  .image-error {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 200px;
    color: rgba(255, 255, 255, 0.45);

    .el-icon {
      font-size: 48px;
      margin-bottom: 8px;
    }
  }
}

.preview-info {
  :deep(.el-descriptions__label) {
    color: rgba(255, 255, 255, 0.65);
  }

  :deep(.el-descriptions__content) {
    color: rgba(255, 255, 255, 0.85);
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

    :deep(.el-select.f-model) {
      width: 100%;
      flex: 1 1 100%;
    }
  }

  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
