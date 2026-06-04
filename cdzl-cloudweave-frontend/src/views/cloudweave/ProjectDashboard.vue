<!--
  云织梦 — 项目仪表盘
  项目卡片网格 + 创建项目 + 搜索筛选 + 统计概览
-->
<template>
  <!-- 加载中 -->
  <div v-if="loadingProjects" class="loading-skeleton">
    <div class="skeleton-card" v-for="n in 3" :key="n">
      <div class="skeleton-line w-60"></div>
      <div class="skeleton-line w-40"></div>
    </div>
  </div>
  <!-- 加载失败 -->
  <div v-else-if="projectsError" class="error-state">
    <p>{{ projectsError }}</p>
    <el-button @click="fetchProjects">重试</el-button>
  </div>
  <!-- 空数据 -->
  <div v-else-if="projects.length === 0" class="empty-state">
    <p>还没有项目，点击创建你的第一个项目</p>
  </div>
  <div class="project-dashboard">
    <!-- 统计概览 - 有项目时才显示 -->
    <div class="stats-bar" v-if="projects.length > 0">
      <div class="stat-card glass-card">
        <span class="stat-number">{{ projects.length }}</span>
        <span class="stat-label">小说项目</span>
      </div>
      <div class="stat-card glass-card">
        <span class="stat-number">{{ totalWords.toLocaleString() }}</span>
        <span class="stat-label">总字数</span>
      </div>
      <div class="stat-card glass-card">
        <span class="stat-number">{{ totalChapters }}</span>
        <span class="stat-label">总章节</span>
      </div>
      <div class="stat-card glass-card">
        <span class="stat-number">{{ completedCount }}</span>
        <span class="stat-label">已完成</span>
      </div>
    </div>

    <!-- 头部：标题 + 搜索 + 新建 -->
    <div class="dashboard-header">
      <div class="header-left">
        <h2 class="page-title">我的小说项目</h2>
        <p class="page-subtitle">共 {{ filteredProjects.length }} 个项目</p>
      </div>
      <div class="header-actions">
        <el-input
          v-if="projects.length > 0"
          v-model="searchQuery"
          placeholder="搜索项目名称..."
          clearable
          class="search-input"
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
        <el-select v-if="projects.length > 0" v-model="filterGenre" placeholder="类型筛选" clearable class="genre-filter">
          <el-option label="全部" value="" />
          <el-option v-for="g in genres" :key="g" :label="g" :value="g" />
        </el-select>
        <el-select v-if="projects.length > 0" v-model="filterStatus" placeholder="状态" clearable class="status-filter">
          <el-option label="全部" value="" />
          <el-option label="草稿" value="draft" />
          <el-option label="写作中" value="writing" />
          <el-option label="已完成" value="completed" />
          <el-option label="已归档" value="archived" />
        </el-select>
        <el-button type="primary" @click="showCreate = true">
          <el-icon><Plus /></el-icon> 新建项目
        </el-button>
      </div>
    </div>

    <!-- 项目卡片网格 -->
    <div class="project-grid" v-loading="loading">
      <div
        v-for="project in filteredProjects"
        :key="project.id"
        class="project-card glass-card"
        @click="openProject(project.id)"
      >
        <div class="card-cover">
          <span class="cover-emoji">{{ coverEmoji(project.genre) }}</span>
          <el-tag
            class="card-status"
            size="small"
            :type="statusType(project.status)"
            effect="dark"
          >{{ statusLabel(project.status) }}</el-tag>
        </div>
        <div class="card-body">
          <h3 class="card-title">{{ project.title }}</h3>
          <p class="card-desc">{{ project.description || '暂无简介' }}</p>
          <div class="card-meta">
            <span class="meta-item"><el-icon><Document /></el-icon> {{ project.chapterCount || 0 }} 章</span>
            <span class="meta-item"><el-icon><EditPen /></el-icon> {{ (project.wordCount || 0).toLocaleString() }} 字</span>
            <span class="meta-item" v-if="project.genre">{{ project.genre }}</span>
          </div>
          <div class="card-progress">
            <div class="progress-info">
              <span class="progress-label">进度</span>
              <span class="progress-value">{{ progressPercent(project) }}%</span>
            </div>
            <el-progress
              :percentage="progressPercent(project)"
              :stroke-width="5"
              :show-text="false"
              color="#6366F1"
            />
          </div>
          <div class="card-footer">
            <span class="last-edited">
              <el-icon><Clock /></el-icon>
              {{ formatTime(project.lastEditedAt || project.updatedAt) }}
            </span>
            <el-dropdown trigger="click" @command="(cmd: string) => handleCardAction(cmd, project)" @click.stop>
              <el-button link size="small" @click.stop>
                <el-icon><MoreFilled /></el-icon>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="open">打开</el-dropdown-item>
                  <el-dropdown-item command="delete" divided>删除</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </div>
      </div>

      <!-- 空状态 -->
      <div v-if="!loading && filteredProjects.length === 0" class="empty-state">
        <el-icon :size="48"><Document /></el-icon>
        <p v-if="searchQuery || filterGenre || filterStatus">没有匹配的项目</p>
        <p v-else>还没有小说项目</p>
      </div>
    </div>

    <!-- 创建项目弹窗 -->
    <el-dialog v-model="showCreate" title="新建小说项目" width="520px">
      <el-form :model="createForm" label-width="90px">
        <el-form-item label="书名" required>
          <el-input v-model="createForm.title" placeholder="请输入小说名称" maxlength="50" show-word-limit />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="createForm.genre" placeholder="选择类型" clearable style="width:100%">
            <el-option v-for="g in genres" :key="g" :label="g" :value="g" />
          </el-select>
        </el-form-item>
        <el-form-item label="目标字数">
          <el-input-number
            v-model="createForm.targetWords"
            :min="10000"
            :max="10000000"
            :step="50000"
            controls-position="right"
            style="width:100%"
          />
          <div class="form-hint">预计 {{ estimatedChapters }} 章（每章约 3000 字）</div>
        </el-form-item>
        <el-form-item label="一句话梗概">
          <el-input
            v-model="createForm.description"
            type="textarea"
            :rows="3"
            placeholder="用一句话描述你的故事核心..."
            maxlength="200"
            show-word-limit
          />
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
// @ts-nocheck
import { ref, reactive, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Document, EditPen, Clock, Search, MoreFilled } from '@element-plus/icons-vue'
import { useCloudWeaveStore } from '@/stores/cloudweave'

