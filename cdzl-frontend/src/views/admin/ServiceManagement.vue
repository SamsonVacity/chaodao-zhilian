<!--
  管理后台 — 服务管理
  包含：服务注册/编辑/删除、状态切换（在线/离线/维护/异常）
-->
<template>
  <div class="service-management">
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title">服务管理</h2>
        <span class="service-count">共 {{ services.length }} 个服务</span>
      </div>
      <el-button type="primary" @click="openCreateDialog">
        <el-icon><Plus /></el-icon>
        注册服务
      </el-button>
    </div>

    <!-- 服务列表 -->
    <el-table v-loading="loading" :data="services" class="service-table" empty-text="暂无服务数据" stripe>
      <el-table-column label="服务" min-width="180">
        <template #default="{ row }">
          <div class="service-cell">
            <div class="service-icon">
              <el-icon :size="20"><Monitor /></el-icon>
            </div>
            <div class="service-info">
              <span class="service-name">{{ row.displayName || row.name }}</span>
              <code class="service-key">{{ row.name }}</code>
            </div>
          </div>
        </template>
      </el-table-column>

      <el-table-column label="状态" width="90" align="center">
        <template #default="{ row }">
          <el-tag
            :type="statusType(row.status)"
            size="small"
            effect="dark"
          >
            {{ statusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column label="描述" min-width="150" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="desc-text">{{ row.description || '—' }}</span>
        </template>
      </el-table-column>

      <el-table-column label="访问地址" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <a :href="row.url" target="_blank" class="service-url">{{ row.url }}</a>
        </template>
      </el-table-column>

      <el-table-column label="内网地址" min-width="150" show-overflow-tooltip>
        <template #default="{ row }">
          <code class="internal-url">{{ row.internalEndpoint || '—' }}</code>
        </template>
      </el-table-column>

      <el-table-column label="星辰" width="70" align="center">
        <template #default="{ row }">
          <el-switch
            v-model="row.showOnStar"
            size="small"
            @change="handleStarToggle(row)"
          />
        </template>
      </el-table-column>

      <el-table-column label="操作" width="160" fixed="right" align="center">
        <template #default="{ row }">
          <div class="action-group">
          <el-button link type="primary" size="small" @click="openEditDialog(row)">
            <el-icon><Edit /></el-icon> 编辑
          </el-button>
          <el-dropdown trigger="click" @command="(cmd: string) => handleStatusChange(row, cmd)">
            <el-button link type="warning" size="small">
              <el-icon><ArrowDown /></el-icon> 状态
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="active">在线</el-dropdown-item>
                <el-dropdown-item command="inactive">离线</el-dropdown-item>
                <el-dropdown-item command="maintenance">维护中</el-dropdown-item>
                <el-dropdown-item command="error">异常</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-popconfirm
            title="确定要删除该服务吗？"
            confirm-button-text="删除"
            cancel-button-text="取消"
            confirm-button-type="danger"
            @confirm="handleDelete(row)"
          >
            <template #reference>
              <el-button link type="danger" size="small">
                <el-icon><Delete /></el-icon> 删除
              </el-button>
            </template>
          </el-popconfirm>
          </div>
        </template>
      </el-table-column>
    </el-table>

    <!-- 创建/编辑服务弹窗 -->
    <el-dialog
      v-model="dialogVisible"
      :title="isEditing ? '编辑服务' : '注册服务'"
      width="560px"
      destroy-on-close
    >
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
        <el-form-item label="图标URL">
          <el-input v-model="form.iconUrl" placeholder="图标地址（可选）" />
        </el-form-item>
        <el-form-item label="排序权重">
          <el-input-number v-model="form.sortOrder" :min="0" :max="999" />
        </el-form-item>
        <el-divider content-position="left">星辰展示设置</el-divider>
        <el-form-item label="星辰展示">
          <el-switch v-model="form.showOnStar" />
          <span style="margin-left:8px;font-size:12px;color:#909399;">在首页星辰中展示此服务</span>
        </el-form-item>
        <template v-if="form.showOnStar">
          <el-form-item label="展示图标">
            <el-input v-model="form.starIcon" placeholder="emoji 图标，如 ⚛️" style="width:120px" />
          </el-form-item>
          <el-form-item label="展示副标题">
            <el-input v-model="form.starSubtitle" placeholder="如 Quantum Core Engine" />
          </el-form-item>
          <el-form-item label="主色">
            <el-color-picker v-model="form.starColor" />
          </el-form-item>
          <el-form-item label="副色">
            <el-color-picker v-model="form.starColor2" />
          </el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">
          {{ isEditing ? '保存' : '注册' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Edit, Delete, Monitor, ArrowDown } from '@element-plus/icons-vue'
import {
  getAdminServices, createService, updateService, updateServiceStatus, deleteService,
  type AdminService
} from '@/api/admin'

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
  iconUrl: '',
  sortOrder: 0,
  showOnStar: false,
  starIcon: '',
  starSubtitle: '',
  starColor: '#60a5fa',
  starColor2: '#3b82f6',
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

const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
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
  Object.assign(form, { name: '', displayName: '', description: '', url: '', internalEndpoint: '', healthCheckUrl: '', iconUrl: '', sortOrder: 0, showOnStar: false, starIcon: '', starSubtitle: '', starColor: '#60a5fa', starColor2: '#3b82f6' })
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
    iconUrl: service.iconUrl || '',
    sortOrder: service.sortOrder,
    showOnStar: service.showOnStar || false,
    starIcon: service.starIcon || '',
    starSubtitle: service.starSubtitle || '',
    starColor: service.starColor || '#60a5fa',
    starColor2: service.starColor2 || '#3b82f6',
  })
  dialogVisible.value = true
}

