<!--
  AI 助手面板 v2 — 任务式交互 + 智能上下文
  顶部：任务快捷按钮（固定）
  中部：对话区（多轮上下文）
  底部：输入区 + 自动上下文标记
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
      <!-- 任务快捷操作 — 固定在顶部 -->
      <div class="quick-bar">
        <button
          v-for="act in quickActions"
          :key="act.key"
          class="quick-btn"
          :class="{ active: loadingAction === act.key }"
          :disabled="!!loadingAction"
          @click="handleQuickAction(act)"
        >
          <span class="btn-icon">{{ act.icon }}</span>
          {{ act.label }}
        </button>
      </div>

      <!-- 自动上下文指示 -->
      <div class="context-bar" v-if="contextSummary">
        <span class="ctx-label">📋 已附带上下文：</span>
        <span class="ctx-text">{{ contextSummary }}</span>
      </div>

      <!-- 对话区 -->
      <div class="chat-area" ref="chatRef">
        <div v-if="messages.length === 0" class="chat-empty">
          <el-icon :size="28"><MagicStick /></el-icon>
          <p>点击上方按钮或输入指令</p>
        </div>

        <div v-for="(msg, i) in messages" :key="i" :class="['chat-msg', msg.role]">
          <div class="msg-avatar">
            <span v-if="msg.role === 'user'">你</span>
            <span v-else>✨</span>
          </div>
          <div class="msg-body">
            <div class="msg-content" v-text="msg.content" />
            <!-- AI 消息的操作按钮 — 直接落地 -->
            <div class="msg-actions" v-if="msg.role === 'assistant' && msg.content">
              <el-button link size="small" type="primary" @click="$emit('insert-content', msg.content)">
                📥 插入光标
              </el-button>
              <el-button link size="small" @click="$emit('replace-selection', msg.content)">
                🔄 替换选中
              </el-button>
              <el-button link size="small" @click="$emit('append-chapter', msg.content)">
                ➕ 追加到章末
              </el-button>
              <el-button link size="small" @click="$emit('new-chapter', msg.content)">
                📄 新建章节
              </el-button>
            </div>
          </div>
        </div>

        <!-- 流式输出中 -->
        <div v-if="streaming" class="chat-msg assistant">
          <div class="msg-avatar"><span>✨</span></div>
          <div class="msg-body">
            <div class="msg-content streaming">{{ streamText }}<span class="cursor">▊</span></div>
          </div>
        </div>
      </div>

      <!-- 输入区 -->
      <div class="chat-input">
        <el-input
          v-model="inputText"
          type="textarea"
          :rows="2"
          placeholder="输入指令，例如：把这段改得更紧张..."
          resize="none"
          @keydown.enter.exact.prevent="sendMessage"
        />
        <div class="input-row">
          <span class="char-count" v-if="inputText">{{ inputText.length }} 字</span>
          <el-button type="primary" size="small" :disabled="!inputText.trim() || streaming" @click="sendMessage">
            发送
          </el-button>
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue';
import { MagicStick, Expand, Fold } from '@element-plus/icons-vue';
import { chatStream } from '@/api/cloudweave';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  time?: number;
}

interface QuickAction {
  key: string;
  icon: string;
  label: string;
  prompt: string;
}

const props = defineProps<{
  collapsed?: boolean;
  context?: { title?: string; outline?: string; characters?: string[]; contentSnippet?: string };
  projectId?: string;
}>();

const emit = defineEmits<{
  'toggle-collapse': [];
  'insert-content': [content: string];
  'replace-selection': [content: string];
  'append-chapter': [content: string];
  'new-chapter': [content: string];
}>();

// ── 快捷操作（任务式，固定不变） ──
const quickActions: QuickAction[] = [
  { key: 'draft',    icon: '✍️', label: '写新章节',   prompt: '请根据大纲写一个完整章节，包含对话和描写，2000-3000字。' },
  { key: 'polish',   icon: '✨', label: '润色文笔',   prompt: '请润色以下内容，提升文笔质量，保持原意不变：' },
  { key: 'expand',   icon: '📝', label: '扩写内容',   prompt: '请扩写以下内容，增加细节描写和对话，篇幅翻倍：' },
  { key: 'continue', icon: '▶️',  label: '续写下文',   prompt: '请从当前位置继续写后续内容，保持风格一致：' },
  { key: 'outline',  icon: '🗂️', label: '生成大纲',   prompt: '请为这个故事生成一个10章的详细大纲：' },
  { key: 'character',icon: '👤', label: '设计角色',   prompt: '请设计一个有趣的角色，包含性格、动机、外貌、口头禅：' },
];

// ── 状态 ──
const inputText = ref('');
const messages = ref<Message[]>([]);
const streaming = ref(false);
const streamText = ref('');
const loadingAction = ref<string | null>(null);
const chatRef = ref<HTMLElement | null>(null);

// ── 智能上下文 ──
const contextSummary = computed(() => {
  const parts: string[] = [];
  if (props.context?.title) parts.push('章节：' + props.context.title);
  if (props.context?.outline) parts.push('大纲摘要已附加');
  if (props.context?.characters?.length) parts.push(props.context.characters.length + '个角色信息');
  if (props.context?.contentSnippet) parts.push('当前内容已附加');
  return parts.join(' · ') || null;
});

function buildContextPrompt(userText: string): string {
  let ctx = '';
  if (props.context?.title) ctx += '【当前章节】' + props.context.title + '
';
  if (props.context?.outline) ctx += '【大纲摘要】' + props.context.outline + '
';
  if (props.context?.characters?.length) {
    ctx += '【涉及角色】' + props.context.characters.join('、') + '
';
  }
  if (props.context?.contentSnippet) {
    ctx += '【当前内容】
' + props.context.contentSnippet + '
';
  }
  if (ctx) ctx += '
---
用户指令：' + userText;
  else ctx = userText;
  return ctx;
}

