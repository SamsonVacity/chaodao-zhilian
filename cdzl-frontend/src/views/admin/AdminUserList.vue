<!--
  管理后台 — 用户管理
  包含：用户列表、搜索筛选、分页、创建/编辑/删除、状态切换
-->
<template>
  <div class="admin-user-list">
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title">用户管理</h2>
        <span class="user-count">共 {{ total }} 个用户</span>
      </div>
      <el-button type="primary" @click="showCreateDialog = true">
        <el-icon><Plus /></el-icon>
        创建用户
      </el-button>
    </div>

    <!-- 搜索筛选栏 -->
    <div class="filter-bar">
      <el-input
        v-model="filters.search"
        placeholder="搜索用户名 / 邮箱 / 昵称"
        clearable
        :prefix-icon="Search"
        class="search-input"
        @input="handleSearch"
        @keyup.enter="handleSearch"
        @clear="handleSearch"
      />
      <el-select
        v-model="filters.role"
        placeholder="角色筛选"
        clearable
        class="filter-select"
        @change="handleSearch"
      >
        <el-option label="管理员" value="admin" />
        <el-option label="维护者" value="maintainer" />
        <el-option label="高级用户" value="senior" />
        <el-option label="普通用户" value="user" />
        <el-option label="访客" value="guest" />
      </el-select>
      <el-select
        v-model="filters.isActive"
        placeholder="状态筛选"
        clearable
        class="filter-select"
        @change="handleSearch"
      >
        <el-option label="已激活" :value="true" />
        <el-option label="已禁用" :value="false" />
      </el-select>
      <el-button type="primary" @click="handleSearch">
        <el-icon><Search /></el-icon>
        搜索
      </el-button>
    </div>

    <!-- 用户表格 -->
    <el-table
      v-loading="loading"
      :data="userList"
      class="user-table"
      empty-text="暂无用户数据"
      stripe
    >
      <el-table-column label="用户" min-width="180">
        <template #default="{ row }">
          <div class="user-cell">
            <el-avatar :size="32" :src="row.avatar || defaultAvatar">
              <template #default>
                <span class="avatar-fallback">{{ getInitial(row.nickname || row.username) }}</span>
              </template>
            </el-avatar>
            <div class="user-info">
              <span class="user-name">{{ row.nickname || row.username }}</span>
              <span class="user-email">{{ row.email }}</span>
            </div>
          </div>
        </template>
      </el-table-column>

      <el-table-column label="角色" width="100">
        <template #default="{ row }">
          <el-tag :color="getRoleColor(row.role)" effect="dark" size="small" style="color:#fff;border:none;">
            {{ getRoleLabel(row.role) }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column label="状态" width="80">
        <template #default="{ row }">
          <el-switch
            v-model="row.isActive"
            size="small"
            @change="(val: boolean) => handleToggleStatus(row, val)"
          />
        </template>
      </el-table-column>

      <el-table-column label="最后登录" width="150">
        <template #default="{ row }">
          <span class="time-text">{{ row.lastLoginAt ? formatTime(row.lastLoginAt) : '从未登录' }}</span>
        </template>
      </el-table-column>

      <el-table-column label="注册时间" width="150">
        <template #default="{ row }">
          <span class="time-text">{{ formatTime(row.createdAt) }}</span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="140" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" size="small" class="action-btn" @click="openEditDialog(row)">
            <el-icon><Edit /></el-icon> 编辑
          </el-button>
          <el-popconfirm
            title="确定要删除该用户吗？此操作不可恢复"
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

    <!-- 分页 -->
    <div class="pagination-bar">
      <el-pagination
        v-model:current-page="filters.page"
        v-model:page-size="filters.limit"
        :total="total"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        @size-change="handleSearch"
        @current-change="fetchUsers"
      />
    </div>

    <!-- 编辑用户弹窗 -->
    <el-dialog v-model="editDialogVisible" title="编辑用户" width="500px" destroy-on-close>
      <el-form :model="editForm" label-width="80px">
        <el-form-item label="昵称">
          <el-input v-model="editForm.nickname" placeholder="用户昵称" />
        </el-form-item>
        <el-form-item label="角色">
          <el-select v-model="editForm.role" style="width:100%">
            <el-option label="管理员" value="admin" />
            <el-option label="维护者" value="maintainer" />
            <el-option label="高级用户" value="senior" />
            <el-option label="普通用户" value="user" />
            <el-option label="访客" value="guest" />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-switch v-model="editForm.isActive" active-text="正常" inactive-text="禁用" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>

    <!-- 创建用户弹窗 -->
    <el-dialog v-model="showCreateDialog" title="创建用户" width="500px" destroy-on-close>
      <el-form ref="createFormRef" :model="createForm" :rules="createRules" label-width="80px">
        <el-form-item label="用户名" prop="username">
          <el-input v-model="createForm.username" placeholder="登录用户名" />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="createForm.email" placeholder="user@example.com" />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input v-model="createForm.password" type="password" show-password placeholder="至少6位" />
        </el-form-item>
        <el-form-item label="昵称">
          <el-input v-model="createForm.nickname" placeholder="可选" />
        </el-form-item>
        <el-form-item label="角色">
          <el-select v-model="createForm.role" style="width:100%">
            <el-option label="管理员" value="admin" />
            <el-option label="维护者" value="maintainer" />
            <el-option label="高级用户" value="senior" />
            <el-option label="普通用户" value="user" />
            <el-option label="访客" value="guest" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCreateDialog = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="handleCreate">创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Search, User as UserIcon, Edit, Delete } from '@element-plus/icons-vue'
