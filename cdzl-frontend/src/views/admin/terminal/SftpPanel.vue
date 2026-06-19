<!--
  SFTP 文件管理面板
  支持浏览、上传、下载、删除、重命名、拖拽上传
-->
<template>
  <div
    class="sftp-panel"
    @dragover.prevent="onDragOver"
    @dragenter.prevent="onDragEnter"
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <!-- 拖拽上传覆盖层 -->
    <div v-if="isDragging" class="sftp-drop-overlay">
      <el-icon :size="48" color="#A5B4FC"><Upload /></el-icon>
      <p>拖拽文件到此处上传</p>
    </div>

    <!-- 顶部工具栏 -->
    <div class="sftp-toolbar">
      <div class="sftp-breadcrumb">
        <el-icon class="sftp-icon"><Folder /></el-icon>
        <template v-for="(seg, i) in pathSegments" :key="i">
          <span
            class="sftp-crumb"
            :class="{ active: i === pathSegments.length - 1 }"
            @click="navigateTo(pathSegments.slice(0, i + 1).join('/') || '/')"
          >
            {{ seg || '/' }}
          </span>
          <span v-if="i < pathSegments.length - 1" class="sftp-sep">/</span>
        </template>
      </div>
      <div class="sftp-actions">
        <el-tooltip content="上传文件">
          <el-button size="small" circle @click="triggerUpload">
            <el-icon><Upload /></el-icon>
          </el-button>
        </el-tooltip>
        <el-tooltip content="下载文件" v-if="selectedFile">
          <el-button size="small" circle @click="downloadSelectedFile">
            <el-icon><Download /></el-icon>
          </el-button>
        </el-tooltip>
        <el-tooltip content="刷新">
          <el-button size="small" circle @click="fetchList">
            <el-icon><Refresh /></el-icon>
          </el-button>
        </el-tooltip>
        <el-tooltip content="新建文件夹">
          <el-button size="small" circle @click="showNewFolderDialog = true">
            <el-icon><FolderAdd /></el-icon>
          </el-button>
        </el-tooltip>
      </div>
      <input
        ref="fileInputRef"
        type="file"
        multiple
        style="display: none"
        @change="handleFileUpload"
      />
    </div>

    <!-- 文件列表 -->
    <div class="sftp-filelist" v-loading="loading">
      <!-- 返回上级 -->
      <div
        v-if="currentPath !== '/'"
        class="sftp-row sftp-row-parent"
        @dblclick="goUp"
      >
        <div class="sftp-cell-name">
          <el-icon class="sftp-file-icon sftp-folder-icon"><Folder /></el-icon>
          <span>..</span>
        </div>
        <div class="sftp-cell-size">-</div>
        <div class="sftp-cell-mode">-</div>
        <div class="sftp-cell-mtime">-</div>
        <div class="sftp-cell-actions"></div>
      </div>

      <div
        v-for="item in files"
        :key="item.name"
        class="sftp-row"
        :class="{ selected: selectedFile === item.name }"
        @click="selectedFile = item.name"
        @dblclick="item.is_dir ? navigateTo(joinPath(currentPath, item.name)) : null"
      >
        <div class="sftp-cell-name">
          <el-icon
            class="sftp-file-icon"
            :class="item.is_dir ? 'sftp-folder-icon' : item.is_link ? 'sftp-link-icon' : 'sftp-file-icon-file'"
          >
            <Folder v-if="item.is_dir" />
            <Document v-else />
          </el-icon>
          <span class="sftp-filename">{{ item.name }}</span>
          <el-tag v-if="item.is_link" size="small" type="info" class="sftp-link-tag">link</el-tag>
        </div>
        <div class="sftp-cell-size">{{ item.is_dir ? '-' : item.size_str }}</div>
        <div class="sftp-cell-mode">{{ item.mode_str || '-' }}</div>
        <div class="sftp-cell-mtime">{{ formatTime(item.mtime) }}</div>
        <div class="sftp-cell-actions">
          <el-dropdown trigger="click" @command="(cmd: string) => handleFileCommand(cmd, item)">
            <el-icon class="sftp-more-btn" @click.stop><MoreFilled /></el-icon>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-if="!item.is_dir" command="view">
                  <el-icon><View /></el-icon>查看
                </el-dropdown-item>
                <el-dropdown-item v-if="!item.is_dir" command="download">
                  <el-icon><Download /></el-icon>下载
                </el-dropdown-item>
                <el-dropdown-item command="rename">
                  <el-icon><Edit /></el-icon>重命名
                </el-dropdown-item>
                <el-dropdown-item command="chmod">
                  <el-icon><Lock /></el-icon>修改权限
                </el-dropdown-item>
                <el-dropdown-item divided command="delete" class="danger-item">
                  <el-icon><Delete /></el-icon>删除
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </div>

      <!-- 空目录 -->
      <div v-if="!loading && files.length === 0" class="sftp-empty">
        <el-icon :size="40" color="rgba(255,255,255,0.15)"><Folder /></el-icon>
        <p>空目录</p>
      </div>
    </div>

    <!-- 上传进度 -->
    <div v-if="uploading" class="sftp-upload-progress">
      <el-progress :percentage="uploadProgress" :stroke-width="4" />
      <span>上传中...</span>
    </div>

    <!-- 底部状态 -->
    <div class="sftp-status">
      <span>{{ files.length }} 项</span>
      <span v-if="selectedFile">{{ selectedFile }}</span>
    </div>

    <!-- 重命名弹窗 -->
    <el-dialog v-model="showRenameDialog" title="重命名" width="400px" class="sftp-dialog">
      <el-input v-model="renameValue" placeholder="新名称" @keyup.enter="doRename" />
      <template #footer>
        <el-button @click="showRenameDialog = false">取消</el-button>
        <el-button type="primary" @click="doRename" :loading="operating">确定</el-button>
      </template>
    </el-dialog>

    <!-- 修改权限弹窗 -->
    <el-dialog v-model="showChmodDialog" title="修改权限" width="400px" class="sftp-dialog">
      <el-input
        v-model="chmodValue"
        placeholder="八进制权限，如 755"
        maxlength="3"
        @keyup.enter="doChmod"
      />
      <div class="chmod-hint">常用: 755 (rwxr-xr-x) · 644 (rw-r--r--) · 700 (rwx------)</div>
      <template #footer>
        <el-button @click="showChmodDialog = false">取消</el-button>
        <el-button type="primary" @click="doChmod" :loading="operating">确定</el-button>
      </template>
    </el-dialog>

    <!-- 新建文件夹弹窗 -->
    <el-dialog v-model="showNewFolderDialog" title="新建文件夹" width="400px" class="sftp-dialog">
      <el-input v-model="newFolderName" placeholder="文件夹名称" @keyup.enter="doNewFolder" />
      <template #footer>
        <el-button @click="showNewFolderDialog = false">取消</el-button>
        <el-button type="primary" @click="doNewFolder" :loading="operating">创建</el-button>
      </template>
    </el-dialog>

    <!-- 文件预览弹窗 -->
    <el-dialog
      v-model="showPreviewDialog"
      :title="previewFileName"
      width="70%"
      class="sftp-dialog preview-dialog"
      destroy-on-close
    >
      <div v-loading="previewLoading" class="preview-content">
        <div v-if="previewError" class="preview-error">
          <el-icon :size="48"><Document /></el-icon>
          <p>{{ previewError }}</p>
        </div>
        <!-- 文本编辑器 -->
        <textarea
          v-else-if="isEditing"
          v-model="editContent"
          class="preview-editor"
          spellcheck="false"
        ></textarea>
        <!-- 文本预览 -->
        <pre v-else-if="previewCategory === 'text' && previewContent" class="preview-code">{{ previewContent }}</pre>
        <!-- 图片预览 -->
        <div v-else-if="previewCategory === 'image' && previewContent" class="preview-media-wrap">
          <img :src="previewContent" :alt="previewFileName" class="preview-image" />
        </div>
        <!-- PDF 预览 -->
        <div v-else-if="previewCategory === 'pdf' && previewContent" class="preview-media-wrap">
          <iframe :src="previewContent" class="preview-pdf" frameborder="0"></iframe>
        </div>
        <!-- 视频预览 -->
        <div v-else-if="previewCategory === 'video' && previewContent" class="preview-media-wrap">
          <video :src="previewContent" controls class="preview-video">
            您的浏览器不支持视频播放
          </video>
        </div>
        <!-- 音频预览 -->
        <div v-else-if="previewCategory === 'audio' && previewContent" class="preview-media-wrap">
          <div class="preview-audio-info">
            <el-icon :size="48" color="#A5B4FC"><Document /></el-icon>
            <p>{{ previewFileName }}</p>
          </div>
          <audio :src="previewContent" controls class="preview-audio">
            您的浏览器不支持音频播放
          </audio>
        </div>
        <div v-else-if="!previewLoading" class="preview-empty">
          <p>文件内容为空</p>
        </div>
      </div>
      <template #footer>
        <div class="preview-footer">
          <div class="preview-footer-left">
            <el-button v-if="!previewError && !isEditing && previewCategory === 'text'" type="primary" @click="startEdit">
              <el-icon><Edit /></el-icon> 编辑
            </el-button>
          </div>
          <div class="preview-footer-right">
            <el-button v-if="isEditing" @click="cancelEdit">取消</el-button>
            <el-button v-if="isEditing" type="primary" :loading="saving" @click="saveFile">
              <el-icon><Check /></el-icon> 保存
            </el-button>
            <el-button @click="showPreviewDialog = false">关闭</el-button>
          </div>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import {
  Folder, Document, Upload, Download, Refresh, MoreFilled,
  Edit, Delete, Lock, FolderAdd, View, Check
} from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { parseApiError } from '@/utils/api-error'
import axios from 'axios'
import {
  sftpList, sftpUpload, sftpDelete, sftpRename, sftpChmod, sftpMkdir, sftpRead, sftpWrite,
  type SftpEntry
} from '@/api/terminal'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{
  hostId: string
}>()

