<!--
  用户详情页
  顶部用户信息卡片 + Tab（Token/用量/登录历史）
-->
<template>
  <div class="user-detail-view">
    <!-- 返回按钮 -->
    <div class="back-bar">
      <el-button link @click="goBack">
        <el-icon><ArrowLeft /></el-icon>
        返回用户列表
      </el-button>
    </div>

    <!-- 用户信息卡片 -->
    <div class="user-card" v-loading="userLoading">
      <div class="user-card-left">
        <el-avatar :size="72" :src="user.avatar || defaultAvatar">
          <span class="avatar-fallback">{{ getInitial(user.nickname || user.username) }}</span>
        </el-avatar>
      </div>
      <div class="user-card-center">
        <div class="user-name-row">
          <span class="user-display-name">{{ user.nickname || user.username }}</span>
          <el-tag :color="getRoleColor(user.role)" effect="dark" size="small" style="color:#fff;border:none;">
            {{ getRoleLabel(user.role) }}
          </el-tag>
          <el-tag :type="user.isActive ? 'success' : 'danger'" size="small" effect="dark">
            {{ user.isActive ? '已激活' : '已禁用' }}
          </el-tag>
        </div>
        <p v-if="!userLoading && user.id && !user.isActive" role="status" class="session-note">
          账号已停用。恢复后需重新登录，已撤销的设备会话不会恢复。通知连接将在下次会话复查时断开。
        </p>
        <div class="user-meta-row">
          <span class="meta-item">
            <el-icon><User /></el-icon>
            {{ user.username }}
          </span>
          <span class="meta-item">
            <el-icon><Message /></el-icon>
            {{ user.email || '—' }}
          </span>
          <span class="meta-item">
            <el-icon><Clock /></el-icon>
            注册 {{ formatTime(user.createdAt) }}
          </span>
          <span class="meta-item">
            <el-icon><Timer /></el-icon>
            最后登录 {{ user.lastLoginAt ? formatTime(user.lastLoginAt) : '从未登录' }}
          </span>
        </div>
      </div>
      <div class="user-card-right">
        <el-button size="small" @click="handleEdit">
          <el-icon><Edit /></el-icon> 编辑
        </el-button>
        <el-button size="small" type="warning" @click="openTransfer">离职移交</el-button>
      </div>
    </div>

    <!-- Tab 切换 -->
    <div class="detail-tabs">
      <el-tabs v-model="activeTab" class="dark-tabs">
        <el-tab-pane v-if="grantOperator.user?.role === 'admin' && grantOperator.isLoggedIn" label="工坊授权" name="workshop-access" lazy>
          <div class="tab-content">
            <p v-if="userLoading" role="status">正在加载目标账号…</p>
            <p v-else-if="!user.id || String(user.id) !== String(grantRoute.params.id)" role="alert">无法确认目标账号，请返回用户列表重新选择。</p>
            <p v-else-if="!user.isActive" role="status">账号已停用，现有授权暂不生效。请先核实账号状态。</p>
            <WorkshopGrantPanel v-else-if="activeTab === 'workshop-access'"
              :key="`${grantOperator.user.id}:${user.id}`"
              :user-id="String(user.id)"
              @write-settled="grantHistoryRevision++"
              :display-name="user.nickname ? `${user.nickname} · ${user.username}` : user.username" />
            <WorkshopGrantHistory v-if="activeTab === 'workshop-access' && !userLoading && user.id && String(user.id) === String(grantRoute.params.id)"
              :key="`${grantOperator.user.id}:${user.id}:history:${grantHistoryRevision}`"
              :user-id="String(user.id)" />
          </div>
        </el-tab-pane>
        <el-tab-pane v-if="grantOperator.user?.role === 'admin' && grantOperator.isLoggedIn" label="资源预算" name="resource-budgets" lazy>
          <div class="tab-content">
            <p v-if="userLoading" role="status">正在加载目标账号…</p>
            <p v-else-if="!user.id || String(user.id) !== String(grantRoute.params.id)" role="alert">无法确认目标账号，请重新选择。</p>
            <ResourceBudgetPanel v-else-if="activeTab === 'resource-budgets'"
              :key="`${grantOperator.user.id}:${user.id}`" :owner="String(user.id)" :username="user.username" />
          </div>
        </el-tab-pane>
        <!-- 全景档案：账号、权限、额度、用量、存储、待核对任务与审计一页看完 -->
        <el-tab-pane label="全景档案" name="panorama" lazy>
          <div class="tab-content">
            <p v-if="panoramaLoading" role="status">正在汇总该账号的全景信息…</p>
            <p v-else-if="panoramaError" role="alert">{{ panoramaError }}</p>
            <template v-else-if="panorama">
              <el-descriptions :column="2" border size="small">
                <el-descriptions-item label="账号">
                  {{ panorama.account.nickname || panorama.account.username }}（{{ panorama.account.username }}）
                </el-descriptions-item>
                <el-descriptions-item label="状态">{{ panorama.account.isActive ? '正常' : '已停用' }}</el-descriptions-item>
                <el-descriptions-item label="角色">{{ panorama.account.role }}</el-descriptions-item>
                <el-descriptions-item label="邮箱">{{ panorama.account.email || '未绑定' }}</el-descriptions-item>
                <el-descriptions-item label="素材">{{ panorama.storage.assets }} 个 · {{ fmt(panorama.storage.bytes) }} 字节</el-descriptions-item>
                <el-descriptions-item label="应用授权">{{ panorama.permissions.length }} 项</el-descriptions-item>
              </el-descriptions>

              <h4 class="pano-title">资源额度</h4>
              <p v-if="!panorama.budgets.length" class="pano-hint">尚未配置任何资源额度。</p>
              <ul v-else class="pano-list">
                <li v-for="row in panorama.budgets" :key="row.resource">
                  {{ row.resource }} · {{ row.period }} · 上限 {{ fmt(row.capacity) }} · 已用 {{ fmt(row.reserved) }} · 剩余 {{ fmt(row.remaining) }}
                </li>
              </ul>

              <h4 class="pano-title">模型用量</h4>
              <p v-if="!panorama.modelUsage.available" class="pano-hint">模型用量表尚未创建。</p>
              <p v-else-if="!panorama.modelUsage.rows.length" class="pano-hint">暂无模型用量。</p>
              <ul v-else class="pano-list">
                <li v-for="row in panorama.modelUsage.rows" :key="`${row.kind}:${row.unit}`">
                  {{ row.kind }} / {{ row.unit }} · {{ fmt(row.quantity) }}（{{ row.events }} 次）· 参考成本 {{ Number(row.ratedCost || 0).toFixed(4) }}
                </li>
              </ul>

              <h4 class="pano-title">待核对任务</h4>
              <p v-if="!panorama.pending.renders.length && !panorama.pending.memeTasks.length" class="pano-hint">没有待核对的生成任务。</p>
              <ul v-else class="pano-list">
                <li v-for="row in panorama.pending.renders" :key="`${row.projectId}:${row.episode}`">
                  视频 {{ row.projectId }} / {{ row.episode }} · {{ row.phase }}{{ row.spec ? ` · ${row.spec}` : '' }}{{ row.duration_seconds ? ` · ${row.duration_seconds} 秒` : '' }}
                </li>
                <li v-for="row in panorama.pending.memeTasks" :key="row.status">
                  表情任务 {{ row.status }} · {{ row.n }} 个
                </li>
              </ul>

              <h4 class="pano-title">最近审计</h4>
              <p v-if="!panorama.audit.length" class="pano-hint">暂无审计记录。</p>
              <ul v-else class="pano-list">
                <li v-for="row in panorama.audit" :key="row.id">{{ row.createdAt }} · {{ row.action }} · {{ row.resource }}{{ row.targetName ? ` · ${row.targetName}` : '' }}</li>
              </ul>
            </template>
          </div>
        </el-tab-pane>
        <!-- Token 列表 -->
        <el-tab-pane label="关联 Token" name="tokens">
          <div class="tab-content">
            <el-table :data="userTokens" stripe v-loading="tokensLoading" empty-text="暂无关联 Token">
              <el-table-column prop="name" label="Token 名称" min-width="140" />
              <el-table-column label="Key" min-width="200">
                <template #default="{ row }">
                  <code class="key-code">{{ maskKey(row.key) }}</code>
                </template>
              </el-table-column>
              <el-table-column prop="status" label="状态" width="80">
                <template #default="{ row }">
                  <el-tag :type="row.status === 1 ? 'success' : 'danger'" size="small" effect="dark">
                    {{ row.status === 1 ? '启用' : '禁用' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="可用模型" min-width="160">
                <template #default="{ row }">
                  <el-tag
                    v-for="m in (row.models || []).slice(0, 2)"
                    :key="m"
                    size="small"
                    effect="plain"
                    class="model-chip"
                  >{{ getModelDisplay(m) }}</el-tag>
                  <el-tag v-if="(row.models || []).length > 2" size="small" type="info" effect="plain">
                    +{{ row.models.length - 2 }}
                  </el-tag>
                  <el-tag v-if="(row.models || []).length === 0" size="small" type="warning" effect="plain">
                    全部
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="额度" width="120">
                <template #default="{ row }">
                  <span class="quota-text">{{ row.quota === -1 ? '无限' : formatQuota(row.quota) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="已用" width="100">
                <template #default="{ row }">
                  <span class="quota-used">{{ formatQuota(row.usedQuota || 0) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="操作" width="100" fixed="right">
                <template #default="{ row }">
                  <el-button type="primary" link size="small" @click="goToToken(row)">
                    <el-icon><View /></el-icon> 查看
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>

        <!-- 用量统计 -->
        <el-tab-pane label="用量统计" name="usage">
          <div class="tab-content">
            <div class="usage-cards">
              <div class="usage-card">
                <div class="usage-icon" style="background: rgba(99, 102, 241, 0.15);">
                  <el-icon :size="22" color="#6366F1"><DataLine /></el-icon>
                </div>
                <div class="usage-info">
                  <div class="usage-value">{{ formatQuota(usage.totalTokens || 0) }}</div>
                  <div class="usage-label">总用量</div>
                </div>
              </div>
              <div class="usage-card">
                <div class="usage-icon" style="background: rgba(16, 185, 129, 0.15);">
                  <el-icon :size="22" color="#10B981"><TrendCharts /></el-icon>
                </div>
                <div class="usage-info">
                  <div class="usage-value">{{ formatQuota(usage.todayTokens || 0) }}</div>
                  <div class="usage-label">今日用量</div>
                </div>
              </div>
              <div class="usage-card">
                <div class="usage-icon" style="background: rgba(245, 158, 11, 0.15);">
                  <el-icon :size="22" color="#F59E0B"><Coin /></el-icon>
                </div>
                <div class="usage-info">
                  <div class="usage-value">{{ formatQuota(usage.monthTokens || 0) }}</div>
                  <div class="usage-label">本月用量</div>
                </div>
              </div>
              <div class="usage-card">
                <div class="usage-icon" style="background: rgba(239, 68, 68, 0.15);">
                  <el-icon :size="22" color="#EF4444"><Wallet /></el-icon>
                </div>
                <div class="usage-info">
                  <div class="usage-value">${{ (usage.totalCost || 0).toFixed(2) }}</div>
                  <div class="usage-label">总费用</div>
                </div>
              </div>
            </div>
            <el-empty v-if="!usage.totalTokens && !usage.todayTokens" description="暂无用量数据" />
          </div>
        </el-tab-pane>

        <!-- 登录历史 -->
        <el-tab-pane label="登录历史" name="logins">
          <div class="tab-content">
            <el-table :data="loginHistory" stripe v-loading="loginsLoading" empty-text="暂无登录记录">
              <el-table-column prop="ip" label="IP 地址" width="150" />
              <el-table-column prop="createdAt" label="登录时间" width="180">
                <template #default="{ row }">
                  {{ formatTime(row.createdAt) }}
                </template>
              </el-table-column>
              <el-table-column prop="userAgent" label="UserAgent" min-width="300" show-overflow-tooltip />
              <el-table-column prop="status" label="状态" width="80">
                <template #default="{ row }">
                  <el-tag :type="row.status === 'success' ? 'success' : 'danger'" size="small" effect="dark">
                    {{ row.status === 'success' ? '成功' : '失败' }}
                  </el-tag>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 编辑弹窗 -->
    <el-dialog v-model="editVisible" title="编辑用户" width="500px">
      <el-form :model="editForm" label-width="80px">
        <el-alert v-if="editForm.role !== user.role" type="warning" :closable="false" show-icon
          title="角色变更将撤销该账号已登记的设备会话"
          description="保存成功后需重新登录。通知连接默认每 30 秒复查一次，已建立的连接不会保证立即断开。" />
        <el-form-item label="昵称">
          <el-input v-model="editForm.nickname" />
        </el-form-item>
        <el-form-item label="角色">
          <el-select v-model="editForm.role" style="width:100%;">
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
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>

    <!-- 离职移交弹窗 -->
    <el-dialog v-model="transferVisible" title="离职移交" width="560px">
      <el-alert type="warning" :closable="false" show-icon
        title="把该账号名下的个人素材、生成记录、应用授权、待核对渲染与资源额度转交给另一个账号"
        description="用量账本历史、通知、偏好与审计记录留在原账号；短剧项目文件存放在渲染服务的账号工作区，不在本次移交范围。" />
      <el-form label-width="90px" style="margin-top:12px;">
        <el-form-item label="接收账号">
          <el-select
            v-model="transferForm.targetId"
            filterable
            remote
            clearable
            :remote-method="loadTargets"
            :loading="targetLoading"
            placeholder="搜索用户名"
            style="width:100%;"
          >
            <el-option
              v-for="item in targetOptions"
              :key="item.id"
              :label="`${item.nickname || item.username}（${item.username}）`"
              :value="String(item.id)"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="移交原因">
          <el-input v-model="transferForm.reason" maxlength="200" show-word-limit
            placeholder="必填，会写入审计日志" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="transferVisible = false">取消</el-button>
        <el-button type="primary" :loading="transferSaving" @click="handleTransfer">确认移交</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import WorkshopGrantPanel from '@/components/WorkshopGrantPanel.vue'
import WorkshopGrantHistory from '@/components/WorkshopGrantHistory.vue'
import ResourceBudgetPanel from '@/components/ResourceBudgetPanel.vue'
import { ref as grantRef } from 'vue'
const grantHistoryRevision = grantRef(0)
import { useAuthStore as useGrantOperator } from '@/stores/auth'
import { useRoute as useGrantRoute } from 'vue-router'
const grantOperator = useGrantOperator()
const grantRoute = useGrantRoute()
import { ref, reactive, onMounted, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, User, Message, Clock, Timer, Edit, View, DataLine, TrendCharts, Coin, Wallet } from '@element-plus/icons-vue'
import adminRequest, { getAdminUser, updateAdminUser, type AdminUser } from '@/api/admin'
import request from '@/api/request'
import { fetchAllCustomModels } from '@/api/models'

const route = useRoute()
const router = useRouter()
const userId = computed(() => route.params.id as string)

const defaultAvatar = 'https://api.dicebear.com/7.x/initials/svg?backgroundColor=6366f1&textColor=ffffff&fontSize=40'
const getInitial = (name: string) => name ? name.charAt(0).toUpperCase() : '?'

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

const formatQuota = (q: number) => {
  if (q >= 1000000) return (q / 1000000).toFixed(1) + 'M'
  if (q >= 1000) return (q / 1000).toFixed(1) + 'K'
  return q.toString()
}

const maskKey = (key: string) => {
  if (!key) return '—'
  if (key.length <= 8) return key
  return key.slice(0, 6) + '****' + key.slice(-4)
}

// ===== 用户信息 =====
const user = ref<AdminUser>({} as AdminUser)
const userLoading = ref(false)

// 模型名称映射
const modelNameMap = ref<Record<string, string>>({})
const fetchAllModels = async () => {
  try {
    const list = await fetchAllCustomModels()
    const map: Record<string, string> = {}
    for (const m of list) {
      if (m.name) map[m.name] = m.name
    }
    modelNameMap.value = map
  } catch { /* 静默 */ }
}
const getModelDisplay = (model: string) => modelNameMap.value[model] || model

const fetchUser = async () => {
  userLoading.value = true
  try {
    const res = await getAdminUser(userId.value)
    user.value = res as any
  } catch {
    // fallback: 从列表接口取
    try {
      const res: any = await adminRequest.get('/admin/users', { params: { page: 1, limit: 1 } })
      const data = res?.data ?? res
      const list = Array.isArray(data) ? data : (data?.data || [])
      const found = list.find((u: any) => String(u.id) === userId.value)
      if (found) user.value = found
    } catch {}
  } finally {
    userLoading.value = false
  }
}

// ===== Tab =====
const activeTab = ref('tokens')

// ===== Token 列表 =====
const userTokens = ref<any[]>([])
const tokensLoading = ref(false)

const fetchTokens = async () => {
  tokensLoading.value = true
  try {
    const res = await request.get('/models/tokens', { params: { userId: userId.value, pageSize: 100 } })
    const data = res?.data ?? res
    const list = Array.isArray(data) ? data : (data?.list || data?.items || [])
    userTokens.value = list.map((t: any) => ({
      ...t,
      models: typeof t.models === 'string' ? JSON.parse(t.models || '[]') : (t.models || []),
    }))
  } catch {
    // fallback: 获取全部 token 后前端过滤
    try {
      const res = await request.get('/models/tokens', { params: { pageSize: 500 } })
      const data = res?.data ?? res
      const list = Array.isArray(data) ? data : (data?.list || data?.items || [])
      userTokens.value = list
        .filter((t: any) => String(t.userId) === userId.value)
        .map((t: any) => ({
          ...t,
          models: typeof t.models === 'string' ? JSON.parse(t.models || '[]') : (t.models || []),
        }))
    } catch {}
  } finally {
    tokensLoading.value = false
  }
}

const goToToken = (row: any) => {
  router.push({ name: 'AdminModels', query: { tab: 'tokens', token: row.name } })
}

// ===== 用量统计 =====
const usage = reactive({
  totalTokens: 0,
  todayTokens: 0,
  monthTokens: 0,
  totalCost: 0,
})

const fetchUsage = async () => {
  try {
    // 尝试用户级别的用量接口
    const res: any = await request.get(`/models/tokens/usage`, { params: { userId: userId.value } })
    const data = res?.data ?? res
    if (data) {
      usage.totalTokens = data.totalTokens || data.total || 0
      usage.todayTokens = data.todayTokens || data.today || 0
      usage.monthTokens = data.monthTokens || data.month || 0
      usage.totalCost = data.totalCost || 0
    }
  } catch {
    // 接口不可用时从 token 列表汇总
    const totalUsed = userTokens.value.reduce((sum, t) => sum + (t.usedQuota || 0), 0)
    usage.totalTokens = totalUsed
  }
}

// ===== 登录历史 =====
const loginHistory = ref<any[]>([])
const loginsLoading = ref(false)

const fetchLoginHistory = async () => {
  loginsLoading.value = true
  try {
    const res: any = await adminRequest.get(`/admin/users/${userId.value}/logins`, { params: { limit: 20 } })
    const data = res?.data ?? res
    loginHistory.value = Array.isArray(data) ? data : (data?.list || data?.items || [])
  } catch {
    // 接口暂未实现，显示空
    loginHistory.value = []
  } finally {
    loginsLoading.value = false
  }
}

// ===== 编辑 =====
const editVisible = ref(false)
const saving = ref(false)
const editForm = reactive({ nickname: '', role: '', isActive: true })

const handleEdit = () => {
  editForm.nickname = user.value.nickname || ''
  editForm.role = user.value.role
  editForm.isActive = user.value.isActive
  editVisible.value = true
}

const handleSave = async () => {
  saving.value = true
  try {
    await updateAdminUser(userId.value, {
      nickname: editForm.nickname,
      role: editForm.role,
      isActive: editForm.isActive,
    })
    ElMessage.success('用户信息已更新')
    editVisible.value = false
    fetchUser()
  } catch {
  } finally {
    saving.value = false
  }
}

// ========== 离职移交 ==========
const transferVisible = ref(false)
const transferSaving = ref(false)
const targetLoading = ref(false)
const targetOptions = ref<{ id: string; username: string; nickname?: string }[]>([])
const transferForm = reactive({ targetId: '', reason: '' })

const loadTargets = async (search = '') => {
  targetLoading.value = true
  try {
    const res: any = await request.get('/admin/users', { params: { page: 1, limit: 50, search } })
    const data = res?.data ?? res
    const list = Array.isArray(data) ? data : (data?.list ?? data?.users ?? data?.items ?? [])
    targetOptions.value = list
      .filter((item: any) => item && item.id && String(item.id) !== String(userId.value))
      .map((item: any) => ({ id: String(item.id), username: item.username, nickname: item.nickname }))
  } catch {
    targetOptions.value = []
  } finally {
    targetLoading.value = false
  }
}

const openTransfer = () => {
  transferForm.targetId = ''
  transferForm.reason = ''
  transferVisible.value = true
  void loadTargets()
}

const handleTransfer = async () => {
  if (!transferForm.targetId) {
    ElMessage.warning('请选择接收账号')
    return
  }
  if (!transferForm.reason.trim()) {
    ElMessage.warning('请填写移交原因')
    return
  }
  transferSaving.value = true
  try {
    const res: any = await request.post(`/admin/users/${userId.value}/transfer`, {
      targetId: transferForm.targetId,
      reason: transferForm.reason.trim(),
    })
    const data = res?.data ?? res
    const moved = data?.transferred ?? {}
    const summary = Object.entries(moved)
      .map(([key, value]) => `${key} ${value}`)
      .join('、')
    ElMessage.success(summary ? `移交完成：${summary}` : '移交完成')
    transferVisible.value = false
  } catch (err: any) {
    ElMessage.error(err?.response?.data?.message || '移交失败')
  } finally {
    transferSaving.value = false
  }
}

// ========== 全景档案 ==========
const panorama = ref<any>(null)
const panoramaLoading = ref(false)
const panoramaError = ref('')
const fmt = (value: unknown) => {
  try { return BigInt(String(value ?? 0)).toLocaleString('zh-CN') } catch { return String(value ?? 0) }
}

const loadPanorama = async () => {
  if (!userId.value) return
  panoramaLoading.value = true
  panoramaError.value = ''
  try {
    const res: any = await request.get(`/admin/users/${userId.value}/panorama`)
    const data = res?.data ?? res
    if (!data?.account) throw new Error('invalid panorama')
    panorama.value = data
  } catch (err: any) {
    panorama.value = null
    panoramaError.value = err?.response?.data?.message || '全景档案读取失败'
  } finally {
    panoramaLoading.value = false
  }
}

// 懒加载：只有真的点开这个页签才拉取，不给每次进详情页都加请求
watch(() => activeTab.value, tab => {
  if (tab === 'panorama' && !panorama.value && !panoramaLoading.value) void loadPanorama()
})

const goBack = () => {
  router.push({ name: 'AdminUsers' })
}

onMounted(() => {
  fetchAllModels()
  fetchUser().then(() => {
    fetchTokens().then(() => fetchUsage())
  })
  fetchLoginHistory()
})
</script>

<style lang="scss" scoped>
.user-detail-view {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.pano-title { margin: 18px 0 8px; font-size: 14px; color: var(--el-text-color-primary); }
.pano-hint { font-size: 13px; color: var(--text-regular); margin: 0; }
.pano-list { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.9; color: var(--text-regular); }
.pano-list li { overflow-wrap: anywhere; }
.back-bar {
  :deep(.el-button) {
    color: rgba(255, 255, 255, 0.55);
    font-size: 13px;
    padding: 0;

    &:hover { color: #A5B4FC; }
  }
}

// ===== 用户信息卡片 =====
.user-card {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 24px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 14px;
  backdrop-filter: blur(12px);

  .user-card-left {
    flex-shrink: 0;

    .avatar-fallback {
      font-size: 28px;
      font-weight: 700;
      color: #fff;
    }
  }

  .user-card-center {
    flex: 1;
    min-width: 0;

    .user-name-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 10px;

      .user-display-name {
        font-size: 20px;
        font-weight: 700;
        color: rgba(255, 255, 255, 0.9);
      }
    }

    .user-meta-row {
      display: flex;
      gap: 20px;
      flex-wrap: wrap;

      .meta-item {
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 13px;
        color: rgba(255, 255, 255, 0.45);

        .el-icon { font-size: 14px; }
      }
    }
  }

  .user-card-right {
    flex-shrink: 0;
  }
}

// ===== Tab =====
.detail-tabs {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 14px;
  padding: 0 20px 20px;
  backdrop-filter: blur(12px);
}

:deep(.dark-tabs) {
  .el-tabs__header {
    margin-bottom: 0;
  }

  .el-tabs__nav-wrap::after {
    background: rgba(255, 255, 255, 0.06);
  }

  .el-tabs__item {
    color: rgba(255, 255, 255, 0.5);

    &.is-active {
      color: #A5B4FC;
    }

    &:hover {
      color: rgba(255, 255, 255, 0.7);
    }
  }

  .el-tabs__active-bar {
    background: #6366F1;
  }
}

.tab-content {
  padding-top: 16px;
}

// ===== Token 表格 =====
.key-code {
  background: rgba(255, 255, 255, 0.06);
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.7);
  font-family: 'SF Mono', monospace;
}

.model-chip {
  margin-right: 4px;
  margin-bottom: 4px;
}

.quota-text {
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.85);
}

.quota-used {
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.55);
}

// ===== 用量卡片 =====
.usage-cards {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  margin-bottom: 16px;
}

.usage-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  transition: all 0.2s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(99, 102, 241, 0.3);
  }

  .usage-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .usage-info {
    .usage-value {
      font-size: 22px;
      font-weight: 700;
      color: #fff;
      font-variant-numeric: tabular-nums;
    }

    .usage-label {
      font-size: 12px;
      color: rgba(255, 255, 255, 0.45);
      margin-top: 2px;
    }
  }
}

// ===== 表格深色 =====
:deep(.el-table) {
  background: transparent;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.04);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.65);
  font-size: 13px;

  .el-table__header th {
    font-weight: 500;
    font-size: 12px;
  }
}

// ===== 对话框 =====
:deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;

  .el-dialog__header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    padding: 16px 24px;
  }

  .el-dialog__title { color: #fff; font-weight: 600; }

  .el-dialog__body { padding: 24px; }

  .el-form-item__label { color: rgba(255, 255, 255, 0.75); }

  .el-input__wrapper,
  .el-textarea__inner {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;

    &:hover, &:focus { border-color: rgba(99, 102, 241, 0.4); }
  }

  .el-select__wrapper {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
  }
}

// ===== 移动端 =====
@media (max-width: 767px) {
  .user-card {
    flex-direction: column;
    align-items: flex-start;
    gap: 14px;
    padding: 18px;

    .user-card-center {
      .user-name-row {
        .user-display-name { font-size: 18px; }
      }

      .user-meta-row {
        flex-direction: column;
        gap: 8px;
      }
    }
  }

  .usage-cards {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 480px) {
  .usage-cards {
    grid-template-columns: 1fr;
  }
}
</style>
