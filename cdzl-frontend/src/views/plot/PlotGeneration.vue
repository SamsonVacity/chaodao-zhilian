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
          <n-breadcrumb-item><span class="breadcrumb-current">AI 生成</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🤖 AI 生成管理</h2>

        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">
            {{ t.label }}
          </button>
        </div>

        <!-- 生成运行 -->
        <template v-if="activeTab === 'runs'">
          <div class="toolbar">
            <span class="toolbar-title">生成运行（共 {{ runs.length }} 个）</span>
            <div class="toolbar-actions">
              <el-button type="success" size="small" plain @click="triggerGenerate">⚡ 触发生成</el-button>
              <el-button type="primary" size="small" @click="openRunDialog()"><el-icon><Plus /></el-icon>新建运行</el-button>
            </div>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="runs.length === 0" class="empty-area"><div class="empty-icon">🏃</div><p>暂无生成运行</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>名称</th><th>状态</th><th>进度</th><th>创建时间</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in runs" :key="item.id">
                  <td class="td-name">{{ item.name }}</td>
                  <td><n-tag size="tiny" :bordered="false" :type="runStatusType(item.status)">{{ item.status || 'pending' }}</n-tag></td>
                  <td>{{ item.progress != null ? `${item.progress}%` : '--' }}</td>
                  <td>{{ formatTime(item.createdAt || item.created_at) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openRunDialog(item)">查看</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 预设 -->
        <template v-if="activeTab === 'presets'">
          <div class="toolbar">
            <span class="toolbar-title">预设（共 {{ list.length }} 个）</span>
            <el-button type="primary" size="small" @click="openGenericDialog()"><el-icon><Plus /></el-icon>添加预设</el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="list.length === 0" class="empty-area"><div class="empty-icon">⚙️</div><p>暂无预设</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>名称</th><th>描述</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in list" :key="item.id">
                  <td class="td-name">{{ item.name }}</td>
                  <td class="td-desc">{{ truncate(item.description, 80) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openGenericDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleGenericDelete(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 模板 -->
        <template v-if="activeTab === 'templates'">
          <div class="toolbar">
            <span class="toolbar-title">模板（共 {{ list.length }} 个）</span>
            <el-button type="primary" size="small" @click="openGenericDialog()"><el-icon><Plus /></el-icon>添加模板</el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="list.length === 0" class="empty-area"><div class="empty-icon">📝</div><p>暂无模板</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>名称</th><th>描述</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in list" :key="item.id">
                  <td class="td-name">{{ item.name }}</td>
                  <td class="td-desc">{{ truncate(item.description, 80) }}</td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openGenericDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleGenericDelete(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </main>
    </div>

    <!-- 运行弹窗 -->
    <el-dialog v-model="runDialogVisible" title="生成运行详情" width="560px" :close-on-click-modal="false" class="dark-dialog">
      <el-form :model="runFormData" label-position="top" class="dark-form">
        <el-form-item label="名称"><el-input v-model="runFormData.name" placeholder="运行名称" /></el-form-item>
        <el-form-item label="状态"><el-input v-model="runFormData.status" placeholder="pending" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="runDialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 预设/模板弹窗 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px" :close-on-click-modal="false" class="dark-dialog">
      <el-form :model="formData" label-position="top" class="dark-form">
        <el-form-item label="名称"><el-input v-model="formData.name" placeholder="名称" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="5" placeholder="描述" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleGenericSave">保存</el-button>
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
  plotGenerationRunsApi,
  plotGenerationPresetsApi,
  plotGenerationTemplatesApi,
} from '@/api/plot'

const router = useRouter()
const route = useRoute()
const novelId = route.params.novelId as string
const novelTitle = (route.query.title as string) || '小说详情'
const { bgCanvas } = useStarfield()

const tabs = [
  { key: 'runs', label: '生成运行' },
  { key: 'presets', label: '预设' },
  { key: 'templates', label: '模板' },
]
const activeTab = ref('runs')
const runs = ref<any[]>([])
const list = ref<any[]>([])
const loading = ref(false)
const dialogVisible = ref(false)
const dialogTitle = ref('')
const editingId = ref<string | null>(null)
const formData = reactive<Record<string, any>>({})

// 运行弹窗
const runDialogVisible = ref(false)
const runFormData = reactive<Record<string, any>>({})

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

const runStatusType = (s: string) => {
  const m: Record<string, string> = { completed: 'success', running: 'warning', failed: 'danger', pending: 'info' }
  return (m[s] || 'info') as any
}

const fetchRuns = async () => {
  loading.value = true
  try {
    const res = await plotGenerationRunsApi.listByNovel(novelId) as any
    runs.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载失败') }
  finally { loading.value = false }
}

const fetchGeneric = async () => {
  const api = activeTab.value === 'presets' ? plotGenerationPresetsApi : plotGenerationTemplatesApi
  loading.value = true
  try {
    const res = await api.listByNovel(novelId) as any
    list.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载失败') }
  finally { loading.value = false }
}

const fetchData = () => {
  if (activeTab.value === 'runs') fetchRuns()
  else fetchGeneric()
}

watch(activeTab, () => fetchData(), { immediate: true })

// 运行操作
const openRunDialog = (item?: any) => {
  Object.keys(runFormData).forEach(k => delete runFormData[k])
  if (item) Object.assign(runFormData, item)
  runDialogVisible.value = true
}

const triggerGenerate = async () => {
  try {
    await plotGenerationRunsApi.generate({ novelId })
    ElMessage.success('生成任务已触发')
    fetchRuns()
  } catch { ElMessage.error('触发生成失败') }
}

// 通用操作
const openGenericDialog = (item?: any) => {
  editingId.value = item?.id || null
  const label = activeTab.value === 'presets' ? '预设' : '模板'
  dialogTitle.value = item ? `编辑${label}` : `添加${label}`
  Object.keys(formData).forEach(k => delete formData[k])
  if (item) Object.assign(formData, item)
  dialogVisible.value = true
}

const handleGenericSave = async () => {
  const api = activeTab.value === 'presets' ? plotGenerationPresetsApi : plotGenerationTemplatesApi
  try {
    if (editingId.value) {
      await api.update(editingId.value, { ...formData })
      ElMessage.success('更新成功')
    } else {
      await api.create(novelId, { ...formData })
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    fetchGeneric()
  } catch { ElMessage.error('保存失败') }
}

const handleGenericDelete = async (id: string) => {
  const api = activeTab.value === 'presets' ? plotGenerationPresetsApi : plotGenerationTemplatesApi
  try {
    await ElMessageBox.confirm('确定删除吗？', '确认', { type: 'warning' })
    await api.delete(id)
    ElMessage.success('删除成功')
    fetchGeneric()
  } catch { /* cancelled */ }
}

const goBack = () => router.push(`/plot/novel/${novelId}`)
const goToList = () => router.push('/plot')
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss';

.toolbar-actions {
  display: flex;
  gap: 8px;
}
</style>