const loading = ref(false)
const operating = ref(false)
const files = ref<SftpEntry[]>([])
const currentPath = ref('/')
const selectedFile = ref('')
const isDragging = ref(false)
const uploading = ref(false)
const uploadProgress = ref(0)

const fileInputRef = ref<HTMLInputElement>()
const showRenameDialog = ref(false)
const showChmodDialog = ref(false)
const showNewFolderDialog = ref(false)
const renameValue = ref('')
const chmodValue = ref('')
const newFolderName = ref('')
const renameTarget = ref('')
const chmodTarget = ref('')

// 文件预览相关
const showPreviewDialog = ref(false)
const previewFileName = ref('')
const previewContent = ref('')
const previewLoading = ref(false)
const previewError = ref('')
const isEditing = ref(false)
const editContent = ref('')
const saving = ref(false)
const previewCategory = ref<'text' | 'image' | 'pdf' | 'video' | 'audio' | 'binary'>('text')
const previewMimeType = ref('')

const pathSegments = computed(() => {
  const parts = currentPath.value.split('/').filter(Boolean)
  return ['/', ...parts]
})

const joinPath = (base: string, name: string) => {
  return base === '/' ? `/${name}` : `${base}/${name}`
}

const formatTime = (mtime: string | null) => {
  if (!mtime) return '-'
  try {
    const d = new Date(mtime)
    return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  } catch {
    return mtime
  }
}

