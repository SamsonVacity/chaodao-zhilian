<!--
  令牌管理
  生成统一 Key
-->
<template>
  <div class="tokens-view">
    <!-- 从短剧工坊「高级设置」跳进来：说明为什么在这里，并给一条回去的路 -->
    <div v-if="grantCtx" class="grant-banner">
      <el-icon><Connection /></el-icon>
      <span class="grant-banner-text">
        <template v-if="grantDoneTokenName">
          已把「{{ grantDoneTokenName }}」授权给短剧工坊。回到工坊会自动探活。
        </template>
        <template v-else>
          正在为「短剧工坊」切换外部 API：创建令牌后在成功弹窗点「授权给短剧工坊并生效」，或对已有令牌点「授权应用」；目标已为你选好。
        </template>
      </span>
      <el-button type="primary" size="small" @click="leaveGrantCtx">返回短剧工坊</el-button>
    </div>

    <!-- 统计卡片 -->
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(99, 102, 241, 0.15);">
          <el-icon :size="22" color="#6366F1"><Key /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ total }}</div>
          <div class="stat-label">令牌总数</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(16, 185, 129, 0.15);">
          <el-icon :size="22" color="#10B981"><CircleCheckFilled /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ activeCount }}</div>
          <div class="stat-label">活跃</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(245, 158, 11, 0.15);">
          <el-icon :size="22" color="#F59E0B"><Timer /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ expiredCount }}</div>
          <div class="stat-label">已过期</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background: rgba(168, 85, 247, 0.15);">
          <el-icon :size="22" color="#A855F7"><Coin /></el-icon>
        </div>
        <div class="stat-info">
          <div class="stat-value">{{ formatQuota(totalUsedQuota) }}</div>
          <div class="stat-label">总额度消耗</div>
        </div>
      </div>
    </div>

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
        <template #empty>
          <el-empty description="暂未创建令牌">
            <el-button type="primary" @click="handleAdd">
              <el-icon><Plus /></el-icon> 创建第一个令牌
            </el-button>
          </el-empty>
        </template>
        <el-table-column prop="name" label="令牌名称" min-width="150" />
        <el-table-column label="关联用户" width="150">
          <template #default="{ row }">
            <div v-if="row.linkedUserId" class="user-cell clickable" @click.stop="goToUser(row.linkedUserId)">
              <el-tag size="small" type="primary" class="user-link-tag">
                <el-icon style="margin-right:2px;"><User /></el-icon>
                {{ getUserName(row.linkedUserId) }}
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
              <code>{{ row.key?.substring(0, 8) }}****</code>
              <el-tooltip :content="row.key" placement="top">
                <el-button type="primary" link size="small">
                  <el-icon><View /></el-icon>
                </el-button>
              </el-tooltip>
              <el-button type="primary" link size="small" @click="handleCopy(row.key)">
                <el-icon><CopyDocument /></el-icon>
              </el-button>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="models" label="模型名称" min-width="140">
          <template #default="{ row }">
            <div class="model-cell clickable" @click.stop="switchTab('models')">
              <!-- 优先显示 modelName，否则回退到首个模型名 -->
              <el-tag v-if="row.modelName" size="small" type="primary" effect="dark">{{ row.modelName }}</el-tag>
              <template v-else-if="getModelList(row).length === 0">
                <el-tag size="small" type="warning">全部模型</el-tag>
              </template>
              <el-tag v-else size="small" type="primary" effect="dark">{{ getModelList(row)[0] }}</el-tag>
              <el-tag v-if="getModelList(row).length > 1" size="small" type="info" style="margin-left:4px">
                +{{ getModelList(row).length - 1 }}
              </el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="路由状态" width="100">
          <template #default="{ row }">
            <el-tooltip :content="getRouteStatusText(getTokenRouteStatus(row)) + ' — 点击跳转到渠道管理'" placement="top">
              <el-tag
                :type="getRouteStatusTag(getTokenRouteStatus(row))"
                size="small"
                effect="dark"
                class="route-status-tag"
                @click.stop="switchTab('channels')"
              >
                {{ getRouteStatusText(getTokenRouteStatus(row)) }}
              </el-tag>
            </el-tooltip>
          </template>
        </el-table-column>
        <el-table-column label="Base URL" min-width="220">
          <template #default>
            <div class="base-url-cell">
              <div class="url-item">
                <span class="url-label">管理</span>
                <code class="base-url-text">{{ baseUrl }}</code>
                <el-button type="primary" link size="small" @click="handleCopy(baseUrl)">
                  <el-icon><CopyDocument /></el-icon>
                </el-button>
              </div>
              <div class="url-item">
                <span class="url-label">OpenAI</span>
                <code class="base-url-text openai-url">{{ openaiBaseUrl }}</code>
                <el-button type="primary" link size="small" @click="handleCopy(openaiBaseUrl)">
                  <el-icon><CopyDocument /></el-icon>
                </el-button>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="额度使用" width="180">
          <template #default="{ row }">
            <div v-if="row.unlimitedQuota" class="quota-unlimited">无限额度</div>
            <div v-else class="quota-progress-cell">
              <el-progress
                :percentage="getQuotaPercent(row)"
                :color="getQuotaColor(row)"
                :stroke-width="6"
                :show-text="false"
                style="flex: 1;"
              />
              <span class="quota-text">{{ formatQuota(row.usedQuota) }} / {{ formatQuota((row.remainQuota || 0) + (row.usedQuota || 0)) }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="expiresAt" label="过期时间" width="160">
          <template #default="{ row }">
            <el-tag v-if="isExpired(row)" size="small" type="danger" effect="plain">已过期</el-tag>
            <span v-else>{{ getExpiryText(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="80">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'danger'">
              {{ row.status === 1 ? '启用' : '禁用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="300" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" link size="small" @click="showDetail(row)">
              <el-icon><View /></el-icon>
              详情
            </el-button>
            <el-button type="warning" link size="small" @click="handleGrant(row)">
              <el-icon><Connection /></el-icon>
              授权应用
            </el-button>
            <el-button type="success" link size="small" @click="handleRecharge(row)">
              <el-icon><Coin /></el-icon>
              充值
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

    <!-- 添加/编辑对话框：两列布局，低频项收进「高级设置」 -->
    <el-dialog
      v-model="dialogVisible"
      :title="dialogType === 'add' ? '创建令牌' : '编辑令牌'"
      width="780px"
      class="token-dialog"
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="formRules"
        label-width="96px"
        class="token-form"
      >
        <div class="form-grid">
          <el-form-item label="令牌名称" prop="name">
            <el-input v-model="formData.name" placeholder="如：短剧工坊" />
            <div class="form-hint">后台展示用的名称，便于识别；不影响 API 调用</div>
          </el-form-item>
          <el-form-item label="状态">
            <el-switch
              v-model="formData.status"
              :active-value="1"
              :inactive-value="0"
              active-text="启用"
              inactive-text="禁用"
            />
            <div class="form-hint">禁用后该令牌立即无法调用 API</div>
          </el-form-item>

          <el-form-item label="模型名称" prop="modelName">
            <el-input v-model="formData.modelName" placeholder="如：cdzl-v1">
              <template #prepend>model=</template>
            </el-input>
            <div class="form-hint">
              客户端调用时填在 <code>model</code> 字段里的对外名称（虚拟模型名），不是上游真实模型名；网关按它匹配本令牌，再路由到「可用模型」里的真实模型
            </div>
            <el-alert
              v-if="modelNameWarning"
              :title="modelNameWarning"
              type="warning"
              :closable="false"
              show-icon
              class="inline-alert"
            />
          </el-form-item>
          <el-form-item label="关联用户">
            <el-select
              v-model="formData.userId"
              filterable
              clearable
              placeholder="可选"
              :loading="usersLoading"
              style="width: 100%"
            >
              <el-option
                v-for="user in usersList"
                :key="user.id"
                :label="`${user.username} (${user.role})`"
                :value="user.id"
              />
            </el-select>
            <div class="form-hint">可选。关联后，该用户可在自己的令牌页查看并使用它</div>
          </el-form-item>

          <el-form-item label="可用模型" class="span-2">
            <div class="model-selector">
              <el-select
                v-model="selectedChannelName"
                clearable
                placeholder="按渠道预选"
                class="channel-type-select"
                @change="handleChannelPreselect"
              >
                <el-option
                  v-for="name in channelNames"
                  :key="name"
                  :label="name"
                  :value="name"
                />
              </el-select>
              <el-select
                v-model="formData.models"
                multiple
                filterable
                allow-create
                default-first-option
                placeholder="留空 = 全部模型"
                class="model-select"
              >
                <el-option-group
                  v-for="group in filteredGroups"
                  :key="group.channelName"
                  :label="`${group.channelName} (${channelTypeNames[group.channelType] || group.channelType})`"
                >
                  <el-option
                    v-for="model in group.models"
                    :key="model"
                    :label="model"
                    :value="model"
                  />
                </el-option-group>
              </el-select>
            </div>
            <div class="form-hint">留空 = 可调用全部模型；选择后只允许调用所选模型，左侧可按渠道快捷预选</div>
            <div v-if="formData.models.length > 0" class="model-coverage-hint">
              <span :class="uncoveredModels.length === 0 ? 'coverage-ok' : 'coverage-warn'">
                {{ uncoveredModels.length === 0 ? `✓ ${formData.models.length} 个模型均有活跃渠道` : `${uncoveredModels.length} 个缺少活跃渠道: ${uncoveredModels.join(', ')}` }}
              </span>
            </div>
          </el-form-item>

          <el-form-item label="额度">
            <el-input-number
              v-model="formData.quota"
              :min="-1"
              :max="1000000"
              :step="1000"
              style="width: 100%"
            />
            <div class="form-hint">-1 = 无限额度；正数为可消耗的额度总量，用完即停</div>
          </el-form-item>
          <el-form-item label="过期时间">
            <el-date-picker
              v-model="formData.expiresAt"
              type="datetime"
              placeholder="留空 = 永不过期"
              format="YYYY-MM-DD HH:mm:ss"
              value-format="YYYY-MM-DD HH:mm:ss"
              style="width: 100%"
            />
            <div class="form-hint">到期后自动失效；留空 = 永不过期</div>
          </el-form-item>
        </div>

        <div class="token-advanced">
          <div class="adv-header">
            <span class="adv-title">高级设置</span>
            <span class="adv-sub">速率限制 · 路由策略 · IP 白名单</span>
          </div>
          <div class="form-grid">
            <el-form-item label="限速 RPM">
              <el-input-number
                v-model="formData.rpmLimit"
                :min="0"
                :max="10000"
                :step="100"
                style="width: 100%"
              />
              <div class="form-hint">每分钟最多请求次数，0 = 不限</div>
            </el-form-item>
            <el-form-item label="限速 TPM">
              <el-input-number
                v-model="formData.tpmLimit"
                :min="0"
                :max="10000000"
                :step="10000"
                style="width: 100%"
              />
              <div class="form-hint">每分钟最多消耗的 Token 数，0 = 不限</div>
            </el-form-item>
            <el-form-item label="路由策略" class="span-2">
              <el-select v-model="formData.routingStrategy" style="width: 100%">
                <el-option label="智能 Auto（推荐）" value="auto">
                  <span class="strategy-option">
                    <span class="strategy-name is-primary">智能 Auto</span>
                    <el-tag size="small" type="success" effect="plain" class="strategy-tag">推荐</el-tag>
                  </span>
                </el-option>
                <el-option label="加权随机" value="weighted-random">
                  <span class="strategy-option">
                    <span class="strategy-name">加权随机</span>
                    <el-tag size="small" type="info" effect="plain" class="strategy-tag">旧版</el-tag>
                  </span>
                </el-option>
                <el-option label="最低延迟" value="latency-based" />
                <el-option label="最少并发" value="least-busy" />
                <el-option label="最低成本" value="cost-based" />
              </el-select>
              <div class="form-hint">Auto（推荐）综合延迟、成本、并发从候选渠道中自动选择，其余策略用于固定偏好或降级</div>
            </el-form-item>
            <el-form-item label="IP 白名单" class="span-2">
              <el-input v-model="formData.subnet" placeholder="留空 = 不限制，如 192.168.1.0/24" />
              <div class="form-hint">留空 = 不限制；支持单个 IP 或 IPv4 网段，多个用英文逗号分隔</div>
            </el-form-item>
          </div>
        </div>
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
        <el-descriptions :column="2" border>
          <el-descriptions-item label="令牌 ID">{{ currentToken.id }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="currentToken.status === 1 ? 'success' : 'danger'" size="small">
              {{ currentToken.status === 1 ? '启用' : '禁用' }}
            </el-tag>
          </el-descriptions-item>
          <el-descriptions-item label="令牌 Key">
            <div class="key-cell">
              <code>{{ currentToken.key }}</code>
              <el-button type="primary" link size="small" @click="handleCopy(currentToken.key)">
                <el-icon><CopyDocument /></el-icon>
              </el-button>
            </div>
          </el-descriptions-item>
          <el-descriptions-item label="关联用户">
            {{ currentToken.linkedUserId ? getUserName(String(currentToken.linkedUserId)) : '未关联' }}
          </el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ formatTime(currentToken.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="过期时间">
            {{ currentToken.expiredTime === -1 ? '永不过期' : formatTime(new Date(currentToken.expiredTime * 1000)) }}
          </el-descriptions-item>
          <el-descriptions-item label="最后使用">
            {{ currentToken.lastUsedAt ? formatTime(currentToken.lastUsedAt) : '从未使用' }}
          </el-descriptions-item>
          <el-descriptions-item label="IP 白名单">
            {{ currentToken.subnet || '不限制' }}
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
                <el-progress
                  v-if="currentToken.dailyQuota > 0"
                  :percentage="Math.min(100, Math.round((currentToken.dailyUsed / currentToken.dailyQuota) * 100))"
                  :color="currentToken.dailyUsed / currentToken.dailyQuota > 0.9 ? '#EF4444' : '#10B981'"
                  :stroke-width="4"
                  :show-text="false"
                  style="margin-top: 8px;"
                />
              </div>
            </el-col>
            <el-col :span="12">
              <div class="quota-card">
                <div class="quota-label">本月用量</div>
                <div class="quota-value">{{ formatQuota(currentToken.monthlyUsed) }} / {{ currentToken.monthlyQuota > 0 ? formatQuota(currentToken.monthlyQuota) : '无限' }}</div>
                <el-progress
                  v-if="currentToken.monthlyQuota > 0"
                  :percentage="Math.min(100, Math.round((currentToken.monthlyUsed / currentToken.monthlyQuota) * 100))"
                  :color="currentToken.monthlyUsed / currentToken.monthlyQuota > 0.9 ? '#EF4444' : '#10B981'"
                  :stroke-width="4"
                  :show-text="false"
                  style="margin-top: 8px;"
                />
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
          <el-descriptions-item label="模型名称">
            <el-tag v-if="currentToken.modelName" size="small" type="primary" effect="dark">{{ currentToken.modelName }}</el-tag>
            <span v-else>未设置</span>
          </el-descriptions-item>
          <el-descriptions-item label="内部模型">
            <div v-if="currentToken.models" class="model-tags">
              <el-tag v-for="model in (Array.isArray(currentToken.models) ? currentToken.models : currentToken.models.split(','))" :key="model" size="small" class="model-tag">
                {{ model.trim() }}
              </el-tag>
            </div>
            <span v-else>全部模型</span>
          </el-descriptions-item>
          <el-descriptions-item label="IP 白名单">
            {{ currentToken.subnet || '不限制' }}
          </el-descriptions-item>
          <el-descriptions-item label="路由策略">
            <el-tag size="small">{{ currentToken.routingStrategy || 'auto' }}</el-tag>
          </el-descriptions-item>
        </el-descriptions>
        </div>
      </div>
    </el-dialog>

    <!-- 创建成功弹窗 - 展示 Key 和 Base URL -->
    <el-dialog
      v-model="createdDialogVisible"
      title="令牌创建成功"
      width="560px"
      :close-on-click-modal="false"
    >
      <div class="created-content">
        <div class="created-icon">
          <el-icon :size="48" color="#10B981"><CircleCheckFilled /></el-icon>
        </div>
        <p class="created-tip">请妥善保管以下信息，关闭后将无法再次查看完整 Key</p>
        
        <div class="created-info-item">
          <label>管理路径 Base URL</label>
          <div class="created-info-box">
            <code>{{ baseUrl }}</code>
            <el-button type="primary" link size="small" @click="handleCopy(baseUrl)">
              <el-icon><CopyDocument /></el-icon>
            </el-button>
          </div>
          <div class="created-url-hint">用于超导智联内部管理 API</div>
        </div>

        <div class="created-info-item">
          <label>OpenAI 兼容 Base URL</label>
          <div class="created-info-box">
            <code>{{ openaiBaseUrl }}</code>
            <el-button type="primary" link size="small" @click="handleCopy(openaiBaseUrl)">
              <el-icon><CopyDocument /></el-icon>
            </el-button>
          </div>
          <div class="created-url-hint">用于 OpenClaw 等兼容客户端的 API 调用</div>
        </div>
        
        <div class="created-info-item">
          <label>API Key</label>
          <div class="created-key-box">
            <code class="created-key">{{ createdTokenKey }}</code>
            <el-button type="primary" link size="small" @click="handleCopy(createdTokenKey)">
              <el-icon><CopyDocument /></el-icon>
            </el-button>
          </div>
        </div>
        
        <div class="created-info-item">
          <label>模型名称</label>
          <div class="created-info-box">
            <code>{{ createdTokenModelName || '(未设置)' }}</code>
            <el-button type="primary" link size="small" @click="handleCopy(createdTokenModelName)">
              <el-icon><CopyDocument /></el-icon>
            </el-button>
          </div>
          <div v-if="createdTokenModels.length > 0" class="created-model-detail">
            内部映射: {{ createdTokenModels.join(', ') }}
          </div>
        </div>

        <el-alert
          v-if="grantCtx && createdTokenModels.length === 0"
          title="未选择「可用模型」：网关无法把该模型名映射到真实模型，授权前请先编辑令牌补充可用模型"
          type="warning"
          :closable="false"
          show-icon
          style="margin-bottom: 12px;"
        />
        
        <el-alert
          title="使用说明"
          type="info"
          :closable="false"
          show-icon
          class="created-hint"
        >
          <template #default>
            <div>在支持 OpenAI API 的客户端中，设置：</div>
            <div><strong>Base URL:</strong> {{ openaiBaseUrl }} (OpenAI兼容路径)</div>
            <div><strong>管理路径:</strong> {{ baseUrl }} (超导智联内部)</div>
            <div><strong>API Key:</strong> {{ createdTokenKey }}</div>
            <div v-if="createdTokenModelName">
              <strong>模型名称:</strong> {{ createdTokenModelName }}
            </div>
            <div v-if="createdTokenModels.length > 0" style="font-size:12px;color:#9CA3AF;">
              该模型由 {{ createdTokenModels.length }} 个真实模型组成，按策略自动路由
            </div>
          </template>
        </el-alert>
      </div>
      <template #footer>
        <el-button @click="handleCopyFullInfo" type="warning" plain>
          <el-icon><CopyDocument /></el-icon> 一键复制完整信息
        </el-button>
        <el-button @click="handleTestCreatedToken" :loading="testingCreated" type="success" plain>
          <el-icon><Connection /></el-icon> 测试连通性
        </el-button>
        <el-button
          v-if="grantCtx && createdTokenRow"
          type="primary"
          :loading="granting"
          @click="handleGrantCreated"
        >
          授权给{{ grantCtxLabel }}并生效
        </el-button>
        <el-button @click="createdDialogVisible = false">我已保存，关闭</el-button>
      </template>
    </el-dialog>

    <!-- 充值对话框 -->
    <el-dialog
      v-model="rechargeVisible"
      title="令牌充值"
      width="480px"
    >
      <div v-if="rechargeToken" class="recharge-content">
        <div class="recharge-info">
          <div class="recharge-info-item">
            <span class="recharge-label">令牌名称</span>
            <span class="recharge-name">{{ rechargeToken.name }}</span>
          </div>
          <div class="recharge-info-item">
            <span class="recharge-label">当前额度</span>
            <span class="recharge-value">{{ rechargeToken.unlimitedQuota ? '无限' : formatQuota(rechargeToken.remainQuota) }}</span>
          </div>
          <div class="recharge-info-item">
            <span class="recharge-label">已使用</span>
            <span class="recharge-value used">{{ formatQuota(rechargeToken.usedQuota) }}</span>
          </div>
        </div>

        <el-form :model="rechargeForm" label-width="100px" style="margin-top: 20px;">
          <el-form-item label="充值金额" required>
            <el-input-number
              v-model="rechargeForm.amount"
              :min="1"
              :max="10000000"
              :step="1000"
              style="width: 200px;"
            />
            <span class="form-hint-inline">额度单位</span>
          </el-form-item>
          <el-form-item label="备注">
            <el-input v-model="rechargeForm.remark" placeholder="可选" />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="rechargeVisible = false">取消</el-button>
        <el-button type="primary" @click="handleRechargeSubmit" :loading="recharging">
          确认充值
        </el-button>
      </template>
    </el-dialog>

    <!-- 授权给应用服务：创建令牌后一键下发，不用再去各服务里手动配 -->
    <el-dialog
      v-model="grantVisible"
      title="授权应用服务使用"
      width="560px"
    >
      <div v-if="grantToken" class="grant-content">
        <el-alert type="info" :closable="false" show-icon style="margin-bottom: 16px;">
          <template #title>
            将令牌「{{ grantToken.name }}」授权给指定应用，系统会自动写入配置并使其生效，无需再到该服务里手动配置。
          </template>
        </el-alert>

        <el-form :model="grantForm" label-width="100px">
          <el-form-item label="目标应用" required>
            <el-select
              v-model="grantForm.target"
              placeholder="选择要授权的应用服务"
              style="width: 100%;"
              :loading="targetsLoading"
              @change="handleTargetChange"
            >
              <el-option
                v-for="t in grantTargets"
                :key="t.key"
                :label="t.label"
                :value="t.key"
              >
                <div class="target-option">
                  <span class="target-option-label">{{ t.label }}</span>
                  <el-tag v-if="t.authorized" size="small" type="success" effect="plain">已授权</el-tag>
                  <span class="target-option-desc">{{ t.desc }}</span>
                </div>
              </el-option>
            </el-select>
          </el-form-item>

          <el-form-item v-if="currentTarget" label="说明">
            <div class="target-detail">
              <div class="target-detail-row">
                <span class="target-detail-key">接入方式</span>
                <span class="target-detail-val">
                  {{ currentTarget.mode === 'api' ? '运行时配置（秒级生效，不重启）' : '配置文件 + 重启服务' }}
                </span>
              </div>
              <div class="target-detail-row">
                <span class="target-detail-key">写入字段</span>
                <span class="target-detail-val">
                  <el-tag v-for="f in currentTarget.fields" :key="f" size="small" effect="plain" style="margin-right: 4px;">
                    {{ f }}
                  </el-tag>
                </span>
              </div>
              <div v-if="currentTarget.authorized" class="target-detail-row">
                <span class="target-detail-key">当前状态</span>
                <span class="target-detail-val authorized">
                  已授权 · {{ currentTarget.model }} · {{ currentTarget.applied_at }}
                </span>
              </div>
            </div>
          </el-form-item>

          <el-form-item label="模型名称">
            <el-input v-model="grantForm.model" placeholder="留空则使用令牌的对外模型名" />
            <div class="form-hint-inline">
              目标应用调用网关时使用的 model 参数
            </div>
          </el-form-item>

          <el-form-item label="接入地址">
            <el-input v-model="grantForm.base_url" placeholder="留空则使用默认网关地址" />
            <div class="form-hint-inline">
              应用侧的 API Base URL，会写入目标配置
            </div>
          </el-form-item>

          <!-- 短剧工坊按阶段各用各的输出上限（剧本 8192，其余 4096），
               这里填的全局值对它不起作用，所以不展示输入框，只说明原因 -->
          <el-form-item v-if="currentTarget && currentTarget.key === 'drama-workshop'" label="输出上限">
            <div class="form-hint-inline form-hint-block">
              短剧工坊的每个阶段有各自的输出上限（剧本 8192，其余 4096），不需要在这里设置。
            </div>
          </el-form-item>
          <el-form-item v-else label="输出上限">
            <el-input-number v-model="grantForm.max_tokens" :min="256" :max="32768" :step="512" style="width: 200px;" />
            <span class="form-hint-inline">tokens，防止外部 API 无限生成</span>
          </el-form-item>
        </el-form>

        <!-- 该令牌已授权的应用 -->
        <div v-if="tokenGrants.length" class="granted-list">
          <div class="granted-list-title">本令牌已授权</div>
          <div v-for="g in tokenGrants" :key="g.id" class="granted-item">
            <div class="granted-item-main">
              <span class="granted-item-name">{{ g.targetLabel || g.targetKey }}</span>
              <el-tag
                size="small"
                :type="g.status === 'active' ? 'success' : g.status === 'failed' ? 'danger' : 'info'"
                effect="plain"
              >
                {{ g.status === 'active' ? '生效中' : g.status === 'failed' ? '下发失败' : '已撤销' }}
              </el-tag>
              <span class="granted-item-meta">{{ g.model }} · {{ formatTime(g.appliedAt || g.createdAt) }}</span>
            </div>
            <el-button
              v-if="g.status === 'active'"
              type="danger"
              link
              size="small"
              @click="handleRevokeGrant(g)"
            >
              撤销
            </el-button>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="grantVisible = false">取消</el-button>
        <!-- 目标清单加载完之前不许提交：这时表单里还没有目标，点了只会提示「请选择要授权的应用」 -->
        <el-button type="primary" @click="handleGrantSubmit" :loading="granting" :disabled="targetsLoading">
          授权并生效
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, inject } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { Plus, Search, Edit, Delete, CopyDocument, User, Refresh, View, Key, CircleCheckFilled, Timer, Coin, Connection, Check, CloseBold } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import request from '@/api/request'
import { handleApiError } from '@/utils/api-error'
import { logAudit } from '@/utils/audit-log'
import { formatQuota, formatTime } from '@/utils/format'

const router = useRouter()
const route = useRoute()
const switchTab = inject<(tabName: string) => void>('modelsSwitchTab', () => {})

/** 令牌数据类型 */
interface Token {
  id: number
  name: string
  key: string
  linkedUserId?: string
  linkedUserRole?: string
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
  routingStrategy?: string
  expiredTime: number
  lastUsedAt?: string | Date
  models?: string | string[]
  modelName?: string
  subnet?: string
  expiresAt?: string
  createdAt: string
  updatedAt: string
}

/** 用户数据类型 */
interface UserOption {
  id: string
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
    const res = await request.get('/admin/users', { params: { limit: 200 } })
    // TransformInterceptor 包装 → service 返回 { data, total, ... } → data 是用户数组
    const data = res?.data?.data
    usersList.value = Array.isArray(data) ? data : []
  } catch (error) {
    handleApiError(error, '获取用户列表失败')
  } finally {
    usersLoading.value = false
  }
}

// 用户名映射
const getUserName = (userId: string) => {
  const user = usersList.value.find((u: any) => u.id === userId)
  return user ? (user.nickname || user.username) : `用户 #${userId}`
}

// 跳转用户详情
const goToUser = (userId: string) => {
  router.push({ name: 'AdminUserDetail', params: { id: userId } })
}

// 按渠道分组的模型数据
interface ChannelGroup {
  channelName: string
  channelType: string
  models: string[]
}
const channelGroups = ref<ChannelGroup[]>([])
const allModels = ref<string[]>([])

// 渠道类型名称映射
const channelTypeNames: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  deepseek: 'DeepSeek',
  gemini: 'Gemini',
  zhipu: '智谱',
  qwen: '通义千问',
  moonshot: '月之暗面',
  doubao: '豆包',
  spark: '讯飞星火',
  minimax: 'MiniMax',
  yi: '零一万物',
  baichuan: '百川',
  together: 'Together',
  groq: 'Groq',
  ollama: 'Ollama',
  oneapi: 'OneAPI',
  closeai: 'CloseAI',
  newapi: 'NewAPI',
  other: '其他',
}

// 路由就绪状态判断：令牌能否真正代理请求
const getTokenRouteStatus = (row: Token): 'ready' | 'no-channel' | 'no-model' | 'disabled' => {
  if (row.status !== 1) return 'disabled'
  const tokenModels = getModelList(row)
  // 如果令牌没有限制模型（全部模型），检查是否有任何活跃渠道
  if (tokenModels.length === 0) {
    const hasActive = channelGroups.value.some(g => g.models.length > 0)
    return hasActive ? 'ready' : 'no-channel'
  }
  // 检查令牌的每个模型是否在某个活跃渠道中存在
  const allChannelModels = new Set(channelGroups.value.flatMap(g => g.models))
  const coveredModels = tokenModels.filter(m => allChannelModels.has(m))
  if (coveredModels.length === 0) return 'no-channel'
  if (coveredModels.length < tokenModels.length) return 'no-model'
  return 'ready'
}

// 路由就绪状态文案
const getRouteStatusText = (status: string) => {
  const map: Record<string, string> = {
    ready: '路由就绪',
    'no-channel': '缺渠道',
    'no-model': '部分缺渠道',
    disabled: '已禁用',
  }
  return map[status] || status
}

// 路由就绪状态标签类型
const getRouteStatusTag = (status: string) => {
  const map: Record<string, string> = {
    ready: 'success',
    'no-channel': 'danger',
    'no-model': 'warning',
    disabled: 'info',
  }
  return map[status] || 'info'
}

const fetchAvailableModels = async () => {
  try {
    const res = await request.get('/models/channels', { params: { pageSize: 1000 } })
    // API 返回 { data: [...] }，经过 request.ts 拦截器 return response.data 后，res 就是 { data: [...] }
    const list = res?.data || []
    const groups: ChannelGroup[] = []
    const modelSet = new Set<string>()
    
    for (const ch of list) {
      if (ch.status !== 1) continue
      const models = typeof ch.models === 'string' ? JSON.parse(ch.models || '[]') : (ch.models || [])
      const validModels = models.filter((m: string) => m)
      if (validModels.length === 0) continue
      
      groups.push({
        channelName: ch.name,
        channelType: ch.type || 'other',
        models: validModels,
      })
      validModels.forEach((m: string) => modelSet.add(m))
    }
    
    channelGroups.value = groups
    allModels.value = Array.from(modelSet)
  } catch (error) {
    handleApiError(error, '获取模型列表失败')
  }
}

// 渠道名称筛选
const selectedChannelName = ref('')
const filteredGroups = computed(() => {
  if (!selectedChannelName.value) return channelGroups.value
  return channelGroups.value.filter(g => g.channelName === selectedChannelName.value)
})

// 所有已添加的渠道名称
const channelNames = computed(() => {
  const names = new Set(channelGroups.value.map(g => g.channelName))
  return Array.from(names)
})

// 选择渠道时自动预选该渠道的模型
const handleChannelPreselect = (channelName: string) => {
  if (!channelName) return // 清空时不自动填充
  const group = channelGroups.value.find(g => g.channelName === channelName)
  if (group && group.models.length > 0) {
    // 合并已有模型 + 渠道模型（避免重复）
    const existing = new Set(formData.models)
    const newModels = group.models.filter(m => !existing.has(m))
    formData.models = [...formData.models, ...newModels]
  }
}

// 模型覆盖状态：哪些已选模型缺少活跃渠道
const uncoveredModels = computed(() => {
  if (formData.models.length === 0) return []
  const allChannelModels = new Set(channelGroups.value.flatMap(g => g.models))
  return formData.models.filter(m => !allChannelModels.has(m))
})

const getModelDisplay = (model: string) => model

// 将 models (字符串或数组) 统一转为数组
const getModelList = (row: Token): string[] => {
  if (!row.models) return []
  if (Array.isArray(row.models)) return row.models
  return row.models.split(',').map(m => m.trim()).filter(Boolean)
}

// 列表数据
const tokens = ref<Token[]>([])
const loading = ref(false)
const searchQuery = ref('')
const currentPage = ref(1)
const pageSize = ref(20)
const total = ref(0)

// 统计
const activeCount = computed(() => tokens.value.filter(t => t.status === 1).length)
const expiredCount = computed(() => tokens.value.filter(t => isExpired(t)).length)
const totalUsedQuota = computed(() => tokens.value.reduce((sum, t) => sum + (t.usedQuota || 0), 0))

// 判断是否过期
const isExpired = (row: Token) => {
  if (!row.expiredTime || row.expiredTime <= 0) return false
  return row.expiredTime * 1000 < Date.now()
}

// 过期时间文本
const getExpiryText = (row: Token) => {
  if (!row.expiredTime || row.expiredTime <= 0) return '永不过期'
  return formatTime(new Date(row.expiredTime * 1000))
}

// 额度进度条百分比
const getQuotaPercent = (row: Token) => {
  if (row.unlimitedQuota) return 0
  const total = (row.remainQuota || 0) + (row.usedQuota || 0)
  if (total <= 0) return 0
  return Math.min(100, Math.round(((row.usedQuota || 0) / total) * 100))
}

// 额度进度条颜色
const getQuotaColor = (row: Token) => {
  const pct = getQuotaPercent(row)
  if (pct > 95) return '#EF4444'
  if (pct > 80) return '#F59E0B'
  return '#10B981'
}

// 对话框
const dialogVisible = ref(false)
const dialogType = ref<'add' | 'edit'>('add')
const formRef = ref<FormInstance>()
const submitting = ref(false)
const originalStatus = ref(1) // 编辑前原始状态，用于级联警告判断

// 创建成功弹窗
const createdDialogVisible = ref(false)
const createdTokenRow = ref<Token | null>(null)
const createdTokenKey = ref('')
const createdTokenModels = ref<string[]>([])
const createdTokenModelName = ref('')
const testingCreated = ref(false)

// 测试刚创建的令牌连通性
const handleTestCreatedToken = async () => {
  if (!createdTokenKey.value) return
  testingCreated.value = true
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 180000)
  try {
    // 必须用裸 fetch 打同源 /v1：
    // ① /v1 是网关的 OpenAI 兼容入口，不走 /api/v1 前缀（request 实例 baseURL 是 /api/v1，拼出来会变 /api/v1/v1/...）
    // ② request 拦截器会覆盖 Authorization 为管理员登录态，导致测的不是新令牌
    const resp = await fetch('/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${createdTokenKey.value}`,
      },
      body: JSON.stringify({
        model: createdTokenModelName.value || 'cdzl-v1',
        messages: [{ role: 'user', content: 'Hello, test connectivity' }],
        max_tokens: 10,
      }),
      signal: controller.signal,
    })
    const text = await resp.text()
    let data: any = null
    try { data = JSON.parse(text) } catch { /* 非 JSON 响应 */ }
    if (!resp.ok) {
      const msg = data?.error?.message || data?.message || `HTTP ${resp.status}`
      throw new Error(msg)
    }
    if (data?.choices || data?.id) {
      ElMessage.success('连通性测试成功！令牌可以正常代理请求')
    } else {
      ElMessage.warning('收到响应，但格式非标准，请检查渠道配置')
    }
  } catch (error: any) {
    const msg = error?.name === 'AbortError' ? '请求超时（180 秒）' : (error?.message || '连通性测试失败')
    ElMessage.error(`测试失败：${msg}。请检查渠道是否正常配置`)
  } finally {
    clearTimeout(timer)
    testingCreated.value = false
  }
}

// 一键复制完整创建信息（格式化文本）
const handleCopyFullInfo = () => {
  const lines = [
    '=== 超导智联令牌信息 ===',
    `管理路径 Base URL: ${baseUrl.value}`,
    `OpenAI 兼容 Base URL: ${openaiBaseUrl.value}`,
    `API Key: ${createdTokenKey.value}`,
    `模型名称: ${createdTokenModelName.value || '(未设置)'}`,
  ]
  if (createdTokenModels.value.length > 0) {
    lines.push(`内部映射模型: ${createdTokenModels.value.join(', ')}`)
    lines.push(`路由策略: ${formData.routingStrategy || 'auto'}`)
  }
  lines.push('=== 使用说明 ===')
  lines.push('在 OpenAI 兼容客户端中设置:')
  lines.push(`Base URL: ${openaiBaseUrl.value}`)
  lines.push(`API Key: ${createdTokenKey.value}`)
  if (createdTokenModelName.value) {
    lines.push(`Model: ${createdTokenModelName.value}`)
  }
  handleCopy(lines.join('\n'))
  ElMessage.success('完整信息已复制到剪贴板，可直接粘贴分享')
}

// Base URL（根据当前环境自动判断）
const baseUrl = computed(() => {
  const host = window.location.origin
  return `${host}/api/v1/models`
})

// OpenAI 兼容路径
const openaiBaseUrl = computed(() => {
  const host = window.location.origin
  return `${host}/v1`
})

// 表单数据
const formData = reactive({
  id: null as number | null,
  name: '',
  modelName: 'cdzl-v1',
  userId: null as string | null,
  models: [] as string[],
  quota: -1,
  rpmLimit: 0,
  tpmLimit: 0,
  routingStrategy: 'auto',
  expiresAt: '',
  subnet: '',
  status: 1
})

// 表单验证规则
const formRules: FormRules = {
  name: [
    { required: true, message: '请输入令牌名称', trigger: 'blur' },
    { min: 2, max: 50, message: '名称长度 2-50 字符', trigger: 'blur' }
  ],
  modelName: [
    { required: true, message: '请输入模型名称（API 调用时使用的 model 值）', trigger: 'blur' }
  ]
}

// modelName 重复检测
const modelNameWarning = computed(() => {
  if (!formData.modelName || dialogType.value !== 'add') return ''
  const duplicates = tokens.value.filter(t => t.modelName === formData.modelName && t.id !== formData.id)
  if (duplicates.length > 0) {
    return `已有 ${duplicates.length} 个令牌使用 modelName "${formData.modelName}"：${duplicates.map(d => d.name).join(', ')}。Auto 路由时可能产生混淆。`
  }
  return ''
})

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
    const data = res
    tokens.value = Array.isArray(data) ? data : (data?.data || data?.list || data?.items || [])
    total.value = data?.total ?? tokens.value.length
  } catch (error) {
    handleApiError(error, '获取令牌列表失败')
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
  formData.modelName = ''
  formData.userId = null
  formData.models = []
  formData.quota = -1
  formData.rpmLimit = 0
  formData.tpmLimit = 0
  formData.routingStrategy = 'auto'
  formData.expiresAt = ''
  formData.subnet = ''
  formData.status = 1
  selectedChannelName.value = ''
  dialogVisible.value = true
  // 打开弹窗时刷新渠道模型，避免沿用进入本页时的旧渠道白名单
  void fetchAvailableModels()
}

// 编辑
const handleEdit = (row: any) => {
  dialogType.value = 'edit'
  formData.id = row.id
  formData.name = row.name
  formData.modelName = row.modelName || ''
  formData.userId = row.linkedUserId || row.userId || null
  selectedChannelName.value = ''
  // models 可能是逗号分隔字符串或数组
  const modelsVal = row.models
  if (typeof modelsVal === 'string') {
    formData.models = modelsVal ? modelsVal.split(',').map((m: string) => m.trim()).filter(Boolean) : []
  } else if (Array.isArray(modelsVal)) {
    formData.models = modelsVal
  } else {
    formData.models = []
  }
  // 额度反映射
  formData.quota = row.unlimitedQuota ? -1 : (row.remainQuota || 0)
  formData.rpmLimit = row.rpmLimit || 0
  formData.tpmLimit = row.tpmLimit || 0
  formData.routingStrategy = row.routingStrategy || 'auto'
  // 过期时间反映射：时间戳 → 字符串
  if (row.expiredTime && row.expiredTime > 0) {
    formData.expiresAt = new Date(row.expiredTime * 1000).toISOString().replace('T', ' ').substring(0, 19)
  } else {
    formData.expiresAt = ''
  }
  formData.subnet = row.subnet || ''
  formData.status = row.status
  originalStatus.value = row.status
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
        // 查找选中的用户信息
        const selectedUser = formData.userId ? usersList.value.find((u: any) => u.id === formData.userId) : null
        // 映射前端字段到 CreateTokenDto 格式
        const dto: any = {
          name: formData.name,
          modelName: formData.modelName,
          linkedUserId: selectedUser?.id || undefined,
          linkedUserRole: selectedUser?.role || undefined,
          models: formData.models.length > 0 ? formData.models.join(',') : undefined,
          subnet: formData.subnet || undefined,
          rpmLimit: formData.rpmLimit || 0,
          tpmLimit: formData.tpmLimit || 0,
          routingStrategy: formData.routingStrategy || 'auto',
        }
        // 额度映射：quota 为 -1 表示无限
        if (formData.quota === -1) {
          dto.unlimitedQuota = true
          dto.remainQuota = 0
        } else {
          dto.unlimitedQuota = false
          dto.remainQuota = formData.quota
        }
        // 过期时间：字符串 → 时间戳
        if (formData.expiresAt) {
          dto.expiredTime = Math.floor(new Date(formData.expiresAt).getTime() / 1000)
        }
        const res = await request.post('/models/tokens', dto)
        ElMessage.success('令牌创建成功')
        logAudit({ module: 'tokens', action: 'create', targetName: formData.name })
        dialogVisible.value = false
        // 展示创建的 Key
        const newKey = (res as any)?.key
        if (newKey) {
          createdTokenRow.value = res as any
          createdTokenKey.value = newKey
          createdTokenModels.value = [...formData.models]
          createdTokenModelName.value = formData.modelName
          createdDialogVisible.value = true
        }
        fetchTokens()
      } else {
        // 禁用令牌时级联警告
        if (originalStatus.value === 1 && formData.status === 0) {
          try {
            // 查找关联的用户和路由信息
            let warning = ''
            const tokenModels = formData.models.length > 0 ? formData.models : []
            if (formData.modelName) {
              warning += `\n\n⚠️ 禁用令牌 "${formData.name}" 后：\n• 模型名称 "${formData.modelName}" 的所有请求将无法路由`
            }
            if (tokenModels.length > 0) {
              const allChannelModels = new Set(channelGroups.value.flatMap(g => g.models))
              const coveredModels = tokenModels.filter(m => allChannelModels.has(m))
              if (coveredModels.length > 0) {
                warning += `\n• 涵盖 ${coveredModels.length} 个活跃模型的路由将中断`
              }
            }
            if (formData.userId) {
              warning += `\n• 关联用户 ID ${formData.userId} 将无法使用此令牌调用 API`
            }
            if (warning) {
              await ElMessageBox.confirm(`确定要禁用令牌 "${formData.name}" 吗？${warning}`, '禁用确认', {
                confirmButtonText: '确定禁用',
                cancelButtonText: '取消',
                type: 'warning',
              })
            }
          } catch (e: any) {
            if (e === 'cancel') { submitting.value = false; return }
          }
        }

        // 编辑也做同样映射
        const selectedUser = formData.userId ? usersList.value.find((u: any) => u.id === formData.userId) : null
        const dto: any = {
          name: formData.name,
          modelName: formData.modelName || undefined,
          linkedUserId: selectedUser?.id || null,
          linkedUserRole: selectedUser?.role || null,
          models: formData.models.length > 0 ? formData.models.join(',') : undefined,
          subnet: formData.subnet || undefined,
          rpmLimit: formData.rpmLimit || 0,
          tpmLimit: formData.tpmLimit || 0,
          routingStrategy: formData.routingStrategy || 'auto',
        }
        if (formData.quota === -1) {
          dto.unlimitedQuota = true
          dto.remainQuota = 0
        } else {
          dto.unlimitedQuota = false
          dto.remainQuota = formData.quota
        }
        if (formData.expiresAt) {
          dto.expiredTime = Math.floor(new Date(formData.expiresAt).getTime() / 1000)
        }
        // 状态
        if (formData.status !== undefined) {
          dto.status = formData.status
        }
        await request.put(`/models/tokens/${formData.id}`, dto)
        ElMessage.success('令牌更新成功')
        logAudit({ module: 'tokens', action: 'update', targetName: formData.name, targetId: formData.id || undefined })
        dialogVisible.value = false
        fetchTokens()
      }
    } catch (error) {
      handleApiError(error, '提交失败')
    } finally {
      submitting.value = false
    }
  })
}

