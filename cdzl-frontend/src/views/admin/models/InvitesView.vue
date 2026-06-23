<!--
  邀请管理
  邀请码列表、生成、统计
-->
<template>
  <div class="invites-view">
    <!-- 操作栏 -->
    <div class="action-bar">
      <el-button type="primary" @click="handleGenerate">
        <el-icon><Promotion /></el-icon>
        生成邀请码
      </el-button>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索邀请码..."
          clearable
          @clear="handleSearch"
          @keyup.enter="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
      </div>
      <el-button circle @click="fetchInvites" :loading="loading">
        <el-icon><Refresh /></el-icon>
      </el-button>
    </div>

    <!-- 统计卡片 -->
    <el-row :gutter="16">
      <el-col :xs="12" :sm="8">
        <el-card class="stat-mini" shadow="hover">
          <div class="stat-mini-icon">
            <el-icon :size="24" color="#A5B4FC"><Key /></el-icon>
          </div>
          <div>
            <div class="stat-mini-value">{{ stats.totalCodes }}</div>
            <div class="stat-mini-label">邀请码总数</div>
          </div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="8">
        <el-card class="stat-mini" shadow="hover">
          <div class="stat-mini-icon">
            <el-icon :size="24" color="#67C23A"><UserFilled /></el-icon>
          </div>
          <div>
            <div class="stat-mini-value">{{ stats.totalInvited }}</div>
            <div class="stat-mini-label">已邀请人数</div>
          </div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="8">
        <el-card class="stat-mini" shadow="hover">
          <div class="stat-mini-icon">
            <el-icon :size="24" color="#E6A23C"><Present /></el-icon>
          </div>
          <div>
            <div class="stat-mini-value">{{ formatReward(stats.totalReward) }}</div>
            <div class="stat-mini-label">奖励总额度</div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 邀请码列表 -->
    <el-card class="table-card" shadow="hover">
      <el-table
        :data="invites"
        stripe
        border
        v-loading="loading"
        empty-text="暂无邀请码"
      >
        <el-table-column prop="code" label="邀请码" width="180">
          <template #default="{ row }">
            <div class="code-cell">
              <code>{{ row.code }}</code>
              <el-button type="primary" link size="small" @click="handleCopy(row.code)">
                <el-icon><CopyDocument /></el-icon>
              </el-button>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
              {{ row.status === 'active' ? '可用' : '已使用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="usedBy" label="使用者" width="150">
          <template #default="{ row }">
            <span v-if="row.usedBy">{{ row.usedBy }}</span>
            <span v-else class="text-muted">-</span>
          </template>
        </el-table-column>
        <el-table-column prop="reward" label="奖励额度" width="120">
          <template #default="{ row }">
            <span class="reward-text">{{ formatReward(row.reward) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="createdAt" label="创建时间" width="180">
          <template #default="{ row }">
            {{ formatTime(row.createdAt) }}
          </template>
        </el-table-column>
        <el-table-column prop="usedAt" label="使用时间" width="180">
          <template #default="{ row }">
            {{ row.usedAt ? formatTime(row.usedAt) : '-' }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button
              type="danger"
              link
              size="small"
              @click="handleDelete(row)"
              :disabled="row.status === 'used'"
            >
              <el-icon><Delete /></el-icon>
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页 -->
      <div class="pagination-box">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :page-sizes="[20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </el-card>

    <!-- 生成弹窗 -->
    <el-dialog
      v-model="generateVisible"
      title="生成邀请码"
      width="450px"
    >
      <el-form
        ref="generateFormRef"
        :model="generateForm"
        :rules="generateRules"
        label-width="100px"
      >
        <el-form-item label="生成数量" prop="count">
          <el-input-number
            v-model="generateForm.count"
            :min="1"
            :max="100"
            :step="5"
          />
        </el-form-item>
        <el-form-item label="奖励额度" prop="reward">
          <el-input-number
            v-model="generateForm.reward"
            :min="0"
            :max="100000"
            :step="1000"
          />
          <div class="form-hint">邀请人和被邀请人各获得此额度</div>
        </el-form-item>
        <el-form-item label="备注">
          <el-input
            v-model="generateForm.remark"
            type="textarea"
            :rows="2"
            placeholder="可选"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="generateVisible = false">取消</el-button>
        <el-button type="primary" @click="handleGenerateSubmit" :loading="generating">
          生成
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { Promotion, Search, CopyDocument, Delete, Key, UserFilled, Present, Refresh } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import request from '@/api/request'
import { logAudit } from '@/utils/audit-log'

// 列表数据
const invites = ref([])
const loading = ref(false)
const searchQuery = ref('')
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)

// 统计
const stats = reactive({
  totalCodes: 0,
  totalInvited: 0,
  totalReward: 0
})

// 生成弹窗
const generateVisible = ref(false)
const generating = ref(false)
const generateFormRef = ref<FormInstance>()
const generateForm = reactive({
  count: 10,
  reward: 1000,
  remark: ''
})

const generateRules: FormRules = {
  count: [{ required: true, message: '请输入数量', trigger: 'blur' }],
  reward: [{ required: true, message: '请输入奖励额度', trigger: 'blur' }]
}

// 格式化时间
const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

// 格式化奖励
const formatReward = (val: number) => {
  if (!val) return '0'
  if (val >= 1000000) return (val / 1000000).toFixed(1) + 'M'
  if (val >= 1000) return (val / 1000).toFixed(1) + 'K'
  return val.toString()
}

// 复制
const handleCopy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('已复制到剪贴板')
  } catch {}
}

// 获取列表
const fetchInvites = async () => {
  loading.value = true
  try {
    const res = await request.get('/models/invites', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value
      }
    })
    const data = res
    invites.value = Array.isArray(data) ? data : (data?.list || data?.items || [])
    total.value = data?.total ?? invites.value.length
  } catch (error) {
    ElMessage.error('获取邀请码列表失败')
  } finally {
    loading.value = false
  }
}

