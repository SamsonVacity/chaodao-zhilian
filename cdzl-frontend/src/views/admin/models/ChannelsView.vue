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
          <!-- 头部 -->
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

          <!-- 类型 -->
          <div class="channel-tags">
            <el-tag size="small" effect="plain">{{ getChannelType(ch.type) }}</el-tag>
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
            <div class="metric">
              <span class="metric-label">策略</span>
              <el-select
                :model-value="ch.routingStrategy || 'weighted-random'"
                size="small"
                @change="(val: string) => handleStrategyChange(ch, val)"
                style="width: 120px;"
              >
                <el-option label="加权随机" value="weighted-random" />
                <el-option label="延迟优先" value="latency-based" />
                <el-option label="最少并发" value="least-busy" />
                <el-option label="成本优先" value="cost-based" />
              </el-select>
            </div>
          </div>

          <!-- 模型标签 -->
          <div class="channel-models">
            <el-tag
              v-for="model in (ch.models || []).slice(0, 3)"
              :key="model"
              size="small"
              type="info"
              effect="plain"
              class="model-chip"
            >
              {{ model }}
            </el-tag>
            <el-tag v-if="(ch.models || []).length > 3" size="small" type="info" effect="plain" class="model-chip">
              +{{ ch.models.length - 3 }}
            </el-tag>
          </div>

          <!-- Base URL -->
          <div class="channel-url" :title="ch.baseUrl">
            <el-icon><Link /></el-icon>
            {{ getShortUrl(ch.baseUrl) }}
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
      width="700px"
      class="channel-dialog"
      :close-on-click-modal="false"
    >
      <!-- 创建模式：向导 -->
      <template v-if="dialogType === 'add'">
        <el-steps :active="wizardStep" finish-status="success" align-center class="wizard-steps">
          <el-step title="名称" />
          <el-step title="类型" />
          <el-step title="模型" />
          <el-step title="地址" />
          <el-step title="密钥" />
          <el-step title="支持模型" />
        </el-steps>

        <div class="wizard-body">
          <!-- 第一步：渠道名称 -->
          <div v-show="wizardStep === 0" class="wizard-step-content">
            <div class="step-title">为渠道起个名字</div>
            <div class="step-desc">方便识别和管理，例如 "OpenAI主力"、"Claude备用"</div>
            <el-input
              v-model="formData.name"
              placeholder="请输入渠道名称"
              size="large"
              autofocus
              @keyup.enter="wizardNext"
            />
            <div v-if="wizardTouched && !formData.name" class="step-error">请输入渠道名称</div>
          </div>

          <!-- 第二步：选择类型 -->
          <div v-show="wizardStep === 1" class="wizard-step-content">
            <div class="step-title">选择渠道类型</div>
            <div class="step-desc">不同类型的 API 接口协议不同</div>
            <div class="type-cards">
              <div
                v-for="t in typeOptions"
                :key="t.value"
                class="type-card"
                :class="{ active: formData.type === t.value }"
                @click="handleTypeSelect(t.value)"
              >
                <div class="type-card-icon" :style="{ background: t.bg }">
                  <el-icon :size="28" :color="t.color"><component :is="t.icon" /></el-icon>
                </div>
                <div class="type-card-info">
                  <div class="type-card-name">{{ t.label }}</div>
                  <div class="type-card-desc">{{ t.desc }}</div>
                </div>
                <el-icon v-if="formData.type === t.value" class="type-check" color="#10B981"><CircleCheckFilled /></el-icon>
              </div>
            </div>
            <div v-if="wizardTouched && !formData.type" class="step-error">请选择渠道类型</div>
          </div>

          <!-- 第三步：选择模型 -->
          <div v-show="wizardStep === 2" class="wizard-step-content">
            <div class="step-title">选择模型</div>
            <div class="step-desc">从 {{ getChannelType(formData.type) }} 的模型列表中选择</div>
            <el-select
              v-model="formData.selectedModel"
              filterable
              placeholder="搜索或选择模型"
              size="large"
              style="width: 100%;"
              :loading="modelSearchLoading"
              @change="handleModelSelect"
            >
              <el-option
                v-for="m in filteredModels"
                :key="m.name"
                :label="m.name"
                :value="m.name"
              >
                <div class="model-option">
                  <span class="model-option-name">{{ m.name }}</span>
                  <span class="model-option-provider">{{ m.provider }}</span>
                </div>
              </el-option>
            </el-select>
            <div v-if="filteredModels.length === 0 && !modelSearchLoading" class="step-hint">
              <el-icon><InfoFilled /></el-icon> 该类型下暂无模型，请先在模型管理中同步或添加
            </div>
            <div v-if="wizardTouched && !formData.selectedModel" class="step-error">请选择一个模型</div>
          </div>

          <!-- 第四步：Base URL -->
          <div v-show="wizardStep === 3" class="wizard-step-content">
            <div class="step-title">API 地址</div>
            <div class="step-desc">已根据模型自动填入，可按需修改</div>
            <el-input
              v-model="formData.baseUrl"
              placeholder="请输入 API 地址"
              size="large"
            />
            <div class="step-hint">
              <el-icon><InfoFilled /></el-icon> 典型格式：https://api.openai.com/v1
            </div>
            <div v-if="wizardTouched && !formData.baseUrl" class="step-error">请输入 Base URL</div>
          </div>

          <!-- 第五步：API Key -->
          <div v-show="wizardStep === 4" class="wizard-step-content">
            <div class="step-title">API 密钥</div>
            <div class="step-desc">{{ formData.type === 'local' ? '本地推理通常不需要密钥，可跳过' : '输入提供商分配的 API Key' }}</div>
            <el-input
              v-model="formData.apiKey"
              type="password"
              show-password
              size="large"
              :placeholder="formData.type === 'local' ? '可留空' : '请输入 API Key'"
            />
            <div v-if="formData.type === 'local'" class="step-hint">
              <el-icon><InfoFilled /></el-icon> 本地推理服务（如 Ollama）通常无需密钥
            </div>
            <div v-if="wizardTouched && formData.type !== 'local' && !formData.apiKey" class="step-error">请输入 API Key</div>
          </div>

          <!-- 第六步：支持模型 -->
          <div v-show="wizardStep === 5" class="wizard-step-content">
            <div class="step-title">支持的模型列表</div>
            <div class="step-desc">已从所选模型自动填充，可手动添加或移除</div>
            <el-select
              v-model="formData.models"
              multiple
              filterable
              allow-create
              default-first-option
              placeholder="支持的模型列表（回车添加自定义）"
              size="large"
              style="width: 100%;"
            >
              <el-option
                v-for="model in formData.models"
                :key="model"
                :label="model"
                :value="model"
              />
            </el-select>
            <div v-if="wizardTouched && formData.models.length === 0" class="step-error">请至少选择一个支持的模型</div>
          </div>
        </div>

        <!-- 高级选项（折叠） -->
        <el-collapse v-if="wizardStep === 5" class="wizard-advanced">
          <el-collapse-item title="高级选项" name="advanced">
            <el-form label-width="80px" class="advanced-form">
              <el-row :gutter="16">
                <el-col :span="12">
                  <el-form-item label="优先级">
                    <el-input-number v-model="formData.priority" :min="0" :max="100" style="width:100%;" />
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="权重">
                    <el-input-number v-model="formData.weight" :min="0" :max="100" style="width:100%;" />
                  </el-form-item>
                </el-col>
              </el-row>
              <el-form-item label="路由策略">
                <el-select v-model="formData.routingStrategy" style="width:100%;">
                  <el-option label="加权随机 (默认)" value="weighted-random" />
                  <el-option label="延迟优先" value="latency-based" />
                  <el-option label="最少并发" value="least-busy" />
                  <el-option label="成本优先" value="cost-based" />
                </el-select>
                <div class="form-hint">决定该渠道在多渠道负载均衡时的选取策略</div>
              </el-form-item>
              <el-form-item label="模型映射">
                <div class="mapping-list">
                  <div v-for="(item, idx) in formData.modelMappingList" :key="idx" class="mapping-row">
                    <el-input v-model="item.from" placeholder="请求模型" size="small" style="flex:1;" />
                    <span class="mapping-arrow">→</span>
                    <el-input v-model="item.to" placeholder="实际模型" size="small" style="flex:1;" />
                    <el-button type="danger" link size="small" @click="formData.modelMappingList.splice(idx, 1)">
                      <el-icon><Delete /></el-icon>
                    </el-button>
                  </div>
                  <el-button type="primary" link size="small" @click="formData.modelMappingList.push({ from: '', to: '' })">
                    <el-icon><Plus /></el-icon> 添加映射
                  </el-button>
                </div>
                <div class="form-hint">用户请求模型自动映射到实际模型</div>
              </el-form-item>
              <el-form-item label="备注">
                <el-input v-model="formData.remark" type="textarea" :rows="2" />
              </el-form-item>
            </el-form>
          </el-collapse-item>
        </el-collapse>
      </template>

      <!-- 编辑模式：单页表单 -->
      <template v-else>
        <el-form label-width="90px" class="edit-form">
          <div class="form-section">
            <div class="form-section-title">基本信息</div>
            <el-row :gutter="16">
              <el-col :span="12">
                <el-form-item label="渠道名称" required>
                  <el-input v-model="formData.name" placeholder="请输入渠道名称" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="渠道类型" required>
                  <el-select v-model="formData.type" placeholder="选择类型" style="width:100%;" @change="handleTypeChange">
                    <el-option
                      v-for="t in typeOptions"
                      :key="t.value"
                      :label="t.label"
                      :value="t.value"
                    />
                  </el-select>
                </el-form-item>
              </el-col>
            </el-row>
          </div>

          <div class="form-section">
            <div class="form-section-title">连接配置</div>
            <el-form-item label="API 地址" required>
              <el-input v-model="formData.baseUrl" placeholder="https://api.openai.com/v1" />
            </el-form-item>
            <el-form-item label="API Key">
              <el-input
                v-model="formData.apiKey"
                type="password"
                show-password
                :placeholder="formData.type === 'local' ? '可留空' : '留空表示不修改'"
              />
              <div class="form-hint" v-if="formData.type === 'local'">本地推理服务通常无需密钥</div>
            </el-form-item>
          </div>

          <div class="form-section">
            <div class="form-section-title">模型配置</div>
            <el-form-item label="支持模型" required>
              <el-select
                v-model="formData.models"
                multiple
                filterable
                allow-create
                default-first-option
                placeholder="输入或选择支持的模型"
                style="width: 100%;"
              >
                <el-option
                  v-for="model in formData.models"
                  :key="model"
                  :label="model"
                  :value="model"
                />
              </el-select>
              <div class="form-hint">留空表示全部模型</div>
            </el-form-item>
            <el-form-item label="模型映射">
              <div class="mapping-list">
                <div v-for="(item, idx) in formData.modelMappingList" :key="idx" class="mapping-row">
                  <el-input v-model="item.from" placeholder="请求模型" size="small" style="flex:1;" />
                  <span class="mapping-arrow">→</span>
                  <el-input v-model="item.to" placeholder="实际模型" size="small" style="flex:1;" />
                  <el-button type="danger" link size="small" @click="formData.modelMappingList.splice(idx, 1)">
                    <el-icon><Delete /></el-icon>
                  </el-button>
                </div>
                <el-button type="primary" link size="small" @click="formData.modelMappingList.push({ from: '', to: '' })">
                  <el-icon><Plus /></el-icon> 添加映射
                </el-button>
              </div>
              <div class="form-hint">用户请求模型自动映射到实际模型</div>
            </el-form-item>
          </div>

          <div class="form-section">
            <div class="form-section-title">高级选项</div>
            <el-row :gutter="16">
              <el-col :span="8">
                <el-form-item label="优先级">
                  <el-input-number v-model="formData.priority" :min="0" :max="100" style="width:100%;" />
                </el-form-item>
              </el-col>
              <el-col :span="8">
                <el-form-item label="权重">
                  <el-input-number v-model="formData.weight" :min="0" :max="100" style="width:100%;" />
                </el-form-item>
              </el-col>
              <el-col :span="8">
                <el-form-item label="路由策略">
                  <el-select v-model="formData.routingStrategy" style="width:100%;">
                    <el-option label="加权随机" value="weighted-random" />
                    <el-option label="延迟优先" value="latency-based" />
                    <el-option label="最少并发" value="least-busy" />
                    <el-option label="成本优先" value="cost-based" />
                  </el-select>
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="备注">
              <el-input v-model="formData.remark" type="textarea" :rows="2" placeholder="可选" />
            </el-form-item>
          </div>
        </el-form>
      </template>

      <template #footer>
        <div class="wizard-footer">
          <el-button v-if="dialogType === 'add' && wizardStep > 0" @click="wizardPrev">上一步</el-button>
          <div class="wizard-footer-spacer" />
          <el-button @click="dialogVisible = false">取消</el-button>
          <el-button
            v-if="dialogType === 'add' && wizardStep < 5"
            type="primary"
            @click="wizardNext"
          >
            下一步
          </el-button>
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
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import { Plus, Connection, Search, Edit, Delete, Operation, CircleCheckFilled, WarningFilled, CircleCloseFilled, Link, Refresh, TrendCharts, DocumentCopy, InfoFilled } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'

