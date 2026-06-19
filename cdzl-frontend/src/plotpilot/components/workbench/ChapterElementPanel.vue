<template>
  <div class="ce-panel">
    <el-empty v-if="!currentChapterNumber" description="请先从左侧选择一个章节" style="margin-top: 40px" />

    <el-scrollbar v-else class="ce-scroll">
      <el-space vertical :size="12" style="padding: 8px 4px 16px">
        <el-alert v-if="readOnly" type="warning" :show-icon="true" size="small">
          托管运行中：仅可查看
        </el-alert>

        <!-- 人物/地点/道具 -->
        <el-card size="small" border="true" class="ce-card-elements">
          <template #header>
            <div class="ce-card-header-row">
              <span class="card-title">👥 人物 / 地点 / 道具</span>
              <el-space :size="6">
                <el-select
                  v-model:value="filterType"
                  :options="elementTypeOptions"
                  size="small"
                  style="width: 80px"
                  clearable
                  placeholder="类型"
                  @update:model-value="loadElements"
                />
                <el-button size="small" default :loading="loading" @click="loadElements">刷新</el-button>
              </el-space>
            </div>
          </template>
          <template #header-extra>
            <span depth="3" style="font-size: 11px">本章涉及的元素，来自叙事同步</span>
          </template>

          <el-loading :show="loading">
            <el-space vertical :size="8">
              <el-space v-if="groupedCharacters.length" vertical :size="6">
                <span strong class="ce-group-label">👤 人物</span>
                <el-space vertical :size="4">
                  <div v-for="elem in groupedCharacters" :key="elem.id" class="ce-item-readonly">
                    <span class="ce-element-name">{{ getElementDisplayName(elem.element_id, 'character') }}</span>
                    <el-tag size="tiny" round type="default">{{ relationLabel(elem.relation_type) }}</el-tag>
                    <el-tag :type="getImportanceType(elem.importance)" size="tiny" round>
                      {{ importanceLabel(elem.importance) }}
                    </el-tag>
                    <span v-if="elem.notes" depth="3" style="font-size: 12px; margin-left: 8px">
                      {{ elem.notes }}
                    </span>
                  </div>
                </el-space>
              </el-space>

              <el-space v-if="groupedLocations.length" vertical :size="6">
                <span strong class="ce-group-label">📍 地点</span>
                <el-space vertical :size="4">
                  <div v-for="elem in groupedLocations" :key="elem.id" class="ce-item-readonly">
                    <span class="ce-element-name">{{ getElementDisplayName(elem.element_id, 'location') }}</span>
                    <el-tag size="tiny" round type="default">{{ relationLabel(elem.relation_type) }}</el-tag>
                    <el-tag :type="getImportanceType(elem.importance)" size="tiny" round>
                      {{ importanceLabel(elem.importance) }}
                    </el-tag>
                    <span v-if="elem.notes" depth="3" style="font-size: 12px; margin-left: 8px">
                      {{ elem.notes }}
                    </span>
                  </div>
                </el-space>
              </el-space>

              <el-space v-if="groupedOther.length" vertical :size="6">
                <span strong class="ce-group-label">📦 其他</span>
                <el-space vertical :size="4">
                  <div v-for="elem in groupedOther" :key="elem.id" class="ce-item-readonly">
                    <el-tag :type="elemTypeColor(elem.element_type)" size="tiny" round>
                      {{ elemTypeLabel(elem.element_type) }}
                    </el-tag>
                    <span class="ce-element-name">{{ getElementDisplayName(elem.element_id, elem.element_type) }}</span>
                    <el-tag size="tiny" round type="default">{{ relationLabel(elem.relation_type) }}</el-tag>
                    <el-tag :type="getImportanceType(elem.importance)" size="tiny" round>
                      {{ importanceLabel(elem.importance) }}
                    </el-tag>
                    <span v-if="elem.notes" depth="3" style="font-size: 12px; margin-left: 8px">
                      {{ elem.notes }}
                    </span>
                  </div>
                </el-space>
              </el-space>

              <el-empty v-if="!loading && elements.length === 0" description="暂无关联元素" size="small" />
            </el-space>
          </el-loading>
        </el-card>

        <!-- 伏笔回收建议 -->
        <el-card size="small" :bordered="true">
          <template #header>
            <span class="card-title">🔗 伏笔回收建议</span>
          </template>
          <ForeshadowChapterSuggestionsPanel
            :slug="slug"
            :current-chapter-number="currentChapterNumber"
            :prefill-outline="chapterPlan?.outline || ''"
            embedded
            compact
            auto-run
          />
        </el-card>

        <!-- AI 审阅与质检 -->
        <el-card
          v-if="lastWorkflowResult && qcChapterNumber != null"
          size="small"
          :bordered="true"
        >
          <template #header>
            <span class="card-title">✨ AI 生成质检</span>
          </template>
          <el-space vertical :size="10">
            <el-alert
              v-if="currentChapterNumber !== qcChapterNumber"
              type="info"
              size="small"
            >
              为第 {{ qcChapterNumber }} 章质检结果
            </el-alert>

            <ConsistencyReportPanel
              :report="lastWorkflowResult.consistency_report"
              :token-count="lastWorkflowResult.token_count"
              @location-click="onLocationClick"
            />

            <el-collapse
              v-if="lastWorkflowResult.style_warnings && lastWorkflowResult.style_warnings.length > 0"
              class="qc-collapse"
            >
              <el-collapse-item :title="`俗套句式 ${lastWorkflowResult.style_warnings.length} 处`" name="cliche">
                <el-space vertical :size="6">
                  <el-alert
                    v-for="(w, i) in lastWorkflowResult.style_warnings"
                    :key="i"
                    :type="w.severity === 'warning' ? 'warning' : 'info'"
                    :title="w.pattern"
                    size="small"
                  >
                    「{{ w.text }}」
                  </el-alert>
                </el-space>
              </el-collapse-item>
            </el-collapse>

            <el-collapse v-if="ghostAnnotationLines.length > 0" class="qc-collapse">
              <el-collapse-item :title="`冲突批注 ${ghostAnnotationLines.length} 条`" name="ghost">
                <el-space vertical :size="6">
                  <el-alert
                    v-for="(line, gi) in ghostAnnotationLines"
                    :key="gi"
                    type="warning"
                    size="small"
                  >
                    {{ line }}
                  </el-alert>
                </el-space>
              </el-collapse-item>
            </el-collapse>
          </el-space>
        </el-card>
      </el-space>
    </el-scrollbar>
  </div>
