<!--
  云织梦 — AI Agent 面板
  多 Agent 状态监控 + 任务队列 + 实时产出
-->
<template>
  <div class="agent-panel-page">
    <!-- 全局模型设置 -->
    <div class="global-model-section">
      <h3 class="section-title">全局模型设置</h3>
      <div class="global-model-row">
        <el-select
          v-model="globalModel"
          placeholder="选择全局模型"
          filterable
          :loading="loadingModels"
          class="global-model-select"
        >
          <el-option
            v-for="m in availableModels"
            :key="m.modelName"
            :label="`${m.modelName} (${m.providerName})`"
            :value="m.modelName"
          />
        </el-select>
        <el-button
          type="primary"
          :disabled="!globalModel"
          @click="applyToAll"
        >
          应用到全部
        </el-button>
      </div>
    </div>

    <!-- Agent 状态卡片 -->
    <div class="agents-section">
      <h2 class="section-title">AI Agent 控制台</h2>
      <div class="agent-grid">
        <AgentCard
          v-for="agent in agents"
          :key="agent.type"
          :agent="agent"
          :model-value="agentModelMap[configKeyMap[agent.type]]"
          :models="availableModels"
          :models-loading="loadingModels"
          @toggle="toggleAgent(agent)"
          @update:model-value="onAgentModelChange(agent.type, $event)"
        />
      </div>
    </div>

    <!-- 任务队列 + 实时产出 -->
    <div class="content-section">
      <el-tabs v-model="activeTab" class="content-tabs">
        <el-tab-pane label="任务队列" name="queue">
          <AgentTaskQueue
            :tasks="tasks"
            @refresh="refreshTasks"
            @insert-output="handleInsert"
          />
        </el-tab-pane>
        <el-tab-pane label="实时产出" name="feed">
          <AgentOutputFeed
            :outputs="outputs"
            @insert="handleInsert"
          />
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 快速操作 -->
    <div class="quick-section">
      <h3>快速操作</h3>
      <div class="quick-grid">
        <el-button
          v-for="action in quickActions"
          :key="action.key"
          :type="action.type"
          @click="handleQuickAction(action)"
          :loading="action.loading"
        >
          <el-icon><component :is="action.icon" /></el-icon>
          {{ action.label }}
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, reactive } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { EditPen, List, Connection, Brush, DataLine } from '@element-plus/icons-vue'
import { useCloudWeaveStore } from '@/stores/cloudweave'
import type { AgentTask } from '@/api/cloudweave'
import AgentCard from './agents/AgentCard.vue'
import AgentTaskQueue from './agents/AgentTaskQueue.vue'
import AgentOutputFeed from './agents/AgentOutputFeed.vue'

const route = useRoute()
const cwStore = useCloudWeaveStore()
const projectId = computed(() => route.params.projectId as string || route.params.id as string)

const activeTab = ref('queue')
const tasks = computed(() => cwStore.agentTasks)
const availableModels = computed(() => cwStore.availableModels)
const loadingModels = ref(false)

// 前端 agent type → 后端 config key 映射
const configKeyMap: Record<string, string> = {
  concept: 'concept',
  character: 'character',
  outliner: 'outline',
  writer: 'draft',
  reviewer: 'revise',
  polisher: 'polish',
}

// Agent 模型配置（响应式副本，用于 v-model 绑定）
const agentModelMap = reactive<Record<string, string>>({
  concept: '',
  character: '',
  outline: '',
  draft: '',
  revise: '',
  polish: '',
})

const globalModel = ref('')

// Agent 配置
const agents = ref([
  {
    type: 'concept',
    name: '构思师',
    description: '根据种子创意，构建世界观框架和主线剧情',
    emoji: '🧠',
    gradient: 'linear-gradient(135deg, #8B5CF6, #A78BFA)',
    status: 'idle' as 'idle' | 'running' | 'error',
    taskCount: 0,
  },
  {
    type: 'character',
    name: '角色师',
    description: '设计主角、配角、反派，建立人物关系网络',
    emoji: '🧑',
    gradient: 'linear-gradient(135deg, #3B82F6, #60A5FA)',
    status: 'idle' as 'idle' | 'running' | 'error',
    taskCount: 0,
  },
  {
    type: 'outliner',
    name: '大纲师',
    description: '根据上下文和世界观，生成章节大纲和情节走向',
    emoji: '📋',
    gradient: 'linear-gradient(135deg, #6366F1, #818CF8)',
    status: 'idle' as 'idle' | 'running' | 'error',
    taskCount: 0,
  },
  {
    type: 'writer',
    name: '写手',
    description: '根据大纲和人物设定，生成高质量章节正文',
    emoji: '✍️',
    gradient: 'linear-gradient(135deg, #059669, #34D399)',
    status: 'idle' as 'idle' | 'running' | 'error',
    taskCount: 0,
  },
  {
    type: 'reviewer',
    name: '审阅官',
    description: '检查一致性、逻辑漏洞、人物OOC、设定冲突',
    emoji: '🔍',
    gradient: 'linear-gradient(135deg, #F59E0B, #FBBF24)',
    status: 'idle' as 'idle' | 'running' | 'error',
    taskCount: 0,
  },
  {
    type: 'polisher',
    name: '润色师',
    description: '优化文笔、对话自然度、描写细腻度',
    emoji: '💎',
    gradient: 'linear-gradient(135deg, #EC4899, #F472B6)',
    status: 'idle' as 'idle' | 'running' | 'error',
    taskCount: 0,
  },
])

