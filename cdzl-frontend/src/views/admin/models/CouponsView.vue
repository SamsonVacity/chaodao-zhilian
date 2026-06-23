<!--
  优惠券管理
  批量生成、列表、兑换记录
-->
<template>
  <div class="coupons-view">
    <!-- 操作栏 -->
    <div class="action-bar">
      <el-button type="primary" @click="handleGenerate">
        <el-icon><Tickets /></el-icon>
        批量生成
      </el-button>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索优惠券码..."
          clearable
          @clear="handleSearch"
          @keyup.enter="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
      </div>
      <el-select v-model="statusFilter" placeholder="状态筛选" clearable @change="handleSearch">
        <el-option label="全部" value="" />
        <el-option label="未使用" :value="1" />
        <el-option label="已使用" :value="2" />
        <el-option label="已过期" :value="3" />
      </el-select>
      <el-button circle @click="fetchCoupons" :loading="loading">
        <el-icon><Refresh /></el-icon>
      </el-button>
    </div>

    <!-- 统计卡片 -->
    <el-row :gutter="16">
      <el-col :xs="12" :sm="6">
        <el-card class="stat-mini" shadow="hover">
          <div class="stat-mini-value">{{ stats.total }}</div>
          <div class="stat-mini-label">总数</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="6">
        <el-card class="stat-mini" shadow="hover">
          <div class="stat-mini-value text-success">{{ stats.unused }}</div>
          <div class="stat-mini-label">未使用</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="6">
        <el-card class="stat-mini" shadow="hover">
          <div class="stat-mini-value text-info">{{ stats.used }}</div>
          <div class="stat-mini-label">已使用</div>
        </el-card>
      </el-col>
      <el-col :xs="12" :sm="6">
        <el-card class="stat-mini" shadow="hover">
          <div class="stat-mini-value text-warning">{{ stats.expired }}</div>
          <div class="stat-mini-label">已过期</div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 优惠券列表 -->
    <el-card class="table-card" shadow="hover">
      <el-table
        :data="coupons"
        stripe
        border
        v-loading="loading"
        empty-text="暂无优惠券"
      >
        <el-table-column prop="code" label="优惠券码" width="180">
          <template #default="{ row }">
            <div class="code-cell">
              <code>{{ row.code }}</code>
              <el-button type="primary" link size="small" @click="handleCopy(row.code)">
                <el-icon><CopyDocument /></el-icon>
              </el-button>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="type" label="类型" width="100">
          <template #default="{ row }">
            <el-tag :type="row.type === 'amount' ? 'primary' : 'success'" size="small">
              {{ row.type === 'amount' ? '固定金额' : '百分比' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="value" label="面值" width="120">
          <template #default="{ row }">
            <span class="value-text">
              {{ row.type === 'amount' ? '$' + row.value : row.value + '%' }}
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="usedCount" label="已用/上限" width="120">
          <template #default="{ row }">
            {{ row.usedCount }} / {{ row.maxUse }}
          </template>
        </el-table-column>
        <el-table-column prop="expiredTime" label="过期时间" width="180">
          <template #default="{ row }">
            {{ row.expiredTime ? formatTime(new Date(row.expiredTime * 1000).toISOString()) : '永不过期' }}
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="getCouponStatusType(row)" size="small">
              {{ getCouponStatusLabel(row) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="createdAt" label="创建时间" width="180">
          <template #default="{ row }">
            {{ formatTime(row.createdAt) }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button type="danger" link size="small" @click="handleDelete(row)">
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
          :page-sizes="[20, 50, 100, 200]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </el-card>

    <!-- 批量生成弹窗 -->
    <el-dialog
      v-model="generateVisible"
      title="批量生成优惠券"
      width="500px"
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
            :max="1000"
            :step="10"
          />
        </el-form-item>
        <el-form-item label="优惠券类型" prop="type">
          <el-radio-group v-model="generateForm.type">
            <el-radio value="amount">固定金额</el-radio>
            <el-radio value="percent">百分比</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="面值" prop="value">
          <el-input-number
            v-model="generateForm.value"
            :min="1"
            :max="generateForm.type === 'percent' ? 100 : 100000"
            :step="generateForm.type === 'percent' ? 5 : 100"
          />
          <span class="form-hint">
            {{ generateForm.type === 'percent' ? '%' : ' (额度单位)' }}
          </span>
        </el-form-item>
        <el-form-item label="每张可用次数" prop="maxUse">
          <el-input-number
            v-model="generateForm.maxUse"
            :min="1"
            :max="1000"
          />
        </el-form-item>
        <el-form-item label="过期时间">
          <el-date-picker
            v-model="generateForm.expireTime"
            type="datetime"
            placeholder="留空表示永不过期"
            format="YYYY-MM-DD HH:mm:ss"
            value-format="YYYY-MM-DD HH:mm:ss"
          />
        </el-form-item>
        <el-form-item label="备注">
          <el-input
            v-model="generateForm.remark"
            type="textarea"
            :rows="2"
            placeholder="可选，用于标识这批优惠券"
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

    <!-- 生成的优惠券码对话框 -->
    <el-dialog
      v-model="showGeneratedCodes"
      title="优惠券生成成功"
      width="500px"
    >
      <div class="generated-codes-content">
        <p class="success-text">成功生成 {{ generatedCodes.length }} 张优惠券</p>
        <div class="codes-list">
          <div v-for="(code, index) in generatedCodes" :key="index" class="code-item">
            <code>{{ code }}</code>
            <el-button type="primary" link size="small" @click="handleCopyCode(code)">
              <el-icon><CopyDocument /></el-icon>
            </el-button>
          </div>
        </div>
        <el-button type="primary" @click="handleCopyAllCodes" class="copy-all-btn">
          <el-icon><CopyDocument /></el-icon>
          复制全部
        </el-button>
      </div>
      <template #footer>
        <el-button @click="showGeneratedCodes = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { Tickets, Search, CopyDocument, Delete, Refresh } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import request from '@/api/request'
import { logAudit } from '@/utils/audit-log'

// 列表数据
const coupons = ref([])
const loading = ref(false)
const searchQuery = ref('')
const statusFilter = ref('')
const currentPage = ref(1)
const pageSize = ref(50)
const total = ref(0)

// 统计
const stats = reactive({
  total: 0,
  unused: 0,
  used: 0,
  expired: 0
})

// 生成弹窗
const generateVisible = ref(false)
const generating = ref(false)
const generateFormRef = ref<FormInstance>()
const generateForm = reactive({
  count: 10,
  type: 'amount' as 'amount' | 'percent',
  value: 1000,
  maxUse: 1,
  expireTime: '',
  remark: ''
})

// 生成的优惠券码
const showGeneratedCodes = ref(false)
const generatedCodes = ref<string[]>([])

// 复制优惠券码
const handleCopyCode = async (code: string) => {
  try {
    await navigator.clipboard.writeText(code)
    ElMessage.success('已复制')
  } catch {
    ElMessage.error('复制失败')
  }
}

// 复制所有优惠券码
const handleCopyAllCodes = async () => {
  try {
    await navigator.clipboard.writeText(generatedCodes.value.join('\n'))
    ElMessage.success('已复制全部优惠券码')
  } catch {
    ElMessage.error('复制失败')
  }
}

const generateRules: FormRules = {
  count: [{ required: true, message: '请输入数量', trigger: 'blur' }],
  type: [{ required: true, message: '请选择类型', trigger: 'change' }],
  value: [{ required: true, message: '请输入面值', trigger: 'blur' }],
  maxUse: [{ required: true, message: '请输入可用次数', trigger: 'blur' }]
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

// 状态判断
const getCouponStatusType = (row: any): '' | 'success' | 'info' | 'warning' | 'danger' => {
  if (row.expireTime && new Date(row.expireTime) < new Date()) return 'warning'
  if (row.usedCount >= row.maxUse) return 'info'
  return 'success'
}

const getCouponStatusLabel = (row: any) => {
  if (row.expireTime && new Date(row.expireTime) < new Date()) return '已过期'
  if (row.usedCount >= row.maxUse) return '已用完'
  return '可用'
}

// 复制
const handleCopy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('已复制到剪贴板')
  } catch {}
}

// 获取列表
const fetchCoupons = async () => {
  loading.value = true
  try {
    const res = await request.get('/models/coupons', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value,
        status: statusFilter.value
      }
    })
    const data = res
    coupons.value = Array.isArray(data) ? data : (data?.list || data?.items || [])
    total.value = data?.total ?? coupons.value.length
  } catch (error) {
    ElMessage.error('获取优惠券列表失败')
  } finally {
    loading.value = false
  }
}

// 获取统计
const fetchStats = async () => {
  try {
    const res = await request.get('/models/coupons/stats')
    const data = res
    if (data) {
      stats.total = data.total || 0
      stats.unused = data.unused || 0
      stats.used = data.used || 0
      stats.expired = data.expired || 0
    }
  } catch {}
}

// 搜索
const handleSearch = () => {
  currentPage.value = 1
  fetchCoupons()
}

// 分页
const handleSizeChange = (val: number) => {
  pageSize.value = val
  currentPage.value = 1
  fetchCoupons()
}

const handleCurrentChange = (val: number) => {
  currentPage.value = val
  fetchCoupons()
}

// 打开生成弹窗
const handleGenerate = () => {
  generateForm.count = 10
  generateForm.type = 'amount'
  generateForm.value = 1000
  generateForm.maxUse = 1
  generateForm.expireTime = ''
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
      const expiredTime = generateForm.expireTime
        ? Math.floor(new Date(generateForm.expireTime).getTime() / 1000)
        : -1
      const payload = {
        count: generateForm.count,
        type: generateForm.type,
        value: generateForm.value,
        maxUse: generateForm.maxUse,
        expiredTime,
        remark: generateForm.remark,
      }
      const res = await request.post('/models/coupons/batch', payload)
      const data = res
      const codes = data?.codes || []
      
      if (codes.length > 0) {
        // 显示生成的优惠券码
        generatedCodes.value = codes
        showGeneratedCodes.value = true
      } else {
        ElMessage.success(`成功生成 ${generateForm.count} 张优惠券`)
      }
      
      generateVisible.value = false
      logAudit({ module: 'coupons', action: 'create', targetName: `批量生成 x${generateForm.count}` })
      fetchCoupons()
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
    await ElMessageBox.confirm('确定要删除该优惠券吗？', '提示', { type: 'warning' })
    await request.delete(`/models/coupons/${row.id}`)
    ElMessage.success('删除成功')
    logAudit({ module: 'coupons', action: 'delete', targetName: row.code, targetId: row.id })
    fetchCoupons()
    fetchStats()
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error('删除失败，请重试')
    }
  }
}

