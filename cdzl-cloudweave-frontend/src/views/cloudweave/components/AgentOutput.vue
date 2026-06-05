<!--
  Agent 产出区（A 区域）
  接收 Agent 类型 + 产出内容，Markdown 渲染
  根据类型显示不同操作按钮
-->
<template>
  <div class="agent-output">
    <div class="output-header">
      <span class="output-title">
        <span v-if="type">{{ agentLabel }} 产出</span>
        <span v-else>Agent 产出</span>
      </span>
      <div class="output-actions" v-if="content && !editing">
        <!-- 构思/角色：修改 + 保存 -->
        <template v-if="type === 'concept' || type === 'character'">
          <el-button size="small" text @click="enterEdit">
            <el-icon><Edit /></el-icon> 修改
          </el-button>
          <el-button size="small" text type="primary" @click="$emit('save')">
            <el-icon><Check /></el-icon> 保存
          </el-button>
        </template>
        <!-- 写手：插入章节 -->
        <template v-if="type === 'writer'">
          <el-button size="small" text type="primary" @click="$emit('insert-chapter')">
            <el-icon><DocumentAdd /></el-icon> 插入章节
          </el-button>
        </template>
      </div>
      <div class="output-actions" v-if="editing">
        <el-button size="small" text type="success" @click="exitEdit">
          <el-icon><Check /></el-icon> 完成
        </el-button>
        <el-button size="small" text @click="cancelEdit">取消</el-button>
      </div>
    </div>

    <!-- 加载状态 -->
    <div v-if="loading" class="output-loading">
      <div class="loading-spinner"></div>
      <span>{{ agentLabel }} 正在生成中...</span>
    </div>

    <!-- 内容区 -->
    <div v-else-if="content" class="output-body">
      <!-- 渲染模式 -->
      <div v-if="!editing" class="output-content" v-html="renderedContent"></div>
      <!-- 编辑模式 -->
      <textarea
        v-else
        v-model="editContent"
        class="output-editor"
        placeholder="编辑内容..."
      />
    </div>

    <!-- 空状态 -->
    <div v-else class="output-empty">
      <span class="empty-icon">✨</span>
      <p>选择 Agent 并发送指令，产出将显示在此处</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { Edit, Check, DocumentAdd } from '@element-plus/icons-vue'

const props = defineProps<{
  type: string
  content: string
  loading?: boolean
}>()

const emit = defineEmits<{
  'save': []
  'insert-chapter': []
  'update:content': [content: string]
}>()

const editing = ref(false)
const editContent = ref('')

const agentLabel = computed(() => {
  const map: Record<string, string> = {
    concept: '构思',
    character: '角色',
    writer: '写手',
    reviewer: '审阅',
    polisher: '润色',
    outliner: '大纲师',
    auto: '自动',
  }
  return map[props.type] || props.type
})

// 简易 Markdown → HTML
const renderedContent = computed(() => {
  if (!props.content) return ''
  return simpleMarkdown(props.content)
})

function simpleMarkdown(md: string): string {
  let html = md
    // 代码块
    .replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
    // 标题
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    // 粗体 + 斜体
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    // 行内代码
    .replace(/`(.+?)`/g, '<code>$1</code>')
    // 列表
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    .replace(/^(\d+)\. (.+)$/gm, '<li>$2</li>')
    // 换行
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>')

  // 包裹列表项
  html = html.replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>')
  // 清理空段落
  html = html.replace(/<p><\/p>/g, '')
  return '<p>' + html + '</p>'
}

function enterEdit() {
  editContent.value = props.content
  editing.value = true
}

function exitEdit() {
  emit('update:content', editContent.value)
  editing.value = false
}

function cancelEdit() {
  editing.value = false
}

watch(() => props.content, () => {
  if (!editing.value) editContent.value = ''
})
</script>

<style lang="scss" scoped>
.agent-output {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.output-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
}

.output-title {
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.7);
}

.output-actions {
  display: flex;
  gap: 4px;
}

.output-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

.output-content {
  font-size: 13px;
  line-height: 1.7;
  color: rgba(255, 255, 255, 0.75);

  :deep(h1), :deep(h2), :deep(h3) {
    color: rgba(255, 255, 255, 0.9);
    margin: 0.8em 0 0.4em;
  }
  :deep(h1) { font-size: 1.3em; }
  :deep(h2) { font-size: 1.15em; }
  :deep(h3) { font-size: 1.05em; }
  :deep(strong) { color: #fff; }
  :deep(ul) { padding-left: 1.5em; margin: 0.4em 0; }
  :deep(li) { margin-bottom: 0.2em; }
  :deep(pre) {
    background: rgba(0, 0, 0, 0.3);
    border-radius: 6px;
    padding: 10px;
    overflow-x: auto;
  }
  :deep(code) {
    background: rgba(99, 102, 241, 0.1);
    padding: 1px 4px;
    border-radius: 3px;
    font-size: 0.9em;
    color: #A5B4FC;
  }
  :deep(pre code) {
    background: none;
    padding: 0;
    color: rgba(255, 255, 255, 0.8);
  }
}

.output-editor {
  width: 100%;
  height: 100%;
  min-height: 200px;
  background: rgba(0, 0, 0, 0.2);
  border: 1px solid rgba(99, 102, 241, 0.3);
  border-radius: 8px;
  color: rgba(255, 255, 255, 0.85);
  font-size: 13px;
  line-height: 1.7;
  padding: 10px;
  resize: none;
  outline: none;
  font-family: inherit;

  &:focus {
    border-color: rgba(99, 102, 241, 0.5);
  }
}

.output-loading {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: rgba(255, 255, 255, 0.4);
  font-size: 13px;
}

.loading-spinner {
  width: 28px;
  height: 28px;
  border: 2px solid rgba(99, 102, 241, 0.2);
  border-top-color: #6366f1;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.output-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: rgba(255, 255, 255, 0.2);

  .empty-icon {
    font-size: 28px;
  }

  p {
    margin: 0;
    font-size: 12px;
    text-align: center;
    padding: 0 16px;
  }
}
</style>