import request from '@/api/request'
import { translateBackendMessage, handleApiError } from '@/utils/api-error'
import { logAudit } from '@/utils/audit-log'

// 渠道类型 → 默认 Base URL 映射
const providerBaseUrlMap: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  local: 'http://localhost:11434/v1',
}

// 类型选项（卡片式）
const typeOptions = [
  {
    value: 'openai',
    label: 'OpenAI 兼容',
    desc: 'GPT-4o、Claude（代理）、DeepSeek 等',
    icon: Connection,
    color: '#10B981',
    bg: 'rgba(16, 185, 129, 0.15)',
  },
  {
    value: 'anthropic',
    label: 'Anthropic 兼容',
    desc: 'Claude 系列模型原生接口',
    icon: Connection,
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.15)',
  },
  {
    value: 'local',
    label: '本地推理',
    desc: 'Ollama、vLLM、LocalAI 等本地服务',
    icon: Connection,
    color: '#6366F1',
    bg: 'rgba(99, 102, 241, 0.15)',
  },
]

// 向导状态
const wizardStep = ref(0)
const wizardTouched = ref(false)
const allModelsCache = ref<any[]>([])
const filteredModels = ref<any[]>([])

const handleTypeSelect = async (type: string) => {
  formData.type = type
  formData.baseUrl = providerBaseUrlMap[type] || ''
  formData.models = []
  formData.selectedModel = ''
  await fetchModelsByType(type)
}

