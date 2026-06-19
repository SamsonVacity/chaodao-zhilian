<template>
  <div class="plotpilot-home">
    <div class="home-hero">
      <h2>墨枢 · AI 长篇小说创作引擎</h2>
      <p>从构思到完本，AI 与你并肩写作</p>
      <div class="hero-actions">
        <el-button type="primary" size="large" @click="showCreate = true">
          <el-icon><Plus /></el-icon> 创建新小说
        </el-button>
      </div>
    </div>

    <div class="novels-section" v-loading="loading">
      <h3>我的小说</h3>
      <el-row :gutter="16" v-if="novels.length">
        <el-col :xs="24" :sm="12" :md="8" :lg="6" v-for="novel in novels" :key="novel.id">
          <el-card class="novel-card" shadow="hover" @click="openNovel(novel.slug)">
            <template #header>
              <div class="novel-card-header">
                <span class="novel-title">{{ novel.title }}</span>
                <el-tag size="small" :type="statusTag(novel.autopilot_status)">
                  {{ statusLabel(novel.autopilot_status) }}
                </el-tag>
              </div>
            </template>
            <div class="novel-meta">
              <div>阶段: {{ novel.current_stage }}</div>
              <div>进度: {{ novel.current_chapter_in_act }}/{{ novel.target_chapters }} 章</div>
              <div>作者: {{ novel.author }}</div>
            </div>
          </el-card>
        </el-col>
      </el-row>
      <el-empty v-else description="还没有小说，开始创作吧" />
    </div>

    <!-- 创建小说对话框 -->
    <el-dialog v-model="showCreate" title="创建新小说" width="500px">
      <el-form :model="createForm" label-position="top">
        <el-form-item label="书名" required>
          <el-input v-model="createForm.title" placeholder="给小说起个名字" />
        </el-form-item>
        <el-form-item label="作者">
          <el-input v-model="createForm.author" placeholder="署名" />
        </el-form-item>
        <el-form-item label="简介">
          <el-input v-model="createForm.premise" type="textarea" :rows="3" placeholder="简单描述一下故事" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCreate = false">取消</el-button>
        <el-button type="primary" @click="createNovel" :loading="creating">创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { novelApi, type NovelPreview } from '@/api/plotpilot'

const router = useRouter()
const novels = ref<NovelPreview[]>([])
const loading = ref(false)
const showCreate = ref(false)
const creating = ref(false)
const createForm = ref({ title: '', author: '', premise: '' })

onMounted(() => loadNovels())

async function loadNovels() {
  loading.value = true
  try {
    const res = await novelApi.list()
    novels.value = res.data || []
  } catch {
    ElMessage.warning('加载小说列表失败')
  } finally {
    loading.value = false
  }
}

function openNovel(slug: string) {
  router.push(`/plotpilot/book/${slug}/workbench`)
}

async function createNovel() {
  if (!createForm.value.title) return
  creating.value = true
  try {
    await novelApi.create(createForm.value)
    ElMessage.success('小说创建成功')
    showCreate.value = false
    createForm.value = { title: '', author: '', premise: '' }
    loadNovels()
  } catch {
    ElMessage.error('创建失败')
  } finally {
    creating.value = false
  }
}

function statusTag(status: string) {
  const map: Record<string, string> = { running: 'success', stopped: 'info', paused: 'warning' }
  return map[status] || 'info'
}

function statusLabel(status: string) {
  const map: Record<string, string> = { running: '运行中', stopped: '已停止', paused: '暂停' }
  return map[status] || status
}
</script>

<style scoped>
.home-hero {
  text-align: center;
  padding: 60px 20px 40px;
}
.home-hero h2 {
  font-size: 28px;
  margin-bottom: 12px;
  background: linear-gradient(135deg, #667eea, #764ba2);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}
.home-hero p { color: var(--el-text-color-secondary); font-size: 16px; margin-bottom: 24px; }
.novels-section { margin-top: 32px; }
.novels-section h3 { margin-bottom: 16px; }
.novel-card { cursor: pointer; transition: transform .2s; }
.novel-card:hover { transform: translateY(-2px); }
.novel-card-header { display: flex; justify-content: space-between; align-items: center; }
.novel-title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.novel-meta { font-size: 13px; color: var(--el-text-color-secondary); line-height: 1.8; }
</style>
