<!--
  首页 — 星辰宇宙主界面
  包含：StarfieldUniverse 星辰组件 + 顶部导航栏（登录/用户菜单）
-->
<template>
  <div class="home-view">

    <!-- 主内容：万千星辰（2D 或 3D） -->
    <StarfieldUniverse ref="starfieldRef" />

    <!-- 视图切换按钮 -->
    <button class="view-toggle" @click="toggleView" :title="isListView ? '星辰视图' : '列表视图'">
      <span class="toggle-icon" :class="{ rotated: isListView }">{{ isListView ? '✦' : '☰' }}</span>
    </button>

    <!-- 首页内容层 -->
    <HomeContent />

    <!-- 公告通知 -->
    <AnnouncementBell />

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
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { 
  Key, User, UserFilled, 
  Setting, SwitchButton, MagicStick
} from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import StarfieldUniverse from '@/components/starfield/StarfieldUniverse.vue'
import HomeContent from '@/views/home/HomeContent.vue'
import AnnouncementBell from '@/components/AnnouncementBell.vue'

const router = useRouter()
const authStore = useAuthStore()
const starfieldRef = ref<any>(null)
const isListView = computed(() => starfieldRef.value?.showListView ?? false)

const toggleView = () => {
  if (starfieldRef.value) {
    starfieldRef.value.showListView = !starfieldRef.value.showListView
  }
}

const exitListView = () => {
  if (starfieldRef.value?.showListView) {
    starfieldRef.value.showListView = false
  }
}

const handleGlobalClick = (e: MouseEvent) => {
  const target = e.target as HTMLElement
  if (target.closest('.view-toggle') || target.closest('.app-header') || target.closest('.announcement-bell')) {
    return
  }
  exitListView()
}

watch(isListView, (val) => {
  if (val) {
    setTimeout(() => {
      document.addEventListener('click', handleGlobalClick, true)
    }, 100)
  } else {
    document.removeEventListener('click', handleGlobalClick, true)
  }
})

onUnmounted(() => {
  document.removeEventListener('click', handleGlobalClick, true)
})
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
  padding: 12px 32px 0 88px;
  min-height: 64px;
  overflow: visible;
  pointer-events: none;
  background: linear-gradient(180deg, rgba(5, 5, 16, 0.5) 0%, rgba(5, 5, 16, 0.1) 70%, transparent 100%);
  border-bottom: none;
  box-shadow: none;
  z-index: 1000;

  > * {
    pointer-events: auto;
  }
  
  .header-left {
    .app-logo {
      height: 156px;
      width: auto;
      cursor: pointer;
      transition: all 0.3s;

      &:hover {
        filter: drop-shadow(0 0 8px rgba(139, 92, 246, 0.5));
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
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.05);
      
      &:hover {
        background: rgba(124, 58, 237, 0.1);
        border-color: rgba(124, 58, 237, 0.25);
        transform: translateY(-1px);
        box-shadow: 0 4px 16px rgba(124, 58, 237, 0.12);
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

.view-toggle {
  position: fixed;
  top: 24px;
  left: 32px;
  z-index: 1002;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(12, 12, 29, 0.7);
  backdrop-filter: blur(16px);
  color: rgba(255, 255, 255, 0.7);
  font-size: 20px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);

  &:hover {
    background: rgba(124, 58, 237, 0.2);
    border-color: rgba(124, 58, 237, 0.4);
    box-shadow: 0 4px 30px rgba(124, 58, 237, 0.3);
    transform: scale(1.05);
  }

  .toggle-icon {
    display: inline-block;
    transition: transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
    &.rotated { transform: rotate(90deg); }
  }
}

@media (max-width: 767px) {
  .view-toggle {
    top: 16px;
    left: 16px;
    width: 42px;
    height: 42px;
    border-radius: 12px;
    font-size: 18px;
  }
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .app-header {
    padding: 10px 16px 0 72px;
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
