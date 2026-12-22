<!--
  个人中心
  包含：基本信息 + 编辑功能 + 修改密码
-->
<template>
  <div class="profile-page">
    <div class="page-header">
      <el-button link class="back-btn" @click="$router.push('/')">
        <el-icon><ArrowLeft /></el-icon>
        返回首页
      </el-button>
      <div class="account-banner">
        <el-avatar :size="60" :src="user?.avatar || undefined">{{ (user?.nickname || user?.username || '我').slice(0, 1) }}</el-avatar>
        <div class="account-name">
          <h1>个人中心</h1>
          <p class="subtitle">{{ user?.nickname || user?.username }} · {{ user?.role === 'admin' ? '管理员' : '用户' }}</p>
        </div>
        <el-button class="security-link" plain @click="activeTab = 'mfa'">管理两步验证 →</el-button>
      </div>
    </div>

    <el-tabs v-model="activeTab" class="profile-tabs" @keydown.enter="activateProfileTab">
      <!-- 基本信息 -->
      <el-tab-pane label="基本信息" name="info">
        <el-card>
          <template #header>
            <div class="card-header">
              <span>账户信息</span>
              <el-button type="primary" link @click="openEditDialog">
                <el-icon><Edit /></el-icon>
                编辑
              </el-button>
            </div>
          </template>
          <el-descriptions :column="compactProfile ? 1 : 2" border>
            <el-descriptions-item label="用户名">{{ user?.username }}</el-descriptions-item>
            <el-descriptions-item label="邮箱">{{ user?.email || '未绑定' }}</el-descriptions-item>
            <el-descriptions-item label="昵称">{{ user?.nickname || '未设置' }}</el-descriptions-item>
            <el-descriptions-item label="手机号">{{ user?.phone || '未设置' }}</el-descriptions-item>
            <el-descriptions-item label="个人简介" :span="compactProfile ? 1 : 2">{{ user?.bio || '暂无简介' }}</el-descriptions-item>
            <el-descriptions-item label="角色">{{ user?.role === 'admin' ? '管理员' : '用户' }}</el-descriptions-item>
            <el-descriptions-item v-if="lastLoginText" label="最近登录">{{ lastLoginText }}</el-descriptions-item>
            <el-descriptions-item label="注册时间">{{ formatTime(user?.createdAt) || '未知' }}</el-descriptions-item>
          </el-descriptions>
        </el-card>
        <!-- 邮箱验证 -->
        <el-card class="verify-card" shadow="never">
          <template #header>
            <div class="card-header">
              <span>邮箱验证</span>
              <el-tag v-if="emailState.loading" type="info" size="small">读取中</el-tag>
              <el-tag v-else-if="emailState.verified" type="success" size="small">已验证</el-tag>
              <el-tag v-else type="warning" size="small">未验证</el-tag>
            </div>
          </template>
          <p class="hint-note" v-if="!emailState.email">账号还没有邮箱，请先点右上角「编辑」填写邮箱。</p>
          <template v-else>
            <p class="hint-note">
              当前邮箱：{{ emailState.email }}。
              <template v-if="!emailState.verified">验证链接 24 小时内有效，且只能使用一次。</template>
            </p>
            <div v-if="!emailState.verified" class="verify-actions">
              <el-button type="primary" :loading="sending" @click="sendVerification">发送验证信</el-button>
              <el-input v-model="verifyToken" class="verify-input" placeholder="粘贴验证信中的令牌" />
              <el-button type="primary" :loading="verifying" @click="submitVerify">完成验证</el-button>
            </div>
          </template>
          <p v-if="emailNotice" role="status" class="hint-note">{{ emailNotice }}</p>
          <p v-if="emailError" role="alert" class="error-note">{{ emailError }}</p>
        </el-card>
      </el-tab-pane>
      <el-tab-pane label="资源额度" name="resources" lazy>
        <ResourceBalances
          v-if="activeTab === 'resources' && user?.id"
          :key="user.id"
          :owner="String(user.id)"
        />
        <PendingRenders v-if="activeTab === 'resources' && user?.id" :key="`pending:${user.id}`" />
        <ResourceHistory v-if="activeTab === 'resources' && user?.id" :owner="String(user.id)" />
      </el-tab-pane>
      <el-tab-pane label="模型用量" name="model-usage" lazy>
        <ModelUsagePanel v-if="activeTab === 'model-usage' && user?.id" :key="`usage:${user.id}`" />
        <ModelBudgetPanel v-if="activeTab === 'model-usage' && user?.id" :key="`budget:${user.id}`" />
      </el-tab-pane>

      <!-- 修改密码 -->
      <el-tab-pane label="修改密码" name="password">
        <el-card>
          <template #header>修改密码</template>
          <el-form
            ref="passwordFormRef"
            :model="passwordForm"
            :rules="passwordRules"
            label-position="top"
            style="max-width: 460px"
            @submit.prevent="!passwordLoading && handleChangePassword()"
          >
            <el-form-item label="当前密码" prop="oldPassword">
              <el-input v-model="passwordForm.oldPassword" autocomplete="current-password" type="password" show-password placeholder="请输入当前密码" />
            </el-form-item>
            <el-form-item label="新密码" prop="newPassword">
              <el-input v-model="passwordForm.newPassword" autocomplete="new-password" type="password" show-password placeholder="请输入新密码" />
              <div class="password-guide" aria-live="polite">
                <meter v-if="passwordForm.newPassword" min="0" max="3" low="2" high="3" optimum="3" :value="profilePasswordScore(passwordForm.newPassword)" aria-label="密码强度参考" />
                {{ ['建议使用至少 12 位、不重复的长密码', '偏弱，建议增加长度并避免重复字符', '一般，可增加长度或混合不同字符', '较强，请勿与其他账号共用'][profilePasswordScore(passwordForm.newPassword)] }}
              </div>
            </el-form-item>
            <el-form-item label="确认密码" prop="confirmPassword">
              <el-input v-model="passwordForm.confirmPassword" autocomplete="new-password" type="password" show-password placeholder="请再次输入新密码" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" native-type="submit" :loading="passwordLoading">
                修改密码
              </el-button>
            </el-form-item>
          </el-form>
        </el-card>
        <!-- 危险操作：注销账号 -->
        <el-card class="danger-card" shadow="never">
          <template #header>注销账号</template>
          <p class="danger-note">
            注销后本账号立即无法登录，所有设备会话同时失效，且不可恢复。
            已生成的项目、素材、表情与短剧成片会作为管理员历史资产继续保留，
            不再与本账号关联，也无法再通过本账号访问。
          </p>
          <el-form @submit.prevent>
            <el-form-item label="登录密码">
              <el-input
                v-model="closeForm.password"
                type="password"
                show-password
                autocomplete="current-password"
                placeholder="当前登录密码"
              />
            </el-form-item>
            <el-button type="danger" :loading="closing" @click="submitCloseAccount">
              注销账号
            </el-button>
          </el-form>
        </el-card>
      </el-tab-pane>
      <!-- 两步验证 -->
      <el-tab-pane label="两步验证" name="mfa">
        <el-card>
          <template #header>
            <div class="card-header">
              <span>两步验证（动态口令）</span>
              <el-tag v-if="mfaReadState !== 'ready'" type="info" size="small">{{ mfaReadState === 'loading' ? '读取中' : '状态未知' }}</el-tag>
              <el-tag v-else-if="mfaStatus.enabled" type="success" size="small">已开启</el-tag>
              <el-tag v-else type="info" size="small">未开启</el-tag>
            </div>
          </template>

          <p class="mfa-desc">
            开启后，登录时除了密码，还需要输入手机验证器 App 上显示的 6 位动态码。
            即使密码泄露，没有你的手机也登录不进来。推荐 Google Authenticator、
            Microsoft Authenticator 或 1Password 等任意支持 TOTP 的 App。
          </p>

          <div v-if="mfaReadState === 'loading'" class="mfa-block" role="status">正在读取两步验证状态…</div>
          <div v-else-if="mfaReadState === 'error'" class="mfa-block" role="alert">
            <p>无法确认两步验证是否开启，请重新读取。</p>
            <el-button @click="loadMfaStatus">重新读取状态</el-button>
          </div>
          <div v-else-if="mfaStatus.enabled" class="mfa-block">
            <el-alert
              type="success"
              :closable="false"
              show-icon
              :title="mfaStatus.recoveryCodesLeft === null ? '已开启，备用码数量未知' : `已开启，剩余 ${mfaStatus.recoveryCodesLeft} 个备用码`"
            />
            <div class="mfa-actions">
              <el-button @click="disableDialogVisible = true">关闭两步验证</el-button>
            </div>
          </div>

          <div v-else class="mfa-block">
            <el-button type="primary" :loading="mfaLoading" @click="startMfaSetup">
              开启两步验证
            </el-button>
          </div>
        </el-card>
      </el-tab-pane>
      <el-tab-pane label="设备与登录" name="activity" lazy>
        <el-card>
          <AccountActivityPanel
            v-if="activeTab === 'activity' && user?.id"
            :key="user.id"
            :read-sessions="readSessions"
            :read-history="readHistory"
            :revoke-session="revokeSession"
          />
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <!-- 编辑信息对话框 -->
    <el-drawer v-model="editDialogVisible" title="编辑个人信息" size="min(500px, 100vw)" :close-on-click-modal="false" :close-on-press-escape="!editLoading" :show-close="!editLoading">
      <el-form
        ref="editFormRef"
        :model="editForm"
        :rules="editRules"
        label-position="top"
      >
        <el-form-item label="昵称" prop="nickname">
          <el-input v-model="editForm.nickname" placeholder="请输入昵称" maxlength="100" />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="editForm.email" placeholder="请输入邮箱" maxlength="255" />
        </el-form-item>
        <el-form-item label="手机号" prop="phone">
          <el-input v-model="editForm.phone" placeholder="请输入手机号" maxlength="20" />
        </el-form-item>
        <details class="optional-profile">
          <summary>更多资料 · 所在地与个人网站</summary>
          <el-form-item label="所在地" prop="location">
            <el-input v-model="editForm.location" placeholder="如：北京" maxlength="100" />
          </el-form-item>
          <el-form-item label="个人网站" prop="website">
            <el-input v-model="editForm.website" placeholder="https://..." maxlength="500" />
          </el-form-item>
        </details>
        <el-form-item label="头像" prop="avatar">
          <el-input v-model="editForm.avatar" placeholder="请输入头像 URL" maxlength="500" />
          <div v-if="editForm.avatar" class="avatar-preview">
            <img :src="editForm.avatar" alt="头像预览" @error="avatarError = true" />
          </div>
        </el-form-item>
        <el-form-item label="简介" prop="bio">
          <el-input v-model="editForm.bio" type="textarea" :rows="3" placeholder="介绍一下自己" maxlength="500" show-word-limit />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="editLoading" @click="editDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveProfile" :loading="editLoading">
          保存
        </el-button>
      </template>
    </el-drawer>
    <!-- 两步验证：绑定 -->
    <el-dialog v-model="mfaSetupVisible" title="绑定身份验证器" width="min(520px, 94vw)" :close-on-click-modal="false">
      <div v-if="mfaSetup" class="mfa-setup">
        <p class="mfa-step">1. 用手机验证器 App 扫描下面的二维码</p>
        <img v-if="mfaSetup.qrDataUrl" :src="mfaSetup.qrDataUrl" alt="两步验证二维码" class="mfa-qr" />
        <p class="mfa-step">扫不了？手动添加这个密钥：</p>
        <div class="mfa-secret">
          <code>{{ mfaSetup.secret }}</code>
          <el-button link type="primary" @click="copyText(mfaSetup.secret)">复制</el-button>
        </div>
        <p class="mfa-step">2. 输入 App 上显示的 6 位动态码确认</p>
        <el-input
          v-model="mfaCodeInput"
          maxlength="6"
          placeholder="6 位动态码"
          class="mfa-code-input"
          @keyup.enter="confirmMfaEnable"
        />
      </div>
      <div v-else class="mfa-recovery">
        <el-alert type="warning" :closable="false" show-icon title="备用码只显示这一次，请立刻保存" />
        <p class="mfa-step">手机丢失或换机时，每个备用码可以登录一次：</p>
        <div class="recovery-grid">
          <code v-for="c in mfaRecoveryCodes" :key="c">{{ c }}</code>
        </div>
        <div class="mfa-actions">
          <el-button link type="primary" @click="copyText(mfaRecoveryCodes.join('\n'))">复制全部</el-button>
          <el-button link type="primary" @click="downloadRecoveryCodes">下载 TXT</el-button>
        </div>
      </div>
      <template #footer>
        <template v-if="mfaSetup">
          <el-button @click="mfaSetupVisible = false">取消</el-button>
          <el-button type="primary" :loading="mfaLoading" @click="confirmMfaEnable">确认开启</el-button>
        </template>
        <el-button v-else type="primary" @click="mfaSetupVisible = false">我已保存</el-button>
      </template>
    </el-dialog>

    <!-- 两步验证：关闭 -->
    <el-dialog v-model="disableDialogVisible" title="关闭两步验证" width="440px">
      <el-form label-width="80px">
        <el-form-item label="密码">
          <el-input v-model="disableForm.password" type="password" show-password placeholder="当前登录密码" />
        </el-form-item>
        <el-form-item label="动态码">
          <el-input v-model="disableForm.code" placeholder="6 位动态码或备用码" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="disableDialogVisible = false">取消</el-button>
        <el-button type="danger" :loading="mfaLoading" @click="confirmMfaDisable">确认关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import ResourceBalances from '@/components/ResourceBalances.vue'
