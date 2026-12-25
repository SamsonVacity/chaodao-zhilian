<!--
  渠道管理 - UI/UX 升级版
  卡片式布局、健康状态可视化、策略图标卡片
-->
<template>
  <div class="channels-view">
    <!-- 统计卡片 -->
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(99, 102, 241, 0.15);">
          <el-icon :size="22" color="#6366F1"><Connection /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ total }}</div>
          <div class="stat-label">渠道总数</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(16, 185, 129, 0.15);">
          <el-icon :size="22" color="#10B981"><CircleCheckFilled /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ healthyCount }}</div>
          <div class="stat-label">健康</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(245, 158, 11, 0.15);">
          <el-icon :size="22" color="#F59E0B"><WarningFilled /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ warningCount }}</div>
          <div class="stat-label">较慢</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(239, 68, 68, 0.15);">
          <el-icon :size="22" color="#EF4444"><CircleCloseFilled /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ errorCount }}</div>
          <div class="stat-label">异常/禁用</div>
        </div>
      </div>
    </div>

    <!-- 操作栏 -->
    <div class="toolbar">
      <div class="toolbar-left">
        <el-button type="primary" @click="handleAdd" class="add-btn">
          <el-icon><Plus /></el-icon>
          添加渠道
        </el-button>
        <el-button @click="handleTestAll" :loading="testingAll" class="test-all-btn">
          <el-icon><Connection /></el-icon>
          批量测试
        </el-button>
      </div>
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
      <el-select v-model="sortBy" placeholder="排序方式" style="width: 140px;" @change="handleSortChange">
        <el-option label="默认排序" value="default" />
        <el-option label="优先级" value="priority" />
        <el-option label="响应时间" value="responseTime" />
        <el-option label="创建时间" value="createdAt" />
      </el-select>

      <el-button circle @click="fetchChannels" :loading="loading">
        <el-icon><Refresh /></el-icon>
      </el-button>
    </div>

    <!-- 渠道卡片列表 -->
    <div class="channels-grid" v-loading="loading">
      <div
        v-for="ch in channels"
        :key="ch.id"
        class="channel-card"
      >
        <!-- 状态指示灯 -->
        <div class="channel-status-bar" :class="getHealthStatus(ch)"></div>

        <div class="channel-card-body">
          <!-- 头部：渠道名称（主） -->
          <div class="channel-header">
            <div class="channel-title-row">
              <div class="health-dot" :class="getHealthStatus(ch)"></div>
              <span class="channel-name">{{ ch.name }}</span>
            </div>
            <el-switch
              v-model="ch.status"
              :active-value="1"
              :inactive-value="0"
              size="small"
              @change="handleStatusChange(ch)"
            />
          </div>

          <!-- 模型名称（小字） + 类型 -->
          <div class="channel-sub-line">
            <el-tooltip
              :content="(ch.models || []).length ? (ch.models || []).join('、') : '未配置模型'"
              placement="top"
            >
              <span class="channel-model-name">{{ getModelLine(ch) }}</span>
            </el-tooltip>
            <el-tag size="small" effect="plain">{{ getChannelType(ch.type) }}</el-tag>
            <el-tooltip
              v-if="unregisteredMap.get(ch.id)?.length"
              :content="`未在模型列表登记：${unregisteredMap.get(ch.id)?.join('、')}（严格白名单模式下将无法路由）`"
              placement="top"
            >
              <el-tag size="small" type="warning" effect="plain">
                {{ unregisteredMap.get(ch.id)?.length }} 个未登记
              </el-tag>
            </el-tooltip>
          </div>

          <!-- 健康指标 -->
          <div class="channel-metrics">
            <div class="metric">
              <span class="metric-label">延迟</span>
              <div class="metric-bar-wrap">
                <div
                  class="metric-bar"
                  :style="{
                    width: getLatencyPercent(ch) + '%',
                    background: getLatencyColor(ch)
                  }"
                ></div>
              </div>
              <span class="metric-value">{{ ch.responseTime ? ch.responseTime + 'ms' : '—' }}</span>
            </div>
            <div class="metric">
              <span class="metric-label">权重</span>
              <div class="metric-bar-wrap">
                <div
                  class="metric-bar"
                  :style="{
                    width: (ch.weight || 0) + '%',
                    background: getWeightColor(ch.weight)
                  }"
                ></div>
              </div>
              <span class="metric-value">{{ ch.weight || 0 }}</span>
            </div>
            <div class="metric">
              <span class="metric-label">优先级</span>
              <span class="metric-value mono">{{ ch.priority || 0 }}</span>
            </div>
          </div>

          <!-- Base URL -->
          <div class="channel-url" :title="ch.baseUrl">
            <el-icon><Link /></el-icon>
            {{ getShortUrl(ch.baseUrl) }}
          </div>

          <!-- 关联令牌数 -->
          <div class="channel-token-count">
            <el-tag size="small" effect="plain" class="token-count-chip" @click.stop="switchTab('tokens')">
              <el-icon style="margin-right:2px;"><Connection /></el-icon>
              {{ getLinkedTokenCount(ch) }} 个令牌引用
            </el-tag>
          </div>

          <!-- 操作按钮 -->
          <div class="channel-actions">
            <el-tooltip content="编辑渠道配置" placement="top">
              <el-button type="primary" link size="small" @click="handleEdit(ch)">
                <el-icon><Edit /></el-icon> 编辑
              </el-button>
            </el-tooltip>
            <el-tooltip content="测试连接是否正常" placement="top">
              <el-button
                type="success"
                link
                size="small"
                @click="handleTest(ch)"
                :loading="ch._testing"
              >
                <el-icon><Connection /></el-icon> 测试
              </el-button>
            </el-tooltip>
            <el-tooltip content="从当前渠道复制创建新渠道" placement="top">
              <el-button type="info" link size="small" @click="handleCopyChannel(ch)">
                <el-icon><DocumentCopy /></el-icon> 复制
              </el-button>
            </el-tooltip>
            <el-tooltip content="查看健康历史记录" placement="top">
              <el-button type="info" link size="small" @click="showHealthHistory(ch)">
                <el-icon><TrendCharts /></el-icon> 健康
              </el-button>
            </el-tooltip>
            <el-tooltip content="删除此渠道" placement="top">
              <el-button type="danger" link size="small" @click="handleDelete(ch)">
                <el-icon><Delete /></el-icon> 删除
              </el-button>
            </el-tooltip>
          </div>
        </div>
      </div>

      <el-empty v-if="!loading && channels.length === 0" description="暂未添加渠道">
        <el-button type="primary" @click="handleAdd">
          <el-icon><Plus /></el-icon> 添加第一个渠道
        </el-button>
      </el-empty>
    </div>

    <!-- 分页 -->
    <div class="pagination-box" v-if="total > pageSize">
      <el-pagination
        v-model:current-page="currentPage"
        v-model:page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        :total="total"
        layout="total, sizes, prev, pager, next"
        @size-change="handleSizeChange"
        @current-change="handleCurrentChange"
      />
    </div>

    <!-- 添加渠道对话框（向导模式） -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogType === 'add' ? '添加渠道' : '编辑渠道'"
      width="750px"
      class="channel-dialog"
      :close-on-click-modal="false"
    >
      <!-- 统一表单：添加和编辑使用同一模板 -->
      <el-form label-width="100px" class="edit-form">
        <div class="form-section">
          <div class="form-section-title">基本信息</div>
          <el-row :gutter="16">
            <el-col :span="12">
              <el-form-item label="渠道名称" required>
                <el-input v-model="formData.name" placeholder="请输入渠道名称" />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="提供商名称">
                <el-select
                  v-model="formData.selectedProviderBaseUrl"
                  filterable
                  clearable
                  placeholder="选择模型列表中的提供商"
                  :loading="providerOptionsLoading"
                  style="width: 100%;"
                  @change="handleProviderSelectForChannel"
                >
                  <el-option
                    v-for="p in providerOptions"
                    :key="p.baseUrl"
                    :label="p.label || p.name"
                    :value="p.baseUrl"
                  >
                    <div class="model-option">
                      <span class="model-option-name">{{ p.label || p.name }}</span>
                      <span class="model-option-provider">{{ getShortUrl(p.baseUrl) }} · {{ p.count }} 个模型</span>
                    </div>
                  </el-option>
                </el-select>
              </el-form-item>
            </el-col>
          </el-row>
          <div class="form-hint section-hint">
            渠道类型自动跟随所选提供商：<b>{{ getChannelType(formData.type || 'openai') }}</b>；选提供商后会自动带出 API 地址，并在下方「模型名称」中只列出该提供商下的模型。
          </div>
        </div>

        <div class="form-section">
          <div class="form-section-title">连接配置</div>
          <el-row :gutter="16">
            <el-col :span="12">
              <el-form-item label="API 地址" required>
                <el-input v-model="formData.baseUrl" placeholder="https://api.openai.com/v1" />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="API Key" :required="dialogType === 'add'">
                <el-input
                  v-model="formData.apiKey"
                  type="password"
                  show-password
                  :placeholder="dialogType === 'edit' ? '留空表示不修改' : '必填，也是连通性测试用的密钥'"
                />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item label="模型名称" required>
            <div class="support-models-row">
              <el-select
                v-model="formData.models"
                multiple
                filterable
                allow-create
                default-first-option
                :placeholder="formData.selectedProviderBaseUrl ? '点击选择该提供商下的模型（可多选）' : '从模型列表选，或手动输入后回车'"
                style="flex: 1;"
              >
                <el-option
                  v-for="model in supportModelOptions"
                  :key="model"
                  :label="model"
                  :value="model"
                />
              </el-select>
              <el-button @click="openUpstreamDialog">
                <el-icon><Refresh /></el-icon> 从上游拉取
              </el-button>
            </div>
            <div class="form-hint">
              {{
                formData.selectedProviderBaseUrl
                  ? '点击输入框会列出所选提供商在模型列表中的全部模型，可多选；也可从上游 /v1/models 拉取或手动输入回车添加。'
                  : '未选择提供商时列出全部模型；也可从上游 /v1/models 拉取，或手动输入回车添加。拉取失败时仍可手填，不影响保存。'
              }}
            </div>
          </el-form-item>
        </div>

        <div class="form-section">
          <div class="form-section-title">高级选项</div>
          <el-row :gutter="16">
            <el-col :xs="24" :sm="12">
              <el-form-item label="优先级">
                <el-input-number v-model="formData.priority" :min="0" :max="100" style="width:100%;" />
                <div class="form-hint">同模型多渠道时，数值大的优先使用；只有优先级相同才会互相分流。</div>
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item label="权重">
                <el-input-number v-model="formData.weight" :min="0" :max="100" style="width:100%;" />
                <div class="form-hint">同优先级渠道间的分流比例（0–100），按权重随机分配请求。</div>
              </el-form-item>
            </el-col>
          </el-row>
        </div>
      </el-form>

      <template #footer>
        <div class="wizard-footer">
          <div class="wizard-footer-spacer" />
          <el-button @click="dialogVisible = false">取消</el-button>
          <el-button
            type="primary"
            @click="handleSubmit"
            :loading="submitting"
          >
            {{ dialogType === 'add' ? '添加渠道' : '保存修改' }}
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 从上游拉取模型列表 -->
    <el-dialog v-model="upstreamDialogVisible" title="从上游拉取模型" width="560px" append-to-body>
      <div v-if="upstreamLoading" class="upstream-loading">
        <el-icon class="is-loading"><Refresh /></el-icon>
        <span>正在请求 {{ upstreamModelsUrl }} ...</span>
      </div>
      <template v-else-if="upstreamResult">
        <el-alert
          v-if="upstreamResult.error"
          :title="upstreamResult.error.message"
          :description="upstreamResult.error.hint"
          type="warning"
          :closable="false"
          show-icon
        />
        <template v-else>
          <div class="upstream-summary">
            <span>共 {{ upstreamResult.models.length }} 个模型（{{ upstreamResult.latencyMs }}ms），已勾选 {{ upstreamSelected.length }} 个</span>
            <el-checkbox
              class="upstream-select-all"
              :model-value="upstreamAllSelected"
              :indeterminate="upstreamIndeterminate"
              :disabled="upstreamItems.length === 0"
              @change="toggleUpstreamAll"
            >全选</el-checkbox>
          </div>
          <el-checkbox-group v-model="upstreamSelected" class="upstream-list">
            <el-checkbox v-for="m in upstreamItems" :key="m.id" :value="m.id" class="upstream-item">
              <div class="upstream-model">
                <div class="upstream-model-head">
                  <span class="upstream-model-id">{{ m.id }}</span>
                  <el-tag size="small" effect="plain" :type="getModelTypeTag(m.type)">
                    {{ getModelTypeName(m.type) }}
                  </el-tag>
                  <span v-if="m.contextWindow" class="upstream-meta">
                    上下文 {{ formatContext(m.contextWindow) }}
                  </span>
                  <span
                    v-if="m.type === 'image' && m.imagePrice !== undefined"
                    class="upstream-meta"
                  >
                    单价 ${{ m.imagePrice }}/张
                  </span>
                  <span
                    v-else-if="m.cacheMissPrice !== undefined || m.outputPrice !== undefined"
                    class="upstream-meta"
                  >
                    价格 ${{ m.cacheMissPrice ?? 0 }} / ${{ m.outputPrice ?? 0 }}
                  </span>
                </div>
                <div v-if="m.description" class="upstream-desc">{{ m.description }}</div>
              </div>
            </el-checkbox>
          </el-checkbox-group>
          <div class="upstream-tip">
            类型、上下文与价格取自上游返回；没有描述时由内置厂商元数据补全，勾选“一并登记”后会写进模型列表，之后仍可修改。
          </div>
        </template>
      </template>
      <template #footer>
        <el-button @click="upstreamDialogVisible = false">关闭</el-button>
        <el-button
          v-if="upstreamResult && !upstreamResult.error"
          type="primary"
          :disabled="upstreamSelected.length === 0"
          @click="mergeUpstreamModels"
        >
          加入支持模型（{{ upstreamSelected.length }}）
        </el-button>
      </template>
    </el-dialog>

    <!-- 健康历史对话框 -->
    <el-dialog
      v-model="healthDialogVisible"
      :title="healthChannel?.name ? `${healthChannel.name} - 健康历史` : '健康历史'"
      width="800px"
      class="health-dialog"
    >
      <div v-if="healthChannel" class="health-content">
        <!-- 健康统计 -->
        <div class="health-stats">
          <el-row :gutter="16">
            <el-col :span="6">
              <div class="stat-card good">
                <div class="stat-value">{{ healthStats.goodCount }}</div>
                <div class="stat-label">正常</div>
              </div>
            </el-col>
            <el-col :span="6">
              <div class="stat-card warning">
                <div class="stat-value">{{ healthStats.warningCount }}</div>
                <div class="stat-label">较慢</div>
              </div>
            </el-col>
            <el-col :span="6">
              <div class="stat-card bad">
                <div class="stat-value">{{ healthStats.badCount }}</div>
                <div class="stat-label">异常</div>
              </div>
            </el-col>
            <el-col :span="6">
              <div class="stat-card">
                <div class="stat-value">{{ healthStats.availability }}%</div>
                <div class="stat-label">可用率</div>
              </div>
            </el-col>
          </el-row>
        </div>

        <!-- 最近记录（只显示最近5条） -->
        <div class="health-recent" v-if="!healthLoading">
          <h4 style="font-size: 14px; color: rgba(255,255,255,0.7); margin-bottom: 12px;">最近检查</h4>
          <el-table :data="healthRecords.slice(0, 5)" stripe border size="small" empty-text="暂无健康记录">
            <el-table-column prop="checkedAt" label="时间" width="180">
              <template #default="{ row }">{{ formatTime(row.checkedAt) }}</template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="100">
              <template #default="{ row }">
                <el-tag :type="row.status === 'good' ? 'success' : row.status === 'warning' ? 'warning' : 'danger'" size="small">
                  {{ row.status === 'good' ? '正常' : row.status === 'warning' ? '较慢' : '异常' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="responseTime" label="响应时间" width="120">
              <template #default="{ row }">{{ row.responseTime ? row.responseTime + 'ms' : '—' }}</template>
            </el-table-column>
            <el-table-column prop="success" label="结果" width="80">
              <template #default="{ row }">
                <el-tag :type="row.success ? 'success' : 'danger'" size="small" effect="plain">
                  {{ row.success ? '成功' : '失败' }}
                </el-tag>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="healthTotal > 5" style="text-align: center; margin-top: 12px;">
            <el-button type="primary" link @click="fetchHealthHistory(1)">
              查看全部 {{ healthTotal }} 条记录
            </el-button>
          </div>
        </div>

        <!-- 全部记录（点击"查看全部"后显示） -->
        <div v-if="showAllHealth" class="health-all">
          <h4 style="font-size: 14px; color: rgba(255,255,255,0.7); margin: 16px 0 12px;">全部记录</h4>
          <el-table :data="healthRecords" stripe border v-loading="healthLoading" empty-text="暂无健康记录" max-height="300">
            <el-table-column prop="checkedAt" label="检查时间" width="180">
              <template #default="{ row }">{{ formatTime(row.checkedAt) }}</template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="100">
              <template #default="{ row }">
                <el-tag :type="row.status === 'good' ? 'success' : row.status === 'warning' ? 'warning' : 'danger'" size="small">
                  {{ row.status === 'good' ? '正常' : row.status === 'warning' ? '较慢' : '异常' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="responseTime" label="响应时间" width="120">
              <template #default="{ row }">{{ row.responseTime ? row.responseTime + 'ms' : '—' }}</template>
            </el-table-column>
            <el-table-column prop="success" label="结果" width="100">
              <template #default="{ row }">
                <el-tag :type="row.success ? 'success' : 'danger'" size="small" effect="plain">
                  {{ row.success ? '成功' : '失败' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="errorMessage" label="错误信息" min-width="200" show-overflow-tooltip />
          </el-table>
          <div class="health-pagination">
            <el-pagination
              v-model:current-page="healthPage"
              :page-size="20"
              :total="healthTotal"
              layout="total, prev, pager, next"
              @current-change="fetchHealthHistory"
            />
          </div>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, inject } from 'vue'
import { Plus, Connection, Search, Edit, Delete, Operation, CircleCheckFilled, WarningFilled, CircleCloseFilled, Link, Refresh, TrendCharts, DocumentCopy, InfoFilled } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'

import request from '@/api/request'
import { fetchAllCustomModels } from '@/api/models'
import { translateBackendMessage, handleApiError } from '@/utils/api-error'
import { logAudit } from '@/utils/audit-log'

const switchTab = inject<(tabName: string) => void>('modelsSwitchTab', () => {})

// 渠道类型 → 默认 Base URL 映射（不再自动填充，保留作参考）
const providerBaseUrlMap: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  local: 'http://localhost:11434/v1',
}

// 类型选项（简化版）
const typeOptions = [
  {
    value: 'openai',
    label: 'OpenAI 兼容',
    desc: 'GPT-4o、Claude（代理）、DeepSeek 等',
  },
  {
    value: 'anthropic',
    label: 'Anthropic 兼容',
    desc: 'Claude 系列模型原生接口',
  },
  {
    value: 'local',
    label: '本地推理',
    desc: 'Ollama、vLLM、LocalAI 等本地服务',
  },
]

// 模型缓存
const allModelsCache = ref<any[]>([])
const filteredModels = ref<any[]>([])
const modelSearchLoading = ref(false)
const channelModelOptions = ref<any[]>([])

// 已登记模型名（模型列表 status=1），用于在渠道卡片上提示未登记的模型
const registeredModelNames = ref<Set<string>>(new Set())
const fetchRegisteredModels = async () => {
  try {
    const list = await fetchAllCustomModels()
    registeredModelNames.value = new Set(
      list.filter((m: any) => m.name && m.status === 1).map((m: any) => m.name),
    )
  } catch {
    // 静默：拿不到就不提示，避免误报
  }
}

// 每个渠道里未登记的模型（模型库为空时不提示，避免整页飘红；白名单铺满后自然生效）
const unregisteredMap = computed(() => {
  const map = new Map<number, string[]>()
  if (registeredModelNames.value.size === 0) return map
  for (const ch of channels.value) {
    const models: string[] = Array.isArray(ch.models) ? ch.models : []
    const miss = models.filter((m) => !registeredModelNames.value.has(m))
    if (miss.length > 0) map.set(ch.id, miss)
  }
  return map
})

const handleTypeChange = async (type: string) => {
  // 渠道类型不再自动填充 API 地址，仅用于筛选模型
  await fetchModelsByType(type)
  // 更新模型搜索候选项为当前类型筛选后的列表
  channelModelOptions.value = filteredModels.value
}

const fetchModelsByType = async (type: string) => {
  modelSearchLoading.value = true
  try {
    // ModelsController 已废弃，统一走 /models/custom（循环翻页拿全量）
    const customList = await fetchAllCustomModels()
    allModelsCache.value = customList.filter((m: any) => m.name)
    // 按渠道类型过滤：匹配模型的 channelType 或 provider
    if (type) {
      filteredModels.value = allModelsCache.value.filter(m => {
        if (m.channelType === type) return true
        if (m.provider === type) return true
        if (!m.channelType && !m.provider) return true
        return false
      })
    } else {
      filteredModels.value = allModelsCache.value
    }
  } catch {
    allModelsCache.value = []
    filteredModels.value = []
  } finally {
    modelSearchLoading.value = false
  }
}

// ============ 提供商（来自模型列表） + 模型名称候选 ============
interface ProviderOption {
  baseUrl: string
  name: string
  label: string
  count: number
}
const providerOptions = ref<ProviderOption[]>([])
const providerOptionsLoading = ref(false)

const fetchProviderOptions = async () => {
  providerOptionsLoading.value = true
  try {
    const res: any = await request.get('/models/custom/provider-stats')
    const stats: any[] = Array.isArray(res) ? res : (res?.data || [])
    providerOptions.value = stats
      .filter((s) => s?.baseUrl)
      .map((s) => ({
        baseUrl: s.baseUrl,
        name: s.name || s.label || s.baseUrl,
        label: s.label || s.name || s.baseUrl,
        count: Number(s.count) || 0,
      }))
  } catch {
    providerOptions.value = []
  } finally {
    providerOptionsLoading.value = false
  }
}

// 是否属于同一提供商（按归一化后的 Base URL 比较）
const isSameProvider = (a?: string, b?: string) => {
  const ca = cleanModelBaseUrl(a).toLowerCase()
  const cb = cleanModelBaseUrl(b).toLowerCase()
  return !!ca && !!cb && ca === cb
}

// 根据渠道已有 Base URL 匹配模型列表中的提供商（编辑/复制时回显）
const matchProviderBaseUrl = (baseUrl?: string) => {
  const clean = cleanModelBaseUrl(baseUrl).toLowerCase()
  if (!clean) return ''
  const exact = providerOptions.value.find(
    (p) => cleanModelBaseUrl(p.baseUrl).toLowerCase() === clean,
  )
  if (exact) return exact.baseUrl
  try {
    const host = new URL(clean).hostname.toLowerCase()
    const byHost = providerOptions.value.find((p) => {
      try {
        return new URL(cleanModelBaseUrl(p.baseUrl)).hostname.toLowerCase() === host
      } catch {
        return false
      }
    })
    return byHost?.baseUrl || ''
  } catch {
    return ''
  }
}

// 选择提供商：自动填 API 地址、渠道类型；模型名称候选由 supportModelOptions 按提供商过滤
const handleProviderSelectForChannel = async (baseUrl: string) => {
  // 切换提供商后清空已选模型，避免残留其它提供商的模型
  formData.models = []
  if (!baseUrl) return
  formData.baseUrl = cleanModelBaseUrl(baseUrl)
  // 确保拿到全量模型后再推断渠道类型
  if (allModelsCache.value.length === 0) {
    await fetchModelsByType('')
  }
  const underProvider = allModelsCache.value.filter((m: any) =>
    isSameProvider(m.baseUrl, baseUrl),
  )
  const withType = underProvider.find((m: any) => m.channelType)
  formData.type = withType?.channelType || formData.type || 'openai'
}

// ============ 从上游拉取模型 ============
const upstreamDialogVisible = ref(false)
const upstreamLoading = ref(false)
const upstreamResult = ref<any>(null)
const upstreamSelected = ref<string[]>([])

// 与后端 fetchUpstreamModels 拼接规则一致：base 已含 /v1 时只补 /models
const upstreamModelsUrl = computed(() => {
  const b = cleanModelBaseUrl(formData.baseUrl)
  if (!b) return ''
  return b.endsWith('/v1') ? `${b}/models` : `${b}/v1/models`
})

// 上游模型明细（老接口只有 models 字符串数组时降级）
const upstreamItems = computed<any[]>(() => {
  const r = upstreamResult.value
  if (!r || r.error) return []
  if (Array.isArray(r.items) && r.items.length > 0) return r.items
  return (r.models || []).map((id: string) => ({ id, type: 'chat' }))
})

// 全选 / 反选：基于 upstreamItems 当前可见条目
const upstreamAllSelected = computed(
  () => upstreamItems.value.length > 0 && upstreamSelected.value.length === upstreamItems.value.length,
)
const upstreamIndeterminate = computed(
  () => upstreamSelected.value.length > 0 && upstreamSelected.value.length < upstreamItems.value.length,
)
const toggleUpstreamAll = (checked: string | number | boolean) => {
  upstreamSelected.value = checked ? upstreamItems.value.map((m: any) => m.id) : []
}

const getModelTypeName = (type?: string) => {
  const map: Record<string, string> = {
    chat: '对话',
    image: '图像',
    audio: '音频',
    video: '视频',
    embedding: '嵌入',
    multimodal: '多模态',
  }
  return map[type || ''] || type || '对话'
}

const getModelTypeTag = (type?: string) => {
  const map: Record<string, string> = {
    chat: 'primary',
    image: 'success',
    audio: 'warning',
    video: 'danger',
    embedding: 'info',
    multimodal: 'danger',
  }
  return map[type || ''] || 'info'
}

const formatContext = (n?: number) => {
  if (!n) return ''
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`
  if (n >= 1000) return `${Math.round(n / 1000)}K`
  return String(n)
}

/** 模型库里的 Base URL 只留到 /v1，避免把 /chat/completions 也存进去 */
const cleanModelBaseUrl = (u?: string) =>
  (u || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '')

const openUpstreamDialog = async () => {
  if (!formData.baseUrl || !formData.baseUrl.trim()) {
    ElMessage.warning('请先填写 API 地址')
    return
  }
  upstreamDialogVisible.value = true
  upstreamSelected.value = []
  upstreamResult.value = null
  upstreamLoading.value = true
  try {
    const payload: any = {
      baseUrl: formData.baseUrl.trim(),
      type: formData.type || 'openai',
    }
    if (dialogType.value === 'edit' && formData.id) {
      // 编辑已保存渠道：后端直接用库里的密钥，不用前端回传
      payload.channelId = formData.id
    } else if (formData.apiKey && formData.apiKey.trim()) {
      payload.key = formData.apiKey.trim()
    }
    const res: any = await request.post('/models/channels/fetch-models', payload)
    upstreamResult.value = res
    if (res?.ok) {
      const existing = new Set(formData.models || [])
      upstreamSelected.value = (res.models || []).filter((m: string) => existing.has(m))
    }
  } catch {
    upstreamResult.value = {
      ok: false,
      error: { code: 'request_failed', message: '请求失败', hint: '请稍后重试，或手动填写模型名' },
    }
  } finally {
    upstreamLoading.value = false
  }
}

const mergeUpstreamModels = async () => {
  const picked = upstreamSelected.value.filter(Boolean)
  if (picked.length === 0) return
  formData.models = Array.from(new Set([...(formData.models || []), ...picked]))
  upstreamDialogVisible.value = false
  ElMessage.success(`已加入 ${picked.length} 个模型`)

  // 白名单联动：未登记的模型提示一并登记到模型列表
  const unregistered = picked.filter((m) => !registeredModelNames.value.has(m))
  if (unregistered.length === 0) return
  try {
    await ElMessageBox.confirm(
      `这 ${unregistered.length} 个模型还没在「模型列表」中登记，切到白名单严格模式后会失效。现在一并登记吗？`,
      '一并登记到模型列表？',
      { confirmButtonText: '一并登记', cancelButtonText: '暂不', type: 'info' },
    )
  } catch {
    return // 用户选择暂不
  }
  let ok = 0
  const metaById = new Map(upstreamItems.value.map((m: any) => [m.id, m]))
  const modelBaseUrl = cleanModelBaseUrl(formData.baseUrl)
  for (const name of unregistered) {
    try {
      const info: any = metaById.get(name) || {}
      await request.post('/models/custom', {
        name,
        baseUrl: modelBaseUrl,
        type: info.type || 'chat',
        channelType: formData.type || 'openai',
        description: info.description || undefined,
        contextWindow: info.contextWindow || 0,
        maxOutput: info.maxOutput || 0,
        cacheMissPrice: info.cacheMissPrice ?? 0,
        outputPrice: info.outputPrice ?? 0,
        imagePrice: info.imagePrice ?? 0,
        imageQuota: 0,
        supportedModels: [],
      })
      ok++
    } catch {
      // 单条失败（如已存在）不影响其它
    }
  }
  ElMessage.success(`已登记 ${ok}/${unregistered.length} 个模型`)
  fetchRegisteredModels()
}

// 权重颜色
const getWeightColor = (weight: number) => {
  if (weight >= 80) return '#22c55e'
  if (weight >= 50) return '#3b82f6'
  if (weight >= 20) return '#f59e0b'
  return '#94a3b8'
}

// 延迟百分比（映射到 0~100 的显示宽度）
const getLatencyPercent = (row: any) => {
  if (!row.responseTime) return 0
  // 0ms=0%, 3000ms=100%
  return Math.min(100, (row.responseTime / 3000) * 100)
}

const getLatencyColor = (row: any) => {
  if (!row.responseTime) return 'rgba(255,255,255,0.1)'
  if (row.responseTime < 1000) return '#22c55e'
  if (row.responseTime < 2000) return '#3b82f6'
  if (row.responseTime < 5000) return '#f59e0b'
  return '#ef4444'
}

// 健康状态判断
const getHealthStatus = (row: any): 'good' | 'warning' | 'bad' => {
  if (row.status !== 1) return 'bad'
  if (!row.testTime) return 'warning'
  try {
    const result = row.testResult ? JSON.parse(row.testResult) : null
    if (result && result.success === false) return 'bad'
  } catch {}
  if (row.responseTime > 0) {
    if (row.responseTime < 2000) return 'good'
    if (row.responseTime < 5000) return 'warning'
    return 'bad'
  }
  return 'good'
}

// 令牌引用缓存
const tokenListCache = ref<any[]>([])

// 获取关联令牌数
const getLinkedTokenCount = (channel: any) => {
  const channelModels = typeof channel.models === 'string' ? JSON.parse(channel.models || '[]') : (channel.models || [])
  return tokenListCache.value.filter(t => {
    if (t.status !== 1) return false
    const tokenModels = typeof t.models === 'string'
      ? t.models.split(',').map((m: string) => m.trim()).filter(Boolean)
      : (Array.isArray(t.models) ? t.models : [])
    return channelModels.some((m: string) => tokenModels.includes(m))
  }).length
}

// 统计
const healthyCount = computed(() => channels.value.filter(c => getHealthStatus(c) === 'good').length)
const warningCount = computed(() => channels.value.filter(c => getHealthStatus(c) === 'warning').length)
const errorCount = computed(() => channels.value.filter(c => getHealthStatus(c) === 'bad').length)

// 列表数据
const channels = ref<any[]>([])
const loading = ref(false)
const searchQuery = ref('')
const sortBy = ref('default')
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)
const testingAll = ref(false)

// 健康历史对话框
const healthDialogVisible = ref(false)
const healthChannel = ref<any>(null)
const healthRecords = ref<any[]>([])
const healthLoading = ref(false)
const healthPage = ref(1)
const healthTotal = ref(0)
const showAllHealth = ref(false)
const healthStats = reactive({
  goodCount: 0,
  warningCount: 0,
  badCount: 0,
  availability: 100,
  avgResponseTime: 0,
})

// 对话框
const dialogVisible = ref(false)
const dialogType = ref<'add' | 'edit'>('add')
const submitting = ref(false)

// 表单数据
const formData = reactive({
  id: null as number | null,
  name: '',
  type: '',
  baseUrl: '',
  apiKey: '',
  selectedProviderBaseUrl: '',
  models: [] as string[],
  modelMapping: '',
  modelMappingList: [] as Array<{ from: string; to: string }>,
  weight: 0,
  priority: 0,
  remark: ''
})

// 获取渠道类型名称
const channelTypeMap: Record<string, string> = {
  openai: 'OpenAI 兼容',
  anthropic: 'Anthropic 兼容',
  local: '本地推理',
}
const getChannelType = (type: string) => channelTypeMap[type] || type

// 「模型名称」下拉候选：已选值 + 所选提供商在模型列表中的全部模型
// （未选提供商时退回按渠道类型筛选 + 全量兜底；仍可手动输入回车新增）
const supportModelOptions = computed(() => {
  const set = new Set<string>(formData.models || [])
  const provider = formData.selectedProviderBaseUrl
  for (const m of allModelsCache.value) {
    if (!m?.name) continue
    if (provider) {
      if (!isSameProvider(m.baseUrl, provider)) continue
    } else if (formData.type && m.channelType && m.channelType !== formData.type) {
      continue
    }
    set.add(m.name)
  }
  return Array.from(set)
})

// 卡片上「模型名称（小字）」的文案
const getModelLine = (ch: any) => {
  const list: string[] = Array.isArray(ch.models) ? ch.models : []
  if (list.length === 0) return '未配置模型'
  if (list.length === 1) return list[0]
  return `${list[0]} 等 ${list.length} 个`
}

// 截断 URL 显示
const getShortUrl = (url: string) => {
  if (!url) return ''
  try {
    const u = new URL(url)
    return u.hostname
  } catch {
    return url.length > 25 ? url.substring(0, 25) + '...' : url
  }
}

// 从错误响应中提取用户友好的错误信息
const extractHttpError = (error: any): string => {
  // axios HTTP 错误：error.response.data 可能包含后端返回的错误体
  const respData = error?.response?.data
  if (respData) {
    // 后端返回 { error: { message: "..." } } 格式
    if (respData?.error?.message) return respData.error.message
    // 后端返回 { message: "..." } 格式
    if (respData?.message) return respData.message
    // 后端返回字符串
    if (typeof respData === 'string') return respData
    // 尝试 JSON 解析
    try {
      const parsed = typeof respData === 'string' ? JSON.parse(respData) : respData
      if (parsed?.error?.message) return parsed.error.message
      if (parsed?.message) return parsed.message
    } catch {}
  }
  // axios 请求配置错误（如网络中断）
  if (error?.code === 'ECONNABORTED') return '请求超时，请检查网络连接'
  if (error?.code === 'ERR_NETWORK') return '网络连接失败，请检查网络'
  if (error?.message) return translateBackendMessage(error.message) || error.message
  return '连接测试请求失败'
}

// 从业务响应中提取错误信息并脱敏
const extractErrorMessage = (msg: string): string => {
  // 如果消息本身是 JSON 字符串，尝试提取
  try {
    const parsed = typeof msg === 'string' ? JSON.parse(msg) : msg
    if (parsed?.error?.message) msg = parsed.error.message
    else if (parsed?.message) msg = parsed.message
  } catch {}
  // 移除 key 敏感信息
  msg = msg.replace(/key[:\s]+\S+/gi, 'key: ****')
  // 翻译已知英文消息；未命中的原始消息原样返回（translateBackendMessage 未命中时返回 null，
  // 直接当提示用会导致 ElMessage.error(null) 什么都不显示）
  return translateBackendMessage(msg) || msg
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
    const data = res
    const list = Array.isArray(data) ? data : (data?.data || data?.list || data?.items || [])
    channels.value = list.map((ch: any) => ({
      ...ch,
      models: typeof ch.models === 'string' ? JSON.parse(ch.models || '[]') : (ch.models || []),
      _testing: false,
    }))
    // 排序
    if (sortBy.value !== 'default') {
      channels.value.sort((a: any, b: any) => {
        if (sortBy.value === 'priority') return (b.priority || 0) - (a.priority || 0)
        if (sortBy.value === 'responseTime') return (a.responseTime || 0) - (b.responseTime || 0)
        if (sortBy.value === 'createdAt') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        return 0
      })
    }
    total.value = data?.total ?? channels.value.length
  } catch (error) {
    ElMessage.error('获取渠道列表失败')
  } finally {
    loading.value = false
  }
}

// 搜索
const handleSearch = () => {
  currentPage.value = 1
  fetchChannels()
}

// 排序
const handleSortChange = () => {
  currentPage.value = 1
  fetchChannels()
}

// 分页
const handleSizeChange = (val: number) => {
  pageSize.value = val
  currentPage.value = 1
  fetchChannels()
}

const handleCurrentChange = (val: number) => {
  currentPage.value = val
  fetchChannels()
}

// 添加
const handleAdd = async () => {
  dialogType.value = 'add'
  formData.id = null
  formData.name = ''
  formData.type = ''
  formData.baseUrl = ''
  formData.apiKey = ''
  formData.selectedProviderBaseUrl = ''
  formData.models = []
  formData.modelMapping = ''
  formData.modelMappingList = []
  formData.weight = 0
  formData.priority = 0
  formData.remark = ''
  filteredModels.value = []
  allModelsCache.value = []
  channelModelOptions.value = []
  // 加载所有模型与提供商列表（来自模型列表）
  await fetchModelsByType('')
  await fetchProviderOptions()
  channelModelOptions.value = allModelsCache.value
  dialogVisible.value = true
}

// 编辑
const handleEdit = async (row: any) => {
  dialogType.value = 'edit'
  formData.id = row.id
  formData.name = row.name
  formData.type = row.type
  formData.baseUrl = row.baseUrl
  formData.apiKey = ''  // 编辑时不显示 key，留空表示不修改
  formData.models = row.models || []
  formData.modelMapping = row.modelMapping || ''
  // 反序列化 modelMapping
  try {
    const parsed = JSON.parse(row.modelMapping || '{}')
    formData.modelMappingList = Object.entries(parsed).map(([from, to]) => ({ from, to: to as string }))
  } catch {
    formData.modelMappingList = []
  }
  formData.weight = row.weight || 0
  formData.priority = row.priority
  formData.remark = row.remark
  // 加载所有模型与提供商列表，并按已有 API 地址回显提供商
  await fetchModelsByType(row.type || '')
  await fetchProviderOptions()
  formData.selectedProviderBaseUrl = matchProviderBaseUrl(row.baseUrl)
  dialogVisible.value = true
}

// 提交表单 — 增强验证
const handleSubmit = async () => {
  // 前端校验必填项
  if (!formData.name.trim()) {
    ElMessage.warning('请填写渠道名称')
    return
  }
  // 渠道类型不再由用户选择，缺省按 OpenAI 兼容（模型列表会带出 channelType）
  if (!formData.type) {
    formData.type = 'openai'
  }
  if (!formData.baseUrl.trim()) {
    ElMessage.warning('请填写 API 地址')
    return
  }
  // URL 格式校验
  try {
    new URL(formData.baseUrl)
  } catch {
    ElMessage.warning('API 地址格式不正确，需以 http:// 或 https:// 开头')
    return
  }
  if (dialogType.value === 'add' && !formData.apiKey.trim()) {
    ElMessage.warning('请填写 API Key')
    return
  }
  if (!formData.models || formData.models.length === 0) {
    ElMessage.warning('请至少配置一个支持的模型')
    return
  }
  submitting.value = true
  try {
    // 序列化 modelMappingList → modelMapping JSON 字符串
    const mappingObj: Record<string, string> = {}
    for (const item of formData.modelMappingList) {
      if (item.from.trim() && item.to.trim()) {
        mappingObj[item.from.trim()] = item.to.trim()
      }
    }
    const modelMappingStr = Object.keys(mappingObj).length > 0 ? JSON.stringify(mappingObj) : ''

    let unregistered: string[] = []
    if (dialogType.value === 'add') {
      const { apiKey, id, modelMappingList, selectedProviderBaseUrl, ...rest } = formData as any
      const payload = { ...rest, key: apiKey, modelMapping: modelMappingStr, models: JSON.stringify(formData.models) }
      const created: any = await request.post('/models/channels', payload)
      unregistered = created?.unregistered || []
      ElMessage.success('渠道添加成功')
      logAudit({ module: 'channels', action: 'create', targetName: formData.name })
    } else {
      const { apiKey, id, modelMappingList, selectedProviderBaseUrl, ...rest } = formData as any
      // 编辑时：只传 key（不为空表示要修改），不传则后端保留原值
      const payload: any = { ...rest, modelMapping: modelMappingStr, models: JSON.stringify(formData.models) }
      if (apiKey) {
        payload.key = apiKey
      }
      const updated: any = await request.put(`/models/channels/${formData.id}`, payload)
      unregistered = updated?.unregistered || []
      ElMessage.success('渠道更新成功')
      logAudit({ module: 'channels', action: 'update', targetName: formData.name, targetId: formData.id || undefined })
    }
    dialogVisible.value = false
    fetchChannels()

    // 白名单（warn 模式）提示：这些模型还没在「模型列表」登记，strict 模式下将无法路由
    if (unregistered.length > 0) {
      ElMessageBox.alert(
        `以下 ${unregistered.length} 个模型还没有在「模型列表」中登记：\n\n${unregistered.join('\n')}\n\n它们现在仍可路由，但切换到白名单严格模式后会失效。建议先到「模型列表」补登记。`,
        '有未登记的模型',
        { confirmButtonText: '知道了', type: 'warning', customStyle: { whiteSpace: 'pre-wrap' } },
      ).catch(() => { /* 忽略关闭 */ })
    }
    // 新建渠道后自动触发连通性测试
    if (dialogType.value === 'add') {
      try {
        const chRes = await request.get('/models/channels', { params: { pageSize: 1, query: formData.name } })
        const newChannel = (Array.isArray(chRes) ? chRes : (chRes?.data || chRes?.list || []))[0]
        if (newChannel?.id) {
          const testRes = await request.post(`/models/channels/${newChannel.id}/test`, {}, { timeout: 90000 })
          if (testRes?.success) {
            ElMessage.success('渠道添加成功且连通性测试通过')
          } else {
            ElMessage.warning(`渠道已添加，但连通性测试未通过：${translateBackendMessage(testRes?.message) || '请手动测试'}`)
          }
          fetchChannels() // 刷新健康状态
        }
      } catch {
        // 自动测试失败不影响添加流程
        ElMessage.info('渠道已添加，请手动测试连通性')
      }
    }
  } catch (error) {
    ElMessage.error('提交失败，请重试')
  } finally {
    submitting.value = false
  }
}

// 删除 — 增加级联令牌引用检查
const handleDelete = async (row: any) => {
  try {
    // 检查是否有令牌引用此渠道的模型
    let tokenWarning = ''
    try {
      const tokenRes = await request.get('/models/tokens', { params: { pageSize: 500 } })
      const tokenList = Array.isArray(tokenRes) ? tokenRes : (tokenRes?.data || [])
      const affectedTokens = tokenList.filter((t: any) => {
        if (t.status !== 1) return false
        const tokenModels = typeof t.models === 'string'
          ? t.models.split(',').map((m: string) => m.trim()).filter(Boolean)
          : (Array.isArray(t.models) ? t.models : [])
        return (row.models || []).some((m: string) => tokenModels.includes(m))
      })
      if (affectedTokens.length > 0) {
        tokenWarning = `\n\n⚠️ 有 ${affectedTokens.length} 个活跃令牌引用此渠道的模型：${affectedTokens.slice(0, 5).map((t: any) => t.name).join(', ')}${affectedTokens.length > 5 ? '...' : ''}\n删除渠道后这些令牌的路由将失效！`
      }
    } catch { /* 无法获取令牌列表时静默跳过 */ }

    await ElMessageBox.confirm(`确定要删除渠道 "${row.name}" 吗？${tokenWarning}`, '删除确认', {
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
      type: tokenWarning ? 'error' : 'warning',
    })
    await request.delete(`/models/channels/${row.id}`)
    ElMessage.success('删除成功')
    logAudit({ module: 'channels', action: 'delete', targetName: row.name, targetId: row.id })
    fetchChannels()
  } catch (error) {
    if (error !== 'cancel') {
      ElMessage.error('删除失败，请重试')
    }
  }
}

// 复制渠道
const handleCopyChannel = async (row: any) => {
  dialogType.value = 'add'
  formData.id = null
  formData.name = `${row.name} (副本)`
  formData.type = row.type
  formData.baseUrl = row.baseUrl
  formData.apiKey = '' // 复制时不复制 key
  formData.models = row.models || []
  formData.modelMapping = row.modelMapping || ''
  // 反序列化 modelMapping
  try {
    const parsed = JSON.parse(row.modelMapping || '{}')
    formData.modelMappingList = Object.entries(parsed).map(([from, to]) => ({ from, to: to as string }))
  } catch {
    formData.modelMappingList = []
  }
  formData.weight = row.weight || 0
  formData.priority = row.priority || 0
  formData.remark = row.remark || ''
  // 加载所有模型与提供商列表，并回显提供商
  await fetchModelsByType(row.type || '')
  await fetchProviderOptions()
  formData.selectedProviderBaseUrl = matchProviderBaseUrl(row.baseUrl)
  dialogVisible.value = true
}

// 状态变更 — 禁用时提示影响
const handleStatusChange = async (row: any) => {
  // 禁用渠道时提示关联令牌
  if (row.status === 0) {
    const linkedCount = getLinkedTokenCount(row)
    if (linkedCount > 0) {
      try {
        await ElMessageBox.confirm(
          `禁用渠道 "${row.name}" 将影响 ${linkedCount} 个活跃令牌的路由，确定要禁用吗？`,
          '禁用确认',
          { type: 'warning', confirmButtonText: '确定禁用', cancelButtonText: '取消' }
        )
      } catch {
        // 用户取消，恢复状态
        row.status = 1
        return
      }
    }
  }
  try {
    await request.put(`/models/channels/${row.id}`, { status: row.status })
    ElMessage.success('状态更新成功')
  } catch (error) {
    ElMessage.error('状态更新失败')
    row.status = row.status === 1 ? 0 : 1
  }
}

// 优先级变更
const handlePriorityChange = async (row: any) => {
  try {
    await request.put(`/models/channels/${row.id}`, { priority: row.priority })
    ElMessage.success('优先级更新成功')
  } catch (error) {
    ElMessage.error('优先级更新失败')
  }
}

// 测试连接
const handleTest = async (row: any) => {
  row._testing = true
  try {
    const res = await request.post(`/models/channels/${row.id}/test`, {}, { timeout: 90000 })
    const data = res
    if (data?.success) {
      ElMessage.success(translateBackendMessage(data.message) || '连接测试成功')
    } else {
      let errMsg = data?.message || '连接测试失败'
      errMsg = extractErrorMessage(errMsg)
      ElMessage.error(errMsg)
    }
    // 刷新列表以更新健康状态
    fetchChannels()
  } catch (error: any) {
    let errMsg = extractHttpError(error)
    ElMessage.error(errMsg)
  } finally {
    row._testing = false
  }
}

// 批量测试
const handleTestAll = async () => {
  testingAll.value = true
  try {
    const res = await request.post('/models/channels/test-all', {}, { timeout: 180000 })
    const data = res
    if (!data || (Array.isArray(data) && data.length === 0)) {
      ElMessage.warning('没有渠道可测试，请先添加渠道')
    } else {
      const results = Array.isArray(data) ? data : []
      const successCount = results.filter((r: any) => r.success).length
      const failCount = results.filter((r: any) => !r.success).length
      if (failCount === 0) {
        ElMessage.success(`批量测试完成：${successCount} 个渠道全部正常`)
      } else {
        ElMessage.warning(`批量测试完成：${successCount} 个正常，${failCount} 个异常`)
      }
      fetchChannels()
    }
  } catch (error) {
    ElMessage.error('批量测试请求失败')
  } finally {
    testingAll.value = false
  }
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

// 显示健康历史
const showHealthHistory = async (channel: any) => {
  healthChannel.value = channel
  healthPage.value = 1
  showAllHealth.value = false
  healthDialogVisible.value = true
  await fetchHealthHistory()
  await fetchHealthStats()
}

// 获取健康历史
const fetchHealthHistory = async (page?: number) => {
  if (!healthChannel.value) return
  if (page !== undefined) {
    healthPage.value = page
    showAllHealth.value = true
  }
  healthLoading.value = true
  try {
    const res = await request.get(`/models/channels/${healthChannel.value.id}/health`, {
      params: { page: healthPage.value, pageSize: showAllHealth.value ? 20 : 5 }
    })
    const data = res
    healthRecords.value = Array.isArray(data) ? data : []
    healthTotal.value = data?.total || 0
  } catch (error) {
    healthRecords.value = []
  } finally {
    healthLoading.value = false
  }
}

// 获取健康统计
const fetchHealthStats = async () => {
  if (!healthChannel.value) return
  try {
    const res = await request.get(`/models/channels/${healthChannel.value.id}/health/stats`, {
      params: { range: '7d' }
    })
    const data = res
    Object.assign(healthStats, {
      goodCount: data?.goodCount || 0,
      warningCount: data?.warningCount || 0,
      badCount: data?.badCount || 0,
      availability: data?.availability || 100,
      avgResponseTime: data?.avgResponseTime || 0,
    })
  } catch (error) {
    // 静默处理
  }
}

// 初始化
onMounted(async () => {
  fetchChannels()
  fetchRegisteredModels()
  // 同步获取令牌列表用于关联计数
  try {
    const tokenRes = await request.get('/models/tokens', { params: { pageSize: 500 } })
    tokenListCache.value = Array.isArray(tokenRes) ? tokenRes : (tokenRes?.data || [])
  } catch { /* 静默 */ }
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})

const handleKeydown = (e: KeyboardEvent) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault()
    const searchInput = document.querySelector('.search-box input') as HTMLInputElement
    searchInput?.focus()
  }
}

// 供「渠道管理」页签切回时重新取数（已登记模型名单也一起刷新）
defineExpose({ refresh: () => { fetchChannels(); fetchRegisteredModels() } })
</script>

<style lang="scss" scoped>
.channels-view {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

// ===== 统计卡片 =====
.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  backdrop-filter: blur(12px);
  transition: all 0.2s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(99, 102, 241, 0.3);
    transform: translateY(-1px);
  }

  .stat-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .stat-info {
    .stat-value {
      font-size: 22px;
      font-weight: 700;
      color: #fff;
      line-height: 1.2;
      font-variant-numeric: tabular-nums;
    }

    .stat-label {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.45);
      margin-top: 2px;
    }
  }
}

// ===== 工具栏 =====
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;

  .toolbar-left {
    display: flex;
    gap: 8px;
  }

  .search-box {
    margin-left: auto;
    width: 280px;
  }
}

.add-btn {
  background: rgba(99, 102, 241, 0.2);
  border-color: rgba(99, 102, 241, 0.4);
  color: #A5B4FC;

  &:hover {
    background: rgba(99, 102, 241, 0.3);
    border-color: rgba(99, 102, 241, 0.6);
  }
}

.test-all-btn {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.7);

  &:hover {
    border-color: rgba(99, 102, 241, 0.4);
    color: #A5B4FC;
  }
}

// ===== 策略区域 =====
.strategy-section {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .strategy-label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.7);
  }
}

.strategy-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

.strategy-card-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(99, 102, 241, 0.3);
  }

  &.active {
    background: rgba(99, 102, 241, 0.1);
    border-color: rgba(99, 102, 241, 0.4);
    box-shadow: 0 0 16px rgba(99, 102, 241, 0.15);
  }

  .strategy-icon-wrap {
    width: 42px;
    height: 42px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .strategy-card-info {
    flex: 1;
    min-width: 0;

    .strategy-card-name {
      font-size: 14px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.85);
    }

    .strategy-card-desc {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.4);
      margin-top: 2px;
    }
  }

  .strategy-check {
    flex-shrink: 0;
  }
}

// ===== 渠道卡片网格 =====
.channels-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 12px;
  min-height: 200px;
}

.channel-card {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  overflow: hidden;
  transition: all 0.2s ease;
  backdrop-filter: blur(8px);

  &:hover {
    background: rgba(255, 255, 255, 0.05);
    border-color: rgba(99, 102, 241, 0.3);
    box-shadow: 0 0 20px rgba(99, 102, 241, 0.1);
  }

  .channel-status-bar {
    height: 3px;
    width: 100%;

    &.good { background: linear-gradient(90deg, #22c55e, #10B981); }
    &.warning { background: linear-gradient(90deg, #f59e0b, #FBBF24); }
    &.bad { background: linear-gradient(90deg, #ef4444, #F87171); }
  }

  .channel-card-body {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
}

.channel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;

  .channel-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }

  .health-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;

    &.good {
      background: #22c55e;
      box-shadow: 0 0 8px rgba(34, 197, 94, 0.5);
    }
    &.warning {
      background: #f59e0b;
      box-shadow: 0 0 8px rgba(245, 158, 11, 0.5);
    }
    &.bad {
      background: #ef4444;
      box-shadow: 0 0 8px rgba(239, 68, 68, 0.5);
    }
  }

  .channel-name {
    font-size: 15px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.9);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .channel-remark {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.4);
    margin-left: 8px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex-shrink: 1;
    min-width: 0;
  }
}

.channel-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

/* 卡片第二行：模型名称（小字）+ 类型标签 */
.channel-sub-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;

  .channel-model-name {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.5);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1;
    min-width: 0;
  }
}

.channel-metrics {
  display: flex;
  flex-direction: column;
  gap: 8px;

  .metric {
    display: flex;
    align-items: center;
    gap: 8px;

    .metric-label {
      width: 42px;
      font-size: 11px;
      color: rgba(255, 255, 255, 0.4);
      flex-shrink: 0;
    }

    .metric-bar-wrap {
      flex: 1;
      height: 4px;
      background: rgba(255, 255, 255, 0.06);
      border-radius: 2px;
      overflow: hidden;

      .metric-bar {
        height: 100%;
        border-radius: 2px;
        transition: width 0.3s ease;
      }
    }

    .metric-value {
      min-width: 40px;
      text-align: right;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.6);
      font-variant-numeric: tabular-nums;

      &.mono {
        font-weight: 500;
      }
    }
  }
}

.channel-models {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;

  .model-chip {
    background: rgba(255, 255, 255, 0.04);
    border-color: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.55);
    font-size: 11px;
  }
}

.channel-url {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  .el-icon {
    flex-shrink: 0;
    font-size: 13px;
  }
}

.channel-actions {
  display: flex;
  gap: 4px;
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.04);
}

// 关联令牌数
.channel-token-count {
  .token-count-chip {
    background: rgba(99, 102, 241, 0.06);
    border-color: rgba(99, 102, 241, 0.2);
    color: rgba(255, 255, 255, 0.55);
    font-size: 11px;
    cursor: pointer;
    transition: all 0.15s;

    &:hover {
      background: rgba(99, 102, 241, 0.15);
      color: #A5B4FC;
    }
  }
}

// ===== 分页 =====
.pagination-box {
  display: flex;
  justify-content: flex-end;
  margin-top: 4px;
}

// ===== 深色输入框 =====
:deep(.el-input__wrapper) {
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: none;

  &:hover, &.is-focus {
    border-color: rgba(99, 102, 241, 0.4);
  }
}

:deep(.el-input__inner) {
  color: rgba(255, 255, 255, 0.85);
}

// ===== 对话框 =====
:deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;

  .el-dialog__header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    padding: 16px 24px;
  }

  .el-dialog__title {
    color: #fff;
    font-size: 16px;
    font-weight: 600;
  }

  .el-dialog__body {
    padding: 24px;
  }

  .el-form-item__label {
    color: rgba(255, 255, 255, 0.75);
  }

  .el-input__wrapper,
  .el-textarea__inner {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;

    &:hover, &:focus {
      border-color: rgba(99, 102, 241, 0.4);
    }
  }

  .el-select__wrapper {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
  }

  :deep(.el-select-dropdown) {
    background: #1E1B4B;
    border: 1px solid rgba(255, 255, 255, 0.1);

    .el-select-dropdown__item {
      color: rgba(255, 255, 255, 0.85);
      &:hover, &.is-hovering { background: rgba(99, 102, 241, 0.2); }
      &.is-selected { color: #A5B4FC; font-weight: 500; background: transparent; }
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

// ===== 移动端适配 =====
@media (max-width: 767px) {
  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .toolbar {
    flex-direction: column;
    align-items: stretch;

    .toolbar-left {
      flex-wrap: wrap;
    }

    .search-box {
      width: 100%;
      margin-left: 0;
    }
  }

  .channels-grid {
    grid-template-columns: 1fr;
  }

  .channel-metrics {
    .metric {
      flex-wrap: wrap;

      .metric-label {
        width: 36px;
      }

      .el-select {
        width: 100% !important;
        margin-top: 4px;
      }
    }
  }

  .channel-actions {
    flex-wrap: wrap;
    gap: 8px;
  }
}

@media (max-width: 480px) {
  .stats-grid {
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .stat-card {
    padding: 12px;
    gap: 10px;

    .stat-icon {
      width: 40px;
      height: 40px;
    }

    .stat-info .stat-value {
      font-size: 18px;
    }
  }

  .channel-card-body {
    padding: 12px;
  }

  .channel-name {
    font-size: 14px;
  }
}

// 对话框移动端适配
:deep(.channel-dialog) {
  @media (max-width: 767px) {
    width: 95% !important;
    margin: 0 auto;

    .el-dialog__body {
      padding: 16px;
      max-height: 80vh;
      overflow-y: auto;
    }
  }

  @media (max-width: 480px) {
    width: 100% !important;
    margin: 0;
    border-radius: 0;
    max-height: 100vh;

    .el-dialog {
      margin: 0;
      max-height: 100vh;
    }

    .el-dialog__body {
      padding: 12px;
    }
  }
}

// 编辑表单移动端适配
.edit-form {
  @media (max-width: 767px) {
    .el-row {
      .el-col {
        flex: 0 0 100% !important;
        max-width: 100% !important;
      }
    }

    .el-form-item__label {
      padding-bottom: 4px !important;
    }
  }
}

// 健康历史对话框样式
.health-dialog {
  .health-content {
    .health-stats {
      margin-bottom: 20px;

      .stat-card {
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.06);
        border-radius: 8px;
        padding: 16px;
        text-align: center;

        &.good {
          border-color: rgba(34, 197, 94, 0.3);
          .stat-value { color: #22c55e; }
        }

        &.warning {
          border-color: rgba(245, 158, 11, 0.3);
          .stat-value { color: #f59e0b; }
        }

        &.bad {
          border-color: rgba(239, 68, 68, 0.3);
          .stat-value { color: #ef4444; }
        }

        .stat-value {
          font-size: 28px;
          font-weight: 700;
          color: #fff;
        }

        .stat-label {
          font-size: 12px;
          color: rgba(255, 255, 255, 0.5);
          margin-top: 4px;
        }
      }
    }

    .health-pagination {
      margin-top: 16px;
      display: flex;
      justify-content: flex-end;
    }
  }
}

// 对话框样式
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

// 向导底部
.wizard-footer {
  display: flex;
  align-items: center;
  gap: 8px;

  .wizard-footer-spacer {
    flex: 1;
  }
}

// 模型选项
.model-option {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;

  .model-option-name {
    color: rgba(255, 255, 255, 0.85);
  }

  .model-option-provider {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.35);
  }
}

// 编辑表单
.edit-form {
  max-height: 60vh;
  overflow-y: auto;
  padding-right: 8px;

  .form-section {
    margin-bottom: 20px;
    padding-bottom: 16px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);

    &:last-child {
      border-bottom: none;
      margin-bottom: 0;
    }
  }

  .form-section-title {
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
    margin-bottom: 16px;
  }

  :deep(.el-form-item__label) {
    color: rgba(255, 255, 255, 0.6);
  }
}

// 模型映射列表
.mapping-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.mapping-row {
  display: flex;
  align-items: center;
  gap: 8px;

  .mapping-arrow {
    color: rgba(255, 255, 255, 0.35);
    font-size: 14px;
    flex-shrink: 0;
  }
}

/* 渠道弹窗：支持模型 + 从上游拉取 */
.support-models-row {
  display: flex;
  gap: 8px;
  width: 100%;
  align-items: center;
}
.section-hint {
  margin-top: -6px;
  margin-bottom: 3px;
  padding-left: 100px;
}
.upstream-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 24px 0;
  justify-content: center;
  color: var(--el-text-color-secondary, #909399);
}
.upstream-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
  margin-bottom: 10px;
  color: var(--el-text-color-secondary, #909399);
}

.upstream-select-all {
  flex-shrink: 0;
  height: 24px;

  :deep(.el-checkbox__label) {
    font-size: 13px;
    color: var(--el-text-color-regular, #c0c4cc);
  }
}
.upstream-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 320px;
  overflow-y: auto;
  padding-right: 4px;
}

.upstream-item {
  height: auto;
  align-items: flex-start;
  padding: 6px 0;

  :deep(.el-checkbox__label) {
    width: 100%;
    min-width: 0;
  }
}

.upstream-model {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  min-width: 0;
}

.upstream-model-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.upstream-model-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.85);
}

.upstream-meta {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.4);
}

.upstream-desc {
  font-size: 12px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.45);
}

.upstream-tip {
  margin-top: 10px;
  font-size: 11px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.35);
}
</style>
