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
        <span class="admin-user">{{ user?.nickname || user?.username }}</span>
        <el-tag type="danger" size="small" effect="dark">管理员</el-tag>
      </div>
    </div>

    <div class="admin-body">
      <!-- 侧边导航 -->
      <el-menu
        :default-active="activeMenu"
        class="admin-sidebar"
        router
      >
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
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import {
  ArrowLeft, Setting, User, UserFilled, Monitor, Document
} from '@element-plus/icons-vue'

const route = useRoute()
const authStore = useAuthStore()
const user = computed(() => authStore.user)
const activeMenu = computed(() => route.path)
</script>

<style lang="scss" scoped>
.admin-layout {
  min-height: 100vh;
  background: var(--bg-color);
}

.admin-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  height: 56px;
  background: var(--content-bg);
  border-bottom: 1px solid #e4e7ed;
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
    gap: 10px;
  }

  .admin-title {
    font-size: 18px;
    font-weight: 600;
    color: var(--text-primary);
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
  }

  .admin-user {
    font-size: 14px;
    color: var(--text-regular);
  }
}

.admin-body {
  display: flex;
  min-height: calc(100vh - 56px);
}

.admin-sidebar {
  width: 200px;
  min-height: 100%;
  background: var(--content-bg);
  border-right: 1px solid #e4e7ed;
  padding-top: 8px;

  :deep(.el-menu-item) {
    height: 48px;
    line-height: 48px;
    font-size: 14px;

    &.is-active {
      background: rgba(64, 158, 255, 0.08);
    }
  }
}

.admin-content {
  flex: 1;
  padding: 24px;
  min-width: 0;
}
</style>
