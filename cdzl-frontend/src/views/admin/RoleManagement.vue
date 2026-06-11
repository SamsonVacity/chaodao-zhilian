<!--
  管理后台 — 角色管理
  包含：角色 CRUD、权限标识编辑、排序、启用/禁用
-->
<template>
  <div class="role-management">
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title">角色管理</h2>
        <span class="role-count">共 {{ roles.length }} 个角色</span>
      </div>
      <el-button type="primary" @click="openCreateDialog">
        <el-icon><Plus /></el-icon>
        创建角色
      </el-button>
    </div>

    <!-- 角色列表 -->
    <el-table v-loading="loading" :data="roles" class="role-table" empty-text="暂无角色数据" stripe>
      <el-table-column label="角色" min-width="180">
        <template #default="{ row }">
          <div class="role-cell">
            <span class="role-name">{{ row.displayName }}</span>
            <code class="role-key">{{ row.name }}</code>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="description" label="描述" min-width="200">
        <template #default="{ row }">
          <span class="desc-text">{{ row.description || '—' }}</span>
        </template>
      </el-table-column>

      <el-table-column label="权限" min-width="240">
        <template #default="{ row }">
          <div class="perm-tags">
            <el-tag
              v-for="perm in (row.permissions || []).slice(0, 5)"
              :key="perm"
              size="small"
              effect="plain"
              class="perm-tag"
            >
              {{ perm }}
            </el-tag>
            <el-tag
              v-if="(row.permissions || []).length > 5"
              size="small"
              type="info"
              effect="plain"
            >
              +{{ row.permissions.length - 5 }}
            </el-tag>
            <span v-if="!row.permissions?.length" class="no-perms">无权限</span>
          </div>
        </template>
      </el-table-column>

      <el-table-column label="排序" width="80" prop="sortOrder" />

      <el-table-column label="状态" width="80">
        <template #default="{ row }">
          <el-tag :type="row.isActive ? 'success' : 'danger'" size="small">
            {{ row.isActive ? '启用' : '禁用' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column label="创建时间" width="160">
        <template #default="{ row }">
          <span class="time-text">{{ formatTime(row.createdAt) }}</span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="160" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" size="small" class="action-btn" @click="openEditDialog(row)">
            <el-icon><Edit /></el-icon> 编辑
          </el-button>
          <el-popconfirm
            title="确定要删除该角色吗？"
            confirm-button-text="删除"
            cancel-button-text="取消"
            confirm-button-type="danger"
            @confirm="handleDelete(row)"
          >
            <template #reference>
              <el-button link type="danger" size="small" class="action-btn">
                <el-icon><Delete /></el-icon> 删除
              </el-button>
            </template>
          </el-popconfirm>
        </template>
      </el-table-column>
    </el-table>

    <!-- 创建/编辑角色弹窗 -->
    <el-dialog
      v-model="dialogVisible"
      :title="isEditing ? '编辑角色' : '创建角色'"
      width="560px"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item label="角色标识" prop="name">
          <el-input v-model="form.name" placeholder="英文标识，如 editor" :disabled="isEditing" />
        </el-form-item>
        <el-form-item label="显示名称" prop="displayName">
          <el-input v-model="form.displayName" placeholder="如 编辑者" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="2" placeholder="角色描述（可选）" />
        </el-form-item>
        <el-form-item label="权限列表">
          <div class="perm-editor">
            <div class="perm-input-row">
              <el-input
                v-model="newPerm"
                placeholder="输入权限标识，如 user:read"
                size="small"
                @keyup.enter="addPerm"
              />
              <el-button size="small" type="primary" @click="addPerm" :disabled="!newPerm.trim()">
                添加
              </el-button>
            </div>
            <div class="perm-list" v-if="form.permissions.length">
              <el-tag
                v-for="(perm, idx) in form.permissions"
                :key="idx"
                closable
                size="small"
                @close="form.permissions.splice(idx, 1)"
                class="perm-tag"
              >
                {{ perm }}
              </el-tag>
            </div>
            <span v-else class="no-perms-hint">暂无权限，添加权限标识</span>
          </div>
        </el-form-item>
        <el-form-item label="排序权重">
          <el-input-number v-model="form.sortOrder" :min="0" :max="999" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="form.isActive" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">
          {{ isEditing ? '保存' : '创建' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Edit, Delete } from '@element-plus/icons-vue'
import { getRoles, createRole, updateRole, deleteRole, type Role } from '@/api/admin'

const loading = ref(false)
const saving = ref(false)
const roles = ref<Role[]>([])
const dialogVisible = ref(false)
const isEditing = ref(false)
const editingId = ref('')
const newPerm = ref('')

const form = reactive({
  name: '',
  displayName: '',
  description: '',
  permissions: [] as string[],
  sortOrder: 0,
  isActive: true,
})

const rules = {
  name: [{ required: true, message: '请输入角色标识', trigger: 'blur' }],
  displayName: [{ required: true, message: '请输入显示名称', trigger: 'blur' }],
}

const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

const fetchRoles = async () => {
  loading.value = true
  try {
    const res = await getRoles() as any
    roles.value = Array.isArray(res) ? res : (res.data || [])
  } catch (err) {
    console.error('获取角色列表失败', err)
  } finally {
    loading.value = false
  }
}

const openCreateDialog = () => {
  isEditing.value = false
  editingId.value = ''
  Object.assign(form, { name: '', displayName: '', description: '', permissions: [], sortOrder: 0, isActive: true })
  dialogVisible.value = true
}

const openEditDialog = (role: Role) => {
  isEditing.value = true
  editingId.value = role.id
  Object.assign(form, {
    name: role.name,
    displayName: role.displayName,
    description: role.description || '',
    permissions: [...(role.permissions || [])],
    sortOrder: role.sortOrder,
    isActive: role.isActive,
  })
  dialogVisible.value = true
}

const addPerm = () => {
  const perm = newPerm.value.trim()
  if (perm && !form.permissions.includes(perm)) {
    form.permissions.push(perm)
  }
  newPerm.value = ''
}

const handleSave = async () => {
  saving.value = true
  try {
    if (isEditing.value) {
      await updateRole(editingId.value, {
        displayName: form.displayName,
        description: form.description,
        permissions: form.permissions,
        sortOrder: form.sortOrder,
        isActive: form.isActive,
      })
      ElMessage.success('角色已更新')
    } else {
      await createRole({
        name: form.name,
        displayName: form.displayName,
        description: form.description,
        permissions: form.permissions,
        sortOrder: form.sortOrder,
        isActive: form.isActive,
      })
      ElMessage.success('角色已创建')
    }
    dialogVisible.value = false
    fetchRoles()
  } catch (err) {
    console.error('保存失败', err)
  } finally {
    saving.value = false
  }
}

const handleDelete = async (role: Role) => {
  try {
    await deleteRole(role.id)
    ElMessage.success('角色已删除')
    fetchRoles()
  } catch (err) {
    console.error('删除失败', err)
  }
}

onMounted(fetchRoles)
</script>

<style lang="scss" scoped>
.role-management {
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

    .role-count {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.35);
    }
  }
}

// ========================================
// 角色表格 — 磨砂卡片
// ========================================
.role-table {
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

  .role-cell {
    display: flex;
    flex-direction: column;
    gap: 2px;

    .role-name { font-weight: 500; font-size: 14px; color: rgba(255, 255, 255, 0.82); }
    .role-key { font-size: 12px; color: rgba(255, 255, 255, 0.4); font-family: monospace; }
  }

  .desc-text { font-size: 13px; color: rgba(255, 255, 255, 0.55); }
  .time-text { font-size: 13px; color: rgba(255, 255, 255, 0.55); }

  .action-btn {
    font-size: 13px;
    font-weight: 500;
  }

  .perm-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;

    .perm-tag { font-size: 11px; }
    .no-perms { font-size: 12px; color: rgba(255, 255, 255, 0.4); font-style: italic; }
  }
}

// ========================================
// 权限编辑器
// ========================================
.perm-editor {
  width: 100%;

  .perm-input-row {
    display: flex;
    gap: 8px;
    margin-bottom: 8px;
  }

  .perm-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .no-perms-hint {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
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

  .role-table {
    display: block;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
}
</style>
