<!--
  时间线组件
  竖向时间轴 + 事件卡片
-->
<template>
  <div class="timeline-view">
    <div class="timeline-header">
      <h3>故事时间线</h3>
      <el-button size="small" type="primary" @click="$emit('add-event')">
        <el-icon><Plus /></el-icon> 添加事件
      </el-button>
    </div>

    <div class="timeline-body" v-if="events.length > 0">
      <div class="timeline-line" />
      <div
        v-for="(event, i) in events"
        :key="event.id"
        :class="['timeline-item', { 'is-first': i === 0, 'is-last': i === events.length - 1 }]"
      >
        <div class="timeline-dot" :style="{ background: dotColor(event.type) }" />
        <div class="timeline-card" @click="$emit('click-event', event)">
          <div class="card-header">
            <span class="event-time">{{ event.time }}</span>
            <el-tag size="small" :type="tagType(event.type)">{{ typeLabel(event.type) }}</el-tag>
          </div>
          <h4 class="event-title">{{ event.title }}</h4>
          <p class="event-desc" v-if="event.description">{{ event.description }}</p>
          <div class="event-chars" v-if="event.characterIds?.length">
            <span class="char-tag" v-for="cid in event.characterIds" :key="cid">
              {{ getCharName(cid) }}
            </span>
          </div>
          <div class="card-actions" @click.stop>
            <el-button link size="small" @click="$emit('edit-event', event)">
              <el-icon><Edit /></el-icon>
            </el-button>
            <el-button link size="small" @click="$emit('delete-event', event)">
              <el-icon><Delete /></el-icon>
            </el-button>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="timeline-empty">
      <el-icon :size="48"><Clock /></el-icon>
      <p>暂无时间线事件</p>
      <p class="hint">点击右上角添加故事事件</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Plus, Edit, Delete, Clock } from '@element-plus/icons-vue'

export interface TimelineEvent {
  id: string
  time: string
  title: string
  description?: string
  type?: string
  characterIds?: string[]
}

interface Props {
  events: TimelineEvent[]
  characterMap?: Record<string, string>  // id -> name
}

const props = withDefaults(defineProps<Props>(), {
  characterMap: () => ({}),
})

defineEmits<{
  'add-event': []
  'click-event': [event: TimelineEvent]
  'edit-event': [event: TimelineEvent]
  'delete-event': [event: TimelineEvent]
}>()

const getCharName = (id: string) => props.characterMap[id] || '未知'

const dotColor = (type?: string) => {
  const map: Record<string, string> = {
    birth: '#10B981',
    battle: '#EF4444',
    meeting: '#6366F1',
    conflict: '#F59E0B',
    turning: '#EC4899',
    ending: '#8B5CF6',
  }
  return map[type || ''] || '#6366F1'
}

const tagType = (type?: string) => {
  const map: Record<string, string> = {
    birth: 'success',
    battle: 'danger',
    meeting: '',
    conflict: 'warning',
    turning: 'warning',
    ending: 'info',
  }
  return (map[type || ''] || 'info') as any
}

const typeLabel = (type?: string) => {
  const map: Record<string, string> = {
    birth: '出生',
    battle: '战斗',
    meeting: '相遇',
    conflict: '冲突',
    turning: '转折',
    ending: '结局',
  }
  return map[type || ''] || '事件'
}
</script>

<style lang="scss" scoped>
.timeline-view {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.timeline-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 0 16px;

  h3 {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin: 0;
  }
}

.timeline-body {
  position: relative;
  padding-left: 28px;
  flex: 1;
  overflow-y: auto;
}

.timeline-line {
  position: absolute;
  left: 8px;
  top: 8px;
  bottom: 8px;
  width: 2px;
  background: linear-gradient(180deg, rgba(99, 102, 241, 0.4), rgba(99, 102, 241, 0.1));
}

.timeline-item {
  position: relative;
  margin-bottom: 20px;
}

.timeline-dot {
  position: absolute;
  left: -24px;
  top: 16px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.15);
  box-shadow: 0 0 8px rgba(99, 102, 241, 0.3);
  z-index: 1;
}

.timeline-card {
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 16px 20px;
  cursor: pointer;
  transition: all 0.3s;
  position: relative;

  &:hover {
    background: rgba(99, 102, 241, 0.06);
    border-color: rgba(99, 102, 241, 0.15);
  }
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.event-time {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.4);
  font-variant-numeric: tabular-nums;
}

.event-title {
  font-size: 15px;
  font-weight: 600;
  color: #fff;
  margin: 0 0 6px;
}

.event-desc {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.55);
  line-height: 1.5;
  margin: 0 0 10px;
}

.event-chars {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.char-tag {
  font-size: 12px;
  color: #A5B4FC;
  background: rgba(99, 102, 241, 0.1);
  padding: 2px 8px;
  border-radius: 10px;
}

.card-actions {
  position: absolute;
  top: 12px;
  right: 12px;
  display: flex;
  gap: 2px;
  opacity: 0;
  transition: opacity 0.2s;
}

.timeline-card:hover .card-actions {
  opacity: 1;
}

.timeline-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.25);
  gap: 8px;

  p { margin: 0; font-size: 14px; }
  .hint { font-size: 12px; color: rgba(255, 255, 255, 0.15); }
}
</style>
