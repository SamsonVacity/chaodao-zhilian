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
          <n-breadcrumb-item><span class="breadcrumb-current">自动推进</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">🚀 自动推进</h2>

        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">
            {{ t.label }}
          </button>
        </div>

        <!-- 任务 -->
        <template v-if="activeTab === 'tasks'">
          <div class="toolbar">
            <span class="toolbar-title">任务列表（共 {{ tasks.length }} 个）</span>
            <el-button type="primary" size="small" @click="openTaskDialog()"><el-icon><Plus /></el-icon>添加任务</el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="tasks.length === 0" class="empty-area"><div class="empty-icon">📋</div><p>暂无任务</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>名称</th><th>类型</th><th>状态</th><th>优先级</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in tasks" :key="item.id">
                  <td class="td-name">{{ item.name }}</td>
                  <td><n-tag size="tiny" :bordered="false" type="info">{{ item.type || '--' }}</n-tag></td>
                  <td><n-tag size="tiny" :bordered="false" :type="statusType(item.status)">{{ item.status || 'pending' }}</n-tag></td>
                  <td><n-tag size="tiny" :bordered="false" :type="priorityType(item.priority)">{{ item.priority || 'normal' }}</n-tag></td>
                  <td class="td-actions">
                    <el-button size="small" text type="success" @click="executeTask(item.id)">执行</el-button>
                    <el-button size="small" text type="primary" @click="openTaskDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDeleteTask(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 运行日志 -->
        <template v-if="activeTab === 'logs'">
          <div class="toolbar">
            <span class="toolbar-title">日志查看</span>
          </div>
          <div class="log-filter">
            <el-input v-model="logTaskId" placeholder="输入任务 ID 查询日志" size="small" style="max-width:300px" @keyup.enter="fetchLogs" />
            <el-button type="primary" size="small" @click="fetchLogs" :disabled="!logTaskId">查询</el-button>
          </div>
          <div v-if="logsLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="!logTaskId" class="empty-area"><div class="empty-icon">📜</div><p>请输入任务 ID 查看日志</p></div>
          <div v-else-if="logs.length === 0" class="empty-area"><div class="empty-icon">📜</div><p>暂无日志</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>时间</th><th>级别</th><th>消息</th></tr></thead>
              <tbody>
                <tr v-for="item in logs" :key="item.id">
                  <td>{{ formatTime(item.createdAt || item.created_at) }}</td>
                  <td><n-tag size="tiny" :bordered="false" :type="logLevelType(item.level)">{{ item.level || 'info' }}</n-tag></td>
                  <td class="td-desc">{{ item.message }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>

        <!-- 调度 -->
        <template v-if="activeTab === 'schedules'">
          <div class="toolbar">
            <span class="toolbar-title">调度列表（共 {{ schedules.length }} 个）</span>
            <el-button type="primary" size="small" @click="openScheduleDialog()"><el-icon><Plus /></el-icon>添加调度</el-button>
          </div>
          <div v-if="loading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="schedules.length === 0" class="empty-area"><div class="empty-icon">⏰</div><p>暂无调度</p></div>
          <div v-else class="data-table-wrapper">
            <table class="data-table">
              <thead><tr><th>名称</th><th>Cron</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>
                <tr v-for="item in schedules" :key="item.id">
                  <td class="td-name">{{ item.name }}</td>
                  <td><code class="cron-code">{{ item.cron || item.schedule || '--' }}</code></td>
                  <td><n-tag size="tiny" :bordered="false" :type="item.enabled ? 'success' : 'info'">{{ item.enabled ? '启用' : '停用' }}</n-tag></td>
                  <td class="td-actions">
                    <el-button size="small" text type="primary" @click="openScheduleDialog(item)">编辑</el-button>
                    <el-button size="small" text type="danger" @click="handleDeleteSchedule(item.id)">删除</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </main>
    </div>

    <!-- 任务弹窗 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px" :close-on-click-modal="false" class="dark-dialog">
      <el-form :model="formData" label-position="top" class="dark-form">
        <template v-if="activeTab === 'tasks'">
          <el-form-item label="名称"><el-input v-model="formData.name" placeholder="任务名称" /></el-form-item>
          <el-form-item label="类型"><el-input v-model="formData.type" placeholder="如：章节生成、大纲规划" /></el-form-item>
          <el-form-item label="优先级"><el-select v-model="formData.priority" placeholder="选择优先级" style="width:100%">
            <el-option label="低" value="low" /><el-option label="正常" value="normal" /><el-option label="高" value="high" /><el-option label="紧急" value="urgent" />
          </el-select></el-form-item>
          <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="4" placeholder="任务描述" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'schedules'">
          <el-form-item label="名称"><el-input v-model="formData.name" placeholder="调度名称" /></el-form-item>
          <el-form-item label="Cron 表达式"><el-input v-model="formData.cron" placeholder="如：0 */6 * * *" /></el-form-item>
          <el-form-item label="启用"><el-switch v-model="formData.enabled" /></el-form-item>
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
  plotAutopilotTasksApi,
  plotAutopilotLogsApi,
  plotAutopilotSchedulesApi,
} from '@/api/plot'