import PendingRenders from '@/components/PendingRenders.vue'
import ResourceHistory from '@/components/ResourceHistory.vue'
import ModelUsagePanel from '@/components/ModelUsagePanel.vue'
import ModelBudgetPanel from '@/components/ModelBudgetPanel.vue'
import { ref, reactive, onMounted, computed } from 'vue'
import { ArrowLeft, Edit } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { parseApiError } from '@/utils/api-error'
import { useAuthStore } from '@/stores/auth'
import { useRouter } from 'vue-router'
import request from '@/api/request'

const authStore = useAuthStore()
const router = useRouter()
const user = computed(() => authStore.user)

const activeTab = ref('info')

function activateProfileTab(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.repeat) return
  const tab = event.target
  if (!(tab instanceof HTMLElement) || !tab.matches('[role="tab"]') || tab.getAttribute('aria-disabled') === 'true') return
  event.preventDefault()
  tab.click()
}

import AccountActivityPanel from '@/components/AccountActivityPanel.vue'
type ActivityProps = InstanceType<typeof AccountActivityPanel>['$props']

// Both wrapped API results and direct responses are supported by the existing client.
function activityData<T>(response: unknown): T {
  const data = response && typeof response === 'object' && 'data' in response ? response.data : response
  return data as T
}

const readSessions: ActivityProps['readSessions'] = async () =>
  activityData(await request.get('/auth/sessions'))
