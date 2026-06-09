<!--
  模型列表
  展示 2600+ 模型
-->
<template>
  <div class="models-list-view">
    <!-- 操作栏 -->
    <div class="action-bar">
      <div class="filter-group">
        <el-select v-model="filterType" placeholder="全部" clearable class="dark-select" style="width: 140px;">
          <el-option label="全部" value="" />
          <el-option label="对话" value="chat" />
          <el-option label="图像" value="image" />
          <el-option label="音频" value="audio" />
          <el-option label="视频" value="video" />
          <el-option label="嵌入" value="embedding" />
          <el-option label="多模态" value="multimodal" />
        </el-select>
      </div>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索模型名称..."
          clearable
          @clear="handleSearch"
          @keyup.enter="handleSearch"
          @input="handleSearchDebounced"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
      </div>
    </div>

    <!-- 模型统计 -->
    <div class="stats-bar">
      <el-tag type="info">共 {{ total }} 个模型</el-tag>
      <el-tag type="success">{{ enabledCount }} 个启用</el-tag>
      <el-tag type="warning">{{ disabledCount }} 个禁用</el-tag>
    </div>

    <!-- 模型列表 -->
    <el-card class="table-card" shadow="hover">
      <el-table
        :data="models"
        stripe
        border
        v-loading="loading"
        empty-text="暂无模型数据"
      >
        <el-table-column prop="name" label="模型名称" min-width="180" />
        <el-table-column prop="provider" label="提供商" width="120">
          <template #default="{ row }">
            <el-tag>{{ row.provider }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="type" label="类型" width="100">
          <template #default="{ row }">
            <el-tag :type="getTypeTag(row.type)">{{ getTypeName(row.type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="inputPrice" label="输入价格" width="120">
          <template #default="{ row }">
            ${{ row.inputPrice }}/1M tokens
          </template>
        </el-table-column>
        <el-table-column prop="outputPrice" label="输出价格" width="120">
          <template #default="{ row }">
            ${{ row.outputPrice }}/1M tokens
          </template>
        </el-table-column>
        <el-table-column prop="contextWindow" label="上下文窗口" width="120">
          <template #default="{ row }">
            {{ formatNumber(row.contextWindow) }}
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'info'" size="small">
              {{ row.status === 1 ? '启用' : '禁用' }}
            </el-tag>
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
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </el-card>

    <!-- 模型详情对话框 -->
    <el-dialog
      v-model="detailVisible"
      title="模型详情"
      width="700px"
    >
      <el-descriptions :column="2" border v-if="currentModel">
        <el-descriptions-item label="模型名称">{{ currentModel.name }}</el-descriptions-item>
        <el-descriptions-item label="提供商">{{ currentModel.provider }}</el-descriptions-item>
        <el-descriptions-item label="类型">{{ getTypeName(currentModel.type) }}</el-descriptions-item>
        <el-descriptions-item label="状态">
          <el-tag :type="currentModel.status === 1 ? 'success' : 'danger'">
            {{ currentModel.status === 1 ? '启用' : '禁用' }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="输入价格">${{ currentModel.inputPrice }}/1M tokens</el-descriptions-item>
        <el-descriptions-item label="输出价格">${{ currentModel.outputPrice }}/1M tokens</el-descriptions-item>
        <el-descriptions-item label="上下文窗口">{{ formatNumber(currentModel.contextWindow) }} tokens</el-descriptions-item>
        <el-descriptions-item label="最大输出">{{ formatNumber(currentModel.maxOutput) }} tokens</el-descriptions-item>
        <el-descriptions-item label="支持函数调用">
          <el-tag :type="currentModel.supportFunction ? 'success' : 'info'">
            {{ currentModel.supportFunction ? '支持' : '不支持' }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="支持流式输出">
          <el-tag :type="currentModel.supportStream ? 'success' : 'info'">
            {{ currentModel.supportStream ? '支持' : '不支持' }}
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="描述" :span="2">
          {{ currentModel.description || '暂无描述' }}
        </el-descriptions-item>
      </el-descriptions>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { Search, View } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@/api/request'

// 列表数据
const models = ref<any[]>([])
const loading = ref(false)
const searchQuery = ref('')
const filterType = ref('')
let searchTimer: ReturnType<typeof setTimeout> | null = null
const currentPage = ref(1)
const pageSize = ref(10)
const total = ref(0)

// 统计（从 API 获取全局数据）
const enabledCount = ref(0)
const disabledCount = ref(0)

// 详情对话框
const detailVisible = ref(false)
const currentModel = ref<any>(null)

// 获取类型标签
const getTypeTag = (type: string) => {
  const map: Record<string, string> = {
    text: '',
    image: 'success',
    audio: 'warning',
    multimodal: 'danger'
  }
  return map[type] || 'info'
}

// 获取类型名称
const getTypeName = (type: string) => {
  const map: Record<string, string> = {
    text: '文本生成',
    image: '图像生成',
    audio: '音频处理',
    multimodal: '多模态'
  }
  return map[type] || type
}

// 格式化数字
const formatNumber = (num: number) => {
  if (num >= 1000000) {
    return (num / 1000000).toFixed(0) + 'M'
  } else if (num >= 1000) {
    return (num / 1000).toFixed(0) + 'K'
  }
  return num?.toString() || '0'
}

// 获取模型列表
const fetchModels = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/models/models', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value || undefined,
        type: filterType.value || undefined
      }
    })
    // cdzl-models 返回 { data: [...], total, enabledCount, disabledCount }
    if (res && typeof res === 'object' && 'data' in res) {
      models.value = Array.isArray(res.data) ? res.data : []
      total.value = res.total ?? models.value.length
      enabledCount.value = res.enabledCount ?? 0
      disabledCount.value = res.disabledCount ?? 0
    } else {
      models.value = Array.isArray(res) ? res : []
      total.value = models.value.length
    }
  } catch (error) {
    console.error('获取模型列表失败:', error)
  } finally {
    loading.value = false
  }
}

// 搜索（防抖）
const handleSearchDebounced = () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    currentPage.value = 1
    fetchModels()
  }, 300)
}

