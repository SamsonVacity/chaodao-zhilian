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
          <n-breadcrumb-item><span class="breadcrumb-current">向量检索</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🔍 向量检索</h2>

        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">
            {{ t.label }}
          </button>
        </div>

        <!-- 索引 -->
        <template v-if="activeTab === 'indices'">
          <div class="toolbar">
            <span class="toolbar-title">索引列表（共 {{ indices.length }} 个）</span>
            <el-button type="primary" size="small" @click="openIndexDialog()"><el-icon><Plus /></el-icon>创建索引</el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="indices.length === 0" class="empty-area"><div class="empty-icon">📚</div><p>暂无索引</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>名称</th><th>维度</th><th>文档数</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in indices" :key="item.id">
                  <td class="td-name">{{ item.name }}</td>
                  <td><n-tag size="tiny" :bordered="false" type="info">{{ item.dimensions || '--' }}</n-tag></td>
                  <td>{{ item.documentCount ?? '--' }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openIndexDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDeleteIndex(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 文档 -->
        <template v-if="activeTab === 'documents'">
          <div class="toolbar">
            <span class="toolbar-title">文档管理</span>
          </div>
          <div class="log-filter">
            <el-input v-model="docIndexId" placeholder="输入索引 ID 查看文档" size="small" style="max-width:300px" @keyup.enter="fetchDocuments" />
            <el-button type="primary" size="small" @click="fetchDocuments" :disabled="!docIndexId">查询</el-button>
            <el-button v-if="docIndexId" type="success" size="small" plain @click="openDocumentDialog()">
              <el-icon><Plus /></el-icon>添加文档
            </el-button>
          </div>
          <div v-if="docLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="!docIndexId" class="empty-area"><div class="empty-icon">📄</div><p>请输入索引 ID 查看文档</p></div>
          <div v-else-if="documents.length === 0" class="empty-area"><div class="empty-icon">📄</div><p>该索引下暂无文档</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>标题</th><th>内容</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in documents" :key="item.id">
                  <td class="td-name">{{ item.title || '--' }}</td>
                  <td class="td-desc">{{ truncate(item.content, 80) }}</td>
                  <td><n-tag size="tiny" :bordered="false" :type="item.status === 'embedded' ? 'success' : item.status === 'failed' ? 'danger' : 'warning'">{{ item.status === 'embedded' ? '已向量化' : item.status === 'failed' ? '失败' : '待处理' }}</n-tag></td>
                  <td class="td-actions">
                    <el-button size="small" text type="success" @click="embedDocument(item.id)" :disabled="item.status === 'embedded'">向量化</el-button>
                    <el-button size="small" text type="primary" @click="openDocumentDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDeleteDocument(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 搜索 -->
        <template v-if="activeTab === 'search'">
          <div class="search-panel">
            <h3 class="search-subtitle">语义搜索</h3>
            <div class="search-form">
              <el-input
                v-model="searchIndexId"
                placeholder="索引 ID"
                size="large"
                class="search-index-input"
                style="max-width: 260px"
              />
              <el-input
                v-model="searchQuery"
                placeholder="输入搜索内容..."
                size="large"
                class="search-input"
                @keyup.enter="doSearch"
              />
              <el-button type="primary" size="large" @click="doSearch" :loading="searching" :disabled="!searchIndexId">
                <el-icon><Search /></el-icon>搜索
              </el-button>
            </div>
          </div>

          <div v-if="searching" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="searchResults.length > 0" class="search-results">
            <h4 class="results-title">搜索结果（共 {{ searchResults.length }} 条）</h4>
            <div class="result-list">
              <div v-for="(item, i) in searchResults" :key="i" class="result-card">
                <div class="result-header">
                  <span class="result-index">#{{ i + 1 }}</span>
                  <span class="result-score">相似度: {{ ((item.score ?? item.similarity ?? 0) * 100).toFixed(1) }}%</span>
                </div>
                <p class="result-content">{{ item.content || item.text || JSON.stringify(item) }}</p>
              </div>
            </div>
          </div>
          <div v-else-if="searchPerformed" class="empty-area"><div class="empty-icon">🔍</div><p>未找到相关结果</p></div>
          <div v-else class="empty-area"><div class="empty-icon">🔍</div><p>输入关键词开始语义搜索</p></div>

          <!-- 搜索日志 -->
          <div class="search-logs-section" v-if="searchLogs.length > 0">
            <h4 class="results-title">搜索日志</h4>
            <div class="data-table-wrapper">
              <table class="data-table">
                <thead><tr><th>时间</th><th>查询</th><th>结果数</th></tr></thead>
                <tbody>
                  <tr v-for="item in searchLogs" :key="item.id">
                    <td>{{ formatTime(item.createdAt || item.created_at) }}</td>
                    <td>{{ item.query }}</td>
                    <td>{{ item.resultCount ?? item.result_count ?? '--' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </template>
      </main>
    </div>

    <!-- 索引弹窗 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px" :close-on-click-modal="false" class="dark-dialog">
      <el-form :model="formData" label-position="top" class="dark-form">
        <el-form-item label="名称"><el-input v-model="formData.name" placeholder="索引名称" /></el-form-item>
        <el-form-item label="维度"><el-input-number v-model="formData.dimension" :min="1" :max="4096" placeholder="向量维度" style="width:100%" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="3" placeholder="索引描述" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveIndex">保存</el-button>
      </template>
    </el-dialog>

    <!-- 文档弹窗 -->
    <el-dialog v-model="docDialogVisible" title="文档" width="520px" :close-on-click-modal="false" class="dark-dialog">
      <el-form :model="docFormData" label-position="top" class="dark-form">
        <el-form-item label="标题"><el-input v-model="docFormData.title" placeholder="文档标题" /></el-form-item>
        <el-form-item label="内容"><el-input v-model="docFormData.content" type="textarea" :rows="6" placeholder="文档内容" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="docDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveDocument">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Plus, Search } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { useStarfield } from '@/composables/useStarfield'
import {
  plotVectorIndicesApi,
  plotVectorDocumentsApi,
  plotVectorSearchApi,
} from '@/api/plot'

const router = useRouter()
const route = useRoute()
const novelId = route.params.novelId as string
const novelTitle = (route.query.title as string) || '小说详情'
const { bgCanvas } = useStarfield()

const tabs = [
  { key: 'indices', label: '索引' },
  { key: 'documents', label: '文档' },
  { key: 'search', label: '搜索' },
]
const activeTab = ref('indices')

// 索引
const indices = ref<any[]>([])
const loading = ref(false)
const dialogVisible = ref(false)
const dialogTitle = ref('')
const editingId = ref<string | null>(null)
const formData = reactive<Record<string, any>>({})

// 文档
const docIndexId = ref('')
const documents = ref<any[]>([])
const docLoading = ref(false)
const docDialogVisible = ref(false)
const docEditingId = ref<string | null>(null)
const docFormData = reactive<Record<string, any>>({})

// 搜索
const searchIndexId = ref('')
const searchQuery = ref('')
const searching = ref(false)
const searchResults = ref<any[]>([])
const searchPerformed = ref(false)
const searchLogs = ref<any[]>([])

const truncate = (text: string, max = 60) => {
  if (!text) return '--'
  return text.length > max ? text.slice(0, max) + '...' : text
}

const formatTime = (dateStr?: string) => {
  if (!dateStr) return '--'
  const d = new Date(dateStr)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// ===== 索引 CRUD =====
const fetchIndices = async () => {
  loading.value = true
  try {
    const res = await plotVectorIndicesApi.listByNovel(novelId) as any
    indices.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载索引失败') }
  finally { loading.value = false }
}

const openIndexDialog = (item?: any) => {
  editingId.value = item?.id || null
  dialogTitle.value = item ? '编辑索引' : '创建索引'
  Object.keys(formData).forEach(k => delete formData[k])
  if (item) Object.assign(formData, item)
  dialogVisible.value = true
}

const handleSaveIndex = async () => {
  try {
    if (editingId.value) {
      await plotVectorIndicesApi.update(editingId.value, { ...formData })
      ElMessage.success('更新成功')
    } else {
      await plotVectorIndicesApi.create({ ...formData, novelId })
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    fetchIndices()
  } catch { ElMessage.error('保存失败') }
}

const handleDeleteIndex = async (id: string) => {
  try {
    await ElMessageBox.confirm('确定删除此索引吗？', '确认', { type: 'warning' })
    await plotVectorIndicesApi.delete(id)
    ElMessage.success('删除成功')
    fetchIndices()
  } catch { /* cancelled */ }
}

// ===== 文档 CRUD =====
const fetchDocuments = async () => {
  if (!docIndexId.value) return
  docLoading.value = true
  try {
    const res = await plotVectorDocumentsApi.listByIndex(docIndexId.value) as any
    documents.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载文档失败') }
  finally { docLoading.value = false }
}

const openDocumentDialog = (item?: any) => {
  docEditingId.value = item?.id || null
  Object.keys(docFormData).forEach(k => delete docFormData[k])
  if (item) Object.assign(docFormData, item)
  docDialogVisible.value = true
}

const handleSaveDocument = async () => {
  try {
    if (docEditingId.value) {
      await plotVectorDocumentsApi.update(docEditingId.value, { ...docFormData })
      ElMessage.success('更新成功')
    } else {
      await plotVectorDocumentsApi.create({ ...docFormData, indexId: docIndexId.value })
      ElMessage.success('创建成功')
    }
    docDialogVisible.value = false
    fetchDocuments()
  } catch { ElMessage.error('保存失败') }
}

const handleDeleteDocument = async (id: string) => {
  try {
    await ElMessageBox.confirm('确定删除此文档吗？', '确认', { type: 'warning' })
    await plotVectorDocumentsApi.delete(id)
    ElMessage.success('删除成功')
    fetchDocuments()
  } catch { /* cancelled */ }
}

const embedDocument = async (id: string) => {
  try {
    await plotVectorDocumentsApi.embed(id)
    ElMessage.success('向量化完成')
    fetchDocuments()
  } catch { ElMessage.error('向量化失败') }
}

// ===== 搜索 =====
const doSearch = async () => {
  if (!searchQuery.value.trim() || !searchIndexId.value) return
  searching.value = true
  searchPerformed.value = true
  try {
    const res = await plotVectorSearchApi.search({ indexId: searchIndexId.value, query: searchQuery.value, topK: 10 }) as any
    searchResults.value = Array.isArray(res) ? res : (res?.data || res?.results || [])

    // 同时获取日志
    try {
      const logRes = await plotVectorSearchApi.logsByIndex(searchIndexId.value) as any
      searchLogs.value = Array.isArray(logRes) ? logRes : (logRes?.data || [])
    } catch { /* ignore */ }
  } catch { ElMessage.error('搜索失败') }
  finally { searching.value = false }
}

const fetchData = () => {
  if (activeTab.value === 'indices') fetchIndices()
}

watch(activeTab, () => fetchData(), { immediate: true })

const goBack = () => router.push(`/plot/novel/${novelId}`)
const goToList = () => router.push('/plot')
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss';

.log-filter {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 16px;
}

.search-panel {
  margin-bottom: 24px;

  .search-subtitle {
    font-size: 16px;
    color: rgba(255, 255, 255, 0.7);
    margin-bottom: 12px;
  }

  .search-form {
    display: flex;
    gap: 12px;
    max-width: 600px;

    .search-input {
      flex: 1;
    }
  }
}

.search-results {
  margin-bottom: 32px;

  .results-title {
    font-size: 15px;
    color: rgba(255, 255, 255, 0.6);
    margin-bottom: 12px;
  }

  .result-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .result-card {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
    padding: 16px 20px;
    transition: border-color 0.2s;

    &:hover {
      border-color: rgba(6, 182, 212, 0.3);
    }

    .result-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;

      .result-index {
        font-size: 12px;
        color: rgba(6, 182, 212, 0.7);
        font-weight: 600;
      }

      .result-score {
        font-size: 12px;
        color: rgba(255, 255, 255, 0.4);
      }
    }

    .result-content {
      font-size: 14px;
      color: rgba(255, 255, 255, 0.7);
      line-height: 1.6;
      margin: 0;
    }
  }
}

.search-logs-section {
  margin-top: 32px;
}
</style>