const handleTypeChange = async (type: string) => {
  formData.baseUrl = providerBaseUrlMap[type] || ''
  await fetchModelsByType(type)
}

const fetchModelsByType = async (type: string) => {
  modelSearchLoading.value = true
  try {
    const providerMap: Record<string, string> = {
      openai: 'openai',
      anthropic: 'anthropic',
      local: 'local',
    }
    const provider = providerMap[type]
    const params: any = { pageSize: 200 }
    if (provider) params.provider = provider
    const [syncRes, customRes] = await Promise.all([
      request.get('/models/models', { params }),
      request.get('/models/custom', { params: { pageSize: 200 } }),
    ])
    const syncData = syncRes?.data ?? syncRes
    const syncList = Array.isArray(syncData) ? syncData : (syncData?.data || [])
    const customData = customRes?.data ?? customRes
    const customList = Array.isArray(customData) ? customData : (customData?.data || [])
    const map = new Map<string, any>()
    for (const m of [...syncList, ...customList]) {
      if (m.name) map.set(m.name, m)
    }
    allModelsCache.value = Array.from(map.values())
    filteredModels.value = allModelsCache.value
  } catch {
    allModelsCache.value = []
    filteredModels.value = []
  } finally {
    modelSearchLoading.value = false
  }
}

// 向导导航
const wizardNext = () => {
  wizardTouched.value = true
  if (!validateCurrentStep()) return
  wizardTouched.value = false
  if (wizardStep.value < 5) wizardStep.value++
}

