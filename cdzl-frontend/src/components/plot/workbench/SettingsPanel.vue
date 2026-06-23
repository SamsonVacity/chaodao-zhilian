<script setup lang="ts">
/**
 * PlotPilot 右侧设置面板
 * 原版 SettingsPanel 的 1:1 复刻
 * 分为「写作支撑」、「作品基础」、「AI 工具」三组 + 底部日志面板
 */
import { ref } from 'vue'
import { NButton, NIcon, NCollapse, NCollapseItem, NTag } from 'naive-ui'
import {
  ChevronBackOutline, CompassOutline, NewspaperOutline,
  BookOutline, FlashOutline, BulbOutline, GlobeOutline,
  LibraryOutline, PeopleOutline, CubeOutline,
  TrailSignOutline, PulseOutline, GitBranchOutline,
  DocumentTextOutline, ShieldCheckmarkOutline,
  TerminalOutline
} from '@vicons/ionicons5'
import LogPanel from '@/components/plot/panels/LogPanel.vue'

const props = defineProps<{
  novelId: string
  collapsed?: boolean
}>()

const emit = defineEmits<{
  (e: 'toggle-collapse'): void
  (e: 'navigate', panel: string): void
}>()

const showLogs = ref(false)

interface PanelItem {
  key: string
  label: string
  icon: any
  badge?: string
}

const writingSupport: PanelItem[] = [
  { key: 'context', label: '叙事简报', icon: NewspaperOutline },
  { key: 'dashboard', label: '叙事面板', icon: CompassOutline },
  { key: 'foreshadow', label: '伏笔账本', icon: TrailSignOutline },
  { key: 'evolution', label: '故事演进', icon: GitBranchOutline },
]

const worldBuilding: PanelItem[] = [
  { key: 'bible', label: '作品设定', icon: BookOutline },
  { key: 'world', label: '世界观', icon: GlobeOutline },
  { key: 'knowledge', label: '知识库', icon: LibraryOutline },
  { key: 'characters', label: '角色档案', icon: PeopleOutline },
  { key: 'props', label: '手稿道具', icon: CubeOutline },
]

const toolsGroup: PanelItem[] = [
  { key: 'generation', label: 'AI 生成', icon: FlashOutline },
  { key: 'autopilot', label: '自动推进', icon: PulseOutline },
  { key: 'guardrails', label: '质量护栏', icon: ShieldCheckmarkOutline },
  { key: 'manuscript', label: '手稿索引', icon: DocumentTextOutline },
]
</script>

<template>
  <aside class="settings-panel" :class="{ collapsed: collapsed }">
    <!-- 折叠按钮 -->
    <button class="collapse-toggle" @click="emit('toggle-collapse')">
      <NIcon size="16"><ChevronBackOutline /></NIcon>
    </button>

    <div class="panel-inner" v-if="!collapsed">
      <div class="panel-header-text">工具面板</div>

      <!-- 写作支撑 -->
      <div class="panel-group">
        <div class="group-label">写作支撑</div>
        <button
          v-for="item in writingSupport"
          :key="item.key"
          class="panel-btn"
          @click="emit('navigate', item.key)"
        >
          <NIcon size="15"><component :is="item.icon" /></NIcon>
          <span>{{ item.label }}</span>
        </button>
      </div>

      <!-- 作品基础 -->
      <div class="panel-group">
        <div class="group-label">作品基础</div>
        <button
          v-for="item in worldBuilding"
          :key="item.key"
          class="panel-btn"
          @click="emit('navigate', item.key)"
        >
          <NIcon size="15"><component :is="item.icon" /></NIcon>
          <span>{{ item.label }}</span>
        </button>
      </div>

      <!-- AI 工具 -->
      <div class="panel-group">
        <div class="group-label">AI 工具</div>
        <button
          v-for="item in toolsGroup"
          :key="item.key"
          class="panel-btn"
          @click="emit('navigate', item.key)"
        >
          <NIcon size="15"><component :is="item.icon" /></NIcon>
          <span>{{ item.label }}</span>
        </button>
      </div>

      <!-- 实时日志 -->
      <div class="panel-group">
        <button class="panel-btn log-toggle" @click="showLogs = !showLogs">
          <NIcon size="15"><TerminalOutline /></NIcon>
          <span>实时日志</span>
          <span class="log-chevron" :class="{ open: showLogs }">▾</span>
        </button>
        <div v-if="showLogs" class="log-section">
          <LogPanel />
        </div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.settings-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  border-left: 1px solid rgba(255, 255, 255, 0.05);
  position: relative;
  transition: width 0.2s ease;
  flex-shrink: 0;
}
.settings-panel.collapsed {
  width: 32px !important;
}

.collapse-toggle {
  position: absolute;
  top: 12px;
  left: -14px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(15, 15, 35, 0.95);
  color: rgba(255, 255, 255, 0.5);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  z-index: 10;
}
.collapse-toggle:hover {
  color: #06b6d4;
  border-color: #06b6d4;
}
.collapsed .collapse-toggle {
  left: 2px;
  transform: rotate(180deg);
}

.panel-inner {
  padding: 12px;
  overflow-y: auto;
}

.panel-header-text {
  font-size: 11px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.3);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 16px;
}

.panel-group {
  margin-bottom: 20px;
}

.group-label {
  font-size: 10px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.2);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 6px;
  padding: 0 6px;
}

.panel-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.45);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s;
  text-align: left;
}
.panel-btn:hover {
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.75);
}
.panel-btn:active {
  background: rgba(6, 182, 212, 0.08);
}

/* 滚动条 */
.panel-inner::-webkit-scrollbar {
  width: 3px;
}
.panel-inner::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.08);
  border-radius: 1.5px;
}

/* 日志区域 */
.log-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
}
.log-chevron {
  margin-left: auto;
  font-size: 10px;
  color: rgba(255,255,255,0.2);
  transition: transform 0.2s;
}
.log-chevron.open {
  transform: rotate(180deg);
}
.log-section {
  margin-top: 8px;
  border: 1px solid rgba(255,255,255,0.06);
  border-radius: 8px;
  overflow: hidden;
  max-height: 260px;
}
</style>
