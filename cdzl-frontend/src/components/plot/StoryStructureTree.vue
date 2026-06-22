<template>
  <div class="story-structure">
    <div class="structure-body" v-if="displayTreeData.length > 0">
      <n-tree
        :data="displayTreeData"
        :node-props="nodeProps"
        :render-label="renderLabel"
        :render-suffix="renderSuffix"
        :selected-keys="selectedKeys"
        v-model:expanded-keys="expandedKeys"
        block-line expand-on-click selectable
        @update:selected-keys="handleSelect"
      />
    </div>

    <div v-else class="structure-empty-wrap">
      <n-empty :description="structureEmptyDescription" class="structure-empty">
        <template #extra>
          <n-spin v-if="loading" size="small" />
        </template>
      </n-empty>
    </div>

    <!-- 右键菜单 -->
    <n-dropdown
      trigger="manual" placement="bottom-start"
      :show="menuVisible" :options="menuOptions"
      :x="menuX" :y="menuY"
      @select="handleMenuSelect" @clickoutside="closeMenu"
    />

    <!-- 重命名对话框 -->
    <n-modal v-model:show="showRename" preset="dialog" title="重命名" positive-text="确认" negative-text="取消" @positive-click="doRename">
      <n-input v-model:value="renameValue" placeholder="输入新标题" @keydown.enter="doRename" />
    </n-modal>

    <!-- 添加子节点 -->
    <n-modal v-model:show="showAddChild" preset="dialog" :title="addChildTitle" positive-text="确认" negative-text="取消" @positive-click="doAddChild">
      <n-input v-model:value="addChildValue" :placeholder="addChildPlaceholder" @keydown.enter="doAddChild" />
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, h, onMounted, watch } from 'vue'
import { NTree, NEmpty, NSpin, NTag, NDropdown, NModal, NInput, useMessage, useDialog } from 'naive-ui'
import { structureApi, type StoryNode } from '@/api/plot-structure'
import { novelApi } from '@/api/plot-novel'
import { narrativeTreeChapterLine } from '@/utils/narrative-unit-label'
import { formatApiError } from '@/utils/plot-api-error'

const props = defineProps<{
  slug: string
  chapters?: Array<{ id: number; number: number; title: string; word_count: number }>
  currentChapterId?: number | null
  generationPrefs?: { phase_display_mode?: boolean } | null
}>()

const emit = defineEmits<{
  selectChapter: [id: number, title: string]
  planAct: [actId: string, actTitle: string]
}>()

const message = useMessage()
const dialog = useDialog()

const loading = ref(false)
const treeData = ref<any[]>([])
const selectedKeys = ref<string[]>([])
const expandedKeys = ref<string[]>([])

// Right-click menu
const menuVisible = ref(false)
const menuX = ref(0)
const menuY = ref(0)
const menuTargetNode = ref<StoryNode | null>(null)
const showRename = ref(false)
const renameValue = ref('')
const showAddChild = ref(false)
const addChildValue = ref('')

const addChildTitle = computed(() => {
  const t = menuTargetNode.value?.node_type
  if (t === 'part') return '添加卷'
  if (t === 'volume') return '添加幕'
  if (t === 'act') return '添加章节'
  return '添加子节点'
})

const addChildPlaceholder = computed(() => {
  const t = menuTargetNode.value?.node_type
  if (t === 'part') return '卷标题'
  if (t === 'volume') return '幕标题'
  if (t === 'act') return '章节标题'
  return '标题'
})

const menuOptions = computed(() => {
  const node = menuTargetNode.value
  if (!node) return []
  const items: any[] = [{ label: '重命名', key: 'rename' }]
  if (node.node_type === 'part') items.push({ label: '添加卷', key: 'add-child' })
  else if (node.node_type === 'volume') items.push({ label: '添加幕', key: 'add-child' })
  else if (node.node_type === 'act') {
    items.push({ label: '添加章节（手动）', key: 'add-child' })
    items.push({ type: 'divider', key: 'd1' })
    items.push({ label: 'AI 规划章节', key: 'plan-act' })
  }
  items.push({ type: 'divider', key: 'd2' }, { label: '删除', key: 'delete' })
  return items
})

const convertToTreeNode = (node: StoryNode): any => {
  const iconMap: Record<string, string> = { part: '📚', volume: '📖', act: '🎬', chapter: '📄' }
  const n = node.number
  const displayName = node.node_type === 'chapter' && typeof n === 'number' && n >= 1
    ? narrativeTreeChapterLine(n, node.title || '', props.generationPrefs ?? undefined)
    : node.title
  return {
    key: node.id, label: displayName, ...node,
    icon: iconMap[node.node_type] || '📄', display_name: displayName,
    children: node.children?.map(convertToTreeNode) || [],
  }
}

