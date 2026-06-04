<!--
  Agent 状态卡片组件
-->
<template>
  <div class="agent-card" :class="{ active: agent.status === 'running' }">
    <div class="agent-icon" :style="{ background: gradient }">{{ emoji }}</div>
    <div class="agent-info">
      <h4 class="agent-name">{{ name }}</h4>
      <p class="agent-desc">{{ description }}</p>
      <div class="agent-status">
        <el-tag :type="statusType" size="small" effect="dark">{{ statusLabel }}</el-tag>
        <span class="task-count" v-if="taskCount > 0">{{ taskCount }} 个任务</span>
      </div>
      <!-- 模型选择下拉框 -->
      <div class="agent-model-select">
        <el-select
          :model-value="modelValue"
          @update:model-value="$emit('update:modelValue', $event)"
          placeholder="选择模型"
          size="small"
          filterable
          :loading="modelsLoading"
          class="model-select"
        >
          <el-option
            v-for="m in models"
            :key="m.modelName"
            :label="`${m.modelName} (${m.providerName})`"
            :value="m.modelName"
          />
        </el-select>
      </div>
    </div>
    <div class="agent-actions">
      <el-button
        size="small"
        :type="agent.status === 'running' ? 'danger' : 'primary'"
        @click="$emit('toggle')"
      >
        {{ agent.status === 'running' ? '停止' : '启动' }}
      </el-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { AvailableModel } from '@/api/cloudweave'

interface Agent {
  type: string
  name: string
  description: string
  emoji: string
  gradient: string
  status: 'idle' | 'running' | 'error'
  taskCount?: number
}

const props = defineProps<{
  agent: Agent
  modelValue?: string
  models: AvailableModel[]
  modelsLoading?: boolean
}>()
defineEmits<{ toggle: []; 'update:modelValue': [value: string] }>()

const name = computed(() => props.agent.name)
const description = computed(() => props.agent.description)
const emoji = computed(() => props.agent.emoji)
const gradient = computed(() => props.agent.gradient)
const taskCount = computed(() => props.agent.taskCount || 0)

const statusType = computed(() => {
  const map: Record<string, string> = { idle: 'info', running: 'success', error: 'danger' }
  return (map[props.agent.status] || 'info') as any
})

const statusLabel = computed(() => {
  const map: Record<string, string> = { idle: '空闲', running: '运行中', error: '错误' }
  return map[props.agent.status] || '未知'
})
</script>

<style lang="scss" scoped>
.agent-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 14px;
  padding: 20px;
  display: flex;
  gap: 16px;
  align-items: flex-start;
  transition: all 0.3s;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.12);
  }

  &.active {
    border-color: rgba(16, 185, 129, 0.3);
    box-shadow: 0 0 20px rgba(16, 185, 129, 0.1);
  }
}

.agent-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  flex-shrink: 0;
}

.agent-info {
  flex: 1;
  min-width: 0;
}

.agent-name {
  font-size: 15px;
  font-weight: 600;
  color: #fff;
  margin: 0 0 4px;
}

.agent-desc {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
  margin: 0 0 10px;
  line-height: 1.4;
}

.agent-status {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}

.task-count {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
}

.agent-model-select {
  .model-select {
    width: 100%;
    max-width: 220px;

    :deep(.el-input__wrapper) {
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.1);
      box-shadow: none;

      &:hover {
        border-color: rgba(255, 255, 255, 0.2);
      }
    }

    :deep(.el-input__inner) {
      color: rgba(255, 255, 255, 0.8);
      font-size: 12px;
    }
  }
}

.agent-actions {
  flex-shrink: 0;
}
</style>
