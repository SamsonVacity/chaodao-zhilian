<!--
  管理后台布局
  顶部导航栏 + 侧边菜单（用户/角色/服务/审计）+ 内容区
-->
<template>
  <div class="admin-layout">
    <!-- 顶部导航栏 -->
    <div class="admin-header">
      <div class="header-left">
        <el-button link @click="$router.push('/')">
          <el-icon><ArrowLeft /></el-icon>
          返回首页
        </el-button>
        <el-divider direction="vertical" />
        <h1 class="admin-title">
          <el-icon><Setting /></el-icon>
          管理后台
        </h1>
      </div>
      <div class="header-right">
        <el-tag type="danger" size="small" effect="dark">管理员</el-tag>
        <el-dropdown trigger="click" @command="handleCommand">
          <span class="admin-user-dropdown">
            <el-icon><User /></el-icon>
            {{ user?.nickname || user?.username }}
            <el-icon class="el-icon--right"><ArrowDown /></el-icon>
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item divided command="logout">
                <el-icon><SwitchButton /></el-icon>退出登录
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </div>

    <div class="admin-body">
      <!-- 侧边导航 -->
      <el-menu
        :default-active="activeMenu"
        class="admin-sidebar"
        router
      >
        <el-menu-item index="/admin/dashboard">
          <el-icon><Odometer /></el-icon>
          <span>仪表盘</span>
        </el-menu-item>
        <el-menu-item index="/admin/users">
          <el-icon><User /></el-icon>
          <span>用户管理</span>
        </el-menu-item>
        <el-menu-item index="/admin/roles">
          <el-icon><UserFilled /></el-icon>
          <span>角色管理</span>
        </el-menu-item>
        <el-menu-item index="/admin/services">
          <el-icon><Monitor /></el-icon>
          <span>服务管理</span>
        </el-menu-item>
        <el-menu-item index="/admin/audit">
          <el-icon><Document /></el-icon>
          <span>操作审计</span>
        </el-menu-item>
        <el-menu-item index="/admin/models">
          <el-icon><Monitor /></el-icon>
          <span>AI 模型管理</span>
        </el-menu-item>
        <el-menu-item index="/admin/terminal">
          <el-icon><Connection /></el-icon>
          <span>终端管理</span>
        </el-menu-item>
        <el-menu-item index="/admin/keys">
          <el-icon><Key /></el-icon>
          <span>密钥管理</span>
        </el-menu-item>
      </el-menu>

      <!-- 内容区域 -->
      <div class="admin-content">
        <router-view />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import {
  ArrowLeft, ArrowDown, Setting, User, UserFilled, Monitor, Document,
  Odometer, SwitchButton, Connection, Key
} from '@element-plus/icons-vue'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const user = computed(() => authStore.user)
const activeMenu = computed(() => route.path)

const handleCommand = async (command: string) => {
  if (command === 'ai') {
    try {
      const authStore2 = useAuthStore()
      const resp = await fetch('/admin-api/api/v1/admin/openclaw/token', {
        headers: { Authorization: `Bearer ${authStore2.token}` }
      })
      const res: any = await resp.json()
      const token = res?.token
      if (token) {
        window.open(`/admin/ai?token=${encodeURIComponent(token)}`, '_blank')
      } else {
        ElMessage.error('获取 AI 助手授权失败')
      }
    } catch (err: any) {
      if (err?.response?.status === 403) {
        ElMessage.error('需要管理员权限')
      } else {
        ElMessage.error('获取 AI 助手授权失败，请稍后重试')
      }
    }
  } else if (command === 'logout') {
    authStore.logout()
    router.push('/login')
  }
}
</script>