onMounted(() => {
  fetchCoupons()
  fetchStats()
})
</script>

<style lang="scss" scoped>
.coupons-view {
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
    flex: 1;
    max-width: 300px;
  }
}

// 统计小卡片
.stat-mini {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
  text-align: center;

  :deep(.el-card__body) {
    padding: 16px;
  }

  .stat-mini-value {
    font-size: 24px;
    font-weight: 700;
    color: #fff;
    font-variant-numeric: tabular-nums;

    &.text-success { color: #22c55e; }
    &.text-info { color: #3b82f6; }
    &.text-warning { color: #f59e0b; }
  }

  .stat-mini-label {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.5);
    margin-top: 4px;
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

.value-text {
  font-weight: 600;
  color: #22c55e;
}

// 分页
.pagination-box {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

.form-hint {
  margin-left: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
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

  .el-select__wrapper {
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
      max-width: none;
    }
  }
}

// 生成的优惠券码样式
.generated-codes-content {
  .success-text {
    color: #10B981;
    font-weight: 500;
    margin-bottom: 16px;
  }

  .codes-list {
    max-height: 300px;
    overflow-y: auto;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 8px;
    padding: 8px;
    margin-bottom: 16px;
  }

  .code-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);

    &:last-child {
      border-bottom: none;
    }

    code {
      font-family: 'SF Mono', 'Monaco', 'Consolas', monospace;
      font-size: 14px;
      color: #A5B4FC;
      background: rgba(99, 102, 241, 0.1);
      padding: 4px 8px;
      border-radius: 4px;
    }
  }

  .copy-all-btn {
    width: 100%;
  }
}

// 对话框样式
:deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);

  .el-dialog__title {
    color: #fff;
  }
}
</style>
