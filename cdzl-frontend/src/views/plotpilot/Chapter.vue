<template>
  <div class="chapter-page" v-loading="pageLoading">
    <header class="chapter-header">
      <div class="header-left">
        <el-button text @click="goWorkbench">
          <el-icon><ArrowLeft /></el-icon> 工作台
        </el-button>
        <el-divider direction="vertical" />
        <h2 class="chapter-heading">第 {{ chapterId }} 章</h2>
        <el-tag :type="saveStatusTag" size="small" round>{{ saveStatusText }}</el-tag>
      </div>
      <div class="header-right">
        <el-button-group>
          <el-button size="small" @click="prevChapter" :disabled="!canPrev">上一章</el-button>
          <el-button size="small" @click="nextChapter" :disabled="!canNext">下一章</el-button>
        </el-button-group>
        <el-button size="small" @click="goCastGraph">人物关系</el-button>
        <el-button size="small" @click="copyContent">复制全文</el-button>
        <el-button type="primary" size="small" @click="saveContent" :loading="saving" :disabled="!contentDirty">
          保存
        </el-button>
      </div>
    </header>

    <div class="chapter-body">
      <div class="editor-area">
        <el-input
          v-model="content"
          type="textarea"
          class="content-editor"
          placeholder="开始写作..."
          :autosize="{ minRows: 20 }"
          @input="onInput"
          @keydown.ctrl.s.prevent="saveContent()"
        />
        <div class="editor-footer">
          <span class="stats">{{ wordCount }} 字 · {{ lineCount }} 行 · {{ paragraphCount }} 段</span>
          <span class="save-time" v-if="lastSaveTime">上次保存 {{ lastSaveTime }}</span>
          <el-button size="small" text @click="showPreview = !showPreview">
            {{ showPreview ? '隐藏预览' : '预览' }}
          </el-button>
        </div>
        <div v-if="showPreview" class="preview-panel">
          <el-divider>预览</el-divider>
          <div class="preview-content" v-text="content || '(空)'"></div>
        </div>
      </div>

      <div class="review-panel">
        <el-tabs type="border-card">
          <el-tab-pane label="审定">
            <el-form label-position="top" class="review-form">
              <el-form-item label="状态">
                <el-radio-group v-model="reviewStatus">
                  <el-radio value="pending">待阅</el-radio>
                  <el-radio value="ok">已定稿</el-radio>
                  <el-radio value="revise">需修订</el-radio>
                </el-radio-group>
              </el-form-item>
              <el-form-item label="批注">
                <el-input v-model="reviewMemo" type="textarea" :rows="8" placeholder="审读意见..." />
              </el-form-item>
              <el-button type="primary" :loading="savingReview" @click="saveReview">保存审定</el-button>
            </el-form>
          </el-tab-pane>
          <el-tab-pane label="信息">
            <el-statistic title="字数" :value="wordCount" />
            <el-statistic title="行数" :value="lineCount" />
            <el-statistic title="段落" :value="paragraphCount" />
            <el-divider />
            <div class="meta-text">创建时间：{{ createTime }}</div>
            <div class="meta-text">修改时间：{{ updateTime }}</div>
          </el-tab-pane>
        </el-tabs>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft } from '@element-plus/icons-vue'
import { chapterApi } from '@/api/plotpilot'

const route = useRoute()
const router = useRouter()

const slug = computed(() => route.params.slug as string)
const chapterId = computed(() => {
  const id = Number(route.params.id as string)
  return isNaN(id) || id <= 0 ? null : id
})

const pageLoading = ref(true)
const content = ref('')
const saving = ref(false)
const saveStatus = ref<'unsaved' | 'saving' | 'saved'>('saved')
const saveStatusTag = computed(() =>
  ({ unsaved: 'warning', saving: 'info', saved: 'success' }[saveStatus.value] as any)
)
const saveStatusText = computed(() =>
  ({ unsaved: '未保存', saving: '保存中...', saved: '已保存' }[saveStatus.value])
)
const contentDirty = computed(() => saveStatus.value === 'unsaved')
const lastSaveTime = ref('')
const showPreview = ref(false)

const reviewStatus = ref('pending')
const reviewMemo = ref('')
const savingReview = ref(false)

const createTime = ref('—')
const updateTime = ref('—')

const chapterNumbers = ref<number[]>([])
const currentIndex = computed(() => {
  const cid = chapterId.value
  return cid == null ? -1 : chapterNumbers.value.indexOf(cid)
})
const canPrev = computed(() => currentIndex.value > 0)
const canNext = computed(() => currentIndex.value >= 0 && currentIndex.value < chapterNumbers.value.length - 1)

const wordCount = computed(() => content.value.replace(/\s/g, '').length)
const lineCount = computed(() => (content.value ? content.value.split('\n').length : 0))
const paragraphCount = computed(() =>
  content.value ? content.value.split(/\n\s*\n/).filter(p => p.trim()).length : 0
)

let autoSaveTimer: ReturnType<typeof setTimeout> | null = null

