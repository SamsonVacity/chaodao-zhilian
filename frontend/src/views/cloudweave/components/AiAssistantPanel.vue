<!--
  AI 助手面板
  顶部 Agent 选择 → 对话式交互 + Agent 专属快捷操作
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
      <!-- Agent 选择器 -->
      <div class="agent-selector">
        <div
          v-for="a in agentList"
          :key="a.type"
          :class="['agent-chip', { active: selectedAgent === a.type }]"
          @click="selectAgent(a.type)"
        >
          <span class="chip-emoji">{{ a.emoji }}</span>
          <span class="chip-name">{{ a.name }}</span>
        </div>
      </div>

      <!-- 当前 Agent 描述 -->
      <div class="agent-desc-bar" v-if="currentAgent">
        <span class="desc-emoji">{{ currentAgent.emoji }}</span>
        <span class="desc-text">{{ currentAgent.description }}</span>
      </div>

      <!-- 对话区 -->
      <div class="chat-area" ref="chatRef">
        <div v-if="currentMessages.length === 0" class="chat-empty">
          <el-icon :size="36"><MagicStick /></el-icon>
          <p>{{ currentAgent ? `与${currentAgent.name}开始对话` : '选择一个 Agent 开始' }}</p>
          <p class="hint">AI 会根据上下文生成内容</p>
        </div>
        <div v-for="(msg, i) in currentMessages" :key="i" :class="['chat-msg', msg.role]">
          <div class="msg-avatar">
            <span v-if="msg.role === 'user'">你</span>
            <span v-else>{{ currentAgent?.emoji || 'AI' }}</span>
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
          <div class="msg-avatar"><span>{{ currentAgent?.emoji || 'AI' }}</span></div>
          <div class="msg-body">
            <div class="msg-content streaming">
              <span class="typing-dot" /><span class="typing-dot" /><span class="typing-dot" />
            </div>
          </div>
        </div>
      </div>

      <!-- 快捷操作 -->
      <div class="quick-actions" v-if="currentAgent">
        <el-button
          v-for="action in currentQuickActions"
          :key="action.key"
          size="small"
          :type="action.type"
          :loading="loadingAction === action.key"
          @click="handleQuickAction(action)"
        >
          {{ action.label }}
        </el-button>
      </div>

      <!-- 输入区 -->
      <div class="chat-input">
        <el-input
          v-model="inputText"
          type="textarea"
          :rows="2"
          :placeholder="currentAgent ? `跟${currentAgent.name}说...` : '请先选择一个 Agent'"
          resize="none"
          :disabled="!currentAgent"
          @keydown.enter.exact.prevent="handleSend"
        />
        <div class="input-actions">
          <el-select v-model="selectedTemplate" size="small" placeholder="Prompt 模板" clearable class="template-select">
            <el-option
              v-for="tpl in currentTemplates"
              :key="tpl.value"
              :label="tpl.label"
              :value="tpl.value"
            />
          </el-select>
          <el-button type="primary" size="small" :disabled="!inputText.trim() || !currentAgent" :loading="isStreaming" @click="handleSend">
            <el-icon><Promotion /></el-icon> 发送
          </el-button>
        </div>
      </div>
    </div>
  </aside>
  <div v-if="characters?.length" class="char-section">
      <div class="section-title">📋 角色速查</div>
      <div class="char-quick-list">
        <div v-for="ch in characters" :key="ch.id" class="char-quick-item" @click="$emit('insert-content', ch.name)">
          <span class="char-name">{{ ch.name }}</span>
          <span class="char-role">{{ ch.role }}</span>
        </div>
      </div>
    </div>
  </template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { ref, computed, nextTick, watch } from 'vue'
import {
  MagicStick, Fold, Expand, Promotion, DocumentCopy, CopyDocument,
} from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'

interface Props {
  collapsed?: boolean
  loading?: boolean
  streaming?: boolean
  context?: string
  projectId?: string
}

