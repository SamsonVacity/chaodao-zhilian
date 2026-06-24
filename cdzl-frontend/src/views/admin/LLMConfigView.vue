<!--
  LLM 配置管理
  管理 LLM 配置档案、测试连接、拉取模型列表
-->
<template>
  <div class="llm-config-page">
    <!-- 页面标题 -->
    <div class="page-header">
      <h2>
        <el-icon><Cpu /></el-icon>
        LLM 配置管理
      </h2>
      <p class="subtitle">管理 AI 大模型配置档案，支持多厂商、多端点、测试连接</p>
    </div>

    <!-- 概览卡片 -->
    <div class="stats-row">
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(124,58,237,0.15);">
          <el-icon :size="22"><Connection /></el-icon>
        </div>
        <div class="stat-info">
          <span class="stat-value">{{ configs.length }}</span>
          <span class="stat-label">配置档案</span>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(6,182,212,0.15);">
          <el-icon :size="22"><CircleCheck /></el-icon>
        </div>
        <div class="stat-info">
          <span class="stat-value">{{ activeProfileName || '—' }}</span>
          <span class="stat-label">当前激活</span>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(245,158,11,0.15);">
          <el-icon :size="22"><TrendCharts /></el-icon>
        </div>
        <div class="stat-info">
          <span class="stat-value">{{ runtimeInfo?.using_mock ? 'Mock' : (runtimeInfo?.protocol || '—') }}</span>
          <span class="stat-label">运行模式</span>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(16,185,129,0.15);">
          <el-icon :size="22"><Timer /></el-icon>
        </div>
        <div class="stat-info">
          <span class="stat-value">{{ lastTestLatency ? lastTestLatency + 'ms' : '—' }}</span>
          <span class="stat-label">最近延迟</span>
        </div>
      </div>
    </div>

    <!-- 操作栏 -->
    <div class="action-bar">
      <div class="action-left">
        <el-select
          v-model="endpointMode"
          placeholder="端点模式"
          size="default"
          style="width: 160px"
          @change="handleEndpointModeChange"
        >
          <el-option label="统一端点" value="unified" />
          <el-option label="独立端点" value="independent" />
        </el-select>
      </div>
      <div class="action-right">
        <el-button type="primary" @click="openCreateDialog">
          <el-icon><Plus /></el-icon>
          新建配置
        </el-button>
        <el-button @click="refreshPanel" :loading="loading">
          <el-icon><Refresh /></el-icon>
          刷新
        </el-button>
      </div>
    </div>

    <!-- 配置档案列表 -->
    <el-table
      :data="configs"
      v-loading="loading"
      stripe
      class="config-table"
      empty-text="暂无 LLM 配置，点击「新建配置」添加"
    >
      <el-table-column prop="name" label="配置名称" min-width="160">
        <template #default="{ row }">
          <div class="profile-name">
            <span class="name-text">{{ row.name }}</span>
            <el-tag
              v-if="activeProfileId === row.id"
              type="success"
              size="small"
              effect="dark"
              class="active-tag"
            >
              已激活
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column prop="protocol" label="协议" width="120">
        <template #default="{ row }">
          <el-tag
            :type="protocolTagType(row.protocol)"
            size="small"
            effect="dark"
          >
            {{ row.protocol }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="model" label="模型" min-width="160" show-overflow-tooltip />
      <el-table-column prop="base_url" label="Base URL" min-width="200" show-overflow-tooltip>
        <template #default="{ row }">
          <code class="url-code">{{ row.base_url }}</code>
        </template>
      </el-table-column>
      <el-table-column label="参数" width="140">
        <template #default="{ row }">
          <span class="param-text">
            T:{{ row.temperature || row.temperature === 0 ? row.temperature : 0.7 }}
            &nbsp;MT:{{ row.max_tokens || 4096 }}
          </span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="280" fixed="right">
        <template #default="{ row }">
          <el-button
            link
            type="primary"
            size="small"
            @click="testConnection(row)"
            :loading="testingId === row.id"
          >
            <el-icon><Connection /></el-icon>
            测试
          </el-button>
          <el-button
            link
            type="primary"
            size="small"
            @click="fetchModelList(row)"
            :loading="fetchingId === row.id"
          >
            <el-icon><Search /></el-icon>
            拉取模型
          </el-button>
          <el-button
            link
            type="success"
            size="small"
            @click="activateConfig(row)"
            :disabled="activeProfileId === row.id"
          >
            <el-icon><CircleCheck /></el-icon>
            激活
          </el-button>
          <el-dropdown trigger="click" @command="(cmd: string) => handleRowCommand(cmd, row)">
            <el-button link type="info" size="small">
              <el-icon><MoreFilled /></el-icon>
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="edit">
                  <el-icon><Edit /></el-icon> 编辑
                </el-dropdown-item>
                <el-dropdown-item command="copy">
                  <el-icon><CopyDocument /></el-icon> 复制
                </el-dropdown-item>
                <el-dropdown-item command="delete" divided>
                  <el-icon><Delete /></el-icon> 删除
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
      </el-table-column>
    </el-table>

    <!-- 模型列表弹窗 -->
    <el-dialog v-model="modelListVisible" title="可用模型列表" width="560px" class="model-list-dialog">
      <div class="model-list-header" v-if="fetchingModelsFrom">
        <el-tag type="info" size="small">{{ fetchingModelsFrom }}</el-tag>
        <span class="model-count">共 {{ fetchedModels.length }} 个模型</span>
      </div>
      <el-table :data="fetchedModels" max-height="360" stripe size="small">
        <el-table-column prop="id" label="模型 ID" min-width="240" show-overflow-tooltip />
        <el-table-column prop="owned_by" label="提供商" width="140">
          <template #default="{ row }">
            <el-tag size="small" type="info">{{ row.owned_by }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="modelListVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 编辑/创建弹窗 -->
    <el-dialog
      v-model="editorVisible"
      :title="editingProfile ? '编辑 LLM 配置' : '新建 LLM 配置'"
      width="640px"
      class="editor-dialog"
      destroy-on-close
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        label-width="100px"
        label-position="right"
      >
        <el-form-item label="配置名称" prop="name">
          <el-input v-model="formData.name" placeholder="如：GPT-4o 主力、Claude 写作" />
        </el-form-item>

        <el-form-item label="厂商预设" v-if="!editingProfile">
          <el-select
            v-model="selectedPreset"
            placeholder="选择预设快速填充"
            clearable
            @change="applyPreset"
            style="width: 100%"
          >
            <el-option
              v-for="p in presets"
              :key="p.key"
              :label="`${p.label} — ${p.default_model}`"
              :value="p.key"
            />
          </el-select>
        </el-form-item>

        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="协议" prop="protocol">
              <el-select v-model="formData.protocol" style="width: 100%">
                <el-option label="OpenAI 兼容" value="openai" />
                <el-option label="Anthropic" value="anthropic" />
                <el-option label="Gemini" value="gemini" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="模型" prop="model">
              <el-input v-model="formData.model" placeholder="如 gpt-4o" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="Base URL" prop="base_url">
          <el-input v-model="formData.base_url" placeholder="如 https://api.openai.com/v1" />
        </el-form-item>

        <el-form-item label="API Key" prop="api_key">
          <el-input
            v-model="formData.api_key"
            type="password"
            show-password
            placeholder="sk-..."
          />
        </el-form-item>

        <el-row :gutter="12">
          <el-col :span="8">
            <el-form-item label="Temperature">
              <el-input-number
                v-model="formData.temperature"
                :min="0"
                :max="2"
                :step="0.1"
                :precision="1"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="Max Tokens">
              <el-input-number
                v-model="formData.max_tokens"
                :min="64"
                :max="128000"
                :step="512"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="超时(秒)">
              <el-input-number
                v-model="formData.timeout_seconds"
                :min="5"
                :max="600"
                :step="5"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
        </el-row>

        <el-divider content-position="left">高级设置</el-divider>

        <el-form-item label="额外 Header">
          <el-input
            v-model="extraHeadersStr"
            type="textarea"
            :rows="3"
            placeholder='{ "X-Custom-Header": "value" }  (JSON 格式)'
          />
        </el-form-item>

        <el-form-item label="额外 Body">
          <el-input
            v-model="extraBodyStr"
            type="textarea"
            :rows="3"
            placeholder='{ "response_format": {"type": "json_object"} }  (JSON 格式)'
          />
        </el-form-item>

        <el-form-item label="备注">
          <el-input
            v-model="formData.notes"
            type="textarea"
            :rows="2"
            placeholder="配置用途、注意事项等"
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="editorVisible = false">取消</el-button>
        <el-button type="primary" @click="saveProfile" :loading="saving">
          {{ editingProfile ? '保存修改' : '创建配置' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 测试结果弹窗 -->
    <el-dialog
      v-model="testResultVisible"
      title="连接测试结果"
      width="480px"
      class="test-dialog"
    >
      <div class="test-result" v-if="lastTestResult">
        <div class="result-status" :class="{ success: lastTestResult.ok, fail: !lastTestResult.ok }">
          <el-icon :size="48">
            <CircleCheck v-if="lastTestResult.ok" />
            <CircleClose v-else />
          </el-icon>
          <span class="result-label">{{ lastTestResult.ok ? '连接成功' : '连接失败' }}</span>
        </div>
        <div class="result-detail" v-if="lastTestResult.ok">
          <div class="detail-row">
            <span class="detail-label">模型</span>
            <span class="detail-value">{{ lastTestResult.model }}</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">延迟</span>
            <span class="detail-value">{{ lastTestResult.latency_ms }}ms</span>
          </div>
          <div class="detail-row">
            <span class="detail-label">预览</span>
            <span class="detail-value preview">{{ lastTestResult.preview }}</span>
          </div>
        </div>
        <div class="result-error" v-if="!lastTestResult.ok && lastTestResult.error">
          <p>{{ lastTestResult.error }}</p>
        </div>
      </div>
      <template #footer>
        <el-button @click="testResultVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import {
  Cpu, Connection, CircleCheck, CircleClose, TrendCharts,
  Timer, Plus, Refresh, Search, MoreFilled, Edit, CopyDocument, Delete,
} from '@element-plus/icons-vue'
import { llmControlApi } from '@/api/llmControl'
import { settingsApi } from '@/api/settings'
import type {
  LLMProfile, LLMControlConfig, LLMControlPanelData,
  LLMPreset, LLMRuntimeSummary, LLMTestResult, ModelItem,
} from '@/api/llmControl'

// ========================================
// 状态
// ========================================
const loading = ref(false)
const saving = ref(false)
const testingId = ref<string | null>(null)
const fetchingId = ref<string | null>(null)
const endpointMode = ref<'unified' | 'independent'>('unified')

const configs = ref<LLMProfile[]>([])
const presets = ref<LLMPreset[]>([])
const runtimeInfo = ref<LLMRuntimeSummary | null>(null)
const activeProfileId = ref<string | null>(null)

const editorVisible = ref(false)
const editingProfile = ref<LLMProfile | null>(null)
const selectedPreset = ref<string | null>(null)
const extraHeadersStr = ref('{}')
const extraBodyStr = ref('{}')
const formRef = ref<FormInstance>()

const testResultVisible = ref(false)
const lastTestResult = ref<LLMTestResult | null>(null)
const lastTestLatency = ref<number | null>(null)

const modelListVisible = ref(false)
const fetchedModels = ref<ModelItem[]>([])
const fetchingModelsFrom = ref('')

const formData = reactive<Partial<LLMProfile>>({
  name: '',
  protocol: 'openai',
  model: '',
  base_url: '',
  api_key: '',
  temperature: 0.7,
  max_tokens: 4096,
  timeout_seconds: 120,
  extra_headers: {},
  extra_body: {},
  notes: '',
})

const formRules: FormRules = {
  name: [{ required: true, message: '请输入配置名称', trigger: 'blur' }],
  protocol: [{ required: true, message: '请选择协议', trigger: 'change' }],
  model: [{ required: true, message: '请输入模型名', trigger: 'blur' }],
  base_url: [{ required: true, message: '请输入 Base URL', trigger: 'blur' }],
  api_key: [{ required: true, message: '请输入 API Key', trigger: 'blur' }],
}

// ========================================
// 计算属性
// ========================================
const activeProfileName = computed(() => {
  if (!activeProfileId.value) return null
  const found = configs.value.find(c => c.id === activeProfileId.value)
  return found?.name || null
})

// ========================================
// 方法
// ========================================

function protocolTagType(protocol: string) {
  const map: Record<string, string> = { openai: '', anthropic: 'warning', gemini: 'success' }
  return map[protocol] || 'info'
}

async function refreshPanel() {
  loading.value = true
  try {
    const data = await llmControlApi.getPanel() as LLMControlPanelData
    configs.value = data.config.profiles || []
    presets.value = data.presets || []
    runtimeInfo.value = data.runtime
    activeProfileId.value = data.config.active_profile_id
    endpointMode.value = data.config.endpoint_mode || 'unified'
  } catch (e: any) {
    ElMessage.error('加载 LLM 配置失败：' + (e?.message || '未知错误'))
  } finally {
    loading.value = false
  }
}

async function handleEndpointModeChange(mode: string) {
  try {
    const config: LLMControlConfig = {
      version: 1,
      active_profile_id: activeProfileId.value,
      endpoint_mode: mode as 'unified' | 'independent',
      profiles: configs.value,
    }
    await llmControlApi.saveConfig(config)
    ElMessage.success(`已切换为${mode === 'unified' ? '统一端点' : '独立端点'}模式`)
  } catch (e: any) {
    ElMessage.error('切换失败：' + (e?.message || '未知错误'))
  }
}

function resetForm() {
  Object.assign(formData, {
    name: '',
    protocol: 'openai' as const,
    model: '',
    base_url: '',
    api_key: '',
    temperature: 0.7,
    max_tokens: 4096,
    timeout_seconds: 120,
    extra_headers: {},
    extra_body: {},
    notes: '',
  })
  extraHeadersStr.value = '{}'
  extraBodyStr.value = '{}'
  selectedPreset.value = null
  editingProfile.value = null
}

function openCreateDialog() {
  resetForm()
  editorVisible.value = true
}

function openEditDialog(profile: LLMProfile) {
  editingProfile.value = profile
  Object.assign(formData, {
    name: profile.name,
    protocol: profile.protocol,
    model: profile.model,
    base_url: profile.base_url,
    api_key: profile.api_key,
    temperature: profile.temperature,
    max_tokens: profile.max_tokens,
    timeout_seconds: profile.timeout_seconds,
    extra_headers: profile.extra_headers || {},
    extra_body: profile.extra_body || {},
    notes: profile.notes || '',
  })
  extraHeadersStr.value = JSON.stringify(profile.extra_headers || {}, null, 2)
  extraBodyStr.value = JSON.stringify(profile.extra_body || {}, null, 2)
  editorVisible.value = true
}

function applyPreset(key: string) {
  const preset = presets.value.find(p => p.key === key)
  if (!preset) return
  formData.protocol = preset.protocol
  formData.base_url = preset.default_base_url
  formData.model = preset.default_model
}

async function saveProfile() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  // 解析高级 JSON
  let extraHeaders: Record<string, string> = {}
  let extraBody: Record<string, unknown> = {}
  try {
    extraHeaders = JSON.parse(extraHeadersStr.value || '{}')
  } catch {
    ElMessage.warning('额外 Header JSON 格式错误，已忽略')
  }
  try {
    extraBody = JSON.parse(extraBodyStr.value || '{}')
  } catch {
    ElMessage.warning('额外 Body JSON 格式错误，已忽略')
  }

  saving.value = true
  try {
    const payload = {
      name: formData.name!,
      protocol: formData.protocol!,
      model: formData.model!,
      base_url: formData.base_url!,
      api_key: formData.api_key!,
      temperature: formData.temperature ?? 0.7,
      max_tokens: formData.max_tokens ?? 4096,
      timeout_seconds: formData.timeout_seconds ?? 120,
      extra_headers: extraHeaders,
      extra_body: extraBody,
      notes: formData.notes || '',
    }

    if (editingProfile.value) {
      await settingsApi.updateLLMConfig(editingProfile.value.id, payload)
      ElMessage.success('配置已更新')
    } else {
      await settingsApi.createLLMConfig({
        name: payload.name,
        provider: payload.protocol as 'openai' | 'anthropic',
        api_key: payload.api_key,
        base_url: payload.base_url,
        model: payload.model,
      })
      ElMessage.success('配置已创建')
    }

    editorVisible.value = false
    await refreshPanel()
  } catch (e: any) {
    ElMessage.error('保存失败：' + (e?.message || '未知错误'))
  } finally {
    saving.value = false
  }
}

async function testConnection(profile: LLMProfile) {
  testingId.value = profile.id
  try {
    const result = await llmControlApi.testProfile(profile) as LLMTestResult
    lastTestResult.value = result
    if (result.ok) {
      lastTestLatency.value = result.latency_ms
    }
    testResultVisible.value = true
  } catch (e: any) {
    lastTestResult.value = {
      ok: false,
      provider_label: profile.protocol,
      model: profile.model,
      latency_ms: 0,
      preview: '',
      error: e?.message || '请求失败',
    }
    testResultVisible.value = true
  } finally {
    testingId.value = null
  }
}

async function fetchModelList(profile: LLMProfile) {
  fetchingId.value = profile.id
  try {
    const result = await llmControlApi.fetchModels({
      protocol: profile.protocol,
      base_url: profile.base_url,
      api_key: profile.api_key,
    })
    fetchedModels.value = result.items || []
    fetchingModelsFrom.value = `${profile.name} (${profile.protocol})`
    modelListVisible.value = true
    ElMessage.success(`拉取到 ${fetchedModels.value.length} 个模型`)
  } catch (e: any) {
    ElMessage.error('拉取模型列表失败：' + (e?.message || '未知错误'))
  } finally {
    fetchingId.value = null
  }
}

async function activateConfig(profile: LLMProfile) {
  try {
    await settingsApi.activateLLMConfig(profile.id)
    activeProfileId.value = profile.id
    ElMessage.success(`已激活「${profile.name}」`)
    await refreshPanel()
  } catch (e: any) {
    ElMessage.error('激活失败：' + (e?.message || '未知错误'))
  }
}

function handleRowCommand(command: string, row: LLMProfile) {
  switch (command) {
    case 'edit':
      openEditDialog(row)
      break
    case 'copy':
      copyProfile(row)
      break
    case 'delete':
      deleteProfile(row)
      break
  }
}

async function copyProfile(profile: LLMProfile) {
  try {
    await ElMessageBox.confirm(
      `将基于「${profile.name}」创建副本，是否继续？`,
      '复制配置',
      { confirmButtonText: '复制', cancelButtonText: '取消', type: 'info' }
    )
    await settingsApi.createLLMConfig({
      name: `${profile.name} (副本)`,
      provider: profile.protocol as 'openai' | 'anthropic',
      api_key: profile.api_key,
      base_url: profile.base_url,
      model: profile.model,
    })
    ElMessage.success('副本已创建')
    await refreshPanel()
  } catch {
    // 取消
  }
}

async function deleteProfile(profile: LLMProfile) {
  try {
    await ElMessageBox.confirm(
      `确定要删除配置「${profile.name}」吗？此操作不可撤销。`,
      '删除确认',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' }
    )
    await settingsApi.deleteLLMConfig(profile.id)
    if (activeProfileId.value === profile.id) {
      activeProfileId.value = null
    }
    ElMessage.success('已删除')
    await refreshPanel()
  } catch {
    // 取消
  }
}

// ========================================
// 初始化
// ========================================
onMounted(() => {
  refreshPanel()
})
</script>

<style lang="scss" scoped>
.llm-config-page {
  max-width: 1200px;
}

// ========================================
// 页面标题
// ========================================
.page-header {
  margin-bottom: 24px;

  h2 {
    font-size: 20px;
    font-weight: 600;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 6px 0;
  }

  .subtitle {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.45);
    margin: 0;
  }
}

// ========================================
// 统计卡片行
// ========================================
.stats-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 24px;
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  backdrop-filter: blur(12px);
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.1);
    transform: translateY(-1px);
  }

  .stat-icon {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #A78BFA;
    flex-shrink: 0;
  }

  .stat-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;

    .stat-value {
      font-size: 18px;
      font-weight: 600;
      color: #fff;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .stat-label {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.45);
    }
  }
}