const fetchList = async () => {
  loading.value = true
  try {
    const res = await sftpList(props.hostId, currentPath.value)
    files.value = res.data
    currentPath.value = res.path
  } catch (err: any) {
    ElMessage.error(parseApiError(err) || '加载失败')
    files.value = []
  } finally {
    loading.value = false
  }
}

const navigateTo = (path: string) => {
  currentPath.value = path
  selectedFile.value = ''
  fetchList()
}

const goUp = () => {
  const parts = currentPath.value.split('/').filter(Boolean)
  parts.pop()
  navigateTo('/' + parts.join('/'))
}

// ========== Upload ==========
const triggerUpload = () => {
  fileInputRef.value?.click()
}

const downloadSelectedFile = async () => {
  if (!selectedFile.value) return
  const item = files.value.find(f => f.name === selectedFile.value)
  if (item && !item.is_dir) {
    await downloadFile(item)
  }
}

const handleFileUpload = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const fileList = input.files
  if (!fileList || fileList.length === 0) return
  await uploadFiles(Array.from(fileList))
  input.value = ''
}

const uploadFiles = async (fileList: File[]) => {
  uploading.value = true
  uploadProgress.value = 0
  const total = fileList.length
  let completed = 0

  for (const file of fileList) {
    try {
      await sftpUpload(props.hostId, currentPath.value, file)
      completed++
      uploadProgress.value = Math.round((completed / total) * 100)
      ElMessage.success(`已上传 ${file.name}`)
    } catch {
      ElMessage.error(`上传 ${file.name} 失败`)
    }
  }

  uploading.value = false
  uploadProgress.value = 0
  fetchList()
}

// ========== Drag & Drop ==========
let dragCounter = 0

