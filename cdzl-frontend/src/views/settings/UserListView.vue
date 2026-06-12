<!--
  用户管理页（旧版入口 /settings/users）
  包含：用户列表、搜索筛选、分页、编辑弹窗、删除确认
-->
<template>
  <div class="user-list-page">
    <!-- 页面标题 -->
    <div class="page-header">
      <div class="header-left">
        <h2>
          <el-icon><User /></el-icon>
          用户管理
        </h2>
        <p class="subtitle">管理系统用户、角色和权限</p>
      </div>
      <div class="header-actions">
        <el-button type="primary" @click="openCreateDialog">
          <el-icon><Plus /></el-icon>
          新增用户
        </el-button>
        <el-button circle :icon="Refresh" :loading="loading" @click="fetchUsers" />
      </div>
    </div>

    <!-- Tab 切换 -->
    <el-tabs v-model="activeTab" class="page-tabs">
      <!-- 用户列表 -->
      <el-tab-pane label="用户列表" name="users">
        <!-- 搜索筛选栏 -->
        <div class="filter-bar">
          <el-input
            v-model="filters.keyword"
            placeholder="搜索用户名 / 邮箱 / 昵称"
            clearable
            :prefix-icon="Search"
            class="search-input"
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
            <el-option
              v-for="(label, role) in UserRoleLabels"
              :key="role"
              :label="label"
              :value="role"
            />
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
          <el-table-column label="用户" min-width="220">
            <template #default="{ row }">
              <div class="user-cell">
                <el-avatar :size="36" :icon="UserFilled" :src="row.avatar" />
                <div class="user-info">
                  <span class="user-name">
                    {{ row.nickname || row.username }}
                    <el-tag v-if="currentUser?.id === row.id" size="small" type="info" class="me-tag">我</el-tag>
                  </span>
                  <span class="user-email">{{ row.email }}</span>
                </div>
              </div>
            </template>
          </el-table-column>

          <el-table-column prop="username" label="用户名" width="130" />

          <el-table-column label="角色" width="130">
            <template #default="{ row }">
              <el-tag
                :color="getRoleColor(row.role)"
                effect="dark"
                size="small"
                style="color: #fff; border: none;"
              >
                {{ UserRoleLabels[row.role as UserRole] || row.role }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag :type="row.isActive ? 'success' : 'danger'" effect="light" size="small">
                {{ row.isActive ? '正常' : '禁用' }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column label="最后登录" width="170">
            <template #default="{ row }">
              <span class="time-text">{{ row.lastLoginAt ? formatTime(row.lastLoginAt) : '从未登录' }}</span>
            </template>
          </el-table-column>

          <el-table-column label="注册时间" width="170">
            <template #default="{ row }">
              <span class="time-text">{{ formatTime(row.createdAt) }}</span>
            </template>
          </el-table-column>

          <el-table-column label="操作" width="200" fixed="right">
            <template #default="{ row }">
              <div class="action-btns">
                <el-button link type="primary" size="small" @click="openEditDialog(row)">
                  <el-icon><Edit /></el-icon>
                  编辑
                </el-button>
                <el-button
                  link
                  type="primary"
                  size="small"
                  @click="$router.push(`/settings/permissions?userId=${row.id}`)"
                >
                  <el-icon><Lock /></el-icon>
                  权限
                </el-button>
                <el-popconfirm
                  v-if="currentUser?.id !== row.id"
                  title="确定要删除该用户吗？此操作不可恢复"
                  confirm-button-text="删除"
                  cancel-button-text="取消"
                  confirm-button-type="danger"
                  @confirm="handleDelete(row)"
                >
                  <template #reference>
                    <el-button link type="danger" size="small">
                      <el-icon><Delete /></el-icon>
                    </el-button>
                  </template>
                </el-popconfirm>
              </div>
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
            @current-change="handleSearch"
          />
        </div>
      </el-tab-pane>

      <!-- 角色分布 -->
      <el-tab-pane label="角色分布" name="roles">
        <div class="role-stats">
          <div v-for="(label, role) in UserRoleLabels" :key="role" class="role-stat-card">
            <div class="role-stat-icon" :style="{ background: getRoleColor(role) }">
              <el-icon><User /></el-icon>
            </div>
            <div class="role-stat-info">
              <span class="role-stat-label">{{ label }}</span>
              <span class="role-stat-count">{{ getRoleCount(role) }} 人</span>
            </div>
          </div>
        </div>
      </el-tab-pane>

      <!-- 操作日志 -->
      <el-tab-pane label="操作日志" name="logs">
        <div class="coming-soon">
          <el-icon :size="48"><Document /></el-icon>
          <p>操作日志功能开发中...</p>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 编辑用户弹窗 -->
    <el-dialog
      v-model="editDialogVisible"
      title="编辑用户"
      width="500px"
      destroy-on-close
    >
      <el-form
        ref="editFormRef"
        :model="editForm"
        :rules="editRules"
        label-width="80px"
        label-position="right"
      >
        <el-form-item label="昵称">
          <el-input v-model="editForm.nickname" placeholder="用户昵称" />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-select v-model="editForm.role" style="width: 100%">
            <el-option
              v-for="(label, role) in UserRoleLabels"
              :key="role"
              :label="label"
              :value="role"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="状态">
          <el-switch
            v-model="editForm.isActive"
            active-text="正常"
            inactive-text="禁用"
          />
        </el-form-item>
      </el-form>

      <div class="dialog-summary">
        <p><strong>用户名：</strong>{{ editingUser?.username }}</p>
        <p><strong>邮箱：</strong>{{ editingUser?.email }}</p>
        <p><strong>注册时间：</strong>{{ editingUser ? formatTime(editingUser.createdAt) : '' }}</p>
      </div>

      <template #footer>
        <el-button @click="editDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>

    <!-- 新增用户弹窗 -->
    <el-dialog
      v-model="createDialogVisible"
      title="新增用户"
      width="500px"
      destroy-on-close
    >
      <el-form
        ref="createFormRef"
        :model="createForm"
        :rules="createRules"
        label-width="80px"
        label-position="right"
      >
        <el-form-item label="用户名" prop="username">
          <el-input v-model="createForm.username" placeholder="登录用户名" />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="createForm.email" placeholder="用户邮箱" />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input v-model="createForm.password" type="password" show-password placeholder="登录密码" />
        </el-form-item>
        <el-form-item label="昵称">
          <el-input v-model="createForm.nickname" placeholder="用户昵称（可选）" />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-select v-model="createForm.role" style="width: 100%">
            <el-option
              v-for="(label, role) in UserRoleLabels"
              :key="role"
              :label="label"
              :value="role"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="handleCreate">创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import {
  User, UserFilled, Search, Edit, Lock, Delete, Refresh, Document, Plus
} from '@element-plus/icons-vue'
import { getUsers, updateUser, deleteUser, UserRole, UserRoleLabels, type UserInfo } from '@/api/users'
import { createUser } from '@/api/users'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const currentUser = computed(() => authStore.user)
const activeTab = ref('users')

const loading = ref(false)
const saving = ref(false)
const userList = ref<UserInfo[]>([])
const total = ref(0)

const filters = reactive({
  keyword: '',
  role: '' as string,
  isActive: undefined as boolean | undefined,
  page: 1,
  limit: 20,
})

const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return d.toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  })
}

