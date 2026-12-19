<!--
  管理后台 — 服务管理
  表格形式展示自动发现的服务，支持编辑、状态变更、删除
-->
<template>
  <div class="service-management">
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title">服务管理</h2>
        <span class="service-count">显示 {{ visibleServices.length }} / {{ services.length }} 项</span>
      </div>
      <div class="header-actions">
        <el-button circle aria-label="刷新服务列表" :icon="Refresh" :loading="loading" @click="fetchServices" />
      </div>
    </div>

    <div class="service-filters">
      <el-input v-model="keyword" clearable aria-label="搜索服务" placeholder="搜索名称、标识或描述" />
      <el-select v-model="statusFilter" clearable placeholder="全部状态" aria-label="按登记状态筛选">
        <el-option v-for="key in statuses" :key="key" :value="key" :label="statusLabel(key)" />
      </el-select>
      <el-button :disabled="!keyword && !statusFilter" @click="keyword = ''; statusFilter = ''">重置</el-button>
    </div>
    <p v-if="loadFailed" class="service-error" role="alert">服务列表加载失败，请刷新重试。</p>
    <p v-else class="service-note">登记状态可手动调整，不代表实时健康检查结果。</p>
    <!-- 服务表格 -->
    <el-table
      v-loading="loading"
      :data="visibleServices"
      class="service-table"
      :empty-text="loadFailed ? '未能获取服务' : services.length ? '没有匹配的服务，请调整筛选条件' : '暂无服务数据'"
      stripe
    >
      <el-table-column label="服务名称" min-width="200">
        <template #default="{ row }">
          <div class="service-cell">
            <div class="service-icon" :class="row.status">
              <el-icon :size="18"><Monitor /></el-icon>
            </div>
            <div class="service-info">
              <span class="service-name">{{ row.displayName || row.name }}</span>
              <span class="service-key">{{ row.name }}</span>
            </div>
          </div>
        </template>
      </el-table-column>

      <el-table-column label="状态" width="100" align="center">
        <template #default="{ row }">
          <div class="status-cell">
            <span class="status-dot" :class="row.status"></span>
            <span class="status-text" :class="row.status">{{ statusLabel(row.status) }}</span>
          </div>
        </template>
      </el-table-column>

      <el-table-column label="描述" min-width="200">
        <template #default="{ row }">
          <span class="desc-text">{{ row.description || '-' }}</span>
        </template>
      </el-table-column>

      <el-table-column label="访问地址" min-width="200">
        <template #default="{ row }">
          <a v-if="row.url" :href="row.url" target="_blank" rel="noopener noreferrer" class="url-link">
            <el-icon><Link /></el-icon>
            {{ row.url }}
          </a>
          <span v-else class="desc-text">-</span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="205" :fixed="compact ? false : 'right'">
        <template #default="{ row }">
          <div class="action-cell">
            <el-button text size="small" @click="openEditDialog(row)">
              <el-icon><Edit /></el-icon> 编辑
            </el-button>
            <el-dropdown trigger="click" @command="(cmd: string) => handleStatusChange(row, cmd)">
              <el-button text size="small" class="status-btn">
                <el-icon><Switch /></el-icon> 状态
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="active">
                    <span class="status-dot-menu active"></span> 在线
                  </el-dropdown-item>
                  <el-dropdown-item command="inactive">
                    <span class="status-dot-menu inactive"></span> 离线
                  </el-dropdown-item>
                  <el-dropdown-item command="maintenance">
                    <span class="status-dot-menu maintenance"></span> 维护中
                  </el-dropdown-item>
                  <el-dropdown-item command="error">
                    <span class="status-dot-menu error"></span> 异常
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <el-popconfirm :title="`确定要删除服务「${row.displayName || row.name}」吗？`" confirm-button-text="删除" cancel-button-text="取消" confirm-button-type="danger" @confirm="handleDelete(row)">
              <template #reference>
                <el-button text size="small" type="danger" :aria-label="`删除服务 ${row.displayName || row.name}`">
                  <el-icon><Delete /></el-icon>
                </el-button>
              </template>
            </el-popconfirm>
          </div>
        </template>
      </el-table-column>
    </el-table>

    <!-- 编辑弹窗 -->
    <el-dialog v-model="dialogVisible" title="编辑服务" width="min(560px, 96vw)" :close-on-click-modal="false" :show-close="!saving" :close-on-press-escape="!saving" destroy-on-close>
      <el-form ref="formRef" :model="form" :rules="rules" :disabled="saving" label-position="top">
        <el-form-item label="服务标识" prop="name">
          <el-input v-model="form.name" disabled />
        </el-form-item>
        <el-form-item label="显示名称">
          <el-input v-model="form.displayName" placeholder="如 用户中心" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="2" placeholder="服务描述（可选）" />
        </el-form-item>
        <el-form-item label="访问地址" prop="url">
          <el-input v-model="form.url" placeholder="https://user.example.com" />
        </el-form-item>
        <el-form-item label="内网地址">
          <el-input v-model="form.internalEndpoint" placeholder="http://10.0.0.1:8080（可选）" />
        </el-form-item>
        <el-form-item label="排序权重">
          <el-input-number v-model="form.sortOrder" :min="0" :max="999" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, reactive, onMounted } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import type { FormInstance } from 'element-plus'