<style lang="scss" scoped>
.admin-layout {
  min-height: 100vh;
  background: linear-gradient(180deg, #050510 0%, #0C0C1D 50%, #12122A 100%);
}

// ========================================
// 顶部导航栏 - 深空玻璃
// ========================================
.admin-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  height: 56px;
  background: rgba(8, 8, 20, 0.88);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  position: sticky;
  top: 0;
  z-index: 100;

  .header-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .admin-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    letter-spacing: 1px;
  }

  .admin-user-dropdown {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    color: rgba(255, 255, 255, 0.75);
    cursor: pointer;
    padding: 6px 12px;
    border-radius: 8px;
    transition: all 0.2s;
    border: 1px solid transparent;

    &:hover {
      background: rgba(99, 102, 241, 0.1);
      border-color: rgba(99, 102, 241, 0.2);
      color: #fff;
    }
  }
}

// ========================================
// 内容区
// ========================================
.admin-body {
  display: flex;
  min-height: calc(100vh - 56px);
}

// ========================================
// 侧边栏 - 深空渐变
// ========================================
.admin-sidebar {
  width: 220px;
  min-height: 100%;
  background: rgba(8, 8, 20, 0.65);
  backdrop-filter: blur(16px);
  border-right: 1px solid rgba(255, 255, 255, 0.05);
  padding-top: 8px;

  // 覆盖 el-menu 深色
  --el-menu-bg-color: transparent;
  --el-menu-text-color: rgba(255, 255, 255, 0.55);
  --el-menu-hover-bg-color: rgba(124, 58, 237, 0.08);
  --el-menu-active-color: #A78BFA;

  :deep(.el-menu-item) {
    height: 48px;
    line-height: 48px;
    font-size: 14px;
    margin: 2px 8px;
    border-radius: 10px;
    transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    border-left: 3px solid transparent;
    padding-left: 16px !important;

    &:hover {
      background: rgba(124, 58, 237, 0.08);
      border-left-color: rgba(124, 58, 237, 0.3);
    }

    &.is-active {
      background: linear-gradient(90deg, rgba(124, 58, 237, 0.12), rgba(6, 182, 212, 0.04));
      border-left-color: #7C3AED;
      color: #A78BFA;
      font-weight: 500;
      box-shadow: inset 0 0 16px rgba(124, 58, 237, 0.08);
    }
  }
}

// ========================================
// 内容区背景
// ========================================
.admin-content {
  flex: 1;
  padding: 24px;
  min-width: 0;
  background: transparent;
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .admin-header {
    padding: 0 14px;
    height: 48px;

    .admin-title {
      font-size: 15px;
      gap: 6px;
      .el-icon { font-size: 16px; }
    }

    .header-left {
      .el-divider--vertical { display: none; }
      .el-button--text { font-size: 12px; padding: 4px; }
    }

    .admin-user-dropdown {
      padding: 4px 8px;
      font-size: 13px;
      span { display: none; }
    }
  }

  .admin-body {
    flex-direction: column;
  }

  // 侧边栏改为可滑动顶部 Tab
  .admin-sidebar {
    width: 100%;
    min-height: auto;
    border-right: none;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    padding: 0;
    display: flex;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;

    :deep(.el-menu) {
      display: flex;
      flex-direction: row;
      border-bottom: none;
      flex-shrink: 0;
    }

    :deep(.el-menu-item) {
      flex-shrink: 0;
      height: 44px;
      line-height: 44px;
      font-size: 13px;
      margin: 4px 2px;
      border-radius: 8px;
      border-left: none;
      border-bottom: 2px solid transparent;
      padding: 0 14px !important;

      &.is-active {
        background: linear-gradient(180deg, rgba(99, 102, 241, 0.15), rgba(99, 102, 241, 0.03));
        border-bottom-color: #6366F1;
        border-left-color: transparent;
      }

      span { margin-left: 6px; }
    }
  }

  .admin-content {
    padding: 16px;
  }
}

@media (min-width: 768px) and (max-width: 1023px) {
  .admin-sidebar {
    width: 180px;
  }
  .admin-content {
    padding: 20px;
  }
}
</style>
