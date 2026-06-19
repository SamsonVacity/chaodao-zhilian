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
      <h1>个人中心</h1>
      <p class="subtitle">{{ user?.username }} · {{ user?.role === 'admin' ? '管理员' : '用户' }}</p>
    </div>

    <el-tabs v-model="activeTab" class="profile-tabs">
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
          <el-descriptions :column="2" border>
            <el-descriptions-item label="用户名">{{ user?.username }}</el-descriptions-item>
            <el-descriptions-item label="邮箱">{{ user?.email || '未绑定' }}</el-descriptions-item>
            <el-descriptions-item label="昵称">{{ user?.nickname || '未设置' }}</el-descriptions-item>
            <el-descriptions-item label="手机号">{{ user?.phone || '未设置' }}</el-descriptions-item>
            <el-descriptions-item label="所在地">{{ user?.location || '未设置' }}</el-descriptions-item>
            <el-descriptions-item label="个人网站">{{ user?.website || '未设置' }}</el-descriptions-item>
            <el-descriptions-item label="个人简介" :span="2">{{ user?.bio || '暂无简介' }}</el-descriptions-item>
            <el-descriptions-item label="角色">{{ user?.role === 'admin' ? '管理员' : '用户' }}</el-descriptions-item>
            <el-descriptions-item label="注册时间">{{ formatTime(user?.createdAt) || '未知' }}</el-descriptions-item>
          </el-descriptions>
        </el-card>
      </el-tab-pane>

      <!-- 修改密码 -->
      <el-tab-pane label="修改密码" name="password">
        <el-card>
          <template #header>修改密码</template>
          <el-form
            ref="passwordFormRef"
            :model="passwordForm"
            :rules="passwordRules"
            label-width="100px"
            style="max-width: 400px"
          >
            <el-form-item label="当前密码" prop="oldPassword">
              <el-input v-model="passwordForm.oldPassword" type="password" show-password placeholder="请输入当前密码" />
            </el-form-item>
            <el-form-item label="新密码" prop="newPassword">
              <el-input v-model="passwordForm.newPassword" type="password" show-password placeholder="请输入新密码" />
            </el-form-item>
            <el-form-item label="确认密码" prop="confirmPassword">
              <el-input v-model="passwordForm.confirmPassword" type="password" show-password placeholder="请再次输入新密码" />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" @click="handleChangePassword" :loading="passwordLoading">
                修改密码
              </el-button>
            </el-form-item>
          </el-form>
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <!-- 编辑信息对话框 -->
    <el-dialog v-model="editDialogVisible" title="编辑个人信息" width="560px">
      <el-form
        ref="editFormRef"
        :model="editForm"
        :rules="editRules"
        label-width="80px"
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
        <el-form-item label="所在地" prop="location">
          <el-input v-model="editForm.location" placeholder="如：北京" maxlength="100" />
        </el-form-item>
        <el-form-item label="个人网站" prop="website">
          <el-input v-model="editForm.website" placeholder="https://..." maxlength="500" />
        </el-form-item>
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
        <el-button @click="editDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveProfile" :loading="editLoading">
          保存
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, computed } from 'vue'
import { ArrowLeft, Edit } from '@element-plus/icons-vue'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { parseApiError } from '@/utils/api-error'
import { useAuthStore } from '@/stores/auth'
import request from '@/api/request'

const authStore = useAuthStore()
const user = computed(() => authStore.user)

const activeTab = ref('info')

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

// ========== 工具函数 ==========
const formatTime = (dateStr?: string | null) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  })
}

onMounted(async () => {
  await authStore.fetchProfile()
})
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
