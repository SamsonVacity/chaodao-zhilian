<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack">
        <span class="back-arrow">←</span><span class="back-text">返回详情</span>
      </button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">世界线管理</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🌳 世界线管理</h2>

        <div class="toolbar">
          <span class="toolbar-title">分支列表（共 {{ branches.length }} 个）</span>
          <div class="toolbar-actions">
            <el-button size="small" type="primary" @click="openCreateBranch()">
              <el-icon><Plus /></el-icon>创建分支
            </el-button>
            <el-button size="small" @click="openCreateCheckpoint()" plain>
              <el-icon><Plus /></el-icon>创建检查点
            </el-button>
          </div>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="graphError" class="error-area"><p>❌ {{ graphError }}</p></div>
        <div v-else class="worldline-layout">
          <!-- 分支列表 -->
          <div class="branch-list">
            <div v-for="b in branches" :key="b.id" class="branch-card" :class="{ active: b.id === activeBranch }" @click="selectBranch(b.id)">
              <div class="branch-name">{{ b.is_default ? '⭐ ' : '' }}{{ b.name }}</div>
              <el-tag size="small">{{ b.is_default ? '主线' : '分支' }}</el-tag>
              <div class="branch-actions">
                <el-button size="small" text @click.stop="checkoutBranch(b.head_id)">切换到此</el-button>
              </div>
            </div>
          </div>

          <!-- 时间轴 -->
          <div class="checkpoint-timeline">
            <h3>检查点时间轴</h3>
            <div v-if="checkpoints.length === 0" class="empty-area">暂无检查点</div>
            <div v-for="cp in checkpoints" :key="cp.id" class="checkpoint-node">
              <div class="cp-dot" :class="{ active: cp.is_active }"></div>
              <div class="cp-info">
                <strong>{{ cp.name }}</strong>
                <span class="cp-meta">{{ cp.trigger_type }} · 第 {{ cp.anchor_chapter || '-' }} 章</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>

    <!-- 创建分支弹窗 -->
    <el-dialog v-model="showBranchDialog" title="创建新分支" width="400px">
      <el-form :model="branchForm" label-position="top">
        <el-form-item label="分支名称"><el-input v-model="branchForm.name" placeholder="如：暗线支线" /></el-form-item>
        <el-form-item label="故事线ID (可选)"><el-input v-model="branchForm.storylineId" placeholder="关联的故事线" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showBranchDialog = false">取消</el-button>
        <el-button type="primary" @click="createBranch" :loading="creating">创建</el-button>
      </template>
    </el-dialog>

    <!-- 合并弹窗 -->
    <el-dialog v-model="showMergeDialog" title="合并分支" width="400px">
      <el-form label-position="top">
        <el-form-item label="合并到"><el-select v-model="mergeIntoId" placeholder="选择目标分支"><el-option v-for="b in branches" :key="b.id" :label="b.name" :value="b.id" /></el-select></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showMergeDialog = false">取消</el-button>
        <el-button type="warning" @click="doMerge" :loading="merging">合并</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Loading } from '@element-plus/icons-vue'
import { worldlineApi, type WorldlineBranch, type WorldlineCheckpoint } from '@/api/plot/worldline'
import { novelApi } from '@/api/plot-novel'
import { ElMessage } from 'element-plus'

const route = useRoute()
const router = useRouter()
const novelId = route.params.novelId as string
const novelTitle = ref('')
const loading = ref(true)
const graphError = ref('')
const branches = ref<WorldlineBranch[]>([])
const checkpoints = ref<WorldlineCheckpoint[]>([])
const activeBranch = ref('')
const showBranchDialog = ref(false)
const showMergeDialog = ref(false)
const creating = ref(false)
const merging = ref(false)
const branchForm = ref({ name: '', storylineId: '' })
const mergeIntoId = ref('')

async function load() {
  loading.value = true; graphError.value = ''
  try {
    const [novel, graph] = await Promise.all([
      novelApi.get(novelId),
      worldlineApi.getGraph(novelId)
    ])
    novelTitle.value = novel.title
    branches.value = graph.branches || []
    checkpoints.value = graph.nodes || []
    const head = graph.head || {}
    for (const [bid, cid] of Object.entries(head)) {
      if (cid) activeBranch.value = bid; break
    }
  } catch (e: any) {
    graphError.value = e.message || '加载失败'
  } finally { loading.value = false }
}

async function selectBranch(bid: string) {
  activeBranch.value = bid
  try { checkpoints.value = await worldlineApi.listCheckpoints(novelId) } catch {}
}

async function checkoutBranch(cpId: string) {
  try { await worldlineApi.checkout(novelId, cpId); ElMessage.success('已切换分支'); load() }
  catch (e: any) { ElMessage.error(e.message || '切换失败') }
}

async function createBranch() {
  creating.value = true
  try { await worldlineApi.createBranch(novelId, branchForm.value); showBranchDialog.value = false; ElMessage.success('分支已创建'); load() }
  catch (e: any) { ElMessage.error(e.message || '创建失败') }
  finally { creating.value = false }
}

async function openCreateBranch() { branchForm.value = { name: '', storylineId: '' }; showBranchDialog.value = true }
function openCreateCheckpoint() { showMergeDialog.value = true }

async function doMerge() {
  merging.value = true
  try { await worldlineApi.merge(novelId, { fromBranchId: activeBranch.value, intoBranchId: mergeIntoId.value }); showMergeDialog.value = false; ElMessage.success('已合并'); load() }
  catch (e: any) { ElMessage.error(e.message || '合并失败') }
  finally { merging.value = false }
}

function goToList() { router.push('/plot') }
function goBack() { router.push(`/plot/book/${novelId}/workbench`) }

onMounted(() => load())
</script>

<style scoped>
@import './plot-subpage-common.scss';
.worldline-layout { display: flex; gap: 24px; }
.branch-list { flex: 0 0 220px; }
.branch-card { padding: 12px; border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; margin-bottom: 8px; cursor: pointer; }
.branch-card.active { border-color: #a78bfa; background: rgba(167,139,250,0.08); }
.branch-name { font-weight: 600; margin-bottom: 4px; }
.branch-actions { margin-top: 6px; }
.checkpoint-timeline { flex: 1; }
.checkpoint-node { display: flex; align-items: flex-start; gap: 12px; padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,0.05); }
.cp-dot { width: 10px; height: 10px; border-radius: 50%; background: #555; margin-top: 4px; }
.cp-dot.active { background: #a78bfa; box-shadow: 0 0 8px #a78bfa; }
.cp-info strong { display: block; }
.cp-meta { font-size: 12px; color: #888; }
</style>
