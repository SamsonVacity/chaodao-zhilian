<template>
  <div class="profile-page">
    <div class="page-header">
      <h1>个人中心</h1>
      <p class="subtitle">{{ user?.username }} · {{ user?.role === 'admin' ? '管理员' : '用户' }}</p>
    </div>

    <el-tabs v-model="activeTab" class="profile-tabs">
      <!-- 基本信息 -->
      <el-tab-pane label="基本信息" name="info">
        <el-card>
          <template #header>账户信息</template>
          <el-descriptions :column="2" border>
            <el-descriptions-item label="用户名">{{ user?.username }}</el-descriptions-item>
            <el-descriptions-item label="邮箱">{{ user?.email }}</el-descriptions-item>
            <el-descriptions-item label="昵称">{{ user?.nickname || '未设置' }}</el-descriptions-item>
            <el-descriptions-item label="角色">{{ user?.role === 'admin' ? '管理员' : '用户' }}</el-descriptions-item>
            <el-descriptions-item label="注册时间">{{ user?.createdAt }}</el-descriptions-item>
            <el-descriptions-item label="最后登录">{{ user?.lastLoginAt || '首次登录' }}</el-descriptions-item>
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
        <el-card>
          <template #header>API 调用统计</template>
          <el-empty description="统计功能开发中">
            <template #image>
              <el-icon :size="60"><DataAnalysis /></el-icon>
            </template>
          </el-empty>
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
            <el-checkbox label="read">读取</el-checkbox>
            <el-checkbox label="write">写入</el-checkbox>
            <el-checkbox label="admin">管理</el-checkbox>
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
import { Plus, DataAnalysis } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import request from '@/api/request'

const authStore = useAuthStore()
const user = computed(() => authStore.user)

const activeTab = ref('info')
const loadingKeys = ref(false)
const creating = ref(false)
const apiKeys = ref<any[]>([])
const showCreateDialog = ref(false)
const newKey = ref('')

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

onMounted(() => {
  loadKeys()
})
</script>

<style scoped>
.profile-page {
  max-width: 960px;
  margin: 0 auto;
  padding: 24px;
}
.page-header {
  margin-bottom: 24px;
}
.page-header h1 {
  font-size: 24px;
  font-weight: 700;
  margin: 0 0 4px;
}
.subtitle { color: #909399; margin: 0; }
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.new-key-display {
  margin-top: 16px;
}
.key-string {
  display: block;
  padding: 8px 12px;
  background: #f5f7fa;
  border-radius: 4px;
  font-size: 13px;
  margin-top: 8px;
  word-break: break-all;
  font-family: monospace;
}
.mr-4 { margin-right: 4px; }
</style>
