<!--
  云织梦 — 创作工作台
  三栏布局：左侧大纲树 + 中间编辑器 + 右侧AI助手
-->
<template>
  <div class="workbench">
    <WritingStats :stats="writingStats" />
    <!-- 自动保存状态 -->
    <div v-if="lastSaved" class="auto-save-indicator">
      <span v-if="saving">💾 保存中...</span>
      <span v-else>✅ 已自动保存 {{ formatSaveTime(lastSaved) }}</span>
    </div>
    <PipelineProgress
      :status="cwStore.pipelineStatus"
      @pause="cwStore.pauseCurrentPipeline(projectId)"
      @resume="cwStore.resumeCurrentPipeline(projectId)"
    />

    <!-- 加载失败提示 -->
    <div v-if="loadError" class="workbench-error">
      <el-icon :size="48"><WarningFilled /></el-icon>
      <p>{{ loadError }}</p>
      <el-button type="primary" @click="retryLoad">重试加载</el-button>
    </div>

    <template v-else>
      <OutlineTree
        :nodes="outline"
        :active-id="activeNodeId"
        :collapsed="outlineCollapsed"
        @select-node="handleSelectNode"
        @add-node="handleAddNode"
        @add-child="handleAddChild"
        @rename="handleRename"
        @ai-outline="handleAiOutline"
        @delete-node="handleDeleteNode"
        @drop="handleDrop"
        @regenerate-chapter="handleRegenerateChapter"
        @view-history="handleViewHistory"
        @toggle-collapse="outlineCollapsed = !outlineCollapsed"
      />

      <EditorPanel
        ref="editorRef"
        @ai-action="handleEditorAiAction"
        :node="activeNode"
        :content="editorContent"
        @update:content="editorContent = $event"
        @save="handleSave"
      />

      <AiAssistantPanel
        ref="aiPanelRef"
        :characters="projectCharacters"
        :collapsed="aiPanelCollapsed"
        :streaming="aiStreaming"
        :context="aiContext"
        :project-id="projectId"
        @toggle-collapse="aiPanelCollapsed = !aiPanelCollapsed"
        @send="handleAiSend"
        @quick-action="handleQuickAction"
        @insert-content="handleInsertContent"
        @replace-selection="handleReplaceSelection"
        @append-chapter="handleAppendChapter"
        @new-chapter="handleNewChapter"
      />
      <!-- 折叠时的展开按钮 -->
      <button
        v-if="aiPanelCollapsed"
        class="ai-expand-btn"
        @click="aiPanelCollapsed = false"
        title="展开 AI 助手"
      >
        🤖
      </button>
      <VersionDiff v-model:visible="historyVisible" :history="chapterHistory" @restore="handleRestoreVersion" />
  </template>
  </div>
</template>

<script setup lang="ts">
// @ts-nocheck
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { WarningFilled } from '@element-plus/icons-vue'
import { useCloudWeaveStore } from '@/stores/cloudweave'
import { useAutoSave } from '@/composables/useAutoSave'
import type { OutlineNode } from '@/api/cloudweave'
import OutlineTree from './components/OutlineTree.vue'
import EditorPanel from './components/EditorPanel.vue'
import AiAssistantPanel from './components/AiAssistantPanel.vue'
import PipelineProgress from './components/PipelineProgress.vue'
import WritingStats from '@/components/WritingStats.vue'
import VersionDiff from '@/components/VersionDiff.vue'

const route = useRoute()
const router = useRouter()
const cwStore = useCloudWeaveStore()

// 编辑器内容（必须在 useAutoSave 之前定义）
const editorContent = ref('')

// 自动保存
const { isDirty, saving, lastSaved, save } = useAutoSave(editorContent, async (content) => {
  if (!activeNode.value?.id) return;
  await cwStore.saveCurrentChapter(projectId.value, activeNode.value.id, content);
})

// 离开确认
onBeforeRouteLeave((_to, _from, next) => {
  if (isDirty.value) {
    // 有未保存内容，先保存再离开
    save().finally(() => next())
  } else {
    next()
  }
})

