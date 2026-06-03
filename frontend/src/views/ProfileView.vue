<!--
  个人中心
  包含：基本信息、管理后台入口（管理员）、API 密钥管理、使用统计
-->
<template>
  <div class="profile-page">
    <div class="page-header">
      <el-button link class="back-btn" @click="$router.push('/')">
        <el-icon><ArrowLeft /></el-icon>
        返回首页
      </el-button>
      <h1>个人中心</h1>
      <p class="subtitle">{{ user?.username }} · {{ user?.role === 'admin' ? '管理员' : '用户' }}</p>
    </div>

    <el-tabs v-model="activeTab" class="profile-tabs">
      <!-- 管理员入口 -->
      <el-tab-pane v-if="user?.role === 'admin'" label="管理后台" name="admin">
        <el-card>
          <template #header>管理后台</template>
          <div class="admin-entry-grid">
            <el-card shadow="hover" class="admin-entry-card" @click="$router.push('/admin/users')">
              <el-icon :size="32" color="#409eff"><User /></el-icon>
              <h3>用户管理</h3>
              <p>查看、编辑用户信息，分配角色</p>
            </el-card>
            <el-card shadow="hover" class="admin-entry-card" @click="$router.push('/admin/roles')">
              <el-icon :size="32" color="#e6a23c"><UserFilled /></el-icon>
              <h3>角色管理</h3>
              <p>创建和管理角色，配置权限</p>
            </el-card>
            <el-card shadow="hover" class="admin-entry-card" @click="$router.push('/admin/services')">
              <el-icon :size="32" color="#67c23a"><Monitor /></el-icon>
              <h3>服务管理</h3>
              <p>查看已注册服务，管理服务状态</p>
            </el-card>
            <el-card shadow="hover" class="admin-entry-card" @click="$router.push('/admin/audit')">
              <el-icon :size="32" color="#f56c6c"><Document /></el-icon>
              <h3>操作审计</h3>
              <p>查看系统操作日志</p>
            </el-card>
          </div>
        </el-card>
      </el-tab-pane>

      <!-- 基本信息 -->
      <el-tab-pane label="基本信息" name="info">
        <el-card>
          <template #header>账户信息</template>
          <el-descriptions :column="2" border>
            <el-descriptions-item label="用户名">{{ user?.username }}</el-descriptions-item>
            <el-descriptions-item label="邮箱">{{ user?.email || '未绑定' }}</el-descriptions-item>
            <el-descriptions-item label="昵称">{{ user?.nickname || '未设置' }}</el-descriptions-item>
            <el-descriptions-item label="角色">{{ user?.role === 'admin' ? '管理员' : '用户' }}</el-descriptions-item>
            <el-descriptions-item label="注册时间">{{ formatTime(user?.createdAt) || '未知' }}</el-descriptions-item>
            <el-descriptions-item label="最后登录">{{ formatTime(user?.lastLoginAt) || '首次登录' }}</el-descriptions-item>
          </el-descriptions>
        </el-card>
      </el-tab-pane>

      <!-- API 密钥管理 -->
      <el-tab-pane label="API 密钥" name="apikeys">
        <el-card>
          <template #header>
            <div class="card-header">
              <span>API 密钥管理</span>
              <el-button type="primary" size="small" @click="showCreateDialog = true">
                <el-icon><Plus /></el-icon> 创建密钥
              </el-button>
            </div>
          </template>

          <el-table :data="apiKeys" stripe v-loading="loadingKeys" empty-text="暂未创建 API 密钥">
            <el-table-column prop="keyName" label="名称" min-width="120" />
            <el-table-column prop="keyPrefix" label="密钥前缀" min-width="140">
              <template #default="{ row }">
                <code>{{ row.keyPrefix }}...</code>
              </template>
            </el-table-column>
            <el-table-column prop="scopes" label="权限范围" width="120">
              <template #default="{ row }">
                <el-tag v-for="s in row.scopes?.split(' ')" :key="s" size="small" class="mr-4">{{ s }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="rateLimit" label="限流/分" width="100" />
            <el-table-column prop="isActive" label="状态" width="80">
              <template #default="{ row }">
                <el-tag :type="row.isActive ? 'success' : 'danger'" size="small">
                  {{ row.isActive ? '启用' : '已撤销' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="200">
              <template #default="{ row }">
                <el-button size="small" text type="primary" @click="handleRegenerate(row)">重新生成</el-button>
                <el-button v-if="row.isActive" size="small" text type="warning" @click="handleRevoke(row)">撤销</el-button>
                <el-button size="small" text type="danger" @click="handleDelete(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-tab-pane>

      <!-- 使用统计 -->
      <el-tab-pane label="使用统计" name="stats">
        <el-card v-loading="loadingStats">
          <template #header>账户概况</template>
          <el-row :gutter="20">
            <el-col :span="8">
              <el-statistic title="平台总用户" :value="stats.total" />
            </el-col>
            <el-col :span="8">
              <el-statistic title="活跃用户" :value="stats.active" />
            </el-col>
            <el-col :span="8">
              <el-statistic title="活跃率" :value="stats.activeRate">
                <template #suffix>%</template>
              </el-statistic>
            </el-col>
          </el-row>
          <el-divider />
          <h4 style="margin-bottom:12px;color:#909399;font-size:14px;">按角色分布</h4>
          <el-row :gutter="12">
            <el-col v-for="r in stats.byRole" :key="r.role" :span="6">
              <el-card shadow="never" style="text-align:center;margin-bottom:8px;">
                <div style="font-size:12px;color:#909399;margin-bottom:4px;">{{ roleLabel(r.role) }}</div>
                <div style="font-size:20px;font-weight:600;color:#303133;">{{ r.count }}</div>
              </el-card>
            </el-col>
          </el-row>
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <!-- 创建密钥对话框 -->
    <el-dialog v-model="showCreateDialog" title="创建 API 密钥" width="480px">
      <el-form :model="createForm" label-width="80px">
        <el-form-item label="密钥名称">
          <el-input v-model="createForm.keyName" placeholder="例如：生产环境密钥" />
        </el-form-item>
        <el-form-item label="权限范围">
          <el-checkbox-group v-model="createForm.scopes">
            <el-checkbox value="read">读取</el-checkbox>
            <el-checkbox value="write">写入</el-checkbox>
            <el-checkbox value="admin">管理</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item label="限流策略">
          <el-input-number v-model="createForm.rateLimit" :min="10" :max="1000" /> 次/分钟
        </el-form-item>
      </el-form>
      <div v-if="newKey" class="new-key-display">
        <el-alert type="success" :closable="false" show-icon>
          <template #title>密钥已创建，请立即保存</template>
          <code class="key-string">{{ newKey }}</code>
          <el-button size="small" text @click="copyKey">复制到剪贴板</el-button>
        </el-alert>
      </div>
      <template #footer>
        <el-button @click="showCreateDialog = false">取消</el-button>
        <el-button type="primary" @click="handleCreate" :loading="creating">创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { Plus, DataAnalysis, User, UserFilled, Monitor, Document, ArrowLeft } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import request from '@/api/request'
import adminRequest from '@/api/admin'

const authStore = useAuthStore()
const user = computed(() => authStore.user)

// 格式化时间
const formatTime = (dateStr?: string | null) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  })
}

