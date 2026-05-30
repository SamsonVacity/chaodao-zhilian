<!--
  云织梦 — 创作工作台
  三栏布局：左侧大纲树 + 中间编辑区 + 右侧AI助手面板
-->
<template>
  <div class="workbench">
    <!-- 左侧：大纲树 -->
    <aside class="outline-panel" :class="{ collapsed: outlineCollapsed }">
      <div class="panel-header">
        <span>大纲</span>
        <el-button link size="small" @click="outlineCollapsed = !outlineCollapsed">
          <el-icon><Fold /></el-icon>
        </el-button>
      </div>
      <div class="outline-tree" v-show="!outlineCollapsed">
        <el-tree
          :data="outline"
          node-key="id"
          default-expand-all
          draggable
          :props="{ label: 'title', children: 'children' }"
          @node-click="handleNodeClick"
        >
          <template #default="{ node, data }">
            <div class="tree-node">
              <span class="node-title">{{ node.label }}</span>
              <el-tag size="small" :type="statusType(data.status)">{{ statusLabel(data.status) }}</el-tag>
            </div>
          </template>
        </el-tree>
        <el-button class="add-chapter-btn" text type="primary" @click="handleAddNode">
          <el-icon><Plus /></el-icon> 新增章节
        </el-button>
      </div>
    </aside>

    <!-- 中间：编辑区 -->
    <main class="editor-panel">
      <div class="editor-header" v-if="activeNode">
        <h2 class="chapter-title">{{ activeNode.title }}</h2>
        <div class="editor-actions">
          <el-button size="small" @click="handleSave" :loading="saving">保存</el-button>
        </div>
      </div>
      <div class="editor-content">
        <el-input
          v-if="activeNode"
          v-model="editorContent"
          type="textarea"
          :autosize="{ minRows: 20 }"
          placeholder="开始写作..."
          class="editor-textarea"
        />
        <div v-else class="editor-placeholder">
          <el-icon :size="48"><EditPen /></el-icon>
          <p>选择左侧大纲章节开始写作</p>
        </div>
      </div>
      <div class="editor-footer" v-if="editorContent">
        <span class="word-count">{{ editorContent.length }} 字</span>
      </div>
    </main>

    <!-- 右侧：AI 助手面板 -->
    <aside class="ai-panel" :class="{ collapsed: aiPanelCollapsed }">
      <div class="panel-header">
        <span>AI 助手</span>
        <el-button link size="small" @click="aiPanelCollapsed = !aiPanelCollapsed">
          <el-icon><Fold /></el-icon>
        </el-button>
      </div>
      <div class="ai-content" v-show="!aiPanelCollapsed">
        <div class="ai-messages" ref="aiMessagesRef">
          <div v-for="(msg, i) in aiMessages" :key="i" :class="['ai-msg', msg.role]">
            <div class="msg-content">{{ msg.content }}</div>
          </div>
          <div v-if="aiMessages.length === 0" class="ai-placeholder">
            <p>选择 Prompt 模板或直接对话</p>
          </div>
        </div>
        <div class="ai-templates">
          <el-button v-for="tpl in promptTemplates" :key="tpl" size="small" @click="useTemplate(tpl)">
            {{ tpl }}
          </el-button>
        </div>
        <div class="ai-input">
          <el-input
            v-model="aiInput"
            placeholder="告诉 AI 做什么..."
            @keyup.enter="sendAiMessage"
          >
            <template #append>
              <el-button @click="sendAiMessage" :loading="aiLoading">发送</el-button>
            </template>
          </el-input>
        </div>
      </div>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { Fold, Plus, EditPen } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useCloudWeaveStore } from '@/stores/cloudweave'
import type { OutlineNode } from '@/api/cloudweave'

const route = useRoute()
const cwStore = useCloudWeaveStore()

const projectId = computed(() => route.params.projectId as string || route.params.id as string)
const outline = computed(() => cwStore.outline)
const activeNode = ref<OutlineNode | null>(null)
const editorContent = ref('')
const saving = ref(false)
const outlineCollapsed = ref(false)
const aiPanelCollapsed = ref(false)

// AI 助手
const aiMessages = ref<{ role: string; content: string }[]>([])
const aiInput = ref('')
const aiLoading = ref(false)
const aiMessagesRef = ref<HTMLElement | null>(null)

const promptTemplates = [
  '根据大纲写本章',
  '续写下一段',
  '优化这段描写',
  '生成对话',
  '检查一致性',
]

