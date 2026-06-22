<template>
  <el-dialog
    v-model="visible"
    title="导出小说"
    width="480px"
    :close-on-click-modal="false"
    class="dark-dialog export-dialog"
    @close="handleClose"
  >
    <div class="export-body">
      <!-- 格式选择 -->
      <div class="export-section">
        <label class="export-label">导出格式</label>
        <el-radio-group v-model="exportFormat" class="format-group">
          <el-radio-button
            v-for="fmt in formats"
            :key="fmt.key"
            :value="fmt.key"
          >
            <span class="fmt-icon">{{ fmt.icon }}</span>
            <span class="fmt-name">{{ fmt.label }}</span>
          </el-radio-button>
        </el-radio-group>
      </div>

      <!-- 导出选项 -->
      <div class="export-section" v-if="showOptions">
        <label class="export-label">导出选项</label>
        <el-checkbox-group v-model="exportOptions" class="options-group">
          <el-checkbox label="includeBible">包含世界观设定</el-checkbox>
          <el-checkbox label="includePlanning">包含故事规划</el-checkbox>
          <el-checkbox label="includeNotes">包含知识笔记</el-checkbox>
        </el-checkbox-group>
      </div>

      <!-- 进度指示 -->
      <div v-if="exporting" class="export-progress">
        <div class="progress-bar">
          <div class="progress-fill" :style="{ width: progress + '%' }"></div>
        </div>
        <p class="progress-text">{{ progressText }}</p>
      </div>
    </div>

    <template #footer>
      <div class="export-footer">
        <el-button @click="handleClose" :disabled="exporting">取消</el-button>
        <el-button
          v-if="!exportDone"
          type="primary"
          :loading="exporting"
          @click="handleExport"
          :disabled="exporting"
        >
          {{ exporting ? '导出中...' : '开始导出' }}
        </el-button>
        <el-button
          v-else
          type="success"
          @click="handleDownload"
        >
          下载文件
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { plotExportApi, downloadFile } from '@/api/plot/export'

interface Props {
  modelValue: boolean
  novelId: string
  novelTitle?: string
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'update:modelValue', val: boolean): void
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (val) => emit('update:modelValue', val),
})

const formats = [
  { key: 'docx', label: 'DOCX', icon: '📄', ext: '.docx' },
  { key: 'epub', label: 'EPUB', icon: '📖', ext: '.epub' },
  { key: 'pdf', label: 'PDF', icon: '📕', ext: '.pdf' },
  { key: 'outline', label: 'Markdown', icon: '📝', ext: '.md' },
  { key: 'bible', label: 'JSON', icon: '📦', ext: '.json' },
]

const exportFormat = ref('docx')
const exportOptions = ref<string[]>([])
const exporting = ref(false)
const exportDone = ref(false)
const progress = ref(0)
const progressText = ref('')
const resultBlob = ref<Blob | null>(null)
const resultFilename = ref('')

const showOptions = computed(() =>
  ['docx', 'epub', 'pdf'].includes(exportFormat.value)
)

const selectedFormat = computed(() =>
  formats.find(f => f.key === exportFormat.value) || formats[0]
)

const handleExport = async () => {
  exporting.value = true
  exportDone.value = false
  progress.value = 0
  progressText.value = '正在准备导出...'

  const options = {
    includeBible: exportOptions.value.includes('includeBible'),
    includePlanning: exportOptions.value.includes('includePlanning'),
  }

  try {
    // Simulate progress
    const progressTimer = setInterval(() => {
      if (progress.value < 90) {
        progress.value += Math.random() * 15 + 5
        if (progress.value > 90) progress.value = 90
        progressText.value = `正在生成 ${selectedFormat.value.label} 文件...`
      }
    }, 300)

    let response: any
    const novelId = props.novelId

    switch (exportFormat.value) {
      case 'docx':
        response = await plotExportApi.exportDocx(novelId, options)
        break
      case 'epub':
        response = await plotExportApi.exportEpub(novelId, options)
        break
      case 'pdf':
        response = await plotExportApi.exportPdf(novelId, options)
        break
      case 'outline':
        response = await plotExportApi.exportOutline(novelId)
        break
      case 'bible':
        response = await plotExportApi.exportBible(novelId)
        break
      default:
        throw new Error('不支持的导出格式')
    }

    clearInterval(progressTimer)
    progress.value = 100
    progressText.value = '导出完成！'

    const blob = response instanceof Blob ? response : new Blob([response], {
      type: exportFormat.value === 'json' ? 'application/json'
        : exportFormat.value === 'outline' ? 'text/markdown'
        : 'application/octet-stream',
    })
    resultBlob.value = blob
    resultFilename.value = `${props.novelTitle || '小说'}_${exportFormat.value}${selectedFormat.value.ext}`

    exportDone.value = true
    ElMessage.success('导出完成')
  } catch (err: any) {
    // Try to read blob error message
    if (err instanceof Blob) {
      try {
        const text = await err.text()
        ElMessage.error(text || '导出失败')
      } catch {
        ElMessage.error('导出失败')
      }
    } else {
      ElMessage.error('导出失败，请检查后端服务')
    }
    progress.value = 0
    progressText.value = ''
  } finally {
    exporting.value = false
  }
}

const handleDownload = () => {
  if (resultBlob.value) {
    downloadFile(resultBlob.value, resultFilename.value)
    handleClose()
  }
}

const handleClose = () => {
  if (!exporting.value) {
    visible.value = false
    exportDone.value = false
    progress.value = 0
    progressText.value = ''
    resultBlob.value = null
    exportFormat.value = 'docx'
    exportOptions.value = []
  }
}
</script>

<style scoped>
.export-dialog :deep(.el-dialog) {
  background: #111128 !important;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 16px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6);
}

.export-dialog :deep(.el-dialog__header) {
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  padding: 20px 24px;
}

.export-dialog :deep(.el-dialog__title) {
  color: #fff;
  font-weight: 500;
}

.export-dialog :deep(.el-dialog__body) {
  padding: 24px;
}

.export-dialog :deep(.el-dialog__footer) {
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  padding: 16px 24px;
}

.export-body {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.export-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.export-label {
  font-size: 14px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.7);
}

.format-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.format-group :deep(.el-radio-button__inner) {
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.1) !important;
  color: rgba(255, 255, 255, 0.6);
  border-radius: 8px !important;
  padding: 8px 16px;
  font-size: 13px;
  transition: all 0.2s;
}

.format-group :deep(.el-radio-button__original-radio:checked + .el-radio-button__inner) {
  background: rgba(6, 182, 212, 0.15);
  border-color: #06b6d4 !important;
  color: #06b6d4;
  box-shadow: 0 0 12px rgba(6, 182, 212, 0.2);
}

.fmt-icon {
  font-size: 16px;
}

.fmt-name {
  font-weight: 500;
}

.options-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.options-group :deep(.el-checkbox) {
  margin-right: 0;
}

.options-group :deep(.el-checkbox__label) {
  color: rgba(255, 255, 255, 0.6);
  font-size: 13px;
}

.options-group :deep(.el-checkbox__inner) {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.2);
}

.export-progress {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.progress-bar {
  width: 100%;
  height: 6px;
  background: rgba(255, 255, 255, 0.06);
  border-radius: 3px;
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #06b6d4, #10b981);
  border-radius: 3px;
  transition: width 0.3s ease;
}

.progress-text {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  text-align: center;
  margin: 0;
}

.export-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}
</style>
