<!--
  令牌管理
  生成统一 Key
-->
<template>
  <div class="tokens-view">
    <!-- 操作栏 -->
    <div class="action-bar">
      <el-button type="primary" @click="handleAdd">
        <el-icon><Plus /></el-icon>
        创建令牌
      </el-button>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索令牌名称..."
          clearable
          @clear="handleSearch"
          @keyup.enter="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
      </div>
      <el-button circle @click="fetchTokens" :loading="loading">
        <el-icon><Refresh /></el-icon>
      </el-button>
    </div>

    <!-- 令牌列表 -->
    <el-card class="table-card" shadow="hover">
      <el-table
        :data="tokens"
        stripe
        border
        v-loading="loading"
        empty-text="暂未创建令牌"
      >
        <el-table-column prop="name" label="令牌名称" min-width="150" />
        <el-table-column label="关联用户" width="150">
          <template #default="{ row }">
            <div v-if="row.userId" class="user-cell clickable" @click.stop="goToUser(row.userId)">
              <el-tag size="small" type="primary" class="user-link-tag">
                <el-icon style="margin-right:2px;"><User /></el-icon>
                {{ getUserName(row.userId) }}
              </el-tag>
            </div>
            <span v-else class="no-user">
              <el-tag size="small" type="info" effect="plain">未关联</el-tag>
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="key" label="令牌 Key" min-width="200">
          <template #default="{ row }">
            <div class="key-cell">
              <code>{{ row.key }}</code>
              <el-button type="primary" link size="small" @click="handleCopy(row.key)">
                <el-icon><CopyDocument /></el-icon>
              </el-button>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="models" label="可用模型" min-width="180">
          <template #default="{ row }">
            <el-tag
              v-for="model in row.models?.slice(0, 2)"
              :key="model"
              size="small"
              class="model-tag"
            >
              {{ getModelDisplay(model) }}
            </el-tag>
            <el-tag v-if="row.models?.length > 2" size="small" type="info">
              +{{ row.models.length - 2 }}
            </el-tag>
            <el-tag v-if="row.models?.length === 0" size="small" type="warning">
              全部模型
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="quota" label="额度" width="120">
          <template #default="{ row }">
            {{ row.quota === -1 ? '无限' : formatQuota(row.quota) }}
          </template>
        </el-table-column>
        <el-table-column prop="usedQuota" label="已用额度" width="120">
          <template #default="{ row }">
            {{ formatQuota(row.usedQuota) }}
          </template>
        </el-table-column>
        <el-table-column prop="expiresAt" label="过期时间" width="180">
          <template #default="{ row }">
            {{ row.expiresAt ? formatTime(row.expiresAt) : '永不过期' }}
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'danger'">
              {{ row.status === 1 ? '启用' : '禁用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="showDetail(row)">
              <el-icon><View /></el-icon>
              详情
            </el-button>
            <el-button type="primary" link size="small" @click="handleEdit(row)">
              <el-icon><Edit /></el-icon>
              编辑
            </el-button>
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
          :page-sizes="[10, 20, 50, 100]"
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
      :title="dialogType === 'add' ? '创建令牌' : '编辑令牌'"
      width="600px"
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        label-width="100px"
      >
        <el-form-item label="令牌名称" prop="name">
          <el-input v-model="formData.name" placeholder="请输入令牌名称" />
        </el-form-item>
        <el-form-item label="关联用户">
          <el-select
            v-model="formData.userId"
            filterable
            clearable
            placeholder="选择关联用户（可选）"
            :loading="usersLoading"
          >
            <el-option
              v-for="user in usersList"
              :key="user.id"
              :label="`${user.username} (${user.role})`"
              :value="user.id"
            />
          </el-select>
          <div class="form-hint">关联后该令牌归属此用户</div>
        </el-form-item>
        <el-form-item label="可用模型">
          <el-select
            v-model="formData.models"
            multiple
            filterable
            placeholder="留空表示全部模型"
          >
            <el-option
              v-for="model in availableModels"
              :key="model"
              :label="model"
              :value="model"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="额度">
          <el-input-number
            v-model="formData.quota"
            :min="-1"
            :max="1000000"
            :step="1000"
          />
          <span class="quota-hint">-1 表示无限额度</span>
        </el-form-item>
        <el-form-item label="速率限制">
          <div class="rate-limit-row">
            <div class="rate-limit-item">
              <span class="rate-label">RPM</span>
              <el-input-number
                v-model="formData.rpmLimit"
                :min="0"
                :max="10000"
                :step="100"
                size="small"
              />
              <span class="rate-hint">次/分钟</span>
            </div>
            <div class="rate-limit-item">
              <span class="rate-label">TPM</span>
              <el-input-number
                v-model="formData.tpmLimit"
                :min="0"
                :max="10000000"
                :step="10000"
                size="small"
              />
              <span class="rate-hint">Token/分钟</span>
            </div>
          </div>
          <div class="form-hint">0 表示不限制</div>
        </el-form-item>
        <el-form-item label="过期时间">
          <el-date-picker
            v-model="formData.expiresAt"
            type="datetime"
            placeholder="留空表示永不过期"
            format="YYYY-MM-DD HH:mm:ss"
            value-format="YYYY-MM-DD HH:mm:ss"
          />
        </el-form-item>
        <el-form-item label="状态">
          <el-switch
            v-model="formData.status"
            :active-value="1"
            :inactive-value="0"
            active-text="启用"
            inactive-text="禁用"
          />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="formData.remark" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">
          {{ dialogType === 'add' ? '创建' : '保存' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 令牌详情对话框 -->
    <el-dialog
      v-model="detailVisible"
      :title="currentToken?.name || '令牌详情'"
      width="700px"
    >
      <div v-if="currentToken" class="token-detail">
        <!-- 基本信息 -->
        <el-descriptions :column="2" border>
          <el-descriptions-item label="令牌 ID">{{ currentToken.id }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="currentToken.status === 1 ? 'success' : 'danger'" size="small">
              {{ currentToken.status === 1 ? '启用' : '禁用' }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="关联用户">
            {{ currentToken.linkedUserId ? getUserName(Number(currentToken.linkedUserId)) : '未关联' }}
          </el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ formatTime(currentToken.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="过期时间">
            {{ currentToken.expiredTime === -1 ? '永不过期' : formatTime(new Date(currentToken.expiredTime * 1000)) }}
          </el-descriptions-item>
          <el-descriptions-item label="最后使用">
            {{ currentToken.lastUsedAt ? formatTime(currentToken.lastUsedAt) : '从未使用' }}
          </el-descriptions-item>
        </el-descriptions>

        <!-- 配额信息 -->
        <div class="detail-section">
          <h4>配额信息</h4>
          <el-row :gutter="16">
            <el-col :span="8">
              <div class="quota-card">
                <div class="quota-label">总额度</div>
                <div class="quota-value">{{ currentToken.unlimitedQuota ? '无限' : formatQuota(currentToken.remainQuota + currentToken.usedQuota) }}</div>
              </div>
            </el-col>
            <el-col :span="8">
              <div class="quota-card">
                <div class="quota-label">已使用</div>
                <div class="quota-value used">{{ formatQuota(currentToken.usedQuota) }}</div>
              </div>
            </el-col>
            <el-col :span="8">
              <div class="quota-card">
                <div class="quota-label">剩余额度</div>
                <div class="quota-value remain">{{ currentToken.unlimitedQuota ? '无限' : formatQuota(currentToken.remainQuota) }}</div>
              </div>
            </el-col>
          </el-row>
          <el-row :gutter="16" style="margin-top: 12px;">
            <el-col :span="12">
              <div class="quota-card">
                <div class="quota-label">今日用量</div>
                <div class="quota-value">{{ formatQuota(currentToken.dailyUsed) }} / {{ currentToken.dailyQuota > 0 ? formatQuota(currentToken.dailyQuota) : '无限' }}</div>
              </div>
            </el-col>
            <el-col :span="12">
              <div class="quota-card">
                <div class="quota-label">本月用量</div>
                <div class="quota-value">{{ formatQuota(currentToken.monthlyUsed) }} / {{ currentToken.monthlyQuota > 0 ? formatQuota(currentToken.monthlyQuota) : '无限' }}</div>
              </div>
            </el-col>
          </el-row>
        </div>

        <!-- 速率限制 -->
        <div class="detail-section">
          <h4>速率限制</h4>
          <el-row :gutter="16">
            <el-col :span="12">
              <div class="quota-card">
                <div class="quota-label">RPM (请求/分钟)</div>
                <div class="quota-value">{{ currentToken.rpmLimit > 0 ? currentToken.rpmLimit : '不限制' }}</div>
              </div>
            </el-col>
            <el-col :span="12">
              <div class="quota-card">
                <div class="quota-label">TPM (Token/分钟)</div>
                <div class="quota-value">{{ currentToken.tpmLimit > 0 ? formatQuota(currentToken.tpmLimit) : '不限制' }}</div>
              </div>
            </el-col>
          </el-row>
        </div>

        <!-- 限制信息 -->
        <div class="detail-section">
          <h4>限制配置</h4>
          <el-descriptions :column="2" border>
            <el-descriptions-item label="可用模型">
              <div v-if="currentToken.models" class="model-tags">
                <el-tag v-for="model in currentToken.models.split(',')" :key="model" size="small" class="model-tag">
                  {{ model.trim() }}
                </el-tag>
              </div>
              <span v-else>全部模型</span>
            </el-descriptions-item>
            <el-descriptions-item label="IP 白名单">
              {{ currentToken.subnet || '不限制' }}
            </el-descriptions-item>
          </el-descriptions>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { Plus, Search, Edit, Delete, CopyDocument, User, Refresh, View } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import request from '@/api/request'
import { formatQuota, formatTime } from '@/utils/format'

const router = useRouter()

/** 令牌数据类型 */
interface Token {
  id: number
  name: string
  key: string
  userId?: number
  linkedUserId?: string
  status: number
  unlimitedQuota: boolean
  remainQuota: number
  usedQuota: number
  dailyQuota: number
  dailyUsed: number
  monthlyQuota: number
  monthlyUsed: number
  rpmLimit: number
  tpmLimit: number
  expiredTime: number
  lastUsedAt?: string | Date
  models?: string
  subnet?: string
  createdAt: string
  updatedAt: string
}

/** 用户数据类型 */
interface UserOption {
  id: number
  username: string
  nickname?: string
  email?: string
  role?: string
}

// 用户列表
const usersList = ref<UserOption[]>([])
const usersLoading = ref(false)

const fetchUsers = async () => {
  usersLoading.value = true
  try {
    const res = await request.get('/admin/users', { params: { pageSize: 200 } })
    const data = res?.data ?? res
    usersList.value = Array.isArray(data) ? data : (data?.list || data?.items || [])
  } catch (error) {
    ElMessage.error('获取用户列表失败')
  } finally {
    usersLoading.value = false
  }
}

// 用户名映射
const getUserName = (userId: number) => {
  const user = usersList.value.find((u: any) => u.id === userId)
  return user ? (user.nickname || user.username) : `用户 #${userId}`
}

// 跳转用户详情
const goToUser = (userId: number) => {
  router.push({ name: 'AdminUserDetail', params: { id: userId } })
}

// 可用模型（从 API 动态获取）
const availableModels = ref<string[]>([])

// 模型名称映射：用于列表显示友好名称
const modelNameMap = ref<Record<string, string>>({})

const fetchAvailableModels = async () => {
  try {
    const res = await request.get('/models/models', { params: { pageSize: 500 } })
    const data = res?.data ?? res
    const list = Array.isArray(data) ? data : (data?.data || data?.items || [])
    availableModels.value = list.map((m: any) => m.name)
    const map: Record<string, string> = {}
    for (const m of list) {
      if (m.name) map[m.name] = m.name
    }
    modelNameMap.value = map
  } catch (error) {
    ElMessage.error('获取模型列表失败')
  }
}
const getModelDisplay = (model: string) => modelNameMap.value[model] || model

// 列表数据
const tokens = ref<Token[]>([])
const loading = ref(false)
const searchQuery = ref('')
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)

// 对话框
const dialogVisible = ref(false)
const dialogType = ref<'add' | 'edit'>('add')
const formRef = ref<FormInstance>()
const submitting = ref(false)

// 表单数据
const formData = reactive({
  id: null as number | null,
  name: '',
  userId: null as number | null,
  models: [] as string[],
  quota: -1,
  rpmLimit: 0,
  tpmLimit: 0,
  expiresAt: '',
  status: 1,
  remark: ''
})

// 表单验证规则
const formRules: FormRules = {
  name: [
    { required: true, message: '请输入令牌名称', trigger: 'blur' }
  ]
}

// 详情对话框
const detailVisible = ref(false)
const currentToken = ref<Token | null>(null)

const showDetail = (row: Token) => {
  currentToken.value = row
  detailVisible.value = true
}

// 复制到剪贴板
const handleCopy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('已复制到剪贴板')
  } catch (error) {
    ElMessage.error('复制失败')
  }
}

// 获取令牌列表
const fetchTokens = async () => {
  loading.value = true
  try {
    const res = await request.get('/models/tokens', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value
      }
    })
    // cdzl-models 返回数组直接（无 wrapper）
    const data = res?.data ?? res
    tokens.value = Array.isArray(data) ? data : (data?.list || data?.items || [])
    total.value = data?.total ?? tokens.value.length
  } catch (error) {
    ElMessage.error('获取令牌列表失败')
  } finally {
    loading.value = false
  }
}

// 搜索
const handleSearch = () => {
  currentPage.value = 1
  fetchTokens()
}

// 分页
const handleSizeChange = (val: number) => {
  pageSize.value = val
  currentPage.value = 1
  fetchTokens()
}

const handleCurrentChange = (val: number) => {
  currentPage.value = val
  fetchTokens()
}

// 添加
const handleAdd = () => {
  dialogType.value = 'add'
  formData.id = null
  formData.name = ''
  formData.userId = null
  formData.models = []
  formData.quota = -1
  formData.rpmLimit = 0
  formData.tpmLimit = 0
  formData.expiresAt = ''
  formData.status = 1
  formData.remark = ''
  dialogVisible.value = true
}

// 编辑
const handleEdit = (row: any) => {
  dialogType.value = 'edit'
  formData.id = row.id
  formData.name = row.name
  formData.userId = row.userId || null
  formData.models = row.models || []
  formData.quota = row.quota
  formData.rpmLimit = row.rpmLimit || 0
  formData.tpmLimit = row.tpmLimit || 0
  formData.expiresAt = row.expiresAt
  formData.status = row.status
  formData.remark = row.remark
  dialogVisible.value = true
}

// 提交表单
const handleSubmit = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return

    submitting.value = true
    try {
      if (dialogType.value === 'add') {
        await request.post('/models/tokens', formData)
        ElMessage.success('令牌创建成功')
      } else {
        await request.put(`/models/tokens/${formData.id}`, formData)
        ElMessage.success('令牌更新成功')
      }
      dialogVisible.value = false
      fetchTokens()
    } catch (error) {
      ElMessage.error('提交失败，请重试')
    } finally {
      submitting.value = false
    }
  })
}