const router = useRouter()
const route = useRoute()
const novelId = route.params.novelId as string
const novelTitle = (route.query.title as string) || '小说详情'
const { bgCanvas } = useStarfield()

const tabs = [
  { key: 'tasks', label: '任务' },
  { key: 'logs', label: '运行日志' },
  { key: 'schedules', label: '调度' },
]
const activeTab = ref('tasks')
const tasks = ref<any[]>([])
const logs = ref<any[]>([])
const schedules = ref<any[]>([])
const loading = ref(false)
const logsLoading = ref(false)
const logTaskId = ref('')
const dialogVisible = ref(false)
const dialogTitle = ref('')
const editingId = ref<string | null>(null)
const formData = reactive<Record<string, any>>({})

const formatTime = (dateStr?: string) => {
  if (!dateStr) return '--'
  const d = new Date(dateStr)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const statusType = (s: string) => {
  const m: Record<string, string> = { completed: 'success', running: 'warning', failed: 'danger', pending: 'info' }
  return (m[s] || 'info') as any
}
const priorityType = (p: string) => {
  const m: Record<string, string> = { urgent: 'danger', high: 'warning', normal: 'info', low: 'default' }
  return (m[p] || 'info') as any
}
const logLevelType = (l: string) => {
  const m: Record<string, string> = { error: 'danger', warn: 'warning', info: 'info', debug: 'default' }
  return (m[l] || 'info') as any
}

const fetchTasks = async () => {
  loading.value = true
  try {
    const res = await plotAutopilotTasksApi.listByNovel(novelId) as any
    tasks.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载任务失败') }
  finally { loading.value = false }
}

const fetchSchedules = async () => {
  loading.value = true
  try {
    const res = await plotAutopilotSchedulesApi.listByNovel(novelId) as any
    schedules.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载调度失败') }
  finally { loading.value = false }
}

const fetchLogs = async () => {
  if (!logTaskId.value) return
  logsLoading.value = true
  try {
    const res = await plotAutopilotLogsApi.listByTask(logTaskId.value) as any
    logs.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载日志失败') }
  finally { logsLoading.value = false }
}

const fetchData = () => {
  if (activeTab.value === 'tasks') fetchTasks()
  else if (activeTab.value === 'schedules') fetchSchedules()
}

watch(activeTab, () => fetchData(), { immediate: true })

const openTaskDialog = (item?: any) => {
  editingId.value = item?.id || null
  dialogTitle.value = item ? '编辑任务' : '添加任务'
  Object.keys(formData).forEach(k => delete formData[k])
  if (item) Object.assign(formData, item)
  activeTab.value = 'tasks'
  dialogVisible.value = true
}

const openScheduleDialog = (item?: any) => {
  editingId.value = item?.id || null
  dialogTitle.value = item ? '编辑调度' : '添加调度'
  Object.keys(formData).forEach(k => delete formData[k])
  if (item) Object.assign(formData, item)
  activeTab.value = 'schedules'
  dialogVisible.value = true
}

const handleSave = async () => {
  try {
    if (activeTab.value === 'tasks') {
      if (editingId.value) {
        await plotAutopilotTasksApi.update(editingId.value, { ...formData })
      } else {
        await plotAutopilotTasksApi.create({ ...formData, novelId })
      }
    } else if (activeTab.value === 'schedules') {
      if (editingId.value) {
        await plotAutopilotSchedulesApi.update(editingId.value, { ...formData })
      } else {
        await plotAutopilotSchedulesApi.create({ ...formData, novelId })
      }
    }
    ElMessage.success('保存成功')
    dialogVisible.value = false
    fetchData()
  } catch { ElMessage.error('保存失败') }
}

const executeTask = async (id: string) => {
  try {
    await plotAutopilotTasksApi.execute(id)
    ElMessage.success('任务执行已触发')
    fetchTasks()
  } catch { ElMessage.error('执行失败') }
}

const handleDeleteTask = async (id: string) => {
  try {
    await ElMessageBox.confirm('确定删除此任务吗？', '确认', { type: 'warning' })
    await plotAutopilotTasksApi.delete(id)
    ElMessage.success('删除成功')
    fetchTasks()
  } catch { /* cancelled */ }
}

const handleDeleteSchedule = async (id: string) => {
  try {
    await ElMessageBox.confirm('确定删除此调度吗？', '确认', { type: 'warning' })
    await plotAutopilotSchedulesApi.delete(id)
    ElMessage.success('删除成功')
    fetchSchedules()
  } catch { /* cancelled */ }
}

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

.cron-code {
  background: rgba(6, 182, 212, 0.1);
  padding: 2px 8px;
  border-radius: 4px;
  font-family: 'Consolas', monospace;
  color: #06b6d4;
  font-size: 12px;
}
</style>
