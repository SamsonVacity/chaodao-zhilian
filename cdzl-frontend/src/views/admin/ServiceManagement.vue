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
      <!-- 1. 服务 -->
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

      <!-- 2. 状态 -->
      <el-table-column label="状态" width="80" align="center">
        <template #default="{ row }">
          <el-tag :type="statusType(row.status)" size="small" effect="dark">
            {{ statusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>

      <!-- 3. 描述 -->
      <el-table-column label="描述" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="desc-text">{{ row.description || '—' }}</span>
        </template>
      </el-table-column>

      <!-- 4. 访问地址 -->
      <el-table-column label="访问地址" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <a v-if="row.url" :href="row.url" target="_blank" class="service-url">{{ row.url }}</a>
          <span v-else class="desc-text">—</span>
        </template>
      </el-table-column>

      <!-- 5. 内网地址 -->
      <el-table-column label="内网地址" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <code v-if="row.internalEndpoint" class="internal-url">{{ row.internalEndpoint }}</code>
          <span v-else class="desc-text">—</span>
        </template>
      </el-table-column>

      <!-- 6. 星辰 -->
      <el-table-column label="星辰" width="70" align="center">
        <template #default="{ row }">
          <el-switch v-model="row.showOnStar" size="small" @change="handleStarToggle(row)" />
        </template>
      </el-table-column>

      <!-- 7. 操作 -->
      <el-table-column label="操作" width="180" fixed="right" align="center">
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
  .page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 20px;

    .header-left {
      display: flex;
      align-items: baseline;
      gap: 12px;

      .page-title {
        font-size: 20px;
        font-weight: 600;
        color: rgba(255, 255, 255, 0.85);
        margin: 0;
      }

      .service-count {
        font-size: 13px;
        color: rgba(255, 255, 255, 0.55);
      }
    }
  }

  .service-table {
    background: rgba(255, 255, 255, 0.05);
    border-radius: 8px;
    overflow: hidden;

    .service-cell {
      display: flex;
      align-items: center;
      gap: 10px;

      .service-icon {
        width: 36px;
        height: 36px;
        border-radius: 8px;
        background: rgba(64, 158, 255, 0.1);
        display: flex;
        align-items: center;
        justify-content: center;
        color: #409eff;
      }

      .service-info {
        display: flex;
        flex-direction: column;

        .service-name { font-weight: 500; font-size: 14px; color: rgba(255, 255, 255, 0.85); }
        .service-key { font-size: 12px; color: rgba(255, 255, 255, 0.55); font-family: monospace; }
      }
    }

    .service-url {
      font-size: 13px;
      color: #409eff;
      text-decoration: none;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      display: block;

      &:hover { text-decoration: underline; }
    }

    .internal-url {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.55);
      font-family: monospace;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      display: block;
    }

    .desc-text { font-size: 13px; color: rgba(255, 255, 255, 0.75); }
    .time-text { font-size: 13px; color: rgba(255, 255, 255, 0.75); }

    .action-btn {
      font-size: 13px;
      font-weight: 500;
    }
  }
}
@media (max-width: 767px) {
  .service-management {
    .page-header { flex-direction: column; gap: 12px; align-items: flex-start; .el-button { width: 100%; } }
    .service-table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; }
  }
}
</style>
