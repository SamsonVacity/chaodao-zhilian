<!--
  费率管理
  管理各模型的输入/输出费率、阶梯定价
-->
<template>
  <div class="rates-view">
    <!-- 操作栏 -->
    <div class="action-bar">
      <el-button type="primary" @click="handleAdd">
        <el-icon><Plus /></el-icon>
        添加费率
      </el-button>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索模型名称..."
          clearable
          @clear="handleSearch"
          @keyup.enter="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
      </div>
      <el-button circle @click="fetchRates" :loading="loading">
        <el-icon><Refresh /></el-icon>
      </el-button>
    </div>

    <!-- 费率列表 -->
    <el-card class="table-card" shadow="hover">
      <el-table
        :data="rates"
        stripe
        border
        v-loading="loading"
        empty-text="暂未配置费率"
      >
        <el-table-column prop="model" label="模型名称" min-width="150">
          <template #default="{ row }">
            <span class="model-name">{{ row.model }}</span>
          </template>
        </el-table-column>
        <el-table-column label="输入费率" width="120">
          <template #default="{ row }">
            <span class="rate-value">${{ row.inputRate ?? 0 }} /M tokens</span>
          </template>
        </el-table-column>
        <el-table-column label="输出费率" width="120">
          <template #default="{ row }">
            <span class="rate-value">${{ row.outputRate ?? 0 }} /M tokens</span>
          </template>
        </el-table-column>
        <el-table-column label="阶梯定价" width="120">
          <template #default="{ row }">
            <el-popover
              v-if="hasTieredPricing(row)"
              placement="top"
              :width="280"
              trigger="hover"
            >
              <template #reference>
                <el-tag size="small" type="warning" effect="plain">阶梯定价</el-tag>
              </template>
              <div class="tiered-popover">
                <div
                  v-for="(tier, i) in getTieredPricing(row)"
                  :key="i"
                  class="tier-row"
                >
                  <span class="tier-threshold">≥{{ formatNumber(tier.threshold) }} tokens</span>
                  <span class="tier-rate">输入 ${{ tier.inputRate }} / 输出 ${{ tier.outputRate }}</span>
                </div>
              </div>
            </el-popover>
            <span v-else class="no-tier">—</span>
          </template>
        </el-table-column>
        <el-table-column label="渠道/分组" width="140">
          <template #default="{ row }">
            <div class="scope-cell">
              <span v-if="row.channelId" class="scope-tag">渠道 #{{ row.channelId }}</span>
              <span v-else class="scope-tag global">全局</span>
              <span v-if="row.group" class="scope-tag group">{{ row.group }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="enabled" label="状态" width="80">
          <template #default="{ row }">
            <el-switch
              :model-value="row.enabled"
              size="small"
              @change="handleToggle(row)"
            />
          </template>
        </el-table-column>
        <el-table-column prop="remark" label="备注" min-width="120" show-overflow-tooltip />
        <el-table-column prop="createdAt" label="创建时间" width="170">
          <template #default="{ row }">
            {{ formatTime(row.createdAt) }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="140" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="handleEdit(row)">
              <el-icon><Edit /></el-icon> 编辑
            </el-button>
            <el-button type="danger" link size="small" @click="handleDelete(row)">
              <el-icon><Delete /></el-icon> 删除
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

    <!-- 添加/编辑对话框 -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogType === 'add' ? '添加费率' : '编辑费率'"
      width="560px"
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        label-width="100px"
      >
        <el-form-item label="模型名称" prop="model">
          <el-input v-model="formData.model" placeholder="如 gpt-4o, claude-3-5-sonnet" />
        </el-form-item>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="输入费率">
              <el-input-number
                v-model="formData.inputRate"
                :min="0"
                :precision="4"
                :step="0.01"
                style="width: 100%;"
              />
              <div class="form-hint">$/百万输入 token</div>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="输出费率">
              <el-input-number
                v-model="formData.outputRate"
                :min="0"
                :precision="4"
                :step="0.01"
                style="width: 100%;"
              />
              <div class="form-hint">$/百万输出 token</div>
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="阶梯定价">
          <div class="tiered-editor">
            <div
              v-for="(tier, index) in formData.tieredPricing"
              :key="index"
              class="tier-editor-row"
            >
              <el-input-number
                v-model="tier.threshold"
                :min="1"
                :step="100000"
                placeholder="阈值"
                size="small"
                style="width: 120px;"
              />
              <el-input-number
                v-model="tier.inputRate"
                :min="0"
                :precision="4"
                :step="0.01"
                placeholder="输入"
                size="small"
                style="width: 100px;"
              />
              <el-input-number
                v-model="tier.outputRate"
                :min="0"
                :precision="4"
                :step="0.01"
                placeholder="输出"
                size="small"
                style="width: 100px;"
              />
              <el-button type="danger" link size="small" @click="formData.tieredPricing.splice(index, 1)">
                <el-icon><Delete /></el-icon>
              </el-button>
            </div>
            <el-button type="primary" link size="small" @click="formData.tieredPricing.push({ threshold: 1000000, inputRate: 0, outputRate: 0 })">
              <el-icon><Plus /></el-icon> 添加阶梯
            </el-button>
          </div>
          <div class="form-hint">留空使用统一费率；添加阶梯后按 token 量匹配定价</div>
        </el-form-item>
        <el-form-item label="渠道 ID">
          <el-input-number v-model="formData.channelId" :min="0" placeholder="留空=全局" style="width: 200px;" />
          <span class="form-hint-inline">留空表示全局默认费率</span>
        </el-form-item>
        <el-form-item label="分组">
          <el-input v-model="formData.group" placeholder="留空=所有分组" style="width: 200px;" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="formData.remark" type="textarea" :rows="2" placeholder="可选" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">
          {{ dialogType === 'add' ? '创建' : '保存' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { Plus, Search, Edit, Delete, Refresh } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import request from '@/api/request'
import { logAudit } from '@/utils/audit-log'

interface TieredPricingItem {
  threshold: number
  inputRate: number
  outputRate: number
}

interface Rate {
  id: number
  model: string
  inputRate: number
  outputRate: number
  tieredPricing: string | null
  channelId: number | null
  group: string | null
  enabled: boolean
  remark: string | null
  createdAt: string
  updatedAt: string
}

// 列表数据
const rates = ref<Rate[]>([])
const loading = ref(false)
const searchQuery = ref('')
const currentPage = ref(1)
const pageSize = ref(50)
const total = ref(0)

// 对话框
const dialogVisible = ref(false)
const dialogType = ref<'add' | 'edit'>('add')
const formRef = ref<FormInstance>()
const submitting = ref(false)

const formData = reactive({
  id: null as number | null,
  model: '',
  inputRate: 0,
  outputRate: 0,
  tieredPricing: [] as TieredPricingItem[],
  channelId: null as number | null,
  group: '',
  remark: ''
})

const formRules: FormRules = {
  model: [{ required: true, message: '请输入模型名称', trigger: 'blur' }]
}

// 格式化时间
const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit'
  })
}

// 格式化大数字
const formatNumber = (n: number) => {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K'
  return String(n)
}

// 阶梯定价
const hasTieredPricing = (row: Rate) => {
  if (!row.tieredPricing) return false
  try {
    const arr = JSON.parse(row.tieredPricing)
    return Array.isArray(arr) && arr.length > 0
  } catch { return false }
}

const getTieredPricing = (row: Rate): TieredPricingItem[] => {
  try {
    return JSON.parse(row.tieredPricing || '[]')
  } catch { return [] }
}

// 获取列表
const fetchRates = async () => {
  loading.value = true
  try {
    const res = await request.get('/models/rates', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        model: searchQuery.value || undefined
      }
    })
    const data = res
    rates.value = data?.data || []
    total.value = data?.total ?? rates.value.length
  } catch (error) {
    ElMessage.error('获取费率列表失败')
  } finally {
    loading.value = false
  }
}

