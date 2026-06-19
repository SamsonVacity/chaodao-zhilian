<template>
  <el-drawer :show="true" :width="340" placement="right" @update:model-value="$emit('close')">
    <el-drawer-content :title="prop.name" closable>
      <el-space vertical :size="12">
        <el-space align="center">
          <el-tag :type="LIFECYCLE_TAG_TYPES[prop.lifecycle_state]" size="small">
            {{ LIFECYCLE_LABELS[prop.lifecycle_state] }}
          </el-tag>
          <el-tag size="small" type="default">{{ CATEGORY_ICONS[prop.prop_category] }} {{ CATEGORY_LABELS[prop.prop_category] }}</el-tag>
        </el-space>
        <span depth="3" style="font-size:12px">{{ prop.description || '暂无描述' }}</span>
        <div v-if="prop.holder_character_id">
          <span>持有者: </span>
          <span strong>{{ holderName }}</span>
        </div>

        <el-space v-if="prop.lifecycle_state === 'DAMAGED'" :size="8">
          <el-button size="small" type="primary" plain :loading="acting" @click="quickEvent('REPAIRED')">
            🔧 修复
          </el-button>
        </el-space>

        <el-divider style="margin:4px 0">事件时间线</el-divider>
        <el-loading :show="eventsLoading">
          <el-empty v-if="!eventsLoading && events.length === 0" description="暂无事件记录" size="small" />
          <el-timeline v-else>
            <el-timeline-item
              v-for="ev in events"
              :key="ev.id"
              :type="eventTagType(ev.event_type)"
              :title="`第${ev.chapter_number}章 · ${EVENT_LABELS[ev.event_type] ?? ev.event_type}`"
            >
              <span depth="3" style="font-size:11px">
                {{ ev.description }}
                <el-tag size="small" :type="ev.source === 'MANUAL' ? 'warning' : 'default'" style="margin-left:4px">
                  {{ ev.source === 'MANUAL' ? '手动' : ev.source === 'AUTO_LLM' ? 'AI' : '标记' }}
                </el-tag>
              </span>
            </el-timeline-item>
          </el-timeline>
        </el-loading>

        <el-button size="small" plain block @click="showAddEvent = true">＋ 手动记录事件</el-button>
      </el-space>

      <el-dialog v-model:show="showAddEvent" preset="dialog" title="记录事件" positive-text="保存" @positive-click="submitEvent">
        <el-form size="small" label-position="top">
          <el-form-item label="章节">
            <el-input-number v-model:value="eventForm.chapter_number" :min="1" style="width:100%" />
          </el-form-item>
          <el-form-item label="事件类型">
            <el-select v-model:value="eventForm.event_type" :options="eventTypeOptions" />
          </el-form-item>
          <el-form-item label="描述">
            <el-input v-model:value="eventForm.description" placeholder="一句话描述" />
          </el-form-item>
        </el-form>
      </el-dialog>
    </el-drawer-content>
  </el-drawer>
</template>

<script setup lang="ts">
import { useMessage } from '@/plotpilot/compat/naive-el'
import { computed, onMounted, ref } from 'vue'
import {
  propApi, type PropDTO, type PropEventDTO,
  LIFECYCLE_LABELS, LIFECYCLE_TAG_TYPES, CATEGORY_LABELS, CATEGORY_ICONS,
} from '@plotpilot/api/propApi'

const props = defineProps<{
  prop: PropDTO
  slug: string
  charOptions: { label: string; value: string }[]
}>()
const emit = defineEmits<{ close: []; updated: [] }>()
const message = useMessage()

const events = ref<PropEventDTO[]>([])
const eventsLoading = ref(false)
const showAddEvent = ref(false)
const acting = ref(false)
const eventForm = ref({ chapter_number: 1, event_type: 'USED', description: '' })

const EVENT_LABELS: Record<string, string> = {
  INTRODUCED: '登场', USED: '使用', TRANSFERRED: '转移',
  DAMAGED: '损毁', REPAIRED: '修复', UPGRADED: '强化', RESOLVED: '结局',
}

const eventTypeOptions = Object.entries(EVENT_LABELS).map(([v, l]) => ({ label: l, value: v }))

const holderName = computed(() => {
  if (!props.prop.holder_character_id) return ''
  return props.charOptions.find(c => c.value === props.prop.holder_character_id)?.label ?? props.prop.holder_character_id.slice(0, 8)
})

function eventTagType(t: string): 'default' | 'info' | 'success' | 'warning' | 'error' {
  if (t === 'DAMAGED') return 'error'
  if (t === 'REPAIRED' || t === 'INTRODUCED') return 'success'
  if (t === 'TRANSFERRED') return 'warning'
  return 'info'
}

async function loadEvents() {
  eventsLoading.value = true
  try {
    events.value = await propApi.listEvents(props.slug, props.prop.id)
  } finally {
    eventsLoading.value = false
  }
}

async function quickEvent(type: string) {
  acting.value = true
  try {
    await propApi.createEvent(props.slug, props.prop.id, {
      chapter_number: 1,
      event_type: type,
      description: `手动标记: ${EVENT_LABELS[type] ?? type}`,
    })
    message.success('已记录')
    emit('updated')
    await loadEvents()
  } catch {
    message.error('操作失败')
  } finally {
    acting.value = false
  }
}

async function submitEvent() {
  try {
    await propApi.createEvent(props.slug, props.prop.id, eventForm.value)
    message.success('已记录')
    showAddEvent.value = false
    emit('updated')
    await loadEvents()
  } catch {
    message.error('保存失败')
    return false
  }
}

onMounted(() => void loadEvents())
</script>