// 删除
const handleDelete = async (row: any) => {
  // 检查路由状态提示
  const routeStatus = getTokenRouteStatus(row)
  const routeHint = routeStatus !== 'disabled' && routeStatus !== 'ready'
    ? `\n\n注意：此令牌当前路由状态为「${getRouteStatusText(routeStatus)}」`
    : ''
  try {
    await ElMessageBox.confirm(`确定要删除令牌 "${row.name}" 吗？${routeHint}`, '删除确认', {
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
    await request.delete(`/models/tokens/${row.id}`)
    ElMessage.success('删除成功')
    logAudit({ module: 'tokens', action: 'delete', targetName: row.name, targetId: row.id })
    fetchTokens()
  } catch (error) {
    if (error !== 'cancel') {
      handleApiError(error, '删除失败')
    }
  }
}

// 充值
const rechargeVisible = ref(false)
const rechargeToken = ref<Token | null>(null)
const recharging = ref(false)
const rechargeForm = reactive({
  amount: 10000,
  remark: ''
})

const handleRecharge = (row: Token) => {
  rechargeToken.value = row
  rechargeForm.amount = 10000
  rechargeForm.remark = ''
  rechargeVisible.value = true
}

const handleRechargeSubmit = async () => {
  if (!rechargeToken.value) return
  if (rechargeForm.amount <= 0) {
    ElMessage.warning('请输入有效的充值金额')
    return
  }
  recharging.value = true
  try {
    await request.post(`/models/tokens/${rechargeToken.value.id}/recharge`, {
      amount: rechargeForm.amount,
      remark: rechargeForm.remark || undefined,
    })
    ElMessage.success(`成功为 "${rechargeToken.value.name}" 充值 ${formatQuota(rechargeForm.amount)} 额度`)
    logAudit({ module: 'tokens', action: 'recharge', targetName: rechargeToken.value.name, targetId: rechargeToken.value.id })
    rechargeVisible.value = false
    fetchTokens()
  } catch (error) {
    handleApiError(error, '充值失败')
  } finally {
    recharging.value = false
  }
}

// ── 授权给应用服务 ──

/** 可授权的目标应用 */
interface GrantTarget {
  key: string
  label: string
  mode: string
  desc?: string
  fields: string[]
  authorized: boolean
  applied_at?: string
  model?: string
  base_url?: string
}

/** 某令牌的授权记录 */
interface TokenGrant {
  id: number
  tokenId: number
  tokenName: string
  targetKey: string
  targetLabel: string
  model: string
  baseUrl: string
  status: 'active' | 'revoked' | 'failed'
  message?: string
  createdAt: string
  appliedAt?: string
}

const grantVisible = ref(false)
const grantToken = ref<Token | null>(null)
const granting = ref(false)
const targetsLoading = ref(false)
const grantTargets = ref<GrantTarget[]>([])
const tokenGrants = ref<TokenGrant[]>([])
const grantForm = reactive({
  target: '',
  model: '',
  base_url: '',
  max_tokens: 2048,
})

/** 当前选中的目标 */
const currentTarget = computed(() =>
  grantTargets.value.find(t => t.key === grantForm.target) || null
)

/** 拉取可授权的目标清单 */
const fetchGrantTargets = async () => {
  targetsLoading.value = true
  try {
    const res = await request.get('/models/grants/targets')
    grantTargets.value = (res as any)?.data || []
  } catch (error) {
    handleApiError(error, '获取可授权应用失败')
    grantTargets.value = []
  } finally {
    targetsLoading.value = false
  }
}

/** 拉取某令牌的授权记录 */
const fetchTokenGrants = async (tokenId: number) => {
  try {
    const res = await request.get('/models/grants', { params: { tokenId } })
    tokenGrants.value = (res as any)?.data || []
  } catch (error) {
    handleApiError(error, '获取授权记录失败')
    tokenGrants.value = []
  }
}

/**
 * 打开授权对话框。presetTarget 用于工坊跳转：落地就把目标选好。
 */
const handleGrant = async (row: Token, presetTarget?: string) => {
  grantToken.value = row
  grantForm.target = ''
  grantForm.model = row.modelName || ''
  grantForm.base_url = ''
  grantForm.max_tokens = 2048
  grantVisible.value = true
  await Promise.all([fetchGrantTargets(), fetchTokenGrants(row.id)])
  if (presetTarget && grantTargets.value.some(t => t.key === presetTarget)) {
    grantForm.target = presetTarget
  }
}

/** 切换目标时预填模型名 */
const handleTargetChange = (key: string) => {
  const t = grantTargets.value.find(x => x.key === key)
  if (t?.model && !grantForm.model) {
    grantForm.model = t.model
  }
}

/** 提交授权 */
const handleGrantSubmit = async () => {
  if (!grantToken.value) return
  // 从工坊跳进来时目标可能还在加载：提交这一刻没选上，就用跳转带来的那个
  const ctx = grantCtx.value
  if (!grantForm.target && ctx && grantTargets.value.some(t => t.key === ctx.target)) {
    grantForm.target = ctx.target
  }
  if (!grantForm.target) {
    ElMessage.warning('请选择要授权的应用')
    return
  }
  granting.value = true
  try {
    await request.post(`/models/grants/token/${grantToken.value.id}`, {
      target: grantForm.target,
      model: grantForm.model || undefined,
      base_url: grantForm.base_url || undefined,
      max_tokens: grantForm.max_tokens,
    })
    const grantedTarget = grantForm.target
    ElMessage.success(
      grantCtx.value && grantedTarget === grantCtx.value.target
        ? '授权成功，短剧工坊已生效'
        : '授权成功，目标应用已生效',
    )
    // 从工坊跳进来的：授权完直接收起弹窗，下一步自然是点「返回短剧工坊」
    if (grantCtx.value && grantedTarget === grantCtx.value.target) {
      grantDoneTokenName.value = grantToken.value.name
      grantVisible.value = false
    }
    logAudit({
      module: 'tokens',
      action: 'grant',
      targetName: grantToken.value.name,
      targetId: grantToken.value.id,
    })
    await Promise.all([fetchGrantTargets(), fetchTokenGrants(grantToken.value.id)])
  } catch (error) {
    handleApiError(error, '授权失败')
    await fetchTokenGrants(grantToken.value.id)
  } finally {
    granting.value = false
  }
}

/** 撤销授权 */
const handleRevokeGrant = async (g: TokenGrant) => {
  try {
    await ElMessageBox.confirm(
      `确定撤销「${g.targetLabel || g.targetKey}」对令牌的授权吗？目标应用的配置会被清理。`,
      '撤销授权',
      { type: 'warning', confirmButtonText: '确定撤销', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  try {
    await request.delete(`/models/grants/${g.id}`)
    ElMessage.success('已撤销授权')
    logAudit({ module: 'tokens', action: 'revoke_grant', targetName: g.targetLabel || g.targetKey, targetId: g.id })
    if (grantToken.value) {
      await Promise.all([fetchGrantTargets(), fetchTokenGrants(grantToken.value.id)])
    }
  } catch (error) {
    handleApiError(error, '撤销失败')
  }
}

// ── 工坊跳转上下文 ──
// 地址形如 /admin/models?tab=tokens&grant=drama-workshop&tokenId=12&back=/drama/xxx
// grant：要授权的目标；tokenId：建议使用哪个令牌；back：授权完回去的路。

/** 只认站内的工坊地址，防止把返回链接指到外站 */
const safeBackPath = (raw: unknown): string => {
  const p = typeof raw === 'string' ? raw : ''
  return /^\/drama(\/|$)/.test(p) && !p.startsWith('//') ? p : '/drama'
}

const grantCtx = computed(() => {
  const g = route.query.grant
  if (typeof g !== 'string' || !g) return null
  const tid = parseInt(String(route.query.tokenId || ''), 10)
  return {
    target: g,
    tokenId: Number.isFinite(tid) ? tid : null,
    back: safeBackPath(route.query.back),
  }
})
const grantDoneTokenName = ref('')

const leaveGrantCtx = () => {
  if (grantCtx.value) router.push(grantCtx.value.back)
}

/** 从短剧工坊跳来创建令牌：成功弹窗上直接给「授权给短剧工坊并生效」，
 *  打开授权弹窗并预选目标，省得关掉弹窗再回列表找这一行。 */
const grantCtxLabel = computed(() => {
  const key = grantCtx.value?.target
  if (!key) return ''
  return grantTargets.value.find(t => t.key === key)?.label || '目标应用'
})

const handleGrantCreated = async () => {
  const row = createdTokenRow.value
  const ctx = grantCtx.value
  if (!row || !ctx) return
  createdDialogVisible.value = false
  await handleGrant(row, ctx.target)
}

/** 落地即打开授权弹窗并预选目标；建议的令牌不在当前页时只留提示条，由用户自己点「授权应用」 */
const openGrantFromQuery = async () => {
  const ctx = grantCtx.value
  if (!ctx) return
  await fetchTokens()
  const row = ctx.tokenId === null ? undefined : tokens.value.find(t => t.id === ctx.tokenId)
  if (row) await handleGrant(row, ctx.target)
}

// 初始化
onMounted(() => {
  fetchAvailableModels()
  fetchTokens()
  fetchUsers()
  document.addEventListener('keydown', handleKeydown)
  void openGrantFromQuery()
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

// 供「令牌管理」页签切回时重新取数（保留筛选与分页）
// 可用模型选项来自渠道白名单，渠道改了以后这里也要重新拉，否则会沿用旧模型
const refreshTokens = async () => {
  await Promise.all([fetchTokens(), fetchAvailableModels()])
}
defineExpose({ refresh: refreshTokens })
</script>

<style lang="scss" scoped>
.text-muted {
  color: #909399;
  font-size: 13px;
}

.tokens-view {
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
  gap: 6px;

  code {
    background: rgba(255, 255, 255, 0.06);
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.75);
    font-family: 'SF Mono', Monaco, monospace;
  }

  .base-url-text {
    max-width: 260px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

// 模型单元格（可点击跳转）
.model-cell.clickable {
  cursor: pointer;
  transition: all 0.15s;

  &:hover {
    .el-tag {
      transform: scale(1.05);
    }
  }
}

// 路由状态徽标（可点击跳转到渠道Tab）
.route-status-tag {
  cursor: pointer;
  transition: all 0.15s;

  &:hover {
    transform: scale(1.1);
  }
}

// Base URL 双路径单元格
.base-url-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;

  .url-item {
    display: flex;
    align-items: center;
    gap: 6px;

    .url-label {
      font-size: 11px;
      color: rgba(255, 255, 255, 0.4);
      min-width: 42px;
    }

    code {
      background: rgba(255, 255, 255, 0.06);
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 11px;
      color: rgba(255, 255, 255, 0.65);
      font-family: 'SF Mono', Monaco, monospace;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 200px;
    }

    .openai-url {
      color: #A5B4FC;
      border: 1px solid rgba(99, 102, 241, 0.2);
    }
  }
}

// 额度进度条
.quota-unlimited {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.45);
}

.quota-progress-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;

  .quota-text {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.5);
    font-variant-numeric: tabular-nums;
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

// 详情部分
.detail-section {
  margin-top: 20px;

  h4 {
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
    margin-bottom: 12px;
  }
}

.quota-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 8px;
  padding: 12px;
  text-align: center;

  .quota-label {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.45);
    margin-bottom: 4px;
  }

  .quota-value {
    font-size: 18px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);

    &.used { color: #F59E0B; }
    &.remain { color: #10B981; }
  }
}

.model-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

// 创建成功弹窗
.created-content {
  padding: 16px 0;
}

.created-icon {
  text-align: center;
  margin-bottom: 16px;
}

.created-tip {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.6);
  margin-bottom: 20px;
  text-align: center;
}

.created-info-item {
  margin-bottom: 16px;

  label {
    display: block;
    font-size: 13px;
    font-weight: 500;
    color: rgba(255, 255, 255, 0.7);
    margin-bottom: 8px;
  }
}

.created-info-box,
.created-key-box {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;

  code {
    flex: 1;
    font-size: 13px;
    font-family: 'SF Mono', Monaco, monospace;
    color: #A5B4FC;
    word-break: break-all;
  }
}

.created-key {
  font-size: 13px;
  font-family: 'SF Mono', Monaco, monospace;
  color: #A5B4FC;
  word-break: break-all;
}

.created-model-detail {
  margin-top: 4px;
  font-size: 12px;
  color: #6B7280;
}

.created-url-hint {
  margin-top: 4px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
}

.created-hint {
  margin-top: 20px;
  background: rgba(99, 102, 241, 0.1);
  border: 1px solid rgba(99, 102, 241, 0.2);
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

// ===== 模型选择器 =====
.model-selector {
  display: flex;
  gap: 8px;
  width: 100%;

  .channel-type-select {
    width: 160px;
    flex-shrink: 0;
  }

  .model-select {
    flex: 1;
  }
}

.form-hint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  margin-top: 4px;
}

.model-coverage-hint {
  font-size: 12px;
  margin-top: 4px;

  .coverage-ok {
    color: #10B981;
  }

  .coverage-warn {
    color: #F59E0B;
  }
}

// ===== 令牌弹窗：两列布局（高级设置常驻展开） =====
.token-form {
  .form-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: 18px;
  }

  .span-2 {
    grid-column: 1 / -1;
  }

  :deep(.el-form-item) {
    margin-bottom: 18px;
  }

  .form-hint {
    line-height: 1.5;

    code {
      font-family: 'SF Mono', Monaco, monospace;
      font-size: 11px;
      color: rgba(255, 255, 255, 0.65);
      background: rgba(255, 255, 255, 0.06);
      border-radius: 4px;
      padding: 0 4px;
    }
  }

  .inline-alert {
    margin-top: 6px;
    padding: 4px 8px;
  }
}

.token-advanced {
  margin-top: 4px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);

  .adv-header {
    display: flex;
    align-items: baseline;
    margin-bottom: 12px;
  }

  .adv-title {
    font-size: 13px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
  }

  .adv-sub {
    margin-left: 10px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.35);
  }
}

.strategy-option {
  display: flex;
  align-items: center;
  gap: 6px;

  .strategy-name {
    color: rgba(255, 255, 255, 0.6);

    &.is-primary {
      font-weight: 500;
      color: #10B981;
    }
  }

  .strategy-tag {
    font-size: 10px;
  }
}

// ===== 响应式适配 =====
@media (max-width: 767px) {
  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .action-bar {
    flex-wrap: wrap;

    .search-box {
      width: 100%;
      margin-left: 0;
      margin-top: 8px;
    }
  }

  .model-selector {
    flex-direction: column;

    .channel-type-select {
      width: 100%;
    }
  }

  .token-form .form-grid {
    grid-template-columns: 1fr;
  }
}

// ===== 充值对话框 =====
.recharge-content {
  .recharge-info {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 8px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .recharge-info-item {
    display: flex;
    justify-content: space-between;
    align-items: center;

    .recharge-label {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.5);
    }

    .recharge-name {
      font-size: 14px;
      font-weight: 500;
      color: rgba(255, 255, 255, 0.85);
    }

    .recharge-value {
      font-size: 16px;
      font-weight: 600;
      color: #10B981;
      font-variant-numeric: tabular-nums;

      &.used {
        color: #F59E0B;
      }
    }
  }
}

.form-hint-inline {
  margin-left: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
}

/* ── 授权应用 ── */
.target-option {
  display: flex;
  align-items: center;
  gap: 8px;
}

.target-option-label {
  font-weight: 500;
}

.target-option-desc {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.target-detail {
  width: 100%;
  padding: 10px 12px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.04);
}

.target-detail-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 12px;
  line-height: 1.7;
}

