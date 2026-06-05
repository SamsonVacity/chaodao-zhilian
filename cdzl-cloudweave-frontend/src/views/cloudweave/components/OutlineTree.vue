<!--
  大纲树组件
  支持：树形展示、拖拽排序、右键菜单、状态标签
-->
<template>
  <aside class="outline-tree" :class="{ collapsed }">
    <div class="tree-header">
      <div class="header-left">
        <el-icon><List /></el-icon>
        <span>大纲师</span>
      </div>
      <div class="header-right">
        <el-button link size="small" @click="$emit('toggle-collapse')">
          <el-icon><component :is="collapsed ? 'Expand' : 'Fold'" /></el-icon>
        </el-button>
      </div>
    </div>
    <!-- 生成/修改/保存 按钮栏 -->
    <div class="tree-toolbar" v-show="!collapsed">
      <el-button size="small" type="primary" @click="$emit('generate')">
        <el-icon><MagicStick /></el-icon> 生成
      </el-button>
      <el-button size="small" @click="$emit('toggle-edit')">
        <el-icon><Edit /></el-icon> 修改
      </el-button>
      <el-button size="small" type="success" @click="$emit('save-outline')">
        <el-icon><Check /></el-icon> 保存
      </el-button>
    </div>

    <div class="tree-body" v-show="!collapsed">
      <el-tree
        v-if="nodes.length > 0"
        :data="nodes"
        node-key="id"
        default-expand-all
        draggable
        :allow-drop="allowDrop"
        :props="{ label: 'title', children: 'children' }"
        @node-click="handleClick"
        @node-drop="handleDrop"
      >
        <template #default="{ node, data }">
          <div class="tree-node" :class="{ active: data.id === activeId, generating: data.status === 'writing' }">
            <span class="node-progress" :class="'status-' + (data.status || 'draft')">
              <span v-if="data.status === 'done'" class="dot done">✓</span>
              <span v-else-if="data.status === 'writing'" class="dot writing"></span>
              <span v-else class="dot pending"></span>
            </span>
            <!-- 显示模式 -->
            <span v-if="!editNodeId || editNodeId !== data.id" class="node-title" @dblclick="startEdit(data)">{{ node.label }}</span>
            <!-- 编辑模式 -->
            <input
              v-else
              ref="editInputRef"
              v-model="editText"
              class="node-edit-input"
              @blur="finishEdit(data)"
              @keydown.enter="finishEdit(data)"
              @keydown.escape="cancelEdit"
              @click.stop
            />
            <span v-if="data.wordCount" class="node-words">{{ data.wordCount }}字</span>
            <div class="node-actions">
              <el-tag
                size="small"
                :type="tagType(data.status)"
                class="node-status"
              >{{ tagLabel(data.status) }}</el-tag>
              <el-dropdown trigger="click" @command="(cmd: string) => handleCmd(cmd, data)" @click.stop>
                <el-icon class="node-more" @click.stop @contextmenu.prevent="(e: MouseEvent) => handleContextMenu(e, data)"><MoreFilled /></el-icon>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="add-child">添加子节点</el-dropdown-item>
                    <el-dropdown-item command="rename">重命名</el-dropdown-item>
                    <el-dropdown-item command="ai-outline">AI 生成大纲</el-dropdown-item>
                    <el-dropdown-item command="delete" divided>删除</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </div>
        </template>
      </el-tree>

      <!-- 空状态 -->
      <div v-else class="tree-empty">
        <p>暂无大纲</p>
        <el-button type="primary" text size="small" @click="$emit('add-node')">
          <el-icon><Plus /></el-icon> 新增章节
        </el-button>
      </div>
    </div>
    <!-- 右键菜单 -->
    <Teleport to="body">
      <div v-if="contextMenu.visible" class="context-menu" :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }" @click.stop>
        <button @click="emit('add-child', contextMenu.node!); contextMenu.visible = false">➕ 添加子节点</button>
        <button @click="emit('regenerate-chapter', contextMenu.node!); contextMenu.visible = false">🔄 重新生成</button>
        <button @click="emit('view-history', contextMenu.node!); contextMenu.visible = false">📜 查看历史</button>
        <button class="danger" @click="emit('delete-node', contextMenu.node!); contextMenu.visible = false">🗑 删除</button>
      </div>
    </Teleport>
  </aside>
</template>

<script setup lang="ts">
import { ref, nextTick } from 'vue';
import { List, Plus, Fold, Expand, MoreFilled, MagicStick, Edit, Check } from '@element-plus/icons-vue'
import type { OutlineNode } from '@/api/cloudweave'

interface Props {
  nodes: OutlineNode[]
  activeId?: string | null
  collapsed?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  activeId: null,
  collapsed: false,
})

const contextMenu = ref<{ visible: boolean; x: number; y: number; node: OutlineNode | null }>({ visible: false, x: 0, y: 0, node: null });