import { ElMessage } from 'element-plus'
import { Edit, Delete, Monitor, Refresh, Link, Switch } from '@element-plus/icons-vue'
import { getAdminServices, updateService, updateServiceStatus, deleteService, type AdminService } from '@/api/admin'

const loading = ref(false)
const saving = ref(false)
const services = ref<AdminService[]>([])
const compact = useMediaQuery('(max-width: 767px)')
const formRef = ref<FormInstance>()
const keyword = ref('')
const statusFilter = ref('')
const loadFailed = ref(false)
const statuses = ['active', 'inactive', 'maintenance', 'error']
const visibleServices = computed(() => {
  const term = keyword.value.trim().toLowerCase()
  return services.value.filter(service =>
    (!statusFilter.value || service.status === statusFilter.value) &&
    (!term || [service.name, service.displayName, service.description].some(value => value?.toLowerCase().includes(term))),
  )
})
const dialogVisible = ref(false)
const editingId = ref('')

const form = reactive({
  name: '',
  displayName: '',
  description: '',
  url: '',
  internalEndpoint: '',
  sortOrder: 0,
})

const rules = {
  url: [{ required: true, message: '请输入访问地址', trigger: 'blur' }],
}

const statusLabel = (status: string) => {
  const map: Record<string, string> = { active: '在线', inactive: '离线', error: '异常', maintenance: '维护中' }
  return map[status] || status
}

const fetchServices = async () => {
  loading.value = true
  loadFailed.value = false
  try {
    const res = await getAdminServices() as any
    services.value = Array.isArray(res) ? res : (res.data || [])
  } catch (err) {
    services.value = []
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}

const openEditDialog = (service: AdminService) => {
  editingId.value = service.id
  Object.assign(form, {
    name: service.name,
    displayName: service.displayName || '',
    description: service.description || '',
    url: service.url,
    internalEndpoint: service.internalEndpoint || '',
    sortOrder: service.sortOrder,
  })
  dialogVisible.value = true
}

const handleSave = async () => {
  if (saving.value || !formRef.value) return
  form.url = (form.url || '').trim()
  if (!await formRef.value.validate().catch(() => false) || saving.value) return
  saving.value = true
  try {
    await updateService(editingId.value, {
      displayName: form.displayName,
      description: form.description,
      url: form.url,
      internalEndpoint: form.internalEndpoint,
      sortOrder: form.sortOrder,
    })
    ElMessage.success('服务已更新')
    dialogVisible.value = false
    fetchServices()
  } catch (err) {
    console.error('保存失败', err)
  } finally {
    saving.value = false
  }
}

const handleStatusChange = async (service: AdminService, status: string) => {
  if (status === service.status) return
  try {
    await updateServiceStatus(service.id, status)
    ElMessage.success('状态已更新')
    fetchServices()
  } catch (err) {
    console.error('更新状态失败', err)
  }
}

const handleDelete = async (service: AdminService) => {
  try {
    await deleteService(service.id)
    ElMessage.success('服务已删除')
    fetchServices()
  } catch (err) {
    console.error('删除失败', err)
  }
}

onMounted(fetchServices)
</script>

<style lang="scss" scoped>
.service-management {
  width: 100%;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;

  .header-left {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  .page-title {
    font-size: 20px;
    font-weight: 600;
    color: #fff;
    margin: 0;
  }

  .service-count {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.4);
  }

  .header-actions {
    display: flex;
    gap: 8px;
  }
}

// 表格样式
:deep(.service-table) {
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.03);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.06);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.55);

  background: transparent;
  border-radius: 12px;
  overflow: hidden;

  .el-table__header th {
    font-weight: 500;
    font-size: 13px;
  }

  .el-table__row td {
    padding: 14px 0;
  }
}