const onDragOver = (e: DragEvent) => {
  e.dataTransfer!.dropEffect = 'copy'
}

const onDragEnter = () => {
  dragCounter++
  isDragging.value = true
}

const onDragLeave = () => {
  dragCounter--
  if (dragCounter <= 0) {
    isDragging.value = false
    dragCounter = 0
  }
}

const onDrop = async (e: DragEvent) => {
  isDragging.value = false
  dragCounter = 0

  const droppedFiles = e.dataTransfer?.files
  if (!droppedFiles || droppedFiles.length === 0) return

  await uploadFiles(Array.from(droppedFiles))
}

// ========== Download with Auth ==========
const downloadFile = async (item: SftpEntry) => {
  const fullPath = joinPath(currentPath.value, item.name)
  const metricsBase = import.meta.env.VITE_METRICS_API_URL || '/metrics-api'
  const url = `${metricsBase}/api/sftp/${props.hostId}/download?path=${encodeURIComponent(fullPath)}`

  try {
    const authStore = useAuthStore()
    const response = await axios.get(url, {
      responseType: 'blob',
      headers: { Authorization: `Bearer ${authStore.token}` },
    })

    const blobUrl = window.URL.createObjectURL(response.data)
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = item.name
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.URL.revokeObjectURL(blobUrl)
  } catch (err: any) {
    ElMessage.error(`下载失败: ${parseApiError(err) || '未知错误'}`)
  }
}

// ========== View File ==========
const viewFile = async (item: SftpEntry) => {
  const fullPath = joinPath(currentPath.value, item.name)
  previewFileName.value = item.name
  previewContent.value = ''
  previewError.value = ''
  isEditing.value = false
  editContent.value = ''
  previewLoading.value = true
  previewCategory.value = 'text'
  previewMimeType.value = ''
  showPreviewDialog.value = true

  try {
    const result = await sftpRead(props.hostId, fullPath)
    if (result.error === 'file_too_large') {
      const sizeMB = Math.round((result.size || 0) / (1024 * 1024))
      previewError.value = `文件过大（${sizeMB} MB），无法预览。最大支持 10MB。`
    } else if (result.error === 'binary_file') {
      const sizeKB = Math.round((result.size || 0) / 1024)
      previewError.value = `二进制文件（${sizeKB} KB），无法预览。`
    } else if (result.error === 'decode_error') {
      previewError.value = '文件编码无法识别，无法预览。'
    } else if (result.content !== undefined) {
      previewCategory.value = result.category || 'text'
      previewMimeType.value = result.mime_type || ''

      if (result.category === 'text') {
        previewContent.value = result.content
        editContent.value = result.content
      } else if (result.category === 'image') {
        previewContent.value = `data:${result.mime_type};base64,${result.content}`
      } else if (result.category === 'pdf') {
        previewContent.value = `data:application/pdf;base64,${result.content}`
      } else if (result.category === 'video') {
        previewContent.value = `data:${result.mime_type};base64,${result.content}`
      } else if (result.category === 'audio') {
        previewContent.value = `data:${result.mime_type};base64,${result.content}`
      }
    } else {
      previewError.value = '读取文件失败。'
    }
  } catch (err: any) {
    previewError.value = `读取失败: ${parseApiError(err) || '未知错误'}`
  } finally {
    previewLoading.value = false
  }
}

const startEdit = () => {
  editContent.value = previewContent.value
  isEditing.value = true
}

const cancelEdit = () => {
  editContent.value = previewContent.value
  isEditing.value = false
}

const saveFile = async () => {
  const fullPath = joinPath(currentPath.value, previewFileName.value)
  saving.value = true
  try {
    await sftpWrite(props.hostId, fullPath, editContent.value)
    previewContent.value = editContent.value
    isEditing.value = false
    ElMessage.success('文件已保存')
  } catch (err: any) {
    ElMessage.error(`保存失败: ${parseApiError(err) || '未知错误'}`)
  } finally {
    saving.value = false
  }
}

