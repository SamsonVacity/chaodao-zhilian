<template>
  <div class="status-indicator" :class="statusClass">
    <div class="status-core">
      <div class="status-dot" />
      <span class="status-text">{{ label }}</span>
      <span v-if="lifecycle?.state" class="lifecycle-chip">{{ lifecycle.state }}</span>
    </div>
    <div class="status-meta" v-if="meta">
      <span class="meta-item" v-if="meta.currentChapter">第 {{ meta.currentChapter }} / {{ meta.totalChapters }} 章</span>
      <span class="meta-item" v-if="meta.elapsed">已运行 {{ meta.elapsed }}</span>
    </div>
    <div v-if="error" class="status-error">{{ error }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  status: 'idle' | 'writing' | 'paused' | 'error' | 'completed'
  lifecycle?: { state: string } | null
  meta?: { currentChapter?: number; totalChapters?: number; elapsed?: string } | null
  error?: string
}>()

const statusLabels: Record<string, string> = {
  idle: '空闲',
  writing: '写作中...',
  paused: '已暂停',
  error: '异常',
  completed: '已完成',
}

const label = computed(() => statusLabels[props.status] ?? props.status)
const statusClass = computed(() => props.status)
</script>

<style scoped>
.status-indicator {
  padding: 16px 20px;
  border-radius: 12px;
  background: rgba(20, 20, 50, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.06);
  transition: all 0.3s;
}
.status-core { display: flex; align-items: center; gap: 12px; }
.status-dot { width: 16px; height: 16px; border-radius: 50%; transition: background 0.3s, box-shadow 0.3s; }
.status-text { font-size: 18px; font-weight: 600; color: #fff; }
.lifecycle-chip { background: rgba(108, 92, 231, 0.2); color: #8b7cf6; padding: 2px 10px; border-radius: 12px; font-size: 12px; }
.status-meta { display: flex; gap: 16px; margin-top: 8px; padding-left: 28px; }
.meta-item { color: rgba(255, 255, 255, 0.45); font-size: 13px; }
.status-error { margin-top: 10px; padding: 8px 12px; background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 6px; color: #ef4444; font-size: 13px; }

.status-indicator.idle .status-dot { background: rgba(255, 255, 255, 0.25); }
.status-indicator.idle .status-text { color: rgba(255, 255, 255, 0.4); }

.status-indicator.writing { border-color: rgba(16, 185, 129, 0.2); }
.status-indicator.writing .status-dot { background: #10b981; box-shadow: 0 0 16px rgba(16, 185, 129, 0.5); animation: dotPulse 1.5s infinite; }
.status-indicator.writing .status-text { color: #10b981; }

.status-indicator.paused { border-color: rgba(245, 158, 11, 0.2); }
.status-indicator.paused .status-dot { background: #f59e0b; }
.status-indicator.paused .status-text { color: #f59e0b; }

.status-indicator.error { border-color: rgba(239, 68, 68, 0.3); }
.status-indicator.error .status-dot { background: #ef4444; }
.status-indicator.error .status-text { color: #ef4444; }

.status-indicator.completed .status-dot { background: #8b5cf6; box-shadow: 0 0 12px rgba(139, 92, 246, 0.4); }
.status-indicator.completed .status-text { color: #8b5cf6; }

@keyframes dotPulse {
  0%, 100% { box-shadow: 0 0 12px rgba(16, 185, 129, 0.4); }
  50% { box-shadow: 0 0 28px rgba(16, 185, 129, 0.7); }
}
</style>
