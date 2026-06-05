<!--
  云织梦根布局
  复用超导智联导航栏样式，顶栏+面包屑+内容区
-->
<template>
  <div class="cloudweave-layout">
    <header class="cw-header">
      <div class="header-left">
        <el-button link class="back-btn" @click="goHome">
          <el-icon><ArrowLeft /></el-icon>
          超导智联
        </el-button>
        <el-divider direction="vertical" />
        <h1 class="cw-title" @click="$router.push('/')">
          ☁️ 云织梦
        </h1>
        <template v-if="currentProject">
          <span class="breadcrumb-sep">/</span>
          <span class="project-name">{{ currentProject.title }}</span>
        </template>
      </div>
      <div class="header-right">
        <!-- 项目内导航 -->
        <template v-if="currentProject">
          <el-button
            v-for="nav in projectNavs"
            :key="nav.path"
            :type="isActive(nav.path) ? 'primary' : 'default'"
            size="small"
            link
            @click="$router.push(nav.path)"
          >
            <el-icon><component :is="nav.icon" /></el-icon>
            <span class="nav-label">{{ nav.label }}</span>
          </el-button>
        </template>
        <!-- 用户菜单 -->
        <el-dropdown trigger="click" @command="handleCommand">
          <div class="user-badge">
            <el-avatar :size="28" :icon="UserIcon" />
            <span class="username">{{ user?.nickname || user?.username }}</span>
          </div>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="profile">个人中心</el-dropdown-item>
              <el-dropdown-item divided command="logout">退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </header>
    <div class="cw-body">
      <router-view />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useCloudWeaveStore } from '@/stores/cloudweave'
import { User as UserIcon, ArrowLeft, Document, Edit, SetUp, DataLine, Reading, Download } from '@element-plus/icons-vue'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const cwStore = useCloudWeaveStore()

const user = computed(() => authStore.user)
const currentProject = computed(() => cwStore.currentProject)
const projectId = computed(() => route.params.projectId as string)

const projectNavs = computed(() => {
  const id = projectId.value
  if (!id) return []
  return [
    { path: `/${id}`, label: '工作台', icon: Edit },
    { path: `/${id}/world`, label: '世界观', icon: SetUp },
    { path: `/${id}/agents`, label: 'Agent', icon: DataLine },
    { path: `/${id}/read`, label: '阅读', icon: Reading },
    { path: `/${id}/export`, label: '导出', icon: Download },
  ]
})

const isActive = (path: string) => route.path === path

const goHome = () => {
  window.location.href = '/'
}

const handleCommand = (cmd: string) => {
  if (cmd === 'profile') window.location.href = '/profile'
  if (cmd === 'logout') {
    authStore.logout()
    window.location.href = '/login'
  }
}
</script>

<style lang="scss" scoped>
.cloudweave-layout {
  height: 100vh;
  overflow: hidden;
  background: linear-gradient(180deg, #0A0A1A 0%, #1E1B4B 100%);
  display: flex;
  flex-direction: column;
}

.cw-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  height: 56px;
  background: rgba(10, 10, 26, 0.85);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  position: sticky;
  top: 0;
  z-index: 100;

  .header-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
}

.back-btn {
  color: rgba(255, 255, 255, 0.55);
  font-size: 13px;
  &:hover { color: #fff; }
}

.cw-title {
  font-size: 16px;
  font-weight: 600;
  color: #fff;
  letter-spacing: 1px;
  cursor: pointer;
  white-space: nowrap;
  &:hover { color: #A5B4FC; }
}

.breadcrumb-sep {
  color: rgba(255, 255, 255, 0.25);
  margin: 0 4px;
}

.project-name {
  color: rgba(255, 255, 255, 0.65);
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 180px;
}

.nav-label {
  margin-left: 4px;
}

.user-badge {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 4px 10px;
  border-radius: 8px;
  transition: all 0.2s;
  &:hover { background: rgba(99, 102, 241, 0.1); }
}

.username {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.75);
}

.cw-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
}

// 移动端适配
@media (max-width: 767px) {
  .cw-header {
    padding: 0 14px;
    height: 48px;
  }
  .back-btn span,
  .nav-label,
  .username {
    display: none;
  }
  .project-name { max-width: 100px; font-size: 13px; }
  .cw-title { font-size: 14px; }
}
</style>