const readHistory: ActivityProps['readHistory'] = async page =>
  activityData(await request.get('/auth/login-history', { params: { page, limit: 20 } }))
const revokeSession: ActivityProps['revokeSession'] = async id =>
  activityData(await request.delete(`/auth/sessions/${encodeURIComponent(id)}`))

// 仅展示本人资料实际提供的最近一次登录，不从管理后台请求审计记录。
const lastLoginText = computed(() => {
  const profile = user.value
  if (!profile || !('lastLoginAt' in profile)) return ''
  const value: unknown = profile.lastLoginAt
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return ''
  return formatTime(value)
})

// ========== 编辑信息 ==========
const editDialogVisible = ref(false)
const editLoading = ref(false)
const editFormRef = ref<FormInstance>()
const avatarError = ref(false)

const editForm = reactive({
  nickname: '',
  email: '',
  phone: '',
  location: '',
  website: '',
  avatar: '',
  bio: '',
})

const editRules: FormRules = {
  email: [
    { type: 'email', message: '请输入正确的邮箱地址', trigger: 'blur' },
  ],
  nickname: [
    { max: 100, message: '昵称不能超过 100 个字符', trigger: 'blur' },
  ],
}

const openEditDialog = () => {
  editForm.nickname = user.value?.nickname || ''
  editForm.email = user.value?.email || ''
  editForm.phone = (user.value as any)?.phone || ''
  editForm.location = (user.value as any)?.location || ''
  editForm.website = (user.value as any)?.website || ''
  editForm.avatar = user.value?.avatar || ''
  editForm.bio = (user.value as any)?.bio || ''
  avatarError.value = false
  editDialogVisible.value = true
}