const activeTab = ref('info')
const loadingKeys = ref(false)
const loadingStats = ref(false)
const creating = ref(false)
const apiKeys = ref<any[]>([])
const showCreateDialog = ref(false)
const newKey = ref('')

// 使用统计
const stats = ref({ total: 0, active: 0, activeRate: 0, byRole: [] as any[] })
const roleLabel = (role: string) => {
  const map: Record<string, string> = { admin: '管理员', maintainer: '维护者', senior: '高级用户', user: '普通用户', guest: '访客' }
  return map[role] || role
}

const createForm = ref({ keyName: '', scopes: ['read'], rateLimit: 100 })

async function loadKeys() {
  loadingKeys.value = true
  try {
    const res = await request.get('/api-keys/mine')
    apiKeys.value = res.data || res
  } catch {
    apiKeys.value = []
  }
  loadingKeys.value = false
}

async function handleCreate() {
  creating.value = true
  try {
    const res = await request.post('/api-keys', {
      keyName: createForm.value.keyName,
      scopes: createForm.value.scopes.join(' '),
      rateLimit: createForm.value.rateLimit,
    })
    const data = res.data || res
    newKey.value = data.apiKey
    ElMessage.success('密钥创建成功')
    createForm.value = { keyName: '', scopes: ['read'], rateLimit: 100 }
    await loadKeys()
  } catch (e: any) {
    ElMessage.error(e?.message || '创建失败')
  }
  creating.value = false
}