.service-cell {
  display: flex;
  align-items: center;
  gap: 12px;
}

.service-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  &.active { background: rgba(52, 211, 153, 0.12); color: #34D399; }
  &.inactive { background: rgba(148, 163, 184, 0.1); color: #94A3B8; }
  &.error { background: rgba(248, 113, 113, 0.1); color: #F87171; }
  &.maintenance { background: rgba(251, 191, 36, 0.1); color: #FBBF24; }
}

.service-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.service-name {
  font-size: 14px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.88);
}

.service-key {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
  font-family: monospace;
}

.status-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;

  &.active { background: #34D399; box-shadow: 0 0 6px rgba(52, 211, 153, 0.5); }
  &.inactive { background: #94A3B8; }
  &.error { background: #F87171; box-shadow: 0 0 6px rgba(248, 113, 113, 0.5); }
  &.maintenance { background: #FBBF24; box-shadow: 0 0 6px rgba(251, 191, 36, 0.5); }
}

.status-text {
  font-size: 13px;
  font-weight: 500;

  &.active { color: #34D399; }
  &.inactive { color: #94A3B8; }
  &.error { color: #F87171; }
  &.maintenance { color: #FBBF24; }
}

.desc-text {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
}

.url-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: #A5B4FC;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.action-cell {
  display: flex;
  align-items: center;
  gap: 2px;
}

.status-dot-menu {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 8px;
  vertical-align: middle;

  &.active { background: #34D399; }
  &.inactive { background: #94A3B8; }
  &.maintenance { background: #FBBF24; }
  &.error { background: #F87171; }
}

// 弹窗样式
:deep(.el-dialog) {
  --el-dialog-bg-color: rgba(20, 20, 40, 0.95);
  --el-dialog-border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(20px);

  .el-dialog__header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    padding: 20px 24px;

    .el-dialog__title { color: #fff; font-weight: 600; }
  }

  .el-dialog__body { padding: 24px; }

  .el-dialog__footer {
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    padding: 16px 24px;
  }
}

:deep(.el-form-item__label) { color: rgba(255, 255, 255, 0.55); }

:deep(.el-input__wrapper),
:deep(.el-select .el-input__wrapper) {
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  box-shadow: none !important;

  &:hover { border-color: rgba(99, 102, 241, 0.25); }
  &.is-focus { border-color: rgba(99, 102, 241, 0.4); }
}

:deep(.el-input__inner) {
  color: rgba(255, 255, 255, 0.82);
  &::placeholder { color: rgba(255, 255, 255, 0.3); }
}

:deep(.el-button--primary) {
  --el-button-bg-color: rgba(99, 102, 241, 0.85);
  --el-button-border-color: rgba(99, 102, 241, 0.6);
  --el-button-hover-bg-color: #818CF8;
  --el-button-hover-border-color: #818CF8;
}

:deep(.el-button:not(.el-button--primary):not(.el-button--danger)) {
  --el-button-bg-color: rgba(255, 255, 255, 0.06);
  --el-button-border-color: rgba(255, 255, 255, 0.08);
  --el-button-text-color: rgba(255, 255, 255, 0.6);
  --el-button-hover-bg-color: rgba(99, 102, 241, 0.12);
  --el-button-hover-border-color: rgba(99, 102, 241, 0.3);
  --el-button-hover-text-color: #A5B4FC;
}

@media (max-width: 767px) {
  .page-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }
}
.service-filters {
  display: grid;
  grid-template-columns: minmax(0, 360px) 150px auto;
  justify-content: start;
  gap: 10px;
}
.service-note, .service-error { margin: 10px 0 18px; font-size: 13px; color: #adb9d2; }
.service-error { color: #fda4af; }
.service-name, .service-key, .url-link { overflow-wrap: anywhere; }
@media (max-width: 767px) {
  .service-management .page-header { flex-direction: row; align-items: center; }
  .page-header .header-left { flex-wrap: wrap; gap: 6px; }
  .service-filters { grid-template-columns: minmax(0,1fr) auto; }
  .service-filters > :first-child { grid-column: 1 / -1; }
}
</style>
