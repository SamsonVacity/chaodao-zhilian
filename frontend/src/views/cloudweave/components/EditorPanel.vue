<!--
  编辑器面板
  功能：富文本编辑区 + 工具栏 + 自动保存 + 字数统计
-->
<template>
  <main class="editor-panel">
    <!-- 顶部：章节标题 + 保存状态 -->
    <div class="editor-header">
      <div class="header-left">
        <h2 class="chapter-title" v-if="node">{{ node.title }}</h2>
        <span v-else class="no-chapter">选择大纲章节开始写作</span>
      </div>
      <div class="header-right">
        <span class="save-status" :class="saveState">
          <el-icon v-if="saveState === 'saving'"><Loading /></el-icon>
          <el-icon v-else-if="saveState === 'saved'"><CircleCheck /></el-icon>
          <el-icon v-else-if="saveState === 'error'"><CircleClose /></el-icon>
          {{ saveLabel }}
        </span>
        <el-button size="small" @click="handleSave" :loading="saveState === 'saving'">
          <el-icon><Upload /></el-icon> 保存
        </el-button>
      </div>
    </div>

    <!-- 工具栏 -->
    <div class="editor-toolbar" v-if="node">
      <div class="toolbar-group">
        <button
          v-for="btn in formatButtons"
          :key="btn.name"
          :class="['toolbar-btn', { active: btn.isActive?.() }]"
          :title="btn.title"
          @click="btn.action"
        >
          <el-icon><component :is="btn.icon" /></el-icon>
        </button>
      </div>
      <el-divider direction="vertical" />
      <div class="toolbar-group">
        <el-select v-model="currentHeading" size="small" class="heading-select" placeholder="正文">
          <el-option label="正文" value="p" />
          <el-option label="标题 1" value="h1" />
          <el-option label="标题 2" value="h2" />
          <el-option label="标题 3" value="h3" />
        </el-select>
      </div>
      <el-divider direction="vertical" />
      <div class="toolbar-group">
        <button class="toolbar-btn" title="撤销" @click="handleUndo">
          <el-icon><RefreshLeft /></el-icon>
        </button>
        <button class="toolbar-btn" title="重做" @click="handleRedo">
          <el-icon><RefreshRight /></el-icon>
        </button>
      </div>
    </div>

    <!-- 编辑区 -->
    <div class="editor-body" v-if="node">
      <div
        ref="editorRef"
        class="editor-content"
        contenteditable="true"
        @input="handleInput"
        @keydown="handleKeydown"
        @paste="handlePaste"
        v-html="content"
      />
    </div>

    <!-- 空状态 -->
    <div class="editor-placeholder" v-else>
      <el-icon :size="64"><EditPen /></el-icon>
      <p>选择左侧大纲章节开始写作</p>
      <p class="hint">或点击大纲树中的"新增章节"创建新章节</p>
    </div>

    <!-- 底部：字数统计 -->
    <div class="editor-footer" v-if="node">
      <div class="footer-left">
        <span class="word-count">{{ wordCount.toLocaleString() }} 字</span>
        <span class="char-count">| {{ charCount }} 字符</span>
      </div>
      <div class="footer-right">
        <span class="node-status" v-if="node.status">
          <el-tag size="small" :type="tagType(node.status)">{{ tagLabel(node.status) }}</el-tag>
        </span>
      </div>
    </div>
  </main>
  <InlineAiMenu
      :visible="aiMenuVisible"
      :pos="aiMenuPos"
      :loading="aiLoading"
      @action="handleAiAction"
    />
  </template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import InlineAiMenu from '@/components/InlineAiMenu.vue';
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import {
  EditPen, Upload, Loading, CircleCheck, CircleClose,
  RefreshLeft, RefreshRight,
  List as ListIcon, Document,
} from '@element-plus/icons-vue'
import type { OutlineNode } from '@/api/cloudweave'

interface Props {
  node: OutlineNode | null
  content?: string
}