.target-detail-key {
  flex-shrink: 0;
  width: 62px;
  color: rgba(255, 255, 255, 0.45);
}

.target-detail-val {
  flex: 1;
  color: rgba(255, 255, 255, 0.85);
  word-break: break-all;
}

.target-detail-val.authorized {
  color: #10b981;
}

.granted-list {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.granted-list-title {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.55);
  margin-bottom: 8px;
}

.granted-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px dashed rgba(255, 255, 255, 0.06);
}

.granted-item:last-child {
  border-bottom: none;
}

.granted-item-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.granted-item-name {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.9);
}

.granted-item-meta {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
}

/* ── 工坊跳转提示条 ── */
.grant-banner {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  margin-bottom: 16px;
  border: 1px solid rgba(99, 102, 241, 0.45);
  border-radius: 10px;
  background: rgba(99, 102, 241, 0.1);
  color: rgba(255, 255, 255, 0.85);
  font-size: 14px;

  .el-icon {
    flex: none;
    font-size: 18px;
    color: #818cf8;
  }
}

.grant-banner-text {
  flex: 1 1 auto;
  min-width: 0;
  line-height: 1.6;
}

/* 说明性文字独占一行时不要再带左边距 */
.form-hint-block {
  margin-left: 0;
  line-height: 1.7;
}
</style>
