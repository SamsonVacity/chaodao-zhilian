<!--
  AI 助手面板
  功能：对话式交互、快捷 Prompt 模板、生成大纲/写章节/续写/润色
-->
<template>
  <aside class="ai-panel" :class="{ collapsed }">
    <div class="ai-header">
      <div class="header-left">
        <el-icon><MagicStick /></el-icon>
        <span>AI 助手</span>
      </div>
      <el-button link size="small" @click="$emit('toggle-collapse')">
        <el-icon><component :is="collapsed ? 'Expand' : 'Fold'" /></el-icon>
      </el-button>
    </div>

    <div class="ai-body" v-show="!collapsed">
      <!-- 快捷操作 -->
      <div class="quick-actions">
        <el-button
          v-for="action in quickActions"
          :key="action.key"
          size="small"
          :type="action.type"
          :loading="loadingAction === action.key"
          @click="handleQuickAction(action.key)"
        >
          <el-icon><component :is="action.icon" /></el-icon>
          {{ action.label }}
        </el-button>
      </div>

      <!-- 对话区 -->
      <div class="chat-area" ref="chatRef">
        <div v-if="messages.length === 0" class="chat-empty">
          <el-icon :size="36"><MagicStick /></el-icon>
          <p>选择操作或直接对话</p>
          <p class="hint">AI 会根据大纲上下文生成内容</p>
        </div>
        <div v-for="(msg, i) in messages" :key="i" :class="['chat-msg', msg.role]">
          <div class="msg-avatar">
            <span v-if="msg.role === 'user'">你</span>
            <span v-else>AI</span>
          </div>
          <div class="msg-body">
            <div class="msg-content" v-html="renderContent(msg.content)" />
            <div class="msg-time">{{ formatMsgTime(msg.time) }}</div>
            <div class="msg-actions" v-if="msg.role === 'assistant'">
              <el-button link size="small" @click="$emit('insert-content', msg.content)">
                <el-icon><DocumentCopy /></el-icon> 插入编辑器
              </el-button>
              <el-button link size="small" @click="handleCopy(msg.content)">
                <el-icon><CopyDocument /></el-icon> 复制
              </el-button>
            </div>
          </div>
        </div>
        <!-- 加载状态 -->
        <div v-if="isStreaming" class="chat-msg assistant">
          <div class="msg-avatar"><span>AI</span></div>
          <div class="msg-body">
            <div class="msg-content streaming">
              <span class="typing-dot" /><span class="typing-dot" /><span class="typing-dot" />
            </div>
          </div>
        </div>
      </div>

      <!-- 输入区 -->
      <div class="chat-input">
        <el-input
          v-model="inputText"
          type="textarea"
          :rows="2"
          placeholder="告诉 AI 做什么..."
          resize="none"
          @keydown.enter.exact.prevent="handleSend"
        />
        <div class="input-actions">
          <el-select v-model="selectedTemplate" size="small" placeholder="Prompt 模板" clearable class="template-select">
            <el-option
              v-for="tpl in templates"
              :key="tpl.value"
              :label="tpl.label"
              :value="tpl.value"
            />
          </el-select>
          <el-button type="primary" size="small" :disabled="!inputText.trim()" :loading="isStreaming" @click="handleSend">
            <el-icon><Promotion /></el-icon> 发送
          </el-button>
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, watch } from 'vue'
import {
  MagicStick, Fold, Expand, Promotion, DocumentCopy, CopyDocument,
  EditPen, List, Connection, Brush,
} from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'

interface Props {
  collapsed?: boolean
  loading?: boolean
  streaming?: boolean
  context?: string  // 当前大纲上下文
}

const props = withDefaults(defineProps<Props>(), {
  collapsed: false,
  loading: false,
  streaming: false,
  context: '',
})

const emit = defineEmits<{
  'toggle-collapse': []
  'send': [message: string]
  'quick-action': [action: string]
  'insert-content': [content: string]
}>()

const inputText = ref('')
const selectedTemplate = ref('')
const loadingAction = ref<string | null>(null)
const chatRef = ref<HTMLElement | null>(null)
const isStreaming = ref(false)

interface ChatMsg {
  role: 'user' | 'assistant'
  content: string
  time: number
}

