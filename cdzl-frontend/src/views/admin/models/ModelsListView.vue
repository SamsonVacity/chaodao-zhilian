<!--
  模型列表 - UI/UX 升级版
  支持卡片/表格双视图、侧边分类面板、增强搜索
-->
<template>
  <div class="models-list-view">
    <!-- 统计卡片 -->
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(99, 102, 241, 0.15);">
          <el-icon :size="22" color="#6366F1"><Box /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ formatNumber(total) }}</div>
          <div class="stat-label">模型总数</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(16, 185, 129, 0.15);">
          <el-icon :size="22" color="#10B981"><CircleCheckFilled /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ formatNumber(enabledCount) }}</div>
          <div class="stat-label">已启用</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(245, 158, 11, 0.15);">
          <el-icon :size="22" color="#F59E0B"><CircleCloseFilled /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ formatNumber(disabledCount) }}</div>
          <div class="stat-label">已禁用</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(168, 85, 247, 0.15);">
          <el-icon :size="22" color="#A855F7"><Grid /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ providerCount }}</div>
          <div class="stat-label">提供商</div>
        </div>
      </div>
    </div>

    <!-- 搜索 & 视图切换 -->
    <div class="toolbar">
      <div class="search-area">
        <el-input
          v-model="searchQuery"
          placeholder="搜索模型名称、提供商..."
          clearable
          class="search-input"
          @clear="handleSearch"
          @keyup.enter="handleSearch"
          @input="handleSearchDebounced"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
        <span v-if="searchQuery && !loading" class="search-count">
          {{ total }} 个结果
        </span>
      </div>
      <div class="toolbar-right">
        <el-select v-model="filterProvider" placeholder="全部提供商" clearable class="dark-select provider-filter" @clear="filterProvider = undefined">
          <el-option
            v-for="p in providerList"
            :key="p.baseUrl || p.name"
            :label="p.label || p.name"
            :value="p.baseUrl || p.name"
          >
            <span style="display:flex;align-items:center;gap:6px;">
              <span class="provider-dot-sm" :style="{ background: getProviderColor(p.label || p.name) }"></span>
              {{ p.label || p.name }}
              <span style="margin-left:auto;font-size:11px;color:rgba(255,255,255,0.35);">{{ p.count }}</span>
            </span>
          </el-option>
        </el-select>
        <el-select v-model="filterType" placeholder="全部类型" clearable class="dark-select type-filter" @clear="filterType = undefined">
          <el-option label="全部类型" :value="undefined" />
          <el-option label="对话" value="chat" />
          <el-option label="图像" value="image" />
          <el-option label="音频" value="audio" />
          <el-option label="视频" value="video" />
          <el-option label="嵌入" value="embedding" />
          <el-option label="多模态" value="multimodal" />
        </el-select>
        <el-button type="primary" @click="handleAddModel">
          <el-icon><Plus /></el-icon>
          添加模型
        </el-button>
        <el-dropdown @command="handleModelAction">
          <el-button>
            <el-icon><MoreFilled /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="import">
                <el-icon><Upload /></el-icon> 导入模型
              </el-dropdown-item>
              <el-dropdown-item command="export">
                <el-icon><Download /></el-icon> 导出模型
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <div class="view-toggle">
          <el-tooltip content="卡片视图" placement="top">
            <button :class="{ active: viewMode === 'card' }" @click="viewMode = 'card'">
              <el-icon><Grid /></el-icon>
            </button>
          </el-tooltip>
          <el-tooltip content="表格视图" placement="top">
            <button :class="{ active: viewMode === 'table' }" @click="viewMode = 'table'">
              <el-icon><List /></el-icon>
            </button>
          </el-tooltip>
        </div>
      </div>
    </div>

    <!-- 活跃筛选标签 -->
    <div v-if="filterProvider || filterType || searchQuery" class="active-filters">
      <span class="filter-label">筛选：</span>
      <el-tag v-if="filterProvider" closable size="small" type="primary" effect="dark" @close="filterProvider = undefined">
        <span class="provider-dot-sm" :style="{ background: getProviderColor(filterProvider), marginRight: '4px' }"></span>
        {{ filterProviderLabel }}
      </el-tag>
      <el-tag v-if="filterType" closable size="small" effect="dark" @close="filterType = undefined">
        {{ getTypeName(filterType) }}
      </el-tag>
      <el-tag v-if="searchQuery" closable size="small" effect="dark" @close="searchQuery = ''; handleSearch()">
        搜索: {{ searchQuery }}
      </el-tag>
      <el-button type="primary" link size="small" @click="clearAllFilters">清除全部</el-button>
    </div>

    <!-- 主内容区：侧边栏 + 内容 -->
    <div class="main-content">
      <!-- 侧边分类面板 -->
      <aside class="provider-sidebar" :class="{ collapsed: sidebarCollapsed }">
        <div class="sidebar-header">
          <span v-if="!sidebarCollapsed">提供商</span>
          <el-tooltip :content="sidebarCollapsed ? '展开' : '收起'" placement="right">
            <button class="collapse-btn" @click="sidebarCollapsed = !sidebarCollapsed">
              <el-icon><DArrowLeft v-if="!sidebarCollapsed" /><DArrowRight v-else /></el-icon>
            </button>
          </el-tooltip>
        </div>
        <div class="sidebar-list" v-if="!sidebarCollapsed">
          <div
            class="sidebar-item"
            :class="{ active: !filterProvider }"
            @click="filterProvider = undefined"
          >
            <span class="provider-dot" style="background: #6366F1;"></span>
            <span class="provider-name">全部</span>
            <span class="provider-count">{{ total }}</span>
          </div>
          <div
            v-for="p in providerList"
            :key="p.baseUrl || p.name"
            class="sidebar-item"
            :class="{ active: filterProvider === (p.baseUrl || p.name) }"
            @click="filterProvider = p.baseUrl || p.name"
          >
            <span class="provider-dot" :style="{ background: getProviderColor(p.label || p.name) }"></span>
            <el-tooltip :content="p.baseUrl || p.name" placement="top">
              <span class="provider-name">{{ p.label || p.name }}</span>
            </el-tooltip>
            <el-button
              class="provider-edit-btn sidebar-edit-btn"
              type="primary"
              link
              size="small"
              title="修改提供商名称"
              @click.stop="openRenameProvider(p.baseUrl || p.name)"
            >
              <el-icon><Edit /></el-icon>
            </el-button>
            <span class="provider-count">{{ p.count }}</span>
          </div>
        </div>
      </aside>

      <!-- 内容区 -->
      <div class="content-area">
        <!-- 卡片视图 -->
        <div v-if="viewMode === 'card'" class="card-grid" v-loading="loading">
          <div
            v-for="model in displayedModels"
            :key="model.id || model.name"
            class="model-card"
            @click="handleDetail(model)"
          >
            <div class="card-top">
              <div class="card-provider">
                <span class="provider-dot-sm" :style="{ background: getProviderColor(model.baseUrl) }"></span>
                <span class="provider-label-text" :title="model.baseUrl">{{ getProviderLabel(model.baseUrl) }}</span>
                <el-button
                  class="provider-edit-btn"
                  type="primary"
                  link
                  size="small"
                  title="修改提供商名称"
                  @click.stop="openRenameProvider(model.baseUrl)"
                >
                  <el-icon><Edit /></el-icon>
                </el-button>
              </div>
              <div class="card-actions">
                <el-switch
                  :model-value="model.status === 1"
                  @change="handleToggleStatus(model)"
                  size="small"
                  @click.stop
                />
                <el-button type="primary" link size="small" @click.stop="handleEditModel(model)">
                  <el-icon><Edit /></el-icon>
                </el-button>
                <el-button type="danger" link size="small" @click.stop="handleDeleteModel(model)">
                  <el-icon><Delete /></el-icon>
                </el-button>
              </div>
            </div>
            <div class="card-name" :title="model.name">{{ model.name }}</div>
            <div v-if="model.description" class="card-desc" :title="model.description">
              {{ model.description }}
            </div>
            <div class="card-meta">
              <span class="meta-item">
                <el-icon><Monitor /></el-icon>
                {{ getTypeName(model.type) }}
              </span>
              <span class="meta-item">
                <el-tag
                  size="small"
                  :type="model.channelType === 'local' ? 'warning' : 'primary'"
                  effect="plain"
                >
                  {{ getChannelTypeName(model.channelType) }}
                </el-tag>
              </span>
              <span v-if="model.cacheMissPrice || model.outputPrice || model.imagePrice" class="meta-item">
                <el-icon><Coin /></el-icon>
                {{ formatPrice(model) }}
              </span>
            </div>
            <div class="card-bottom">
              <span v-if="model.contextWindow" class="context-tag">
                <el-icon><Document /></el-icon>
                {{ formatNumber(model.contextWindow) }}
              </span>
              <div class="card-badges">
                <el-tooltip v-if="model.supportFunction" content="支持函数调用" placement="top">
                  <el-tag size="small" type="warning" effect="plain">Fn</el-tag>
                </el-tooltip>
                <el-tooltip v-if="model.supportStream" content="支持流式输出" placement="top">
                  <el-tag size="small" type="primary" effect="plain">Stream</el-tag>
                </el-tooltip>
              </div>
            </div>
          </div>
          <el-empty v-if="!loading && models.length === 0" description="暂无模型数据">
            <el-button type="primary" @click="handleAddModel">
              <el-icon><Plus /></el-icon> 创建第一个模型
            </el-button>
          </el-empty>
          <!-- 加载更多 -->
          <div v-if="displayedModels.length < models.length" class="load-more">
            <el-button @click="loadMore" :loading="loadingMore">
              加载更多 ({{ displayedModels.length }} / {{ models.length }})
            </el-button>
          </div>
        </div>

        <!-- 表格视图 -->
        <el-card v-else class="table-card" shadow="never">
          <!-- 批量操作栏 -->
          <div v-if="selectedModels.length > 0" class="batch-bar">
            <span>已选择 {{ selectedModels.length }} 项</span>
            <el-button type="danger" size="small" @click="handleBatchDelete">
              <el-icon><Delete /></el-icon> 批量删除
            </el-button>
            <el-button size="small" @click="handleBatchDisable">批量禁用</el-button>
            <el-button size="small" @click="handleBatchEnable">批量启用</el-button>
            <el-button link size="small" @click="selectedModels = []">取消选择</el-button>
          </div>
        <!-- 表格视图（列多，容器窄时横向滚动，不压缩每列） -->
        <div class="table-scroll">
          <el-table
            :data="models"
            stripe
            :fit="false"
            style="min-width: 900px;"
            v-loading="loading"
            empty-text="暂无模型数据"
            @selection-change="handleSelectionChange"
          >
            <el-table-column type="selection" width="40" />
            <el-table-column prop="name" label="模型名称" min-width="170">
              <template #default="{ row }">
                <div class="model-name-cell">
                  <span class="model-name-text" :title="row.name">{{ row.name }}</span>
                  <el-tooltip v-if="row.description" :content="row.description" placement="top">
                    <span class="model-desc-text">{{ row.description }}</span>
                  </el-tooltip>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="provider" label="提供商" width="150">
              <template #default="{ row }">
                <div class="provider-cell">
                  <span class="provider-dot-sm" :style="{ background: getProviderColor(row.baseUrl) }"></span>
                  <el-tooltip :content="row.baseUrl || '未填写 Base URL'" placement="top">
                    <span class="provider-cell-name">{{ getProviderLabel(row.baseUrl) }}</span>
                  </el-tooltip>
                  <el-button
                    class="provider-edit-btn"
                    type="primary"
                    link
                    size="small"
                    title="修改提供商名称"
                    @click.stop="openRenameProvider(row.baseUrl)"
                  >
                    <el-icon><Edit /></el-icon>
                  </el-button>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="type" label="模型类型" width="90">
              <template #default="{ row }">
                <el-tag :type="getTypeTag(row.type)" size="small">{{ getTypeName(row.type) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="channelType" label="渠道类型" width="105">
              <template #default="{ row }">
                <el-tag
                  :type="row.channelType === 'local' ? 'warning' : 'primary'"
                  size="small"
                  effect="plain"
                >
                  {{ getChannelTypeName(row.channelType) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="价格" width="135">
              <template #default="{ row }">
                <span class="price-text">{{ formatPrice(row) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="contextWindow" label="上下文" width="80">
              <template #default="{ row }">
                {{ formatNumber(row.contextWindow) }}
              </template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="70">
              <template #default="{ row }">
                <el-switch
                  :model-value="row.status === 1"
                  @change="handleToggleStatus(row)"
                  size="small"
                />
              </template>
            </el-table-column>
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button type="primary" link size="small" @click="handleDetail(row)">
                  <el-icon><View /></el-icon>
                </el-button>
                <el-button type="primary" link size="small" @click="handleEditModel(row)">
                  <el-icon><Edit /></el-icon>
                </el-button>
                <el-button type="danger" link size="small" @click="handleDeleteModel(row)">
                  <el-icon><Delete /></el-icon>
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
        </el-card>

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
      </div>
    </div>

    <!-- 模型详情对话框 -->
    <el-dialog
      v-model="detailVisible"
      :title="currentModel?.name || '模型详情'"
      width="720px"
      class="detail-dialog"
    >
      <div class="detail-body" v-if="currentModel">
        <!-- 头部信息 -->
        <div class="detail-header">
          <div class="detail-title-row">
            <span class="detail-provider-dot" :style="{ background: getProviderColor(currentModel.baseUrl) }"></span>
            <span class="detail-provider" :title="currentModel.baseUrl">{{ getProviderLabel(currentModel.baseUrl) }}</span>
            <el-button
              class="provider-edit-btn"
              type="primary"
              link
              size="small"
              title="修改提供商名称"
              @click="openRenameProvider(currentModel.baseUrl)"
            >
              <el-icon><Edit /></el-icon>
            </el-button>
            <el-tag :type="getTypeTag(currentModel.type)" size="small">{{ getTypeName(currentModel.type) }}</el-tag>
            <el-tag
              :type="currentModel.channelType === 'local' ? 'warning' : 'primary'"
              size="small"
              effect="plain"
            >
              {{ getChannelTypeName(currentModel.channelType) }}
            </el-tag>
            <el-tag :type="currentModel.status === 1 ? 'success' : 'danger'" size="small" effect="dark">
              {{ currentModel.status === 1 ? '启用' : '禁用' }}
            </el-tag>
          </div>
        </div>

        <!-- 数据网格 -->
        <div class="detail-grid">
          <template v-if="currentModel.type === 'image'">
            <div class="detail-item">
              <div class="detail-item-label">图片单价</div>
              <div class="detail-item-value price">{{ currentModel.currency === 'CNY' ? '¥' : '$' }}{{ currentModel.imagePrice || 0 }}<span class="unit">/张</span></div>
            </div>
            <div class="detail-item">
              <div class="detail-item-label">每张额度</div>
              <div class="detail-item-value">{{ currentModel.imageQuota || 0 }}</div>
            </div>
          </template>
          <template v-else>
            <div class="detail-item">
              <div class="detail-item-label">输入价格</div>
              <div class="detail-item-value price">${{ currentModel.cacheMissPrice || 0 }}<span class="unit">/1M tokens</span></div>
            </div>
            <div class="detail-item">
              <div class="detail-item-label">输出价格</div>
              <div class="detail-item-value price">${{ currentModel.outputPrice || 0 }}<span class="unit">/1M tokens</span></div>
            </div>
          </template>
          <div class="detail-item">
            <div class="detail-item-label">上下文窗口</div>
            <div class="detail-item-value">{{ formatNumber(currentModel.contextWindow) }} tokens</div>
          </div>
          <div class="detail-item">
            <div class="detail-item-label">最大输出</div>
            <div class="detail-item-value">{{ formatNumber(currentModel.maxOutput) }} tokens</div>
          </div>
          <div class="detail-item">
            <div class="detail-item-label">函数调用</div>
            <div class="detail-item-value">
              <el-tag :type="currentModel.supportFunction ? 'success' : 'info'" size="small" effect="dark">
                {{ currentModel.supportFunction ? '✓ 支持' : '✗ 不支持' }}
              </el-tag>
            </div>
          </div>
          <div class="detail-item">
            <div class="detail-item-label">流式输出</div>
            <div class="detail-item-value">
              <el-tag :type="currentModel.supportStream ? 'success' : 'info'" size="small" effect="dark">
                {{ currentModel.supportStream ? '✓ 支持' : '✗ 不支持' }}
              </el-tag>
            </div>
          </div>
        </div>

        <div class="detail-desc" v-if="currentModel.description">
          <div class="detail-desc-label">描述</div>
          <div class="detail-desc-text">{{ currentModel.description }}</div>
        </div>
        <div class="detail-desc" v-if="currentModel.supportedModels?.length">
          <div class="detail-desc-label">支持模型</div>
          <div class="detail-tags">
            <el-tag v-for="m in currentModel.supportedModels" :key="m" size="small" style="margin: 2px;">{{ m }}</el-tag>
          </div>
        </div>
      </div>
    </el-dialog>

    <!-- 模型编辑对话框 -->
    <el-dialog
      v-model="editDialogVisible"
      :title="editForm.id ? '编辑模型' : '添加模型'"
      width="900px"
      class="edit-dialog"
    >
      <el-form :model="editForm" label-width="120px">
        <div class="form-two-col">
          <!-- 左栏：基本信息 -->
          <div class="form-col">
            <div class="form-col-title">基本信息</div>
            <el-form-item label="模型名称" required>
              <el-input v-model="editForm.name" placeholder="例如: gpt-4o" />
            </el-form-item>
            <el-form-item label="模型类型" required>
              <el-select v-model="editForm.type" style="width: 100%;">
                <el-option label="对话" value="chat" />
                <el-option label="图像" value="image" />
                <el-option label="音频" value="audio" />
                <el-option label="视频" value="video" />
                <el-option label="嵌入" value="embedding" />
                <el-option label="多模态" value="multimodal" />
              </el-select>
            </el-form-item>
            <el-form-item label="渠道类型" required>
              <el-select v-model="editForm.channelType" style="width: 100%;">
                <el-option label="OpenAI 兼容" value="openai" />
                <el-option label="本地推理" value="local" />
              </el-select>
              <div class="field-hint">网关只做 OpenAI 兼容转发，Anthropic 官方协议/原生 Gemini 暂不支持，这类服务请填其中转地址并按 OpenAI 兼容接入。</div>
            </el-form-item>
            <el-form-item label="Base URL" required>
              <el-input v-model="editForm.baseUrl" placeholder="例如: https://api.openai.com/v1" />
            </el-form-item>
            <el-form-item label="描述">
              <el-input
                v-model="editForm.description"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-word-limit
                placeholder="选填，例如厂商文档里的模型简介（从上游拉取时能拿到的会自动填入）"
              />
            </el-form-item>
            <el-form-item label="支持模型">
              <el-select
                v-model="editForm.supportedModels"
                multiple
                filterable
                allow-create
                default-first-option
                placeholder="输入模型名称后按回车添加"
                style="width: 100%"
                @change="handleSupportedModelsChange"
              >
                <el-option
                  v-for="model in editForm.supportedModels"
                  :key="model"
                  :label="model"
                  :value="model"
                />
              </el-select>
              <div class="field-hint">可留空。该项只作为渠道表单的自动填充来源；参与路由与白名单判断的是上面的「模型名称」。</div>
            </el-form-item>
            <el-form-item label="函数调用">
              <el-switch v-model="editForm.supportFunction" active-text="支持" inactive-text="不支持" />
              <div class="field-hint">模型是否支持 tools / function calling。关闭后，带 tools 参数的请求会被上游拒绝。</div>
            </el-form-item>
            <el-form-item label="流式输出">
              <el-switch v-model="editForm.supportStream" active-text="支持" inactive-text="不支持" />
              <div class="field-hint">模型是否支持 stream:true 逐字返回。关闭后只能一次性返回完整结果。</div>
            </el-form-item>
            <el-form-item label="状态">
              <el-switch v-model="editForm.status" :active-value="1" :inactive-value="0" active-text="启用" inactive-text="禁用" />
            </el-form-item>
          </div>
          <!-- 右栏：高级配置 -->
          <div class="form-col">
            <div class="form-col-title">高级配置</div>
            <div class="currency-switch">
              <span>货币：</span>
              <el-radio-group v-model="editForm.currency" size="small">
                <el-radio-button value="USD">美元 $</el-radio-button>
                <el-radio-button value="CNY">人民币 ¥</el-radio-button>
              </el-radio-group>
            </div>
            <!-- 图像模型：按张计费 -->
            <div v-if="editForm.type === 'image'" class="image-pricing-box">
              <div class="model-col-title">图像计费（按张）</div>
              <el-form-item :label="'单价 (/' + editForm.currency + '/张)'">
                <el-input-number
                  v-model="editForm.imagePrice"
                  :min="0"
                  :precision="4"
                  size="small"
                  style="width: 100%"
                />
              </el-form-item>
              <el-form-item label="每张额度">
                <el-input-number
                  v-model="editForm.imageQuota"
                  :min="0"
                  :precision="0"
                  size="small"
                  style="width: 100%"
                />
              </el-form-item>
              <div class="field-hint">
                一次请求实际扣费 = 单价 × 返回图片张数，令牌额度同样按张扣减（填 0 表示只记录日志、不扣额度）。图片请求不会自动重试，避免重复生成与重复计费。
              </div>
            </div>
            <!-- 为每个支持模型显示独立配置 -->
            <div v-if="editForm.supportedModels.length === 0" class="empty-models-hint">
              <p><strong>可以直接保存，不必填「支持模型」。</strong></p>
              <p>路由、白名单、计费都只认上面的「模型名称」，价格取本页主字段（如「图片单价/每张额度」）。</p>
              <p>只有当这个登记项要按多个模型名分别定价时，才需要在左侧添加。</p>
              <el-button size="small" @click="addModelNameAsSupported" :disabled="!editForm.name">
                用「{{ editForm.name || '模型名称' }}」生成一份配置
              </el-button>
            </div>
            <div v-else class="model-configs">
              <div v-for="(modelName, idx) in editForm.supportedModels" :key="modelName" class="model-config-item">
                <div class="model-config-header">
                  <span class="model-config-name">{{ modelName }}</span>
                </div>
                <div class="model-config-fields">
                  <el-form-item :label="'缓存命中 (/' + editForm.currency + '/1M)'">
                    <el-input-number 
                      v-model="editForm.modelConfigs[idx].cacheHitPrice" 
                      :min="0" 
                      :precision="6" 
                      size="small"
                      style="width: 100%" 
                    />
                  </el-form-item>
                  <el-form-item :label="'缓存未命中 (/' + editForm.currency + '/1M)'">
                    <el-input-number 
                      v-model="editForm.modelConfigs[idx].cacheMissPrice" 
                      :min="0" 
                      :precision="6" 
                      size="small"
                      style="width: 100%" 
                    />
                  </el-form-item>
                  <el-form-item :label="'输出 (/' + editForm.currency + '/1M)'">
                    <el-input-number 
                      v-model="editForm.modelConfigs[idx].outputPrice" 
                      :min="0" 
                      :precision="6" 
                      size="small"
                      style="width: 100%" 
                    />
                  </el-form-item>
                  <el-form-item label="上下文窗口">
                    <div class="k-input">
                      <el-input-number 
                        v-model="editForm.modelConfigs[idx].contextWindowK" 
                        :min="0" 
                        size="small"
                        style="width: 100%" 
                      />
                      <span class="k-unit">k</span>
                    </div>
                  </el-form-item>
                  <el-form-item label="最大输出">
                    <div class="k-input">
                      <el-input-number 
                        v-model="editForm.modelConfigs[idx].maxOutputK" 
                        :min="0" 
                        size="small"
                        style="width: 100%" 
                      />
                      <span class="k-unit">k</span>
                    </div>
                  </el-form-item>
                </div>
              </div>
            </div>
          </div>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="editDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveModel" :loading="saving">
          {{ editForm.id ? '保存' : '创建' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 修改提供商显示名称 -->
    <el-dialog
      v-model="renameProviderVisible"
      title="修改提供商名称"
      width="440px"
      append-to-body
      class="rename-provider-dialog"
    >
      <div class="rename-provider-body">
        <div class="rename-provider-url">
          <span class="rename-label">Base URL</span>
          <code :title="renameProvider.baseUrl">{{ renameProvider.baseUrl }}</code>
        </div>
        <el-input
          v-model="renameProvider.label"
          maxlength="60"
          show-word-limit
          clearable
          placeholder="留空恢复默认名称"
          @keyup.enter="submitRenameProvider"
        />
        <div class="rename-provider-tip">
          显示名称按 Base URL 生效：该地址下的所有模型、侧栏筛选项与详情都会同步使用这个名称；留空保存可恢复默认推导的名称。
        </div>
      </div>
      <template #footer>
        <el-button @click="renameProviderVisible = false">取消</el-button>
        <el-button type="primary" :loading="renameProvider.saving" @click="submitRenameProvider">
          保存
        </el-button>
      </template>
    </el-dialog>

    <!-- 从公共模型目录导入 -->
    <ModelCatalogDialog v-model="catalogDialogVisible" @imported="handleCatalogImported" />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, watch, inject } from 'vue'
import { Search, View, Box, CircleCheckFilled, CircleCloseFilled, Grid, List, DArrowLeft, DArrowRight, Monitor, Coin, Document, Plus, Edit, Delete, MoreFilled, Download, Upload } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@/api/request'
import { handleApiError } from '@/utils/api-error'
import { logAudit } from '@/utils/audit-log'
import ModelCatalogDialog from './ModelCatalogDialog.vue'

const switchTab = inject<(tabName: string) => void>('modelsSwitchTab', () => {})

// 列表数据
const models = ref<any[]>([])
const loading = ref(false)
const searchQuery = ref('')
const filterType = ref<string | undefined>(undefined)
const filterProvider = ref<string | undefined>(undefined)
let searchTimer: ReturnType<typeof setTimeout> | null = null
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)

// 统计
const enabledCount = ref(0)
const disabledCount = ref(0)

// 视图模式
const viewMode = ref<'card' | 'table'>('card')

// 导入导出
const catalogDialogVisible = ref(false)
const handleModelAction = (command: string) => {
  if (command === 'export') handleExport()
  if (command === 'import') catalogDialogVisible.value = true
}

// 目录导入完成后刷新列表
const handleCatalogImported = () => {
  fetchModels()
}

const handleExport = () => {
  const data = models.value.map(m => ({
    name: m.name,
    baseUrl: m.baseUrl,
    type: m.type,
    cacheHitPrice: m.cacheHitPrice,
    cacheMissPrice: m.cacheMissPrice,
    outputPrice: m.outputPrice,
    contextWindow: m.contextWindow,
    maxOutput: m.maxOutput,
    supportFunction: m.supportFunction,
    supportStream: m.supportStream,
    supportedModels: m.supportedModels,
    description: m.description,
  }))
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `models-export-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
  ElMessage.success(`已导出 ${data.length} 个模型`)
  logAudit({ module: 'models', action: 'export', targetName: `${data.length} 个模型` })
}

// 批量选择
const selectedModels = ref<any[]>([])
const handleSelectionChange = (val: any[]) => {
  selectedModels.value = val
}

// 虚拟滚动 - 分页加载卡片
const CARD_PAGE_SIZE = 20
const displayedCount = ref(CARD_PAGE_SIZE)
const loadingMore = ref(false)
const displayedModels = computed(() => models.value.slice(0, displayedCount.value))

const loadMore = () => {
  loadingMore.value = true
  setTimeout(() => {
    displayedCount.value += CARD_PAGE_SIZE
    loadingMore.value = false
  }, 200)
}

// 重置显示数量（筛选变化时）
watch([filterType, filterProvider], () => {
  displayedCount.value = CARD_PAGE_SIZE
})

// 批量操作
const handleBatchDelete = async () => {
  try {
    await ElMessageBox.confirm(`确定要删除选中的 ${selectedModels.value.length} 个模型吗？`, '批量删除', { type: 'warning' })
    for (const m of selectedModels.value) {
      await request.delete(`/models/custom/${m.id}`)
    }
    ElMessage.success(`已删除 ${selectedModels.value.length} 个模型`)
    selectedModels.value = []
    fetchModels()
  } catch (error: any) {
    if (error !== 'cancel') handleApiError(error, '批量删除失败')
  }
}

const handleBatchEnable = async () => {
  for (const m of selectedModels.value) {
    if (m.status !== 1) await request.put(`/models/custom/${m.id}/toggle`)
  }
  ElMessage.success('已批量启用')
  selectedModels.value = []
  fetchModels()
}

const handleBatchDisable = async () => {
  for (const m of selectedModels.value) {
    if (m.status === 1) await request.put(`/models/custom/${m.id}/toggle`)
  }
  ElMessage.success('已批量禁用')
  selectedModels.value = []
  fetchModels()
}

// 截断 URL 显示
const getShortUrl = (url: string) => {
  if (!url) return ''
  try {
    const u = new URL(url)
    return u.hostname
  } catch {
    return url.length > 20 ? url.substring(0, 20) + '...' : url
  }
}

// 提供商展示名：优先使用后端返回的自定义名称/厂商名，兜底显示主机名
const getProviderLabel = (baseUrl?: string) => {
  if (!baseUrl) return '未知'
  const hit = providerList.value.find((p) => p.baseUrl === baseUrl)
  return hit?.label || hit?.name || getShortUrl(baseUrl) || '未知'
}

// 修改提供商显示名称（按 Base URL 生效）
const renameProviderVisible = ref(false)
const renameProvider = reactive({
  baseUrl: '',
  label: '',
  saving: false,
})

const openRenameProvider = (baseUrl?: string) => {
  if (!baseUrl) {
    ElMessage.warning('该模型未填写 Base URL，无法设置提供商名称')
    return
  }
  renameProvider.baseUrl = baseUrl
  renameProvider.label = getProviderLabel(baseUrl)
  renameProviderVisible.value = true
}

const submitRenameProvider = async () => {
  if (renameProvider.saving) return
  const label = renameProvider.label.trim()
  if (label.length > 60) {
    ElMessage.warning('提供商名称最长 60 个字符')
    return
  }
  renameProvider.saving = true
  try {
    await request.put('/models/custom/provider-label', {
      baseUrl: renameProvider.baseUrl,
      label,
    })
    ElMessage.success(label ? '提供商名称已更新' : '已恢复默认提供商名称')
    renameProviderVisible.value = false
    await buildProviderList()
  } catch (error) {
    handleApiError(error, '修改提供商名称失败')
  } finally {
    renameProvider.saving = false
  }
}

// 侧边栏
const sidebarCollapsed = ref(false)

// 详情对话框
const detailVisible = ref(false)
const currentModel = ref<any>(null)

// 编辑对话框
const editDialogVisible = ref(false)
const saving = ref(false)
const editForm = reactive({
  id: null as number | null,
  name: '',
  baseUrl: '',
  type: 'chat',
  channelType: 'openai',
  cacheHitPrice: 0,
  cacheMissPrice: 0,
  outputPrice: 0,
  // 图像模型专用：每张单价 / 每张扣多少额度
  imagePrice: 0,
  imageQuota: 0,
  currency: 'USD',
  contextWindow: 0,
  maxOutput: 0,
  supportFunction: false,
  supportStream: true,
  supportedModels: [] as string[],
  modelConfigs: [] as Array<{
    cacheHitPrice: number;
    cacheMissPrice: number;
    outputPrice: number;
    contextWindowK: number;
    maxOutputK: number;
  }>,
  description: '',
  status: 1,
})

// 提供商列表：label 用于展示（品牌名/主机名），baseUrl 用于筛选（后端按 Base URL 精确匹配）
const providerList = ref<{ name: string; label: string; baseUrl: string; count: number }[]>([])
const providerCount = computed(() => providerList.value.length)

// 当前筛选值存的是 baseUrl，展示时换成提供商名
const filterProviderLabel = computed(() => {
  if (!filterProvider.value) return ''
  const hit = providerList.value.find((p) => p.baseUrl === filterProvider.value)
  return hit?.label || hit?.name || getShortUrl(filterProvider.value)
})

// 提供商颜色映射
const providerColorMap: Record<string, string> = {
  openai: '#10B981',
  anthropic: '#D97706',
  google: '#4285F4',
  deepseek: '#6366F1',
  meta: '#3B82F6',
  mistral: '#F59E0B',
  microsoft: '#00A4EF',
  alibaba: '#FF6A00',
  baidu: '#2932E1',
  zhipu: '#7C3AED',
  moonshot: '#8B5CF6',
  minimax: '#EC4899',
  baichuan: '#14B8A6',
  yi: '#F97316',
  xai: '#EF4444',
  cohere: '#06B6D4',
  stability: '#A855F7',
  amazon: '#FF9900',
  sensenova: '#FF5A1F',
  商汤: '#FF5A1F',
  本地: '#0EA5E9',
}

const getProviderColor = (input: string) => {
  if (!input) return '#6366F1'
  // 如果是 URL，先提取提供商名称
  let name = input
  if (input.includes('://')) {
    name = extractProvider(input)
  }
  const key = name.toLowerCase()
  // 品牌名可能是「SenseNova 商汤」这类组合文案，用包含匹配兜底
  for (const [k, color] of Object.entries(providerColorMap)) {
    if (key.includes(k)) return color
  }
  return '#6366F1'
}

// 获取类型标签
const getTypeTag = (type: string) => {
  const map: Record<string, string> = {
    chat: '',
    image: 'success',
    audio: 'warning',
    video: 'danger',
    embedding: 'info',
    multimodal: 'danger',
    text: '',
  }
  return map[type] || 'info'
}

// 获取类型名称
const getTypeName = (type: string) => {
  const map: Record<string, string> = {
    chat: '对话',
    image: '图像',
    audio: '音频',
    video: '视频',
    embedding: '嵌入',
    multimodal: '多模态',
    text: '文本',
  }
  return map[type] || type
}

// 获取渠道类型名称（网关转发协议）
const getChannelTypeName = (channelType?: string) => {
  const map: Record<string, string> = {
    openai: 'OpenAI 兼容',
    anthropic: 'Anthropic',
    local: '本地推理',
  }
  return map[channelType || ''] || 'OpenAI 兼容'
}

// 价格展示：图像按张，其余按输入/输出每百万 token
const formatPrice = (m: any) => {
  if (!m) return '-'
  const cur = m.currency === 'CNY' ? '¥' : '$'
  if (m.type === 'image') {
    return `${cur}${Number(m.imagePrice || 0)}/张`
  }
  return `${cur}${m.cacheMissPrice || 0} / ${cur}${m.outputPrice || 0}`
}

// 格式化数字
const formatNumber = (num: number) => {
  if (num >= 1000000) {
    return (num / 1000000).toFixed(0) + 'M'
  } else if (num >= 1000) {
    return (num / 1000).toFixed(0) + 'K'
  }
  return num?.toString() || '0'
}

// 获取模型列表
const fetchModels = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/models/custom', {
      params: {
        page: currentPage.value,
        pageSize: pageSize.value,
        query: searchQuery.value || undefined,
        type: filterType.value || undefined,
        provider: filterProvider.value || undefined,
      }
    })
    if (res && typeof res === 'object' && 'data' in res) {
      models.value = Array.isArray(res.data) ? res.data : []
      total.value = res.total ?? models.value.length
    } else {
      models.value = Array.isArray(res) ? res : []
      total.value = models.value.length
    }
    // 从当前页数据统计启用/禁用数量
    enabledCount.value = models.value.filter((m: any) => m.status === 1).length
    disabledCount.value = models.value.filter((m: any) => m.status !== 1).length
    // 提取提供商列表
    buildProviderList()
  } catch (error) {
    handleApiError(error, '获取模型列表失败')
  } finally {
    loading.value = false
  }
}

// 构建提供商分类列表（使用批量统计接口，避免N+1查询）
const buildProviderList = async () => {
  try {
    const res: any = await request.get('/models/custom/provider-stats')
    const stats = Array.isArray(res) ? res : (res?.data || [])
    providerList.value = stats.slice(0, 30).map((s: any) => {
      const baseUrl = s.baseUrl || s.name || ''
      // 后端已给出品牌名（label）；旧接口只回 Base URL 时退回主机名，绝不整条 URL 当名称
      const label = s.label || getShortUrl(baseUrl)
      return {
        name: label,
        label,
        baseUrl,
        count: Number(s.count ?? 0),
      }
    })
  } catch {
    // fallback: 从当前页数据按 Base URL 归组，展示主机名
    const map = new Map<string, number>()
    models.value.forEach((m: any) => {
      const baseUrl = m.baseUrl || '未知'
      map.set(baseUrl, (map.get(baseUrl) || 0) + 1)
    })
    providerList.value = Array.from(map.entries()).map(([baseUrl, count]) => ({
      name: getShortUrl(baseUrl),
      label: getShortUrl(baseUrl),
      baseUrl,
      count,
    }))
  }
}

// 从 baseUrl 提取提供商名称
const extractProvider = (baseUrl?: string): string => {
  if (!baseUrl) return '未知'
  const url = baseUrl.toLowerCase()
  if (url.includes('sensenova')) return 'SenseNova'
  if (url.includes('openai')) return 'OpenAI'
  if (url.includes('anthropic')) return 'Anthropic'
  if (url.includes('deepseek')) return 'DeepSeek'
  if (url.includes('google') || url.includes('gemini')) return 'Gemini'
  if (url.includes('zhipu')) return '智谱'
  if (url.includes('qwen') || url.includes('aliyun')) return '通义千问'
  if (url.includes('moonshot')) return '月之暗面'
  if (url.includes('doubao') || url.includes('volc')) return '豆包'
  if (url.includes('spark')) return '讯飞星火'
  if (url.includes('minimax')) return 'MiniMax'
  if (url.includes('yi')) return '零一万物'
  if (url.includes('baichuan')) return '百川'
  // 内网 IP / localhost 视为本地推理
  if (/^https?:\/\/(\d{1,3}\.){3}\d{1,3}/.test(url) || url.includes('localhost')) return '本地'
  return '其他'
}

// 搜索（防抖）
const handleSearchDebounced = () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    currentPage.value = 1
    fetchModels()
  }, 300)
}

const handleSearch = () => {
  if (searchTimer) clearTimeout(searchTimer)
  currentPage.value = 1
  fetchModels()
}

// 分页
const handleSizeChange = (val: number) => {
  pageSize.value = val
  currentPage.value = 1
  fetchModels()
}

const handleCurrentChange = (val: number) => {
  currentPage.value = val
  fetchModels()
}

// 查看详情
const handleDetail = (row: any) => {
  currentModel.value = row
  detailVisible.value = true
}

// 添加模型
const handleAddModel = () => {
  editForm.id = null
  editForm.name = ''
  editForm.baseUrl = ''
  editForm.type = 'chat'
  editForm.channelType = 'openai'
  editForm.cacheHitPrice = 0
  editForm.cacheMissPrice = 0
  editForm.outputPrice = 0
  editForm.imagePrice = 0
  editForm.imageQuota = 0
  editForm.currency = 'USD'
  editForm.contextWindow = 0
  editForm.maxOutput = 0
  editForm.supportFunction = false
  editForm.supportStream = true
  editForm.supportedModels = []
  editForm.modelConfigs = []
  editForm.description = ''
  editForm.status = 1
  editDialogVisible.value = true
}

// 编辑模型
const handleEditModel = (row: any) => {
  editForm.id = row.id
  editForm.name = row.name
  editForm.baseUrl = row.baseUrl
  editForm.type = row.type
  editForm.channelType = row.channelType || 'openai'
  editForm.cacheHitPrice = row.cacheHitPrice || 0
  editForm.cacheMissPrice = row.cacheMissPrice || 0
  editForm.outputPrice = row.outputPrice || 0
  editForm.imagePrice = Number(row.imagePrice || 0)
  editForm.imageQuota = Number(row.imageQuota || 0)
  editForm.currency = row.currency || 'USD'
  editForm.contextWindow = row.contextWindow || 0
  editForm.maxOutput = row.maxOutput || 0
  editForm.supportFunction = row.supportFunction || false
  editForm.supportStream = row.supportStream !== false
  editForm.supportedModels = row.supportedModels || []
  editForm.description = row.description || ''
  editForm.status = row.status
  // 构建 modelConfigs
  buildModelConfigs()
  editDialogVisible.value = true
}

// 构建模型配置
const buildModelConfigs = () => {
  const configs: Array<{
    cacheHitPrice: number;
    cacheMissPrice: number;
    outputPrice: number;
    contextWindowK: number;
    maxOutputK: number;
  }> = []
  
  for (const modelName of editForm.supportedModels) {
    // 查找是否已有配置
    const existingConfig = editForm.modelConfigs.find((_, idx) => 
      editForm.supportedModels[idx] === modelName
    )
    configs.push({
      cacheHitPrice: existingConfig?.cacheHitPrice || 0,
      cacheMissPrice: existingConfig?.cacheMissPrice || 0,
      outputPrice: existingConfig?.outputPrice || 0,
      contextWindowK: existingConfig?.contextWindowK || 0,
      maxOutputK: existingConfig?.maxOutputK || 0,
    })
  }
  editForm.modelConfigs = configs
}

// 支持模型变化时更新配置
const handleSupportedModelsChange = () => {
  buildModelConfigs()
}

// 用「模型名称」一键生成一份逐模型配置（继承当前主字段价格）
const addModelNameAsSupported = () => {
  const name = (editForm.name || '').trim()
  if (!name) {
    ElMessage.warning('请先填写模型名称')
    return
  }
  if (!editForm.supportedModels.includes(name)) {
    editForm.supportedModels.push(name)
  }
  buildModelConfigs()
  const idx = editForm.supportedModels.indexOf(name)
  if (idx >= 0) {
    editForm.modelConfigs[idx] = {
      cacheHitPrice: editForm.cacheHitPrice || 0,
      cacheMissPrice: editForm.cacheMissPrice || 0,
      outputPrice: editForm.outputPrice || 0,
      contextWindowK: Math.round((editForm.contextWindow || 0) / 1000),
      maxOutputK: Math.round((editForm.maxOutput || 0) / 1000),
    }
  }
}

// 保存模型 — 增强验证
const handleSaveModel = async () => {
  if (!editForm.name) {
    ElMessage.warning('请填写模型名称')
    return
  }
  if (!editForm.baseUrl) {
    ElMessage.warning('请填写 Base URL')
    return
  }
  // URL 格式校验
  try {
    new URL(editForm.baseUrl)
  } catch {
    ElMessage.warning('Base URL 格式不正确，需以 http:// 或 https:// 开头')
    return
  }
  // 「支持模型」只是渠道表单的自动填充来源，不再是必填项：
  // 路由与白名单只认上面的「模型名称」（见表单里的 field-hint）。
  // 之前强制必填，图像/嵌入这类单模型登记被无谓拦住。
  // 模型名重复检测
  if (!editForm.id) {
    const duplicate = models.value.find((m: any) => m.name === editForm.name)
    if (duplicate) {
      ElMessage.warning(`模型名称 "${editForm.name}" 已存在，请使用不同名称`)
      return
    }
  }

  saving.value = true
  try {
    // 构建保存数据
    // 【踩坑】此前无条件用 modelConfigs[0] 覆盖主字段：supportedModels 为空时会把
    //   cacheMissPrice/outputPrice/contextWindow/maxOutput 全部写成 0，
    //   表现为「只是改个描述，价格就没了」。现在只有确实配了逐模型价格才覆盖。
    const firstConfig = editForm.modelConfigs[0]
    const saveData = {
      ...editForm,
      ...(firstConfig
        ? {
            cacheHitPrice: firstConfig.cacheHitPrice || 0,
            cacheMissPrice: firstConfig.cacheMissPrice || 0,
            outputPrice: firstConfig.outputPrice || 0,
            contextWindow: (firstConfig.contextWindowK || 0) * 1000,
            maxOutput: (firstConfig.maxOutputK || 0) * 1000,
          }
        : {}),
      // 将 modelConfigs 存储到 supportedModels 的扩展字段中
      modelConfigs: editForm.modelConfigs,
    }

    if (editForm.id) {
      await request.put(`/models/custom/${editForm.id}`, saveData)
      ElMessage.success('模型更新成功')
      logAudit({ module: 'models', action: 'update', targetName: editForm.name, targetId: editForm.id || undefined })
    } else {
      await request.post('/models/custom', saveData)
      ElMessage.success('模型创建成功')
      logAudit({ module: 'models', action: 'create', targetName: editForm.name })
    }
    editDialogVisible.value = false
    fetchModels()
  } catch (error: any) {
    handleApiError(error, '保存失败')
  } finally {
    saving.value = false
  }
}

// 删除模型 — 增加级联渠道/令牌引用检查
const handleDeleteModel = async (row: any) => {
  try {
    // 检查渠道引用
    let channelWarning = ''
    try {
      const chRes = await request.get('/models/channels', { params: { pageSize: 500 } })
      const chList = Array.isArray(chRes) ? chRes : (chRes?.data || [])
      const affectedChannels = chList.filter((ch: any) => {
        const chModels = typeof ch.models === 'string' ? JSON.parse(ch.models || '[]') : (ch.models || [])
        return chModels.includes(row.name) || (row.supportedModels || []).some(m => chModels.includes(m))
      })
      if (affectedChannels.length > 0) {
        channelWarning = `\n\n⚠️ 有 ${affectedChannels.length} 个渠道引用此模型：${affectedChannels.slice(0, 5).map((c: any) => c.name).join(', ')}${affectedChannels.length > 5 ? '...' : ''}`
      }
    } catch { /* 静默 */ }

    // 检查令牌引用
    let tokenWarning = ''
    try {
      const tokenRes = await request.get('/models/tokens', { params: { pageSize: 500 } })
      const tokenList = Array.isArray(tokenRes) ? tokenRes : (tokenRes?.data || [])
      const affectedTokens = tokenList.filter((t: any) => {
        const tModels = typeof t.models === 'string' ? t.models.split(',').map((m: string) => m.trim()).filter(Boolean) : (Array.isArray(t.models) ? t.models : [])
        return tModels.includes(row.name) || t.modelName === row.name
      })
      if (affectedTokens.length > 0) {
        tokenWarning = `\n⚠️ 有 ${affectedTokens.length} 个令牌引用此模型：${affectedTokens.slice(0, 5).map((t: any) => t.name).join(', ')}${affectedTokens.length > 5 ? '...' : ''}\n删除模型后这些令牌将无法路由！`
      }
    } catch { /* 静默 */ }

    const warning = channelWarning + tokenWarning
    await ElMessageBox.confirm(`确定要删除模型 "${row.name}" 吗？${warning}`, '删除确认', {
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
      type: warning ? 'error' : 'warning',
    })
    await request.delete(`/models/custom/${row.id}`)
    ElMessage.success('模型已删除')
    logAudit({ module: 'models', action: 'delete', targetName: row.name, targetId: row.id })
    fetchModels()
  } catch (error: any) {
    if (error !== 'cancel') {
      handleApiError(error, '删除失败')
    }
  }
}

// 状态切换 — 禁用时级联警告渠道/令牌引用
const handleToggleStatus = async (row: any) => {
  // 禁用操作需级联警告
  if (row.status === 1) {
    try {
      // 检查渠道引用
      let channelWarning = ''
      try {
        const chRes = await request.get('/models/channels', { params: { pageSize: 500 } })
        const chList = Array.isArray(chRes) ? chRes : (chRes?.data || [])
        const activeAffectedChannels = chList.filter((ch: any) => {
          if (ch.status !== 1) return false
          const chModels = typeof ch.models === 'string' ? JSON.parse(ch.models || '[]') : (ch.models || [])
          return chModels.includes(row.name) || (row.supportedModels || []).some(m => chModels.includes(m))
        })
        if (activeAffectedChannels.length > 0) {
          channelWarning = `\n\n⚠️ 有 ${activeAffectedChannels.length} 个活跃渠道使用此模型：${activeAffectedChannels.slice(0, 3).map((c: any) => c.name).join(', ')}\n禁用后这些渠道可能无法正常路由请求`
        }
      } catch { /* 静默 */ }

      // 检查令牌引用
      let tokenWarning = ''
      try {
        const tokenRes = await request.get('/models/tokens', { params: { pageSize: 500 } })
        const tokenList = Array.isArray(tokenRes) ? tokenRes : (tokenRes?.data || [])
        const activeAffectedTokens = tokenList.filter((t: any) => {
          if (t.status !== 1) return false
          const tModels = typeof t.models === 'string' ? t.models.split(',').map((m: string) => m.trim()).filter(Boolean) : (Array.isArray(t.models) ? t.models : [])
          return tModels.includes(row.name) || t.modelName === row.name
        })
        if (activeAffectedTokens.length > 0) {
          tokenWarning = `\n⚠️ 有 ${activeAffectedTokens.length} 个活跃令牌引用此模型：${activeAffectedTokens.slice(0, 3).map((t: any) => t.name).join(', ')}\n禁用后这些令牌的路由将变为不可用状态`
        }
      } catch { /* 静默 */ }

      const warning = channelWarning + tokenWarning
      if (warning) {
        await ElMessageBox.confirm(`确定要禁用模型 "${row.name}" 吗？${warning}`, '禁用确认', {
          confirmButtonText: '确定禁用',
          cancelButtonText: '取消',
          type: 'warning',
        })
      }
    } catch (e: any) {
      if (e === 'cancel') return
    }
  }

  try {
    await request.put(`/models/custom/${row.id}/toggle`)
    ElMessage.success(`模型已${row.status === 1 ? '禁用' : '启用'}`)
    logAudit({ module: 'models', action: 'toggle', targetName: row.name, targetId: row.id, detail: row.status === 1 ? '禁用' : '启用' })
    fetchModels()
  } catch (error: any) {
    handleApiError(error, '状态更新失败')
  }
}

// 清除所有筛选
const clearAllFilters = () => {
  searchQuery.value = ''
  filterType.value = undefined
  filterProvider.value = undefined
  currentPage.value = 1
  fetchModels()
}

// 监听筛选条件变化
watch([filterType, filterProvider], () => {
  currentPage.value = 1
  fetchModels()
})

// 初始化
onMounted(() => {
  fetchModels()
  // 键盘快捷键
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})

const handleKeydown = (e: KeyboardEvent) => {
  // Ctrl+K / Cmd+K 聚焦搜索
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault()
    const searchInput = document.querySelector('.search-input input') as HTMLInputElement
    searchInput?.focus()
  }
}

// 供「模型管理」页签切回时重新取数（保留筛选与分页）
defineExpose({ refresh: fetchModels })
</script>

<style lang="scss" scoped>
.models-list-view {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* 表单字段下方的解释说明 */
.field-hint {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary, #909399);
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

  .search-area {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1;
    min-width: 240px;

    .search-input {
      max-width: 380px;
    }

    .search-count {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.45);
      white-space: nowrap;
    }
  }

  .toolbar-right {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .type-filter {
    width: 130px;
  }

  .provider-filter {
    width: 150px;
  }
}

// ===== 活跃筛选标签 =====
.active-filters {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: rgba(99, 102, 241, 0.08);
  border: 1px solid rgba(99, 102, 241, 0.15);
  border-radius: 8px;
  font-size: 12px;

  .filter-label {
    color: rgba(255, 255, 255, 0.5);
    font-size: 12px;
    white-space: nowrap;
  }

  .el-tag {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }
}

.view-toggle {
  display: flex;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 8px;
  overflow: hidden;

  button {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 32px;
    background: transparent;
    border: none;
    color: rgba(255, 255, 255, 0.45);
    cursor: pointer;
    transition: all 0.15s;

    &:hover {
      color: rgba(255, 255, 255, 0.7);
    }

    &.active {
      background: rgba(99, 102, 241, 0.3);
      color: #A5B4FC;
    }
  }
}

// ===== 主内容布局 =====
.main-content {
  display: flex;
  gap: 16px;
  min-height: 400px;
}

// ===== 侧边栏 =====
.provider-sidebar {
  width: 200px;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  backdrop-filter: blur(12px);
  overflow: hidden;
  transition: width 0.25s ease;

  &.collapsed {
    width: 48px;
  }

  .sidebar-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    font-size: 13px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.7);

    .collapse-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      background: transparent;
      border: none;
      color: rgba(255, 255, 255, 0.4);
      cursor: pointer;
      border-radius: 4px;
      transition: all 0.15s;

      &:hover {
        background: rgba(255, 255, 255, 0.08);
        color: rgba(255, 255, 255, 0.7);
      }
    }
  }

  .sidebar-list {
    padding: 8px;
    overflow-y: auto;
    max-height: calc(100vh - 360px);
  }

  .sidebar-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.15s;
    font-size: 13px;

    &:hover {
      background: rgba(99, 102, 241, 0.1);
    }

    &.active {
      background: rgba(99, 102, 241, 0.2);

      .provider-name {
        color: #A5B4FC;
        font-weight: 500;
      }
    }

    .provider-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .provider-name {
      flex: 1;
      color: rgba(255, 255, 255, 0.7);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .provider-count {
      font-size: 11px;
      color: rgba(255, 255, 255, 0.35);
      font-variant-numeric: tabular-nums;
    }
  }
}

.provider-dot-sm {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  display: inline-block;
  flex-shrink: 0;
}

// ===== 内容区 =====
.content-area {
  flex: 1;
  min-width: 0;
}

// ===== 卡片网格 =====
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
  min-height: 200px;
}

.model-card {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 16px;
  cursor: pointer;
  transition: all 0.2s ease;
  backdrop-filter: blur(8px);
  display: flex;
  flex-direction: column;
  gap: 10px;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(99, 102, 241, 0.4);
    box-shadow: 0 0 20px rgba(99, 102, 241, 0.15);
    transform: translateY(-2px);

    .card-actions {
      opacity: 1;
    }
  }

  .card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;

    .card-provider {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.5);
      min-width: 0;
    }

    .card-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      opacity: 0;
      transition: opacity 0.2s ease;
      flex-shrink: 0;
    }

    .status-badge {
      font-size: 11px;
    }
  }

  .card-name {
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.9);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-desc {
    font-size: 11px;
    line-height: 1.5;
    color: rgba(255, 255, 255, 0.38);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .card-meta {
    display: flex;
    flex-direction: column;
    gap: 4px;

    .meta-item {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.45);

      .el-icon {
        font-size: 13px;
      }
    }
  }

  .card-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.04);

    .context-tag {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      color: rgba(255, 255, 255, 0.4);
    }

    .card-badges {
      display: flex;
      gap: 4px;
    }
  }
}

// ===== 表格卡片 =====
.table-card {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
}

// 批量操作栏
.batch-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  margin-bottom: 12px;
  background: rgba(99, 102, 241, 0.08);
  border: 1px solid rgba(99, 102, 241, 0.2);
  border-radius: 8px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.7);
}

// 表单两栏布局
.form-two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
}

.form-col {
  display: flex;
  flex-direction: column;
  gap: 4px;

  .form-col-title {
    font-size: 13px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.6);
    padding-bottom: 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    margin-bottom: 4px;
  }
}

// 图像计费区块
.image-pricing-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  margin-bottom: 12px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);

  .model-col-title {
    font-size: 13px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.6);
    padding-bottom: 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    margin-bottom: 8px;
  }
}

// 货币切换
.currency-switch {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.6);
}

// 空模型提示
.empty-models-hint {
  text-align: center;
  padding: 24px;
  color: rgba(255, 255, 255, 0.4);
  font-size: 13px;
}

// 模型配置列表
.model-configs {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 400px;
  overflow-y: auto;
  padding-right: 8px;
}

.model-config-item {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 8px;
  padding: 12px;
}

.model-config-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.model-config-name {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.85);
}

.model-config-fields {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

// k 单位输入
.k-input {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  
  .el-input-number {
    flex: 1;
  }
  
  .k-unit {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.5);
    min-width: 20px;
  }
}

// 加载更多
.load-more {
  grid-column: 1 / -1;
  text-align: center;
  padding: 16px;
}

.price-text {
  font-variant-numeric: tabular-nums;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.75);
}

// ===== 表格横向滚动容器（列多时保持每列宽度，容器内左右滚动） =====
.table-scroll {
  overflow-x: auto;
  padding-bottom: 4px;
}

// 模型名称单元格：名称 + 描述两行
.model-name-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.model-name-text {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.85);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.model-desc-text {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.35);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

// ===== 表格深色主题 =====
:deep(.el-table) {
  background: transparent;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.04);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.65);
  font-size: 13px;

  .el-table__header th {
    font-weight: 500;
    font-size: 12px;
    padding: 8px 0;
  }

  .el-table__body td {
    padding: 6px 0;
  }
}

// ===== 分页 =====
.pagination-box {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}

// ===== 深色选择器 =====
:deep(.el-select),
:deep(.el-input) {
  --el-text-color-placeholder: rgba(255, 255, 255, 0.45);
  --el-select-placeholder-color: rgba(255, 255, 255, 0.45);
  --el-input-placeholder-color: rgba(255, 255, 255, 0.45);
}

.dark-select {
  :deep(.el-select__wrapper) {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
  }
  :deep(.el-select__placeholder),
  :deep(.el-select__selected-item span) {
    color: rgba(255, 255, 255, 0.85) !important;
  }
  :deep(.el-select__caret) {
    color: rgba(255, 255, 255, 0.55);
  }
  :deep(.el-select-dropdown) {
    background: #1E1B4B;
    border: 1px solid rgba(255, 255, 255, 0.1);
  }
  :deep(.el-select-dropdown__item) {
    color: rgba(255, 255, 255, 0.85);
    &:hover, &.is-hovering {
      background: rgba(99, 102, 241, 0.2);
    }
    &.is-selected {
      color: #A5B4FC;
      font-weight: 500;
      background: transparent;
    }
  }
}

// ===== 详情弹窗 =====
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
}

.detail-header {
  margin-bottom: 20px;

  .detail-title-row {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .detail-provider-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }

  .detail-provider {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.7);
    font-weight: 500;
  }
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  margin-bottom: 20px;

  .detail-item {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 10px;
    padding: 14px;

    .detail-item-label {
      font-size: 11px;
      color: rgba(255, 255, 255, 0.4);
      margin-bottom: 6px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .detail-item-value {
      font-size: 15px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.9);

      &.price {
        color: #10B981;
      }

      .unit {
        font-size: 11px;
        font-weight: 400;
        color: rgba(255, 255, 255, 0.35);
        margin-left: 2px;
      }
    }
  }
}

.detail-desc {
  .detail-desc-label {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.4);
    margin-bottom: 6px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .detail-desc-text {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.65);
    line-height: 1.6;
  }
}

// ===== 搜索框深色 =====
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

// ===== 移动端适配 =====
@media (max-width: 767px) {
  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .toolbar {
    flex-direction: column;
    align-items: stretch;

    .search-area {
      .search-input {
        max-width: none;
      }
    }

    .toolbar-right {
      justify-content: space-between;
    }
  }

  .main-content {
    flex-direction: column;
  }

  .provider-sidebar {
    width: 100% !important;

    .sidebar-list {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      max-height: none;
    }

    .sidebar-item {
      padding: 6px 10px;
      font-size: 12px;
    }

    .collapse-btn {
      display: none;
    }
  }

  .card-grid {
    grid-template-columns: 1fr;
  }

  .detail-grid {
    grid-template-columns: repeat(2, 1fr);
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
}

// ===== 修改提供商名称 =====
.provider-edit-btn {
  padding: 0 2px;
  height: 18px;
  color: rgba(255, 255, 255, 0.45) !important;
  opacity: 0.6;
  transition: opacity 0.15s ease, color 0.15s ease;

  &:hover {
    color: #A78BFA !important;
    opacity: 1;
  }
}

.sidebar-item:hover .provider-edit-btn,
.sidebar-edit-btn {
  opacity: 0.85;
}

.provider-cell {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.provider-cell-name,
.provider-label-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-provider .provider-label-text {
  min-width: 0;
}

.rename-provider-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rename-provider-url {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.5);

  code {
    flex: 1;
    min-width: 0;
    padding: 4px 8px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.06);
    color: rgba(255, 255, 255, 0.78);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.rename-label {
  flex-shrink: 0;
}

.rename-provider-tip {
  font-size: 12px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.4);
}
</style>
