<!--
  管理后台 — 用户管理（含邀请码子标签）
  用户列表 + 邀请码管理 双视图切换
-->
<template>
  <div class="admin-user-list">
    <!-- 子标签切换 -->
    <div class="sub-tabs-bar">
      <button
        class="sub-tab"
        :class="{ active: activeSubTab === 'users' }"
        @click="switchSubTab('users')"
      >
        <el-icon><User /></el-icon>
        <span>用户列表</span>
        <span class="sub-tab-count" v-if="total > 0">{{ total }}</span>
      </button>
      <button
        class="sub-tab"
        :class="{ active: activeSubTab === 'invites' }"
        @click="switchSubTab('invites')"
      >
        <el-icon><Ticket /></el-icon>
        <span>邀请码管理</span>
      </button>
    </div>

    <!-- ========== 用户列表视图 ========== -->
    <template v-if="activeSubTab === 'users'">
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
          <el-option label="编辑者" value="editor" />
          <el-option label="高级用户" value="senior" />
          <el-option label="普通用户" value="user" />
          <el-option label="访客" value="guest" />
          <el-option label="VIP" value="vip" />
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
        <el-button
          class="clear-user-filters"
          :disabled="!filters.search && !filters.role && typeof filters.isActive !== 'boolean'"
          @click="clearUserFilters"
        >重置筛选</el-button>
      </div>

      <!-- 批量操作工具栏 -->
      <transition name="slide-fade">
        <div class="batch-bar" v-if="selectedUsers.length > 0">
          <div class="batch-info">
            <el-icon><CircleCheck /></el-icon>
            已选中 <strong>{{ selectedUsers.length }}</strong> 个用户
          </div>
          <div class="batch-actions">
            <el-button size="small" @click="handleBatchStatus(true)">
              <el-icon><CircleCheckFilled /></el-icon> 批量启用
            </el-button>
            <el-button size="small" @click="handleBatchStatus(false)">
              <el-icon><CircleCloseFilled /></el-icon> 批量禁用
            </el-button>
            <el-select
              v-model="batchRole"
              placeholder="修改角色"
              size="small"
              class="batch-role-select"
              @change="handleBatchRole"
            >
              <el-option label="管理员" value="admin" />
              <el-option label="维护者" value="maintainer" />
              <el-option label="编辑者" value="editor" />
              <el-option label="高级用户" value="senior" />
              <el-option label="普通用户" value="user" />
              <el-option label="访客" value="guest" />
              <el-option label="VIP" value="vip" />
            </el-select>
            <el-button size="small" type="danger" @click="handleBatchDelete">
              <el-icon><Delete /></el-icon> 批量删除
            </el-button>
            <el-button size="small" link @click="clearSelection">取消选择</el-button>
          </div>
        </div>
      </transition>

      <!-- 用户表格 -->
      <el-table
        v-loading="loading"
        :data="userList"
        class="user-table"
        empty-text="暂无用户数据"
        stripe
        @selection-change="handleSelectionChange"
        @row-click="handleRowClick"
        row-class-name="clickable-row"
      >
        <el-table-column type="selection" width="42" />

        <el-table-column label="用户" min-width="220">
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

        <el-table-column label="角色" width="110">
          <template #default="{ row }">
            <el-tag :color="getRoleColor(row.role)" effect="dark" size="small" style="color:#fff;border:none;">
              {{ getRoleLabel(row.role) }}
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column label="状态" width="80" align="center">
          <template #default="{ row }">
            <el-switch
              v-model="row.isActive"
              size="small"
              @change="(val: boolean) => handleToggleStatus(row, val)"
              @click.stop
            />
          </template>
        </el-table-column>

        <el-table-column label="最后登录" min-width="140">
          <template #default="{ row }">
            <span class="time-text">{{ row.lastLoginAt ? formatTime(row.lastLoginAt) : '从未登录' }}</span>
          </template>
        </el-table-column>

        <el-table-column label="注册时间" min-width="140">
          <template #default="{ row }">
            <span class="time-text">{{ formatTime(row.createdAt) }}</span>
          </template>
        </el-table-column>

        <el-table-column label="操作" width="140" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" class="action-btn" @click.stop="openEditDialog(row)">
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
                <el-button link type="danger" size="small" class="action-btn" @click.stop>
                  <el-icon><Delete /></el-icon> 删除
                </el-button>
              </template>
            </el-popconfirm>
          </template>
        </el-table-column>
      </el-table>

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
              <el-option label="编辑者" value="editor" />
              <el-option label="高级用户" value="senior" />
              <el-option label="普通用户" value="user" />
              <el-option label="访客" value="guest" />
              <el-option label="VIP" value="vip" />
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
              <el-option label="编辑者" value="editor" />
              <el-option label="高级用户" value="senior" />
              <el-option label="普通用户" value="user" />
              <el-option label="访客" value="guest" />
              <el-option label="VIP" value="vip" />
            </el-select>
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button @click="showCreateDialog = false">取消</el-button>
          <el-button type="primary" :loading="creating" @click="handleCreate">创建</el-button>
        </template>
      </el-dialog>
    </template>

    <!-- ========== 邀请码视图 ========== -->
    <template v-if="activeSubTab === 'invites'">
      <div class="page-header">
        <h2 class="page-title">邀请码管理</h2>
        <el-button type="primary" @click="openInviteCreateDialog">
          <el-icon><Plus /></el-icon> 生成邀请码
        </el-button>
      </div>

      <el-table :data="invites" v-loading="inviteLoading" stripe empty-text="暂无邀请码">
        <el-table-column prop="code" label="邀请码" width="140">
          <template #default="{ row }">
            <code class="invite-code">{{ row.code }}</code>
            <el-button type="primary" link size="small" @click="copyCode(row.code)">
              <el-icon><CopyDocument /></el-icon>
            </el-button>
          </template>
        </el-table-column>
        <el-table-column label="使用情况" width="120">
          <template #default="{ row }">
            {{ row.usedCount }} / {{ row.maxUses === 0 ? '∞' : row.maxUses }}
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.isActive ? 'success' : 'danger'" size="small">
              {{ row.isActive ? '启用' : '停用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="remark" label="备注" min-width="150" show-overflow-tooltip />
        <el-table-column label="过期时间" width="160">
          <template #default="{ row }">
            {{ row.expiresAt ? formatTime(row.expiresAt) : '永不过期' }}
          </template>
        </el-table-column>
        <el-table-column label="创建时间" width="160">
          <template #default="{ row }">
            {{ formatTime(row.createdAt) }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="140" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="toggleInviteStatus(row)">
              {{ row.isActive ? '停用' : '启用' }}
            </el-button>
            <el-popconfirm title="确定删除此邀请码？" @confirm="handleDeleteInvite(row.id)">
              <template #reference>
                <el-button link type="danger" size="small">删除</el-button>
              </template>
            </el-popconfirm>
          </template>
        </el-table-column>
      </el-table>

      <div class="pagination-bar" v-if="inviteTotal > 0">
        <el-pagination
          v-model:current-page="invitePage"
          :page-size="20"
          :total="inviteTotal"
          layout="total, prev, pager, next"
          @current-change="fetchInvites"
        />
      </div>

      <!-- 创建邀请码弹窗 -->
      <el-dialog v-model="inviteCreateVisible" title="生成邀请码" width="440px">
        <el-form :model="inviteCreateForm" label-width="80px">
          <el-form-item label="邀请码">
            <el-input v-model="inviteCreateForm.code" placeholder="留空自动生成" maxlength="32" />
            <div class="form-hint">8 位大写字母+数字，留空则随机生成</div>
          </el-form-item>
          <el-form-item label="使用次数">
            <el-input-number v-model="inviteCreateForm.maxUses" :min="0" :max="9999" />
            <span class="form-hint">0 = 不限制</span>
          </el-form-item>
          <el-form-item label="过期时间">
            <el-date-picker v-model="inviteCreateForm.expiresAt" type="datetime" placeholder="留空永不过期" format="YYYY-MM-DD HH:mm:ss" value-format="YYYY-MM-DDTHH:mm:ss" />
          </el-form-item>
          <el-form-item label="备注">
            <el-input v-model="inviteCreateForm.remark" placeholder="可选" maxlength="200" />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button @click="inviteCreateVisible = false">取消</el-button>
          <el-button type="primary" @click="handleCreateInvite" :loading="inviteCreating">生成</el-button>
        </template>
      </el-dialog>
    </template>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { parseApiError } from '@/utils/api-error'
import {
  Plus, Search, User as UserIcon, Edit, Delete,
  CircleCheck, CircleCheckFilled, CircleCloseFilled,
  Ticket, CopyDocument
} from '@element-plus/icons-vue'
import { useDebounceFn } from '@vueuse/core'
import {
  getAdminUsers, updateAdminUser, updateAdminUserStatus, deleteAdminUser,
  getInviteCodes, createInviteCode, updateInviteCode, deleteInviteCode,
  type AdminUser, type InviteCode
} from '@/api/admin'
import adminRequest from '@/api/admin'

const props = defineProps<{
  initialAction?: string | null
}>()

const router = useRouter()

// ===== 子标签 =====
const activeSubTab = ref<'users' | 'invites'>('users')

const switchSubTab = (tab: 'users' | 'invites') => {
  activeSubTab.value = tab
}

// 响应 initialAction 变化
watch(() => props.initialAction, (val) => {
  if (val === 'create') {
    activeSubTab.value = 'users'
    setTimeout(() => { showCreateDialog.value = true }, 100)
  } else if (val === 'invites') {
    activeSubTab.value = 'invites'
  }
}, { immediate: true })

// ===== 用户管理 =====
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

import { getRoleLabel, getRoleColor } from '@/utils/role'
import { formatTime } from '@/utils/format'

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
    ElMessage.error(parseApiError(err) || '获取用户列表失败')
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

const handleRowClick = (row: AdminUser) => {
  router.push({ name: 'AdminUserDetail', params: { id: row.id } })
}

const selectedUsers = ref<AdminUser[]>([])
const batchRole = ref('')

const handleSelectionChange = (val: AdminUser[]) => {
  selectedUsers.value = val
}

const clearSelection = () => {
  selectedUsers.value = []
}

const runWithConcurrency = async <T>(
  items: T[], fn: (item: T) => Promise<any>, concurrency = 5
): Promise<{ success: number; failed: number }> => {
  let success = 0, failed = 0
  const queue = [...items]
  const worker = async () => {
    while (queue.length > 0) {
      const item = queue.shift()!
      try { await fn(item); success++ } catch { failed++ }
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  await Promise.all(workers)
  return { success, failed }
}

const handleBatchStatus = async (isActive: boolean) => {
  if (!selectedUsers.value.length) return
  const action = isActive ? '启用' : '禁用'
  try {
    await ElMessageBox.confirm(`确定要${action}选中的 ${selectedUsers.value.length} 个用户吗？`, '批量操作', { type: 'warning' })
    const { success } = await runWithConcurrency(selectedUsers.value, (user) => updateAdminUserStatus(user.id, isActive))
    ElMessage.success(`已${action} ${success} 个用户`)
    selectedUsers.value = []
    fetchUsers()
  } catch {}
}

const handleBatchRole = async (role: string) => {
  if (!selectedUsers.value.length || !role) return
  const roleLabel = getRoleLabel(role)
  try {
    await ElMessageBox.confirm(`确定要将选中的 ${selectedUsers.value.length} 个用户角色改为「${roleLabel}」吗？`, '批量修改角色', { type: 'warning' })
    const { success } = await runWithConcurrency(selectedUsers.value, (user) => updateAdminUser(user.id, { role }))
    ElMessage.success(`已修改 ${success} 个用户角色为 ${roleLabel}`)
    batchRole.value = ''
    selectedUsers.value = []
    fetchUsers()
  } catch { batchRole.value = '' }
}

const handleBatchDelete = async () => {
  if (!selectedUsers.value.length) return
  try {
    await ElMessageBox.confirm(
      `确定要删除选中的 ${selectedUsers.value.length} 个用户吗？此操作不可恢复！`,
      '批量删除', { type: 'error', confirmButtonText: '删除', confirmButtonClass: 'el-button--danger' }
    )
    const { success } = await runWithConcurrency(selectedUsers.value, (user) => deleteAdminUser(user.id))
    ElMessage.success(`已删除 ${success} 个用户`)
    selectedUsers.value = []
    fetchUsers()
  } catch {}
}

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
  } catch (err) { console.error('更新失败', err) }
  finally { saving.value = false }
}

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
  } catch (err) { console.error('创建失败', err) }
  finally { creating.value = false }
}

const handleDelete = async (user: AdminUser) => {
  try {
    await deleteAdminUser(user.id)
    ElMessage.success('用户已删除')
    fetchUsers()
  } catch (err) { console.error('删除失败', err) }
}

// ===== 邀请码管理 =====
const inviteLoading = ref(false)
const invites = ref<InviteCode[]>([])
const inviteTotal = ref(0)
const invitePage = ref(1)

const inviteCreateVisible = ref(false)
const inviteCreating = ref(false)
const inviteCreateForm = reactive({
  code: '', maxUses: 1, expiresAt: '', remark: '',
})

const fetchInvites = async () => {
  inviteLoading.value = true
  try {
    const res = await getInviteCodes({ page: invitePage.value, pageSize: 20 })
    invites.value = res.data || []
    inviteTotal.value = res.total || 0
  } catch (err) {
    ElMessage.error(parseApiError(err) || '获取失败')
  } finally { inviteLoading.value = false }
}

const openInviteCreateDialog = () => {
  inviteCreateForm.code = ''
  inviteCreateForm.maxUses = 1
  inviteCreateForm.expiresAt = ''
  inviteCreateForm.remark = ''
  inviteCreateVisible.value = true
}

const handleCreateInvite = async () => {
  inviteCreating.value = true
  try {
    const res = await createInviteCode({
      code: inviteCreateForm.code || undefined,
      maxUses: inviteCreateForm.maxUses,
      expiresAt: inviteCreateForm.expiresAt || undefined,
      remark: inviteCreateForm.remark || undefined,
    })
    ElMessage.success(`邀请码已生成: ${res.code}`)
    inviteCreateVisible.value = false
    fetchInvites()
  } catch (err) { ElMessage.error(parseApiError(err) || '生成失败') }
  finally { inviteCreating.value = false }
}

const toggleInviteStatus = async (row: InviteCode) => {
  try {
    await updateInviteCode(row.id, { isActive: !row.isActive })
    ElMessage.success(row.isActive ? '已停用' : '已启用')
    fetchInvites()
  } catch (err) { ElMessage.error(parseApiError(err) || '操作失败') }
}

const handleDeleteInvite = async (id: number) => {
  try {
    await deleteInviteCode(id)
    ElMessage.success('已删除')
    fetchInvites()
  } catch (err) { ElMessage.error(parseApiError(err) || '删除失败') }
}

const copyCode = (code: string) => {
  navigator.clipboard.writeText(code)
  ElMessage.success('已复制')
}

onMounted(() => {
  fetchUsers()
  fetchInvites()
})

// 暴露方法给父组件
defineExpose({ switchSubTab })

function clearUserFilters() {
  Object.assign(filters, { search: '', role: '', isActive: undefined })
  handleSearch()
}
</script>

<style lang="scss" scoped>
.admin-user-list {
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
        font-size: 18px;
        font-weight: 600;
        color: rgba(255, 255, 255, 0.85);
        margin: 0;
      }

      .user-count {
        font-size: 13px;
        color: rgba(255, 255, 255, 0.55);
      }
    }

    .page-title {
      font-size: 18px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.85);
      margin: 0;
    }
  }

  .page-header {
    .page-title {
      font-size: 18px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.85);
      margin: 0;
    }
  }

  // ===== 子标签栏 =====
  .sub-tabs-bar {
    display: flex;
    gap: 4px;
    margin-bottom: 20px;
    background: rgba(255, 255, 255, 0.03);
    border-radius: 10px;
    padding: 4px;
    width: fit-content;
  }

  .sub-tab {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 18px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: rgba(255, 255, 255, 0.5);
    font-size: 13px;
    cursor: pointer;
    transition: all 0.2s;

    .el-icon { font-size: 15px; }

    &:hover {
      color: rgba(255, 255, 255, 0.75);
      background: rgba(255, 255, 255, 0.04);
    }

    &.active {
      background: rgba(99, 102, 241, 0.18);
      color: #A5B4FC;
      font-weight: 500;
    }

    .sub-tab-count {
      font-size: 11px;
      background: rgba(255, 255, 255, 0.08);
      color: rgba(255, 255, 255, 0.5);
      padding: 1px 6px;
      border-radius: 10px;
    }
  }

  .filter-bar {
    display: flex;
    gap: 12px;
    margin-bottom: 16px;
    flex-wrap: wrap;

    .search-input { width: 280px; }
    .filter-select { width: 140px; }
  }

  // ===== 批量操作栏 =====
  .batch-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 16px;
    margin-bottom: 12px;
    background: rgba(99, 102, 241, 0.1);
    border: 1px solid rgba(99, 102, 241, 0.25);
    border-radius: 10px;
    backdrop-filter: blur(8px);

    .batch-info {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: rgba(255, 255, 255, 0.7);
      white-space: nowrap;

      .el-icon { color: #A5B4FC; }
      strong { color: #A5B4FC; }
    }

    .batch-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .batch-role-select { width: 120px; }
  }

  // ===== 表格 =====
  .user-table {
    background: rgba(255, 255, 255, 0.05);
    border-radius: 8px;
    overflow: hidden;

    :deep(.clickable-row) { cursor: pointer; }

    .user-cell {
      display: flex;
      align-items: center;
      gap: 10px;

      .user-info {
        display: flex;
        flex-direction: column;
        .user-name { font-weight: 500; font-size: 14px; color: rgba(255, 255, 255, 0.85); }
        .user-email { font-size: 12px; color: rgba(255, 255, 255, 0.55); }
      }
    }

    .avatar-fallback { font-size: 14px; font-weight: 600; color: #fff; }
    .time-text { font-size: 13px; color: rgba(255, 255, 255, 0.75); }
    .action-btn { font-size: 13px; font-weight: 500; }
  }

  .pagination-bar {
    display: flex;
    justify-content: flex-end;
    margin-top: 16px;
  }

  // ===== 邀请码 =====
  .invite-code {
    font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
    font-size: 13px;
    color: #A5B4FC;
    background: rgba(99, 102, 241, 0.1);
    padding: 2px 8px;
    border-radius: 4px;
  }

  .form-hint {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
    margin-top: 4px;
  }
}

// ===== 批量栏动画 =====
.slide-fade-enter-active { transition: all 0.2s ease-out; }
.slide-fade-leave-active { transition: all 0.15s ease-in; }
.slide-fade-enter-from,
.slide-fade-leave-to { transform: translateY(-8px); opacity: 0; }

// ===== 表格深色 =====
::deep(.el-table) {
  background: transparent;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.04);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.65);
  font-size: 13px;

  .el-table__header th { font-weight: 500; font-size: 12px; }
}

// ===== 对话框 =====
::deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;

  .el-dialog__header { border-bottom: 1px solid rgba(255, 255, 255, 0.06); padding: 16px 24px; }
  .el-dialog__title { color: #fff; font-weight: 600; }
  .el-dialog__body { padding: 24px; }
  .el-form-item__label { color: rgba(255, 255, 255, 0.75); }
  .el-input__wrapper { background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.1); box-shadow: none; }
  .el-select__wrapper { background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.1); box-shadow: none; }
}

// ===== 移动端 =====
@media (max-width: 767px) {
  .admin-user-list {
    .sub-tabs-bar {
      width: 100%;
    }

    .sub-tab {
      flex: 1;
      justify-content: center;
      padding: 8px 12px;
      font-size: 12px;
    }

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
      .search-input, .filter-select, .el-button { width: 100%; }
    }

    .batch-bar {
      flex-direction: column;
      align-items: flex-start;

      .batch-actions {
        width: 100%;
        .el-button, .batch-role-select { flex: 1; }
      }
    }

    .user-table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .pagination-bar { justify-content: center; }
  }
}
</style>