const messages = ref<ChatMsg[]>([])

const quickActions = [
  { key: 'outline', label: '生成大纲', icon: List, type: 'primary' as const },
  { key: 'write', label: '写本章', icon: EditPen, type: 'success' as const },
  { key: 'continue', label: '续写', icon: Connection, type: 'warning' as const },
  { key: 'polish', label: '润色', icon: Brush, type: 'info' as const },
]

const templates = [
  { value: '根据以上大纲，写一个完整的章节', label: '根据大纲写章节' },
  { value: '从上文继续写 500 字', label: '续写 500 字' },
  { value: '优化以下段落的描写，增加细节和感官描写', label: '优化描写' },
  { value: '为以下角色写一段内心独白', label: '角色独白' },
  { value: '写一段环境描写，营造氛围', label: '环境描写' },
  { value: '检查上文的一致性问题，列出发现', label: '一致性检查' },
]

const handleQuickAction = (key: string) => {
  loadingAction.value = key
  const action = quickActions.find(a => a.key === key)
  const label = action?.label || key
  const prompts: Record<string, string> = {
    outline: '请根据以下大纲上下文，为「当前章节」生成详细的章节大纲，包含章节结构和每章摘要。',
    write: '请根据大纲，写出当前章节的完整正文。要求：字数充足，描写细腻，对话自然。',
    continue: '请从上文自然续写，保持风格一致，情节连贯。',
    polish: '请润色当前章节内容，优化文笔、提升描写质量、增强对话自然度，不改变情节。',
  }

  const prompt = prompts[key] || label

  messages.value.push({ role: 'user', content: `[${label}]`, time: Date.now() })
  const assistantMsg: ChatMsg = { role: 'assistant', content: '', time: Date.now() }
  messages.value.push(assistantMsg)
  scrollBottom()

  isStreaming.value = true
  streamAiChat(
    { prompt, systemPrompt: getSystemPromptByAction(key) },
    (chunk) => { assistantMsg.content += chunk; scrollBottom() },
    () => { isStreaming.value = false; loadingAction.value = null },
    (err) => { assistantMsg.content = `❌ ${err}`; isStreaming.value = false; loadingAction.value = null },
  )
}

function getSystemPromptByAction(key: string): string {
  const map: Record<string, string> = {
    outline: '你是一位小说结构大师，擅长设计层层递进的章节大纲。请输出结构清晰的大纲。',
    write: '你是一位专业的网络小说写手，擅长写引人入胜的章节内容。',
    continue: '你是一位网络小说作家，擅长保持一致的风格和节奏。',
    polish: '你是一位文学润色大师，擅长提升文字的表现力。',
  }
  return map[key] || '你是一位网络小说写手。'
}

const handleSend = () => {
  const text = inputText.value.trim()
  if (!text) return

  messages.value.push({ role: 'user', content: text, time: Date.now() })
  const assistantMsg: ChatMsg = { role: 'assistant', content: '', time: Date.now() }
  messages.value.push(assistantMsg)
  inputText.value = ''
  selectedTemplate.value = ''
  scrollBottom()

  isStreaming.value = true
  streamAiChat(
    { prompt: text },
    (chunk) => { assistantMsg.content += chunk; scrollBottom() },
    () => { isStreaming.value = false; emit('send', text) },
    (err) => { assistantMsg.content = `❌ 错误：${err}`; isStreaming.value = false },
  )
}

const handleCopy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('已复制')
  } catch { ElMessage.error('复制失败') }
}

const renderContent = (content: string) => {
  // 简单 markdown 转换
  return content
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>')
}

