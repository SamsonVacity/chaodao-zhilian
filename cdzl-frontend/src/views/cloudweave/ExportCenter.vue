<!--
  云织梦 — 导出中心
  完整导出功能：格式选择 → 章节选择 → 导出 → 下载
-->
<template>
  <div class="export-center">
    <h2 class="page-title">导出中心</h2>
    <p class="page-subtitle">选择导出格式，一键生成成品文件</p>

    <!-- 格式选择 -->
    <div class="format-grid">
      <div
        v-for="fmt in formats"
        :key="fmt.value"
        :class="['format-card', { active: selectedFormat === fmt.value }]"
        @click="selectedFormat = fmt.value"
      >
        <div class="format-icon" :style="{ background: fmt.gradient }">{{ fmt.icon }}</div>
        <div class="format-info">
          <h4>{{ fmt.label }}</h4>
          <p>{{ fmt.desc }}</p>
        </div>
      </div>
    </div>

    <!-- 导出配置 -->
    <div class="export-options" v-if="selectedFormat">
      <el-card shadow="never" class="options-card">
        <template #header>
          <div class="card-header">
            <span>导出配置</span>
            <el-tag size="small" type="info">{{ selectedFormat.toUpperCase() }}</el-tag>
          </div>
        </template>

        <!-- 章节选择 -->
        <el-form label-width="100px">
          <el-form-item label="选择章节">
            <div class="chapter-select">
              <el-checkbox
                v-model="selectAll"
                :indeterminate="isIndeterminate"
                @change="handleSelectAll"
              >全选 ({{ chapters.length }} 章)</el-checkbox>
              <el-divider style="margin: 8px 0" />
              <div class="chapter-list" v-loading="loadingChapters">
                <el-checkbox-group v-model="selectedChapterIds">
                  <el-checkbox
                    v-for="ch in chapters"
                    :key="ch.id"
                    :value="ch.id"
                    class="chapter-item"
                  >
                    <span class="chapter-num">{{ ch.chapterNumber || '?' }}</span>
                    <span class="chapter-title">{{ ch.title || '未命名章节' }}</span>
                    <span class="chapter-words">{{ ch.wordCount || 0 }} 字</span>
                  </el-checkbox>
                </el-checkbox-group>
                <el-empty v-if="!loadingChapters && chapters.length === 0" description="暂无章节" :image-size="60" />
              </div>
            </div>
          </el-form-item>

          <el-form-item label="作者署名">
            <el-input v-model="authorName" placeholder="可选，填入作者名" clearable style="max-width: 300px" />
          </el-form-item>
        </el-form>

        <!-- 导出按钮 -->
        <div class="export-actions">
          <div class="export-summary">
            已选 <strong>{{ selectedChapterIds.length }}</strong> 章，
            格式 <strong>{{ selectedFormat.toUpperCase() }}</strong>
          </div>
          <el-button
            type="primary"
            size="large"
            :loading="exporting"
            :disabled="selectedChapterIds.length === 0"
            @click="handleExport"
          >
            <el-icon><Download /></el-icon>
            {{ exporting ? '导出中...' : '开始导出' }}
          </el-button>
        </div>
      </el-card>
    </div>

    <!-- 导出历史 -->
    <div class="export-history">
      <div class="history-header">
        <h3>导出历史</h3>
        <el-button link type="primary" @click="loadHistory" :loading="loadingHistory">
          <el-icon><Refresh /></el-icon> 刷新
        </el-button>
      </div>
      <el-table :data="exportHistory" stripe empty-text="暂无导出记录" class="history-table" v-loading="loadingHistory">
        <el-table-column prop="format" label="格式" width="80">
          <template #default="{ row }">
            <el-tag size="small" :type="formatTagType(row.format)">{{ row.format?.toUpperCase() }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="fileSize" label="大小" width="100">
          <template #default="{ row }">{{ formatSize(row.fileSize) }}</template>
        </el-table-column>
        <el-table-column prop="createdAt" label="导出时间" width="180">
          <template #default="{ row }">{{ formatTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="120">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="handleDownload(row)">
              <el-icon><Download /></el-icon> 下载
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { Download, Refresh } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { createExportJob, getExportJobs, getChapters } from '@/api/cloudweave'

const route = useRoute()
const projectId = computed(() => route.params.projectId as string || route.params.id as string)

// === 格式 ===
const selectedFormat = ref('')
const formats = [
  { value: 'txt', label: 'TXT', desc: '纯文本格式，通用兼容', icon: '📝', gradient: 'linear-gradient(135deg, #10B981, #34D399)' },
  { value: 'epub', label: 'EPUB', desc: '电子书格式，适合阅读器', icon: '📱', gradient: 'linear-gradient(135deg, #6366F1, #818CF8)' },
  { value: 'pdf', label: 'PDF', desc: '排版固定，适合打印', icon: '📄', gradient: 'linear-gradient(135deg, #EF4444, #F87171)' },
]

// === 章节 ===
const chapters = ref<any[]>([])
const selectedChapterIds = ref<string[]>([])
const loadingChapters = ref(false)
const selectAll = computed({
  get: () => selectedChapterIds.value.length === chapters.value.length && chapters.value.length > 0,
  set: () => {},
})
const isIndeterminate = computed(() => {
  const sel = selectedChapterIds.value.length
  return sel > 0 && sel < chapters.value.length
})
const handleSelectAll = (val: boolean) => {
  selectedChapterIds.value = val ? chapters.value.map(c => c.id) : []
}

// === 导出 ===
const authorName = ref('')
const exporting = ref(false)

// === 历史 ===
const exportHistory = ref<any[]>([])
const loadingHistory = ref(false)

// === 加载章节 ===
const loadChapters = async () => {
  loadingChapters.value = true
  try {
    const res: any = await getChapters(projectId.value)
    chapters.value = Array.isArray(res) ? res : (res?.items || res?.data || [])
    // 默认全选
    selectedChapterIds.value = chapters.value.map(c => c.id)
  } catch (e) {
    chapters.value = []
  }
  loadingChapters.value = false
}

// === 加载历史 ===
const loadHistory = async () => {
  loadingHistory.value = true
  try {
    const res: any = await getExportJobs(projectId.value)
    exportHistory.value = Array.isArray(res) ? res : (res?.items || res?.data || [])
  } catch {
    exportHistory.value = []
  }
  loadingHistory.value = false
}

// === 导出 ===
const handleExport = async () => {
  if (!selectedFormat.value) {
    ElMessage.warning('请选择导出格式')
    return
  }
  if (selectedChapterIds.value.length === 0) {
    ElMessage.warning('请至少选择一个章节')
    return
  }
  exporting.value = true
  try {
    const result: any = await createExportJob(projectId.value, selectedFormat.value as any)
    ElMessage.success(`导出成功！共 ${result?.chapters || selectedChapterIds.value.length} 章`)
    // 刷新历史
    await loadHistory()
  } catch (e: any) {
    ElMessage.error(e?.message || '导出失败')
  }
  exporting.value = false
}

// === 下载 ===
const handleDownload = async (row: any) => {
  try {
    // 通过 fetch 下载文件
    const token = localStorage.getItem('token')
    const resp = await fetch(`/cloudweave-api/api/v1/projects/${projectId.value}/exports/${row.id}/download`, {
      headers: { 'Authorization': `Bearer ${token}` },
    })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ message: '下载失败' }))
      throw new Error(err.message)
    }
    const blob = await resp.blob()
    const ext = row.format === 'txt' ? '.txt' : row.format === 'epub' ? '.html' : '.html'
    const filename = `小说导出${ext}`
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    ElMessage.success('下载成功')
  } catch (e: any) {
    ElMessage.error(e?.message || '下载失败')
  }
}