// 写作统计
const writingStats = ref<any>(null)
const fetchStats = async () => {
  try {
    const { getWritingStats } = await import('@/api/cloudweave')
    writingStats.value = await getWritingStats(projectId.value)
  } catch { writingStats.value = null }
}

// 版本历史
const historyVisible = ref(false)
const chapterHistory = ref<any>(null)
const historyChapterId = ref<string | null>(null)

// 角色列表（传给 AI 面板）
const projectCharacters = ref<any[]>([])

// AI 上下文
const aiContext = computed(() => ({
  title: activeNode.value?.title || '',
  outline: outline.value.slice(0, 3).map((n: any) => n.title).join(' → '),
  characters: projectCharacters.value?.map((c: any) => c.name) || [],
  contentSnippet: editorContent.value?.substring(0, 500) || '',
}))

// 编辑器引用
const editorRef = ref<any>(null)

function formatSaveTime(d: Date) {
  const now = new Date();
  const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + '分钟前';
  return d.toLocaleTimeString('zh-CN');
}

const projectId = computed(() => route.params.projectId as string || route.params.id as string)
const outline = computed(() => cwStore.outline)
const activeNodeId = ref<string | null>(null)
const activeNode = ref<OutlineNode | null>(null)
const outlineCollapsed = ref(false)
const aiPanelCollapsed = ref(false)
const aiStreaming = ref(false)
const aiPanelRef = ref<InstanceType<typeof AiAssistantPanel> | null>(null)
const loadError = ref<string | null>(null)

// 大纲上下文（只取当前节点所在层级的兄弟节点摘要，避免全量递归）
const outlineContext = computed(() => {
  if (!activeNodeId.value || !outline.value.length) return ''
  const findSiblings = (nodes: OutlineNode[], targetId: string): OutlineNode[] | null => {
    for (const n of nodes) {
      if (n.id === targetId) return nodes
      if (n.children) {
        const found = findSiblings(n.children, targetId)
        if (found) return found
      }
    }
    return null
  }
  const siblings = findSiblings(outline.value, activeNodeId.value) || outline.value
  return siblings.map(n => `- ${n.title}${n.content ? ': ' + n.content.substring(0, 30) : ''}`).join('\n')
})

// 选中节点
const handleSelectNode = (node: OutlineNode) => {
  activeNodeId.value = node.id
  activeNode.value = node
  editorContent.value = node.content || ''
  cwStore.activeNodeId = node.id
}

// 新增根节点
const handleAddNode = async () => {
  try {
    const { value } = await ElMessageBox.prompt('请输入章节名称', '新增章节', {
      inputValue: '',
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      inputPlaceholder: '例如：第一卷 觉醒',
      inputValidator: (val) => val.trim() ? true : '章节名称不能为空',
    })
    if (value?.trim()) {
      await cwStore.addOutlineNode(projectId.value, { title: value.trim(), depth: 0 })
      ElMessage.success('已添加')
    }
  } catch { /* cancelled */ }
}

// 新增子节点
const handleAddChild = async (parent: OutlineNode) => {
  try {
    const { value } = await ElMessageBox.prompt('请输入子节点名称', '新增子节点', {
      inputValue: '',
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      inputPlaceholder: '例如：第一章 初遇',
      inputValidator: (val) => val.trim() ? true : '名称不能为空',
    })
    if (value?.trim()) {
      await cwStore.addOutlineNode(projectId.value, { title: value.trim(), parentId: parent.id, depth: (parent.depth ?? 0) + 1 })
      ElMessage.success('已添加')
    }
  } catch { /* cancelled */ }
}

// 重命名
const handleRename = async (node: OutlineNode) => {
  try {
    const { value } = await ElMessageBox.prompt('新名称', '重命名', {
      inputValue: node.title,
      confirmButtonText: '确定',
      cancelButtonText: '取消',
    })
    if (value?.trim()) {
      await cwStore.updateNode(projectId.value, node.id, { title: value.trim() })
      if (activeNode.value?.id === node.id) activeNode.value.title = value.trim()
    }
  } catch { /* cancelled */ }
}