const formatMsgTime = (t: number) => {
  const d = new Date(t)
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

const scrollBottom = () => {
  nextTick(() => {
    if (chatRef.value) chatRef.value.scrollTop = chatRef.value.scrollHeight
  })
}

// SSE 流式聊天
async function streamAiChat(
  params: {
    prompt: string
    systemPrompt?: string
    context?: string
    model?: string
    temperature?: number
    maxTokens?: number
  },
  onChunk: (text: string) => void,
  onDone: () => void,
  onError: (err: string) => void,
) {
  const token = localStorage.getItem('token')
  try {
    const resp = await fetch('/cloudweave-api/api/v1/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify({
        prompt: params.prompt,
        systemPrompt: params.systemPrompt,
        context: params.context || props.context,
        history: messages.value.slice(0, -1).map(m => ({ role: m.role, content: m.content })),
        model: params.model,
        temperature: params.temperature,
        maxTokens: params.maxTokens,
      }),
    })

    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({ message: `HTTP ${resp.status}` }))
      onError(errData.message || '请求失败')
      return
    }

    const reader = resp.body?.getReader()
    if (!reader) { onDone(); return }

    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6)
          if (data === '[DONE]') { onDone(); return }
          try {
            const parsed = JSON.parse(data)
            if (parsed.content) onChunk(parsed.content)
            if (parsed.error) onError(parsed.error)
          } catch { /* skip malformed */ }
        }
      }
    }
    onDone()
  } catch (err: any) {
    onError(err.message || '网络错误')
  }
}

// 外部可调用添加消息
const addMessage = (role: 'user' | 'assistant', content: string) => {
  messages.value.push({ role, content, time: Date.now() })
  scrollBottom()
}

// 模板选择自动填入
watch(selectedTemplate, (val) => {
  if (val) inputText.value = val
})

defineExpose({ addMessage })
</script>

<style lang="scss" scoped>
.ai-panel {
  width: 340px;
  background: rgba(10, 10, 26, 0.6);
  border-left: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  transition: width 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  overflow: hidden;

  &.collapsed {
    width: 0;
    border-left: none;
  }
}

.ai-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;

  .header-left {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
  }
}

.ai-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

// 快捷操作
.quick-actions {
  display: flex;
  gap: 6px;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-wrap: wrap;
  flex-shrink: 0;
}

// 对话区
.chat-area {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

.chat-empty {
  text-align: center;
  padding: 40px 16px;
  color: rgba(255, 255, 255, 0.2);
  p { margin: 8px 0 0; font-size: 14px; }
  .hint { font-size: 12px; color: rgba(255, 255, 255, 0.15); }
}

.chat-msg {
  display: flex;
  gap: 10px;
  margin-bottom: 16px;

  &.user {
    flex-direction: row-reverse;
    .msg-body { align-items: flex-end; }
    .msg-content { background: rgba(99, 102, 241, 0.18); color: #A5B4FC; margin-left: 32px; }
    .msg-avatar { background: rgba(99, 102, 241, 0.3); color: #A5B4FC; }
  }

  &.assistant {
    .msg-content { background: rgba(255, 255, 255, 0.05); color: rgba(255, 255, 255, 0.78); margin-right: 32px; }
    .msg-avatar { background: rgba(16, 185, 129, 0.2); color: #34D399; }
  }
}

.msg-avatar {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
  flex-shrink: 0;
}

.msg-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.msg-content {
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 13px;
  line-height: 1.6;
  word-break: break-word;

  &.streaming {
    padding: 12px 18px;
    display: flex;
    gap: 4px;
  }
}

.typing-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.4);
  animation: typingPulse 1.4s infinite;

  &:nth-child(2) { animation-delay: 0.2s; }
  &:nth-child(3) { animation-delay: 0.4s; }
}

@keyframes typingPulse {
  0%, 60%, 100% { opacity: 0.3; transform: scale(0.8); }
  30% { opacity: 1; transform: scale(1); }
}

.msg-time {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.2);
  margin-top: 4px;
}

.msg-actions {
  display: flex;
  gap: 4px;
  margin-top: 4px;
}

// 输入区
.chat-input {
  padding: 10px 12px 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;

  :deep(.el-textarea__inner) {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
    color: rgba(255, 255, 255, 0.85);
    font-size: 13px;
    padding: 10px 12px;
    resize: none;
    &:focus { border-color: rgba(99, 102, 241, 0.4); }
  }
}

.input-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 8px;
  gap: 8px;
}

.template-select {
  flex: 1;
}

// 移动端
@media (max-width: 767px) {
  .ai-panel {
    width: 100%;
    max-height: 50vh;
    border-left: none;
    border-top: 1px solid rgba(255, 255, 255, 0.06);

    &.collapsed { max-height: 0; width: 100%; }
  }
  .quick-actions { gap: 4px; padding: 8px; }
  .chat-input { padding: 8px; }
}
</style>
