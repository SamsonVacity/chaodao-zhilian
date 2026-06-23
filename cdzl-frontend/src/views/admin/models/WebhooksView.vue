<!--
  Webhook 管理
  管理回调通知的配置、测试和状态监控
-->
<template>
  <div class="webhooks-view">
    <!-- 操作栏 -->
    <div class="action-bar">
      <el-button type="primary" @click="handleAdd">
        <el-icon><Plus /></el-icon>
        添加 Webhook
      </el-button>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索 Webhook 名称..."
          clearable
          @clear="handleSearch"
          @keyup.enter="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
      </div>
      <el-button circle @click="fetchWebhooks" :loading="loading">
        <el-icon><Refresh /></el-icon>
      </el-button>
    </div>

    <!-- Webhook 列表 -->
    <el-card class="table-card" shadow="hover">
      <el-table
        :data="webhooks"
        stripe
        border
        v-loading="loading"
        empty-text="暂未配置 Webhook"
      >
        <el-table-column prop="name" label="名称" min-width="140" />
        <el-table-column prop="url" label="回调 URL" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">
            <code class="url-code">{{ row.url }}</code>
          </template>
        </el-table-column>
        <el-table-column label="订阅事件" width="220">
          <template #default="{ row }">
            <div class="event-tags">
              <el-tag
                v-for="event in getEventList(row)"
                :key="event"
                size="small"
                class="event-tag"
              >
                {{ getEventLabel(event) }}
              </el-tag>
              <span v-if="getEventList(row).length === 0" class="no-event">—</span>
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
        <el-table-column label="投递状态" width="130">
          <template #default="{ row }">
            <div class="delivery-status" v-if="row.lastTriggeredAt">
              <div class="status-row">
                <span class="status-label">最近触发</span>
                <span class="status-time">{{ formatRelative(row.lastTriggeredAt) }}</span>
              </div>
              <div class="status-row">
                <span class="status-label">失败次数</span>
                <span :class="['failure-count', row.failureCount > 5 ? 'danger' : row.failureCount > 0 ? 'warning' : '']">
                  {{ row.failureCount || 0 }}
                </span>
              </div>
            </div>
            <span v-else class="no-delivery">从未触发</span>
          </template>
        </el-table-column>
        <el-table-column prop="createdAt" label="创建时间" width="170">
          <template #default="{ row }">
            {{ formatTime(row.createdAt) }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="200" fixed="right">
          <template #default="{ row }">
            <el-button type="success" link size="small" @click="handleTest(row)" :loading="row._testing">
              <el-icon><Connection /></el-icon> 测试
            </el-button>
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
          :page-sizes="[20, 50, 100]"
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
      :title="dialogType === 'add' ? '添加 Webhook' : '编辑 Webhook'"
      width="600px"
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        label-width="100px"
      >
        <el-form-item label="名称" prop="name">
          <el-input v-model="formData.name" placeholder="如：告警通知、额度预警" />
        </el-form-item>
        <el-form-item label="回调 URL" prop="url">
          <el-input v-model="formData.url" placeholder="https://your-server.com/webhook" />
        </el-form-item>
        <el-form-item label="订阅事件" prop="events">
          <el-select
            v-model="formData.events"
            multiple
            placeholder="选择订阅的事件"
            style="width: 100%;"
          >
            <el-option
              v-for="evt in eventOptions"
              :key="evt.value"
              :label="evt.label"
              :value="evt.value"
            />
          </el-select>
          <div class="form-hint">选择该 Webhook 需要监听的事件类型</div>
        </el-form-item>
        <el-form-item label="密钥 (Secret)">
          <el-input
            v-model="formData.secret"
            type="password"
            show-password
            placeholder="留空不启用签名验证"
          />
          <div class="form-hint">用于 HMAC-SHA256 签名，验证请求来源</div>
        </el-form-item>
        <el-form-item label="状态">
          <el-switch
            v-model="formData.enabled"
            active-text="启用"
            inactive-text="禁用"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">
          {{ dialogType === 'add' ? '创建' : '保存' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 测试结果对话框 -->
    <el-dialog
      v-model="testDialogVisible"
      title="测试结果"
      width="450px"
    >
      <div class="test-result">
        <div class="test-icon" :class="testResult.success ? 'success' : 'fail'">
          <el-icon :size="48">
            <CircleCheckFilled v-if="testResult.success" />
            <CircleCloseFilled v-else />
          </el-icon>
        </div>
        <p class="test-message">{{ testResult.message }}</p>
      </div>
      <template #footer>
        <el-button type="primary" @click="testDialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { Plus, Search, Edit, Delete, Connection, Refresh, CircleCheckFilled, CircleCloseFilled } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import request from '@/api/request'
import { logAudit } from '@/utils/audit-log'

interface Webhook {
  id: number
  name: string
  url: string
  events: string
  secret: string | null
  enabled: boolean
  failureCount: number
  lastTriggeredAt: string | null
  lastSuccessAt: string | null
  createdAt: string
  updatedAt: string
  _testing?: boolean
}

// 事件选项
const eventOptions = [
  { value: 'request.success', label: '请求成功 (request.success)' },
  { value: 'request.failed', label: '请求失败 (request.failed)' },
  { value: 'channel.disabled', label: '渠道禁用 (channel.disabled)' },
  { value: 'channel.recovered', label: '渠道恢复 (channel.recovered)' },
  { value: 'token.exhausted', label: 'Token 耗尽 (token.exhausted)' },
  { value: 'quota.warning', label: '配额警告 (quota.warning)' },
]

const eventLabelMap: Record<string, string> = {
  'request.success': '请求成功',
  'request.failed': '请求失败',
  'channel.disabled': '渠道禁用',
  'channel.recovered': '渠道恢复',
  'token.exhausted': 'Token耗尽',
  'quota.warning': '配额警告',
}

// 列表数据
const webhooks = ref<Webhook[]>([])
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

const formData = reactive({
  id: null as number | null,
  name: '',
  url: '',
  events: [] as string[],
  secret: '',
  enabled: true,
})

const formRules: FormRules = {
  name: [{ required: true, message: '请输入名称', trigger: 'blur' }],
  url: [
    { required: true, message: '请输入回调 URL', trigger: 'blur' },
    { type: 'url', message: '请输入有效的 URL', trigger: 'blur' },
  ],
  events: [{ required: true, message: '请选择至少一个事件', trigger: 'change' }],
}

// 测试
const testDialogVisible = ref(false)
const testResult = reactive({ success: false, message: '' })

// 格式化时间
const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit'
  })
}