// 搜索
const handleSearch = () => {
  currentPage.value = 1
  fetchRates()
}

// 分页
const handleSizeChange = (val: number) => {
  pageSize.value = val; currentPage.value = 1; fetchRates()
}
const handleCurrentChange = (val: number) => {
  currentPage.value = val; fetchRates()
}

// 启用/禁用切换
const handleToggle = async (row: Rate) => {
  try {
    await request.put(`/models/rates/${row.id}`, { enabled: !row.enabled })
    row.enabled = !row.enabled
    ElMessage.success(row.enabled ? '已启用' : '已禁用')
    logAudit({ module: 'rates', action: 'toggle', targetName: row.model, targetId: row.id })
  } catch {
    ElMessage.error('状态切换失败')
  }
}

// 添加
const handleAdd = () => {
  dialogType.value = 'add'
  formData.id = null
  formData.model = ''
  formData.inputRate = 0
  formData.outputRate = 0
  formData.tieredPricing = []
  formData.channelId = null
  formData.group = ''
  formData.remark = ''
  dialogVisible.value = true
}

// 编辑
const handleEdit = (row: Rate) => {
  dialogType.value = 'edit'
  formData.id = row.id
  formData.model = row.model
  formData.inputRate = row.inputRate ?? 0
  formData.outputRate = row.outputRate ?? 0
  try {
    formData.tieredPricing = JSON.parse(row.tieredPricing || '[]')
  } catch {
    formData.tieredPricing = []
  }
  formData.channelId = row.channelId ?? null
  formData.group = row.group || ''
  formData.remark = row.remark || ''
  dialogVisible.value = true
}

