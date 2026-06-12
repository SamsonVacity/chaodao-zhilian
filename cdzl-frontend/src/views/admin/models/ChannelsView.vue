<!--
  渠道管理
  管理 API Key 配置
-->
<template>
  <div class="channels-view">
    <!-- 操作栏 -->
    <div class="action-bar">
      <el-button type="primary" @click="handleAdd">
        <el-icon><Plus /></el-icon>
        添加渠道
      </el-button>
      <el-button type="success" @click="handleTestAll">
        <el-icon><Connection /></el-icon>
        批量测试
      </el-button>
      <div class="search-box">
        <el-input
          v-model="searchQuery"
          placeholder="搜索渠道名称..."
          clearable
          @clear="handleSearch"
          @keyup.enter="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
      </div>
    </div>

    <!-- 负载均衡策略配置 -->
    <el-card class="strategy-card" shadow="hover">
      <template #header>
        <div class="strategy-header">
          <span class="strategy-title">
            <el-icon><Operation /></el-icon>
            负载均衡策略
          </span>
          <el-tag type="info" size="small">全局配置</el-tag>
        </div>
      </template>
      <div class="strategy-content">
        <div class="strategy-options">
          <el-radio-group v-model="balanceStrategy" @change="handleStrategyChange">
            <el-radio-button value="weight">
              <el-icon><Histogram /></el-icon>
              权重优先
            </el-radio-button>
            <el-radio-button value="latency">
              <el-icon><Timer /></el-icon>
              延迟优先
            </el-radio-button>
            <el-radio-button value="random">
              <el-icon><RefreshRight /></el-icon>
              随机
            </el-radio-button>
          </el-radio-group>
        </div>
        <div class="strategy-desc">
          <el-text type="info" size="small">
            {{ getStrategyDesc(balanceStrategy) }}
          </el-text>
        </div>
      </div>
    </el-card>

    <!-- 渠道列表 -->
    <el-card class="table-card" shadow="hover">
      <el-table
        :data="channels"
        stripe
        border
        v-loading="loading"
        empty-text="暂未添加渠道"
      >
        <el-table-column prop="name" label="渠道名称" min-width="150" />
        <el-table-column prop="type" label="类型" width="120">
          <template #default="{ row }">
            <el-tag>{{ getChannelType(row.type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="group" label="分组" width="120">
          <template #default="{ row }">
            <el-tag
              v-for="g in (row.group || 'default').split(',').filter(Boolean)"
              :key="g"
              size="small"
              type="success"
              style="margin-right: 4px"
            >
              {{ g }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="权重" width="200">
          <template #default="{ row }">
            <div class="weight-cell">
              <el-progress
                :percentage="row.weight || 0"
                :stroke-width="8"
                :color="getWeightColor(row.weight)"
                :show-text="false"
              />
              <span class="weight-value">{{ row.weight || 0 }}</span>
              <el-slider
                v-model="row.weight"
                :min="0"
                :max="100"
                :step="5"
                size="small"
                class="weight-slider"
                @change="handleWeightChange(row)"
              />
            </div>
          </template>
        </el-table-column>
        <el-table-column label="健康状态" width="160">
          <template #default="{ row }">
            <div class="health-cell">
              <el-tag
                :type="getHealthType(row)"
                size="small"
                effect="dark"
              >
                <el-icon v-if="getHealthStatus(row) === 'good'"><CircleCheckFilled /></el-icon>
                <el-icon v-else-if="getHealthStatus(row) === 'warning'"><WarningFilled /></el-icon>
                <el-icon v-else><CircleCloseFilled /></el-icon>
                {{ getHealthLabel(row) }}
              </el-tag>
              <div v-if="row.responseTime" class="latency-info">
                {{ row.responseTime }}ms
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="baseUrl" label="Base URL" min-width="200" show-overflow-tooltip />
        <el-table-column prop="models" label="支持模型" min-width="180">
          <template #default="{ row }">
            <el-tag
              v-for="model in row.models?.slice(0, 3)"
              :key="model"
              size="small"
              class="model-tag"
            >
              {{ model }}
            </el-tag>
            <el-tag v-if="row.models?.length > 3" size="small" type="info">
              +{{ row.models.length - 3 }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="100">
          <template #default="{ row }">
            <el-switch
              v-model="row.status"
              :active-value="1"
              :inactive-value="0"
              @change="handleStatusChange(row)"
            />
          </template>
        </el-table-column>
        <el-table-column prop="priority" label="优先级" width="100">
          <template #default="{ row }">
            <el-input-number
              v-model="row.priority"
              :min="0"
              :max="100"
              size="small"
              @change="handlePriorityChange(row)"
            />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="200" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="handleEdit(row)">
              <el-icon><Edit /></el-icon>
              编辑
            </el-button>
            <el-button type="success" link size="small" @click="handleTest(row)">
              <el-icon><Connection /></el-icon>
              测试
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
      :title="dialogType === 'add' ? '添加渠道' : '编辑渠道'"
      width="600px"
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        label-width="100px"
      >
        <el-form-item label="渠道名称" prop="name">
          <el-input v-model="formData.name" placeholder="请输入渠道名称" />
        </el-form-item>
        <el-form-item label="模型" prop="type">
          <el-select v-model="formData.type" placeholder="请选择模型类型" filterable @change="handleTypeChange">
            <el-option
              v-for="item in channelTypes"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="Base URL" prop="baseUrl">
          <el-input v-model="formData.baseUrl" placeholder="请输入 API 地址" />
        </el-form-item>
        <el-form-item label="API Key" prop="apiKey">
          <el-input
            v-model="formData.apiKey"
            type="password"
            show-password
            :placeholder="formData.type === 'local' ? '本地推理通常不需要 API Key' : '请输入 API Key'"
          />
          <div v-if="formData.type === 'local'" class="form-hint">本地推理可留空</div>
        </el-form-item>
        <el-form-item label="支持模型" prop="models">
          <el-select
            v-model="formData.models"
            multiple
            filterable
            allow-create
            default-first-option
            placeholder="请选择支持的模型"
          >
            <el-option
              v-for="model in availableModels"
              :key="model"
              :label="model"
              :value="model"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="优先级">
          <el-input-number v-model="formData.priority" :min="0" :max="100" />
        </el-form-item>
        <el-form-item label="权重">
          <el-input-number v-model="formData.weight" :min="0" :max="100" />
          <div class="form-hint">同组多渠道时权重越高分配越多的请求</div>
        </el-form-item>
        <el-form-item label="分组">
          <el-input v-model="formData.group" placeholder="default" />
          <div class="form-hint">逗号分隔多组，如 "vip,default"</div>
        </el-form-item>
        <el-form-item label="模型映射">
          <el-input v-model="formData.modelMapping" type="textarea" :rows="2" placeholder='{"gpt-4":"gpt-4o-mini"}' />
          <div class="form-hint">JSON 格式：用户请求模型 → 实际调用模型</div>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="formData.remark" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSubmit" :loading="submitting">
          {{ dialogType === 'add' ? '添加' : '保存' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { Plus, Connection, Search, Edit, Delete, Operation, Histogram, Timer, RefreshRight, CircleCheckFilled, WarningFilled, CircleCloseFilled } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import request from '@/api/request'

// 渠道类型 → 默认 Base URL 映射
const providerBaseUrlMap: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  deepseek: 'https://api.deepseek.com',
  google: 'https://generativelanguage.googleapis.com',
  local: 'http://localhost:11434/v1',
}

// 模型类型列表（3 个默认选项 + API 动态加载）
const channelTypes = ref([
  { value: 'openai', label: 'OpenAI 兼容' },
  { value: 'anthropic', label: 'Anthropic 兼容' },
  { value: 'local', label: '本地推理' },
])

// 加载全部 provider 追加到 channelTypes
const fetchProviders = async () => {
  try {
    const res = await request.get('/models/models/providers')
    const providers = Array.isArray(res) ? res : (res?.data || [])
    const existing = new Set(channelTypes.value.map(t => t.value))
    for (const p of providers) {
      if (!existing.has(p)) {
        channelTypes.value.push({ value: p, label: p })
      }
    }
  } catch (e) { console.error('获取 provider 列表失败:', e) }
}

// 默认兼容模型选项（始终排在最前面）
const defaultCompatModels = ['OpenAI 兼容', 'Anthropic 兼容']

// 当前选中 provider 对应的可用模型（含默认兼容项）
const availableModels = ref<string[]>([...defaultCompatModels])

// 常见本地模型列表
const localModels = [
  'llama3.1', 'llama3.2', 'llama3.3',
  'qwen2.5', 'qwen2.5-coder',
  'deepseek-v2', 'deepseek-coder-v2',
  'mistral', 'mixtral',
  'gemma2', 'phi3', 'codellama',
  'yi', 'internlm2', 'chatglm3',
]

// 按 provider 获取模型列表
const fetchModelsByProvider = async (provider: string) => {
  if (!provider || provider === 'other') {
    availableModels.value = [...defaultCompatModels]
    return
  }
  if (provider === 'local') {
    availableModels.value = [...localModels]
    return
  }
  try {
    const res = await request.get('/models/models', {
      params: { provider, pageSize: 200 }
    })
    const data = res?.data ?? res
    const list = Array.isArray(data) ? data : (data?.data || data?.items || [])
    availableModels.value = [...defaultCompatModels, ...list.map((m: any) => m.name)]
  } catch (error) {
    console.error('获取模型列表失败:', error)
    availableModels.value = [...defaultCompatModels]
  }
}

// 类型变化时：预填 Base URL + 加载模型列表
const handleTypeChange = (type: string) => {
  formData.baseUrl = providerBaseUrlMap[type] || ''
  formData.models = []
  fetchModelsByProvider(type)
}

// 负载均衡策略
const balanceStrategy = ref<'weight' | 'latency' | 'random'>('weight')

// 策略描述
const getStrategyDesc = (strategy: string) => {
  const descMap: Record<string, string> = {
    weight: '同优先级组内按权重比例分配请求，权重越高获得越多流量',
    latency: '优先选择响应时间最短的渠道，自动适配网络波动',
    random: '同优先级组内完全随机选择渠道，简单均匀分配'
  }
  return descMap[strategy] || ''
}

// 策略变更
const handleStrategyChange = async (val: string) => {
  try {
    await request.put('/models/settings', { balanceStrategy: val })
    ElMessage.success('负载均衡策略更新成功')
  } catch {
    // 静默处理，后端可能暂未实现
    console.warn('策略保存失败，后端可能暂未实现此接口')
  }
}

// 权重颜色
const getWeightColor = (weight: number) => {
  if (weight >= 80) return '#22c55e'
  if (weight >= 50) return '#3b82f6'
  if (weight >= 20) return '#f59e0b'
  return '#94a3b8'
}

// 权重变更
const handleWeightChange = async (row: any) => {
  try {
    await request.put(`/models/channels/${row.id}`, { weight: row.weight })
    ElMessage.success('权重更新成功')
  } catch (error) {
    console.error('权重更新失败:', error)
  }
}

// 健康状态判断
const getHealthStatus = (row: any): 'good' | 'warning' | 'bad' => {
  if (row.status !== 1) return 'bad'
  if (!row.testTime) return 'warning'
  // 测试结果解析
  try {
    const result = row.testResult ? JSON.parse(row.testResult) : null
    if (result && result.success === false) return 'bad'
  } catch {}
  // 响应时间判断
  if (row.responseTime > 0) {
    if (row.responseTime < 2000) return 'good'
    if (row.responseTime < 5000) return 'warning'
    return 'bad'
  }
  return 'good'
}

const getHealthType = (row: any): '' | 'success' | 'warning' | 'danger' => {
  const status = getHealthStatus(row)
  return status === 'good' ? 'success' : status === 'warning' ? 'warning' : 'danger'
}

const getHealthLabel = (row: any) => {
  if (row.status !== 1) return '已禁用'
  const status = getHealthStatus(row)
  return status === 'good' ? '正常' : status === 'warning' ? '较慢' : '异常'
}

// 列表数据
const channels = ref([])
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
  type: '',
  baseUrl: '',
  apiKey: '',
  models: [] as string[],
  group: 'default',
  modelMapping: '',
  weight: 0,
  priority: 0,
  remark: ''
})

// 表单验证规则
const formRules = computed<FormRules>(() => ({
  name: [
    { required: true, message: '请输入渠道名称', trigger: 'blur' }
  ],
  type: [
    { required: true, message: '请选择模型类型', trigger: 'change' }
  ],
  baseUrl: [
    { required: true, message: '请输入 Base URL', trigger: 'blur' }
  ],
  apiKey: formData.type === 'local'
    ? []
    : [{ required: true, message: '请输入 API Key', trigger: 'blur' }],
}))

// 获取渠道类型名称
const getChannelType = (type: string) => {
  const found = channelTypes.value.find(item => item.value === type)
  return found ? found.label : type
}

// 获取渠道列表
const fetchChannels = async () => {
  loading.value = true
  try {
    const res = await request.get('/models/channels', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value
      }
    })
    // cdzl-models 返回数组直接（无 wrapper），也可能被包在 { data: [...] } 里
    const data = res?.data ?? res
    const list = Array.isArray(data) ? data : (data?.list || data?.items || [])
    // 解析 models JSON 字符串为数组
    channels.value = list.map((ch: any) => ({
      ...ch,
      models: typeof ch.models === 'string' ? JSON.parse(ch.models || '[]') : (ch.models || [])
    }))
    total.value = data?.total ?? channels.value.length
  } catch (error) {
    console.error('获取渠道列表失败:', error)
  } finally {
    loading.value = false
  }
}

// 搜索
const handleSearch = () => {
  currentPage.value = 1
  fetchChannels()
}

// 分页
const handleSizeChange = (val: number) => {
  pageSize.value = val
  fetchChannels()
}

const handleCurrentChange = (val: number) => {
  currentPage.value = val
  fetchChannels()
}

// 添加
const handleAdd = () => {
  dialogType.value = 'add'
  formData.id = null
  formData.name = ''
  formData.type = ''
  formData.baseUrl = ''
  formData.apiKey = ''
  formData.models = []
  formData.group = 'default'
  formData.modelMapping = ''
  formData.weight = 0
  formData.priority = 0
  formData.remark = ''
  availableModels.value = [...defaultCompatModels]
  dialogVisible.value = true
}

// 编辑
const handleEdit = (row: any) => {
  dialogType.value = 'edit'
  formData.id = row.id
  formData.name = row.name
  formData.type = row.type
  formData.baseUrl = row.baseUrl
  formData.apiKey = row.apiKey ?? row.key
  formData.models = row.models || []
  formData.group = row.group || 'default'
  formData.modelMapping = row.modelMapping || ''
  formData.weight = row.weight || 0
  formData.priority = row.priority
  formData.remark = row.remark
  if (row.type && row.type !== 'other') {
    fetchModelsByProvider(row.type)
  } else {
    availableModels.value = [...defaultCompatModels]
  }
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
        const { apiKey, id, ...rest } = formData
        const payload = { ...rest, key: apiKey, models: JSON.stringify(formData.models) }
        await request.post('/models/channels', payload)
        ElMessage.success('渠道添加成功')
      } else {
        const { apiKey, id, ...rest } = formData
        const payload = { ...rest, key: apiKey, models: JSON.stringify(formData.models) }
        await request.put(`/models/channels/${formData.id}`, payload)
        ElMessage.success('渠道更新成功')
      }
      dialogVisible.value = false
      fetchChannels()
    } catch (error) {
      console.error('提交失败:', error)
    } finally {
      submitting.value = false
    }
  })
}