const props = withDefaults(defineProps<Props>(), {
  content: '',
})

const aiMenuVisible = ref(false);
const aiMenuPos = ref({ x: 0, y: 0 });
const aiLoading = ref(false);
const selectedText = ref('');

function handleTextSelection() {
  const sel = window.getSelection();
  const text = sel?.toString().trim();
  if (text && text.length > 0) {
    selectedText.value = text;
    const range = sel?.getRangeAt(0);
    const rect = range?.getBoundingClientRect();
    if (rect) {
      aiMenuPos.value = { x: rect.left + rect.width / 2 - 80, y: rect.bottom + 8 };
      aiMenuVisible.value = true;
    }
  } else {
    aiMenuVisible.value = false;
  }
}

function handleAiAction(type: string) {
  aiLoading.value = true;
  emit('ai-action', { type, text: selectedText.value });
  aiMenuVisible.value = false;
}

function clearAiLoading() { aiLoading.value = false; }

onMounted(() => document.addEventListener('mouseup', handleTextSelection));
onUnmounted(() => document.removeEventListener('mouseup', handleTextSelection));

const emit = defineEmits<{
  'update:content': [content: string]
  'save': [content: string]
  'ai-action': [data: { type: string; text: string }]
}>()

const editorRef = ref<HTMLElement | null>(null)
const currentHeading = ref('p')
const saveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const wordCount = ref(0)
const charCount = ref(0)
const localContent = ref('')
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null

const saveLabel = computed(() => {
  const map: Record<string, string> = { idle: '', saving: '保存中...', saved: '已保存', error: '保存失败' }
  return map[saveState.value] || ''
})

// 格式化按钮
const formatButtons = computed(() => [
  { name: 'bold', title: '粗体 (Ctrl+B)', icon: EditPen, action: () => execFormat('bold'), isActive: () => document.queryCommandState('bold') },
  { name: 'italic', title: '斜体 (Ctrl+I)', icon: EditPen, action: () => execFormat('italic'), isActive: () => document.queryCommandState('italic') },
  { name: 'underline', title: '下划线 (Ctrl+U)', icon: EditPen, action: () => execFormat('underline'), isActive: () => document.queryCommandState('underline') },
  { name: 'insertUnorderedList', title: '无序列表', icon: ListIcon, action: () => execFormat('insertUnorderedList'), isActive: () => document.queryCommandState('insertUnorderedList') },
])

const execFormat = (cmd: string) => {
  document.execCommand(cmd, false)
  editorRef.value?.focus()
}

const handleUndo = () => document.execCommand('undo')
const handleRedo = () => document.execCommand('redo')

const handleInput = () => {
  if (!editorRef.value) return
  const text = editorRef.value.innerText || ''
  localContent.value = editorRef.value.innerHTML || ''
  wordCount.value = text.replace(/\s/g, '').length
  charCount.value = text.length
  emit('update:content', localContent.value)
  scheduleAutoSave()
}

const handleKeydown = (e: KeyboardEvent) => {
  // Ctrl+S 手动保存
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault()
    handleSave()
  }
  // Tab 插入缩进
  if (e.key === 'Tab') {
    e.preventDefault()
    document.execCommand('insertText', false, '    ')
  }
}

const handlePaste = (e: ClipboardEvent) => {
  // 粘贴纯文本
  e.preventDefault()
  const text = e.clipboardData?.getData('text/plain') || ''
  document.execCommand('insertText', false, text)
}

const scheduleAutoSave = () => {
  if (autoSaveTimer) clearTimeout(autoSaveTimer)
  autoSaveTimer = setTimeout(() => {
    if (localContent.value !== props.content) {
      handleSave()
    }
  }, 3000)
}

const handleSave = async () => {
  saveState.value = 'saving'
  try {
    emit('save', localContent.value)
    // 模拟保存完成（实际由父组件控制）
    await new Promise(r => setTimeout(r, 300))
    saveState.value = 'saved'
    setTimeout(() => { if (saveState.value === 'saved') saveState.value = 'idle' }, 2000)
  } catch {
    saveState.value = 'error'
  }
}

