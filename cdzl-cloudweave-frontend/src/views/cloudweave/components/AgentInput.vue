<!--
  Agent 输入区（底部）
  一排 Agent 按钮 + 输入框 + 发送
-->
<template>
  <div class="agent-input">
    <!-- Agent 按钮栏 -->
    <div class="agent-bar">
      <button
        v-for="agent in agents"
        :key="agent.key"
        :class="['agent-btn', { active: selected === agent.key }]"
        @click="selectAgent(agent.key)"
      >
        <span class="agent-icon">{{ agent.icon }}</span>
        <span class="agent-label">{{ agent.label }}</span>
      </button>
    </div>

    <!-- 输入区 -->
    <div class="input-row">
      <input
        v-model="inputText"
        class="agent-text-input"
        :placeholder="selectedAgent ? `${selectedAgent.label}指令...` : '请先选择 Agent'"
        :disabled="!selected"
        @keydown.enter.exact.prevent="handleSend"
      />
      <button
        class="send-btn"
        :disabled="!selected || !inputText.trim() || sending"
        @click="handleSend"
      >
        <span v-if="sending" class="send-loading"></span>
        <span v-else>发送</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'

interface AgentDef {
  key: string
  icon: string
  label: string
}

const agents: AgentDef[] = [
  { key: 'concept', icon: '💡', label: '构思' },
  { key: 'character', icon: '👤', label: '角色' },
  { key: 'writer', icon: '✍️', label: '写手' },
  { key: 'reviewer', icon: '🔍', label: '审阅' },
  { key: 'polisher', icon: '✨', label: '润色' },
  { key: 'auto', icon: '🤖', label: '自动' },
]

const props = defineProps<{
  modelValue?: string  // 当前选中的 agent
  sending?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'send': [data: { agent: string; input: string }]
}>()

const selected = ref(props.modelValue || '')
const inputText = ref('')

const selectedAgent = computed(() => agents.find(a => a.key === selected.value))

function selectAgent(key: string) {
  selected.value = key
  emit('update:modelValue', key)
}

function handleSend() {
  if (!selected.value || !inputText.value.trim()) return
  emit('send', { agent: selected.value, input: inputText.value.trim() })
  inputText.value = ''
}
</script>

<style lang="scss" scoped>
.agent-input {
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(10, 10, 26, 0.5);
  flex-shrink: 0;
}

.agent-bar {
  display: flex;
  gap: 4px;
  padding: 8px 12px;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;

  &::-webkit-scrollbar { height: 2px; }
  &::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.1); border-radius: 1px; }
}

.agent-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: transparent;
  color: rgba(255, 255, 255, 0.5);
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s;

  .agent-icon { font-size: 13px; }

  &:hover {
    background: rgba(99, 102, 241, 0.08);
    border-color: rgba(99, 102, 241, 0.2);
    color: rgba(255, 255, 255, 0.8);
  }

  &.active {
    background: rgba(99, 102, 241, 0.15);
    border-color: rgba(99, 102, 241, 0.4);
    color: #A5B4FC;
  }
}

.input-row {
  display: flex;
  gap: 8px;
  padding: 0 12px 10px;
}

.agent-text-input {
  flex: 1;
  height: 36px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.03);
  color: rgba(255, 255, 255, 0.85);
  font-size: 13px;
  padding: 0 12px;
  outline: none;
  transition: border-color 0.2s;

  &::placeholder { color: rgba(255, 255, 255, 0.2); }
  &:focus { border-color: rgba(99, 102, 241, 0.4); }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
}

.send-btn {
  height: 36px;
  padding: 0 18px;
  border-radius: 10px;
  border: none;
  background: linear-gradient(135deg, #6366F1 0%, #818CF8 100%);
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;

  &:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 4px 16px rgba(99, 102, 241, 0.3);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

.send-loading {
  display: inline-block;
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
