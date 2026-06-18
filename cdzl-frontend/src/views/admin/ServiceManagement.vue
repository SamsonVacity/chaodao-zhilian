<!--
  管理后台 — 服务管理
  卡片形式展示服务列表和健康状态
-->
<template>
  <div class="service-management">
    <div class="page-header">
      <div>
        <h2><el-icon><Monitor /></el-icon> 服务管理</h2>
        <p class="subtitle">管理系统服务注册和状态</p>
      </div>
      <div class="header-actions">
        <el-button circle :icon="Refresh" :loading="loading" @click="fetchServices" />
        <el-button type="primary" @click="openCreateDialog">
          <el-icon><Plus /></el-icon> 注册服务
        </el-button>
      </div>
    </div>

    <!-- 状态概览 -->
    <div class="status-overview">
      <div class="overview-item">
        <span class="overview-count">{{ services.length }}</span>
        <span class="overview-label">总服务数</span>
      </div>
      <div class="overview-item active">
        <span class="overview-count">{{ statusCount('active') }}</span>
        <span class="overview-label">在线</span>
      </div>
      <div class="overview-item inactive">
        <span class="overview-count">{{ statusCount('inactive') }}</span>
        <span class="overview-label">离线</span>
      </div>
      <div class="overview-item maintenance">
        <span class="overview-count">{{ statusCount('maintenance') }}</span>
        <span class="overview-label">维护中</span>
      </div>
      <div class="overview-item error">
        <span class="overview-count">{{ statusCount('error') }}</span>
        <span class="overview-label">异常</span>
      </div>
    </div>

    <!-- 服务卡片网格 -->
    <div v-loading="loading" class="services-grid">
      <div v-for="svc in services" :key="svc.id" class="service-card" :class="svc.status">
        <!-- 卡片头部：图标 + 状态 -->
        <div class="card-header">
          <div class="card-icon" :class="svc.status">
            <el-icon :size="24"><Monitor /></el-icon>
          </div>
          <div class="card-status">
            <span class="status-dot" :class="svc.status"></span>
            <span class="status-text" :class="svc.status">{{ statusLabel(svc.status) }}</span>
          </div>
        </div>

        <!-- 卡片内容 -->
        <div class="card-content">
          <h3 class="card-title">{{ svc.displayName || svc.name }}</h3>
          <code class="card-key">{{ svc.name }}</code>
          <p class="card-desc">{{ svc.description || '暂无描述' }}</p>
          <a v-if="svc.url" :href="svc.url" target="_blank" class="card-url">
            <el-icon><Link /></el-icon>
            {{ svc.url }}
          </a>
        </div>

        <!-- 卡片操作 -->
        <div class="card-actions">
          <el-button text size="small" @click="openEditDialog(svc)">
            <el-icon><Edit /></el-icon> 编辑
          </el-button>
          <el-dropdown trigger="click" @command="(cmd: string) => handleStatusChange(svc, cmd)">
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
          <el-popconfirm title="确定要删除该服务吗？" confirm-button-text="删除" cancel-button-text="取消" confirm-button-type="danger" @confirm="handleDelete(svc)">
            <template #reference>
              <el-button text size="small" type="danger">
                <el-icon><Delete /></el-icon> 删除
              </el-button>
            </template>
          </el-popconfirm>
        </div>
      </div>

      <!-- 空状态 -->
      <div v-if="!loading && services.length === 0" class="empty-state">
        <el-icon :size="48"><Monitor /></el-icon>
        <p>暂无服务数据</p>
        <el-button type="primary" @click="openCreateDialog">
          <el-icon><Plus /></el-icon> 注册第一个服务
        </el-button>
      </div>
    </div>

    <!-- 注册/编辑弹窗 -->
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
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Edit, Delete, Monitor, Refresh, Link, Switch } from '@element-plus/icons-vue'
import { getAdminServices, createService, updateService, updateServiceStatus, deleteService, type AdminService } from '@/api/admin'

const loading = ref(false)
const saving = ref(false)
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

const statusCount = (status: string) => {
  return services.value.filter(s => s.status === status).length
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

  .subtitle {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.45);
    margin: 0;
  }

  .header-actions {
    display: flex;
    gap: 8px;
  }
}

.status-overview {
  display: flex;
  gap: 16px;
  margin-bottom: 24px;
  flex-wrap: wrap;

  .overview-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 16px 24px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.07);
    border-radius: 12px;
    backdrop-filter: blur(12px);
    min-width: 100px;

    .overview-count {
      font-size: 28px;
      font-weight: 700;
      color: rgba(255, 255, 255, 0.85);
      line-height: 1.2;
    }

    .overview-label {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.55);
      margin-top: 4px;
    }

    &.active .overview-count { color: #34D399; }
    &.inactive .overview-count { color: #94A3B8; }
    &.maintenance .overview-count { color: #FBBF24; }
    &.error .overview-count { color: #F87171; }
  }
}

.services-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 20px;
  min-height: 200px;
}

.service-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 16px;
  padding: 20px;
  backdrop-filter: blur(12px);
  transition: all 0.3s ease;
  display: flex;
  flex-direction: column;

  &:hover {
    border-color: rgba(99, 102, 241, 0.25);
    background: rgba(255, 255, 255, 0.06);
    transform: translateY(-2px);
  }

  &.active { border-left: 3px solid #34D399; }
  &.inactive { border-left: 3px solid #94A3B8; }
  &.maintenance { border-left: 3px solid #FBBF24; }
  &.error { border-left: 3px solid #F87171; }
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 16px;
}

.card-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;

  &.active { background: rgba(52, 211, 153, 0.15); color: #34D399; }
  &.inactive { background: rgba(148, 163, 184, 0.12); color: #94A3B8; }
  &.error { background: rgba(248, 113, 113, 0.12); color: #F87171; }
  &.maintenance { background: rgba(251, 191, 36, 0.12); color: #FBBF24; }
}

.card-status {
  display: flex;
  align-items: center;
  gap: 6px;

  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;

    &.active { background: #34D399; box-shadow: 0 0 8px rgba(52, 211, 153, 0.5); }
    &.inactive { background: #94A3B8; }
    &.error { background: #F87171; box-shadow: 0 0 8px rgba(248, 113, 113, 0.5); }
    &.maintenance { background: #FBBF24; box-shadow: 0 0 8px rgba(251, 191, 36, 0.5); }
  }

  .status-text {
    font-size: 13px;
    font-weight: 500;

    &.active { color: #34D399; }
    &.inactive { color: #94A3B8; }
    &.error { color: #F87171; }
    &.maintenance { color: #FBBF24; }
  }
}

.card-content {
  flex: 1;
  margin-bottom: 16px;

  .card-title {
    font-size: 16px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.9);
    margin: 0 0 4px;
  }

  .card-key {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
    font-family: monospace;
    display: block;
    margin-bottom: 8px;
  }

  .card-desc {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.55);
    margin: 0 0 12px;
    line-height: 1.5;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .card-url {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: #A5B4FC;
    text-decoration: none;
    word-break: break-all;

    &:hover {
      text-decoration: underline;
    }
  }
}

.card-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.empty-state {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 20px;
  color: rgba(255, 255, 255, 0.3);

  p {
    margin: 16px 0 20px;
    font-size: 14px;
  }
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

    .header-actions {
      width: 100%;

      .el-button { flex: 1; }
    }
  }

  .status-overview {
    flex-wrap: wrap;

    .overview-item {
      flex: 1;
      min-width: 80px;
      padding: 12px 16px;

      .overview-count { font-size: 22px; }
    }
  }

  .services-grid {
    grid-template-columns: 1fr;
  }
}
</style>