// AI 生成大纲
const handleAiOutline = (node: OutlineNode) => {
  if (aiPanelRef.value) {
    aiPanelRef.value.addMessage('user', `请为「${node.title}」生成详细大纲`)
    aiPanelRef.value.addMessage('assistant', `好的，我将为「${node.title}」生成大纲。请稍候...\n\n（此功能需要接入 AI 后端）`)
  }
  aiPanelCollapsed.value = false
}

// 删除节点
const handleDeleteNode = async (node: OutlineNode) => {
  try {
    await ElMessageBox.confirm(`确定删除「${node.title}」？子节点也会被删除。`, '确认删除', { type: 'warning' })
    await cwStore.removeNode(projectId.value, node.id)
    if (activeNodeId.value === node.id) {
      activeNodeId.value = null
      activeNode.value = null
      editorContent.value = ''
    }
    ElMessage.success('已删除')
  } catch { /* cancelled */ }
}

// 拖拽
const handleDrop = (_data: { node: any; target: any; position: string }) => {
  // TODO: 调用 API 更新排序
  ElMessage.info('拖拽排序（待接入 API）')
}

// 保存章节
const handleSave = async (content: string) => {
  if (!activeNode.value) return
  try {
    await cwStore.updateNode(projectId.value, activeNode.value.id, { content })
  } catch { ElMessage.error('保存失败') }
}

// AI 发送消息
const handleAiSend = (message: string) => {
  aiStreaming.value = true
  // TODO: 接入 AI 后端流式响应
  setTimeout(() => {
    aiPanelRef.value?.addMessage('assistant', `收到：「${message}」\n\n（AI 流式响应待接入后端）`)
    aiStreaming.value = false
  }, 1000)
}

// AI 快捷操作
const handleQuickAction = (action: string) => {
  aiStreaming.value = true
  const labels: Record<string, string> = {
    outline: '生成大纲',
    write: '写本章',
    continue: '续写',
    polish: '润色',
  }
  setTimeout(() => {
    aiPanelRef.value?.addMessage('assistant', `执行「${labels[action] || action}」...\n\n（AI 功能待接入后端）`)
    aiStreaming.value = false
  }, 800)
}

// 插入内容到编辑器
const handleInsertContent = (content: string) => {
  editorContent.value += '\n\n' + content
  ElMessage.success('已插入编辑器')
}

// 重试加载
const retryLoad = () => {
  loadError.value = null
  loadData()
}

// 加载数据
const loadData = async () => {
  if (!projectId.value) {
    loadError.value = '未指定项目ID'
    return
  }
  try {
    await Promise.all([
      cwStore.fetchProject(projectId.value),
      cwStore.fetchOutline(projectId.value),
    ])
    if (!cwStore.currentProject) {
      loadError.value = '项目不存在或无权访问'
    }
  } catch (e: any) {
    loadError.value = e?.message || '加载失败，请检查网络连接'
  }
}

onMounted(async () => {
  // 如果没有有效的 projectId，重定向到仪表盘
  if (!projectId.value || projectId.value === 'cloudweave') {
    router.replace('/')
    return
  }
  await loadData()
  if (projectId.value) {
    cwStore.fetchPipelineStatus(projectId.value)
  }
})

onUnmounted(() => {
  cwStore.stopSSE()
})

// AI 浮动菜单操作
async function handleEditorAiAction(payload: { type: string; text: string }) {
  const { polishChapterStream } = await import('@/api/cloudweave')
  try {
    const result = await polishChapterStream(projectId.value, activeNode.value?.id || '', {
      content: payload.text,
      action: payload.type,
    })
    if (activeNode.value && result) {
      editorContent.value = result
    }
  } catch (e: any) {
    ElMessage.error('AI 操作失败: ' + (e?.message || '未知错误'))
  } finally {
    editorRef.value?.clearAiLoading?.()
  }
}