function handleContextMenu(e: MouseEvent, node: OutlineNode) {
  contextMenu.value = { visible: true, x: e.clientX, y: e.clientY, node };
  setTimeout(() => { contextMenu.value.visible = false; }, 3000);
}

const editNodeId = ref<string | null>(null)
const editText = ref('')
const editInputRef = ref<HTMLInputElement | null>(null)

function startEdit(data: OutlineNode) {
  editNodeId.value = data.id
  editText.value = data.title
  nextTick(() => editInputRef.value?.focus())
}

function finishEdit(data: OutlineNode) {
  if (editText.value.trim() && editText.value.trim() !== data.title) {
    emit('rename-inline', { id: data.id, title: editText.value.trim() })
  }
  editNodeId.value = null
}

function cancelEdit() {
  editNodeId.value = null
}

const emit = defineEmits<{
  'select-node': [node: OutlineNode]
  'add-node': []
  'add-child': [node: OutlineNode]
  'rename': [node: OutlineNode]
  'rename-inline': [data: { id: string; title: string }]
  'ai-outline': [node: OutlineNode]
  'delete-node': [node: OutlineNode]
  'view-history': [node: OutlineNode]
  'regenerate-chapter': [node: OutlineNode]
  'drop': [data: { node: any; target: any; position: string }]
  'toggle-collapse': []
  'generate': []
  'toggle-edit': []
  'save-outline': []
}>()

const tagType = (s?: string) => {
  const map: Record<string, string> = { draft: 'info', outline: 'warning', writing: '', review: 'warning', done: 'success' }
  return (map[s || 'draft'] || 'info') as any
}

const tagLabel = (s?: string) => {
  const map: Record<string, string> = { draft: '草稿', outline: '大纲', writing: '写作中', review: '审阅', done: '完成' }
  return map[s || 'draft'] || '草稿'
}

const handleClick = (data: OutlineNode) => emit('select-node', data)

const handleDrop = (draggingNode: any, dropNode: any, dropType: string) => {
  emit('drop', { node: draggingNode, target: dropNode, position: dropType })
}

const allowDrop = (draggingNode: any, dropNode: any, type: string) => {
  // 允许放在前后和内部
  return true
}

const handleCmd = (cmd: string, data: OutlineNode) => {
  if (cmd === 'add-child') emit('add-child', data)
  if (cmd === 'rename') emit('rename', data)
  if (cmd === 'ai-outline') emit('ai-outline', data)
  if (cmd === 'delete') emit('delete-node', data)
}
</script>

<style lang="scss" scoped>
.outline-tree {
  width: 260px;
  background: rgba(10, 10, 26, 0.6);
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  transition: width 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  overflow: hidden;

  &.collapsed {
    width: 48px;
    border-right: 1px solid rgba(255, 255, 255, 0.06);

    .tree-header {
      padding: 12px 8px;
      justify-content: center;

      .header-left { display: none; }
      .header-right { flex-direction: column; gap: 4px; }
    }
  }
}

.tree-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;

  .header-left {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.85);
  }
}

.tree-toolbar {
  display: flex;
  gap: 6px;
  padding: 8px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
}

.tree-body {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

// 树节点深色覆写
:deep(.el-tree) {
  background: transparent;
  --el-tree-node-hover-bg-color: rgba(99, 102, 241, 0.1);

  .el-tree-node__content {
    height: auto;
    padding: 2px 0;
    background: transparent;
    &:hover { background: rgba(99, 102, 241, 0.08); }
  }

  .el-tree-node.is-current > .el-tree-node__content {
    background: rgba(99, 102, 241, 0.12);
  }

  .el-tree-node__expand-icon {
    color: rgba(255, 255, 255, 0.35);
    font-size: 12px;
  }

  .el-tree__drop-indicator {
    background: #6366F1;
    height: 2px;
  }
}

.tree-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  gap: 8px;
  transition: background 0.2s;

  &.active { background: rgba(99, 102, 241, 0.15); }
}

.node-title {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.75);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
  cursor: text;
}

.node-edit-input {
  flex: 1;
  min-width: 0;
  height: 24px;
  border: 1px solid rgba(99, 102, 241, 0.5);
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.3);
  color: rgba(255, 255, 255, 0.9);
  font-size: 13px;
  padding: 0 6px;
  outline: none;

  &:focus {
    border-color: #6366f1;
    box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.15);
  }
}

.node-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.node-status {
  font-size: 11px;
}

.node-more {
  cursor: pointer;
  color: rgba(255, 255, 255, 0.3);
  font-size: 14px;
  padding: 2px;
  border-radius: 4px;
  transition: all 0.2s;
  &:hover { color: rgba(255, 255, 255, 0.7); background: rgba(255, 255, 255, 0.06); }
}

.tree-empty {
  text-align: center;
  padding: 32px 16px;
  color: rgba(255, 255, 255, 0.3);
  p { margin-bottom: 12px; font-size: 13px; }
}
</style>
