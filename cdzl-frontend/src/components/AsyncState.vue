<template>
  <div class="async-state">
    <!-- 加载中 -->
    <div v-if="state.loading" class="async-loading">
      <slot name="loading">
        <div class="skeleton">
          <div class="skeleton-line" v-for="n in 3" :key="n" :style="{ width: (80 - n * 15) + '%' }"></div>
        </div>
      </slot>
    </div>

    <!-- 错误 -->
    <div v-else-if="state.error" class="async-error">
      <slot name="error" :error="state.error" :retry="onRetry">
        <div class="error-box">
          <p class="error-msg">{{ state.error }}</p>
          <button class="retry-btn" @click="onRetry">重试</button>
        </div>
      </slot>
    </div>

    <!-- 空数据 -->
    <div v-else-if="isEmpty" class="async-empty">
      <slot name="empty">
        <div class="empty-box">暂无数据</div>
      </slot>
    </div>

    <!-- 数据就绪 -->
    <slot v-else :data="state.data"></slot>
  </div>
</template>

<script setup lang="ts" generic="T">
import type { AsyncState } from '@/composables/useAsyncState';

defineProps<{
  state: AsyncState<T>;
  isEmpty?: boolean;
}>();

const emit = defineEmits<{
  retry: [];
}>();

function onRetry() {
  emit('retry');
}
</script>

<style scoped>
.async-state { min-height: 60px; }

.skeleton { padding: 12px 0; }
.skeleton-line {
  height: 14px; background: #e5e7eb; border-radius: 6px;
  margin-bottom: 10px; animation: pulse 1.5s ease-in-out infinite;
}
@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

.error-box {
  text-align: center; padding: 32px 16px;
}
.error-msg {
  color: #ef4444; margin-bottom: 12px; font-size: 14px;
}
.retry-btn {
  padding: 6px 20px; background: #3b82f6; color: #fff;
  border: none; border-radius: 6px; cursor: pointer; font-size: 14px;
}
.retry-btn:hover { background: #2563eb; }

.empty-box {
  text-align: center; padding: 32px 16px; color: #9ca3af; font-size: 14px;
}
</style>