const wizardPrev = () => {
  wizardTouched.value = false
  if (wizardStep.value > 0) wizardStep.value--
}

const validateCurrentStep = (): boolean => {
  switch (wizardStep.value) {
    case 0: return !!formData.name.trim()
    case 1: return !!formData.type
    case 2: return !!formData.selectedModel
    case 3: return !!formData.baseUrl.trim()
    case 4: return formData.type === 'local' || !!formData.apiKey || dialogType.value === 'edit'
    case 5: return formData.models.length > 0
    default: return true
  }
}

const handleStrategyChange = async (channel: any, val: string) => {
  try {
    await request.put(`/models/channels/${channel.id}`, { routingStrategy: val })
    channel.routingStrategy = val
    ElMessage.success('路由策略更新成功')
  } catch {
    ElMessage.error('更新失败')
  }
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
  selectedModel: '',
  models: [] as string[],
  modelMapping: '',
  modelMappingList: [] as Array<{ from: string; to: string }>,
  weight: 0,
  priority: 0,
  routingStrategy: 'weighted-random',
  remark: ''
})

// 模型搜索
const modelSearchLoading = ref(false)
const modelSearchResults = ref<any[]>([])

const searchModels = async (query: string) => {
  if (!query) {
    modelSearchResults.value = []
    return
  }
  modelSearchLoading.value = true
  try {
    // 同时搜索同步模型和自定义模型
    const [syncRes, customRes] = await Promise.all([
      request.get('/models/models', { params: { query, pageSize: 20 } }),
      request.get('/models/custom', { params: { query, pageSize: 20 } })
    ])
    const syncData = syncRes?.data ?? syncRes
    const syncList = Array.isArray(syncData) ? syncData : (syncData?.data || [])
    const customData = customRes?.data ?? customRes
    const customList = Array.isArray(customData) ? customData : (customData?.data || [])
    // 合并去重
    const map = new Map<string, any>()
    for (const m of [...syncList, ...customList]) {
      if (m.name) map.set(m.name, m)
    }
    modelSearchResults.value = Array.from(map.values())
  } catch {
    modelSearchResults.value = []
  } finally {
    modelSearchLoading.value = false
  }
}

