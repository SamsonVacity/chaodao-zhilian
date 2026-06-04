<!--
  Agent 任务队列组件
-->
<template>
  <div class="task-queue">
    <div class="queue-header">
      <h3>任务队列</h3>
      <el-button size="small" @click="$emit('refresh')">
        <el-icon><Refresh /></el-icon> 刷新
      </el-button>
    </div>

    <div class="queue-body" v-if="tasks.length > 0">
      <div
        v-for="task in tasks"
        :key="task.id"
        :class="['task-item', task.status]"
      >
        <div class="task-icon">
          <el-icon v-if="task.status === 'running'"><Loading /></el-icon>
          <el-icon v-else-if="task.status === 'completed'"><CircleCheck /></el-icon>
          <el-icon v-else-if="task.status === 'failed'"><CircleClose /></el-icon>
          <el-icon v-else><Clock /></el-icon>
        </div>
        <div class="task-body">
          <div class="task-header">
            <span class="task-agent">{{ agentLabel(task.agentType) }}</span>
            <el-tag :type="tagType(task.status)" size="small">{{ tagLabel(task.status) }}</el-tag>
          </div>
          <p class="task-input">{{ task.input }}</p>
          <p class="task-output" v-if="task.output">{{ task.output }}</p>
          <div class="task-meta">
            <span class="task-time">{{ formatTime(task.createdAt) }}</span>
            <span class="task-time" v-if="task.completedAt">完成于 {{ formatTime(task.completedAt) }}</span>
          </div>
        </div>
        <div class="task-actions">
          <el-button
            v-if="task.status === 'completed' && task.output"
            link
            size="small"
            @click="$emit('insert-output', typeof task.output === 'string' ? task.output : JSON.stringify(task.output))"
          >
            插入编辑器
          </el-button>
        </div>
      </div>
    </div>

    <div v-else class="queue-empty">
      <el-icon :size="36"><List /></el-icon>
      <p>暂无任务</p>
      <p class="hint">通过 AI 助手面板或快捷操作提交任务</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Refresh, Loading, CircleCheck, CircleClose, Clock, List } from '@element-plus/icons-vue'
import type { AgentTask } from '@/api/cloudweave'

defineProps<{ tasks: AgentTask[] }>()
defineEmits<{ refresh: []; 'insert-output': [content: string] }>()

const agentLabel = (type: string) => {
  const map: Record<string, string> = { concept: '构思师', character: '角色师', outliner: '大纲师', writer: '写手', reviewer: '审阅官', polisher: '润色师' }
  return map[type] || type
}

const tagType = (status: string) => {
  const map: Record<string, string> = { pending: 'info', running: 'warning', completed: 'success', failed: 'danger' }
  return (map[status] || 'info') as any
}

const tagLabel = (status: string) => {
  const map: Record<string, string> = { pending: '等待中', running: '运行中', completed: '已完成', failed: '失败' }
  return map[status] || status
}

const formatTime = (dateStr: string) => {
  const d = new Date(dateStr)
  return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
</script>

<style lang="scss" scoped>
.task-queue {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.queue-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 0 16px;

  h3 {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin: 0;
  }
}

.queue-body {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.task-item {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 16px;
  display: flex;
  gap: 12px;
  transition: all 0.3s;

  &.running {
    border-color: rgba(245, 158, 11, 0.3);
    background: rgba(245, 158, 11, 0.05);
  }

  &.completed {
    border-color: rgba(16, 185, 129, 0.2);
  }

  &.failed {
    border-color: rgba(239, 68, 68, 0.2);
  }
}

.task-icon {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 18px;
  color: rgba(255, 255, 255, 0.5);
}

.task-body {
  flex: 1;
  min-width: 0;
}

.task-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.task-agent {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.85);
}

.task-input {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.6);
  margin: 0 0 6px;
  line-height: 1.4;
}

.task-output {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.75);
  margin: 0 0 8px;
  padding: 8px 12px;
  background: rgba(255, 255, 255, 0.03);
  border-radius: 8px;
  line-height: 1.5;
  max-height: 120px;
  overflow-y: auto;
}

.task-meta {
  display: flex;
  gap: 12px;
}

.task-time {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.25);
}

.task-actions {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.queue-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.25);
  gap: 8px;

  p { margin: 0; font-size: 14px; }
  .hint { font-size: 12px; color: rgba(255, 255, 255, 0.15); }
}
</style>
