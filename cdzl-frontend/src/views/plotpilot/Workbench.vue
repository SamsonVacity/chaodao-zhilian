<template>
  <div class="workbench-page" v-loading="loading">
    <header class="wb-header">
      <div class="header-left">
        <el-button text @click="$router.push('/plotpilot')">
          <el-icon><ArrowLeft /></el-icon> 小说列表
        </el-button>
        <el-divider direction="vertical" />
        <h1 class="wb-title">{{ bookTitle || slug }}</h1>
        <el-tag v-if="bookMeta?.autopilot_status" :type="statusTagType" size="small">
          {{ statusText }}
        </el-tag>
      </div>
      <div class="header-right">
        <el-button @click="goCastGraph">人物关系</el-button>
        <el-button @click="goCharacterGraph">关系图</el-button>
        <el-button @click="goLocationGraph">地点图</el-button>
        <el-button type="primary" @click="loadDesk" :loading="loading">刷新</el-button>
      </div>
    </header>

    <div class="wb-body">
      <!-- 左侧章节列表 -->
      <aside class="chapter-sidebar">
        <h3 class="sidebar-title">章节列表 ({{ chapters.length }})</h3>
        <div class="chapter-list">
          <div
            v-for="ch in chapters"
            :key="ch.id"
            class="chapter-item"
            :class="{ active: currentChapterId === ch.id }"
            @click="selectChapter(ch)"
          >
            <span class="ch-number">{{ ch.number }}</span>
            <span class="ch-title">{{ ch.title || `第 ${ch.number} 章` }}</span>
            <el-tag v-if="ch.status" size="small" :type="ch.status === 'approved' ? 'success' : 'info'">
              {{ ch.status === 'approved' ? '已定' : ch.status === 'reviewed' ? '审阅' : '草稿' }}
            </el-tag>
          </div>
          <el-empty v-if="!loading && !chapters.length" description="暂无章节" :image-size="60" />
        </div>
      </aside>

      <!-- 中间内容区 -->
      <main class="content-area">
        <div v-if="currentChapterId && chapterContent" class="chapter-detail">
          <div class="detail-header">
            <h2>第 {{ currentChapterId }} 章</h2>
            <el-button type="primary" size="small" @click="openEditor">
              <el-icon><Edit /></el-icon> 编辑
            </el-button>
          </div>
          <div class="detail-content" v-text="chapterContent.slice(0, 2000) + (chapterContent.length > 2000 ? '\n\n... (点击编辑查看全文)' : '')" />
        </div>
        <div v-else-if="!loading" class="no-chapter">
          <el-empty description="从左侧选择章节开始工作" :image-size="120" />
          <div class="quick-actions">
            <el-button type="primary" @click="goCastGraph">查看人物关系</el-button>
            <el-button @click="goCharacterGraph">查看关系图</el-button>
            <el-button @click="goLocationGraph">查看地点图</el-button>
          </div>
        </div>
      </main>

      <!-- 右侧面板 -->
      <aside class="info-panel">
        <h3 class="panel-title">小说信息</h3>
        <el-descriptions :column="1" border size="small" v-if="bookMeta">
          <el-descriptions-item label="书名">{{ bookMeta.title || slug }}</el-descriptions-item>
          <el-descriptions-item label="作者">{{ bookMeta.author || '未设置' }}</el-descriptions-item>
          <el-descriptions-item label="阶段">{{ bookMeta.current_stage || '—' }}</el-descriptions-item>
          <el-descriptions-item label="进度">
            {{ bookMeta.current_chapter_in_act || 0 }}/{{ bookMeta.target_chapters || '?' }} 章
          </el-descriptions-item>
          <el-descriptions-item label="状态">
            <el-tag :type="statusTagType" size="small">{{ statusText }}</el-tag>
          </el-descriptions-item>
        </el-descriptions>
        <div v-else class="no-meta">加载中...</div>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, Edit } from '@element-plus/icons-vue'
import { novelApi, chapterApi } from '@/api/plotpilot'

const route = useRoute()
const router = useRouter()

const slug = computed(() => route.params.slug as string)
const loading = ref(true)

const bookTitle = ref('')
const bookMeta = ref<any>(null)
const chapters = ref<any[]>([])
const currentChapterId = ref<number | null>(null)
const chapterContent = ref('')

const statusTagType = computed(() => {
  const s = bookMeta.value?.autopilot_status
  const map: Record<string, string> = { running: 'success', stopped: 'info', paused: 'warning' }
  return map[s] || 'info'
})
const statusText = computed(() => {
  const s = bookMeta.value?.autopilot_status
  const map: Record<string, string> = { running: '运行中', stopped: '已停止', paused: '暂停' }
  return map[s] || s || '—'
})