const tagType = (s?: string) => {
  const map: Record<string, string> = { draft: 'info', outline: 'warning', writing: '', review: 'warning', done: 'success' }
  return (map[s || 'draft'] || 'info') as any
}

const tagLabel = (s?: string) => {
  const map: Record<string, string> = { draft: '草稿', outline: '大纲', writing: '写作中', review: '审阅', done: '完成' }
  return map[s || 'draft'] || '草稿'
}

// 当 node 或 content 变化时同步编辑器
watch(() => [props.node?.id, props.content], () => {
  localContent.value = props.content || ''
  nextTick(() => {
    if (editorRef.value) {
      editorRef.value.innerHTML = localContent.value
      const text = editorRef.value.innerText || ''
      wordCount.value = text.replace(/\s/g, '').length
      charCount.value = text.length
    }
  })
}, { immediate: true })

onUnmounted(() => {
  if (autoSaveTimer) clearTimeout(autoSaveTimer)
})
</script>

<style lang="scss" scoped>
.editor-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: rgba(10, 10, 26, 0.3);
}

.editor-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 24px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
}

.chapter-title {
  font-size: 18px;
  font-weight: 600;
  color: #fff;
  margin: 0;
}

.no-chapter {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.35);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.save-status {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  display: flex;
  align-items: center;
  gap: 4px;
  transition: color 0.2s;
  &.saving { color: #F59E0B; }
  &.saved { color: #10B981; }
  &.error { color: #EF4444; }
}

// 工具栏
.editor-toolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
  flex-wrap: wrap;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 2px;
}

.toolbar-btn {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.55);
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s;
  font-size: 16px;

  &:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }
  &.active { background: rgba(99, 102, 241, 0.2); color: #A5B4FC; }
}

.heading-select {
  width: 100px;
}

// 编辑区
.editor-body {
  flex: 1;
  overflow-y: auto;
  padding: 32px 48px;
}

.editor-content {
  min-height: 400px;
  outline: none;
  color: rgba(255, 255, 255, 0.82);
  font-size: 16px;
  line-height: 1.9;
  letter-spacing: 0.3px;
  caret-color: #A5B4FC;

  &:empty::before {
    content: '开始写作...';
    color: rgba(255, 255, 255, 0.2);
    pointer-events: none;
  }

  :deep(p) { margin-bottom: 0.8em; }
  :deep(h1) { font-size: 1.6em; font-weight: 700; color: #fff; margin: 1em 0 0.5em; }
  :deep(h2) { font-size: 1.3em; font-weight: 600; color: #fff; margin: 0.8em 0 0.4em; }
  :deep(h3) { font-size: 1.1em; font-weight: 600; color: rgba(255, 255, 255, 0.9); margin: 0.6em 0 0.3em; }
  :deep(ul), :deep(ol) { padding-left: 2em; margin-bottom: 0.8em; }
  :deep(li) { margin-bottom: 0.3em; }
  :deep(strong) { color: #fff; }
  :deep(em) { color: rgba(255, 255, 255, 0.9); }
}

// 空状态
.editor-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.2);
  gap: 12px;

  p { font-size: 16px; margin: 0; }
  .hint { font-size: 13px; color: rgba(255, 255, 255, 0.15); }
}

// 底部统计
.editor-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 24px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
}

.word-count {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  font-variant-numeric: tabular-nums;
}

.char-count {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.25);
  margin-left: 4px;
}

// 移动端
@media (max-width: 767px) {
  .editor-header { padding: 8px 16px; }
  .chapter-title { font-size: 16px; }
  .editor-toolbar { padding: 4px 8px; }
  .editor-body { padding: 20px 16px; }
  .editor-content { font-size: 15px; }
  .editor-footer { padding: 6px 16px; }
}
</style>
