<!--
  首页 — 星辰宇宙主界面
  包含：StarfieldUniverse 星辰组件 + 顶部导航栏（登录/用户菜单）
-->
<template>
  <div class="home-view">
    <!-- 服务器监控仪表盘 -->
    <ServerDashboard />

    <!-- 主内容：万千星辰（2D 或 3D） -->
    <StarfieldUniverse v-if="currentMode === '2d'" />
    <StarfieldUniverse3D v-else />

    <!-- 首页内容层 -->
    <HomeContent />

    <!-- 2D/3D 切换按钮 -->
    <button class="mode-toggle" @click="toggleMode" :title="currentMode === '2d' ? '切换到 3D 视图' : '切换到 2D 视图'">
      {{ currentMode === '2d' ? '🌍 3D' : '🔭 2D' }}
    </button>
    
    <!-- 顶部导航栏 -->
    <header class="app-header">
      <div class="header-left">
      </div>
      
      <div class="header-right">
        <!-- 登录/用户菜单 -->
        <template v-if="isLoggedIn">
          <el-dropdown @command="handleUserCommand">
            <div class="user-info">
              <el-avatar :size="32" :src="roleAvatar" />
              <span class="username">{{ user?.username }}</span>
            </div>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="profile">
                  <el-icon><User /></el-icon>
                  个人中心
                </el-dropdown-item>
                <el-dropdown-item v-if="user?.role === 'admin'" command="ai-assistant">
                  <el-icon><MagicStick /></el-icon>
                  AI助手
                </el-dropdown-item>
                <el-dropdown-item command="settings">
                  <el-icon><Setting /></el-icon>
                  管理后台
                </el-dropdown-item>
                <el-dropdown-item divided command="logout">
                  <el-icon><SwitchButton /></el-icon>
                  退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
        <template v-else>
          <el-button type="primary" @click="$router.push('/login')">
            <el-icon class="mr-5"><Key /></el-icon>
            登录
          </el-button>
        </template>
      </div>
    </header>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { 
  Key, User, UserFilled, 
  Setting, SwitchButton, MagicStick
} from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import StarfieldUniverse from '@/components/starfield/StarfieldUniverse.vue'
import StarfieldUniverse3D from '@/components/starfield/StarfieldUniverse3D.vue'
import HomeContent from '@/views/home/HomeContent.vue'
import ServerDashboard from '@/components/dashboard/ServerDashboard.vue'
import { useStarfieldMode } from '@/composables/useStarfieldMode'

const { currentMode, toggleMode } = useStarfieldMode()

const router = useRouter()
const authStore = useAuthStore()
const isLoggedIn = computed(() => authStore.isLoggedIn)
const user = computed(() => authStore.user)

// 角色头像映射
const roleAvatarMap: Record<string, string> = {
  admin: '/avatars/avatar-admin.svg',
  editor: '/avatars/avatar-editor.svg',
  vip: '/avatars/avatar-vip.svg',
  user: '/avatars/avatar-user.svg',
  guest: '/avatars/avatar-guest.svg',
}
const roleAvatar = computed(() => roleAvatarMap[user.value?.role || 'user'] || '/avatars/avatar-user.svg')

const handleUserCommand = async (command: string) => {
  switch (command) {
    case 'logout':
      try {
        await ElMessageBox.confirm(
          '确定要退出登录吗？',
          '提示',
          {
            confirmButtonText: '确定',
            cancelButtonText: '取消',
            type: 'warning'
          }
        )
        authStore.logout()
        ElMessage.success('已退出登录')
      } catch {
        // 取消退出
      }
      break
    case 'profile':
      router.push('/profile')
      break
    case 'settings':
      router.push('/admin')
      break
    case 'ai-assistant': {
      if (user.value?.role !== 'admin') {
        ElMessage.error('仅管理员可访问 AI 助手')
        return
      }
      const authStore2 = useAuthStore()
      try {
        const resp = await fetch('/admin-api/api/v1/admin/openclaw/token', {
          headers: { Authorization: `Bearer ${authStore2.token}` }
        })
        const data = await resp.json()
        if (data.token) {
          window.open(`/admin/ai-assistant/?token=${encodeURIComponent(data.token)}`, '_blank')
        } else {
          ElMessage.error('获取授权失败')
        }
      } catch {
        ElMessage.error('获取授权失败')
      }
      break
    }
  }
}
</script>

<style lang="scss" scoped>
.home-view {
  min-height: 100vh;
  width: 100vw;
  overflow: hidden;
}

.app-header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 12px 32px 0;
  min-height: 64px;
  overflow: visible;
  background: linear-gradient(180deg, rgba(10, 10, 26, 0.5) 0%, rgba(10, 10, 26, 0.1) 70%, transparent 100%);
  border-bottom: none;
  box-shadow: none;
  z-index: 1000;
  
  .header-left {
    .app-logo {
      height: 156px;
      width: auto;
      cursor: pointer;
      transition: all 0.3s;

      &:hover {
        filter: drop-shadow(0 0 8px rgba(129, 140, 248, 0.5));
      }
    }
  }
  
  .header-right {
    display: flex;
    align-items: center;
    gap: 16px;

    .user-info {
      display: flex;
      align-items: center;
      gap: 10px;
      cursor: pointer;
      padding: 6px 14px;
      border-radius: 10px;
      transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.06);
      
      &:hover {
        background: rgba(99, 102, 241, 0.12);
        border-color: rgba(99, 102, 241, 0.3);
        transform: translateY(-1px);
        box-shadow: 0 4px 16px rgba(99, 102, 241, 0.15);
      }
      
      .username {
        font-size: 14px;
        color: rgba(255, 255, 255, 0.85);
        font-weight: 500;
      }
    }
  }
}

.mr-5 {
  margin-right: 8px;
}

// 2D/3D 切换按钮
.mode-toggle {
  position: fixed;
  top: 80px;
  right: 24px;
  z-index: 1001;
  padding: 8px 16px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 10px;
  background: rgba(10, 10, 30, 0.6);
  backdrop-filter: blur(12px);
  color: rgba(255, 255, 255, 0.85);
  font-size: 14px;
  cursor: pointer;
  transition: all 0.3s ease;
  letter-spacing: 1px;

  &:hover {
    background: rgba(99, 102, 241, 0.2);
    border-color: rgba(99, 102, 241, 0.4);
    transform: translateY(-1px);
    box-shadow: 0 4px 16px rgba(99, 102, 241, 0.2);
  }
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .app-header {
    padding: 10px 16px 0;
    height: 52px;

    .header-left .app-logo {
      height: 100px;
    }

    .header-right {
      .user-info {
        padding: 4px 10px;
        gap: 6px;

        .username { display: none; }
      }

      .el-button {
        padding: 6px 14px;
        font-size: 13px;
      }
    }
  }
}
</style>
