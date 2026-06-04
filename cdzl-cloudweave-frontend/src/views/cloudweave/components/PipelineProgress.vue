<!--
  Pipeline 流水线进度条
  显示 7 阶段流水线状态：构思 → 人物 → 大纲 → 初稿 → 修订 → 润色 → 汇编
-->
<template>
  <div v-if="visible" class="pipeline-progress">
    <div class="pipeline-header">
      <span class="pipeline-title">流水线进度</span>
      <span class="pipeline-count">{{ completedCount }}/{{ stages.length }} 阶段完成</span>
    </div>

    <div class="pipeline-track">
      <div
        v-for="(stage, i) in stages"
        :key="stage.id"
        class="stage-item"
        :class="stage.status"
      >
        <!-- 连接线（非第一个节点） -->
        <div
          v-if="i > 0"
          class="stage-connector"
          :class="{ completed: isConnectorCompleted(i) }"
        />

        <!-- 节点圆圈 -->
        <div class="stage-node">
          <span v-if="stage.status === 'completed'" class="node-icon">✅</span>
          <span v-else-if="stage.status === 'running'" class="node-icon pulse">🔵</span>
          <span v-else-if="stage.status === 'failed'" class="node-icon">❌</span>
          <span v-else-if="stage.status === 'paused'" class="node-icon">⏸</span>
          <span v-else class="node-icon pending">⚪</span>
        </div>

        <!-- 阶段名称 -->
        <span class="stage-name">{{ stage.name }}</span>

        <!-- 进行中文字 -->
        <span v-if="stage.status === 'running'" class="stage-hint">进行中...</span>
      </div>
    </div>

    <!-- 底部操作 -->
    <div class="pipeline-footer">
      <span v-if="overallStatus === 'completed'" class="footer-status completed">✅ 全部完成</span>
      <el-button v-if="overallStatus === 'running' || overallStatus === 'paused'" size="small" type="danger" text @click="$emit('cancel')">⏹ 取消</el-button>
      <span v-else-if="overallStatus === 'failed'" class="footer-status failed">❌ 流水线失败，请检查日志</span>
      <span v-else-if="overallStatus === 'running'" class="footer-status running">流水线运行中...</span>
      <span v-else-if="overallStatus === 'paused'" class="footer-status paused">⏸ 已暂停</span>

      <el-button
        v-if="overallStatus === 'running'"
        size="small"
        type="warning"
        @click="$emit('pause')"
      >
        暂停
      </el-button>
      <el-button
        v-if="overallStatus === 'paused'"
        size="small"
        type="primary"
        @click="$emit('resume')"
      >
        继续
      </el-button>
    </div>
  </div>
  <div v-if="liveText" class="live-preview">
      <div class="live-header">⚡ 实时预览</div>
      <div class="live-content">{{ liveText }}</div>
    </div>
  </template>

<script setup lang="ts">
import { computed } from 'vue'
import type { PipelineStatus } from '@/api/cloudweave'

interface Props {
  status: PipelineStatus | null
}

const props = defineProps<Props & { liveText?: string }>()
defineEmits<{ pause: []; resume: []; cancel: [] }>()

const STAGE_NAMES: Record<string, string> = {
  'stage-1': '构思',
  'stage-2': '人物',
  'stage-3': '大纲',
  'stage-4': '初稿',
  'stage-5': '修订',
  'stage-6': '润色',
  'stage-7': '汇编',
}

const stages = computed(() => {
  if (!props.status?.stages?.length) {
    return Object.entries(STAGE_NAMES).map(([id, name]) => ({
      id,
      name,
      status: 'pending' as const,
    }))
  }
  return props.status.stages.map(s => ({
    id: s.id,
    name: STAGE_NAMES[s.id] || s.name,
    status: s.status,
  }))
})

const overallStatus = computed(() => (props.status?.status || 'idle') as string)

const visible = computed(() => overallStatus.value !== 'idle')

const completedCount = computed(() =>
  stages.value.filter(s => s.status === 'completed').length
)

const isConnectorCompleted = (index: number) => {
  return stages.value[index - 1].status === 'completed'
}
</script>

<style lang="scss" scoped>
.pipeline-progress {
  background: rgba(10, 10, 26, 0.6);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  padding: 16px;
  margin-bottom: 12px;
}

.pipeline-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.pipeline-title {
  font-size: 14px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.85);
}

.pipeline-count {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.5);
}

.pipeline-track {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0;
  position: relative;
}

.stage-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  position: relative;
  flex: 1;
  min-width: 0;
}

.stage-connector {
  position: absolute;
  top: 12px;
  right: 50%;
  width: 100%;
  height: 2px;
  background: rgba(255, 255, 255, 0.1);
  z-index: 0;

  &.completed {
    background: #22c55e;
  }
}

.stage-node {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1;
  background: #0a0a1a;
  border: 2px solid rgba(255, 255, 255, 0.15);

  .completed & {
    border-color: #22c55e;
    background: rgba(34, 197, 94, 0.15);
  }

  .running & {
    border-color: #3b82f6;
    background: rgba(59, 130, 246, 0.15);
  }

  .failed & {
    border-color: #ef4444;
    background: rgba(239, 68, 68, 0.15);
  }

  .paused & {
    border-color: #f59e0b;
    background: rgba(245, 158, 11, 0.15);
  }
}

.node-icon {
  font-size: 12px;
  line-height: 1;

  &.pending {
    opacity: 0.4;
  }

  &.pulse {
    animation: pulse-glow 1.5s ease-in-out infinite;
  }
}

@keyframes pulse-glow {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.6; transform: scale(1.15); }
}

.stage-name {
  margin-top: 6px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.35);
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;

  .completed & { color: #22c55e; }
  .running & { color: #3b82f6; }
  .failed & { color: #ef4444; }
  .paused & { color: #f59e0b; }
}

.stage-hint {
  font-size: 10px;
  color: #3b82f6;
  margin-top: 2px;
  animation: pulse-glow 1.5s ease-in-out infinite;
}

.pipeline-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.footer-status {
  font-size: 13px;
  font-weight: 500;

  &.completed { color: #22c55e; }
  &.failed { color: #ef4444; }
  &.running { color: #3b82f6; }
  &.paused { color: #f59e0b; }
}

// 移动端：纵向排列
@media (max-width: 767px) {
  .pipeline-track {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  .stage-item {
    flex-direction: row;
    gap: 10px;
  }

  .stage-connector {
    display: none;
  }

  .stage-name {
    margin-top: 0;
  }

  .stage-hint {
    margin-top: 0;
  }
}
</style>
