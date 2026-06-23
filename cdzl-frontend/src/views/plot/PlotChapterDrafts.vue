<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goToDrafts"><span class="breadcrumb-link">草稿管理</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">第 {{ chapterNumber }} 章</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">📝 第 {{ chapterNumber }} 章 · 草稿</h2>

        <div class="toolbar">
          <span class="toolbar-title">草稿列表（共 {{ drafts.length }} 个）</span>
          <el-button size="small" type="primary" @click="openCreateDialog()"><el-icon><Plus /></el-icon>新建草稿</el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="drafts.length === 0" class="empty-area">
          <div class="empty-icon">📝</div><p>暂无草稿</p>
        </div>
        <div v-else class="draft-cards">
          <div v-for="d in drafts" :key="d.id" class="draft-card">
            <div class="draft-header">
              <strong>{{ d.draft_name || '未命名草稿' }}</strong>
              <span class="draft-meta">{{ d.word_count || 0 }}字 · {{ d.created_at.slice(0, 16) }}</span>
            </div>
            <div class="draft-content">{{ d.content.slice(0, 300) }}{{ d.content.length > 300 ? '...' : '' }}</div>
          </div>
        </div>
      </main>
    </div>

    <el-dialog v-model="showDialog" title="新建草稿" width="560px">
      <el-form :model="form" label-position="top">
        <el-form-item label="草稿名称"><el-input v-model="form.draftName" placeholder="如：v3-压缩版" /></el-form-item>
        <el-form-item label="内容"><el-input v-model="form.content" type="textarea" :rows="10" placeholder="输入章节内容..." /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showDialog = false">取消</el-button>
        <el-button type="primary" @click="saveDraft" :loading="saving">保存草稿</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Loading } from '@element-plus/icons-vue'
import { chapterApi, type ChapterDraft } from '@/api/plot-chapter'
import { novelApi } from '@/api/plot-novel'
import { ElMessage } from 'element-plus'

const route = useRoute(); const router = useRouter()
const novelId = route.params.novelId as string
const chapterNumber = Number(route.params.chapterNumber)
const novelTitle = ref('')
const loading = ref(true)
const drafts = ref<ChapterDraft[]>([])
const showDialog = ref(false)
const saving = ref(false)
const form = ref({ draftName: '', content: '' })

async function load() {
  loading.value = true
  try {
    const novel = await novelApi.get(novelId); novelTitle.value = novel.title
    drafts.value = await chapterApi.listDrafts(novelId, chapterNumber)
  } catch (e: any) { ElMessage.error(e.message || '加载失败') }
  finally { loading.value = false }
}

function openCreateDialog() { form.value = { draftName: '', content: '' }; showDialog.value = true }
async function saveDraft() {
  saving.value = true
  try { await chapterApi.saveDraft(novelId, chapterNumber, { content: form.value.content, draftName: form.value.draftName }); showDialog.value = false; ElMessage.success('已保存'); load() }
  catch (e: any) { ElMessage.error(e.message || '保存失败') }
  finally { saving.value = false }
}

function goToList() { router.push('/plot') }
function goBack() { router.push(`/plot/book/${novelId}/workbench`) }
function goToDrafts() { router.push(`/plot/novel/${novelId}/drafts`) }
onMounted(() => load())
</script>

<style scoped>
@import './plot-subpage-common.scss';
.draft-cards { display: flex; flex-direction: column; gap: 12px; }
.draft-card { padding: 14px; border: 1px solid rgba(255,255,255,0.07); border-radius: 8px; }
.draft-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.draft-meta { font-size: 11px; color: #666; }
.draft-content { font-size: 13px; color: #bbb; line-height: 1.7; white-space: pre-wrap; }
</style>
