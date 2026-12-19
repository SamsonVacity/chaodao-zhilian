<template>
  <div class="role-management">
    <div class="page-header">
      <div class="header-left">
        <h2><el-icon><User /></el-icon>角色管理</h2>
        <p class="subtitle">管理系统角色和权限配置</p>
      </div>
      <el-button circle aria-label="刷新角色列表" :icon="Refresh" :loading="loading" @click="fetchRoles" />
      <el-button type="primary" @click="openCreateDialog">
        <el-icon><Plus /></el-icon>创建角色
      </el-button>
    </div>

    <el-alert v-if="rolesFailed" type="error" :closable="false" show-icon title="无法读取角色配置，请刷新重试。" />
    <el-tabs v-else v-model="activeTab" class="page-tabs">
      <el-tab-pane label="角色列表" name="roles">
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
            <template #default="{ row }"><span class="desc-text">{{ row.description || '—' }}</span></template>
          </el-table-column>
          <el-table-column label="权限" min-width="240">
            <template #default="{ row }">
              <div class="perm-tags">
                <el-tag v-for="perm in (row.permissions || []).slice(0, 5)" :key="perm" size="small" effect="plain" class="perm-tag" :title="perm">{{ permLabel(perm) }}</el-tag>
                <el-tag v-if="(row.permissions || []).length > 5" size="small" type="info" effect="plain">+{{ row.permissions.length - 5 }}</el-tag>
                <span v-if="!row.permissions?.length" class="no-perms">无权限</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="排序" width="80" prop="sortOrder" />
          <el-table-column label="状态" width="80">
            <template #default="{ row }">
              <el-tag :type="row.isActive ? 'success' : 'danger'" size="small">{{ row.isActive ? '启用' : '禁用' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="创建时间" width="160">
            <template #default="{ row }"><span class="time-text">{{ formatTime(row.createdAt) }}</span></template>
          </el-table-column>
          <el-table-column label="操作" width="160" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="openEditDialog(row)"><el-icon><Edit /></el-icon> 编辑</el-button>
              <el-popconfirm title="确定要删除该角色吗？" confirm-button-text="删除" cancel-button-text="取消" confirm-button-type="danger" @confirm="handleDelete(row)">
                <template #reference>
                  <el-button link type="danger" size="small"><el-icon><Delete /></el-icon> 删除</el-button>
                </template>
              </el-popconfirm>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="权限矩阵" name="matrix">
        <div v-if="loading" class="empty-matrix" role="status">正在读取权限配置…</div>
        <div class="permission-matrix" v-else-if="roles.length > 0 && allPermissions.length > 0">
          <div class="matrix-tools">
            <el-input v-model="permissionQuery" clearable aria-label="筛选权限" placeholder="搜索权限名称或标识" />
            <el-checkbox v-model="differencesOnly">只看配置差异</el-checkbox>
            <span role="status">{{ visiblePermissions.length }} / {{ allPermissions.length }} 项</span>
          </div>
          <p class="matrix-note">仅对比角色直接配置的权限标识。通配符 * 单独列出，不推算实际访问权限。</p>
          <div v-if="visiblePermissions.length" class="matrix-table-wrap" tabindex="0" role="region" aria-label="角色权限对照表">
            <table class="matrix-table">
              <thead>
                <tr>
                  <th scope="col">权限</th>
                  <th v-for="role in roles" :key="role.id" scope="col">
                    <button class="matrix-edit" type="button" :aria-label="`编辑角色 ${role.displayName}`" @click="openEditDialog(role)">
                      {{ role.displayName }} <el-icon><Edit /></el-icon>
                    </button>
                    <small v-if="!role.isActive">已禁用</small>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="perm in visiblePermissions" :key="perm">
                  <th scope="row" class="perm-name">{{ permLabel(perm) }}<code v-if="permLabel(perm) !== perm">{{ perm }}</code></th>
                  <td v-for="role in roles" :key="role.id" class="perm-check" :aria-label="role.permissions?.includes(perm) ? '已配置' : '未配置'">
                    <el-icon v-if="role.permissions?.includes(perm)" class="check-icon"><Check /></el-icon>
                    <span v-else class="no-check">—</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="empty-matrix">没有符合条件的权限
            <el-button link type="primary" @click="permissionQuery = ''; differencesOnly = false">清除筛选</el-button>
          </div>
        </div>
        <div v-else class="empty-matrix">暂无权限数据</div>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="dialogVisible" :title="isEditing ? '编辑角色' : '创建角色'" width="min(560px, 96vw)" destroy-on-close :close-on-click-modal="false" :show-close="!saving" :close-on-press-escape="!saving">
      <el-form ref="formRef" :disabled="saving" :model="form" :rules="rules" label-width="90px">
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
              <el-input v-model="newPerm" placeholder="输入权限标识，如 user:read" size="small" @keyup.enter="addPerm" />
              <el-button size="small" type="primary" @click="addPerm" :disabled="!newPerm.trim()">添加</el-button>
            </div>
            <div class="perm-list" v-if="form.permissions.length">
              <el-tag v-for="(perm, idx) in form.permissions" :key="idx" closable size="small" :title="perm" @close="form.permissions.splice(idx, 1)">{{ permLabel(perm) }}</el-tag>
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
        <el-button :disabled="saving" @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">{{ isEditing ? '保存' : '创建' }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Edit, Delete, User, Refresh, Check } from '@element-plus/icons-vue'
import { getRoles, createRole, updateRole, deleteRole, type Role } from '@/api/admin'

const loading = ref(false)
const saving = ref(false)
const activeTab = ref('roles')
const roles = ref<Role[]>([])
const dialogVisible = ref(false)
const isEditing = ref(false)
const editingId = ref('')
const newPerm = ref('')
const formRef = ref<import('element-plus').FormInstance>()
const permissionQuery = ref('')
const differencesOnly = ref(false)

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

// 权限翻译映射
const permLabelMap: Record<string, string> = {
  '*': '全部权限',
  'read:all': '查看全部',
  'read:public': '查看公开内容',
  'read:own': '查看自身内容',
  'write:all': '编辑全部',
  'write:own': '编辑自身内容',
  'write:modules': '编辑模块',
  'write:content': '编辑内容',
  'publish:content': '发布内容',
  'delete:all': '删除全部',
  'manage:tokens': '管理令牌',
  'manage:channels': '管理渠道',
  'manage:users': '管理用户',
  'manage:roles': '管理角色',
  'manage:services': '管理服务',
  'use:advanced': '使用高级功能',
  'use:premium': '使用高级服务',
  'user:read': '查看用户',
  'user:write': '编辑用户',
  'user:delete': '删除用户',
  'role:read': '查看角色',
  'role:write': '编辑角色',
  'role:delete': '删除角色',
  'service:read': '查看服务',
  'service:write': '编辑服务',
  'service:delete': '删除服务',
  'token:read': '查看令牌',
  'token:write': '编辑令牌',
  'token:delete': '删除令牌',
  'channel:read': '查看渠道',
  'channel:write': '编辑渠道',
  'channel:delete': '删除渠道',
  'model:read': '查看模型',
  'model:write': '编辑模型',
  'model:delete': '删除模型',
  'audit:read': '查看审计日志',
  'settings:read': '查看设置',
  'settings:write': '编辑设置',
}

const permLabel = (perm: string) => {
  if (permLabelMap[perm]) return permLabelMap[perm]
  // 尝试智能翻译：将冒号分隔的格式转为中文
  const parts = perm.split(':')
  if (parts.length === 2) {
    const actionMap: Record<string, string> = { read: '查看', write: '编辑', delete: '删除', manage: '管理', use: '使用' }
    const resourceMap: Record<string, string> = {
      user: '用户', role: '角色', service: '服务', token: '令牌', channel: '渠道',
      model: '模型', content: '内容', module: '模块', permission: '权限', setting: '设置',
    }
    const action = actionMap[parts[0]] || parts[0]
    const resource = resourceMap[parts[1]] || parts[1]
    return `${action}${resource}`
  }
  return perm
}

const allPermissions = computed(() => {
  const perms = new Set<string>()
  roles.value.forEach(r => (r.permissions || []).forEach(p => perms.add(p)))
  return Array.from(perms).sort()
})

const visiblePermissions = computed(() => {
  const term = permissionQuery.value.trim().toLowerCase()
  return allPermissions.value.filter(perm => {
    if (term && !`${perm} ${permLabel(perm)}`.toLowerCase().includes(term)) return false
    if (!differencesOnly.value) return true
    const first = !!roles.value[0]?.permissions?.includes(perm)
    return roles.value.some(role => !!role.permissions?.includes(perm) !== first)
  })
})

const formatTime = (dateStr: string) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

const rolesFailed = ref(false)
let latestRead = 0
const fetchRoles = async () => {
  const current = ++latestRead
  loading.value = true
  rolesFailed.value = false
  try {
    const res: unknown = await getRoles()
    if (current !== latestRead) return
    const list = res && typeof res === 'object' && 'data' in res ? res.data : res
    if (!Array.isArray(list) || !list.every(role => role && typeof role === 'object' &&
      role.id != null && (role.permissions == null || (Array.isArray(role.permissions) &&
        role.permissions.every((item: unknown) => typeof item === 'string'))))) {
      throw new Error('角色配置格式异常')
    }
    roles.value = list
  } catch {
    if (current !== latestRead) return
    roles.value = []
    rolesFailed.value = true
  } finally {
    if (current === latestRead) loading.value = false
  }
}

const openCreateDialog = () => {
  isEditing.value = false
  editingId.value = ''
  Object.assign(form, { name: '', displayName: '', description: '', permissions: [], sortOrder: 0, isActive: true })
  newPerm.value = ''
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
  newPerm.value = ''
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
  if (saving.value || !formRef.value) return
  if (newPerm.value.trim()) {
    ElMessage.warning('请先添加或清空尚未确认的权限标识')
    return
  }
  if (!await formRef.value.validate().catch(() => false) || saving.value) return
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
/* 与其它管理页一致：铺满内容区，不再限宽居中（宽屏两侧留白、左边线也对不齐） */
.role-management { width: 100%; }

.page-header {
  display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px;
  h2 { font-size: 20px; font-weight: 600; color: #fff; display: flex; align-items: center; gap: 8px; margin: 0 0 8px; }
  .subtitle { font-size: 14px; color: rgba(255, 255, 255, 0.45); margin: 0; }
}

.page-tabs {
  :deep(.el-tabs__header) { margin-bottom: 20px; }
  :deep(.el-tabs__nav-wrap)::after { background: rgba(255, 255, 255, 0.06); }
  :deep(.el-tabs__item) { color: rgba(255, 255, 255, 0.55); font-size: 14px; height: 44px; line-height: 44px; &.is-active { color: #A5B4FC; font-weight: 500; } &:hover { color: rgba(255, 255, 255, 0.75); } }
  :deep(.el-tabs__active-bar) { background: linear-gradient(90deg, #6366F1, #818CF8); height: 3px; border-radius: 2px; }
}


.role-table {
  background: rgba(255, 255, 255, 0.04); border-radius: 14px; border: 1px solid rgba(255, 255, 255, 0.07); backdrop-filter: blur(12px); overflow: hidden;
  .role-cell { display: flex; flex-direction: column; gap: 2px; .role-name { font-weight: 500; font-size: 14px; color: rgba(255, 255, 255, 0.82); } .role-key { font-size: 12px; color: rgba(255, 255, 255, 0.4); font-family: monospace; } }
  .desc-text, .time-text { font-size: 13px; color: rgba(255, 255, 255, 0.55); }
  .perm-tags { display: flex; flex-wrap: wrap; gap: 4px; .perm-tag { font-size: 11px; } .no-perms { font-size: 12px; color: rgba(255, 255, 255, 0.4); font-style: italic; } }
}

.permission-matrix {
  .matrix-table-wrap { overflow-x: auto; background: rgba(255, 255, 255, 0.04); border-radius: 14px; border: 1px solid rgba(255, 255, 255, 0.07); backdrop-filter: blur(12px); }
  .matrix-table { width: 100%; border-collapse: collapse; font-size: 13px;
    th, td { padding: 10px 14px; border: 1px solid rgba(255, 255, 255, 0.06); text-align: center; }
    th { background: rgba(255, 255, 255, 0.03); color: rgba(255, 255, 255, 0.65); font-weight: 500; white-space: nowrap; }
    .perm-name { text-align: left; font-weight: 500; color: rgba(255, 255, 255, 0.75); white-space: nowrap; }
    .check-icon { color: #34D399; font-size: 16px; }
    .no-check { color: rgba(255, 255, 255, 0.2); }
  }
}

.empty-matrix { text-align: center; padding: 60px 0; color: rgba(255, 255, 255, 0.3); font-size: 14px; }

.perm-editor { width: 100%; .perm-input-row { display: flex; gap: 8px; margin-bottom: 8px; } .perm-list { display: flex; flex-wrap: wrap; gap: 6px; } .no-perms-hint { font-size: 12px; color: rgba(255, 255, 255, 0.4); } }

:deep(.el-table) { --el-table-bg-color: transparent; --el-table-tr-bg-color: transparent; --el-table-header-bg-color: rgba(255, 255, 255, 0.03); --el-table-header-text-color: rgba(255, 255, 255, 0.5); --el-table-text-color: rgba(255, 255, 255, 0.75); --el-table-border-color: rgba(255, 255, 255, 0.06); --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.06); &.el-table--striped .el-table__body tr.el-table__row--striped td.el-table__cell { background: rgba(255, 255, 255, 0.02); } .el-table__body tr:hover > td.el-table__cell { background: rgba(99, 102, 241, 0.06) !important; } &::before { display: none; } }

:deep(.el-dialog) { --el-dialog-bg-color: rgba(20, 20, 40, 0.95); --el-dialog-border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.08); backdrop-filter: blur(20px); .el-dialog__header { border-bottom: 1px solid rgba(255, 255, 255, 0.06); padding: 20px 24px; .el-dialog__title { color: #fff; font-weight: 600; } } .el-dialog__body { padding: 24px; } .el-dialog__footer { border-top: 1px solid rgba(255, 255, 255, 0.06); padding: 16px 24px; } }

:deep(.el-form-item__label) { color: rgba(255, 255, 255, 0.55); }

:deep(.el-input__wrapper), :deep(.el-select .el-input__wrapper) { background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px; box-shadow: none !important; &:hover { border-color: rgba(99, 102, 241, 0.25); } &.is-focus { border-color: rgba(99, 102, 241, 0.4); } }

:deep(.el-input__inner) { color: rgba(255, 255, 255, 0.82); &::placeholder { color: rgba(255, 255, 255, 0.3); } }

:deep(.el-button--primary) { --el-button-bg-color: rgba(99, 102, 241, 0.85); --el-button-border-color: rgba(99, 102, 241, 0.6); --el-button-hover-bg-color: #818CF8; --el-button-hover-border-color: #818CF8; }

:deep(.el-button:not(.el-button--primary):not(.el-button--danger)) { --el-button-bg-color: rgba(255, 255, 255, 0.06); --el-button-border-color: rgba(255, 255, 255, 0.08); --el-button-text-color: rgba(255, 255, 255, 0.6); --el-button-hover-bg-color: rgba(99, 102, 241, 0.12); --el-button-hover-border-color: rgba(99, 102, 241, 0.3); --el-button-hover-text-color: #A5B4FC; }

:deep(.el-switch.is-checked .el-switch__core) { background: rgba(99, 102, 241, 0.85); border-color: rgba(99, 102, 241, 0.85); }

@media (max-width: 767px) {
  .page-header { flex-direction: column; align-items: flex-start; gap: 12px; }
  .role-table { display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; }
}

.matrix-tools {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px;
  .el-input { width: min(100%, 320px); }
  .el-checkbox { margin: 0; color: #c5cee4; }
  [role=status] { margin-left: auto; font-size: 13px; color: #a5b4fc; font-variant-numeric: tabular-nums; }
}
.matrix-note { margin: 8px 0 16px; color: #acb6d0; font-size: 13px; line-height: 1.6; }
.permission-matrix {
  .matrix-table-wrap { max-height: 58vh; overflow: auto; }
  .matrix-table {
    border-collapse: separate; border-spacing: 0;
    th { position: sticky; background: #171b31; z-index: 1; }
    thead th { top: 0; }
    th:first-child { left: 0; }
    thead th:first-child { z-index: 2; }
    .perm-name { white-space: normal; overflow-wrap: anywhere; min-width: 112px; max-width: 38vw; background: #13172b; }
    .perm-name code { display: block; margin-top: 4px; color: #abb6d0; font-size: 11px; }
    tbody tr:hover td { background: #818cf818; }
    small { display: block; color: #f6bc80; }
  }
}
.matrix-edit { font: inherit; color: #c4ccff; cursor: pointer; background: none; border: none; padding: 6px 0; }
.matrix-edit:hover { text-decoration: underline; }
</style>
