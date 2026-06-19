<template>
  <div class="timeline-panel">
    <header class="panel-header">
      <div class="header-main">
        <div class="title-row">
          <h3 class="panel-title">剧情时间轴</h3>
          <el-tag size="small" round border="false">叙事事件</el-tag>
        </div>
        <p class="panel-lead">
          垂直时间步进：<strong>世界内历法/相对时间</strong>与事件摘要。<strong>写</strong>：幕审计后可由后台 LLM 抽取流逝时间并追加；亦可手动维护。<strong>读</strong>：生成正文前注入上下文，避免时间线崩塌。
        </p>
      </div>
      <el-space class="header-actions" :size="8" align="center">
        <el-button size="small" default @click="showAddModal = true">
          + 添加事件
        </el-button>
        <el-button size="small" type="primary" :loading="loading" @click="loadTimeline">
          刷新
        </el-button>
      </el-space>
    </header>

    <div class="panel-content">
      <el-loading :show="loading">
        <el-empty v-if="timelineEvents.length === 0" description="暂无时间线事件，点击「添加事件」开始规划">
          <template #icon>
            <span style="font-size: 48px">⏱️</span>
          </template>
        </el-empty>

        <div v-else class="timeline-stepper">
          <el-timeline>
            <el-timeline-item
              v-for="(event, index) in sortedEvents"
              :key="event.id || index"
              type="info"
              :title="event.event"
              :time="event.time_point || '未指定时间'"
            >
              <span v-if="event.description" depth="3" style="font-size: 12px; line-height: 1.5">
                {{ event.description }}
              </span>
              <el-space :size="6" style="margin-top: 8px">
                <el-button size="tiny" secondary @click="editEvent(index)">编辑</el-button>
                <el-button size="tiny" type="error" secondary @click="deleteEvent(index)">删除</el-button>
              </el-space>
            </el-timeline-item>
          </el-timeline>
        </div>
      </el-loading>
    </div>

    <!-- 添加/编辑事件模态框 -->
    <el-dialog v-model:show="showAddModal" preset="card" :title="editingIndex >= 0 ? '编辑事件' : '添加事件'" style="width: 600px">
      <el-form ref="formRef" :model="formData" :rules="formRules" label-placement="left" label-width="100">
        <el-form-item label="时间点" path="time_point">
          <el-input
            v-model:value="formData.time_point"
            placeholder="例：第三年冬、2024-01-01、三天后"
          />
        </el-form-item>

        <el-form-item label="事件" path="event">
          <el-input
            v-model:value="formData.event"
            placeholder="事件名称或简述"
          />
        </el-form-item>

        <el-form-item label="详细描述" path="description">
          <el-input
            v-model:value="formData.description"
            type="textarea"
            placeholder="事件的详细描述（可选）"
            :rows="4"
          />
        </el-form-item>
      </el-form>

      <template #action>
        <el-space justify="end">
          <el-button @click="showAddModal = false">取消</el-button>
          <el-button type="primary" @click="handleSubmit">确定</el-button>
        </el-space>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { useMessage } from '@/plotpilot/compat/naive-el'
import { ref, computed, onMounted, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { bibleApi } from '../../api/bible'
import type { TimelineNoteDTO } from '../../api/bible'
import { useWorkbenchRefreshStore } from '../../stores/workbenchRefreshStore'
import { formatApiError, getHttpStatus } from '@plotpilot/utils/apiError'

interface Props {
  slug: string
}

const props = defineProps<Props>()
const message = useMessage()

const loading = ref(false)
const timelineEvents = ref<TimelineNoteDTO[]>([])
const showAddModal = ref(false)
const editingIndex = ref(-1)

const formData = ref({
  time_point: '',
  event: '',
  description: ''
})

const formRules = {
  event: { required: true, message: '请输入事件名称', trigger: 'blur' }
}

const sortedEvents = computed(() => {
  return [...timelineEvents.value]
})

const loadTimeline = async () => {
  loading.value = true
  try {
    const bible = await bibleApi.getBible(props.slug)
    timelineEvents.value = bible.timeline_notes || []
  } catch (error: unknown) {
    if (getHttpStatus(error) !== 404) {
      message.error(formatApiError(error, '加载时间线失败'))
    }
  } finally {
    loading.value = false
  }
}

const handleSubmit = async () => {
  if (!formData.value.event.trim()) {
    message.error('请输入事件名称')
    return
  }

  const newEvent: TimelineNoteDTO = {
    id: editingIndex.value >= 0 ? timelineEvents.value[editingIndex.value].id : `timeline-${Date.now()}`,
    time_point: formData.value.time_point,
    event: formData.value.event,
    description: formData.value.description
  }

  if (editingIndex.value >= 0) {
    timelineEvents.value[editingIndex.value] = newEvent
  } else {
    timelineEvents.value.push(newEvent)
  }

  await saveTimeline()

  showAddModal.value = false
  editingIndex.value = -1
  formData.value = { time_point: '', event: '', description: '' }
}

const editEvent = (index: number) => {
  editingIndex.value = index
  const event = timelineEvents.value[index]
  formData.value = {
    time_point: event.time_point || '',
    event: event.event,
    description: event.description || ''
  }
  showAddModal.value = true
}

const deleteEvent = async (index: number) => {
  timelineEvents.value.splice(index, 1)
  await saveTimeline()
}

const saveTimeline = async () => {
  try {
    const bible = await bibleApi.getBible(props.slug)
    await bibleApi.updateBible(props.slug, {
      ...bible,
      timeline_notes: timelineEvents.value
    })
    message.success('时间线已保存')
  } catch (error: unknown) {
    message.error(formatApiError(error, '保存时间线失败'))
  }
}

watch(() => props.slug, (slug) => {
  if (slug) loadTimeline()
})

// 🔥 监听 chroniclesTick：autopilot 审计完成后刷新时间线（Bible timeline_notes 变化时同步）
const refreshStore = useWorkbenchRefreshStore()
const { chroniclesTick } = storeToRefs(refreshStore)
watch(chroniclesTick, () => void loadTimeline())

onMounted(() => {
  loadTimeline()
})
</script>

<style scoped>
.timeline-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--plotpilot-panel-muted);
}

.panel-header {
  padding: 16px;
  border-bottom: 1px solid var(--plotpilot-split-border);
  background: var(--app-surface);
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}

.header-main {
  flex: 1;
  min-width: 0;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.panel-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--text-color-1);
}

.panel-lead {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--text-color-3);
}

.header-actions {
  flex-shrink: 0;
}

.panel-content {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
}

.event-header {
  display: flex;
  gap: 8px;
  align-items: center;
}

.info-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.timeline-stepper {
  padding: 4px 4px 12px;
}
</style>