// 实时产出
const outputs = ref<{ agentType: string; content: string; time: number }[]>([])

// 快速操作
const quickActions = ref([
  { key: 'batch-outline', label: '批量生成大纲', icon: List, type: 'primary' as const, loading: false },
  { key: 'batch-write', label: '批量写章节', icon: EditPen, type: 'success' as const, loading: false },
  { key: 'full-review', label: '全文审阅', icon: Connection, type: 'warning' as const, loading: false },
  { key: 'full-polish', label: '全文润色', icon: Brush, type: 'info' as const, loading: false },
])

// 从后端加载配置，同步到本地 map
const loadAgentConfig = async () => {
  if (!projectId.value) return
  await cwStore.fetchAgentConfig(projectId.value)
  const cfg = cwStore.agentConfig
  if (cfg) {
    for (const key of Object.keys(agentModelMap)) {
      if (cfg[key]) agentModelMap[key] = cfg[key]
    }
  }
}

// 单个 Agent 模型变更 → 自动保存
const onAgentModelChange = async (agentType: string, model: string) => {
  const configKey = configKeyMap[agentType]
  agentModelMap[configKey] = model
  if (!projectId.value) return
  try {
    await cwStore.saveAgentConfigAction(projectId.value, { [configKey]: model })
    ElMessage.success(`已保存：${agentType} → ${model}`)
  } catch {
    ElMessage.error('保存失败')
  }
}

// 应用到全部
const applyToAll = async () => {
  if (!globalModel.value || !projectId.value) return
  const config: Record<string, string> = {}
  for (const key of Object.keys(agentModelMap)) {
    agentModelMap[key] = globalModel.value
    config[key] = globalModel.value
  }
  try {
    await cwStore.saveAgentConfigAction(projectId.value, config)
    ElMessage.success(`已将全部 Agent 设为 ${globalModel.value}`)
  } catch {
    ElMessage.error('保存失败')
  }
}

const toggleAgent = (agent: typeof agents.value[0]) => {
  agent.status = agent.status === 'running' ? 'idle' : 'running'
  ElMessage.success(`${agent.name} 已${agent.status === 'running' ? '启动' : '停止'}`)
}

const refreshTasks = () => {
  if (projectId.value) cwStore.fetchAgentTasks(projectId.value)
}

const handleInsert = (content: string) => {
  ElMessage.success('内容已准备插入编辑器（需在工作台页面操作）')
}

const handleQuickAction = async (action: typeof quickActions.value[0]) => {
  action.loading = true
  try {
    if (!projectId.value) {
      ElMessage.warning('请先选择一个项目')
      action.loading = false
      return
    }

    switch (action.key) {
      case 'batch-outline':
        await cwStore.launchPipeline(projectId.value, { startFrom: 'stage-1' })
        ElMessage.success('已启动流水线：构思 → 人物 → 大纲')
        break

      case 'batch-write':
        await cwStore.launchPipeline(projectId.value, { startFrom: 'stage-4' })
        ElMessage.success('已启动流水线：批量写章节')
        break

      case 'full-review':
        await cwStore.launchPipeline(projectId.value, { startFrom: 'stage-5' })
        ElMessage.success('已启动流水线：全文审阅')
        break

      case 'full-polish':
        await cwStore.launchPipeline(projectId.value, { startFrom: 'stage-6' })
        ElMessage.success('已启动流水线：全文润色')
        break
    }

    cwStore.fetchAgentTasks(projectId.value)
  } catch (err: any) {
    ElMessage.error(err?.message || '操作失败')
  }
  action.loading = false
}

onMounted(async () => {
  loadingModels.value = true
  await Promise.all([
    cwStore.fetchAvailableModels(),
    loadAgentConfig(),
    refreshTasks(),
  ])
  loadingModels.value = false
})
</script>

<style lang="scss" scoped>
.agent-panel-page {
  max-width: 1200px;
  margin: 0 auto;
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 32px;
}

.section-title {
  font-size: 20px;
  font-weight: 600;
  color: #fff;
  margin: 0 0 20px;
}

.global-model-section {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  padding: 20px;

  .section-title {
    font-size: 16px;
    margin: 0 0 14px;
  }
}

.global-model-row {
  display: flex;
  gap: 12px;
  align-items: center;
}

.global-model-select {
  width: 300px;

  :deep(.el-input__wrapper) {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.1);
    box-shadow: none;

    &:hover {
      border-color: rgba(255, 255, 255, 0.2);
    }
  }

  :deep(.el-input__inner) {
    color: rgba(255, 255, 255, 0.85);
  }
}

.agent-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
}

.content-section {
  min-height: 400px;
}

.content-tabs {
  :deep(.el-tabs__header) {
    margin-bottom: 16px;
  }
}

.quick-section {
  h3 {
    font-size: 16px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
    margin: 0 0 16px;
  }
}

.quick-grid {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

@media (max-width: 767px) {
  .agent-panel-page { padding: 16px; gap: 24px; }
  .agent-grid { grid-template-columns: 1fr; }
  .quick-grid { flex-direction: column; .el-button { width: 100%; } }
  .global-model-row { flex-direction: column; }
  .global-model-select { width: 100%; }
}
</style>
