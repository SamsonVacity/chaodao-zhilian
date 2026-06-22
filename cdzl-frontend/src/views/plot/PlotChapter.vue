<script setup lang="ts">
/**
 * PlotPilot 章节独立编辑器
 * 原版 Chapter.vue 的 1:1 复刻
 */
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NIcon, NTag, NSpace, NSpin, useMessage } from 'naive-ui'
import {
  ArrowBackOutline, SaveOutline, EyeOutline,
  ChevronBackOutline, ChevronForwardOutline
} from '@vicons/ionicons5'
import { chapterApi, type Chapter } from '@/api/plot-chapter'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

const route = useRoute()
const router = useRouter()
const message = useMessage()

const novelId = computed(() => route.params.novelId as string)
const chapterId = computed(() => route.params.chapterId as string)

const chapter = ref<Chapter | null>(null)
const content = ref('')
const showPreview = ref(false)
const saving = ref(false)
const lastSaved = ref('')
const loading = ref(true)

// 加载章节
const fetchChapter = async () => {
  loading.value = true
  try {
    chapter.value = await chapterApi.get(novelId.value, chapterId.value)
    content.value = chapter.value.content || ''
  } catch {
    message.error('加载章节失败')
  } finally {
    loading.value = false
  }
}

// 保存
const save = async () => {
  if (!chapter.value) return
  saving.value = true
  try {
    await chapterApi.update(novelId.value, chapter.value.id, { content: content.value })
    lastSaved.value = new Date().toLocaleTimeString()
    message.success('已保存')
  } catch {
    message.error('保存失败')
  } finally {
    saving.value = false
  }
}

// Markdown 预览
const renderedHtml = computed(() => {
  if (!showPreview.value || !content.value) return ''
  return DOMPurify.sanitize(marked.parse(content.value, { breaks: true }) as string)
})

// Ctrl+S
const handleKeydown = (e: KeyboardEvent) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault()
    save()
  }
}

// 导航
const goBack = () => router.push(`/plot/book/${novelId.value}/workbench`)
const goPrev = () => {
  if (chapter.value && chapter.value.chapterNumber > 1) {
    router.push(`/plot/book/${novelId.value}/chapter/${Number(chapterId.value) - 1}`)
  }
}

onMounted(() => {
  fetchChapter()
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})

watch(chapterId, fetchChapter)
</script>

<template>
  <div class="plot-chapter">
    <!-- 顶部 header -->
    <header class="chapter-header">
      <div class="header-left">
        <NButton quaternary size="small" @click="goBack">
          <template #icon><NIcon><ArrowBackOutline /></NIcon></template>
          返回工作台
        </NButton>

        <div class="chapter-info" v-if="chapter">
          <span class="chapter-num">第 {{ chapter.chapterNumber }} 章</span>
          <span class="chapter-title">{{ chapter.title || '未命名' }}</span>
          <NTag v-if="chapter.status" size="tiny" :bordered="false">
            {{ chapter.status }}
          </NTag>
        </div>
      </div>

      <div class="header-right">
        <span v-if="lastSaved" class="save-hint">已保存 {{ lastSaved }}</span>
        <NButton quaternary size="small" @click="showPreview = !showPreview">
          <template #icon><NIcon :size="16"><EyeOutline /></NIcon></template>
          {{ showPreview ? '编辑' : '预览' }}
        </NButton>
        <NButton quaternary size="small" @click="save" :loading="saving">
          <template #icon><NIcon :size="16"><SaveOutline /></NIcon></template>
          保存
        </NButton>
      </div>
    </header>

    <!-- 编辑区 -->
    <div class="chapter-body">
      <NSpin :show="loading" class="full-spin">
        <!-- 编辑模式 -->
        <textarea
          v-if="!showPreview"
          v-model="content"
          class="editor-area"
          placeholder="用心书写你的故事...（Ctrl+S 保存）"
          spellcheck="false"
        />

        <!-- 预览模式 -->
        <div
          v-else
          class="preview-area"
          v-html="renderedHtml"
        />
      </NSpin>
    </div>

    <!-- 底部导航 -->
    <footer class="chapter-footer">
      <NButton
        quaternary size="small"
        @click="goPrev"
        :disabled="!chapter || chapter.chapterNumber <= 1"
      >
        <template #icon><NIcon><ChevronBackOutline /></NIcon></template>
        上一章
      </NButton>

      <span class="word-count" v-if="chapter">
        {{ content.length.toLocaleString() }} 字符
      </span>

      <NButton quaternary size="small">
        下一章
        <template #icon><NIcon><ChevronForwardOutline /></NIcon></template>
      </NButton>
    </footer>
  </div>
</template>

<style scoped>
.plot-chapter {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #0a0a1a;
}

/* Header */
.chapter-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 48px;
  padding: 0 16px;
  border-bottom: 1px solid rgba(255,255,255,0.05);
  background: rgba(10, 10, 26, 0.8);
  backdrop-filter: blur(12px);
  flex-shrink: 0;
}
.header-left {
  display: flex;
  align-items: center;
  gap: 16px;
}
.chapter-info {
  display: flex;
  align-items: center;
  gap: 8px;
}
.chapter-num {
  font-size: 12px;
  color: #06b6d4;
  font-weight: 600;
}
.chapter-title {
  font-size: 14px;
  color: rgba(255,255,255,0.75);
}
.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.save-hint {
  font-size: 11px;
  color: rgba(255,255,255,0.2);
}

/* Body */
.chapter-body {
  flex: 1;
  overflow: hidden;
}
.full-spin {
  height: 100%;
}

.editor-area {
  width: 100%;
  height: 100%;
  padding: 32px 48px;
  background: transparent;
  border: none;
  outline: none;
  color: rgba(255,255,255,0.82);
  font-size: 16px;
  line-height: 2;
  font-family: 'Georgia', 'Noto Serif CJK SC', serif;
  resize: none;
}
.editor-area::placeholder {
  color: rgba(255,255,255,0.1);
}

.preview-area {
  height: 100%;
  overflow-y: auto;
  padding: 32px 48px;
  color: rgba(255,255,255,0.82);
  font-size: 16px;
  line-height: 2;
  font-family: 'Georgia', 'Noto Serif CJK SC', serif;
}
.preview-area :deep(h1),
.preview-area :deep(h2),
.preview-area :deep(h3) {
  color: #fff;
}
.preview-area :deep(blockquote) {
  border-left: 2px solid #06b6d4;
  padding-left: 16px;
  color: rgba(255,255,255,0.45);
}

/* Footer */
.chapter-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 44px;
  padding: 0 16px;
  border-top: 1px solid rgba(255,255,255,0.05);
  flex-shrink: 0;
}
.word-count {
  font-size: 12px;
  color: rgba(255,255,255,0.2);
  font-variant-numeric: tabular-nums;
}
</style>
