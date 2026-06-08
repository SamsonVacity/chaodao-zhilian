<!--
  个人中心
  包含：基本信息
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

    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { ArrowLeft } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'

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

onMounted(async () => {
  // 从后端获取完整用户信息（登录时返回的 user 可能缺少 email/createdAt 等字段）
  await authStore.fetchProfile()
})
</script>

<style lang="scss" scoped>
.profile-page {
  max-width: 960px;
  margin: 0 auto;
  padding: 24px;
}

// 暗色主题覆盖
:deep(.el-card) {
  background: rgba(255, 255, 255, 0.04) !important;
  border: 1px solid rgba(255, 255, 255, 0.06) !important;
  .el-card__header {
    color: rgba(255, 255, 255, 0.9);
    border-bottom-color: rgba(255, 255, 255, 0.06);
  }
  .el-card__body {
    background: transparent;
  }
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
    td, th {
      border-color: rgba(255, 255, 255, 0.06) !important;
    }
    .el-descriptions__label {
      color: rgba(255, 255, 255, 0.55) !important;
      background: rgba(255, 255, 255, 0.03) !important;
      font-weight: 500;
    }
    .el-descriptions__content {
      color: rgba(255, 255, 255, 0.85) !important;
      background: rgba(255, 255, 255, 0.01) !important;
    }
  }
}

:deep(.el-tabs__item) {
  color: rgba(255, 255, 255, 0.55);
  &.is-active {
    color: #A5B4FC;
  }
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

}
</style>