const handleSaveProfile = async () => {
  if (!editFormRef.value) return
  await editFormRef.value.validate(async (valid) => {
    if (!valid) return

    editLoading.value = true
    try {
      await request.put('/auth/profile', {
        nickname: editForm.nickname || undefined,
        email: editForm.email || undefined,
        phone: editForm.phone || undefined,
        location: editForm.location || undefined,
        website: editForm.website || undefined,
        avatar: editForm.avatar || undefined,
        bio: editForm.bio || undefined,
      })
      ElMessage.success('个人信息已更新')
      editDialogVisible.value = false
      await authStore.fetchProfile()
    } catch (err: any) {
      ElMessage.error(parseApiError(err) || '更新失败')
    } finally {
      editLoading.value = false
    }
  })
}

// ========== 修改密码 ==========
const passwordFormRef = ref<FormInstance>()
const passwordLoading = ref(false)

const passwordForm = reactive({
  oldPassword: '',
  newPassword: '',
  confirmPassword: '',
})

const validateConfirmPassword = (_rule: any, value: string, callback: any) => {
  if (value !== passwordForm.newPassword) {
    callback(new Error('两次输入的密码不一致'))
  } else {
    callback()
  }
}

const passwordRules: FormRules = {
  oldPassword: [
    { required: true, message: '请输入当前密码', trigger: 'blur' },
  ],
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 6, message: '密码至少 6 个字符', trigger: 'blur' },
  ],
  confirmPassword: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    { validator: validateConfirmPassword, trigger: 'blur' },
  ],
}

