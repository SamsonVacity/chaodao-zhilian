<!--
  权限管理页（旧版入口 /settings/permissions）
  包含：用户选择、服务权限矩阵、批量保存
-->
<template>
  <div class="permissions-page">
    <div class="page-header">
      <div class="header-left">
        <el-button link type="primary" @click="$router.push('/settings/users')">
          <el-icon><ArrowLeft /></el-icon>
          返回用户管理
        </el-button>
        <h2 class="page-title">
          <el-icon><Lock /></el-icon>
          权限管理
        </h2>
      </div>
    </div>

    <!-- 选择用户 -->
    <div class="section">
      <div class="section-title">选择用户</div>
      <el-select
        v-model="selectedUserId"
        filterable
        remote
        reserve-keyword
        placeholder="搜索并选择用户"
        :remote-method="searchUsers"
        :loading="searchLoading"
        clearable
        class="user-select"
        @change="onUserChange"
      >
        <el-option
          v-for="user in userOptions"
          :key="user.id"
          :label="`${user.nickname || user.username} (${user.email})`"
          :value="user.id"
        >
          <div class="user-option">
            <el-avatar :size="24" :icon="UserFilled" :src="user.avatar" />
            <span class="option-name">{{ user.nickname || user.username }}</span>
            <el-tag
              size="small"
              :color="getRoleColor(user.role)"
              effect="dark"
              style="color:#fff;border:none;"
            >
              {{ UserRoleLabels[user.role] || user.role }}
            </el-tag>
            <span class="option-email">{{ user.email }}</span>
          </div>
        </el-option>
      </el-select>

      <div v-if="selectedUser" class="selected-user-card">
        <el-avatar :size="40" :icon="UserFilled" :src="selectedUser.avatar" />
        <div class="selected-info">
          <span class="selected-name">{{ selectedUser.nickname || selectedUser.username }}</span>
          <el-tag
            size="small"
            :color="getRoleColor(selectedUser.role)"
            effect="dark"
            style="color:#fff;border:none;"
          >
            {{ UserRoleLabels[selectedUser.role] || selectedUser.role }}
          </el-tag>
          <span class="selected-email">{{ selectedUser.email }}</span>
        </div>
      </div>
    </div>

    <!-- 权限矩阵 -->
    <div v-if="selectedUserId" class="section">
      <div class="section-title">
        服务权限配置
        <span class="section-hint">为每个服务设置独立的读写权限</span>
      </div>

      <el-table
        v-loading="permLoading"
        :data="servicesWithPerms"
        class="perm-table"
        empty-text="暂无服务数据"
        stripe
      >
        <el-table-column label="服务" min-width="200">
          <template #default="{ row }">
            <div class="service-cell">
              <span class="service-name">{{ row.displayName || row.name }}</span>
              <span class="service-key">{{ row.name }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="服务状态" width="100">
          <template #default="{ row }">
            <el-tag
              :type="row.status === 'active' ? 'success' : row.status === 'error' ? 'danger' : 'warning'"
              size="small"
            >
              {{ row.status === 'active' ? '在线' : row.status === 'error' ? '异常' : row.status }}
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column label="权限级别" width="280">
          <template #default="{ row }">
            <el-radio-group
              v-model="row.currentPerm"
              @change="onPermChange(row)"
            >
              <el-radio-button value="read">
                <el-icon><View /></el-icon>
                只读
              </el-radio-button>
              <el-radio-button value="write">
                <el-icon><Edit /></el-icon>
                读写
              </el-radio-button>
              <el-radio-button value="admin">
                <el-icon><Setting /></el-icon>
                管理
              </el-radio-button>
              <el-radio-button value="" v-if="row.currentPerm">
                <el-icon><Close /></el-icon>
                无
              </el-radio-button>
            </el-radio-group>
          </template>
        </el-table-column>

        <el-table-column label="权限来源" width="120">
          <template #default="{ row }">
            <el-tag v-if="row.currentPerm" type="" effect="plain" size="small">自定义</el-tag>
            <span v-else class="no-perm">继承角色权限</span>
          </template>
        </el-table-column>
      </el-table>

      <div class="perm-actions">
        <el-button
          type="primary"
          :loading="savingPerms"
          @click="saveAllPerms"
        >
          <el-icon><Check /></el-icon>
          保存全部权限
        </el-button>
        <el-button @click="resetPerms">
          <el-icon><Refresh /></el-icon>
          重置
        </el-button>
      </div>
    </div>

    <!-- 无选择时的提示 -->
    <div v-if="!selectedUserId" class="empty-state">
      <el-icon class="empty-icon"><Lock /></el-icon>
      <p>请先选择一个用户，然后为其配置服务级权限</p>
      <p class="hint-text">用户列表页的权限按钮会自动选中用户</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  Lock, ArrowLeft, UserFilled, View, Edit, Setting, Close, Check, Refresh
} from '@element-plus/icons-vue'
import {
  getUsers,
  getUserPermissions,
  batchUpsertPermissions,
  UserRole,
  UserRoleLabels,
  PermissionLevel,
  type UserInfo,
  type ServicePermission,
  type ServiceInfo,
} from '@/api/users'

const route = useRoute()
const router = useRouter()

// 用户搜索
const searchLoading = ref(false)
const userOptions = ref<UserInfo[]>([])
const selectedUserId = ref<string | null>(null)
const selectedUser = ref<UserInfo | null>(null)

const searchUsers = async (query: string) => {
  if (!query || query.length < 1) {
    userOptions.value = []
    return
  }
  searchLoading.value = true
  try {
    const response = await getUsers({ keyword: query, limit: 50 }) as any
    const data = response.data || response
    userOptions.value = data.items || data.data || []
  } catch (err) {
    console.error('搜索用户失败', err)
  } finally {
    searchLoading.value = false
  }
}