const handleModelSelect = (modelName: string) => {
  const model = filteredModels.value.find(m => m.name === modelName) || modelSearchResults.value.find(m => m.name === modelName)
  if (model) {
    // 自动填充 Base URL（优先用模型的 baseUrl，其次用类型的默认值）
    if (model.baseUrl) {
      formData.baseUrl = model.baseUrl
    } else if (!formData.baseUrl) {
      formData.baseUrl = providerBaseUrlMap[formData.type] || ''
    }
    // 自动填充支持模型
    if (model.supportedModels?.length) {
      formData.models = [...model.supportedModels]
    } else {
      formData.models = [modelName]
    }
  }
}

// 获取渠道类型名称
const channelTypeMap: Record<string, string> = {
  openai: 'OpenAI 兼容',
  anthropic: 'Anthropic 兼容',
  local: '本地推理',
}
const getChannelType = (type: string) => channelTypeMap[type] || type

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
  if (error?.message) return translateBackendMessage(error.message)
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
  // 翻译英文消息
  return translateBackendMessage(msg)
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
    const data = res?.data ?? res
    const list = Array.isArray(data) ? data : (data?.list || data?.items || [])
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
  formData.selectedModel = ''
  formData.models = []
  formData.modelMapping = ''
  formData.modelMappingList = []
  formData.weight = 0
  formData.priority = 0
  formData.remark = ''
  modelSearchResults.value = []
  filteredModels.value = []
  allModelsCache.value = []
  wizardStep.value = 0
  wizardTouched.value = false
  dialogVisible.value = true
}

// 编辑
const handleEdit = async (row: any) => {
  dialogType.value = 'edit'
  formData.id = row.id
  formData.name = row.name
  formData.type = row.type
  formData.baseUrl = row.baseUrl
  formData.apiKey = row.apiKey ?? row.key
  formData.selectedModel = ''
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
  formData.routingStrategy = row.routingStrategy || 'weighted-random'
  formData.remark = row.remark
  modelSearchResults.value = []
  wizardStep.value = 0
  wizardTouched.value = false
  if (row.type) await fetchModelsByType(row.type)
  dialogVisible.value = true
}

