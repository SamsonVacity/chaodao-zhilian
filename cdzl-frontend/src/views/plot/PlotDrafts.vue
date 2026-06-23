<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">草稿管理</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">📝 草稿管理</h2>

        <div class="toolbar">
          <span class="toolbar-title">所有章节草稿</span>
          <el-button size="small" type="primary" @click="loadDrafts" :loading="loading">刷新</el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="chapters.length === 0" class="empty-area">
          <div class="empty-icon">📝</div><p>暂无章节草稿</p>
        </div>
        <div v-else class="drafts-list">
          <div v-for="ch in chapters" :key="ch.chapter_number" class="chapter-draft-card">
            <div class="cdc-header">
              <strong>第 {{ ch.chapter_number }} 章</strong>
              <span>{{ ch.drafts.length }} 个草稿</span>
              <el-button size="small" text @click="goToChapterDrafts(ch.chapter_number)">查看全部</el-button>
            </div>
            <div v-for="d in ch.drafts.slice(0, 2)" :key="d.id" class="draft-preview">
              <div class="draft-name">{{ d.draft_name || '未命名草稿' }} <span class="draft-date">{{ d.created_at.slice(0, 16) }}</span></div>
              <p>{{ d.content.slice(0, 150) }}...</p>
            </div>
          </div>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Loading } from '@element-plus/icons-vue'
import { chapterApi, type Chapter, type ChapterDraft } from '@/api/plot-chapter'
import { novelApi } from '@/api/plot-novel'
import { ElMessage } from 'element-plus'

const route = useRoute(); const router = useRouter()
const novelId = route.params.novelId as string
const novelTitle = ref('')
const loading = ref(true)
const chapters = ref<Array<{ chapter_number: number; drafts: ChapterDraft[] }>>([])

async function loadDrafts() {
  loading.value = true
  try {
    const novel = await novelApi.get(novelId); novelTitle.value = novel.title
    const chList = await chapterApi.list(novelId)
    const result: typeof chapters.value = []
    for (const ch of chList) {
      try {
        const drafts = await chapterApi.listDrafts(novelId, ch.chapterNumber)
        if (drafts.length > 0) result.push({ chapter_number: ch.chapterNumber, drafts })
      } catch {}
    }
    chapters.value = result
  } catch (e: any) { ElMessage.error(e.message || '加载失败') }
  finally { loading.value = false }
}

function goToChapterDrafts(chapterNumber: number) {
  router.push(`/plot/novel/${novelId}/chapter/${chapterNumber}/drafts`)
}
function goToList() { router.push('/plot') }
function goBack() { router.push(`/plot/book/${novelId}/workbench`) }
onMounted(() => loadDrafts())
</script>

<style scoped>
@import './plot-subpage-common.scss';
.drafts-list { display: flex; flex-direction: column; gap: 16px; }
.chapter-draft-card { padding: 14px; border: 1px solid rgba(255,255,255,0.07); border-radius: 8px; }
.cdc-header { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
.draft-preview { padding: 8px 0; border-top: 1px solid rgba(255,255,255,0.04); }
.draft-name { font-size: 13px; color: #aaa; margin-bottom: 4px; }
.draft-date { font-size: 11px; color: #666; margin-left: 8px; }
.draft-preview p { font-size: 12px; color: #888; margin: 0; }
</style>
