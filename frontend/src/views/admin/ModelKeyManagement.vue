<!--
  管理后台 — 模型 API Key 管理（集中密钥保险箱）
  包含：Key 列表/新增/编辑/删除/启用禁用/连通性验证
-->
<template>
  <div class="model-key-management">
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title">模型 API Key 管理</h2>
        <span class="key-count">共 {{ keys.length }} 个 Key</span>
      </div>
      <div class="header-actions">
        <el-button @click="handleVerifyAll" :loading="verifyingAll">
          <el-icon><Connection /></el-icon>
          批量验证
        </el-button>
        <el-button type="primary" @click="openCreateDialog">
          <el-icon><Plus /></el-icon>
          新增 Key
        </el-button>
      </div>
    </div>

    <!-- 筛选栏 -->
    <div class="filter-bar">
      <el-select v-model="filterProvider" placeholder="按供应商筛选" clearable size="small" @change="fetchKeys">
        <el-option v-for="p in providerOptions" :key="p" :label="p" :value="p" />
      </el-select>
      <el-select v-model="filterActive" placeholder="按状态筛选" clearable size="small" @change="fetchKeys">
        <el-option label="启用" value="true" />
        <el-option label="禁用" value="false" />
      </el-select>
    </div>

    <!-- Key 列表 -->
    <el-table v-loading="loading" :data="filteredKeys" class="key-table" empty-text="暂无模型 API Key" stripe>
      <el-table-column label="供应商" min-width="120">
        <template #default="{ row }">
          <div class="provider-cell">
            <el-tag :type="providerTagType(row.providerName)" size="small" effect="plain">
              {{ row.providerName }}
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column label="API Key" min-width="140">
        <template #default="{ row }">
          <code class="key-masked">{{ maskKey(row.apiKey) }}</code>
        </template>
      </el-table-column>

      <el-table-column label="Base URL" min-width="200">
        <template #default="{ row }">
          <span class="url-text">{{ row.baseUrl || '—' }}</span>
        </template>
      </el-table-column>

      <el-table-column label="模型" min-width="120">
        <template #default="{ row }">
          <span class="model-text">{{ row.modelName || '—' }}</span>
        </template>
      </el-table-column>

      <el-table-column label="连通性" min-width="160">
        <template #default="{ row }">
          <div class="verification-cell">
            <el-tag
              :type="verificationTagType(row.verificationStatus)"
              size="small"
              effect="plain"
            >
              {{ verificationLabel(row.verificationStatus) }}
            </el-tag>
            <span v-if="row.lastVerifiedAt" class="verified-time">
              {{ formatTime(row.lastVerifiedAt) }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column label="状态" width="90">
        <template #default="{ row }">
          <el-switch
            v-model="row.isActive"
            :active-text="''"
            :inactive-text="''"
            inline-prompt
            @change="(val: boolean) => handleToggle(row, val)"
          />
        </template>
      </el-table-column>

      <el-table-column label="优先级" width="80">
        <template #default="{ row }">
          <span class="priority-text">{{ row.priority }}</span>
        </template>
      </el-table-column>

      <el-table-column label="备注" min-width="150">
        <template #default="{ row }">
          <span class="remark-text">{{ row.remark || '—' }}</span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="220" fixed="right">
        <template #default="{ row }">
          <el-button link type="success" size="small" @click="handleVerify(row)" :loading="row._verifying">
            <el-icon><Connection /></el-icon> 验证
          </el-button>
          <el-button link type="primary" size="small" @click="openEditDialog(row)">
            <el-icon><Edit /></el-icon> 编辑
          </el-button>
          <el-popconfirm
            title="确定要删除该 Key 吗？此操作不可恢复。"
            confirm-button-text="删除"
            cancel-button-text="取消"
            confirm-button-type="danger"
            @confirm="handleDelete(row)"
          >
            <template #reference>
              <el-button link type="danger" size="small">
                <el-icon><Delete /></el-icon>
              </el-button>
            </template>
          </el-popconfirm>
        </template>
      </el-table-column>
    </el-table>

    <!-- 新增/编辑弹窗 -->
    <el-dialog
      v-model="dialogVisible"
      :title="isEditing ? '编辑模型 API Key' : '新增模型 API Key'"
      width="560px"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="供应商" prop="providerName">
          <el-select v-model="form.providerName" placeholder="选择供应商" filterable allow-create>
            <el-option v-for="p in providerOptions" :key="p" :label="p" :value="p" />
          </el-select>
        </el-form-item>
        <el-form-item label="API Key" :prop="isEditing ? '' : 'apiKey'">
          <el-input
            v-model="form.apiKey"
            :placeholder="isEditing ? '留空则不修改' : '输入 API Key'"
            :type="showKey ? 'text' : 'password'"
          >
            <template #append>
              <el-button @click="showKey = !showKey">
                <el-icon><View v-if="!showKey" /><Hide v-else /></el-icon>
              </el-button>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item label="Base URL">
          <el-input v-model="form.baseUrl" placeholder="如 https://api.openai.com/v1" />
        </el-form-item>
        <el-form-item label="模型名称">
          <el-input v-model="form.modelName" placeholder="如 gpt-4o、deepseek-chat（可选）" />
        </el-form-item>

        <el-form-item label="优先级">
          <el-input-number v-model="form.priority" :min="0" :max="999" />
          <span class="form-hint">数字越小优先级越高</span>
        </el-form-item>
        <el-form-item label="过期时间">
          <el-date-picker v-model="form.expiresAt" type="datetime" placeholder="选择过期时间（可选）" value-format="YYYY-MM-DDTHH:mm:ss.SSSZ" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" placeholder="备注信息（可选）" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">
          {{ isEditing ? '保存' : '创建' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Edit, Delete, View, Hide, Connection } from '@element-plus/icons-vue'
import {
  getModelApiKeys, createModelApiKey, updateModelApiKey, deleteModelApiKey, toggleModelApiKey,
  verifyModelApiKey, verifyAllModelApiKeys,
  type ModelApiKey
} from '@/api/modelApiKeys'
import type { FormInstance, FormRules } from 'element-plus'

const loading = ref(false)
const saving = ref(false)
const keys = ref<ModelApiKey[]>([])
const dialogVisible = ref(false)
const isEditing = ref(false)
const editingId = ref('')
const showKey = ref(false)
const formRef = ref<FormInstance>()

const filterProvider = ref('')
const filterActive = ref('')
const verifyingAll = ref(false)

const providerOptions = [
  // 原生模型供应商
  'openai', 'anthropic', 'google', 'deepseek', 'mimo',
  'mistral', 'xai', 'minimax', 'qwen', 'glm',
  // 兼容接口
  'openai-compatible', 'anthropic-compatible',
]

const form = reactive({
  providerName: '',
  apiKey: '',
  baseUrl: '',
  modelName: '',
  priority: 0,
  expiresAt: '',
  remark: '',
})

const rules: FormRules = {
  providerName: [{ required: true, message: '请选择供应商', trigger: 'change' }],
  apiKey: [{ required: true, message: '请输入 API Key', trigger: 'blur' }],
}

const filteredKeys = computed(() => {
  let result = keys.value
  if (filterProvider.value) {
    result = result.filter(k => k.providerName === filterProvider.value)
  }
  if (filterActive.value !== '') {
    const active = filterActive.value === 'true'
    result = result.filter(k => k.isActive === active)
  }
  return result
})

const providerTagType = (provider: string) => {
  const map: Record<string, string> = {
    openai: 'success',
    anthropic: 'warning',
    google: 'primary',
    deepseek: '',
    mimo: 'warning',
    mistral: 'info',
    xai: 'danger',
    minimax: 'danger',
    qwen: '',
    glm: 'info',
    'openai-compatible': '',
    'anthropic-compatible': 'warning',
    volcengine: 'warning',
  }
  return map[provider?.toLowerCase()] || 'info'
}

const verificationTagType = (status?: string) => {
  const map: Record<string, string> = {
    valid: 'success',
    invalid: 'danger',
    error: 'warning',
    pending: 'info',
  }
  return map[status || 'pending'] || 'info'
}

const verificationLabel = (status?: string) => {
  const map: Record<string, string> = {
    valid: '✓ 有效',
    invalid: '✗ 无效',
    error: '⚠ 错误',
    pending: '待验证',
  }
  return map[status || 'pending'] || '未知'
}

const formatTime = (time?: string) => {
  if (!time) return ''
  const d = new Date(time)
  const now = new Date()
  const diffMs = now.getTime() - d.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return '刚刚'
  if (diffMin < 60) return `${diffMin}分钟前`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour}小时前`
  return d.toLocaleDateString()
}

/** 脱敏：只显示前缀 + 后4位 */
const maskKey = (key?: string) => {
  if (!key) return '••••••••'
  if (key.length <= 12) return '••••••••' + key.slice(-4)
  return key.slice(0, 6) + '••••••••' + key.slice(-4)
}

const fetchKeys = async () => {
  loading.value = true
  try {
    const params: any = {}
    if (filterProvider.value) params.providerName = filterProvider.value
    if (filterActive.value !== '') params.isActive = filterActive.value
    const res = await getModelApiKeys(params)
    keys.value = Array.isArray(res) ? res : ((res as any)?.data || [])
  } catch (err) {
    console.error('获取 Key 列表失败', err)
  } finally {
    loading.value = false
  }
}

const openCreateDialog = () => {
  isEditing.value = false
  editingId.value = ''
  showKey.value = false
  Object.assign(form, {
    providerName: '',
    apiKey: '',
    baseUrl: '',
    modelName: '',
    priority: 0,
    expiresAt: '',
    remark: '',
  })
  dialogVisible.value = true
}

const openEditDialog = (row: ModelApiKey) => {
  isEditing.value = true
  editingId.value = row.id
  showKey.value = false
  Object.assign(form, {
    providerName: row.providerName,
    apiKey: '', // 不回填密钥
    baseUrl: row.baseUrl || '',
    modelName: row.modelName || '',
    priority: row.priority || 0,
    expiresAt: row.expiresAt || '',
    remark: row.remark || '',
  })
  dialogVisible.value = true
}

const handleSave = async () => {
  if (!formRef.value) return
  await formRef.value.validate(async (valid) => {
    if (!valid) return
    saving.value = true
    try {
      if (isEditing.value) {
        const payload: any = {
          providerName: form.providerName,
          baseUrl: form.baseUrl,
          modelName: form.modelName || null,
          priority: form.priority,
          expiresAt: form.expiresAt || null,
          remark: form.remark,
        }
        // 只在填写了新 key 时才更新
        if (form.apiKey) payload.apiKey = form.apiKey
        await updateModelApiKey(editingId.value, payload)
        ElMessage.success('Key 已更新')
      } else {
        await createModelApiKey({
          providerName: form.providerName,
          apiKey: form.apiKey,
          baseUrl: form.baseUrl,
          modelName: form.modelName || undefined,
          priority: form.priority,
          expiresAt: form.expiresAt || undefined,
          remark: form.remark,
        })
        ElMessage.success('Key 已创建')
      }
      dialogVisible.value = false
      fetchKeys()
    } catch (err) {
      console.error('保存失败', err)
    } finally {
      saving.value = false
    }
  })
}

const handleToggle = async (row: ModelApiKey, val: boolean) => {
  try {
    await toggleModelApiKey(row.id, val)
    ElMessage.success(val ? '已启用' : '已禁用')
  } catch (err) {
    // 回滚 UI
    row.isActive = !val
    console.error('切换状态失败', err)
  }
}

const handleDelete = async (row: ModelApiKey) => {
  try {
    await deleteModelApiKey(row.id)
    ElMessage.success('Key 已删除')
    fetchKeys()
  } catch (err) {
    console.error('删除失败', err)
  }
}

const handleVerify = async (row: ModelApiKey & { _verifying?: boolean }) => {
  row._verifying = true
  try {
    const res = await verifyModelApiKey(row.id)
    if (res.success) {
      ElMessage.success(`验证通过 (${res.latencyMs}ms)`)
    } else {
      ElMessage.warning(`验证失败: ${res.error || '未知错误'}`)
    }
    fetchKeys()
  } catch (err) {
    console.error('验证失败', err)
  } finally {
    row._verifying = false
  }
}

const handleVerifyAll = async () => {
  verifyingAll.value = true
  try {
    const res = await verifyAllModelApiKeys()
    ElMessage.success(`验证完成: ${res.valid} 有效, ${res.invalid} 无效, ${res.errors} 错误`)
    fetchKeys()
  } catch (err) {
    console.error('批量验证失败', err)
  } finally {
    verifyingAll.value = false
  }
}

onMounted(fetchKeys)
</script>

<style lang="scss" scoped>
.model-key-management {
  .page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 20px;

    .header-left {
      display: flex;
      align-items: baseline;
      gap: 12px;

      .page-title {
        font-size: 20px;
        font-weight: 600;
        color: var(--text-primary);
        margin: 0;
      }

      .key-count {
        font-size: 13px;
        color: var(--text-secondary);
      }
    }

    .header-actions {
      display: flex;
      gap: 8px;
    }
  }

  .filter-bar {
    display: flex;
    gap: 12px;
    margin-bottom: 16px;
  }

  .key-table {
    background: var(--content-bg);
    border-radius: 8px;
    overflow: hidden;

    .provider-cell {
      display: flex;
      align-items: center;
    }

    .key-masked {
      font-family: 'SF Mono', 'Fira Code', monospace;
      font-size: 12px;
      color: var(--text-secondary);
      background: rgba(99, 102, 241, 0.06);
      padding: 2px 6px;
      border-radius: 4px;
    }

    .url-text {
      font-size: 13px;
      color: var(--text-regular);
      word-break: break-all;
    }

    .model-text {
      font-size: 13px;
      color: var(--text-regular);
    }

    .verification-cell {
      display: flex;
      align-items: center;
      gap: 6px;

      .verified-time {
        font-size: 11px;
        color: var(--text-secondary);
      }
    }

    .priority-text {
      font-size: 14px;
      font-weight: 500;
      color: var(--text-primary);
    }

    .remark-text {
      font-size: 13px;
      color: var(--text-regular);
    }
  }

  .form-hint {
    margin-left: 8px;
    font-size: 12px;
    color: var(--text-secondary);
  }
}

@media (max-width: 767px) {
  .model-key-management {
    .page-header {
      flex-direction: column;
      gap: 12px;
      align-items: flex-start;
      .el-button { width: 100%; }
    }
    .filter-bar {
      flex-direction: column;
    }
    .key-table {
      display: block;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }
  }
}
</style>