// ========== File Commands ==========
const handleFileCommand = async (cmd: string, item: SftpEntry) => {
  const fullPath = joinPath(currentPath.value, item.name)
  if (cmd === 'view') {
    await viewFile(item)
  } else if (cmd === 'download') {
    await downloadFile(item)
  } else if (cmd === 'delete') {
    try {
      await ElMessageBox.confirm(`确定删除「${item.name}」吗？`, '删除文件', { type: 'warning' })
      await sftpDelete(props.hostId, fullPath)
      ElMessage.success('已删除')
      fetchList()
    } catch (e: any) {
      if (e !== 'cancel' && e?.message) {
        ElMessage.error(`删除失败: ${parseApiError(e)}`)
      }
    }
  } else if (cmd === 'rename') {
    renameTarget.value = fullPath
    renameValue.value = item.name
    showRenameDialog.value = true
  } else if (cmd === 'chmod') {
    chmodTarget.value = fullPath
    chmodValue.value = item.mode ? String(item.mode & 0o777).padStart(3, '0') : '644'
    showChmodDialog.value = true
  }
}

const doRename = async () => {
  if (!renameValue.value.trim()) return
  operating.value = true
  try {
    const dir = renameTarget.value.substring(0, renameTarget.value.lastIndexOf('/'))
    const newPath = dir + '/' + renameValue.value.trim()
    await sftpRename(props.hostId, renameTarget.value, newPath)
    ElMessage.success('已重命名')
    showRenameDialog.value = false
    fetchList()
  } catch (e: any) {
    ElMessage.error(`重命名失败: ${parseApiError(e) || '未知错误'}`)
  } finally {
    operating.value = false
  }
}

const doChmod = async () => {
  if (!/^[0-7]{3}$/.test(chmodValue.value)) {
    ElMessage.error('请输入有效的三位八进制权限 (如 755)')
    return
  }
  const mode = parseInt(chmodValue.value, 8)
  operating.value = true
  try {
    await sftpChmod(props.hostId, chmodTarget.value, mode)
    ElMessage.success('权限已修改')
    showChmodDialog.value = false
    fetchList()
  } catch (e: any) {
    ElMessage.error(`修改权限失败: ${parseApiError(e) || '未知错误'}`)
  } finally {
    operating.value = false
  }
}

const doNewFolder = async () => {
  if (!newFolderName.value.trim()) return
  operating.value = true
  try {
    const dirPath = joinPath(currentPath.value, newFolderName.value.trim())
    await sftpMkdir(props.hostId, dirPath)
    ElMessage.success('文件夹已创建')
    showNewFolderDialog.value = false
    newFolderName.value = ''
    fetchList()
  } catch (e: any) {
    ElMessage.error(`创建失败: ${parseApiError(e) || '未知错误'}`)
  } finally {
    operating.value = false
  }
}

watch(() => props.hostId, () => {
  currentPath.value = '/'
  fetchList()
})

onMounted(() => {
  if (props.hostId) fetchList()
})
</script>

<style lang="scss" scoped>
.sftp-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #0A0A1A;
  position: relative;
}

.sftp-drop-overlay {
  position: absolute;
  inset: 0;
  z-index: 100;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: rgba(10, 10, 26, 0.9);
  border: 2px dashed rgba(99, 102, 241, 0.5);
  border-radius: 8px;

  p {
    color: rgba(255, 255, 255, 0.6);
    font-size: 14px;
    margin: 0;
  }
}

.sftp-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  gap: 12px;
}

.sftp-breadcrumb {
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
  overflow-x: auto;
  white-space: nowrap;
  flex: 1;
  min-width: 0;

  &::-webkit-scrollbar { height: 0; }
}

.sftp-icon {
  margin-right: 6px;
  color: rgba(255, 255, 255, 0.3);
}

.sftp-crumb {
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
  transition: all 0.15s;

  &:hover { background: rgba(255, 255, 255, 0.06); color: rgba(255, 255, 255, 0.8); }
  &.active { color: rgba(255, 255, 255, 0.85); font-weight: 500; }
}

.sftp-sep { opacity: 0.3; margin: 0 1px; }

.sftp-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;

  .el-button {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(255, 255, 255, 0.1);
    color: rgba(255, 255, 255, 0.6);

    &:hover {
      background: rgba(99, 102, 241, 0.15);
      border-color: rgba(99, 102, 241, 0.3);
      color: #A5B4FC;
    }
  }
}

.sftp-filelist {
  flex: 1;
  overflow-y: auto;
  padding: 4px 0;

  &::-webkit-scrollbar { width: 4px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.1); border-radius: 2px; }
}

.sftp-row {
  display: flex;
  align-items: center;
  padding: 8px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  cursor: pointer;
  transition: all 0.15s;

  &:hover {
    background: rgba(255, 255, 255, 0.04);
  }

  &.selected {
    background: rgba(99, 102, 241, 0.1);
    border-color: rgba(99, 102, 241, 0.15);
  }

  &.sftp-row-parent {
    color: rgba(255, 255, 255, 0.4);
  }
}