const goWorkbench = () => {
  const cid = chapterId.value
  router.push(cid != null
    ? { path: `/plotpilot/book/${slug.value}/workbench`, query: { chapter: String(cid) } }
    : `/plotpilot/book/${slug.value}/workbench`)
}
const goCastGraph = () => {
  const cid = chapterId.value
  router.push({ path: `/plotpilot/book/${slug.value}/cast`, query: cid == null ? {} : { chapter: String(cid) } })
}
const prevChapter = () => {
  const i = currentIndex.value
  if (i > 0) router.push(`/plotpilot/book/${slug.value}/chapter/${chapterNumbers.value[i - 1]}`)
}
const nextChapter = () => {
  const i = currentIndex.value
  if (i >= 0 && i < chapterNumbers.value.length - 1) {
    router.push(`/plotpilot/book/${slug.value}/chapter/${chapterNumbers.value[i + 1]}`)
  }
}
const copyContent = () => {
  navigator.clipboard.writeText(content.value).then(
    () => ElMessage.success('已复制'),
    () => ElMessage.error('复制失败')
  )
}

const saveContent = async () => {
  const cid = chapterId.value
  if (cid == null || saving.value) return
  saving.value = true
  saveStatus.value = 'saving'
  try {
    await chapterApi.update(slug.value, String(cid), { content: content.value })
    saveStatus.value = 'saved'
    lastSaveTime.value = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    updateTime.value = new Date().toLocaleString('zh-CN', { hour12: false })
    ElMessage.success('已保存')
  } catch {
    saveStatus.value = 'unsaved'
    ElMessage.error('保存失败')
  } finally {
    saving.value = false
  }
}

const onInput = () => {
  saveStatus.value = 'unsaved'
  if (autoSaveTimer) clearTimeout(autoSaveTimer)
  autoSaveTimer = setTimeout(() => saveContent(), 30000) // 30s 自动保存
}

const saveReview = async () => {
  const cid = chapterId.value
  if (cid == null) return
  savingReview.value = true
  try {
    // Map old status to new API format
    const statusMap: Record<string, string> = { pending: 'draft', ok: 'approved', revise: 'reviewed' }
    await chapterApi.update(slug.value, String(cid), {
      status: statusMap[reviewStatus.value] || 'draft',
      review_memo: reviewMemo.value
    })
    ElMessage.success('审定已保存')
  } catch {
    ElMessage.error('保存失败')
  } finally {
    savingReview.value = false
  }
}

const loadChapter = async () => {
  const cid = chapterId.value
  if (cid === null) {
    pageLoading.value = false
    return
  }
  try {
    const [chapters, chapter] = await Promise.all([
      chapterApi.list(slug.value).catch(() => ({ data: [] })),
      chapterApi.get(slug.value, String(cid))
    ])
    const chData: any = (chapters as any).data
    if (Array.isArray(chData)) {
      chapterNumbers.value = chData.map((c: any) => c.number || c.id).filter((n: any) => typeof n === 'number').sort((a: number, b: number) => a - b)
    }
    const detail: any = (chapter as any).data
    content.value = detail?.content || ''
    reviewStatus.value = ({ draft: 'pending', approved: 'ok', reviewed: 'revise' } as any)[detail?.status] || 'pending'
    reviewMemo.value = detail?.review_memo || ''
    if (detail?.created_at) createTime.value = new Date(detail.created_at).toLocaleString('zh-CN', { hour12: false })
    if (detail?.updated_at) updateTime.value = new Date(detail.updated_at).toLocaleString('zh-CN', { hour12: false })
    saveStatus.value = 'saved'
  } catch {
    ElMessage.error('加载章节失败')
  } finally {
    pageLoading.value = false
  }
}

watch(() => route.params.id, () => {
  if (route.name !== 'PlotPilotChapter') return
  if (autoSaveTimer) clearTimeout(autoSaveTimer)
  pageLoading.value = true
  loadChapter()
})

onMounted(() => loadChapter())
onUnmounted(() => {
  if (autoSaveTimer) clearTimeout(autoSaveTimer)
})
</script>

<style scoped>
.chapter-page {
  height: calc(100vh - 73px);
  display: flex;
  flex-direction: column;
  background: var(--el-bg-color-page, #0a0a1a);
}
.chapter-header {
  flex-shrink: 0;
  padding: 10px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.header-left, .header-right { display: flex; align-items: center; gap: 8px; }
.chapter-heading { font-size: 17px; font-weight: 600; margin: 0; }
.chapter-body { flex: 1; min-height: 0; display: flex; }
.editor-area {
  flex: 1; min-width: 0; padding: 14px 18px;
  display: flex; flex-direction: column;
  background: var(--el-bg-color);
}
.content-editor {
  flex: 1; min-height: 0;
  font-family: 'Source Han Serif SC', 'Noto Serif SC', Georgia, serif;
  font-size: 16px; line-height: 1.85;
}
.content-editor :deep(textarea) {
  font-family: inherit; line-height: inherit;
}
.editor-footer {
  padding: 8px 0;
  display: flex; justify-content: space-between; align-items: center;
  flex-wrap: wrap; gap: 8px;
  font-size: 13px; color: var(--el-text-color-secondary);
}
.stats { font-weight: 500; }
.preview-panel {
  margin-top: 8px; padding: 12px 14px; border-radius: 8px;
  background: var(--el-fill-color-lighter); border: 1px solid var(--el-border-color-lighter);
  max-height: 35vh; overflow-y: auto;
}
.preview-content { font-size: 14px; white-space: pre-wrap; line-height: 1.8; }
.review-panel {
  width: 360px; flex-shrink: 0; padding: 12px;
  background: var(--el-bg-color); border-left: 1px solid var(--el-border-color-lighter);
  overflow-y: auto;
}
.review-form { margin-top: 8px; }
.meta-text { font-size: 13px; color: var(--el-text-color-secondary); padding: 4px 0; }
</style>
