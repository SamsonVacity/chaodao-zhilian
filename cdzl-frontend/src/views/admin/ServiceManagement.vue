<!--
  管理后台 — 服务管理
  包含：服务注册/编辑/删除、状态切换（在线/离线/维护/异常）
-->
<template>
  <div class="service-management">
    <div class="page-header">
      <div>
        <h2><el-icon><Monitor /></el-icon> 服务管理</h2>
        <p class="subtitle">管理系统服务注册和状态</p>
      </div>
      <div class="header-actions">
        <el-button type="primary" @click="openCreateDialog">
          <el-icon><Plus /></el-icon> 注册服务
        </el-button>
        <el-button circle :icon="Refresh" :loading="loading" @click="fetchServices" />
      </div>
    </div>

    <el-tabs v-model="activeTab" class="page-tabs">
      <el-tab-pane label="服务列表" name="services">
        <el-table v-loading="loading" :data="services" class="service-table" empty-text="暂无服务数据" stripe>
          <el-table-column label="服务" min-width="180">
            <template #default="{ row }">
              <div class="service-cell">
                <div class="service-icon"><el-icon :size="20"><Monitor /></el-icon></div>
                <div class="service-info">
                  <span class="service-name">{{ row.displayName || row.name }}</span>
                  <code class="service-key">{{ row.name }}</code>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="90" align="center">
            <template #default="{ row }">
              <el-tag :type="statusType(row.status)" size="small" effect="dark">{{ statusLabel(row.status) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="描述" min-width="150" show-overflow-tooltip>
            <template #default="{ row }"><span class="desc-text">{{ row.description || '—' }}</span></template>
          </el-table-column>
          <el-table-column label="访问地址" min-width="180" show-overflow-tooltip>
            <template #default="{ row }"><a :href="row.url" target="_blank" class="service-url">{{ row.url }}</a></template>
          </el-table-column>
          <el-table-column label="星辰" width="80" align="center">
            <template #default="{ row }">
              <el-switch v-model="row.showOnStar" size="small" @change="handleStarToggle(row)" />
            </template>
          </el-table-column>
          <el-table-column label="操作" width="160" fixed="right" align="center">
            <template #default="{ row }">
              <div class="action-group">
                <el-button link type="primary" size="small" @click="openEditDialog(row)"><el-icon><Edit /></el-icon> 编辑</el-button>
                <el-dropdown trigger="click" @command="(cmd: string) => handleStatusChange(row, cmd)">
                  <el-button link type="warning" size="small"><el-icon><ArrowDown /></el-icon> 状态</el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="active">在线</el-dropdown-item>
                      <el-dropdown-item command="inactive">离线</el-dropdown-item>
                      <el-dropdown-item command="maintenance">维护中</el-dropdown-item>
                      <el-dropdown-item command="error">异常</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
                <el-popconfirm title="确定要删除该服务吗？" confirm-button-text="删除" cancel-button-text="取消" confirm-button-type="danger" @confirm="handleDelete(row)">
                  <template #reference>
                    <el-button link type="danger" size="small"><el-icon><Delete /></el-icon> 删除</el-button>
                  </template>
                </el-popconfirm>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="健康状态" name="health">
        <div class="health-grid">
          <div v-for="svc in services" :key="svc.id" class="health-card">
            <div class="health-icon" :class="svc.status">
              <el-icon :size="24"><Monitor /></el-icon>
            </div>
            <div class="health-info">
              <span class="health-name">{{ svc.displayName || svc.name }}</span>
              <span class="health-status" :class="svc.status">{{ statusLabel(svc.status) }}</span>
            </div>
          </div>
          <div v-if="services.length === 0" class="empty-state">暂无服务数据</div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="dialogVisible" :title="isEditing ? '编辑服务' : '注册服务'" width="560px" destroy-on-close>
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="服务标识" prop="name">
          <el-input v-model="form.name" placeholder="如 user-center" :disabled="isEditing" />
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
        <el-form-item label="健康检查">
          <el-input v-model="form.healthCheckUrl" placeholder="/health（可选）" />
        </el-form-item>
        <el-form-item label="排序权重">
          <el-input-number v-model="form.sortOrder" :min="0" :max="999" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">{{ isEditing ? '保存' : '注册' }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Edit, Delete, Monitor, ArrowDown, Refresh } from '@element-plus/icons-vue'
import { getAdminServices, createService, updateService, updateServiceStatus, deleteService, type AdminService } from '@/api/admin'

const loading = ref(false)
const saving = ref(false)
const activeTab = ref('services')
const services = ref<AdminService[]>([])
const dialogVisible = ref(false)
const isEditing = ref(false)
const editingId = ref('')

const form = reactive({
  name: '',
  displayName: '',
  description: '',
  url: '',
  internalEndpoint: '',
  healthCheckUrl: '',
  sortOrder: 0,
})

const rules = {
  name: [{ required: true, message: '请输入服务标识', trigger: 'blur' }],
  url: [{ required: true, message: '请输入访问地址', trigger: 'blur' }],
}

const statusType = (status: string) => {
  const map: Record<string, string> = { active: 'success', inactive: 'info', error: 'danger', maintenance: 'warning' }
  return map[status] || 'info'
}

const statusLabel = (status: string) => {
  const map: Record<string, string> = { active: '在线', inactive: '离线', error: '异常', maintenance: '维护中' }
  return map[status] || status
}

const fetchServices = async () => {
  loading.value = true
  try {
    const res = await getAdminServices() as any
    services.value = Array.isArray(res) ? res : (res.data || [])
  } catch (err) {
    console.error('获取服务列表失败', err)
  } finally {
    loading.value = false
  }
}

const openCreateDialog = () => {
  isEditing.value = false
  editingId.value = ''
  Object.assign(form, { name: '', displayName: '', description: '', url: '', internalEndpoint: '', healthCheckUrl: '', sortOrder: 0 })
  dialogVisible.value = true
}

const openEditDialog = (service: AdminService) => {
  isEditing.value = true
  editingId.value = service.id
  Object.assign(form, {
    name: service.name,
    displayName: service.displayName || '',
    description: service.description || '',
    url: service.url,
    internalEndpoint: service.internalEndpoint || '',
    healthCheckUrl: service.healthCheckUrl || '',
    sortOrder: service.sortOrder,
  })
  dialogVisible.value = true
}

const handleSave = async () => {
  saving.value = true
  try {
    if (isEditing.value) {
      await updateService(editingId.value, { displayName: form.displayName, description: form.description, url: form.url, internalEndpoint: form.internalEndpoint, healthCheckUrl: form.healthCheckUrl, sortOrder: form.sortOrder })
      ElMessage.success('服务已更新')
    } else {
      await createService({ name: form.name, displayName: form.displayName, description: form.description, url: form.url, internalEndpoint: form.internalEndpoint, healthCheckUrl: form.healthCheckUrl, sortOrder: form.sortOrder })
      ElMessage.success('服务已注册')
    }
    dialogVisible.value = false
    fetchServices()
  } catch (err) {
    console.error('保存失败', err)
  } finally {
    saving.value = false
  }
}

const handleStarToggle = async (service: AdminService) => {
  try {
    await updateService(service.id, { showOnStar: service.showOnStar })
    ElMessage.success(service.showOnStar ? '已在星辰展示' : '已从星辰隐藏')
  } catch (err) {
    console.error('更新星辰展示失败', err)
    service.showOnStar = !service.showOnStar // 回滚
  }
}

const handleStatusChange = async (service: AdminService, status: string) => {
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
  max-width: 1400px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  h2 {
    font-size: 20px;
    font-weight: 600;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
  }
  .subtitle { font-size: 14px; color: rgba(255, 255, 255, 0.45); margin: 0; }
  .header-actions { display: flex; align-items: center; gap: 12px; }
}

.page-tabs {
  :deep(.el-tabs__header) { margin-bottom: 20px; }
  :deep(.el-tabs__nav-wrap)::after { background: rgba(255, 255, 255, 0.06); }
  :deep(.el-tabs__item) {
    color: rgba(255, 255, 255, 0.55); font-size: 14px; height: 44px; line-height: 44px;
    &.is-active { color: #A5B4FC; font-weight: 500; }
    &:hover { color: rgba(255, 255, 255, 0.75); }
  }
  :deep(.el-tabs__active-bar) { background: linear-gradient(90deg, #6366F1, #818CF8); height: 3px; border-radius: 2px; }
}

.tab-header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }

.service-table {
  background: rgba(255, 255, 255, 0.04);
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  overflow: hidden;
  transition: border-color 0.3s;
  &:hover { border-color: rgba(99, 102, 241, 0.2); }

  .service-cell {
    display: flex; align-items: center; gap: 10px;
    .service-icon {
      width: 36px; height: 36px; border-radius: 8px;
      background: rgba(99, 102, 241, 0.12);
      display: flex; align-items: center; justify-content: center; color: #818CF8;
    }
    .service-info {
      display: flex; flex-direction: column;
      .service-name { font-weight: 500; font-size: 14px; color: rgba(255, 255, 255, 0.82); }
      .service-key { font-size: 12px; color: rgba(255, 255, 255, 0.4); font-family: monospace; }
    }
  }

  .service-url { font-size: 13px; color: #A5B4FC; text-decoration: none; &:hover { text-decoration: underline; } }
  .desc-text { font-size: 13px; color: rgba(255, 255, 255, 0.55); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .action-group { display: flex; align-items: center; justify-content: center; gap: 4px; }
}

.health-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
}

.health-card {
  display: flex; align-items: center; gap: 16px;
  padding: 20px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 12px;
  backdrop-filter: blur(12px);
  transition: all 0.3s;
  &:hover { border-color: rgba(99, 102, 241, 0.2); background: rgba(255, 255, 255, 0.06); }
}

.health-icon {
  width: 48px; height: 48px; border-radius: 12px;
  display: flex; align-items: center; justify-content: center;
  &.active { background: rgba(52, 211, 153, 0.15); color: #34D399; }
  &.inactive { background: rgba(148, 163, 184, 0.12); color: #94A3B8; }
  &.error { background: rgba(248, 113, 113, 0.12); color: #F87171; }
  &.maintenance { background: rgba(251, 191, 36, 0.12); color: #FBBF24; }
}

.health-info {
  display: flex; flex-direction: column; gap: 4px;
  .health-name { font-size: 14px; font-weight: 500; color: rgba(255, 255, 255, 0.85); }
  .health-status {
    font-size: 12px;
    &.active { color: #34D399; }
    &.inactive { color: #94A3B8; }
    &.error { color: #F87171; }
    &.maintenance { color: #FBBF24; }
  }
}

.empty-state {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 80px 0; color: rgba(255, 255, 255, 0.3);
  p { margin-top: 16px; font-size: 14px; }
}

:deep(.el-table) {
  --el-table-bg-color: transparent; --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.03); --el-table-header-text-color: rgba(255, 255, 255, 0.5);
  --el-table-text-color: rgba(255, 255, 255, 0.75); --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.06);
  &.el-table--striped .el-table__body tr.el-table__row--striped td.el-table__cell { background: rgba(255, 255, 255, 0.02); }
  .el-table__body tr:hover > td.el-table__cell { background: rgba(99, 102, 241, 0.06) !important; }
  &::before { display: none; }
}

:deep(.el-dialog) {
  --el-dialog-bg-color: rgba(20, 20, 40, 0.95); --el-dialog-border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08); backdrop-filter: blur(20px);
  .el-dialog__header { border-bottom: 1px solid rgba(255, 255, 255, 0.06); padding: 20px 24px; .el-dialog__title { color: #fff; font-weight: 600; } }
  .el-dialog__body { padding: 24px; }
  .el-dialog__footer { border-top: 1px solid rgba(255, 255, 255, 0.06); padding: 16px 24px; }
}

:deep(.el-form-item__label) { color: rgba(255, 255, 255, 0.55); }
:deep(.el-input__wrapper), :deep(.el-select .el-input__wrapper) {
  background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px; box-shadow: none !important;
  &:hover { border-color: rgba(99, 102, 241, 0.25); }
  &.is-focus { border-color: rgba(99, 102, 241, 0.4); }
}
:deep(.el-input__inner) { color: rgba(255, 255, 255, 0.82); &::placeholder { color: rgba(255, 255, 255, 0.3); } }
:deep(.el-button--primary) { --el-button-bg-color: rgba(99, 102, 241, 0.85); --el-button-border-color: rgba(99, 102, 241, 0.6); --el-button-hover-bg-color: #818CF8; --el-button-hover-border-color: #818CF8; }
:deep(.el-button:not(.el-button--primary):not(.el-button--danger)) {
  --el-button-bg-color: rgba(255, 255, 255, 0.06); --el-button-border-color: rgba(255, 255, 255, 0.08);
  --el-button-text-color: rgba(255, 255, 255, 0.6);
  --el-button-hover-bg-color: rgba(99, 102, 241, 0.12); --el-button-hover-border-color: rgba(99, 102, 241, 0.3); --el-button-hover-text-color: #A5B4FC;
}
:deep(.el-tag--dark) { border: none; }
:deep(.el-switch.is-checked .el-switch__core) { background: rgba(99, 102, 241, 0.85); border-color: rgba(99, 102, 241, 0.85); }

@media (max-width: 767px) {
  .page-header { flex-direction: column; align-items: flex-start; gap: 12px; .el-button { width: 100%; } }
  .service-table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; }
}

:deep(.el-table__body td) {
  font-size: 13px;
  padding: 6px 0;
  color: rgba(255, 255, 255, 0.82);
}
:deep(.el-table__body td) {
  font-size: 13px;
  padding: 6px 0;
  color: rgba(255, 255, 255, 0.82);
}
</style>
