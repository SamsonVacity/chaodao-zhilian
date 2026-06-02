<!--
  移动端底部导航栏
  仅在 <768px 移动端 + 特定页面显示
-->
<template>
  <nav v-if="visible" class="mobile-tab-bar">
    <button
      v-for="tab in tabs"
      :key="tab.id"
      class="tab-item"
      :class="{ active: isActive(tab.route) }"
      @click="$router.push(tab.route)"
    >
      <el-icon :size="22"><component :is="tab.icon" /></el-icon>
      <span class="tab-label">{{ tab.label }}</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { HomeFilled, Star, MagicStick, User } from '@element-plus/icons-vue'

const route = useRoute()

interface Tab {
  id: string
  label: string
  icon: any
  route: string
  matchPaths: string[]
}

const tabs: Tab[] = [
  { id: 'home', label: '首页', icon: HomeFilled, route: '/', matchPaths: ['/'] },
  { id: 'star', label: '星辰', icon: Star, route: '/star/quantum-core', matchPaths: ['/star'] },
  { id: 'cw', label: '云织梦', icon: MagicStick, route: '/cloudweave', matchPaths: ['/cloudweave'] },
  { id: 'profile', label: '我的', icon: User, route: '/profile', matchPaths: ['/profile', '/settings'] },
]

// 匹配路径
const isActive = (tabRoute: string) => {
  const current = route.path
  return tabs.find(t => t.route === tabRoute)?.matchPaths.some(p => current.startsWith(p)) ?? false
}

// 控制显示：移动端 + 非管理后台页面
const visible = computed(() => {
  if (typeof window === 'undefined') return false
  const isMobile = window.innerWidth < 768
  const isAdmin = route.path.startsWith('/admin')
  const isLogin = route.path === '/login' || route.path === '/register'
  return isMobile && !isAdmin && !isLogin
})
</script>

<style lang="scss" scoped>
.mobile-tab-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: space-around;
  height: 56px;
  padding-bottom: env(safe-area-inset-bottom);
  background: rgba(10, 10, 26, 0.92);
  backdrop-filter: blur(12px);
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.tab-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  flex: 1;
  height: 100%;
  border: none;
  background: none;
  cursor: pointer;
  color: rgba(255, 255, 255, 0.4);
  transition: color 0.2s;

  .tab-label {
    font-size: 11px;
    line-height: 1;
  }

  &.active {
    color: #818CF8;
  }

  &:active {
    opacity: 0.7;
  }
}
</style>
