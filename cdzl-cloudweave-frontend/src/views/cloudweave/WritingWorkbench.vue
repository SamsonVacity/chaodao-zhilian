<!--
  云织梦 — 创作工作台 P0
  三栏+底部布局：
  左：大纲树（C） | 中：编辑区 + 底部 Agent 输入 | 右上：产出区（A） + 右下：预留（B）
-->
<template>
  <div class="workbench">
    <!-- 加载失败提示 -->
    <div v-if="loadError" class="workbench-error">
      <el-icon :size="48"><WarningFilled /></el-icon>
      <p>{{ loadError }}</p>
      <el-button type="primary" @click="retryLoad">重试加载</el-button>
    </div>

    <template v-else>
      <!-- 左栏 C：大纲树 -->
      <OutlineTree
        :nodes="outline"
        :active-id="activeNodeId"
        :collapsed="outlineCollapsed"
        @select-node="handleSelectNode"
        @add-node="handleAddNode"
        @add-child="handleAddChild"
        @rename="handleRename"
        @rename-inline="handleRenameInline"
        @ai-outline="handleAiOutline"
        @delete-node="handleDeleteNode"
        @drop="handleDrop"
        @regenerate-chapter="handleRegenerateChapter"
        @view-history="handleViewHistory"
        @toggle-collapse="outlineCollapsed = !outlineCollapsed"
        @generate="handleOutlineGenerate"
        @toggle-edit="cwStore.outlineEditState = !cwStore.outlineEditState"
        @save-outline="handleOutlineSave"
      />

      <!-- 中间列：编辑区 + 底部 Agent 输入 -->
      <div class="center-column">
        <!-- 位置信息栏 -->
        <div class="position-bar" v-if="activeNode">
          <span class="pos-item">{{ currentVolumeName }}</span>
          <span class="pos-sep">/</span>
          <span class="pos-item">{{ activeNode.title }}</span>
          <span class="pos-sep">|</span>
          <span class="pos-item pos-words">{{ editorWordCount }} 字</span>
        </div>

        <!-- 编辑区 -->
        <EditorPanel
          ref="editorRef"
          @ai-action="handleEditorAiAction"
          :node="activeNode"
          :content="editorContent"
          @update:content="editorContent = $event"
          @save="handleSave"
        />

        <!-- 底部 Agent 输入区 -->
        <AgentInput
          v-model="cwStore.currentAgent"
          :sending="agentSending"
          @send="handleAgentSend"
        />
      </div>

      <!-- 右栏 -->
      <div class="right-column">
        <!-- A 区：Agent 产出 -->
        <AgentOutput
          :type="cwStore.agentOutput.type"
          :content="cwStore.agentOutput.content"
          :loading="cwStore.agentOutput.loading"
          @save="handleAgentSave"
          @insert-chapter="handleAgentInsertChapter"
          @update:content="handleAgentUpdateContent"
        />
        <!-- B 区：预留 -->
        <div class="section-b">
          <div class="b-placeholder">
            <span>💬</span>
            <p>对话区（预留）</p>
          </div>
        </div>
      </div>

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
import AgentInput from './components/AgentInput.vue'
import AgentOutput from './components/AgentOutput.vue'
import VersionDiff from '@/components/VersionDiff.vue'

const route = useRoute()
const router = useRouter()
const cwStore = useCloudWeaveStore()

// 编辑器内容（必须在 useAutoSave 之前定义）
const editorContent = ref('')
const agentSending = ref(false)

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



// 版本历史
const historyVisible = ref(false)
const chapterHistory = ref<any>(null)
const historyChapterId = ref<string | null>(null)

// 角色列表（传给 AI 面板）
const projectCharacters = ref<any[]>([])

// 编辑器引用
const editorRef = ref<any>(null)

// 当前卷名
const currentVolumeName = computed(() => {
  if (!activeNode.value) return ''
  // 找父节点（depth 0）
  const findParent = (nodes: OutlineNode[], targetId: string): OutlineNode | null => {
    for (const n of nodes) {
      if (n.id === targetId) return null
      if (n.children) {
        for (const c of n.children) {
          if (c.id === targetId) return n
        }
        const found = findParent(n.children, targetId)
        if (found) return found
      }
    }
    return null
  }
  const parent = findParent(outline.value, activeNode.value.id)
  return parent ? parent.title : (activeNode.value.depth === 0 ? activeNode.value.title : '')
})

// 编辑器字数
const editorWordCount = computed(() => {
  const text = editorContent.value || ''
  return text.replace(/<[^>]*>/g, '').replace(/\s/g, '').length
})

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
  handleOutlineGenerate()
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
    // P1: 初始化写手章节序号 = 大纲中章节数 + 1
    const countChapters = (nodes: any[]): number => {
      let count = 0
      for (const n of nodes) {
        if (n.depth === 1 || (!n.children?.length && n.depth !== 0)) count++
        if (n.children) count += countChapters(n.children)
      }
      return count
    }
    cwStore.currentChapterIndex = countChapters(cwStore.outline) + 1
  } catch (e: any) {
    loadError.value = e?.message || '加载失败，请检查网络连接'
  }
}

onMounted(async () => {
  if (!projectId.value || projectId.value === 'cloudweave') {
    router.replace('/')
    return
  }
  await loadData()
})

onUnmounted(() => {
  cwStore.stopSSE()
})

// AI 落地操作
function handleReplaceSelection(content: string) {
  editorContent.value = content
  ElMessage.success('已替换选中内容')
}

