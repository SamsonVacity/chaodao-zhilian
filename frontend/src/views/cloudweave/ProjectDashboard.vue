<!--
  云织梦 — 项目仪表盘
  项目卡片网格 + 创建项目 + 进度概览
-->
<template>
  <div class="project-dashboard">
    <div class="dashboard-header">
      <div>
        <h2 class="page-title">我的小说项目</h2>
        <p class="page-subtitle">共 {{ projects.length }} 个项目 · {{ totalWords.toLocaleString() }} 字</p>
      </div>
      <el-button type="primary" @click="showCreate = true">
        <el-icon><Plus /></el-icon> 新建项目
      </el-button>
    </div>

    <!-- 项目卡片网格 -->
    <div class="project-grid" v-loading="loading">
      <div
        v-for="project in projects"
        :key="project.id"
        class="project-card glass-card"
        @click="openProject(project.id)"
      >
        <div class="card-cover">
          <span class="cover-emoji">{{ coverEmoji(project.genre) }}</span>
        </div>
        <div class="card-body">
          <h3 class="card-title">{{ project.name }}</h3>
          <p class="card-desc">{{ project.description || '暂无简介' }}</p>
          <div class="card-meta">
            <span class="meta-item">{{ project.chapterCount || 0 }} 章</span>
            <span class="meta-item">{{ (project.wordCount || 0).toLocaleString() }} 字</span>
            <span class="meta-item" v-if="project.genre">{{ project.genre }}</span>
          </div>
          <div class="card-progress">
            <el-progress :percentage="progressPercent(project)" :stroke-width="4" :show-text="false" color="#6366F1" />
          </div>
        </div>
      </div>

      <!-- 空状态 -->
      <div v-if="!loading && projects.length === 0" class="empty-state">
        <el-icon :size="48"><Document /></el-icon>
        <p>还没有小说项目</p>
        <el-button type="primary" @click="showCreate = true">创建第一个项目</el-button>
      </div>
    </div>

    <!-- 创建项目弹窗 -->
    <el-dialog v-model="showCreate" title="新建小说项目" width="480px">
      <el-form :model="createForm" label-width="80px">
        <el-form-item label="书名">
          <el-input v-model="createForm.name" placeholder="请输入小说名称" />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="createForm.genre" placeholder="选择类型" clearable style="width:100%">
            <el-option label="玄幻" value="玄幻" />
            <el-option label="都市" value="都市" />
            <el-option label="科幻" value="科幻" />
            <el-option label="言情" value="言情" />
            <el-option label="悬疑" value="悬疑" />
            <el-option label="历史" value="历史" />
            <el-option label="其他" value="其他" />
          </el-select>
        </el-form-item>
        <el-form-item label="简介">
          <el-input v-model="createForm.description" type="textarea" :rows="3" placeholder="一句话简介" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCreate = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="handleCreate">创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Plus, Document } from '@element-plus/icons-vue'
import { useCloudWeaveStore } from '@/stores/cloudweave'

const router = useRouter()
const cwStore = useCloudWeaveStore()

const projects = computed(() => cwStore.projects)
const loading = computed(() => cwStore.loadingProjects)
const totalWords = computed(() => cwStore.totalWordCount)

const showCreate = ref(false)
const creating = ref(false)
const createForm = reactive({ name: '', description: '', genre: '' })

const coverEmoji = (genre?: string) => {
  const map: Record<string, string> = { '玄幻': '⚔️', '都市': '🏙️', '科幻': '🚀', '言情': '💕', '悬疑': '🔍', '历史': '📜' }
  return map[genre || ''] || '📖'
}

const progressPercent = (p: any) => {
  if (!p.chapterCount) return 0
  return Math.min(100, Math.round((p.chapterCount / 50) * 100))
}

const openProject = (id: string) => {
  cwStore.fetchProject(id)
  router.push(`/cloudweave/${id}`)
}

const handleCreate = async () => {
  if (!createForm.name.trim()) return ElMessage.warning('请输入书名')
  creating.value = true
  try {
    const proj = await cwStore.addProject(createForm)
    ElMessage.success('项目创建成功')
    showCreate.value = false
    Object.assign(createForm, { name: '', description: '', genre: '' })
    router.push(`/cloudweave/${proj.id}`)
  } catch (e: any) {
    ElMessage.error(e?.message || '创建失败')
  }
  creating.value = false
}

onMounted(() => cwStore.fetchProjects())
</script>

<style lang="scss" scoped>
.project-dashboard {
  max-width: 1200px;
  margin: 0 auto;
  padding: 32px 24px;
}

.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 32px;
}

.page-title {
  font-size: 22px;
  font-weight: 600;
  color: #fff;
  margin: 0 0 6px;
}

.page-subtitle {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.45);
  margin: 0;
}

.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 20px;
}

.glass-card {
  background: rgba(255, 255, 255, 0.04);
  backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 16px;
  overflow: hidden;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);

  &:hover {
    transform: translateY(-4px);
    background: rgba(99, 102, 241, 0.08);
    border-color: rgba(99, 102, 241, 0.2);
    box-shadow: 0 8px 32px rgba(99, 102, 241, 0.12);
  }
}

.card-cover {
  height: 100px;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.15), rgba(129, 140, 248, 0.05));
  display: flex;
  align-items: center;
  justify-content: center;
}

.cover-emoji {
  font-size: 40px;
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.3));
}

.card-body {
  padding: 16px 20px 20px;
}

.card-title {
  font-size: 16px;
  font-weight: 600;
  color: #fff;
  margin: 0 0 8px;
}

.card-desc {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
  margin: 0 0 12px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-meta {
  display: flex;
  gap: 12px;
  margin-bottom: 12px;

  .meta-item {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.35);
  }
}

.card-progress {
  :deep(.el-progress-bar__outer) {
    background: rgba(255, 255, 255, 0.06);
  }
}

.empty-state {
  grid-column: 1 / -1;
  text-align: center;
  padding: 80px 24px;
  color: rgba(255, 255, 255, 0.35);
  p { margin: 16px 0; font-size: 15px; }
}

@media (max-width: 767px) {
  .project-dashboard { padding: 20px 16px; }
  .dashboard-header { flex-direction: column; gap: 16px; .el-button { width: 100%; } }
  .project-grid { grid-template-columns: 1fr; }
}
</style>