const handleChangePassword = async () => {
  if (!passwordFormRef.value) return
  await passwordFormRef.value.validate(async (valid) => {
    if (!valid) return

    passwordLoading.value = true
    try {
      await request.put('/auth/password', {
        oldPassword: passwordForm.oldPassword,
        newPassword: passwordForm.newPassword,
      })
      ElMessage.success('密码修改成功')
      passwordForm.oldPassword = ''
      passwordForm.newPassword = ''
      passwordForm.confirmPassword = ''
      passwordFormRef.value?.resetFields()
    } catch (err: any) {
      ElMessage.error(parseApiError(err) || '修改失败')
    } finally {
      passwordLoading.value = false
    }
  })
}

// ========== 注销账号 ==========
const closeForm = reactive({ password: '' })
const closing = ref(false)

const submitCloseAccount = async () => {
  if (!closeForm.password) {
    ElMessage.warning('请输入登录密码')
    return
  }
  try {
    await ElMessageBox.confirm(
      '注销后账号立即无法登录且不可恢复，确定继续吗？',
      '注销账号',
      { type: 'warning', confirmButtonText: '确认注销', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  closing.value = true
  try {
    await request.post('/auth/account/close', { password: closeForm.password })
    ElMessage.success('账号已注销')
    authStore.logout()
    await router.push('/login')
  } catch (err: any) {
    ElMessage.error(parseApiError(err) || '注销失败')
  } finally {
    closing.value = false
  }
}

// ========== 两步验证 ==========
// ========== 邮箱验证 ==========
const emailState = reactive({ loading: true, email: null as string | null, verified: false })
const verifyToken = ref('')
const sending = ref(false)
const verifying = ref(false)
const emailNotice = ref('')
const emailError = ref('')

const loadEmailStatus = async () => {
  emailState.loading = true
  try {
    const res: any = await request.get('/auth/email/status')
    const data = res?.data ?? res
    emailState.email = typeof data?.email === 'string' ? data.email : null
    emailState.verified = data?.verified === true
    emailError.value = ''
  } catch (err: any) {
    emailError.value = parseApiError(err) || '邮箱状态读取失败'
  } finally {
    emailState.loading = false
  }
}

const sendVerification = async () => {
  sending.value = true
  emailNotice.value = ''
  emailError.value = ''
  try {
    await request.post('/auth/email/send-verification')
    emailNotice.value = '验证信已发送（当前为合成邮件通道，信件写入 mail_outbox 表）。'
  } catch (err: any) {
    emailError.value = parseApiError(err) || '发送失败'
  } finally {
    sending.value = false
  }
}

const submitVerify = async () => {
  const token = verifyToken.value.trim()
  if (!token) {
    emailError.value = '请粘贴验证信中的令牌'
    return
  }
  verifying.value = true
  emailNotice.value = ''
  emailError.value = ''
  try {
    await request.post('/auth/email/verify', { token })
    emailNotice.value = '邮箱已验证。'
    verifyToken.value = ''
    await loadEmailStatus()
  } catch (err: any) {
    emailError.value = parseApiError(err) || '验证失败，链接可能已过期'
  } finally {
    verifying.value = false
  }
}

void loadEmailStatus()

// ========== 两步验证 ==========
const mfaReadState = ref<'loading' | 'ready' | 'error'>('loading')
const mfaStatus = reactive({ enabled: false, recoveryCodesLeft: null as number | null })
const mfaLoading = ref(false)
const mfaSetupVisible = ref(false)
const mfaSetup = ref<{ secret: string; otpauthUri: string; qrDataUrl: string } | null>(null)
const mfaCodeInput = ref('')
const mfaRecoveryCodes = ref<string[]>([])
const disableDialogVisible = ref(false)
const disableForm = reactive({ password: '', code: '' })

const loadMfaStatus = async () => {
  mfaReadState.value = 'loading'
  try {
    const res: any = await request.get('/auth/mfa/status')
    const d = res?.data || res
    if (typeof d?.enabled !== 'boolean') throw new Error('两步验证状态格式异常')
    mfaStatus.enabled = d.enabled
    const count = d.recoveryCodesLeft
    mfaStatus.recoveryCodesLeft = Number.isSafeInteger(count) && count >= 0 ? count : null
    mfaReadState.value = 'ready'
  } catch {
    mfaReadState.value = 'error'
  }
}

const startMfaSetup = async () => {
  mfaLoading.value = true
  try {
    const res: any = await request.post('/auth/mfa/setup')
    const d = res?.data || res
    mfaSetup.value = { secret: d.secret, otpauthUri: d.otpauthUri, qrDataUrl: d.qrDataUrl }
    mfaCodeInput.value = ''
    mfaRecoveryCodes.value = []
    mfaSetupVisible.value = true
  } catch {
    // 错误提示已由请求拦截器统一弹出
  } finally {
    mfaLoading.value = false
  }
}

const confirmMfaEnable = async () => {
  if (!/^\d{6}$/.test(mfaCodeInput.value.trim())) {
    ElMessage.warning('请输入 6 位数字动态码')
    return
  }
  mfaLoading.value = true
  try {
    const res: any = await request.post('/auth/mfa/enable', { code: mfaCodeInput.value.trim() })
    const d = res?.data || res
    mfaRecoveryCodes.value = d?.recoveryCodes || []
    mfaSetup.value = null // 切到「展示备用码」视图
    await loadMfaStatus()
    ElMessage.success('两步验证已开启')
  } catch {
    // 拦截器已提示（动态码错误 / 过期）
  } finally {
    mfaLoading.value = false
  }
}

const confirmMfaDisable = async () => {
  if (!disableForm.password || !disableForm.code) {
    ElMessage.warning('请填写密码与动态码')
    return
  }
  mfaLoading.value = true
  try {
    await request.post('/auth/mfa/disable', {
      password: disableForm.password,
      code: disableForm.code.trim(),
    })
    disableDialogVisible.value = false
    disableForm.password = ''
    disableForm.code = ''
    await loadMfaStatus()
    ElMessage.success('两步验证已关闭')
  } catch {
    // 拦截器已提示（密码不正确 / 动态码错误）
  } finally {
    mfaLoading.value = false
  }
}

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('已复制')
  } catch {
    ElMessage.warning('浏览器拒绝写入剪贴板，请手动选择复制')
  }
}

const downloadRecoveryCodes = () => {
  const content = [
    'CDZL 超导智联 · 两步验证备用码',
    `账号：${user.value?.username || ''}`,
    `生成时间：${new Date().toLocaleString('zh-CN')}`,
    '每个备用码只能使用一次，请离线保存，不要放在网盘里。',
    '',
    mfaRecoveryCodes.value.join('\n'),
    '',
  ].join('\n')
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'cdzl-recovery-codes.txt'
  a.click()
  URL.revokeObjectURL(url)
}

// ========== 工具函数 ==========
const formatTime = (dateStr?: string | null) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  })
}