const props = withDefaults(defineProps<Props>(), {
  collapsed: false,
  loading: false,
  streaming: false,
  context: '',
  projectId: '',
})

const emit = defineEmits<{
  'toggle-collapse': []
  'send': [message: string]
  'quick-action': [action: string]
  'insert-content': [content: string]
}>()

// ── Agent 定义 ──
interface AgentDef {
  type: string
  name: string
  emoji: string
  description: string
  systemPrompt: string
  quickActions: { key: string; label: string; type: 'primary' | 'success' | 'warning' | 'info' | '' }[]
  templates: { value: string; label: string }[]
}

const agentList: AgentDef[] = [
  {
    type: 'concept',
    name: '构思师',
    emoji: '🧠',
    description: '负责世界观框架和主线剧情设计',
    systemPrompt: '你是一位小说世界观架构师和故事构思大师，擅长构建宏大世界观、设计主线剧情和伏笔布局。请输出结构清晰的创意方案。',
    quickActions: [
      { key: 'design-world', label: '设计世界观', type: 'primary' },
      { key: 'plan-mainline', label: '规划主线', type: 'success' },
    ],
    templates: [
      { value: '请为这部小说设计一个完整的世界观框架', label: '设计世界观' },
      { value: '请规划主线剧情，包含起承转合', label: '规划主线' },
      { value: '请设计 3 条伏笔线，贯穿全书', label: '设计伏笔' },
    ],
  },
  {
    type: 'character',
    name: '角色师',
    emoji: '🧑',
    description: '设计人物形象、性格、关系网络',
    systemPrompt: '你是一位专业的角色设计师，擅长创造立体的人物形象、设计人物性格弧光和复杂的人物关系网络。',
    quickActions: [
      { key: 'create-char', label: '创建角色', type: 'primary' },
      { key: 'design-relations', label: '设计关系', type: 'success' },
    ],
    templates: [
      { value: '请为本书创建主角的详细人设', label: '创建主角' },
      { value: '请设计反派角色，要有深度和动机', label: '创建反派' },
      { value: '请设计主要角色之间的关系网络', label: '角色关系' },
    ],
  },
  {
    type: 'outliner',
    name: '大纲师',
    emoji: '📋',
    description: '生成章节大纲和情节走向',
    systemPrompt: '你是一位小说结构大师，擅长设计层层递进的章节大纲、把控节奏和张力。请输出结构清晰的大纲。',
    quickActions: [
      { key: 'gen-outline', label: '生成大纲', type: 'primary' },
      { key: 'opt-structure', label: '优化结构', type: 'success' },
    ],
    templates: [
      { value: '请根据上下文生成详细的章节大纲', label: '生成大纲' },
      { value: '请优化当前大纲的节奏和结构', label: '优化结构' },
      { value: '请为当前章节设计细纲', label: '章节细纲' },
    ],
  },
  {
    type: 'writer',
    name: '写手',
    emoji: '✍️',
    description: '生成高质量章节正文',
    systemPrompt: '你是一位专业的网络小说写手，擅长写引人入胜的章节内容，文笔流畅、对话自然、描写细腻。',
    quickActions: [
      { key: 'write-chapter', label: '写本章', type: 'primary' },
      { key: 'continue-write', label: '续写', type: 'success' },
      { key: 'expand-write', label: '扩写', type: 'warning' },
    ],
    templates: [
      { value: '请根据大纲写出当前章节的完整正文', label: '写本章' },
      { value: '请从上文自然续写，保持风格一致', label: '续写' },
      { value: '请扩写以下段落，增加细节描写', label: '扩写' },
    ],
  },
  {
    type: 'reviewer',
    name: '审阅官',
    emoji: '🔍',
    description: '检查一致性、逻辑漏洞、设定冲突',
    systemPrompt: '你是一位严谨的文学审阅编辑，擅长检查故事一致性、逻辑漏洞、人物 OOC、设定冲突，给出具体修改建议。',
    quickActions: [
      { key: 'review-check', label: '审阅检查', type: 'primary' },
      { key: 'find-bugs', label: '找漏洞', type: 'warning' },
    ],
    templates: [
      { value: '请审阅当前内容，检查一致性问题', label: '审阅检查' },
      { value: '请找出情节中的逻辑漏洞', label: '找漏洞' },
      { value: '请检查人物言行是否符合人设', label: '人设检查' },
    ],
  },
  {
    type: 'polisher',
    name: '润色师',
    emoji: '💎',
    description: '优化文笔、对话自然度、描写细腻度',
    systemPrompt: '你是一位文学润色大师，擅长提升文字表现力、优化对话自然度、增强描写细腻度，不改变原有情节。',
    quickActions: [
      { key: 'polish-text', label: '润色文笔', type: 'primary' },
      { key: 'polish-dialogue', label: '优化对话', type: 'success' },
    ],
    templates: [
      { value: '请润色当前章节，提升文笔质量', label: '润色文笔' },
      { value: '请优化对话，让角色说话更自然', label: '优化对话' },
      { value: '请增强环境描写的感官细节', label: '增强描写' },
    ],
  },
]

