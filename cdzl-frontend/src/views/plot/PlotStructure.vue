<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>
    <header class="plot-header">
      <button class="back-btn" @click="goBack"><span class="back-arrow">←</span><span class="back-text">返回详情</span></button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">故事结构树</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🌲 故事结构树</h2>

        <div class="toolbar">
          <span class="toolbar-title">节点层级</span>
          <el-button size="small" type="primary" @click="openCreateDialog(null)"><el-icon><Plus /></el-icon>添加根节点</el-button>
        </div>

        <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
        <div v-else-if="treeError" class="error-area"><p>❌ {{ treeError }}</p></div>
        <div v-else-if="treeNodes.length === 0" class="empty-area">
          <div class="empty-icon">🌲</div><p>暂无结构节点，点击上方按钮创建</p>
        </div>
        <div v-else class="tree-view">
          <TreeNode v-for="node in treeNodes" :key="node.id" :node="node" :novel-id="novelId" @refresh="load" @edit="openEditDialog" @add-child="openCreateDialog" />
        </div>
      </main>
    </div>

    <!-- 创建/编辑弹窗 -->
    <el-dialog v-model="showDialog" :title="editingNode ? '编辑节点' : '创建节点'" width="420px">
      <el-form :model="form" label-position="top">
        <el-form-item label="节点类型"><el-select v-model="form.node_type"><el-option v-for="t in nodeTypes" :key="t" :label="t" :value="t" /></el-select></el-form-item>
        <el-form-item label="标题"><el-input v-model="form.title" placeholder="节点标题" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="form.description" type="textarea" :rows="2" /></el-form-item>
        <el-form-item label="排序序号"><el-input-number v-model="form.order_index" :min="0" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showDialog = false">取消</el-button>
        <el-button type="primary" @click="saveNode" :loading="saving">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Loading } from '@element-plus/icons-vue'
import { structureApi, type StoryNode } from '@/api/plot-structure'
import { novelApi } from '@/api/plot-novel'
import { ElMessage } from 'element-plus'

const TreeNode = defineAsyncComponent(() => import('@/components/plot/StructureTreeNode.vue'))

const route = useRoute(); const router = useRouter()
const novelId = route.params.novelId as string
const novelTitle = ref('')
const loading = ref(true)
const treeError = ref('')
const treeNodes = ref<StoryNode[]>([])
const showDialog = ref(false)
const saving = ref(false)
const editingNode = ref<StoryNode | null>(null)
const parentId = ref<string | null>(null)
const nodeTypes = ['part', 'volume', 'act', 'chapter']
const form = ref({ node_type: 'part' as string, title: '', description: '', order_index: 0 })

async function load() {
  loading.value = true; treeError.value = ''
  try {
    const [novel, tree] = await Promise.all([novelApi.get(novelId), structureApi.getTree(novelId)])
    novelTitle.value = novel.title
    const nodes = (tree.tree as any)?.nodes || tree.tree || []
    treeNodes.value = Array.isArray(nodes) ? nodes : []
  } catch (e: any) { treeError.value = e.message || '加载失败' }
  finally { loading.value = false }
}

function openCreateDialog(parent: any = null) {
  editingNode.value = null
  parentId.value = parent?.id || null
  form.value = { node_type: parent ? 'chapter' : 'part', title: '', description: '', order_index: 0 }
  showDialog.value = true
}
function openEditDialog(node: StoryNode) {
  editingNode.value = node
  parentId.value = null
  form.value = { node_type: node.node_type, title: node.title, description: node.description || '', order_index: node.order_index }
  showDialog.value = true
}
async function saveNode() {
  saving.value = true
  try {
    if (editingNode.value) {
      await structureApi.updateNode(novelId, editingNode.value.id, form.value)
    } else {
      await structureApi.createNode(novelId, { ...form.value, parent_id: parentId.value } as any)
    }
    showDialog.value = false; ElMessage.success('保存成功'); load()
  } catch (e: any) { ElMessage.error(e.message || '保存失败') }
  finally { saving.value = false }
}

function goToList() { router.push('/plot') }
function goBack() { router.push(`/plot/book/${novelId}/workbench`) }
onMounted(() => load())
</script>

<style scoped>
@import './plot-subpage-common.scss';
.tree-view { padding: 8px 0; }
</style>