// 删除
const handleDelete = async (row: any) => {
  try {
    await ElMessageBox.confirm('确定要删除该令牌吗？', '提示', {
      type: 'warning'
    })
    await request.delete(`/models/tokens/${row.id}`)
    ElMessage.success('删除成功')
    fetchTokens()
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error('删除失败，请重试')
    }
  }
}

// 初始化
onMounted(() => {
  fetchAvailableModels()
  fetchTokens()
  fetchUsers()
})
</script>

<style lang="scss" scoped>
.tokens-view {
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

// 速率限制表单
.rate-limit-row {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
}

.rate-limit-item {
  display: flex;
  align-items: center;
  gap: 8px;

  .rate-label {
    font-size: 13px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.7);
    min-width: 32px;
  }

  .rate-hint {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
  }
}

.form-hint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  margin-top: 4px;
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

// Key 单元格
.key-cell {
  display: flex;
  align-items: center;
  gap: 8px;

  code {
    background: rgba(255, 255, 255, 0.06);
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.75);
  }
}

// 用户单元格
.user-cell {
  display: flex;
  align-items: center;
  gap: 4px;

  &.clickable {
    cursor: pointer;

    .user-link-tag {
      transition: all 0.15s;
    }

    &:hover .user-link-tag {
      background: rgba(99, 102, 241, 0.25);
      border-color: rgba(99, 102, 241, 0.5);
    }
  }
}