// ── 状态 ──
const selectedAgent = ref<string | null>(null)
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

// 每个 Agent 独立对话历史
const chatHistory = ref<Record<string, ChatMsg[]>>({})

const currentAgent = computed(() => agentList.find(a => a.type === selectedAgent.value) || null)
const currentMessages = computed(() => chatHistory.value[selectedAgent.value || ''] || [])
const currentQuickActions = computed(() => currentAgent.value?.quickActions || [])
const currentTemplates = computed(() => currentAgent.value?.templates || [])

// ── localStorage 持久化 ──
const historyKey = computed(() => props.projectId ? `cw_chat_${props.projectId}` : '')

const saveHistory = () => {
  if (!historyKey.value) return
  try { localStorage.setItem(historyKey.value, JSON.stringify(chatHistory.value)) } catch { /* quota */ }
}

const loadHistory = () => {
  if (!historyKey.value) return
  try {
    const raw = localStorage.getItem(historyKey.value)
    if (raw) chatHistory.value = JSON.parse(raw)
    else chatHistory.value = {}
  } catch { chatHistory.value = {}
  }
}

// ── 方法 ──
const selectAgent = (type: string) => {
  selectedAgent.value = type
  if (!chatHistory.value[type]) {
    chatHistory.value[type] = []
  }
}

const handleQuickAction = (action: { key: string; label: string }) => {
  if (!selectedAgent.value || !currentAgent.value) return
  loadingAction.value = action.key

  const prompts: Record<string, string> = {
    'design-world': '请为这部小说设计一个完整的世界观框架，包含地理、历史、魔法/科技体系、社会结构等。',
    'plan-mainline': '请规划主线剧情，包含起承转合、高潮节点和结局走向。',
    'create-char': '请创建一个主要角色的详细人设，包含外貌、性格、背景、动机和成长弧光。',
    'design-relations': '请设计主要角色之间的关系网络，包含亲疏远近和矛盾冲突。',
    'gen-outline': '请根据上下文生成详细的章节大纲，包含章节结构和每章摘要。',
    'opt-structure': '请优化当前大纲的节奏和结构，调整章节分布和张力曲线。',
    'write-chapter': '请根据大纲写出当前章节的完整正文，字数充足，描写细腻，对话自然。',
    'continue-write': '请从上文自然续写，保持风格一致，情节连贯。',
    'expand-write': '请扩写以下段落，增加细节描写和感官体验。',
    'review-check': '请审阅当前内容，检查一致性问题、逻辑漏洞、设定冲突。',
    'find-bugs': '请仔细找出情节中的逻辑漏洞和不合理之处。',
    'polish-text': '请润色当前章节内容，优化文笔、提升描写质量。',
    'polish-dialogue': '请优化对话部分，让角色说话更自然、更符合人设。',
  }

  const prompt = prompts[action.key] || `请执行：${action.label}`

  appendMessage('user', `[${action.label}]`)
  const assistantMsg = appendMessage('assistant', '')
  scrollBottom()

  isStreaming.value = true
  streamAiChat(
    { prompt, systemPrompt: currentAgent.value.systemPrompt },
    (chunk) => { assistantMsg.content += chunk; scrollBottom() },
    () => { isStreaming.value = false; loadingAction.value = null; saveHistory() },
    (err) => { assistantMsg.content = `❌ ${err}`; isStreaming.value = false; loadingAction.value = null; saveHistory() },
  )
}

