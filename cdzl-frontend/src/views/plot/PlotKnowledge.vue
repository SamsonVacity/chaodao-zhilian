<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>

    <header class="plot-header">
      <button class="back-btn" @click="goBack">
        <span class="back-arrow">←</span>
        <span class="back-text">返回详情</span>
      </button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">知识管理</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🧠 知识管理</h2>

        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">
            {{ t.label }}
          </button>
        </div>

        <!-- 知识图谱 -->
        <template v-if="activeTab === 'graph'">
          <div class="toolbar">
            <span class="toolbar-title">实体关系图谱</span>
            <el-button type="primary" size="small" @click="buildGraphData">刷新图谱</el-button>
          </div>
          <div v-if="graphLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="!graphData || graphData.nodes.length === 0" class="empty-area">
            <div class="empty-icon">🔗</div>
            <p>暂无实体数据，请先添加三元组、角色或地点</p>
          </div>
          <div v-else class="graph-wrapper">
            <KnowledgeGraph :data="graphData" @node-click="onGraphNodeClick" />
          </div>
        </template>

        <!-- 三元组 -->
        <template v-if="activeTab === 'triples'">
          <div class="toolbar">
            <span class="toolbar-title">三元组（共 {{ list.length }} 个）</span>
            <el-button type="primary" size="small" @click="openDialog()"><el-icon><Plus /></el-icon>添加三元组</el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="list.length === 0" class="empty-area"><div class="empty-icon">🔺</div><p>暂无三元组</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>主语</th><th>谓词</th><th>宾语</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in list" :key="item.id">
                  <td class="td-name">{{ item.subject }}</td>
                  <td><n-tag size="tiny" :bordered="false" type="info">{{ item.predicate }}</n-tag></td>
                  <td>{{ item.object }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDelete(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 章节摘要 -->
        <template v-if="activeTab === 'chapter-summaries'">
          <div class="toolbar">
            <span class="toolbar-title">章节摘要（共 {{ list.length }} 个）</span>
            <el-button type="primary" size="small" @click="openDialog()"><el-icon><Plus /></el-icon>添加摘要</el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="list.length === 0" class="empty-area"><div class="empty-icon">📄</div><p>暂无章节摘要</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>章节</th><th>摘要</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in list" :key="item.id">
                  <td class="td-name">{{ item.chapterTitle || item.chapter_id || '--' }}</td>
                  <td class="td-desc">{{ truncate(item.summary, 80) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDelete(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 知识笔记 -->
        <template v-if="activeTab === 'knowledge-notes'">
          <div class="toolbar">
            <span class="toolbar-title">知识笔记（共 {{ list.length }} 个）</span>
            <el-button type="primary" size="small" @click="openDialog()"><el-icon><Plus /></el-icon>添加笔记</el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="list.length === 0" class="empty-area"><div class="empty-icon">📝</div><p>暂无知识笔记</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>标题</th><th>标签</th><th>内容</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in list" :key="item.id">
                  <td class="td-name">{{ item.title }}</td>
                  <td><n-tag size="tiny" :bordered="false" type="info">{{ item.tags || '--' }}</n-tag></td>
                  <td class="td-desc">{{ truncate(item.content, 80) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDelete(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </main>
    </div>

    <!-- 弹窗 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px" :close-on-click-modal="false" class="dark-dialog">
      <el-form :model="formData" label-position="top" class="dark-form">
        <template v-if="activeTab === 'triples'">
          <el-form-item label="主语"><el-input v-model="formData.subject" placeholder="主语" /></el-form-item>
          <el-form-item label="谓词"><el-input v-model="formData.predicate" placeholder="谓词/关系" /></el-form-item>
          <el-form-item label="宾语"><el-input v-model="formData.object" placeholder="宾语" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'chapter-summaries'">
          <el-form-item label="章节 ID"><el-input v-model="formData.chapter_id" placeholder="章节 ID" /></el-form-item>
          <el-form-item label="摘要"><el-input v-model="formData.summary" type="textarea" :rows="5" placeholder="章节摘要" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'knowledge-notes'">
          <el-form-item label="标题"><el-input v-model="formData.title" placeholder="笔记标题" /></el-form-item>
          <el-form-item label="标签"><el-input v-model="formData.tags" placeholder="标签，逗号分隔" /></el-form-item>
          <el-form-item label="内容"><el-input v-model="formData.content" type="textarea" :rows="5" placeholder="笔记内容" /></el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Plus } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { useStarfield } from '@/composables/useStarfield'
import {
  plotKnowledgeTriplesApi,
  plotKnowledgeChapterSummariesApi,
  plotKnowledgeNotesApi,
  plotBibleCharactersApi,
  plotBibleLocationsApi,
  plotBibleRelationsApi,
} from '@/api/plot'
import KnowledgeGraph from '@/components/plot/KnowledgeGraph.vue'

const router = useRouter()
const route = useRoute()
const novelId = route.params.novelId as string
const novelTitle = (route.query.title as string) || '小说详情'
const { bgCanvas } = useStarfield()

const tabs = [
  { key: 'graph', label: '知识图谱' },
  { key: 'triples', label: '三元组' },
  { key: 'chapter-summaries', label: '章节摘要' },
  { key: 'knowledge-notes', label: '知识笔记' },
]
const activeTab = ref('graph')
const list = ref<any[]>([])
const loading = ref(false)

// Knowledge Graph data
const graphLoading = ref(false)
const graphData = ref<any>(null)

const buildGraphData = async () => {
  graphLoading.value = true
  try {
    const [chars, locs, rels, triples] = await Promise.all([
      plotBibleCharactersApi.listByNovel(novelId) as any,
      plotBibleLocationsApi.listByNovel(novelId) as any,
      plotBibleRelationsApi.listByNovel(novelId) as any,
      plotKnowledgeTriplesApi.listByNovel(novelId) as any,
    ])

    const charList = Array.isArray(chars) ? chars : (chars?.data || [])
    const locList = Array.isArray(locs) ? locs : (locs?.data || [])
    const relList = Array.isArray(rels) ? rels : (rels?.data || [])
    const tripleList = Array.isArray(triples) ? triples : (triples?.data || [])

    const nodes: any[] = []
    const edges: any[] = []
    const nodeIds = new Set<string>()

    const addNode = (id: string, label: string, type: string, desc?: string) => {
      if (!nodeIds.has(id)) {
        nodeIds.add(id)
        nodes.push({ id, label, type, description: desc })
      }
    }

    charList.forEach((c: any) => addNode(c.id, c.name || c.id, 'character', c.description))
    locList.forEach((l: any) => addNode(l.id, l.name || l.id, 'location', l.description))

    relList.forEach((r: any) => {
      edges.push({
        sourceId: r.source_id || r.sourceId,
        targetId: r.target_id || r.targetId,
        type: r.type || r.relationType || 'related',
      })
    })

    tripleList.forEach((t: any) => {
      addNode(t.subject, t.subject, 'concept')
      addNode(t.object, t.object, 'concept')
      edges.push({
        sourceId: t.subject,
        targetId: t.object,
        type: t.predicate || 'related',
      })
    })

    graphData.value = { nodes, edges }
  } catch {
    // Silently fail - graph is optional
    graphData.value = { nodes: [], edges: [] }
  } finally {
    graphLoading.value = false
  }
}

const onGraphNodeClick = (node: any) => {
  // Node click handled by KnowledgeGraph component internally
}

// Load graph data when tab is selected
watch(activeTab, (tab) => {
  if (tab === 'graph' && !graphData.value) {
    buildGraphData()
  }
}, { immediate: true })
const dialogVisible = ref(false)
const dialogTitle = ref('')
const editingId = ref<string | null>(null)
const formData = reactive<Record<string, any>>({})

const truncate = (text: string, max = 60) => {
  if (!text) return '--'
  return text.length > max ? text.slice(0, max) + '...' : text
}

const apiMap: Record<string, any> = {
  'triples': plotKnowledgeTriplesApi,
  'chapter-summaries': plotKnowledgeChapterSummariesApi,
  'knowledge-notes': plotKnowledgeNotesApi,
}

const tabLabels: Record<string, string> = {
  'triples': '三元组',
  'chapter-summaries': '章节摘要',
  'knowledge-notes': '知识笔记',
}

const fetchList = async () => {
  const api = apiMap[activeTab.value]
  if (!api) return
  loading.value = true
  try {
    const res = await api.listByNovel(novelId) as any
    list.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载失败') }
  finally { loading.value = false }
}

watch(activeTab, () => fetchList(), { immediate: true })

const openDialog = (item?: any) => {
  editingId.value = item?.id || null
  dialogTitle.value = item ? `编辑${tabLabels[activeTab.value]}` : `添加${tabLabels[activeTab.value]}`
  Object.keys(formData).forEach(k => delete formData[k])
  if (item) Object.assign(formData, item)
  dialogVisible.value = true
}

const handleSave = async () => {
  const api = apiMap[activeTab.value]
  if (!api) return
  try {
    if (editingId.value) {
      await api.update(editingId.value, { ...formData })
      ElMessage.success('更新成功')
    } else {
      await api.create({ ...formData, novelId })
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    fetchList()
  } catch { ElMessage.error('保存失败') }
}

const handleDelete = async (id: string) => {
  const api = apiMap[activeTab.value]
  try {
    await ElMessageBox.confirm('确定删除吗？', '确认', { type: 'warning' })
    await api.delete(id)
    ElMessage.success('删除成功')
    fetchList()
  } catch { /* cancelled */ }
}

const goBack = () => router.push(`/plot/novel/${novelId}`)
const goToList = () => router.push('/plot')
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss';

.graph-wrapper {
  height: 550px;
  margin-top: 8px;
}
</style>