// ========================================
// 操作栏
// ========================================
.action-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  gap: 12px;
  flex-wrap: wrap;

  .action-left,
  .action-right {
    display: flex;
    align-items: center;
    gap: 8px;
  }
}

// ========================================
// 配置表格
// ========================================
.config-table {
  border-radius: 12px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);

  // 深色表格行
  :deep(.el-table__header) {
    th {
      background: rgba(255, 255, 255, 0.04);
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      color: rgba(255, 255, 255, 0.55);
      font-weight: 500;
    }
  }

  :deep(.el-table__body) {
    tr {
      background: transparent;
      &:hover > td {
        background: rgba(124, 58, 237, 0.06) !important;
      }
    }
    td {
      border-bottom: 1px solid rgba(255, 255, 255, 0.04);
      color: rgba(255, 255, 255, 0.78);
    }
  }

  :deep(.el-table__empty-text) {
    color: rgba(255, 255, 255, 0.35);
  }
}

.profile-name {
  display: flex;
  align-items: center;
  gap: 8px;

  .name-text {
    font-weight: 500;
    color: #fff;
  }

  .active-tag {
    flex-shrink: 0;
  }
}

.url-code {
  font-family: 'JetBrains Mono', 'Fira Code', monospace;
  font-size: 12px;
  color: rgba(6, 182, 212, 0.85);
  background: rgba(6, 182, 212, 0.06);
  padding: 2px 6px;
  border-radius: 4px;
}