// 删除
const handleDelete = async (row: any) => {
  try {
    await ElMessageBox.confirm('确定要删除该渠道吗？', '提示', {
      type: 'warning'
    })
    await request.delete(`/models/channels/${row.id}`)
    ElMessage.success('删除成功')
    fetchChannels()
  } catch (error) {
    if (error !== 'cancel') {
      console.error('删除失败:', error)
    }
  }
}

// 状态变更
const handleStatusChange = async (row: any) => {
  try {
    await request.put(`/models/channels/${row.id}`, { status: row.status })
    ElMessage.success('状态更新成功')
  } catch (error) {
    console.error('状态更新失败:', error)
    row.status = row.status === 1 ? 0 : 1
  }
}

// 优先级变更
const handlePriorityChange = async (row: any) => {
  try {
    await request.put(`/models/channels/${row.id}`, { priority: row.priority })
    ElMessage.success('优先级更新成功')
  } catch (error) {
    console.error('优先级更新失败:', error)
  }
}

// 测试连接
const handleTest = async (row: any) => {
  try {
    const res = await request.post(`/models/channels/${row.id}/test`)
    const data = res?.data ?? res
    if (data?.success) {
      ElMessage.success(data.message || '连接测试成功')
    } else {
      let errMsg = data?.message || '连接测试失败'
      try {
        const parsed = JSON.parse(errMsg)
        if (parsed?.error?.message) errMsg = parsed.error.message
      } catch {}
      errMsg = errMsg.replace(/key[:\s]+\S+/gi, 'key: ****')
      ElMessage.error(errMsg)
    }
  } catch (error: any) {
    let errMsg = error?.message || '连接测试请求失败'
    try {
      const parsed = JSON.parse(errMsg)
      if (parsed?.error?.message) errMsg = parsed.error.message
    } catch {}
    errMsg = errMsg.replace(/key[:\s]+\S+/gi, 'key: ****')
    ElMessage.error(errMsg)
  }
}