// 提交表单
const handleSubmit = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return
    submitting.value = true
    try {
      const tieredStr = formData.tieredPricing.length > 0
        ? JSON.stringify(formData.tieredPricing)
        : undefined

      const payload = {
        model: formData.model,
        inputRate: formData.inputRate,
        outputRate: formData.outputRate,
        tieredPricing: tieredStr,
        channelId: formData.channelId || undefined,
        group: formData.group || undefined,
        remark: formData.remark || undefined,
      }

      if (dialogType.value === 'add') {
        await request.post('/models/rates', payload)
        ElMessage.success('费率创建成功')
        logAudit({ module: 'rates', action: 'create', targetName: formData.model })
      } else {
        await request.put(`/models/rates/${formData.id}`, payload)
        ElMessage.success('费率更新成功')
        logAudit({ module: 'rates', action: 'update', targetName: formData.model, targetId: formData.id! })
      }
      dialogVisible.value = false
      fetchRates()
    } catch (error) {
      ElMessage.error('提交失败，请重试')
    } finally {
      submitting.value = false
    }
  })
}

// 删除
const handleDelete = async (row: Rate) => {
  try {
    await ElMessageBox.confirm(`确定要删除 "${row.model}" 的费率吗？`, '提示', { type: 'warning' })
    await request.delete(`/models/rates/${row.id}`)
    ElMessage.success('删除成功')
    logAudit({ module: 'rates', action: 'delete', targetName: row.model, targetId: row.id })
    fetchRates()
  } catch (error) {
    if (error !== 'cancel') ElMessage.error('删除失败')
  }
}

onMounted(() => fetchRates())
</script>

<style lang="scss" scoped>
.rates-view {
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

// 表格卡片
.table-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
}

// 模型名
.model-name {
  font-weight: 500;
  color: #A5B4FC;
}

// 费率值
.rate-value {
  font-family: 'SF Mono', Monaco, monospace;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.75);
}

// 无阶梯
.no-tier {
  color: rgba(255, 255, 255, 0.3);
  font-size: 13px;
}

// 作用域标签
.scope-cell {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.scope-tag {
  font-size: 11px;
  background: rgba(99, 102, 241, 0.15);
  color: #A5B4FC;
  padding: 2px 8px;
  border-radius: 4px;

  &.global {
    background: rgba(16, 185, 129, 0.15);
    color: #10B981;
  }
  &.group {
    background: rgba(168, 85, 247, 0.15);
    color: #A855F7;
  }
}

// 阶梯弹窗
.tiered-popover {
  .tier-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 6px 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);

    &:last-child { border-bottom: none; }

    .tier-threshold {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.6);
    }
    .tier-rate {
      font-size: 12px;
      color: #F59E0B;
      font-family: monospace;
    }
  }
}

// 阶梯编辑器
.tiered-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tier-editor-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

// 提示
.form-hint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  margin-top: 4px;
}

.form-hint-inline {
  margin-left: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
}

// 分页
.pagination-box {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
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

// 移动端
@media (max-width: 767px) {
  .action-bar {
    flex-wrap: wrap;
    .search-box { width: 100%; max-width: none; }
  }
}
</style>
