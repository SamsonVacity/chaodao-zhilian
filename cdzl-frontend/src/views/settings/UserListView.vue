<!--
  用户管理页（旧版入口 /settings/users）
  包含：用户列表、搜索筛选、分页、编辑弹窗、删除确认
-->
<template>
  <div class="user-list-page">
    <div class="page-header">
      <div class="header-left">
        <h2 class="page-title">
          <el-icon><User /></el-icon>
          用户管理
        </h2>
        <span class="user-count">共 {{ total }} 个用户</span>
      </div>
      <div class="header-right">
        <el-button type="primary" @click="$router.push('/settings/permissions')">
          <el-icon><Lock /></el-icon>
          权限管理
        </el-button>
      </div>
    </div>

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
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import {
  User, UserFilled, Search, Edit, Lock, Delete
} from '@element-plus/icons-vue'
import { getUsers, updateUser, deleteUser, UserRole, UserRoleLabels, type UserInfo } from '@/api/users'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const currentUser = computed(() => authStore.user)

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
    const data = response.data || response
    userList.value = data.items || data.data || []
    total.value = data.meta?.total || data.total || 0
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

onMounted(fetchUsers)
</script>

<style lang="scss" scoped>
.user-list-page {
  padding: 24px;
  max-width: 1400px;
  margin: 0 auto;
  min-height: 100vh;
  background: var(--bg-color);
}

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
      font-size: 22px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.85);
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
    }

    .user-count {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.55);
    }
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