const router = useRouter()
const cwStore = useCloudWeaveStore()

const projects = computed(() => cwStore.projects)
const loading = computed(() => cwStore.loadingProjects)
const totalWords = computed(() => cwStore.totalWordCount)
const totalChapters = computed(() => projects.value.reduce((s, p) => s + (p.chapterCount || 0), 0))
const completedCount = computed(() => projects.value.filter(p => p.status === 'completed').length)

const searchQuery = ref('')
const filterGenre = ref('')
const filterStatus = ref('')
const showCreate = ref(false)
const creating = ref(false)
const createForm = reactive({ title: '', description: '', genre: '其他', targetWords: 200000 })

const genres = ['玄幻', '都市', '科幻', '言情', '悬疑', '历史', '奇幻', '仙侠', '武侠', '游戏', '其他']

const estimatedChapters = computed(() => Math.max(1, Math.round(createForm.targetWords / 3000)))

// 筛选
const filteredProjects = computed(() => {
  let list = projects.value
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase()
    list = list.filter(p => p.title.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q))
  }
  if (filterGenre.value) list = list.filter(p => p.genre === filterGenre.value)
  if (filterStatus.value) list = list.filter(p => p.status === filterStatus.value)
  return list
})

const coverEmoji = (genre?: string) => {
  const map: Record<string, string> = {
    '玄幻': '⚔️', '都市': '🏙️', '科幻': '🚀', '言情': '💕',
    '悬疑': '🔍', '历史': '📜', '奇幻': '🐉', '仙侠': '☁️',
    '武侠': '🥋', '游戏': '🎮',
  }
  return map[genre || ''] || '📖'
}

const statusType = (s?: string) => {
  const map: Record<string, string> = { draft: 'info', writing: 'warning', completed: 'success', archived: 'info' }
  return (map[s || 'draft'] || 'info') as any
}

const statusLabel = (s?: string) => {
  const map: Record<string, string> = { draft: '草稿', writing: '写作中', completed: '已完成', archived: '已归档' }
  return map[s || 'draft'] || '草稿'
}

