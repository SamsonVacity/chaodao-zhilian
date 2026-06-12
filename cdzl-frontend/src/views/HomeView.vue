<!--
  首页 — 星辰宇宙主界面
  包含：顶部导航栏（登录/用户菜单）
-->
<template>
  <div class="home-view">
    <!-- 服务器监控仪表盘 -->
    <ServerDashboard />

    <!-- 首页内容层 -->
    <HomeContent />
    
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
import HomeContent from '@/views/home/HomeContent.vue'
import ServerDashboard from '@/components/dashboard/ServerDashboard.vue'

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
  background:
    radial-gradient(ellipse 80% 60% at 20% 80%, rgba(99, 102, 241, 0.12) 0%, transparent 60%),
    radial-gradient(ellipse 60% 80% at 80% 20%, rgba(129, 140, 248, 0.08) 0%, transparent 50%),
    radial-gradient(ellipse 100% 100% at 50% 50%, rgba(96, 165, 250, 0.06) 0%, transparent 70%),
    radial-gradient(circle at 30% 70%, rgba(167, 139, 250, 0.05) 0%, transparent 40%),
    linear-gradient(180deg, #06060f 0%, #0a0a1a 40%, #0d0d2b 70%, #080818 100%);
  position: relative;

  /* CSS 星空粒子 */
  &::before {
    content: '';
    position: fixed;
    top: 0; left: 0; right: 0; bottom: 0;
    background-image:
      radial-gradient(1px 1px at 10% 20%, rgba(255,255,255,0.6) 0%, transparent 100%),
      radial-gradient(1px 1px at 30% 60%, rgba(255,255,255,0.4) 0%, transparent 100%),
      radial-gradient(1px 1px at 50% 10%, rgba(255,255,255,0.5) 0%, transparent 100%),
      radial-gradient(1px 1px at 70% 80%, rgba(255,255,255,0.3) 0%, transparent 100%),
      radial-gradient(1px 1px at 90% 40%, rgba(255,255,255,0.5) 0%, transparent 100%),
      radial-gradient(1.5px 1.5px at 15% 85%, rgba(129,140,248,0.6) 0%, transparent 100%),
      radial-gradient(1.5px 1.5px at 85% 15%, rgba(167,139,250,0.5) 0%, transparent 100%),
      radial-gradient(1px 1px at 45% 45%, rgba(255,255,255,0.35) 0%, transparent 100%),
      radial-gradient(1px 1px at 65% 25%, rgba(255,255,255,0.45) 0%, transparent 100%),
      radial-gradient(1px 1px at 25% 75%, rgba(255,255,255,0.3) 0%, transparent 100%);
    pointer-events: none;
    z-index: 0;
    animation: starTwinkle 4s ease-in-out infinite alternate;
  }
}

@keyframes starTwinkle {
  0% { opacity: 0.7; }
  100% { opacity: 1; }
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
