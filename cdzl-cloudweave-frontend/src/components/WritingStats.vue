<template>
  <div v-if="stats" class="writing-stats">
    <div class="stat-item">
      <span class="stat-value">{{ stats.today.toLocaleString() }}</span>
      <span class="stat-label">今日字数</span>
    </div>
    <div class="stat-divider"></div>
    <div class="stat-item">
      <span class="stat-value">{{ stats.week.toLocaleString() }}</span>
      <span class="stat-label">本周字数</span>
    </div>
    <div class="stat-divider"></div>
    <div class="stat-item">
      <span class="stat-value">{{ stats.total.toLocaleString() }}</span>
      <span class="stat-label">总字数</span>
    </div>
    <div class="stat-divider"></div>
    <div class="stat-item">
      <span class="stat-value">🔥 {{ stats.streak }}</span>
      <span class="stat-label">连续天数</span>
    </div>
  </div>
</template>

<script setup lang="ts">
// @ts-nocheck
export interface WritingStatsData {
  today: number;
  week: number;
  total: number;
  streak: number;
}

defineProps<{ stats?: WritingStatsData | null }>();
</script>

<style scoped>
.writing-stats {
  display: flex; align-items: center; gap: 0;
  padding: 8px 16px; background: #111827;
  border-bottom: 1px solid #1f2937;
  justify-content: center;
}
.stat-item {
  display: flex; flex-direction: column; align-items: center;
  padding: 0 20px;
}
.stat-value { font-size: 18px; font-weight: 700; color: #f3f4f6; }
.stat-label { font-size: 11px; color: #6b7280; margin-top: 2px; }
.stat-divider { width: 1px; height: 32px; background: #1f2937; }
</style>