const getRoleColor = (role: string) => {
  const map: Record<string, string> = {
    [UserRole.ADMIN]: '#f56c6c',
    [UserRole.MAINTAINER]: '#e6a23c',
    [UserRole.SENIOR]: '#409eff',
    [UserRole.USER]: '#67c23a',
    [UserRole.GUEST]: '#909399',
  }
  return map[role] || '#909399'
}

const getRoleCount = (role: string) => {
  return userList.value.filter(u => u.role === role).length
}

const fetchUsers = async () => {
  loading.value = true
  try {
    const response = await getUsers({
      keyword: filters.keyword || undefined,
      role: (filters.role as UserRole) || undefined,
      isActive: filters.isActive,
      page: filters.page,
      limit: filters.limit,
    }) as any
    // 后端 TransformInterceptor 包装: { code, data: { items, meta }, message }
    // request 拦截器返回 response.data → { code, data: { items, meta }, message }
    const payload = response?.data ?? response
    userList.value = payload?.items || payload?.data || []
    total.value = payload?.meta?.total || payload?.total || 0
  } catch (err) {
    console.error('获取用户列表失败', err)
  } finally {
    loading.value = false
  }
}

const handleSearch = () => {
  filters.page = 1
  fetchUsers()
}

// 编辑
const editDialogVisible = ref(false)
const editingUser = ref<UserInfo | null>(null)
const editForm = reactive({
  nickname: '',
  role: '' as string,
  isActive: true,
})
const editFormRef = ref()
const editRules = {
  role: [{ required: true, message: '请选择角色', trigger: 'change' }],
}

const openEditDialog = (user: UserInfo) => {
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
    await updateUser(editingUser.value.id, {
      nickname: editForm.nickname,
      role: editForm.role as UserRole,
      isActive: editForm.isActive,
    })
    ElMessage.success('用户信息已更新')
    editDialogVisible.value = false
    fetchUsers()
  } catch (err) {
    console.error('更新用户失败', err)
  } finally {
    saving.value = false
  }
}

