<script setup lang="ts">
/**
 * PlotPilot 工作区 — 中央编辑器面板
 * 原版 WorkArea.vue 的精简复刻（编辑器核心功能）
 */
import { ref, watch, onMounted, onUnmounted } from 'vue'
import {
  NButton, NIcon, NInput, NSpace, NTag, NSpin, NPopover,
  useMessage
} from 'naive-ui'
import {
  SaveOutline, EyeOutline, FlashOutline, CodeWorkingOutline,
  BulbOutline, CheckmarkOutline
} from '@vicons/ionicons5'
import { chapterApi, type Chapter, type ChapterUpdate } from '@/api/plot-chapter'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

const props = defineProps<{
  novelId: string
  chapter: Chapter | null
}>()

const emit = defineEmits<{
  (e: 'refresh'): void
}>()

const message = useMessage()

const content = ref('')
const showPreview = ref(false)
const saving = ref(false)
const lastSaved = ref<string>('')
const autoSaveTimer = ref<ReturnType<typeof setInterval> | null>(null)

// 监听章节切换
watch(() => props.chapter, (ch) => {
  if (ch) {
    content.value = ch.content || ''
    lastSaved.value = ''
  }
}, { immediate: true })

// 渲染 Markdown 预览
const renderedHtml = ref('')
watch([content, showPreview], () => {
  if (showPreview.value) {
    const raw = marked.parse(content.value || '', { breaks: true }) as string
    renderedHtml.value = DOMPurify.sanitize(raw)
  }
})

// 保存
const save = async () => {
  if (!props.chapter) return
  saving.value = true
  try {
    await chapterApi.update(props.novelId, props.chapter.id, { content: content.value })
    lastSaved.value = new Date().toLocaleTimeString()
    message.success('已保存')
  } catch {
    message.error('保存失败')
  } finally {
    saving.value = false
  }
}

// Ctrl+S 快捷键
const handleKeydown = (e: KeyboardEvent) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault()
    save()
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
  autoSaveTimer.value = setInterval(() => {
    if (content.value && props.chapter) {
      save()
    }
  }, 60000)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
  if (autoSaveTimer.value) clearInterval(autoSaveTimer.value)
})
</script>

<template>
  <div class="work-area">
    <!-- 编辑器头部 -->
    <div class="editor-header" v-if="chapter">
      <div class="header-left">
        <span class="chapter-badge">第 {{ chapter.chapterNumber }} 章</span>
        <span class="chapter-name">{{ chapter.title || '未命名' }}</span>
        <NTag v-if="chapter.status" size="tiny" :bordered="false" type="info">
          {{ chapter.status }}
        </NTag>
      </div>
      <div class="header-right">
        <span v-if="lastSaved" class="save-time">已存 {{ lastSaved }}</span>
        <NButton quaternary size="small" @click="showPreview = !showPreview">
          <template #icon><NIcon :size="16"><EyeOutline v-if="!showPreview" /><CodeWorkingOutline v-else /></NIcon></template>
          {{ showPreview ? '编辑' : '预览' }}
        </NButton>
        <NButton quaternary size="small" @click="save" :loading="saving">
          <template #icon><NIcon :size="16"><SaveOutline /></NIcon></template>
          保存
        </NButton>
      </div>
    </div>

    <!-- 编辑/预览区 -->
    <div class="editor-body" v-if="chapter">
      <!-- 编辑模式 -->
      <textarea
        v-if="!showPreview"
        v-model="content"
        class="editor-textarea"
        placeholder="在此书写你的故事...（Ctrl+S 保存）"
        spellcheck="false"
      />

      <!-- 预览模式 -->
      <div
        v-else
        class="preview-pane"
        v-html="renderedHtml"
      />
    </div>

    <!-- 空状态 -->
    <div v-else class="editor-empty">
      <NIcon size="40" color="rgba(255,255,255,0.1)">
        <BulbOutline />
      </NIcon>
      <span>选择左侧章节开始写作</span>
      <NButton size="small" quaternary @click="emit('refresh')">
        创建新章节
      </NButton>
    </div>
  </div>
</template>

<style scoped>
.work-area {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: transparent;
}

.editor-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  flex-shrink: 0;
}
.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.chapter-badge {
  font-size: 11px;
  font-weight: 600;
  color: #06b6d4;
  background: rgba(6, 182, 212, 0.1);
  padding: 2px 8px;
  border-radius: 4px;
  white-space: nowrap;
}
.chapter-name {
  font-size: 14px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.75);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.save-time {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.2);
}

/* 编辑器 */
.editor-body {
  flex: 1;
  overflow: hidden;
}
.editor-textarea {
  width: 100%;
  height: 100%;
  padding: 24px 32px;
  background: transparent;
  border: none;
  color: rgba(255, 255, 255, 0.8);
  font-size: 15px;
  line-height: 2;
  font-family: 'Georgia', 'Noto Serif CJK SC', serif;
  resize: none;
  outline: none;
}
.editor-textarea::placeholder {
  color: rgba(255, 255, 255, 0.12);
}

/* 预览区 */
.preview-pane {
  height: 100%;
  overflow-y: auto;
  padding: 24px 32px;
  color: rgba(255, 255, 255, 0.8);
  font-size: 15px;
  line-height: 2;
  font-family: 'Georgia', 'Noto Serif CJK SC', serif;
}
.preview-pane :deep(h1),
.preview-pane :deep(h2),
.preview-pane :deep(h3) {
  color: #fff;
  margin: 1.5em 0 0.5em;
}
.preview-pane :deep(p) {
  margin: 0 0 1em;
}
.preview-pane :deep(blockquote) {
  border-left: 2px solid #06b6d4;
  padding-left: 16px;
  color: rgba(255,255,255,0.5);
  margin: 1em 0;
}
.preview-pane :deep(code) {
  background: rgba(255,255,255,0.06);
  padding: 2px 6px;
  border-radius: 3px;
  font-size: 13px;
}

/* 空状态 */
.editor-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: rgba(255, 255, 255, 0.25);
  font-size: 14px;
}

/* 响应式字体 */
@media (max-width: 768px) {
  .editor-textarea,
  .preview-pane {
    padding: 16px;
    font-size: 14px;
  }
}
</style>