const statusType = (s: string) => {
  const map: Record<string, string> = { draft: 'info', outline: 'warning', writing: '', review: 'warning', done: 'success' }
  return (map[s] || 'info') as any
}

const statusLabel = (s: string) => {
  const map: Record<string, string> = { draft: '草稿', outline: '大纲', writing: '写作中', review: '审阅', done: '完成' }
  return map[s] || s
}

const handleNodeClick = (data: OutlineNode) => {
  activeNode.value = data
  editorContent.value = data.content || ''
  cwStore.activeNodeId = data.id
}

const handleAddNode = async () => {
  try {
    await cwStore.addOutlineNode(projectId.value, { title: '新章节' })
    ElMessage.success('已添加')
  } catch { ElMessage.error('添加失败') }
}

const handleSave = async () => {
  if (!activeNode.value) return
  saving.value = true
  try {
    await cwStore.updateNode(projectId.value, activeNode.value.id, { content: editorContent.value })
    ElMessage.success('已保存')
  } catch { ElMessage.error('保存失败') }
  saving.value = false
}

const sendAiMessage = () => {
  if (!aiInput.value.trim()) return
  aiMessages.value.push({ role: 'user', content: aiInput.value })
  const question = aiInput.value
  aiInput.value = ''
  aiLoading.value = true
  // TODO: 接入 AI 后端
  setTimeout(() => {
    aiMessages.value.push({ role: 'assistant', content: `（AI 回复占位）收到：${question}` })
    aiLoading.value = false
  }, 800)
}

const useTemplate = (tpl: string) => {
  aiInput.value = tpl
  sendAiMessage()
}

onMounted(() => {
  if (projectId.value) {
    cwStore.fetchOutline(projectId.value)
    cwStore.fetchProject(projectId.value)
  }
})
</script>

<style lang="scss" scoped>
.workbench {
  display: flex;
  height: calc(100vh - 56px);
  overflow: hidden;
}

.outline-panel {
  width: 240px;
  background: rgba(10, 10, 26, 0.6);
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  transition: width 0.3s;
  &.collapsed { width: 0; overflow: hidden; }
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  font-size: 14px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.85);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.outline-tree {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.tree-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 8px;
}

.node-title {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.75);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.add-chapter-btn {
  margin-top: 8px;
  width: 100%;
}

.editor-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.editor-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 24px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.chapter-title {
  font-size: 18px;
  font-weight: 600;
  color: #fff;
  margin: 0;
}

.editor-content {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
}

.editor-textarea {
  :deep(.el-textarea__inner) {
    background: transparent;
    border: none;
    color: rgba(255, 255, 255, 0.85);
    font-size: 16px;
    line-height: 1.8;
    resize: none;
    padding: 0;
    box-shadow: none;
  }
}

.editor-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: rgba(255, 255, 255, 0.25);
  p { margin-top: 16px; font-size: 15px; }
}

.editor-footer {
  padding: 8px 24px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.word-count {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
}

.ai-panel {
  width: 320px;
  background: rgba(10, 10, 26, 0.6);
  border-left: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  transition: width 0.3s;
  &.collapsed { width: 0; overflow: hidden; }
}

.ai-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.ai-messages {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

.ai-msg {
  margin-bottom: 12px;
  .msg-content {
    padding: 10px 14px;
    border-radius: 12px;
    font-size: 13px;
    line-height: 1.6;
  }
  &.user .msg-content {
    background: rgba(99, 102, 241, 0.15);
    color: #A5B4FC;
    margin-left: 24px;
  }
  &.assistant .msg-content {
    background: rgba(255, 255, 255, 0.05);
    color: rgba(255, 255, 255, 0.75);
    margin-right: 24px;
  }
}

.ai-placeholder {
  text-align: center;
  color: rgba(255, 255, 255, 0.25);
  padding: 40px 16px;
  font-size: 13px;
}

.ai-templates {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.ai-input {
  padding: 8px 12px 12px;
}

// 移动端适配
@media (max-width: 767px) {
  .workbench { flex-direction: column; }
  .outline-panel {
    width: 100%;
    max-height: 35vh;
    border-right: none;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    &.collapsed { max-height: 0; width: 100%; }
  }
  .ai-panel {
    width: 100%;
    max-height: 40vh;
    border-left: none;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    &.collapsed { max-height: 0; width: 100%; }
  }
  .editor-content { padding: 16px; }
}
</style>