const onUserChange = async (userId: string | null) => {
  if (!userId) {
    selectedUser.value = null
    servicesWithPerms.value = []
    return
  }
  // Find user from options or load
  const found = userOptions.value.find(u => u.id === userId)
  if (found) {
    selectedUser.value = found
  }
  await Promise.all([fetchServices(), fetchUserPerms(userId)])
}

// 服务 + 权限
interface ServiceWithPerm extends ServiceInfo {
  currentPerm: string
}

const servicesWithPerms = ref<ServiceWithPerm[]>([])
const originalPerms = ref<Map<string, string>>(new Map())
const permLoading = ref(false)
const savingPerms = ref(false)

const fetchServices = async () => {
  try {
    const { get: httpGet } = await import('@/api/request')
    const response = await httpGet<any>('/services') as any
    const data = response.data || response
    const services: ServiceInfo[] = Array.isArray(data) ? data : (data.items || [])
    servicesWithPerms.value = services.map(s => ({
      ...s,
      currentPerm: '',
    }))
  } catch (err) {
    console.error('获取服务列表失败', err)
  }
}

const fetchUserPerms = async (userId: string) => {
  permLoading.value = true
  try {
    const response = await getUserPermissions(userId) as any
    const perms: ServicePermission[] = Array.isArray(response) ? response : (response.data || [])

    const permMap = new Map<string, string>()
    perms.forEach(p => {
      permMap.set(p.serviceId, p.level)
      originalPerms.value.set(p.serviceId, p.level)
    })

    servicesWithPerms.value.forEach(s => {
      s.currentPerm = permMap.get(s.id) || ''
      if (!originalPerms.value.has(s.id) && s.currentPerm) {
        originalPerms.value.set(s.id, s.currentPerm)
      }
    })
  } catch (err) {
    console.error('获取用户权限失败', err)
  } finally {
    permLoading.value = false
  }
}

const onPermChange = (row: ServiceWithPerm) => {
  // Reactive, no-op needed
}

const saveAllPerms = async () => {
  if (!selectedUserId.value) return
  savingPerms.value = true
  try {
    const perms = servicesWithPerms.value
      .filter(s => s.currentPerm)
      .map(s => ({
        serviceId: s.id,
        level: s.currentPerm as PermissionLevel,
      }))

    await batchUpsertPermissions(selectedUserId.value, perms)
    // Update original
    originalPerms.value.clear()
    perms.forEach(p => originalPerms.value.set(p.serviceId, p.level))
    ElMessage.success('权限配置已保存')
  } catch (err) {
    console.error('保存权限失败', err)
  } finally {
    savingPerms.value = false
  }
}

const resetPerms = () => {
  servicesWithPerms.value.forEach(s => {
    s.currentPerm = originalPerms.value.get(s.id) || ''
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

onMounted(() => {
  const userIdFromQuery = route.query.userId as string
  if (userIdFromQuery) {
    selectedUserId.value = userIdFromQuery
    onUserChange(userIdFromQuery)
  }
})
</script>

<style lang="scss" scoped>
.permissions-page {
  padding: 24px;
  max-width: 1200px;
  margin: 0 auto;
  min-height: 100vh;
  background: var(--bg-color);
}

.page-header {
  margin-bottom: 24px;

  .header-left {
    display: flex;
    align-items: center;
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
  }
}

.section {
  background: rgba(255, 255, 255, 0.05);
  border-radius: 10px;
  padding: 20px;
  margin-bottom: 20px;

  .section-title {
    font-size: 16px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
    margin-bottom: 16px;
    display: flex;
    align-items: center;
    gap: 12px;

    .section-hint {
      font-size: 13px;
      font-weight: 400;
      color: rgba(255, 255, 255, 0.55);
    }
  }
}

.user-select {
  width: 100%;
  max-width: 600px;
}

.user-option {
  display: flex;
  align-items: center;
  gap: 10px;

  .option-name {
    font-weight: 500;
  }

  .option-email {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.55);
    margin-left: auto;
  }
}

.selected-user-card {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
  padding: 12px 16px;
  background: var(--bg-color);
  border-radius: 8px;

  .selected-info {
    display: flex;
    align-items: center;
    gap: 10px;

    .selected-name {
      font-weight: 600;
      font-size: 15px;
      color: rgba(255, 255, 255, 0.85);
    }

    .selected-email {
      font-size: 13px;
      color: rgba(255, 255, 255, 0.55);
    }
  }
}

.perm-table {
  .service-cell {
    display: flex;
    flex-direction: column;

    .service-name {
      font-weight: 500;
      font-size: 14px;
      color: rgba(255, 255, 255, 0.85);
    }

    .service-key {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.55);
      font-family: monospace;
    }
  }

  .no-perm {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.55);
    font-style: italic;
  }
}

.perm-actions {
  display: flex;
  gap: 12px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--bg-color);
}

.empty-state {
  text-align: center;
  padding: 80px 20px;
  color: rgba(255, 255, 255, 0.55);

  .empty-icon {
    font-size: 64px;
    margin-bottom: 16px;
    opacity: 0.4;
  }

  p {
    font-size: 15px;
    margin-bottom: 8px;
  }

  .hint-text {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.55);
    opacity: 0.7;
  }
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .permissions-page {
    padding: 16px;
  }

  .page-header .header-left .page-title {
    font-size: 18px;
  }

  .section {
    padding: 16px;

    .section-title {
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
    }
  }

  .perm-table {
    display: block;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }

  .perm-actions {
    flex-direction: column;

    .el-button {
      width: 100%;
    }
  }

  .selected-user-card {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;

    .selected-info {
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
    }
  }
}
</style>