const progressPercent = (p: any) => {
  if (!p.wordCount || !p.chapterCount) return 0
  // 基于目标字数计算，无目标则按50章估算
  const target = p.targetWords || 150000
  return Math.min(100, Math.round((p.wordCount / target) * 100))
}

const formatTime = (dateStr?: string) => {
  if (!dateStr) return '未编辑'
  const d = new Date(dateStr)
  const now = new Date()
  const diff = now.getTime() - d.getTime()
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`
  if (diff < 604800000) return `${Math.floor(diff / 86400000)} 天前`
  return d.toLocaleDateString('zh-CN')
}

const openProject = (id: string) => {
  cwStore.fetchProject(id)
  router.push(`/${id}`)
}

const handleCardAction = async (cmd: string, project: any) => {
  if (cmd === 'open') openProject(project.id)
  if (cmd === 'delete') {
    try {
      await ElMessageBox.confirm(`确定删除「${project.title}」？此操作不可恢复。`, '确认删除', { type: 'warning' })
      await cwStore.removeProject(project.id)
      ElMessage.success('已删除')
    } catch { /* cancelled */ }
  }
}

const handleCreate = async () => {
  if (!createForm.title.trim()) return ElMessage.warning('请输入书名')
  creating.value = true
  try {
    const proj = await cwStore.addProject({
      title: createForm.title,
      description: createForm.description,
      genre: createForm.genre,
    })
    ElMessage.success('项目创建成功')
    showCreate.value = false
    Object.assign(createForm, { title: '', description: '', genre: '', targetWords: 200000 })
    router.push(`/${proj.id}`)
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

// ========================================
// 统计概览
// ========================================
.stats-bar {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
  margin-bottom: 32px;
}

.stat-card {
  padding: 20px;
  text-align: center;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
}

.stat-number {
  display: block;
  font-size: 28px;
  font-weight: 700;
  color: #fff;
  margin-bottom: 4px;
  letter-spacing: -0.5px;
}

.stat-label {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.45);
}

// ========================================
// 头部
// ========================================
.dashboard-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 24px;
  gap: 16px;
}

.header-left {
  flex-shrink: 0;
}

.header-actions {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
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

.search-input {
  width: 200px;
}

.genre-filter,
.status-filter {
  width: 110px;
}

// ========================================
// 项目卡片网格
// ========================================
.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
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
  position: relative;
}

.cover-emoji {
  font-size: 40px;
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.3));
}

.card-status {
  position: absolute;
  top: 10px;
  right: 10px;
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
  line-height: 1.5;
}

.card-meta {
  display: flex;
  gap: 14px;
  margin-bottom: 14px;

  .meta-item {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
    display: flex;
    align-items: center;
    gap: 4px;
  }
}

.card-progress {
  margin-bottom: 14px;
}

.progress-info {
  display: flex;
  justify-content: space-between;
  margin-bottom: 6px;

  .progress-label { font-size: 12px; color: rgba(255, 255, 255, 0.35); }
  .progress-value { font-size: 12px; color: #A5B4FC; font-weight: 600; }
}

.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.last-edited {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.3);
  display: flex;
  align-items: center;
  gap: 4px;
}

// ========================================
// 空状态
// ========================================
.empty-state {
  grid-column: 1 / -1;
  text-align: center;
  padding: 80px 24px;
  color: rgba(255, 255, 255, 0.35);
  p { margin: 16px 0; font-size: 15px; }
}

// ========================================
// 创建表单提示
// ========================================
.form-hint {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
  margin-top: 4px;
}

// ========================================
// 移动端适配
// ========================================
@media (max-width: 767px) {
  .project-dashboard { padding: 20px 16px; }

  .stats-bar { grid-template-columns: repeat(2, 1fr); gap: 10px; }
  .stat-card { padding: 14px; }
  .stat-number { font-size: 22px; }

  .dashboard-header { flex-direction: column; }
  .header-actions {
    flex-direction: column;
    width: 100%;
    .search-input, .genre-filter, .status-filter { width: 100%; }
    .el-button { width: 100%; }
  }

  .project-grid { grid-template-columns: 1fr; }
}

@media (min-width: 768px) and (max-width: 1023px) {
  .project-grid { grid-template-columns: repeat(2, 1fr); }
}
</style>