onMounted(async () => {
  await Promise.allSettled([authStore.fetchProfile(), loadMfaStatus()])
})
import { useMediaQuery } from '@vueuse/core'
const compactProfile = useMediaQuery('(max-width: 680px)')

// 仅作本地输入提示，不替代接口校验。
function profilePasswordScore(value: string): number {
  if (!value) return 0
  if (value.length < 10 || new Set(value).size < 5) return 1
  const groups = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z0-9]/].filter(re => re.test(value)).length
  return value.length >= 16 || (value.length >= 12 && groups >= 3) ? 3 : 2
}
</script>

<style lang="scss" scoped>
.profile-page {
  max-width: 960px;
  margin: 0 auto;
  padding: 24px;
}

:deep(.el-card) {
  background: rgba(255, 255, 255, 0.04) !important;
  border: 1px solid rgba(255, 255, 255, 0.06) !important;
  .el-card__header {
    color: rgba(255, 255, 255, 0.9);
    border-bottom-color: rgba(255, 255, 255, 0.06);
  }
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

:deep(.el-descriptions) {
  --el-descriptions-item-bordered-label-background: rgba(255, 255, 255, 0.04);
  --el-descriptions-item-bordered-content-background: rgba(255, 255, 255, 0.02);
  .el-descriptions__body {
    background: transparent !important;
    color: rgba(255, 255, 255, 0.85);
  }
  .el-descriptions__table {
    border-color: rgba(255, 255, 255, 0.06) !important;
    td, th { border-color: rgba(255, 255, 255, 0.06) !important; }
    .el-descriptions__label {
      color: rgba(255, 255, 255, 0.55) !important;
      background: rgba(255, 255, 255, 0.03) !important;
    }
    .el-descriptions__content {
      color: rgba(255, 255, 255, 0.85) !important;
    }
  }
}

:deep(.el-tabs__item) {
  color: rgba(255, 255, 255, 0.55);
  &.is-active { color: #A5B4FC; }
}
:deep(.el-tabs__nav-wrap::after) {
  background-color: rgba(255, 255, 255, 0.06);
}

.page-header {
  margin-bottom: 28px;
  .back-btn {
    color: rgba(255, 255, 255, 0.55);
    margin-bottom: 12px;
    font-size: 14px;
    &:hover { color: #a5b4fc; }
  }
  h1 {
    font-size: 24px;
    font-weight: 600;
    margin: 0 0 6px;
    color: #fff;
  }
}
.subtitle {
  color: rgba(255, 255, 255, 0.45);
  margin: 0;
  font-size: 14px;
}

.avatar-preview {
  margin-top: 8px;
  img {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    object-fit: cover;
    border: 2px solid rgba(255, 255, 255, 0.1);
  }
}

:deep(.el-dialog) {
  background: #1E1B4B;
  border: 1px solid rgba(255, 255, 255, 0.1);
  .el-dialog__title { color: #fff; }
  .el-dialog__header { border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
  .el-form-item__label { color: rgba(255, 255, 255, 0.75); }
  .el-input__wrapper {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
    &:hover, &:focus { border-color: rgba(99, 102, 241, 0.4); }
  }
  .el-textarea__inner {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: none;
    color: rgba(255, 255, 255, 0.85);
    &:hover, &:focus { border-color: rgba(99, 102, 241, 0.4); }
  }
}

.mfa-desc {
  margin: 0 0 16px;
  font-size: 13px;
  line-height: 1.7;
  color: rgba(255, 255, 255, 0.6);
}

.mfa-block {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mfa-actions {
  display: flex;
  gap: 12px;
  align-items: center;
}

.mfa-setup,
.mfa-recovery {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.mfa-step {
  margin: 0;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.7);
}

.mfa-qr {
  width: 200px;
  height: 200px;
  align-self: center;
  background: #fff;
  border-radius: 8px;
  padding: 6px;
}

.mfa-secret {
  display: flex;
  align-items: center;
  gap: 10px;
  code {
    flex: 1;
    padding: 8px 10px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.06);
    color: rgba(255, 255, 255, 0.85);
    letter-spacing: 1px;
    word-break: break-all;
  }
}

.mfa-code-input :deep(.el-input__inner) {
  text-align: center;
  letter-spacing: 6px;
  font-size: 18px;
}

.recovery-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
  code {
    padding: 6px 10px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.06);
    color: rgba(255, 255, 255, 0.85);
    text-align: center;
    letter-spacing: 1px;
  }
}

@media (max-width: 767px) {
  .profile-page { padding: 16px; }
  .page-header h1 { font-size: 20px; }
  :deep(.el-descriptions) .el-descriptions__body .el-descriptions__table {
    display: block;
    tbody, tr { display: block; }
    td { display: block; width: 100% !important; padding: 8px 12px; }
  }
}
</style>

<style scoped>
.profile-page .account-banner {
  display: flex; align-items: center; gap: 18px; margin: 16px 0;
  text-align: left; padding: clamp(16px, 3vw, 30px);
  border: 1px solid #9995ee40; border-radius: 20px;
  background: linear-gradient(110deg, #7860ec26, #29b9d313);
}
.account-banner .el-avatar { flex-shrink: 0; background: linear-gradient(135deg,#7551db,#087f9b); font-size: 24px; }
.account-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.profile-page .account-name h1 { margin: 0; font-size: 24px; }
.profile-page .account-name .subtitle { margin: 4px 0 0; }
.profile-page :deep(.el-descriptions__content) { overflow-wrap: anywhere; white-space: pre-wrap; }
.password-guide, .optional-profile summary { font-size: 13px; line-height: 1.6; color: var(--text-regular); }
.password-guide { width: 100%; margin-top: 6px; }
.password-guide meter { width: 100%; display: block; margin-bottom: 4px; }
.optional-profile summary { cursor: pointer; margin-bottom: 18px; }
.profile-page .danger-card { margin-top: 16px; border-color: var(--el-color-danger-light-7); }
.danger-note { font-size: 13px; line-height: 1.7; color: var(--text-regular); margin: 0 0 14px; }
.profile-page .verify-card { margin-top: 16px; }
.hint-note { font-size: 13px; line-height: 1.7; color: var(--text-regular); margin: 0 0 12px; }
.error-note { font-size: 13px; color: var(--el-color-danger); margin-top: 10px; }
.verify-actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.verify-actions .verify-input { flex: 1 1 240px; min-width: 200px; }
@media(max-width:680px) {
  .profile-page .account-banner { flex-wrap: wrap; gap: 12px; }
  .account-banner .security-link { width: 100%; }
  .profile-page :deep(.el-descriptions__table) { table-layout: fixed; }
  .profile-page :deep(.el-descriptions__label) { width: 92px; }
  .profile-page :deep(.el-dialog) { max-width: 94vw; }
}
</style>