import { useDebounceFn } from '@vueuse/core'
import {
  getAdminUsers, updateAdminUser, updateAdminUserStatus, deleteAdminUser,
  type AdminUser
} from '@/api/admin'
import adminRequest from '@/api/admin'

// 预设默认头像
const defaultAvatar = 'https://api.dicebear.com/7.x/initials/svg?backgroundColor=6366f1&textColor=ffffff&fontSize=40'
const getInitial = (name: string) => name ? name.charAt(0).toUpperCase() : '?'

const loading = ref(false)
const saving = ref(false)
const creating = ref(false)
const userList = ref<AdminUser[]>([])
const total = ref(0)

const filters = reactive({
  search: '',
  role: '' as string,
  isActive: undefined as boolean | undefined,
  page: 1,
  limit: 20,
})

const roleLabels: Record<string, string> = {
  admin: '管理员', maintainer: '维护者', senior: '高级用户', user: '普通用户', guest: '访客',
}
const getRoleLabel = (role: string) => roleLabels[role] || role
const getRoleColor = (role: string) => {
  const map: Record<string, string> = { admin: '#f56c6c', maintainer: '#e6a23c', senior: '#409eff', user: '#67c23a', guest: '#909399' }
  return map[role] || '#909399'
}

const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

const fetchUsers = async () => {
  loading.value = true
  try {
    const res: any = await getAdminUsers({
      search: filters.search || undefined,
      role: filters.role || undefined,
      isActive: filters.isActive,
      page: filters.page,
      limit: filters.limit,
    })
    // adminRequest 响应拦截器已解包 TransformInterceptor，res 就是实际数据体
    // 后端返回格式：{ data: [...users], total, page, limit }
    let users: AdminUser[] = []
    let count = 0

    if (Array.isArray(res)) {
      users = res
      count = res.length
    } else if (res && typeof res === 'object') {
      const rawData = res.data ?? res.items ?? res.users ?? []
      users = Array.isArray(rawData) ? rawData : []
      count = res.total ?? res.count ?? users.length
    }

    userList.value = users
    total.value = count
  } catch (err: any) {
    console.error('[AdminUserList] 获取用户列表失败:', err?.message || err)
    ElMessage.error(err?.response?.data?.message || '获取用户列表失败')
    userList.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

const handleSearch = useDebounceFn(() => {
  filters.page = 1
  fetchUsers()
}, 300)

const handleToggleStatus = async (user: AdminUser, val: boolean) => {
  try {
    await updateAdminUserStatus(user.id, val)
    ElMessage.success(`用户已${val ? '启用' : '禁用'}`)
  } catch {
    user.isActive = !val
  }
}

// 编辑
const editDialogVisible = ref(false)
const editingUser = ref<AdminUser | null>(null)
const editForm = reactive({ nickname: '', role: '', isActive: true })

const openEditDialog = (user: AdminUser) => {
  editingUser.value = user
  editForm.nickname = user.nickname || ''
  editForm.role = user.role
  editForm.isActive = user.isActive
  editDialogVisible.value = true
}

const handleSave = async () => {
  if (!editingUser.value) return
  saving.value = true
  try {
    await updateAdminUser(editingUser.value.id, {
      nickname: editForm.nickname,
      role: editForm.role,
      isActive: editForm.isActive,
    })
    ElMessage.success('用户信息已更新')
    editDialogVisible.value = false
    fetchUsers()
  } catch (err) {
    console.error('更新失败', err)
  } finally {
    saving.value = false
  }
}

// 创建
const showCreateDialog = ref(false)
const createFormRef = ref()
const createForm = reactive({ username: '', email: '', password: '', nickname: '', role: 'user' })
const createRules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  email: [{ required: true, message: '请输入邮箱', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }, { min: 6, message: '至少6位', trigger: 'blur' }],
}

const handleCreate = async () => {
  creating.value = true
  try {
    await adminRequest.post('/admin/users', createForm)
    ElMessage.success('用户创建成功')
    showCreateDialog.value = false
    Object.assign(createForm, { username: '', email: '', password: '', nickname: '', role: 'user' })
    fetchUsers()
  } catch (err) {
    console.error('创建失败', err)
  } finally {
    creating.value = false
  }
}

const handleDelete = async (user: AdminUser) => {
  try {
    await deleteAdminUser(user.id)
    ElMessage.success('用户已删除')
    fetchUsers()
  } catch (err) {
    console.error('删除失败', err)
  }
}

onMounted(fetchUsers)
</script>

<style lang="scss" scoped>
.admin-user-list {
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

    .user-count {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.35);
    }
  }
}