const structureEmptyDescription = computed(() => loading.value ? '正在加载叙事结构…' : '暂无叙事结构')

function findChapterNodeId(nodes: any[], chapterNum: number): string | null {
  for (const node of nodes) {
    if (node.node_type === 'chapter' && node.number === chapterNum) return node.id
    if (node.children?.length) {
      const found = findChapterNodeId(node.children, chapterNum)
      if (found) return found
    }
  }
  return null
}

const displayTreeData = computed(() => treeData.value)

watch([() => props.currentChapterId, displayTreeData], () => {
  const chapterId = props.currentChapterId
  if (chapterId == null || chapterId < 1) { selectedKeys.value = []; return }
  const key = findChapterNodeId(displayTreeData.value, chapterId)
  selectedKeys.value = key ? [key] : []
}, { immediate: true, deep: true })

watch(displayTreeData, (nodes) => {
  expandedKeys.value = nodes.map((n: any) => n.key).filter(Boolean)
}, { deep: true, immediate: true })

function resolveBookChapterNumber(node: StoryNode): number | null {
  if (node.node_type !== 'chapter') return null
  if (typeof node.number === 'number' && node.number >= 1) return node.number
  return null
}

const handleSelect = (keys: string[]) => {
  if (!keys.length) return
  const findNode = (nodes: any[], id: string): any => {
    for (const n of nodes) {
      if (n.id === id) return n
      if (n.children) { const f = findNode(n.children, id); if (f) return f }
    }
    return null
  }
  const node = findNode(displayTreeData.value, keys[0])
  const num = node ? resolveBookChapterNumber(node) : null
  if (num != null) emit('selectChapter', num, node?.title ?? '')
}

const handleContextMenu = (e: MouseEvent, node: StoryNode) => {
  e.preventDefault(); e.stopPropagation()
  menuTargetNode.value = node
  menuX.value = e.clientX; menuY.value = e.clientY
  menuVisible.value = true
}

const closeMenu = () => { menuVisible.value = false }

const handleMenuSelect = (key: string) => {
  closeMenu()
  const node = menuTargetNode.value
  if (!node) return
  if (key === 'rename') { renameValue.value = node.title; showRename.value = true }
  else if (key === 'add-child') { addChildValue.value = ''; showAddChild.value = true }
  else if (key === 'plan-act') { emit('planAct', node.id, node.title) }
  else if (key === 'delete') {
    dialog.warning({
      title: '确认删除',
      content: `删除「${node.title}」及其所有子节点？此操作不可恢复。`,
      positiveText: '删除', negativeText: '取消',
      onPositiveClick: async () => {
        try { await structureApi.deleteNode(props.slug, node.id); message.success('已删除'); await loadTree() }
        catch (e: any) { message.error(formatApiError(e, '删除失败')) }
      },
    })
  }
}

const doRename = async () => {
  const node = menuTargetNode.value
  if (!node || !renameValue.value.trim()) return
  showRename.value = false
  try { await structureApi.updateNode(props.slug, node.id, { title: renameValue.value.trim() }); message.success('已重命名'); await loadTree() }
  catch (e: any) { message.error(formatApiError(e, '重命名失败')) }
}

const childTypeMap: Record<string, string> = { part: 'volume', volume: 'act', act: 'chapter' }

const doAddChild = async () => {
  const node = menuTargetNode.value
  if (!node || !addChildValue.value.trim()) return
  showAddChild.value = false
  const childType = childTypeMap[node.node_type]
  if (!childType) return
  try {
    let number = 1
    if (childType === 'chapter') {
      try { const chs = await novelApi.get(props.slug); number = (chs.totalChapters || 0) + 1 } catch { }
    }
    await structureApi.createNode(props.slug, { node_type: childType as any, parent_id: node.id, title: addChildValue.value.trim(), number })
    message.success('已添加')
    await loadTree()
  } catch (e: any) { message.error(formatApiError(e, '添加失败')) }
}

const loadTree = async () => {
  loading.value = true
  try {
    const res = await structureApi.getTree(props.slug)
    const nodes = Array.isArray(res.tree) ? res.tree : (res.tree?.nodes ?? [])
    treeData.value = nodes.length > 0 ? nodes.map(convertToTreeNode) : []
  } catch { treeData.value = [] }
  finally { loading.value = false }
}