// 提交表单
const handleSubmit = async () => {
  // 每步已单独校验，此处不再全量校验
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

    if (dialogType.value === 'add') {
      const { apiKey, id, modelMappingList, ...rest } = formData as any
      const payload = { ...rest, key: apiKey, modelMapping: modelMappingStr, models: JSON.stringify(formData.models) }
      await request.post('/models/channels', payload)
      ElMessage.success('渠道添加成功')
      logAudit({ module: 'channels', action: 'create', targetName: formData.name })
    } else {
      const { apiKey, id, modelMappingList, ...rest } = formData as any
      const payload = { ...rest, key: apiKey, modelMapping: modelMappingStr, models: JSON.stringify(formData.models) }
      await request.put(`/models/channels/${formData.id}`, payload)
      ElMessage.success('渠道更新成功')
      logAudit({ module: 'channels', action: 'update', targetName: formData.name, targetId: formData.id || undefined })
    }
    dialogVisible.value = false
    fetchChannels()
  } catch (error) {
    ElMessage.error('提交失败，请重试')
  } finally {
    submitting.value = false
  }
}

// 删除
const handleDelete = async (row: any) => {
  try {
    await ElMessageBox.confirm('确定要删除该渠道吗？', '提示', { type: 'warning' })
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
  wizardStep.value = 0
  wizardTouched.value = false
  if (row.type) await fetchModelsByType(row.type)
  dialogVisible.value = true
}

// 状态变更
const handleStatusChange = async (row: any) => {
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
    const res = await request.post(`/models/channels/${row.id}/test`)
    const data = res?.data ?? res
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
    const res = await request.post('/models/channels/test-all')
    const data = res?.data ?? res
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
    const data = res?.data ?? res
    healthRecords.value = data?.data || []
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
    const data = res?.data ?? res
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
}

.channel-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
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

// ===== 步骤向导 =====
.wizard-dialog {
  :deep(.el-dialog__body) {
    padding: 20px 24px 8px;
  }
}

.wizard-steps {
  margin-bottom: 24px;

  :deep(.el-step__title) {
    color: rgba(255, 255, 255, 0.45);
    font-size: 13px;

    &.is-process {
      color: #A5B4FC;
      font-weight: 600;
    }
    &.is-finish {
      color: #10B981;
    }
  }

  :deep(.el-step__icon) {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.15);
    color: rgba(255, 255, 255, 0.3);

    &.is-process {
      background: rgba(99, 102, 241, 0.2);
      border-color: #6366F1;
      color: #A5B4FC;
    }
    &.is-finish {
      background: rgba(16, 185, 129, 0.15);
      border-color: #10B981;
      color: #10B981;
    }
  }

  :deep(.el-step__line) {
    background-color: rgba(255, 255, 255, 0.08);
  }

  :deep(.el-step__line-inner) {
    background-color: #10B981;
  }
}

.wizard-body {
  min-height: 200px;
  display: flex;
  flex-direction: column;
}

.wizard-step-content {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .step-title {
    font-size: 18px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.9);
  }

  .step-desc {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.45);
    margin-bottom: 4px;
  }

  .step-error {
    font-size: 12px;
    color: #EF4444;
    margin-top: 4px;
  }

  .step-hint {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 4px;
  }
}

// 类型卡片
.type-cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.type-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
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
    border-color: rgba(99, 102, 241, 0.5);
    box-shadow: 0 0 12px rgba(99, 102, 241, 0.12);
  }

  .type-card-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .type-card-info {
    flex: 1;
    min-width: 0;

    .type-card-name {
      font-size: 15px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.85);
    }

    .type-card-desc {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.4);
      margin-top: 3px;
    }
  }

  .type-check {
    flex-shrink: 0;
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

// 向导底部
.wizard-footer {
  display: flex;
  align-items: center;
  gap: 8px;

  .wizard-footer-spacer {
    flex: 1;
  }
}

// 高级选项折叠
.wizard-advanced {
  margin-top: 12px;
  border: none;

  :deep(.el-collapse-item__header) {
    background: transparent;
    border: none;
    color: rgba(255, 255, 255, 0.5);
    font-size: 13px;
    height: 36px;
    line-height: 36px;
  }

  :deep(.el-collapse-item__wrap) {
    background: transparent;
    border: none;
  }

  :deep(.el-collapse-item__content) {
    padding-bottom: 0;
  }
}

.advanced-form {
  :deep(.el-form-item__label) {
    color: rgba(255, 255, 255, 0.6);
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
</style>