</template>

<script setup lang="ts">
import { useMessage } from '@/plotpilot/compat/naive-el'
import { ref, watch, onMounted, computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useDebouncedTask } from '../../composables/useDebouncedTask'
import { useWorkbenchRefreshStore } from '../../stores/workbenchRefreshStore'
import { runtimePerformance } from '../../config/performance'
import { chapterElementApi } from '../../api/chapterElement'
import type { ChapterElementDTO, ElementType } from '../../api/chapterElement'
import { planningApi } from '../../api/planning'
import type { StoryNode } from '../../api/planning'
import { bibleApi, type CharacterDTO, type LocationDTO } from '../../api/bible'
import type { GenerateChapterWorkflowResponse } from '../../api/workflow'
import type { AutopilotChapterAudit } from './ChapterStatusPanel.vue'
import ForeshadowChapterSuggestionsPanel from './ForeshadowChapterSuggestionsPanel.vue'
import ConsistencyReportPanel from './ConsistencyReportPanel.vue'
import {
  CHAPTER_ELEMENT_IMPORTANCE_OPTIONS,
  CHAPTER_ELEMENT_RELATION_TYPE_OPTIONS,
  CHAPTER_ELEMENT_TYPE_OPTIONS,
  getChapterElementImportanceLabel,
  getChapterElementImportanceTagType,
  getChapterElementRelationLabel,
  getChapterElementTypeLabel,
  getChapterElementTypeTagType,
} from '../../domain/chapterElement'

const props = withDefaults(
  defineProps<{
    slug: string
    currentChapterNumber?: number | null
    readOnly?: boolean
    lastWorkflowResult?: GenerateChapterWorkflowResponse | null
    qcChapterNumber?: number | null
    autopilotChapterReview?: AutopilotChapterAudit | null
  }>(),
  {
    currentChapterNumber: null,
    readOnly: false,
    lastWorkflowResult: null,
    qcChapterNumber: null,
    autopilotChapterReview: null,
  }
)

const message = useMessage()

const elements = ref<ChapterElementDTO[]>([])
const loading = ref(false)
const storyNodeId = ref<string | null>(null)
const chapterPlan = ref<StoryNode | null>(null)
const filterType = ref<ElementType | undefined>(undefined)

// Bible 数据用于 ID -> name 映射
const bibleCharacters = ref<CharacterDTO[]>([])
const bibleLocations = ref<LocationDTO[]>([])

const elementTypeOptions = CHAPTER_ELEMENT_TYPE_OPTIONS
const relationTypeOptions = CHAPTER_ELEMENT_RELATION_TYPE_OPTIONS
const importanceOptions = CHAPTER_ELEMENT_IMPORTANCE_OPTIONS
const elemTypeLabel = getChapterElementTypeLabel
const elemTypeColor = getChapterElementTypeTagType
const importanceLabel = getChapterElementImportanceLabel
const relationLabel = getChapterElementRelationLabel
const getImportanceType = getChapterElementImportanceTagType

