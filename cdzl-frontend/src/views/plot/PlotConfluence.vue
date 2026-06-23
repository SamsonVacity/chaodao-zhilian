<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">汇流点管理</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🌊 汇流点管理</h2>

        <div class="toolbar">
          <span class="toolbar-title">汇流点（共 {{ confluencePoints.length }} 个）</span>
          <el-button size="small" type="primary" @click="openCreateDialog()"><el-icon><Plus /></el-icon>添加汇流点</el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="confluencePoints.length === 0" class="empty-area">
          <div class="empty-icon">🌊</div><p>暂无汇流点，每个汇流点标记多条故事线的交汇处</p>
        </div>
        <div v-else class="confluence-grid">
          <div v-for="cp in confluencePoints" :key="cp.id" class="confluence-card" :class="`status-${cp.status}`">
            <div class="cp-header">
              <strong>{{ cp.title }}</strong>
              <el-tag :type="statusTag(cp.status)" size="small">{{ cp.status }}</el-tag>
            </div>
            <p v-if="cp.description" class="cp-desc">{{ cp.description }}</p>
            <div class="cp-meta">
              <span>目标：第 {{ cp.target_chapter }} 章</span>
              <span v-if="cp.actual_chapter">实际：第 {{ cp.actual_chapter }} 章</span>
              <span v-if="cp.storyline_ids?.length">涉及 {{ cp.storyline_ids.length }} 条故事线</span>
            </div>
            <div class="cp-actions">
              <el-button size="small" text @click="openEditDialog(cp)">编辑</el-button>
              <el-button v-if="cp.status !== 'resolved'" size="small" text type="success" @click="openResolveDialog(cp)">标记解决</el-button>
              <el-button size="small" text type="danger" @click="deleteCp(cp.id)">删除</el-button>
            </div>
          </div>
        </div>
      </main>
    </div>

    <!-- 创建/编辑弹窗 -->
    <el-dialog v-model="showDialog" :title="editingCp ? '编辑汇流点' : '创建汇流点'" width="420px">
      <el-form :model="form" label-position="top">
        <el-form-item label="标题"><el-input v-model="form.title" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="form.description" type="textarea" :rows="2" /></el-form-item>
        <el-form-item label="目标章节"><el-input-number v-model="form.target_chapter" :min="1" /></el-form-item>
        <el-form-item label="状态"><el-select v-model="form.status"><el-option v-for="s in ['planned','approaching','resolved','cancelled']" :key="s" :label="s" :value="s" /></el-select></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showDialog = false">取消</el-button>
        <el-button type="primary" @click="saveCp" :loading="saving">保存</el-button>
      </template>
    </el-dialog>

    <!-- 解决弹窗 -->
    <el-dialog v-model="showResolveDialog" title="标记为已解决" width="360px">
      <el-form :model="resolveForm" label-position="top">
        <el-form-item label="实际章节"><el-input-number v-model="resolveForm.actualChapter" :min="1" /></el-form-item>
        <el-form-item label="备注"><el-input v-model="resolveForm.resolutionNotes" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showResolveDialog = false">取消</el-button>
        <el-button type="success" @click="doResolve" :loading="resolving">解决</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Loading } from '@element-plus/icons-vue'
import { confluenceApi, type ConfluencePoint } from '@/api/plot/confluence'
import { novelApi } from '@/api/plot-novel'
import { ElMessage } from 'element-plus'

const route = useRoute(); const router = useRouter()
const novelId = route.params.novelId as string
const novelTitle = ref('')
const loading = ref(true)
const confluencePoints = ref<ConfluencePoint[]>([])
const showDialog = ref(false)
const saving = ref(false)
const editingCp = ref<ConfluencePoint | null>(null)
const form = ref({ title: '', description: '', target_chapter: 1, status: 'planned' })
const showResolveDialog = ref(false)
const resolving = ref(false)
const resolvingCpId = ref('')
const resolveForm = ref({ actualChapter: 1, resolutionNotes: '' })

function statusTag(s: string) { return s === 'resolved' ? 'success' : s === 'approaching' ? 'warning' : s === 'cancelled' ? 'info' : '' }

async function load() {
  loading.value = true
  try { const [novel, cps] = await Promise.all([novelApi.get(novelId), confluenceApi.list(novelId)]); novelTitle.value = novel.title; confluencePoints.value = cps }
  catch (e: any) { ElMessage.error(e.message || '加载失败') }
  finally { loading.value = false }
}

function openCreateDialog() {
  editingCp.value = null; form.value = { title: '', description: '', target_chapter: 1, status: 'planned' }; showDialog.value = true
}
function openEditDialog(cp: ConfluencePoint) {
  editingCp.value = cp; form.value = { title: cp.title, description: cp.description || '', target_chapter: cp.target_chapter, status: cp.status }; showDialog.value = true
}
async function saveCp() {
  saving.value = true
  try {
    if (editingCp.value) await confluenceApi.update(novelId, editingCp.value.id, form.value)
    else await confluenceApi.create(novelId, form.value)
    showDialog.value = false; ElMessage.success('保存成功'); load()
  } catch (e: any) { ElMessage.error(e.message || '保存失败') }
  finally { saving.value = false }
}
async function deleteCp(id: string) { try { await confluenceApi.delete(novelId, id); ElMessage.success('已删除'); load() } catch (e: any) { ElMessage.error(e.message) } }

function openResolveDialog(cp: ConfluencePoint) { resolvingCpId.value = cp.id; resolveForm.value = { actualChapter: cp.target_chapter, resolutionNotes: '' }; showResolveDialog.value = true }
async function doResolve() {
  resolving.value = true
  try { await confluenceApi.resolve(novelId, resolvingCpId.value, resolveForm.value); showResolveDialog.value = false; ElMessage.success('已解决'); load() }
  catch (e: any) { ElMessage.error(e.message) }
  finally { resolving.value = false }
}

function goToList() { router.push('/plot') }
function goBack() { router.push(`/plot/book/${novelId}/workbench`) }
onMounted(() => load())
</script>

<style scoped>
@import './plot-subpage-common.scss';
.confluence-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 12px; }
.confluence-card { padding: 14px; border: 1px solid rgba(255,255,255,0.07); border-radius: 8px; }
.confluence-card.status-resolved { opacity: 0.65; }
.confluence-card.status-approaching { border-color: rgba(251,191,36,0.3); }
.cp-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.cp-desc { font-size: 13px; color: #999; margin-bottom: 8px; }
.cp-meta { display: flex; gap: 12px; font-size: 11px; color: #777; margin-bottom: 8px; }
.cp-actions { display: flex; gap: 4px; }
</style>