// 批量测试
const handleTestAll = async () => {
  try {
    const res = await request.post('/models/channels/test-all')
    const data = res?.data ?? res
    ElMessage.success(data?.message || '批量测试完成')
  } catch (error) {
    console.error('批量测试失败:', error)
    ElMessage.error('批量测试请求失败')
  }
}

// 加载负载均衡策略
const fetchStrategy = async () => {
  try {
    const res = await request.get('/models/settings')
    const data = res?.data ?? res
    if (data?.balanceStrategy) {
      balanceStrategy.value = data.balanceStrategy
    }
  } catch {
    // 静默处理，后端可能暂未实现
  }
}

// 初始化
onMounted(() => {
  fetchProviders()
  fetchChannels()
  fetchStrategy()
})
</script>

<style lang="scss" scoped>
.channels-view {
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

// 策略卡片
.strategy-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);

  .strategy-header {
    display: flex;
    align-items: center;
    justify-content: space-between;

    .strategy-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 15px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.9);
    }
  }

  .strategy-content {
    display: flex;
    align-items: center;
    gap: 24px;

    .strategy-desc {
      flex: 1;
    }
  }
}

:deep(.el-radio-button__inner) {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.7);
  display: flex;
  align-items: center;
  gap: 4px;

  &:hover {
    color: #A5B4FC;
  }
}

