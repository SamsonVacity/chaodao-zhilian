﻿<!--
  首页内容层
  悬浮在 StarfieldUniverse 之上，包含：问候语（带特效）
-->
<template>
  <div class="home-content">
    <div class="welcome-section">
      <div class="welcome-greeting" :class="{ visible: mounted }">
        <span class="greeting-word" v-for="(char, i) in greetingChars" :key="'g'+i" :style="{ animationDelay: i * 60 + 'ms' }">{{ char }}</span>
        <span class="greeting-comma">，</span>
        <span class="greeting-name" :style="{ animationDelay: greetingChars.length * 60 + 100 + 'ms' }">{{ displayName }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const user = computed(() => authStore.user)
const mounted = ref(false)

const displayName = computed(() => user.value?.nickname || user.value?.username || '访客')

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 18) return '下午好'
  return '晚上好'
})

const greetingChars = computed(() => greeting.value.split(''))

onMounted(() => {
  requestAnimationFrame(() => { mounted.value = true })
})
</script>

<style lang="scss" scoped>
.home-content {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 5;
  pointer-events: none;
  overflow-y: auto;
  padding: 80px 32px 120px;
}

.welcome-section {
  position: fixed;
  top: 18px;
  left: 0;
  right: 0;
  text-align: center;
  z-index: 5;
  pointer-events: none;
}

.welcome-greeting {
  display: inline-flex;
  align-items: baseline;
  gap: 0;

  .greeting-word,
  .greeting-comma,
  .greeting-name {
    opacity: 0;
  }

  &.visible {
    .greeting-word,
    .greeting-comma,
    .greeting-name {
      animation: greetReveal 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
  }
}

.greeting-word,
.greeting-comma {
  font-size: 32px;
  font-weight: 200;
  letter-spacing: 6px;
  color: rgba(255, 255, 255, 0.95);
  text-shadow:
    0 0 20px rgba(167, 139, 250, 0.5),
    0 0 40px rgba(96, 165, 250, 0.25);
  animation: greetShimmerColor 6s ease-in-out infinite;
}

.greeting-comma {
  letter-spacing: 0;
  margin: 0 4px;
}

.greeting-name {
  font-size: 32px;
  font-weight: 300;
  letter-spacing: 6px;
  color: #22D3EE;
  text-shadow:
    0 0 16px rgba(34, 211, 238, 0.5),
    0 0 32px rgba(34, 211, 238, 0.2);
  animation: greetShimmerName 5s ease-in-out infinite;
}

@keyframes greetReveal {
  0% {
    opacity: 0;
    transform: translateY(8px);
    filter: blur(4px);
  }
  100% {
    opacity: 1;
    transform: translateY(0);
    filter: blur(0);
  }
}

@keyframes greetShimmerColor {
  0%, 100% {
    text-shadow:
      0 0 20px rgba(167, 139, 250, 0.5),
      0 0 40px rgba(96, 165, 250, 0.25);
  }
  50% {
    text-shadow:
      0 0 30px rgba(96, 165, 250, 0.6),
      0 0 60px rgba(167, 139, 250, 0.35);
  }
}

@keyframes greetShimmerName {
  0%, 100% {
    text-shadow:
      0 0 16px rgba(34, 211, 238, 0.5),
      0 0 32px rgba(34, 211, 238, 0.2);
  }
  50% {
    text-shadow:
      0 0 24px rgba(34, 211, 238, 0.7),
      0 0 48px rgba(34, 211, 238, 0.35);
  }
}

// 移动端适配
@media (max-width: 767px) {
  .home-content {
    padding: 68px 16px 100px;
  }

  .welcome-section {
    top: 16px;
  }

  .greeting-word,
  .greeting-comma,
  .greeting-name {
    font-size: 24px;
    letter-spacing: 3px;
  }
}

@media (min-width: 768px) and (max-width: 1023px) {
  .greeting-word,
  .greeting-comma,
  .greeting-name {
    font-size: 28px;
    letter-spacing: 4px;
  }
}
</style>