.sftp-cell-name {
  flex: 2;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sftp-filename {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.8);
}

.sftp-cell-size { flex: 1; font-size: 12px; color: rgba(255, 255, 255, 0.4); }
.sftp-cell-mode { flex: 1; font-size: 12px; color: rgba(255, 255, 255, 0.35); font-family: monospace; }
.sftp-cell-mtime { flex: 1; font-size: 12px; color: rgba(255, 255, 255, 0.35); }
.sftp-cell-actions { width: 40px; text-align: center; flex-shrink: 0; }

.sftp-file-icon { font-size: 16px; flex-shrink: 0; }
.sftp-folder-icon { color: #FBBF24; }
.sftp-file-icon-file { color: rgba(255, 255, 255, 0.35); }
.sftp-link-icon { color: #22D3EE; }

.sftp-link-tag {
  font-size: 10px;
  padding: 0 4px;
  height: 16px;
  line-height: 14px;
}

.sftp-more-btn {
  opacity: 0;
  transition: opacity 0.15s;
  color: rgba(255, 255, 255, 0.4);
  cursor: pointer;
  padding: 4px;

  &:hover { color: rgba(255, 255, 255, 0.8); }
}

.sftp-row:hover .sftp-more-btn { opacity: 1; }

.sftp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
  gap: 8px;

  p { color: rgba(255, 255, 255, 0.3); font-size: 13px; margin: 0; }
}

.sftp-upload-progress {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 16px;
  background: rgba(0, 0, 0, 0.3);
  border-top: 1px solid rgba(255, 255, 255, 0.06);

  .el-progress { flex: 1; }
  span { font-size: 12px; color: rgba(255, 255, 255, 0.5); white-space: nowrap; }
}

.sftp-status {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 6px 16px;
  background: rgba(0, 0, 0, 0.3);
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
}

.danger-item { color: #F87171 !important; }

.chmod-hint {
  margin-top: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.35);
}

.preview-dialog {
  :deep(.el-dialog) {
    max-height: 80vh;
  }
}

.preview-content {
  min-height: 200px;
  max-height: 60vh;
  overflow: auto;
}

.preview-code {
  font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.85);
  background: rgba(0, 0, 0, 0.3);
  padding: 16px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.06);
  margin: 0;
  white-space: pre-wrap;
  word-break: break-all;
  overflow-x: auto;
}

.preview-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
  gap: 12px;
  color: rgba(255, 255, 255, 0.5);

  p {
    margin: 0;
    font-size: 14px;
    text-align: center;
  }
}

.preview-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px;
  color: rgba(255, 255, 255, 0.35);
  font-size: 14px;
}

.preview-media-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 200px;
  max-height: 60vh;
  overflow: auto;
}

.preview-image {
  max-width: 100%;
  max-height: 60vh;
  object-fit: contain;
  border-radius: 8px;
}

.preview-pdf {
  width: 100%;
  height: 60vh;
  border-radius: 8px;
}

.preview-video {
  max-width: 100%;
  max-height: 60vh;
  border-radius: 8px;
}

.preview-audio {
  width: 100%;
  max-width: 400px;
}

.preview-audio-info {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;

  p {
    color: rgba(255, 255, 255, 0.6);
    font-size: 14px;
    margin: 0;
  }
}

.preview-editor {
  width: 100%;
  min-height: 400px;
  max-height: 60vh;
  font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.85);
  background: rgba(0, 0, 0, 0.3);
  padding: 16px;
  border-radius: 8px;
  border: 1px solid rgba(99, 102, 241, 0.3);
  resize: vertical;
  outline: none;
  tab-size: 4;

  &:focus {
    border-color: rgba(99, 102, 241, 0.5);
  }
}

.preview-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;

  .preview-footer-left,
  .preview-footer-right {
    display: flex;
    gap: 8px;
  }
}

.sftp-dialog {
  :deep(.el-dialog) {
    background: rgba(20, 20, 40, 0.98);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 12px;

    .el-dialog__header {
      .el-dialog__title { color: #fff; }
    }

    .el-input__wrapper {
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.1);
      box-shadow: none;
    }

    .el-input__inner { color: rgba(255, 255, 255, 0.85); }
  }
}
</style>