// ── 快捷操作 ──
async function handleQuickAction(action: QuickAction) {
  loadingAction.value = action.key;
  const fullPrompt = buildContextPrompt(action.prompt);
  await doChat(fullPrompt);
  loadingAction.value = null;
}

// ── 发送消息 ──
async function sendMessage() {
  const text = inputText.value.trim();
  if (!text || streaming.value) return;
  inputText.value = '';

  messages.value.push({ role: 'user', content: text, time: Date.now() });
  const fullPrompt = buildContextPrompt(text);
  await doChat(fullPrompt);
}

// ── 核心：流式对话 ──
async function doChat(fullPrompt: string) {
  streaming.value = true;
  streamText.value = '';

  // 最近3轮对话历史
  const history = messages.value.slice(-6).map(m => ({ role: m.role, content: m.content }));

  try {
    const stream = chatStream(props.projectId || '', {
      prompt: fullPrompt,
      history,
      model: 'deepseek-v4',
      maxTokens: 2000,
    });

    for await (const chunk of stream) {
      if (chunk === '[DONE]') break;
      streamText.value += chunk;
    }

    if (streamText.value) {
      messages.value.push({ role: 'assistant', content: streamText.value, time: Date.now() });
    }
  } catch (e: any) {
    messages.value.push({ role: 'assistant', content: '❌ 请求失败：' + (e?.message || '未知错误'), time: Date.now() });
  } finally {
    streaming.value = false;
    streamText.value = '';

    // 滚动到底部
    await nextTick();
    if (chatRef.value) {
      chatRef.value.scrollTop = chatRef.value.scrollHeight;
    }
  }
}
</script>

<style scoped>
.ai-panel {
  display: flex; flex-direction: column;
  width: 340px; height: 100%;
  background: #0d1117; border-left: 1px solid #1f2937;
  transition: width .2s;
  &.collapsed { width: 0; overflow: hidden; }
}

.ai-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 12px; border-bottom: 1px solid #1f2937;
  .header-left { display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; color: #e5e7eb; }
  flex-shrink: 0;
}

.ai-body {
  display: flex; flex-direction: column; flex: 1; min-height: 0;
}

/* 快捷操作 — 固定顶部 */
.quick-bar {
  display: flex; flex-wrap: wrap; gap: 4px;
  padding: 8px; border-bottom: 1px solid #1f2937;
  flex-shrink: 0;
}
.quick-btn {
  display: inline-flex; align-items: center; gap: 3px;
  padding: 4px 10px; border-radius: 14px; border: 1px solid #374151;
  background: transparent; color: #9ca3af; font-size: 12px;
  cursor: pointer; transition: all .15s; white-space: nowrap;
  .btn-icon { font-size: 13px; }
  &:hover { background: #1f2937; color: #e5e7eb; border-color: #6366f1; }
  &.active { background: rgba(99,102,241,.15); border-color: #6366f1; color: #a5b4fc; }
  &:disabled { opacity: .6; cursor: not-allowed; }
}

/* 上下文指示 */
.context-bar {
  padding: 4px 12px; font-size: 11px; color: #6b7280;
  background: #111827; border-bottom: 1px solid #1f2937; flex-shrink: 0;
  .ctx-label { color: #6366f1; }
}

/* 对话区 */
.chat-area {
  flex: 1; overflow-y: auto; padding: 10px;
}
.chat-empty {
  text-align: center; padding: 40px 16px; color: #374151;
  p { margin-top: 8px; font-size: 13px; }
}

.chat-msg {
  display: flex; gap: 8px; margin-bottom: 14px;
  &.user { flex-direction: row-reverse;
    .msg-content { background: rgba(99,102,241,.15); color: #a5b4fc; }
  }
  &.assistant {
    .msg-content { background: rgba(255,255,255,.04); color: #d1d5db; }
  }
}
.msg-avatar {
  width: 26px; height: 26px; border-radius: 8px;
  display: flex; align-items: center; justify-content: center;
  font-size: 11px; font-weight: 600; flex-shrink: 0;
  background: rgba(255,255,255,.06); color: #6b7280;
}
.msg-body { min-width: 0; }
.msg-content {
  padding: 8px 12px; border-radius: 10px; font-size: 13px;
  line-height: 1.65; white-space: pre-wrap; word-break: break-word;
  &.streaming { color: #6366f1; }
}

.cursor { animation: blink .8s infinite; color: #6366f1; }
@keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }

.msg-actions {
  display: flex; gap: 2px; margin-top: 6px; flex-wrap: wrap;
}

/* 输入区 */
.chat-input {
  padding: 8px 10px 10px; border-top: 1px solid #1f2937; flex-shrink: 0;
}
.chat-input :deep(.el-textarea__inner) {
  background: rgba(255,255,255,.03); border: 1px solid #1f2937;
  border-radius: 10px; color: #e5e7eb; font-size: 13px;
  padding: 8px 10px; resize: none;
  &:focus { border-color: rgba(99,102,241,.4); }
}
.input-row {
  display: flex; justify-content: space-between; align-items: center;
  margin-top: 6px;
}
.char-count { font-size: 11px; color: #4b5563; }

@media (max-width: 767px) {
  .ai-panel { width: 100%; max-height: 50vh; border-left: none; border-top: 1px solid #1f2937; }
  .collapsed { max-height: 0; width: 100%; }
}
</style>