// === 工具函数 ===
const formatSize = (bytes: number) => {
  if (!bytes) return '-'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}
const formatTime = (t: string) => {
  if (!t) return '-'
  return new Date(t).toLocaleString('zh-CN')
}
const formatTagType = (fmt: string) => {
  const map: Record<string, string> = { txt: 'success', epub: '', pdf: 'danger' }
  return map[fmt] || 'info'
}

// === 初始化 ===
onMounted(() => {
  loadChapters()
  loadHistory()
})
</script>

<style lang="scss" scoped>
.export-center {
  max-width: 900px;
  margin: 0 auto;
  padding: 32px 24px;
}

.page-title { font-size: 22px; font-weight: 600; color: #fff; margin: 0 0 6px; }
.page-subtitle { font-size: 14px; color: rgba(255, 255, 255, 0.45); margin: 0 0 32px; }

.format-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  margin-bottom: 32px;
}

.format-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 20px;
  display: flex;
  gap: 16px;
  cursor: pointer;
  transition: all 0.3s;

  &:hover { background: rgba(99, 102, 241, 0.06); border-color: rgba(99, 102, 241, 0.2); }
  &.active {
    background: rgba(99, 102, 241, 0.1);
    border-color: #6366F1;
    box-shadow: 0 0 20px rgba(99, 102, 241, 0.15);
  }
}

.format-icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  flex-shrink: 0;
}

.format-info {
  h4 { font-size: 15px; font-weight: 600; color: #fff; margin: 0 0 4px; }
  p { font-size: 13px; color: rgba(255, 255, 255, 0.5); margin: 0; }
}

.options-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  margin-bottom: 32px;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.chapter-select {
  width: 100%;
}

.chapter-list {
  max-height: 300px;
  overflow-y: auto;
  padding: 4px 0;
}

.chapter-item {
  display: flex;
  align-items: center;
  padding: 6px 0;
  width: 100%;

  .chapter-num {
    display: inline-block;
    width: 28px;
    height: 28px;
    line-height: 28px;
    text-align: center;
    background: rgba(99, 102, 241, 0.15);
    color: #818CF8;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    margin-right: 10px;
    flex-shrink: 0;
  }
  .chapter-title {
    flex: 1;
    color: rgba(255, 255, 255, 0.85);
    font-size: 14px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chapter-words {
    color: rgba(255, 255, 255, 0.4);
    font-size: 12px;
    margin-left: 12px;
    flex-shrink: 0;
  }
}

.export-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.export-summary {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.6);
  strong { color: #818CF8; }
}

.export-history {
  h3 { font-size: 16px; font-weight: 600; color: rgba(255, 255, 255, 0.85); margin: 0; }
}

.history-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.history-table {
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: rgba(255, 255, 255, 0.03);
  --el-table-row-hover-bg-color: rgba(99, 102, 241, 0.08);
  --el-table-border-color: rgba(255, 255, 255, 0.06);
  --el-table-text-color: rgba(255, 255, 255, 0.75);
  --el-table-header-text-color: rgba(255, 255, 255, 0.5);
}

@media (max-width: 767px) {
  .export-center { padding: 20px 16px; }
  .format-grid { grid-template-columns: 1fr; }
}
</style>
