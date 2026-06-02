<!--
  首页 — 星辰宇宙主界面
  包含：StarfieldUniverse 星辰组件 + 顶部导航栏（登录/用户菜单）
-->
<template>
  <div class="home-view">
    <!-- 主内容：万千星辰 -->
    <StarfieldUniverse />

    <!-- 首页内容层 -->
    <HomeContent />
    
    <!-- 顶部导航栏 -->
    <header class="app-header">
      <div class="header-left">
        <h1 class="app-title">
          <el-icon class="title-icon"><Connection /></el-icon>
          个人超级系统
        </h1>
      </div>
      
      <div class="header-right">
        <!-- 主题切换 -->
        <button class="theme-toggle" @click="themeStore.toggle()" :title="themeStore.mode === 'dark' ? '切换亮色' : '切换暗色'">
          <el-icon :size="18">
            <Sunny v-if="themeStore.mode === 'dark'" />
            <Moon v-else />
          </el-icon>
        </button>

        <!-- 登录/用户菜单 -->
        <template v-if="isLoggedIn">
          <el-dropdown @command="handleUserCommand">
            <div class="user-info">
              <el-avatar :size="32" :icon="UserFilled" />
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
                  设置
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
  Connection, Key, User, UserFilled, 
  Setting, SwitchButton, MagicStick, Sunny, Moon
} from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import StarfieldUniverse from '@/components/starfield/StarfieldUniverse.vue'
import HomeContent from '@/views/home/HomeContent.vue'

const router = useRouter()
const authStore = useAuthStore()
const themeStore = useThemeStore()

const isLoggedIn = computed(() => authStore.isLoggedIn)
const user = computed(() => authStore.user)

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
  align-items: center;
  justify-content: space-between;
  padding: 0 32px;
  height: 64px;
  background: linear-gradient(180deg, rgba(10, 10, 26, 0.5) 0%, rgba(10, 10, 26, 0.1) 70%, transparent 100%);
  border-bottom: none;
  box-shadow: none;
  z-index: 1000;
  
  .header-left {
    .app-title {
      font-size: 18px;
      font-weight: 600;
      color: #fff;
      display: flex;
      align-items: center;
      gap: 10px;
      letter-spacing: 1px;
      
      .title-icon {
        color: #818CF8;
        font-size: 24px;
        filter: drop-shadow(0 0 12px rgba(99, 102, 241, 0.5));
      }
    }
  }
  
  .header-right {
    display: flex;
    align-items: center;
    gap: 16px;

    .theme-toggle {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      background: rgba(255, 255, 255, 0.05);
      color: rgba(255, 255, 255, 0.6);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.2s;

      &:hover {
        background: rgba(255, 255, 255, 0.1);
        color: #FBBF24;
      }
    }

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
    padding: 0 16px;
    height: 52px;

    .header-left .app-title {
      font-size: 15px;
      gap: 6px;
      
      .title-icon { font-size: 20px; }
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
