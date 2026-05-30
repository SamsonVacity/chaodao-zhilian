<!--
  云织梦 — AI Agent 面板
  多 Agent 状态监控 + 任务队列 + 实时产出
-->
<template>
  <div class="agent-panel">
    <div class="panel-header-bar">
      <h2 class="page-title">AI Agent 控制台</h2>
      <el-button type="primary" size="small" @click="refreshTasks">
        <el-icon><Refresh /></el-icon> 刷新
      </el-button>
    </div>

    <!-- Agent 状态卡片 -->
    <div class="agent-grid">
      <div v-for="agent in agents" :key="agent.type" class="agent-card glass-card">
        <div class="agent-icon" :style="{ background: agent.gradient }">{{ agent.emoji }}</div>
        <div class="agent-info">
          <h4>{{ agent.name }}</h4>
          <p>{{ agent.desc }}</p>
          <el-tag size="small" :type="agent.status === 'idle' ? 'info' : 'success'">
            {{ agent.status === 'idle' ? '空闲' : '运行中' }}
          </el-tag>
        </div>
      </div>
    </div>

    <!-- 任务队列 -->
    <div class="task-section">
      <h3>任务队列</h3>
      <el-table :data="tasks" stripe empty-text="暂无任务" class="task-table">
        <el-table-column prop="agentType" label="Agent" width="100">
          <template #default="{ row }">
            <span>{{ agentLabel(row.agentType) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="taskStatusType(row.status)">{{ taskStatusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="input" label="输入" show-overflow-tooltip />
        <el-table-column prop="output" label="产出" show-overflow-tooltip />
        <el-table-column prop="createdAt" label="时间" width="160">
          <template #default="{ row }">
            <span class="time-text">{{ new Date(row.createdAt).toLocaleString('zh-CN') }}</span>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { Refresh } from '@element-plus/icons-vue'
import { useCloudWeaveStore } from '@/stores/cloudweave'

const route = useRoute()
const cwStore = useCloudWeaveStore()
const projectId = computed(() => route.params.projectId as string || route.params.id as string)
const tasks = computed(() => cwStore.agentTasks)

const agents = ref([
  { type: 'outliner', name: '大纲师', desc: '根据上下文生成章节大纲', emoji: '📋', gradient: 'linear-gradient(135deg, #6366F1, #818CF8)', status: 'idle' },
  { type: 'writer', name: '写手', desc: '根据大纲生成正文', emoji: '✍️', gradient: 'linear-gradient(135deg, #059669, #10B981)', status: 'idle' },
  { type: 'reviewer', name: '审阅官', desc: '检查一致性和逻辑', emoji: '🔍', gradient: 'linear-gradient(135deg, #F59E0B, #FBBF24)', status: 'idle' },
  { type: 'polisher', name: '润色师', desc: '优化文笔和描写', emoji: '💎', gradient: 'linear-gradient(135deg, #EC4899, #F472B6)', status: 'idle' },
])

const agentLabel = (t: string) => {
  const map: Record<string, string> = { outliner: '大纲师', writer: '写手', reviewer: '审阅官', polisher: '润色师' }
  return map[t] || t
}

const taskStatusType = (s: string) => {
  const map: Record<string, string> = { pending: 'info', running: 'warning', completed: 'success', failed: 'danger' }
  return (map[s] || 'info') as any
}

const taskStatusLabel = (s: string) => {
  const map: Record<string, string> = { pending: '等待', running: '运行中', completed: '完成', failed: '失败' }
  return map[s] || s
}

const refreshTasks = () => {
  if (projectId.value) cwStore.fetchAgentTasks(projectId.value)
}

onMounted(refreshTasks)
</script>

<style lang="scss" scoped>
.agent-panel {
  max-width: 1200px;
  margin: 0 auto;
  padding: 24px;
}

.panel-header-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}

.page-title {
  font-size: 20px;
  font-weight: 600;
  color: #fff;
  margin: 0;
}

.agent-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
  margin-bottom: 32px;
}

.glass-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 20px;
  display: flex;
  gap: 16px;
  align-items: flex-start;
  transition: all 0.3s;
  &:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.12);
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
  h4 { font-size: 15px; font-weight: 600; color: #fff; margin: 0 0 4px; }
  p { font-size: 13px; color: rgba(255, 255, 255, 0.5); margin: 0 0 8px; }
}

.task-section {
  h3 { font-size: 16px; font-weight: 600; color: rgba(255, 255, 255, 0.85); margin: 0 0 16px; }
}

.task-table {
  background: transparent;
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.03);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.5);
}

.time-text { font-size: 12px; color: rgba(255, 255, 255, 0.4); }

@media (max-width: 767px) {
  .agent-panel { padding: 16px; }
  .agent-grid { grid-template-columns: 1fr; }
}
</style>