// 获取元素显示名称（从 Bible 映射）
const getElementDisplayName = (elementId: string, type: string): string => {
  if (type === 'character') {
    const char = bibleCharacters.value.find(c => c.id === elementId)
    if (char) return char.name
  }
  if (type === 'location') {
    const loc = bibleLocations.value.find(l => l.id === elementId)
    if (loc) return loc.name
  }
  return elementId
}

const groupedCharacters = computed(() =>
  elements.value.filter(e => e.element_type === 'character')
)
const groupedLocations = computed(() =>
  elements.value.filter(e => e.element_type === 'location')
)
const groupedOther = computed(() =>
  elements.value.filter(e => e.element_type !== 'character' && e.element_type !== 'location')
)

const ghostAnnotationLines = computed(() => {
  const raw = props.lastWorkflowResult?.ghost_annotations
  if (!raw || !Array.isArray(raw) || raw.length === 0) return []
  const lines: string[] = []
  for (const item of raw) {
    if (item == null) continue
    if (typeof item === 'string') {
      lines.push(item)
      continue
    }
    if (typeof item === 'object') {
      const o = item as Record<string, unknown>
      const msg =
        (typeof o.message === 'string' && o.message) ||
        (typeof o.summary === 'string' && o.summary) ||
        (typeof o.text === 'string' && o.text) ||
        JSON.stringify(o)
      lines.push(msg)
    }
  }
  return lines
})

function findChapterNode(nodes: StoryNode[], num: number): StoryNode | null {
  for (const node of nodes) {
    if (node.node_type === 'chapter' && node.number === num) return node
    if (node.children?.length) {
      const found = findChapterNode(node.children, num)
      if (found) return found
    }
  }
  return null
}

const resolveStoryNode = async () => {
  if (!props.currentChapterNumber) {
    storyNodeId.value = null
    chapterPlan.value = null
    return
  }
  try {
    const res = await planningApi.getStructure(props.slug)
    const roots = res.data?.nodes ?? []
    const node = findChapterNode(roots, props.currentChapterNumber)
    if (node) {
      storyNodeId.value = node.id
      chapterPlan.value = node
    } else {
      storyNodeId.value = null
      chapterPlan.value = null
    }
  } catch {
    /* 保留上一份，避免 deskTick 抖动时整块清空 */
  }
}

const loadElements = async () => {
  if (!storyNodeId.value) return
  loading.value = true
  try {
    const res = await chapterElementApi.getElements(storyNodeId.value, filterType.value)
    elements.value = res.data
  } catch {
    message.error('加载章节元素失败')
  } finally {
    loading.value = false
  }
}

// 加载 Bible 数据用于名称映射
async function loadBible() {
  try {
    const bible = await bibleApi.getBible(props.slug)
    bibleCharacters.value = bible.characters || []
    bibleLocations.value = bible.locations || []
  } catch {
    bibleCharacters.value = []
    bibleLocations.value = []
  }
}

function onLocationClick(location: number) {
  message.info(`问题位置约在第 ${location} 字附近`)
}

watch(() => props.slug, async (slug) => {
  if (slug) {
    elements.value = []
    storyNodeId.value = null
    chapterPlan.value = null
    await Promise.all([
      loadBible(),
      resolveStoryNode(),
      loadElements()
    ])
  }
})

watch(() => props.currentChapterNumber, async () => {
  await resolveStoryNode()
  await loadElements()
}, { immediate: false })

const refreshStore = useWorkbenchRefreshStore()
const { deskTick } = storeToRefs(refreshStore)
const deskTickReload = useDebouncedTask(
  async () => {
    await resolveStoryNode()
    await loadElements()
  },
  () => runtimePerformance.workbench.deskTickDebounceMs,
)
watch(deskTick, () => {
  deskTickReload.schedule()
})

onMounted(async () => {
  await loadBible()
  await resolveStoryNode()
  await loadElements()
})
</script>

<style scoped>
.ce-panel {
  padding: 0;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.ce-scroll {
  flex: 1;
  min-height: 0;
}

.card-title {
  font-size: 13px;
  font-weight: 600;
}

/* 元素分组标签 */
.ce-group-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--n-text-color-1);
}

/* 元素卡片头部 */
.ce-card-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
}

/* 只读元素项 */
.ce-item-readonly {
  display: flex;
  align-items: center;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--n-color-modal);
  border: 1px solid var(--n-border-color);
  transition: all 0.2s ease;
}

.ce-item-readonly:hover {
  border-color: var(--n-primary-color);
  background: rgba(99, 102, 241, 0.02);
}

.ce-element-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--n-text-color-1);
  margin-right: 8px;
}

/* 质检折叠 */
.qc-collapse :deep(.n-collapse-item__header) {
  font-size: 12px;
}
</style>