// 相对时间
const formatRelative = (dateStr: string) => {
  if (!dateStr) return ''
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return '刚刚'
  if (mins < 60) return `${mins} 分钟前`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} 天前`
  return formatTime(dateStr)
}

// 解析事件列表
const getEventList = (row: Webhook): string[] => {
  try {
    return JSON.parse(row.events || '[]')
  } catch { return [] }
}

const getEventLabel = (event: string) => eventLabelMap[event] || event

// 获取列表
const fetchWebhooks = async () => {
  loading.value = true
  try {
    const res = await request.get('/models/webhooks', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value || undefined
      }
    })
    const data = res
    webhooks.value = (data?.data || []).map((w: any) => ({ ...w, _testing: false }))
    total.value = data?.total ?? webhooks.value.length
  } catch (error) {
    ElMessage.error('获取 Webhook 列表失败')
  } finally {
    loading.value = false
  }
}

// 搜索
const handleSearch = () => { currentPage.value = 1; fetchWebhooks() }

// 分页
const handleSizeChange = (val: number) => { pageSize.value = val; currentPage.value = 1; fetchWebhooks() }
const handleCurrentChange = (val: number) => { currentPage.value = val; fetchWebhooks() }

// 启用/禁用
const handleToggle = async (row: Webhook) => {
  try {
    await request.put(`/models/webhooks/${row.id}`, { enabled: !row.enabled })
    row.enabled = !row.enabled
    ElMessage.success(row.enabled ? '已启用' : '已禁用')
    logAudit({ module: 'webhooks', action: 'toggle', targetName: row.name, targetId: row.id })
  } catch { ElMessage.error('状态切换失败') }
}

// 添加
const handleAdd = () => {
  dialogType.value = 'add'
  formData.id = null
  formData.name = ''
  formData.url = ''
  formData.events = []
  formData.secret = ''
  formData.enabled = true
  dialogVisible.value = true
}

// 编辑
const handleEdit = (row: Webhook) => {
  dialogType.value = 'edit'
  formData.id = row.id
  formData.name = row.name
  formData.url = row.url
  formData.events = getEventList(row)
  formData.secret = row.secret || ''
  formData.enabled = row.enabled
  dialogVisible.value = true
}

// 提交表单
const handleSubmit = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return
    submitting.value = true
    try {
      const payload = {
        name: formData.name,
        url: formData.url,
        events: JSON.stringify(formData.events),
        secret: formData.secret || undefined,
        enabled: formData.enabled,
      }

      if (dialogType.value === 'add') {
        await request.post('/models/webhooks', payload)
        ElMessage.success('Webhook 创建成功')
        logAudit({ module: 'webhooks', action: 'create', targetName: formData.name })
      } else {
        await request.put(`/models/webhooks/${formData.id}`, payload)
        ElMessage.success('Webhook 更新成功')
        logAudit({ module: 'webhooks', action: 'update', targetName: formData.name, targetId: formData.id! })
      }
      dialogVisible.value = false
      fetchWebhooks()
    } catch (error) {
      ElMessage.error('提交失败，请重试')
    } finally {
      submitting.value = false
    }
  })
}

// 删除
const handleDelete = async (row: Webhook) => {
  try {
    await ElMessageBox.confirm(`确定要删除 Webhook "${row.name}" 吗？`, '提示', { type: 'warning' })
    await request.delete(`/models/webhooks/${row.id}`)
    ElMessage.success('删除成功')
    logAudit({ module: 'webhooks', action: 'delete', targetName: row.name, targetId: row.id })
    fetchWebhooks()
  } catch (error) {
    if (error !== 'cancel') ElMessage.error('删除失败')
  }
}

// 测试
const handleTest = async (row: any) => {
  row._testing = true
  try {
    const res = await request.post(`/models/webhooks/${row.id}/test`)
    testResult.success = res?.success ?? false
    testResult.message = res?.message || (res?.success ? '测试消息已发送' : '测试失败')
    testDialogVisible.value = true
  } catch (error) {
    testResult.success = false
    testResult.message = '测试请求失败'
    testDialogVisible.value = true
  } finally {
    row._testing = false
  }
}

onMounted(() => fetchWebhooks())
</script>

<style lang="scss" scoped>
.webhooks-view {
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

// URL 代码
.url-code {
  background: rgba(255, 255, 255, 0.06);
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.65);
  font-family: 'SF Mono', Monaco, monospace;
}

// 事件标签
.event-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.event-tag {
  font-size: 11px;
}

.no-event {
  color: rgba(255, 255, 255, 0.3);
  font-size: 13px;
}

// 投递状态
.delivery-status {
  .status-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 12px;
    margin-bottom: 2px;

    .status-label {
      color: rgba(255, 255, 255, 0.45);
    }
    .status-time {
      color: rgba(255, 255, 255, 0.65);
    }
    .failure-count {
      font-weight: 600;

      &.danger { color: #EF4444; }
      &.warning { color: #F59E0B; }
    }
  }
}

.no-delivery {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.3);
}

// 分页
.pagination-box {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

// 提示
.form-hint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  margin-top: 4px;
}

// 测试结果
.test-result {
  text-align: center;
  padding: 20px 0;

  .test-icon {
    margin-bottom: 16px;

    &.success { color: #10B981; }
    &.fail { color: #EF4444; }
  }

  .test-message {
    font-size: 15px;
    color: rgba(255, 255, 255, 0.85);
  }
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

// 移动端
@media (max-width: 767px) {
  .action-bar {
    flex-wrap: wrap;
    .search-box { width: 100%; max-width: none; }
  }
}
</style>