.param-text {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
  font-family: 'JetBrains Mono', monospace;
}

// ========================================
// 模型列表弹窗
// ========================================
.model-list-dialog {
  .model-list-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;

    .model-count {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.55);
    }
  }
}

// ========================================
// 测试结果弹窗
// ========================================
.test-dialog {
  .test-result {
    text-align: center;

    .result-status {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 24px 0;

      .result-label {
        font-size: 18px;
        font-weight: 600;
      }

      &.success {
        color: #10B981;
        .el-icon { color: #10B981; }
      }

      &.fail {
        color: #EF4444;
        .el-icon { color: #EF4444; }
      }
    }

    .result-detail {
      text-align: left;
      padding: 16px;
      background: rgba(255, 255, 255, 0.03);
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.06);

      .detail-row {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        padding: 8px 0;
        border-bottom: 1px solid rgba(255, 255, 255, 0.04);

        &:last-child { border-bottom: none; }

        .detail-label {
          font-size: 13px;
          color: rgba(255, 255, 255, 0.45);
          flex-shrink: 0;
          margin-right: 12px;
        }

        .detail-value {
          font-size: 13px;
          color: rgba(255, 255, 255, 0.85);
          text-align: right;
          word-break: break-all;

          &.preview {
            font-style: italic;
            color: rgba(255, 255, 255, 0.65);
          }
        }
      }
    }

    .result-error {
      margin-top: 16px;
      padding: 12px;
      background: rgba(239, 68, 68, 0.08);
      border: 1px solid rgba(239, 68, 68, 0.2);
      border-radius: 8px;

      p {
        color: rgba(239, 68, 68, 0.9);
        font-size: 13px;
        margin: 0;
        word-break: break-all;
      }
    }
  }
}

// ========================================
// 弹窗深色覆盖
// ========================================
:deep(.el-dialog) {
  --el-dialog-bg-color: #0C0C1D;
  --el-dialog-title-font-size: 18px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.06);

  .el-dialog__header {
    padding: 20px 24px 0;
  }

  .el-dialog__body {
    padding: 16px 24px;
  }

  .el-dialog__footer {
    padding: 12px 24px 20px;
  }
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .stats-row {
    grid-template-columns: repeat(2, 1fr);
  }

  .action-bar {
    flex-direction: column;
    align-items: stretch;

    .action-left,
    .action-right {
      justify-content: space-between;
    }
  }
}
</style>