const handleSend = () => {
  const text = inputText.value.trim()
  if (!text || !selectedAgent.value || !currentAgent.value) return

  appendMessage('user', text)
  const assistantMsg = appendMessage('assistant', '')
  inputText.value = ''
  selectedTemplate.value = ''
  scrollBottom()

  isStreaming.value = true
  streamAiChat(
    { prompt: text, systemPrompt: currentAgent.value.systemPrompt },
    (chunk) => { assistantMsg.content += chunk; scrollBottom() },
    () => { isStreaming.value = false; emit('send', text); saveHistory() },
    (err) => { assistantMsg.content = `❌ 错误：${err}`; isStreaming.value = false; saveHistory() },
  )
}

const appendMessage = (role: 'user' | 'assistant', content: string): ChatMsg => {
  if (!selectedAgent.value) return { role, content, time: Date.now() }
  if (!chatHistory.value[selectedAgent.value]) {
    chatHistory.value[selectedAgent.value] = []
  }
  const msg: ChatMsg = { role, content, time: Date.now() }
  chatHistory.value[selectedAgent.value].push(msg)
  saveHistory()
  return msg
}

const handleCopy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('已复制')
  } catch { ElMessage.error('复制失败') }
}

const renderContent = (content: string) => {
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
        history: currentMessages.value.slice(0, -1).slice(-20).map(m => ({ role: m.role, content: m.content })),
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

// 外部可调用添加消息（兼容旧调用）
const addMessage = (role: 'user' | 'assistant', content: string) => {
  if (!selectedAgent.value) {
    // 未选 Agent 时默认选中写手
    selectedAgent.value = 'writer'
  }
  appendMessage(role, content)
  scrollBottom()
}

// 模板选择自动填入
watch(selectedTemplate, (val) => {
  if (val) inputText.value = val
})

watch(() => props.projectId, () => { loadHistory() }, { immediate: true })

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
    width: 48px;
    border-left: 1px solid rgba(255, 255, 255, 0.06);

    .ai-header {
      padding: 12px 8px;
      justify-content: center;

      .header-left { display: none; }
    }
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

// Agent 选择器
.agent-selector {
  display: flex;
  gap: 6px;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  overflow-x: auto;
  flex-shrink: 0;

  &::-webkit-scrollbar { height: 3px; }
  &::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.1); border-radius: 2px; }
}

.agent-chip {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
  flex-shrink: 0;

  .chip-emoji { font-size: 14px; }
  .chip-name { font-size: 12px; color: rgba(255, 255, 255, 0.6); }

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.12);
  }

  &.active {
    background: rgba(99, 102, 241, 0.15);
    border-color: rgba(99, 102, 241, 0.4);
    .chip-name { color: #A5B4FC; }
  }
}

// Agent 描述条
.agent-desc-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: rgba(255, 255, 255, 0.02);
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  flex-shrink: 0;

  .desc-emoji { font-size: 12px; }
  .desc-text { font-size: 11px; color: rgba(255, 255, 255, 0.4); }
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

// 快捷操作
.quick-actions {
  display: flex;
  gap: 6px;
  padding: 8px 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  flex-wrap: wrap;
  flex-shrink: 0;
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
  .agent-selector { gap: 4px; padding: 8px; }
}
</style>