.no-user {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
}

// 模型标签
.model-tag {
  margin-right: 4px;
  margin-bottom: 4px;
}

// 分页
.pagination-box {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

// 额度提示
.quota-hint {
  margin-left: 12px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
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

  .el-form-item__label {
    color: rgba(255, 255, 255, 0.75);
  }

  .el-input__wrapper,
  .el-textarea__inner {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;

    &:hover,
    &:focus {
      border-color: rgba(99, 102, 241, 0.4);
    }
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
      margin-left: 0;
    }
  }
}

// 令牌详情样式
.token-detail {
  .detail-section {
    margin-top: 20px;

    h4 {
      font-size: 14px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.9);
      margin-bottom: 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }
  }

  .quota-card {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 8px;
    padding: 12px;
    text-align: center;

    .quota-label {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.5);
      margin-bottom: 4px;
    }

    .quota-value {
      font-size: 18px;
      font-weight: 600;
      color: #fff;

      &.used {
        color: #F59E0B;
      }

      &.remain {
        color: #10B981;
      }
    }
  }

  .model-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .model-tag {
    background: rgba(99, 102, 241, 0.2);
    border-color: rgba(99, 102, 241, 0.3);
  }
}

// 详情对话框样式
:deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);

  .el-dialog__title {
    color: #fff;
  }

  .el-descriptions__label {
    color: rgba(255, 255, 255, 0.6);
  }

  .el-descriptions__content {
    color: rgba(255, 255, 255, 0.9);
  }
}
</style>