interface ChapterItem { id: number; number: number; title?: string; status?: string }

const selectChapter = async (ch: ChapterItem) => {
  currentChapterId.value = ch.id
  chapterContent.value = ''
  try {
    const res = await chapterApi.get(slug.value, String(ch.id))
    chapterContent.value = (res.data as any)?.content || ''
  } catch {
    ElMessage.warning('加载章节内容失败')
  }
}

const openEditor = () => {
  if (currentChapterId.value != null) {
    router.push(`/plotpilot/book/${slug.value}/chapter/${currentChapterId.value}`)
  }
}

const goCastGraph = () => router.push(`/plotpilot/book/${slug.value}/cast`)
const goCharacterGraph = () => router.push(`/plotpilot/book/${slug.value}/character-graph`)
const goLocationGraph = () => router.push(`/plotpilot/book/${slug.value}/location-graph`)

const loadDesk = async () => {
  loading.value = true
  try {
    const [novelRes, chapterListRes] = await Promise.all([
      novelApi.get(slug.value),
      chapterApi.list(slug.value)
    ])
    const novelData = novelRes.data as any
    bookMeta.value = novelData
    bookTitle.value = novelData?.title || slug.value

    const chData: any = (chapterListRes as any).data
    chapters.value = Array.isArray(chData)
      ? chData.map((c: any) => ({ id: c.id || c.number, number: c.number || c.id, title: c.title, status: c.status }))
          .sort((a: any, b: any) => a.number - b.number)
      : []

    // 从 URL query 恢复选中章节
    const qChapter = route.query.chapter
    if (qChapter) {
      const n = Number(qChapter)
      if (!isNaN(n)) {
        const found = chapters.value.find((c: any) => c.number === n || c.id === n)
        if (found) await selectChapter(found)
      }
    }
  } catch {
    ElMessage.warning('加载工作台失败')
    bookTitle.value = slug.value
  } finally {
    loading.value = false
  }
}

onMounted(() => loadDesk())
</script>

<style scoped>
.workbench-page {
  height: calc(100vh - 73px);
  display: flex;
  flex-direction: column;
  background: var(--el-bg-color-page, #0a0a1a);
}
.wb-header {
  flex-shrink: 0;
  padding: 10px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.header-left, .header-right { display: flex; align-items: center; gap: 8px; }
.wb-title { font-size: 18px; font-weight: 600; margin: 0; }
.wb-body { flex: 1; min-height: 0; display: flex; }
/* 左侧章节列表 */
.chapter-sidebar {
  width: 260px; flex-shrink: 0;
  display: flex; flex-direction: column;
  background: var(--el-bg-color); border-right: 1px solid var(--el-border-color-lighter);
}
.sidebar-title { padding: 12px 16px 8px; margin: 0; font-size: 14px; font-weight: 600; color: var(--el-text-color-secondary); }
.chapter-list { flex: 1; overflow-y: auto; padding: 0 8px; }
.chapter-item {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; margin: 2px 0; border-radius: 6px;
  cursor: pointer; transition: background 0.15s;
  font-size: 13px;
}
.chapter-item:hover { background: var(--el-fill-color-light); }
.chapter-item.active { background: var(--el-color-primary-light-9); }
.ch-number { font-weight: 600; min-width: 30px; color: var(--el-color-primary); }
.ch-title { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 中间内容区 */
.content-area {
  flex: 1; min-width: 0; padding: 20px 24px; overflow-y: auto;
  background: var(--el-bg-color-page);
}
.chapter-detail { max-width: 900px; }
.detail-header {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 16px;
}
.detail-header h2 { margin: 0; font-size: 20px; }
.detail-content {
  white-space: pre-wrap; line-height: 1.9; font-size: 15px;
  font-family: 'Source Han Serif SC', Georgia, serif;
  background: var(--el-bg-color); padding: 20px 24px; border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
}
.no-chapter {
  display: flex; flex-direction: column; align-items: center;
  justify-content: center; min-height: 60vh;
}
.quick-actions { margin-top: 16px; display: flex; gap: 12px; }
/* 右侧信息面板 */
.info-panel {
  width: 280px; flex-shrink: 0; padding: 16px;
  background: var(--el-bg-color); border-left: 1px solid var(--el-border-color-lighter);
  overflow-y: auto;
}
.panel-title { margin: 0 0 12px; font-size: 14px; font-weight: 600; color: var(--el-text-color-secondary); }
.no-meta { font-size: 13px; color: var(--el-text-color-placeholder); padding: 12px 0; }
</style>
