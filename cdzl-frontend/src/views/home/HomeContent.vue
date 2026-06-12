<!--
  首页内容层
<<<<<<< HEAD
  包含：欢迎区、最近活动时间线（管理员可见）
=======
  悬浮在 StarfieldUniverse 之上，包含：欢迎区
>>>>>>> dev/backbase-main
-->
<template>
  <div class="home-content">
    <!-- 欢迎区 — 页面正顶端居中 -->
    <div class="welcome-section">
      <h2 class="welcome-text">{{ greeting }}，{{ user?.nickname || user?.username || '访客' }}</h2>
      <p class="welcome-sub">探索你的超级系统</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()

const user = computed(() => authStore.user)

// 问候语
const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 18) return '下午好'
  return '晚上好'
})
</script>

<style lang="scss" scoped>
.home-content {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 10;
  pointer-events: none;
  overflow-y: auto;
  padding: 80px 32px 120px;

  > * {
    pointer-events: auto;
  }
}

// 欢迎区 — 固定在页面顶部居中
.welcome-section {
  position: fixed;
  top: 20px;
  left: 0;
  right: 0;
  text-align: center;
  z-index: 10;
  pointer-events: auto;

  .welcome-text {
    font-size: 28px;
    font-weight: 300;
    color: rgba(255, 255, 255, 0.9);
    letter-spacing: 4px;
    margin: 0;
  }

  .welcome-sub {
    font-size: 14px;
    color: rgba(255, 255, 255, 0.4);
    margin-top: 8px;
    letter-spacing: 2px;
  }
}

// 移动端适配
@media (max-width: 767px) {
  .home-content {
    padding: 68px 16px 100px;
  }

  .welcome-section {
    top: 16px;

    .welcome-text {
      font-size: 22px;
    }
  }
}
</style>