const nodeProps = ({ option }: { option: any }) => {
  return {
    onContextmenu: (e: MouseEvent) => handleContextMenu(e, option as StoryNode),
  }
}

const nodeKindLabel: Record<string, string> = { part: '部', volume: '卷', act: '幕' }

const renderLabel = ({ option }: { option: any }) => {
  const node = option as StoryNode
  const kind = nodeKindLabel[node.node_type]
  const titleRow: any[] = [h('span', { class: 'node-icon' }, option.icon)]
  if (kind) {
    titleRow.push(h('span', { class: 'node-kind' }, kind))
    titleRow.push(h('span', { class: 'node-sep' }, '｜'))
  }
  titleRow.push(h('span', { class: 'node-title', title: option.display_name, style: { maxWidth: option.node_type === 'part' ? '150px' : option.node_type === 'volume' ? '170px' : '190px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-block' } }, option.display_name))

  if (option.node_type === 'chapter') {
    const st = (option as any).status
    const hasContent = (option.word_count && option.word_count > 0) || st === 'completed'
    titleRow.push(h(NTag, { size: 'tiny', type: hasContent ? 'success' : 'default', round: true }, () => hasContent ? '已收稿' : '未收稿'))
  }

  return h('span', { class: ['node-label', `node-label--${option.node_type}`] }, [h('span', { class: 'node-title-row' }, titleRow)])
}

const renderSuffix = ({ option }: { option: any }) => {
  if (option.node_type === 'chapter' && option.word_count) {
    return h('span', { class: 'node-range' }, `${option.word_count}字`)
  }
  return null
}

onMounted(() => { loadTree() })

defineExpose({ loadTree })
</script>

<style scoped>
.story-structure { height: 100%; display: flex; flex-direction: column; padding: 4px 0; }
.structure-body { flex: 1; overflow: auto; }
.structure-empty-wrap { flex: 1; }
.structure-empty { padding: 40px 0; }

.story-structure :deep(.n-tree) {
  --tree-title-1: #eef3f8; --tree-title-2: #c7d0dd;
  --tree-title-3: #aeb8c7; --tree-title-4: #9aa6b7;
  --tree-hover: rgba(148,163,184,0.08); --tree-active: rgba(6,182,212,0.12);
  --tree-line: rgba(148,163,184,0.12);
}
.story-structure :deep(.n-tree-node-content) {
  min-height: 30px; align-items: flex-start; padding: 5px 7px; border-radius: 6px;
  transition: background-color 0.16s ease;
}
.story-structure :deep(.n-tree-node-content:hover) { background: var(--tree-hover); }
.story-structure :deep(.n-tree-node-content--selected) {
  background: var(--tree-active); box-shadow: inset 2px 0 0 #06b6d4;
}
.story-structure :deep(.n-tree-node-switcher) { width: 20px; height: 28px; color: #657084; }
.story-structure :deep(.n-tree-node-indent) { width: 18px; }

.node-label { display: flex; min-width: 0; width: 100%; flex-direction: column; gap: 3px; padding: 1px 0; }
.node-title-row { display: inline-flex; align-items: center; min-width: 0; max-width: 100%; gap: 6px; }
.node-icon { display: inline-flex; width: 18px; flex: 0 0 18px; align-items: center; justify-content: center; font-size: 14px; opacity: 0.82; }
.node-title { min-width: 0; max-width: min(360px, 62vw); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 500; line-height: 1.45; }
.node-kind {
  display: inline-flex; flex: 0 0 24px; align-items: center; justify-content: center;
  width: 24px; height: 18px; border-radius: 4px; border: 1px solid rgba(148,163,184,0.12);
  background: rgba(148,163,184,0.08); color: #94a3b8; font-size: 11px; font-weight: 600; line-height: 1;
}
.node-sep { color: rgba(174,184,199,0.5); font-size: 12px; font-weight: 500; }
.node-label--part .node-title { color: var(--tree-title-1); font-size: 15px; font-weight: 700; }
.node-label--volume .node-title { color: var(--tree-title-2); font-size: 13px; font-weight: 650; }
.node-label--act .node-title { color: var(--tree-title-3); font-size: 13px; }
.node-label--chapter .node-title { color: var(--tree-title-4); font-size: 12px; font-weight: 500; }
.node-range { display: inline-flex; align-items: center; margin-left: 8px; color: #657084; font-size: 11px; white-space: nowrap; }
</style>