const handleSave = async () => {
  saving.value = true
  try {
    if (isEditing.value) {
      await updateService(editingId.value, {
        displayName: form.displayName,
        description: form.description,
        url: form.url,
        internalEndpoint: form.internalEndpoint,
        healthCheckUrl: form.healthCheckUrl,
        iconUrl: form.iconUrl,
        sortOrder: form.sortOrder,
        showOnStar: form.showOnStar,
        starIcon: form.starIcon,
        starSubtitle: form.starSubtitle,
        starColor: form.starColor,
        starColor2: form.starColor2,
      })
      ElMessage.success('服务已更新')
    } else {
      await createService({
        name: form.name,
        displayName: form.displayName,
        description: form.description,
        url: form.url,
        internalEndpoint: form.internalEndpoint,
        healthCheckUrl: form.healthCheckUrl,
        iconUrl: form.iconUrl,
        sortOrder: form.sortOrder,
        showOnStar: form.showOnStar,
        starIcon: form.starIcon,
        starSubtitle: form.starSubtitle,
        starColor: form.starColor,
        starColor2: form.starColor2,
      })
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

const handleStarToggle = async (service: AdminService) => {
  try {
    await updateService(service.id, { showOnStar: service.showOnStar })
    ElMessage.success(service.showOnStar ? '已在星辰展示' : '已从星辰隐藏')
  } catch (err) {
    console.error('更新星辰展示失败', err)
    service.showOnStar = !service.showOnStar // 回滚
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
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

// ========================================
// 页面标题栏
// ========================================
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;

  .header-left {
    display: flex;
    align-items: baseline;
    gap: 12px;

    .page-title {
      font-size: 20px;
      font-weight: 700;
      color: #fff;
      margin: 0;
    }

    .service-count {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.35);
    }
  }
}

// ========================================
// 服务表格 — 磨砂卡片
// ========================================
.service-table {
  background: rgba(255, 255, 255, 0.04);
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  overflow: hidden;
  animation: slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: 80ms;
  transition: border-color 0.3s;

  &:hover {
    border-color: rgba(99, 102, 241, 0.2);
  }

  .service-cell {
    display: flex;
    align-items: center;
    gap: 10px;

    .service-icon {
      width: 36px;
      height: 36px;
      border-radius: 8px;
      background: rgba(99, 102, 241, 0.12);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #818CF8;
    }

    .service-info {
      display: flex;
      flex-direction: column;

      .service-name { font-weight: 500; font-size: 14px; color: rgba(255, 255, 255, 0.82); }
      .service-key { font-size: 12px; color: rgba(255, 255, 255, 0.4); font-family: monospace; }
    }
  }

  .service-url {
    font-size: 13px;
    color: #A5B4FC;
    text-decoration: none;

    &:hover { text-decoration: underline; }
  }

  .internal-url {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
    font-family: monospace;
  }

  .desc-text { font-size: 13px; color: rgba(255, 255, 255, 0.55); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .time-text { font-size: 13px; color: rgba(255, 255, 255, 0.55); }

  .action-group {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }
}

// ========================================
// Element Plus 深色覆盖
// ========================================
:deep(.el-table) {
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.03);
  --el-table-header-text-color: rgba(255, 255, 255, 0.5);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.06);
  --el-table-current-row-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-expanded-cell-bg-color: transparent;

  &.el-table--striped .el-table__body tr.el-table__row--striped td.el-table__cell {
    background: rgba(255, 255, 255, 0.02);
  }

  .el-table__body tr:hover > td.el-table__cell {
    background: rgba(99, 102, 241, 0.06) !important;
  }

  &::before { display: none; }
}

:deep(.el-dialog) {
  --el-dialog-bg-color: rgba(20, 20, 40, 0.95);
  --el-dialog-border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(20px);

  .el-dialog__header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    padding: 20px 24px;

    .el-dialog__title {
      color: #fff;
      font-weight: 600;
    }
  }

  .el-dialog__body {
    padding: 24px;
  }

  .el-dialog__footer {
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    padding: 16px 24px;
  }
}

:deep(.el-form-item__label) {
  color: rgba(255, 255, 255, 0.55);
}

:deep(.el-input__wrapper),
:deep(.el-select .el-input__wrapper) {
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  box-shadow: none !important;
  transition: border-color 0.2s;

  &:hover {
    border-color: rgba(99, 102, 241, 0.25);
  }

  &.is-focus {
    border-color: rgba(99, 102, 241, 0.4);
  }
}

:deep(.el-input__inner) {
  color: rgba(255, 255, 255, 0.82);

  &::placeholder {
    color: rgba(255, 255, 255, 0.3);
  }
}

:deep(.el-input__prefix .el-icon) {
  color: rgba(255, 255, 255, 0.35);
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

:deep(.el-tag--dark) {
  border: none;
}

:deep(.el-switch.is-checked .el-switch__core) {
  background: rgba(99, 102, 241, 0.85);
  border-color: rgba(99, 102, 241, 0.85);
}

:deep(.el-divider__text) {
  background: rgba(10, 10, 26, 0.95);
  color: rgba(255, 255, 255, 0.45);
}

:deep(.el-divider) {
  border-color: rgba(255, 255, 255, 0.08);
}

:deep(.el-input-number) {
  --el-input-number-bg-color: rgba(255, 255, 255, 0.06);
  --el-input-number-border-color: rgba(255, 255, 255, 0.08);

  .el-input-number__decrease,
  .el-input-number__increase {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.6);

    &:hover {
      color: #A5B4FC;
    }
  }
}

:deep(.el-color-picker) {
  --el-color-picker-border-color: rgba(255, 255, 255, 0.08);
}

:deep(.el-popper) {
  --el-bg-color-overlay: rgba(20, 20, 40, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(20px);

  .el-dropdown-menu__item {
    color: rgba(255, 255, 255, 0.75);

    &:hover {
      background: rgba(99, 102, 241, 0.12);
      color: #A5B4FC;
    }
  }
}

// ========================================
// 动画
// ========================================
@keyframes slideUp {
  from {
    opacity: 0;
    transform: translateY(16px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .page-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;

    .header-left {
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;

      .page-title { font-size: 18px; }
    }

    .el-button { width: 100%; }
  }

  .service-table {
    display: block;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
}
</style>