// 单章重生成
async function handleRegenerateChapter(node: OutlineNode) {
  try {
    const { regenerateChapter } = await import('@/api/cloudweave')
    await regenerateChapter(projectId.value, node.id)
    ElMessage.success('已开始重新生成: ' + node.title)
    cwStore.fetchOutline(projectId.value)
  } catch (e: any) {
    ElMessage.error('重生成失败: ' + (e?.message || '未知错误'))
  }
}

// 查看版本历史
async function handleViewHistory(node: OutlineNode) {
  try {
    const { getChapterHistory } = await import('@/api/cloudweave')
    chapterHistory.value = await getChapterHistory(projectId.value, node.id)
    historyChapterId.value = node.id
    historyVisible.value = true
  } catch (e: any) {
    ElMessage.error('获取历史失败: ' + (e?.message || '未知错误'))
  }
}

// 还原版本
async function handleRestoreVersion(idx: number) {
  if (!historyChapterId.value) return
  try {
    const { restoreChapterVersion } = await import('@/api/cloudweave')
    await restoreChapterVersion(projectId.value, historyChapterId.value, idx)
    ElMessage.success('已还原到历史版本')
    historyVisible.value = false
  } catch (e: any) {
    ElMessage.error('还原失败: ' + (e?.message || '未知错误'))
  }
}

// 加载角色列表
async function loadCharacters() {
  try {
    const { getCharacters } = await import('@/api/cloudweave')
    projectCharacters.value = (await getCharacters(projectId.value)) as any
  } catch { projectCharacters.value = [] }
}

// 初始化
onMounted(async () => {
  fetchStats()
  loadCharacters()
})


// AI 落地操作
function handleReplaceSelection(content: string) {
  editorContent.value = content;
  ElMessage.success('已替换选中内容');
}

async function handleAppendChapter(content: string) {
  editorContent.value = (editorContent.value || '') + '\n\n' + content;
  ElMessage.success('已追加到章末');
}

async function handleNewChapter(content: string) {
  if (!activeNode.value) return;
  try {
    const { createOutlineNode } = await import('@/api/cloudweave');
    const newNode: any = await createOutlineNode(projectId.value, {
      title: 'AI 生成章节',
      parentId: activeNode.value.parentId || activeNode.value.id,
      sortOrder: (outline.value?.length || 0) + 1,
    });
    // Save content to new chapter
    await cwStore.saveCurrentChapter(projectId.value, newNode.id, content);
    ElMessage.success('已创建新章节');
    cwStore.fetchOutline(projectId.value);
  } catch (e: any) {
    ElMessage.error('创建失败: ' + (e?.message || '未知错误'));
  }
}

</script>

<style lang="scss" scoped>
.workbench {
  display: flex;
  height: calc(100vh - 56px);
  overflow: hidden;
  background: linear-gradient(180deg, #0A0A1A 0%, #1E1B4B 100%);
}

.workbench-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: calc(100vh - 56px);
  color: rgba(255, 255, 255, 0.4);
  gap: 16px;

  p {
    margin: 0;
    font-size: 15px;
    color: rgba(255, 255, 255, 0.5);
  }
}

// 移动端：三栏改为纵向堆叠
@media (max-width: 767px) {
  .workbench {
    flex-direction: column;
    height: calc(100vh - 48px);
  }
}

.ai-expand-btn {
  position: fixed;
  right: 16px;
  top: 50%;
  transform: translateY(-50%);
  width: 40px;
  height: 40px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(15, 15, 35, 0.85);
  backdrop-filter: blur(12px);
  color: #e5e7eb;
  font-size: 20px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10;
  transition: all 0.2s;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.3);

  &:hover {
    background: rgba(99, 102, 241, 0.3);
    border-color: rgba(99, 102, 241, 0.5);
    transform: translateY(-50%) scale(1.1);
  }
}
</style>