async function handleAppendChapter(content: string) {
  editorContent.value = (editorContent.value || '') + '\n\n' + content
  ElMessage.success('已追加到章末')
}

async function handleNewChapter(content: string) {
  if (!activeNode.value) return
  try {
    const { createOutlineNode } = await import('@/api/cloudweave')
    const newNode: any = await createOutlineNode(projectId.value, {
      title: 'AI 生成章节',
      parentId: activeNode.value.parentId || activeNode.value.id,
      sortOrder: (outline.value?.length || 0) + 1,
    })
    await cwStore.saveCurrentChapter(projectId.value, newNode.id, content)
    ElMessage.success('已创建新章节')
    cwStore.fetchOutline(projectId.value)
  } catch (e: any) {
    ElMessage.error('创建失败: ' + (e?.message || '未知错误'))
  }
}

// 初始化
onMounted(async () => {
  loadCharacters()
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

// === P0: Agent 操作 ===
async function handleAgentSend(data: { agent: string; input: string; scope?: string }) {
  agentSending.value = true
  cwStore.setAgentLoading(true)

  // P1: 写手 Agent 自动递增章节序号
  let promptPrefix = `【${data.agent}Agent】`
  if (data.agent === 'writer') {
    promptPrefix = `【写手Agent · 第${cwStore.currentChapterIndex}章】`
  }
  // P1: 审阅/润色 scope 信息
  const scopeLabel = data.scope === 'all' ? '全部内容' : '当前章节'
  const scopeInfo = data.scope ? `（范围：${scopeLabel}）` : ''

  try {
    const { chatStream } = await import('@/api/cloudweave')
    let result = ''
    const stream = chatStream(projectId.value, {
      prompt: `${promptPrefix}${data.input}${scopeInfo}`,
      model: 'deepseek-v4',
      maxTokens: 3000,
    })
    for await (const chunk of stream) {
      if (chunk === '[DONE]') break
      result += chunk
    }
    cwStore.setAgentOutput(data.agent, result)

    // P1: 写手生成成功后自动递增
    if (data.agent === 'writer') {
      cwStore.currentChapterIndex++
    }
  } catch (e: any) {
    ElMessage.error('Agent 请求失败: ' + (e?.message || '未知错误'))
    cwStore.setAgentLoading(false)
  } finally {
    agentSending.value = false
  }
}

function handleAgentSave() {
  // 保存产出到世界观/角色/大纲
  ElMessage.success('已保存（待接入入库 API）')
}

function handleAgentInsertChapter() {
  if (cwStore.agentOutput.content) {
    editorContent.value = (editorContent.value || '') + '\n\n' + cwStore.agentOutput.content
    ElMessage.success('已插入章节')
  }
}

function handleAgentUpdateContent(content: string) {
  cwStore.agentOutput.content = content
}

// === P0: 大纲师操作 ===
async function handleOutlineGenerate() {
  ElMessage.info('大纲生成中...')
  cwStore.setAgentLoading(true)
  try {
    const { chatStream } = await import('@/api/cloudweave')
    let result = ''
    const stream = chatStream(projectId.value, {
      prompt: '请根据当前项目的世界观和角色，生成卷→章两级大纲结构。',
      model: 'deepseek-v4',
      maxTokens: 3000,
    })
    for await (const chunk of stream) {
      if (chunk === '[DONE]') break
      result += chunk
    }
    cwStore.setAgentOutput('outliner', result)
    ElMessage.success('大纲已生成，请查看产出区')
  } catch (e: any) {
    ElMessage.error('大纲生成失败: ' + (e?.message || '未知错误'))
    cwStore.setAgentLoading(false)
  }
}

function handleOutlineSave() {
  ElMessage.success('大纲已保存（待接入批量保存 API）')
}

function handleRenameInline(data: { id: string; title: string }) {
  cwStore.updateNode(projectId.value, data.id, { title: data.title })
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
  width: 100%;
  color: rgba(255, 255, 255, 0.4);
  gap: 16px;

  p {
    margin: 0;
    font-size: 15px;
    color: rgba(255, 255, 255, 0.5);
  }
}

// 中间列：编辑区 + Agent 输入
.center-column {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

// 位置信息栏
.position-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 24px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  background: rgba(10, 10, 26, 0.3);
  flex-shrink: 0;

  .pos-item {
    color: rgba(255, 255, 255, 0.55);
  }

  .pos-sep {
    color: rgba(255, 255, 255, 0.15);
  }

  .pos-words {
    color: rgba(255, 255, 255, 0.3);
  }
}

// 右栏：产出区 + 预留
.right-column {
  width: 360px;
  display: flex;
  flex-direction: column;
  border-left: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(10, 10, 26, 0.4);
  flex-shrink: 0;
  overflow: hidden;
}

// A 区（产出区）占上半部分
.right-column > :first-child {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

// B 区（预留）
.section-b {
  height: 200px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.b-placeholder {
  text-align: center;
  color: rgba(255, 255, 255, 0.15);

  span {
    font-size: 24px;
    display: block;
    margin-bottom: 6px;
  }

  p {
    margin: 0;
    font-size: 12px;
  }
}

// 移动端：三栏改为纵向堆叠
@media (max-width: 767px) {
  .workbench {
    flex-direction: column;
    height: calc(100vh - 48px);
  }

  .right-column {
    width: 100%;
    height: 300px;
    border-left: none;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }

  .section-b {
    height: 120px;
  }
}
</style>