const handleSearch = () => {
  if (searchTimer) clearTimeout(searchTimer)
  currentPage.value = 1
  fetchModels()
}

// 重置筛选
const resetFilters = () => {
  searchQuery.value = ''
  filterType.value = ''
  currentPage.value = 1
  fetchModels()
}

// 分页
const handleSizeChange = (val: number) => {
  pageSize.value = val
  fetchModels()
}

const handleCurrentChange = (val: number) => {
  currentPage.value = val
  fetchModels()
}

// 状态变更（后端暂无 PUT 接口，已改为只读 Tag 展示）
// const handleStatusChange = async (row: any) => { ... }

// 查看详情
const handleDetail = (row: any) => {
  currentModel.value = row
  detailVisible.value = true
}

// 监听筛选条件变化
watch([filterType], () => {
  currentPage.value = 1
  fetchModels()
})

// 初始化
onMounted(() => {
  fetchModels()
})
</script>

<style lang="scss" scoped>
.models-list-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

// 操作栏
.action-bar {
  display: flex;
  align-items: center;
  gap: 12px;

  .filter-group {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }

  .search-box {
    margin-left: auto;
    width: 300px;
  }
}

// 修复深色主题下 el-select / el-input placeholder 颜色
:deep(.el-select),
:deep(.el-input) {
  --el-text-color-placeholder: rgba(255, 255, 255, 0.45);
  --el-select-placeholder-color: rgba(255, 255, 255, 0.45);
  --el-input-placeholder-color: rgba(255, 255, 255, 0.45);
}

.dark-select {
  :deep(.el-select__placeholder),
  :deep(.el-select__selected-item span) {
    color: rgba(255, 255, 255, 0.85) !important;
  }
  :deep(.el-input__wrapper) {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
  }
  :deep(.el-select__caret) {
    color: rgba(255, 255, 255, 0.55);
  }
  // 修复下拉菜单白色背景
  :deep(.el-select-dropdown) {
    background: #1E1B4B;
    border: 1px solid rgba(255, 255, 255, 0.1);
  }
  :deep(.el-select-dropdown__item) {
    color: rgba(255, 255, 255, 0.85);
    &:hover, &.is-hovering {
      background: rgba(99, 102, 241, 0.2);
    }
    &.is-selected {
      color: #A5B4FC;
      font-weight: 500;
    }
  }
}

// 统计栏
.stats-bar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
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
  font-size: 13px;

  .el-table__header th {
    font-weight: 500;
    font-size: 12px;
    padding: 6px 0;
  }

  .el-table__body td {
    padding: 4px 0;
  }
}

// 分页
.pagination-box {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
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
@media (max-width: 767px) {
  .action-bar {
    flex-direction: column;
    align-items: stretch;

    .filter-group {
      width: 100%;
    }

    .search-box {
      width: 100%;
      margin-left: 0;
    }
  }

  .pagination-box {
    justify-content: center;
  }
}
</style>