const handleDelete = async (user: UserInfo) => {
  try {
    await deleteUser(user.id)
    ElMessage.success('用户已删除')
    fetchUsers()
  } catch (err) {
    console.error('删除用户失败', err)
  }
}

// 新增用户
const createDialogVisible = ref(false)
const creating = ref(false)
const createFormRef = ref()
const createForm = reactive({
  username: '',
  email: '',
  password: '',
  nickname: '',
  role: UserRole.USER as string,
})
const createRules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { min: 3, max: 50, message: '用户名长度 3-50 个字符', trigger: 'blur' },
  ],
  email: [
    { required: true, message: '请输入邮箱', trigger: 'blur' },
    { type: 'email', message: '请输入有效邮箱', trigger: 'blur' },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, message: '密码至少 6 个字符', trigger: 'blur' },
  ],
  role: [{ required: true, message: '请选择角色', trigger: 'change' }],
}

const openCreateDialog = () => {
  createForm.username = ''
  createForm.email = ''
  createForm.password = ''
  createForm.nickname = ''
  createForm.role = UserRole.USER
  createDialogVisible.value = true
}

const handleCreate = async () => {
  if (!createFormRef.value) return
  const valid = await createFormRef.value.validate().catch(() => false)
  if (!valid) return

  creating.value = true
  try {
    await createUser({
      username: createForm.username,
      email: createForm.email,
      password: createForm.password,
      role: createForm.role as UserRole,
      nickname: createForm.nickname || undefined,
    })
    ElMessage.success('用户创建成功')
    createDialogVisible.value = false
    fetchUsers()
  } catch (err) {
    console.error('创建用户失败', err)
  } finally {
    creating.value = false
  }
}

onMounted(fetchUsers)
</script>

<style lang="scss" scoped>
.user-list-page {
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
    align-items: center;
    gap: 12px;
  }
}

// Tab 样式
.page-tabs {
  :deep(.el-tabs__header) {
    margin-bottom: 20px;
  }

  :deep(.el-tabs__nav-wrap) {
    &::after {
      background: rgba(255, 255, 255, 0.06);
    }
  }

  :deep(.el-tabs__item) {
    color: rgba(255, 255, 255, 0.55);
    font-size: 14px;
    height: 44px;
    line-height: 44px;

    &.is-active {
      color: #A5B4FC;
      font-weight: 500;
    }

    &:hover {
      color: rgba(255, 255, 255, 0.75);
    }
  }

  :deep(.el-tabs__active-bar) {
    background: linear-gradient(90deg, #6366F1, #818CF8);
    height: 3px;
    border-radius: 2px;
  }
}

// 角色统计卡片
.role-stats {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
}

.role-stat-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 12px;
  backdrop-filter: blur(12px);
  transition: all 0.3s;

  &:hover {
    border-color: rgba(99, 102, 241, 0.2);
    background: rgba(255, 255, 255, 0.06);
  }
}

.role-stat-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 20px;
}

.role-stat-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.role-stat-label {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.85);
  font-weight: 500;
}

.role-stat-count {
  font-size: 24px;
  font-weight: 700;
  color: #fff;
}

// 占位内容
.coming-soon {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 0;
  color: rgba(255, 255, 255, 0.3);

  p {
    margin-top: 16px;
    font-size: 14px;
  }
}

.filter-bar {
  display: flex;
  gap: 12px;
  margin-bottom: 20px;
  flex-wrap: wrap;

  .search-input {
    width: 300px;
  }

  .filter-select {
    width: 150px;
  }
}

.user-table {
  background: rgba(255, 255, 255, 0.05);
  border-radius: 8px;
  overflow: hidden;

  .user-cell {
    display: flex;
    align-items: center;
    gap: 12px;

    .user-info {
      display: flex;
      flex-direction: column;

      .user-name {
        font-weight: 500;
        font-size: 14px;
        color: rgba(255, 255, 255, 0.85);
        display: flex;
        align-items: center;
        gap: 6px;

        .me-tag {
          font-size: 11px;
        }
      }

      .user-email {
        font-size: 12px;
        color: rgba(255, 255, 255, 0.55);
      }
    }
  }

  .time-text {
    font-size: 13px;
    color: var(--text-regular);
  }

  .action-btns {
    display: flex;
    gap: 4px;
    align-items: center;
  }
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

.dialog-summary {
  margin-top: 16px;
  padding: 12px;
  background: var(--bg-color);
  border-radius: 6px;
  font-size: 13px;
  color: var(--text-regular);

  p {
    margin-bottom: 6px;
  }
}

:deep(.el-table__body td) {
  font-size: 13px;
  padding: 6px 0;
  color: rgba(255, 255, 255, 0.82);
}
</style>