async function handleRevoke(row: any) {
  try {
    await ElMessageBox.confirm('确定撤销此密钥？撤销后该密钥将无法使用。', '确认撤销')
    await request.post(`/api-keys/${row.id}/revoke`)
    ElMessage.success('密钥已撤销')
    await loadKeys()
  } catch { /* cancelled */ }
}

async function handleRegenerate(row: any) {
  try {
    await ElMessageBox.confirm('重新生成将替换当前密钥，旧密钥立即失效。确定？', '确认重新生成')
    const res = await request.post(`/api-keys/${row.id}/regenerate`)
    const data = res.data || res
    newKey.value = data.apiKey
    showCreateDialog.value = true  // 复用对话框显示新密钥
    ElMessage.success('密钥已重新生成')
    await loadKeys()
  } catch { /* cancelled */ }
}

async function handleDelete(row: any) {
  try {
    await ElMessageBox.confirm('确定永久删除此密钥？不可恢复。', '确认删除', { type: 'warning' })
    await request.delete(`/api-keys/${row.id}`)
    ElMessage.success('已删除')
    await loadKeys()
  } catch { /* cancelled */ }
}

function copyKey() {
  navigator.clipboard.writeText(newKey.value)
  ElMessage.success('已复制到剪贴板')
}

async function loadStats() {
  loadingStats.value = true
  try {
    const res: any = await adminRequest.get('/admin/users/stats')
    const data = res?.data || res
    const total = data?.total || 0
    const active = data?.active || 0
    stats.value = {
      total,
      active,
      activeRate: total > 0 ? Math.round((active / total) * 100) : 0,
      byRole: data?.byRole || [],
    }
  } catch {
    // stats unavailable
  }
  loadingStats.value = false
}

onMounted(async () => {
  // 从后端获取完整用户信息（登录时返回的 user 可能缺少 email/createdAt 等字段）
  await authStore.fetchProfile()
  loadKeys()
  loadStats()
})
</script>

<style lang="scss" scoped>
.profile-page {
  max-width: 960px;
  margin: 0 auto;
  padding: 24px;
}

.page-header {
  margin-bottom: 28px;

  .back-btn {
    color: rgba(255, 255, 255, 0.55);
    margin-bottom: 12px;
    font-size: 14px;
    transition: color 0.2s;

    &:hover {
      color: #a5b4fc;
    }
  }

  h1 {
    font-size: 24px;
    font-weight: 600;
    margin: 0 0 6px;
    color: #fff;
    letter-spacing: 1px;
  }
}
.subtitle {
  color: rgba(255, 255, 255, 0.45);
  margin: 0;
  font-size: 14px;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: rgba(255, 255, 255, 0.85);
  font-weight: 500;
}

.new-key-display {
  margin-top: 16px;
}
.key-string {
  display: block;
  padding: 10px 14px;
  background: rgba(99, 102, 241, 0.08);
  border: 1px solid rgba(99, 102, 241, 0.15);
  border-radius: 8px;
  font-size: 13px;
  margin-top: 8px;
  word-break: break-all;
  font-family: monospace;
  color: #A5B4FC;
}
.mr-4 { margin-right: 4px; }

.admin-entry-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}
.admin-entry-card {
  cursor: pointer;
  text-align: center;
  padding: 24px 16px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(12px);
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);

  &:hover {
    transform: translateY(-3px);
    background: rgba(99, 102, 241, 0.1);
    border-color: rgba(99, 102, 241, 0.25);
    box-shadow: 0 8px 32px rgba(99, 102, 241, 0.15);
  }

  h3 {
    margin: 12px 0 8px;
    font-size: 16px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
  }

  p {
    margin: 0;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.4);
  }
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .profile-page {
    padding: 16px;
  }
  .page-header h1 {
    font-size: 20px;
  }
  .admin-entry-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .admin-entry-card {
    padding: 18px 12px;
    h3 { font-size: 15px; }
  }
  // 信息表格在移动端堆叠
  :deep(.el-descriptions) {
    .el-descriptions__body {
      .el-descriptions__table {
        display: block;
        tbody, tr {
          display: block;
        }
        td {
          display: block;
          width: 100% !important;
          padding: 8px 12px;
        }
      }
    }
  }
  // API密钥表格横向滚动
  :deep(.el-table) {
    display: block;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  .card-header {
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
  }
  .key-string {
    font-size: 11px;
    padding: 8px 10px;
  }
}
</style>