// ========================================
// 搜索筛选栏 — 磨砂卡片
// ========================================
.filter-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 16px 20px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(12px);
  animation: slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;
  transition: border-color 0.3s;

  &:hover {
    border-color: rgba(99, 102, 241, 0.2);
  }

  .search-input { width: 280px; }
  .filter-select { width: 140px; }
}

// ========================================
// 用户表格 — 磨砂卡片
// ========================================
.user-table {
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

  .user-cell {
    display: flex;
    align-items: center;
    gap: 10px;

    .user-info {
      display: flex;
      flex-direction: column;

      .user-name { font-weight: 500; font-size: 14px; color: rgba(255, 255, 255, 0.82); }
      .user-email { font-size: 12px; color: rgba(255, 255, 255, 0.4); }
    }
  }

  .avatar-fallback {
    font-size: 14px;
    font-weight: 600;
    color: #fff;
  }

  .time-text { font-size: 13px; color: rgba(255, 255, 255, 0.55); }

  .action-btn {
    font-size: 13px;
    font-weight: 500;
  }
}

// ========================================
// 分页栏
// ========================================
.pagination-bar {
  display: flex;
  justify-content: flex-end;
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

:deep(.el-pagination) {
  --el-pagination-bg-color: rgba(255, 255, 255, 0.04);
  --el-pagination-text-color: rgba(255, 255, 255, 0.5);
  --el-pagination-button-bg-color: rgba(255, 255, 255, 0.06);
  --el-pagination-hover-color: #A5B4FC;
  --el-pagination-button-disabled-bg-color: rgba(255, 255, 255, 0.03);

  .el-pager li {
    background: rgba(255, 255, 255, 0.06);
    color: rgba(255, 255, 255, 0.5);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 8px;

    &.is-active {
      background: rgba(99, 102, 241, 0.2);
      color: #A5B4FC;
      border-color: rgba(99, 102, 241, 0.3);
    }
  }

  .el-pagination__sizes .el-input__wrapper,
  .el-pagination__jump .el-input__wrapper {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.08);
  }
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

  .filter-bar {
    flex-direction: column;
    .search-input { width: 100%; }
    .filter-select { width: 100%; }
    .el-button { width: 100%; }
  }

  .user-table {
    display: block;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }

  .pagination-bar {
    justify-content: center;
  }
}
</style>