:deep(.el-radio-button__original-radio:checked + .el-radio-button__inner) {
  background: rgba(99, 102, 241, 0.3);
  border-color: rgba(99, 102, 241, 0.6);
  color: #fff;
}

// 权重单元格
.weight-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;

  .el-progress {
    flex: 1;
  }

  .weight-value {
    min-width: 28px;
    text-align: right;
    font-size: 13px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.85);
  }

  .weight-slider {
    display: none;
    width: 100px;
  }

  &:hover .weight-slider {
    display: block;
  }

  &:hover .el-progress {
    display: none;
  }
}

// 健康状态单元格
.health-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;

  .latency-info {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.45);
    padding-left: 2px;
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

  // 模糊搜索下拉框深色主题
  :deep(.el-select-dropdown) {
    background: #1E1B4B;
    border: 1px solid rgba(255, 255, 255, 0.1);

    .el-select-dropdown__item {
      color: rgba(255, 255, 255, 0.85);
      &:hover, &.is-hovering { background: rgba(99, 102, 241, 0.2); }
      &.is-selected { color: #A5B4FC; font-weight: 500; }
    }

    .el-select-dropdown__filter {
      .el-input__wrapper {
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.1);
        box-shadow: none;
      }
      .el-input__inner {
        color: rgba(255, 255, 255, 0.85);
        &::placeholder { color: rgba(255, 255, 255, 0.45); }
      }
    }
  }

  .form-hint {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.45);
    margin-top: 4px;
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
