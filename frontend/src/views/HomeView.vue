<!--
  首页 — 星辰宇宙主界面
  包含：StarfieldUniverse 星辰组件 + 顶部导航栏（登录/用户菜单）
-->
<template>
  <div class="home-view">
    <!-- 主内容：万千星辰 -->
    <StarfieldUniverse />
    
    <!-- 顶部导航栏 -->
    <header class="app-header">
      <div class="header-left">
        <h1 class="app-title">
          <el-icon class="title-icon"><Connection /></el-icon>
          个人超级系统
        </h1>
      </div>
      
      <div class="header-right">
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
                <el-dropdown-item command="settings">
                  <el-icon><Setting /></el-icon>
                  设置
                </el-dropdown-item>
                <el-dropdown-item v-if="user?.role === 'admin'" command="ai-assistant">
                  <el-icon><MagicStick /></el-icon>
                  AI助手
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
  Setting, SwitchButton, MagicStick
} from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import StarfieldUniverse from '@/components/starfield/StarfieldUniverse.vue'

const router = useRouter()
const authStore = useAuthStore()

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
  padding: 0 30px;
  height: 60px;
  background: rgba(10, 10, 26, 0.8);
  backdrop-filter: blur(20px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: 0 2px 20px rgba(0, 0, 0, 0.3);
  z-index: 1000;
  
  .header-left {
    .app-title {
      font-size: 18px;
      font-weight: 600;
      color: #fff;
      display: flex;
      align-items: center;
      gap: 10px;
      text-shadow: 0 0 20px rgba(100, 150, 255, 0.5);
      
      .title-icon {
        color: #60a5fa;
        font-size: 24px;
        filter: drop-shadow(0 0 10px rgba(96, 165, 250, 0.5));
      }
    }
  }
  
  .header-right {
    display: flex;
    align-items: center;
    gap: 15px;
    
    .user-info {
      display: flex;
      align-items: center;
      gap: 10px;
      cursor: pointer;
      padding: 5px 10px;
      border-radius: 8px;
      transition: background 0.3s;
      background: rgba(255, 255, 255, 0.05);
      
      &:hover {
        background: rgba(255, 255, 255, 0.1);
      }
      
      .username {
        font-size: 14px;
        color: #fff;
      }
    }
  }
}

.mr-5 {
  margin-right: 8px;
}
</style>
