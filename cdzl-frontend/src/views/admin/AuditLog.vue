<!--
  管理后台 — 操作审计
  包含：审计日志列表、按操作类型/资源类型筛选、分页、详情弹窗、统计看板
-->
<template>
  <div class="audit-log">
    <div class="page-header">
      <div>
        <h2><el-icon><Document /></el-icon> 操作审计</h2>
        <p class="subtitle">查看系统操作审计日志</p>
      </div>
<<<<<<< HEAD
      <el-button
        circle
        :icon="Refresh"
        :loading="loading"
        @click="fetchLogs"
        class="refresh-btn"
=======
      <el-button @click="fetchLogs" :loading="loading">
        <el-icon><Refresh /></el-icon>
        刷新
      </el-button>
    </div>

    <!-- 筛选栏 -->
    <div class="filter-bar">
      <el-select
        v-model="filters.action"
        placeholder="操作类型"
        clearable
        class="filter-select"
        @change="handleSearch"
      >
        <el-option label="创建" value="create" />
        <el-option label="更新" value="update" />
        <el-option label="删除" value="delete" />
        <el-option label="登录" value="login" />
        <el-option label="登出" value="logout" />
      </el-select>
      <el-select
        v-model="filters.resource"
        placeholder="资源类型"
        clearable
        class="filter-select"
        @change="handleSearch"
      >
        <el-option label="用户" value="user" />
        <el-option label="角色" value="role" />
        <el-option label="服务" value="service" />
        <el-option label="权限" value="permission" />
        <el-option label="认证" value="auth" />
      </el-select>
      <el-button type="primary" @click="handleSearch">
        <el-icon><Search /></el-icon>
        搜索
      </el-button>
      <el-button @click="resetFilters">重置</el-button>
    </div>

    <!-- 审计日志表格 -->
    <el-table v-loading="loading" :data="logs" class="audit-table" empty-text="暂无操作日志" stripe>
      <el-table-column label="时间" width="150" fixed="left">
        <template #default="{ row }">
          <span class="time-text">{{ formatTime(row.createdAt) }}</span>
        </template>
      </el-table-column>

      <el-table-column label="操作者" min-width="120">
        <template #default="{ row }">
          <div class="user-cell" v-if="row.user">
            <el-avatar :size="24" :icon="UserIcon" :src="row.user.avatar" />
            <span>{{ row.user.nickname || row.user.username }}</span>
          </div>
          <span v-else class="system-text">系统</span>
        </template>
      </el-table-column>

      <el-table-column label="操作" min-width="100">
        <template #default="{ row }">
          <el-tag :type="actionType(row.action)" size="small" effect="plain">
            {{ actionLabel(row.action) }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column label="资源类型" min-width="100">
        <template #default="{ row }">
          <span class="resource-text">{{ resourceLabel(row.resource) }}</span>
        </template>
      </el-table-column>

      <el-table-column label="资源ID" min-width="100">
        <template #default="{ row }">
          <code class="resource-id" v-if="row.resourceId">{{ row.resourceId }}</code>
          <span v-else class="no-data">—</span>
        </template>
      </el-table-column>

      <el-table-column label="IP 地址" min-width="120">
        <template #default="{ row }">
          <code class="ip-text">{{ row.ip || '—' }}</code>
        </template>
      </el-table-column>

      <el-table-column label="详情" width="110" fixed="right">
        <template #default="{ row }">
          <div class="details-cell" v-if="row.details">
            <el-button link type="primary" size="small" @click="showDetails(row)">
              <el-icon><View /></el-icon> 详情
            </el-button>
          </div>
          <span v-else class="no-data">—</span>
        </template>
      </el-table-column>
    </el-table>

    <!-- 分页 -->
    <div class="pagination-bar">
      <el-pagination
        v-model:current-page="filters.page"
        v-model:page-size="filters.limit"
        :total="total"
        :page-sizes="[20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        @size-change="handleSearch"
        @current-change="fetchLogs"
>>>>>>> dev/productix-main
      />
    </div>

    <el-tabs v-model="activeTab" class="page-tabs">
      <!-- Tab 1: 审计日志 -->
      <el-tab-pane label="审计日志" name="logs">
        <!-- 筛选栏 -->
        <div class="filter-bar">
          <el-select
            v-model="filters.action"
            placeholder="操作类型"
            clearable
            class="filter-select"
            @change="handleSearch"
          >
            <el-option label="创建" value="create" />
            <el-option label="更新" value="update" />
            <el-option label="删除" value="delete" />
            <el-option label="登录" value="login" />
            <el-option label="登出" value="logout" />
          </el-select>
          <el-select
            v-model="filters.resource"
            placeholder="资源类型"
            clearable
            class="filter-select"
            @change="handleSearch"
          >
            <el-option label="用户" value="user" />
            <el-option label="角色" value="role" />
            <el-option label="服务" value="service" />
            <el-option label="权限" value="permission" />
            <el-option label="认证" value="auth" />
          </el-select>
          <el-button type="primary" @click="handleSearch">
            <el-icon><Search /></el-icon>
            搜索
          </el-button>
          <el-button @click="resetFilters">重置</el-button>
        </div>

        <!-- 审计日志表格 -->
        <el-table v-loading="loading" :data="logs" class="audit-table" empty-text="暂无操作日志" stripe>
          <el-table-column label="时间" width="150" fixed="left">
            <template #default="{ row }">
              <span class="time-text">{{ formatTime(row.createdAt) }}</span>
            </template>
          </el-table-column>

          <el-table-column label="操作者" min-width="120">
            <template #default="{ row }">
              <div class="user-cell" v-if="row.user">
                <el-avatar :size="24" :icon="UserIcon" :src="row.user.avatar" />
                <span>{{ row.user.nickname || row.user.username }}</span>
              </div>
              <span v-else class="system-text">系统</span>
            </template>
          </el-table-column>

          <el-table-column label="操作" min-width="100">
            <template #default="{ row }">
              <el-tag :type="actionType(row.action)" size="small" effect="plain">
                {{ actionLabel(row.action) }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column label="资源类型" min-width="100">
            <template #default="{ row }">
              <span class="resource-text">{{ resourceLabel(row.resource) }}</span>
            </template>
          </el-table-column>

          <el-table-column label="资源ID" min-width="140">
            <template #default="{ row }">
              <code class="resource-id" v-if="row.resourceId">{{ row.resourceId }}</code>
              <span v-else class="no-data">—</span>
            </template>
          </el-table-column>

          <el-table-column label="IP 地址" min-width="120">
            <template #default="{ row }">
              <code class="ip-text">{{ row.ip || '—' }}</code>
            </template>
          </el-table-column>

          <el-table-column label="详情" width="110" fixed="right">
            <template #default="{ row }">
              <div class="details-cell" v-if="row.details">
                <el-button link type="primary" size="small" @click="showDetails(row)">
                  <el-icon><View /></el-icon> 详情
                </el-button>
              </div>
              <span v-else class="no-data">—</span>
            </template>
          </el-table-column>
        </el-table>

        <!-- 分页 -->
        <div class="pagination-bar">
          <el-pagination
            v-model:current-page="filters.page"
            v-model:page-size="filters.limit"
            :total="total"
            :page-sizes="[20, 50, 100]"
            layout="total, sizes, prev, pager, next, jumper"
            @size-change="handleSearch"
            @current-change="fetchLogs"
          />
        </div>
      </el-tab-pane>

      <!-- Tab 2: 统计看板 -->
      <el-tab-pane label="统计看板" name="stats">
        <div class="stats-grid">
          <div class="stat-card" v-for="item in actionStats" :key="item.action">
            <div class="stat-value">{{ item.count }}</div>
            <div class="stat-label">{{ item.label }}</div>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 详情弹窗 -->
    <el-dialog v-model="detailsVisible" title="操作详情" width="560px">
      <pre class="details-json">{{ detailsJson }}</pre>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { Refresh, User as UserIcon, Search, View, Document } from '@element-plus/icons-vue'
import { getAuditLogs, type AuditLog } from '@/api/admin'

const activeTab = ref('logs')
const loading = ref(false)
const logs = ref<AuditLog[]>([])
const total = ref(0)

const filters = reactive({
  action: '' as string,
  resource: '' as string,
  page: 1,
  limit: 10,
})

const detailsVisible = ref(false)
const detailsJson = ref('')

const actionStats = computed(() => {
  const counts: Record<string, number> = {}
  for (const log of logs.value) {
    counts[log.action] = (counts[log.action] || 0) + 1
  }
  const allActions = [
    { action: 'create', label: '创建' },
    { action: 'update', label: '更新' },
    { action: 'delete', label: '删除' },
    { action: 'login', label: '登录' },
    { action: 'logout', label: '登出' },
  ]
  return allActions.map(a => ({ ...a, count: counts[a.action] || 0 }))
})

const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

const actionType = (action: string) => {
  const map: Record<string, string> = { create: 'success', update: 'warning', delete: 'danger', login: '', logout: 'info' }
  return map[action] || ''
}

const actionLabel = (action: string) => {
  const map: Record<string, string> = { create: '创建', update: '更新', delete: '删除', login: '登录', logout: '登出' }
  return map[action] || action
}

const resourceLabel = (resource: string) => {
  const map: Record<string, string> = { user: '用户', role: '角色', service: '服务', permission: '权限', auth: '认证' }
  return map[resource] || resource
}

const fetchLogs = async () => {
  loading.value = true
  try {
    const res = await getAuditLogs({
      action: filters.action || undefined,
      resource: filters.resource || undefined,
      page: filters.page,
      limit: filters.limit,
    }) as any
    logs.value = res?.data || res?.items || (Array.isArray(res) ? res : [])
    total.value = res?.total || 0
  } catch (err) {
    console.error('获取审计日志失败', err)
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  filters.page = 1
  fetchLogs()
}

const resetFilters = () => {
  filters.action = ''
  filters.resource = ''
  handleSearch()
}

const showDetails = (log: AuditLog) => {
  detailsJson.value = JSON.stringify(log.details, null, 2)
  detailsVisible.value = true
}

onMounted(fetchLogs)
</script>

<style lang="scss" scoped>
.audit-log {
<<<<<<< HEAD
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;

  h2 {
    font-size: 20px;
    font-weight: 700;
    color: #fff;
    margin: 0;
=======
  overflow-x: hidden;

  .page-header {
>>>>>>> dev/productix-main
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .subtitle {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.45);
    margin: 4px 0 0 0;
  }
}

.refresh-btn {
  --el-button-bg-color: rgba(255, 255, 255, 0.06);
  --el-button-border-color: rgba(255, 255, 255, 0.08);
  --el-button-text-color: rgba(255, 255, 255, 0.6);
  --el-button-hover-bg-color: rgba(99, 102, 241, 0.12);
  --el-button-hover-border-color: rgba(99, 102, 241, 0.3);
  --el-button-hover-text-color: #A5B4FC;
}

.page-tabs {
  :deep(.el-tabs__header) { margin-bottom: 20px; }
  :deep(.el-tabs__nav-wrap)::after { background: rgba(255, 255, 255, 0.06); }
  :deep(.el-tabs__item) {
    color: rgba(255, 255, 255, 0.55);
    font-size: 14px;
    height: 44px;
    line-height: 44px;
    &.is-active { color: #A5B4FC; font-weight: 500; }
    &:hover { color: rgba(255, 255, 255, 0.75); }
  }
  :deep(.el-tabs__active-bar) {
    background: linear-gradient(90deg, #6366F1, #818CF8);
    height: 3px;
    border-radius: 2px;
  }
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 16px;
}

.stat-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 14px;
  padding: 24px 20px;
  text-align: center;
  backdrop-filter: blur(12px);
  transition: border-color 0.3s;

  &:hover {
    border-color: rgba(99, 102, 241, 0.2);
  }

  .stat-value {
    font-size: 32px;
    font-weight: 700;
    color: #A5B4FC;
    line-height: 1.2;
  }

  .stat-label {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.55);
    margin-top: 8px;
  }
}

.filter-bar {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  align-items: center;

  .filter-select {
    width: 160px;
  }

  :deep(.el-select) {
    --el-select-border-color-hover: rgba(99, 102, 241, 0.3);
  }

  :deep(.el-button) {
    --el-button-bg-color: rgba(255, 255, 255, 0.06);
    --el-button-border-color: rgba(255, 255, 255, 0.08);
    --el-button-text-color: rgba(255, 255, 255, 0.6);
    --el-button-hover-bg-color: rgba(99, 102, 241, 0.12);
    --el-button-hover-border-color: rgba(99, 102, 241, 0.3);
    --el-button-hover-text-color: #A5B4FC;
  }

  :deep(.el-button--primary) {
    --el-button-bg-color: rgba(99, 102, 241, 0.2);
    --el-button-border-color: rgba(99, 102, 241, 0.3);
    --el-button-text-color: #A5B4FC;
    --el-button-hover-bg-color: rgba(99, 102, 241, 0.3);
    --el-button-hover-border-color: rgba(99, 102, 241, 0.5);
    --el-button-hover-text-color: #C7D2FE;
  }
}

.audit-table {
  background: rgba(255, 255, 255, 0.04);
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  padding: 20px;
  overflow: hidden;
  transition: border-color 0.3s;

  &:hover {
    border-color: rgba(99, 102, 241, 0.2);
  }

  :deep(.el-table__header th) {
    font-size: 12px;
    padding: 8px 0;
    color: rgba(255, 255, 255, 0.55);
  }

  :deep(.el-table__body td) {
    font-size: 13px;
    padding: 6px 0;
    color: rgba(255, 255, 255, 0.82);
  }

  :deep(.el-table__empty-text) {
    color: rgba(255, 255, 255, 0.35);
  }

  .time-text {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.65);
  }

  .user-cell {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.82);
  }

  .system-text {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.45);
    font-style: italic;
  }

  .resource-text {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.75);
  }

  .resource-id {
    font-size: 11px;
    color: rgba(255, 255, 255, 0.5);
    font-family: monospace;
    word-break: break-all;
  }

  .ip-text {
    font-size: 12px;
    font-family: monospace;
    color: rgba(255, 255, 255, 0.55);
  }

  .no-data {
    color: rgba(255, 255, 255, 0.45);
  }
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
}

:deep(.el-dialog) {
  background: rgba(20, 20, 40, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(16px);
  border-radius: 14px;

  .el-dialog__header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    padding: 16px 20px;

    .el-dialog__title {
      color: rgba(255, 255, 255, 0.88);
      font-size: 15px;
      font-weight: 600;
    }
  }

  .el-dialog__body {
    padding: 20px;
  }
}

.details-json {
  font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
  font-size: 13px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.04);
  padding: 16px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 400px;
  overflow-y: auto;
}

@media (max-width: 767px) {
  .page-header {
    flex-direction: column;
    gap: 12px;
    align-items: flex-start;
  }

  .filter-bar {
    flex-direction: column;

    .filter-select {
      width: 100%;
    }
  }

  .audit-table {
    padding: 16px;
    display: block;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }

  .pagination-bar {
    justify-content: center;
  }

  .stats-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