// 获取统计
const fetchStats = async () => {
  try {
    const res = await request.get('/models/invites/stats')
    const data = res
    if (data) {
      stats.totalCodes = data.totalCodes || 0
      stats.totalInvited = data.totalInvited || 0
      stats.totalReward = data.totalReward || 0
    }
  } catch {}
}

// 搜索
const handleSearch = () => {
  currentPage.value = 1
  fetchInvites()
}

// 分页
const handleSizeChange = (val: number) => {
  pageSize.value = val
  currentPage.value = 1
  fetchInvites()
}

const handleCurrentChange = (val: number) => {
  currentPage.value = val
  fetchInvites()
}

// 打开生成弹窗
const handleGenerate = () => {
  generateForm.count = 10
  generateForm.reward = 1000
  generateForm.remark = ''
  generateVisible.value = true
}

// 提交生成
const handleGenerateSubmit = async () => {
  if (!generateFormRef.value) return
  await generateFormRef.value.validate(async (valid) => {
    if (!valid) return

    generating.value = true
    try {
      await request.post('/models/invites/generate', generateForm)
      ElMessage.success(`成功生成 ${generateForm.count} 个邀请码`)
      logAudit({ module: 'invites', action: 'create', targetName: `批量生成 x${generateForm.count}` })
      generateVisible.value = false
      fetchInvites()
      fetchStats()
    } catch (error) {
      ElMessage.error('生成失败，请重试')
    } finally {
      generating.value = false
    }
  })
}

// 删除
const handleDelete = async (row: any) => {
  try {
    await ElMessageBox.confirm('确定要删除该邀请码吗？', '提示', { type: 'warning' })
    await request.delete(`/models/invites/${row.id}`)
    ElMessage.success('删除成功')
    logAudit({ module: 'invites', action: 'delete', targetName: row.code, targetId: row.id })
    fetchInvites()
    fetchStats()
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error('删除失败，请重试')
    }
  }
}

onMounted(() => {
  fetchInvites()
  fetchStats()
})
</script>

<style lang="scss" scoped>
.invites-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

// 操作栏
.action-bar {
  display: flex;
  align-items: center;
  gap: 12px;

  .search-box {
    margin-left: auto;
    width: 300px;
  }
}

// 统计小卡片
.stat-mini {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);

  :deep(.el-card__body) {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 16px;
  }

  .stat-mini-icon {
    width: 48px;
    height: 48px;
    border-radius: 10px;
    background: rgba(99, 102, 241, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .stat-mini-value {
    font-size: 24px;
    font-weight: 700;
    color: #fff;
    font-variant-numeric: tabular-nums;
  }

  .stat-mini-label {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.5);
  }
}

// 表格卡片
.table-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
}

// 码值单元格
.code-cell {
  display: flex;
  align-items: center;
  gap: 8px;

  code {
    background: rgba(255, 255, 255, 0.06);
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 13px;
    color: #A5B4FC;
    font-family: monospace;
  }
}

.reward-text {
  font-weight: 600;
  color: #E6A23C;
}

.text-muted {
  color: rgba(255, 255, 255, 0.3);
}

// 分页
.pagination-box {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.form-hint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
  margin-top: 4px;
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
}

// 对话框样式
:deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);

  .el-dialog__title { color: #fff; }
  .el-form-item__label { color: rgba(255, 255, 255, 0.75); }

  .el-input__wrapper,
  .el-textarea__inner {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
  }
}

// 移动端适配
@media (max-width: 767px) {
  .action-bar {
    flex-wrap: wrap;

    .search-box {
      width: 100%;
      margin-left: 0;
    }
  }
}
</style>
