<template>
  <div class="trace-panel">
    <div class="trace-header">
      <span strong style="font-size: 14px">🔍 引擎溯源</span>
      <el-space :size="8">
        <el-select
          v-if="activeTab === 'engine'"
          v-model:value="filterNodeType"
          :options="nodeTypeOptions"
          placeholder="节点类型"
          clearable
          size="small"
          style="width: 110px"
        />
        <el-select
          v-if="activeTab === 'ai'"
          v-model:value="filterStage"
          :options="stageFilterOptions"
          placeholder="阶段筛选"
          clearable
          filterable
          size="small"
          style="width: 140px"
        />
        <el-button size="small" :loading="loading" @click="load">刷新</el-button>
      </el-space>
    </div>

    <el-tabs v-model:value="activeTab" size="small" animated type="bar">
      <!-- Tab 1: 旧版引擎溯源 -->
      <el-tab-pane name="engine" tab="引擎操作">
        <el-loading :show="loading">
          <el-card v-if="stats" size="small" border="true" class="stats-card">
            <template #header><span class="card-title">统计概览</span></template>
            <el-space :size="16" align="center">
              <div class="stat-item">
                <span depth="3" style="font-size: 11px">总记录</span>
                <span strong style="font-size: 18px">{{ stats.total_traces }}</span>
              </div>
              <div class="stat-item">
                <span depth="3" style="font-size: 11px">平均评分</span>
                <span strong style="font-size: 18px" :style="{ color: scoreColor(stats.avg_score) }">
                  {{ stats.avg_score !== null ? (stats.avg_score * 100).toFixed(0) : '—' }}
                </span>
              </div>
              <div class="stat-item">
                <span depth="3" style="font-size: 11px">平均耗时</span>
                <span strong style="font-size: 18px">{{ stats.avg_duration_ms.toFixed(0) }}ms</span>
              </div>
            </el-space>
            <div v-if="Object.keys(stats.by_node_type).length > 0" class="stats-breakdown">
              <span depth="3" style="font-size: 11px; display: block; margin-bottom: 4px">节点分布</span>
              <el-space :size="6">
                <el-tag v-for="(count, type) in stats.by_node_type" :key="String(type)" size="tiny" round>
                  {{ nodeTypeLabel(String(type)) }}: {{ count }}
                </el-tag>
              </el-space>
            </div>
          </el-card>

          <div v-if="traces.length > 0" class="trace-list">
            <div v-for="t in traces" :key="t.trace_id" class="trace-item">
              <div class="trace-meta">
                <el-tag :type="nodeTypeTagType(t.node_type)" size="tiny" round>
                  {{ nodeTypeLabel(t.node_type) }}
                </el-tag>
                <el-tag size="tiny" :bordered="false">{{ t.operation }}</el-tag>
                <span v-if="t.score !== null" depth="3" style="font-size: 11px">
                  评分 {{ (t.score * 100).toFixed(0) }}
                </span>
                <span depth="3" style="font-size: 10px">{{ t.duration_ms }}ms</span>
              </div>
              <div v-if="t.input_summary" class="trace-summary">
                <span depth="3" style="font-size: 11px">{{ t.input_summary }}</span>
              </div>
              <div v-if="t.violations.length > 0" class="trace-violations">
                <span style="font-size: 11px; color: #f59e0b">⚠ {{ t.violations.length }} 项违规</span>
              </div>
              <span depth="3" style="font-size: 10px">{{ formatTime(t.timestamp) }}</span>
            </div>
          </div>

          <el-empty v-else-if="!loading" description="暂无溯源记录" size="small" style="margin-top: 24px" />
        </el-loading>
      </el-tab-pane>

      <!-- Tab 2: AI 调用链路 -->
      <el-tab-pane name="ai" tab="AI 调用">
        <el-loading :show="loading">
          <!-- AI 阶段分布 -->
          <el-card v-if="aiStages.length > 0" size="small" :bordered="true" class="stats-card">
            <template #header><span class="card-title">阶段分布</span></template>
            <el-space :size="6">
              <el-tag
                v-for="s in aiStages.slice(0, 12)"
                :key="s.stage"
                size="tiny"
                round
                :type="stageTagType(s.stage)"
                style="cursor: pointer"
                @click="filterStage = s.stage"
              >
                {{ s.stage_label || s.stage }}: {{ s.cnt }}
              </el-tag>
              <span v-if="aiStages.length > 12" depth="3" style="font-size: 11px">
                +{{ aiStages.length - 12 }} 更多
              </span>
            </el-space>
          </el-card>

          <!-- AI Span 列表 -->
          <div v-if="aiSpans.length > 0" class="trace-list">
            <div v-for="s in aiSpans" :key="`${s.trace_id}-${s.span_id}`" class="trace-item">
              <div class="trace-meta">
                <el-tag :type="stageTagType(s.stage)" size="tiny" round>
                  {{ s.stage_label || stageLabel(s.stage) || s.phase }}
                </el-tag>
                <el-tag v-if="s.model" size="tiny" :bordered="false">{{ s.model }}</el-tag>
                <span v-if="s.token_input" depth="3" style="font-size: 10px">
                  in:{{ s.token_input }} out:{{ s.token_output }}
                </span>
                <span depth="3" style="font-size: 10px">{{ s.latency_ms }}ms</span>
                <el-tag v-if="s.error" type="error" size="tiny" round>error</el-tag>
              </div>
              <!-- prompt/response preview (expandable) -->
              <el-collapse v-if="s.prompt_preview || s.response_preview">
                <el-collapse-item title="查看 Prompt / Response" size="small">
                  <div v-if="s.prompt_preview" class="code-block">
                    <span depth="3" style="font-size: 10px; font-weight: 600">Prompt</span>
                    <span code style="font-size: 11px; white-space: pre-wrap; word-break: break-all">
                      {{ typeof s.prompt_preview === 'string' ? s.prompt_preview : JSON.stringify(s.prompt_preview, null, 2) }}
                    </span>
                  </div>
                  <div v-if="s.response_preview" class="code-block" style="margin-top: 8px">
                    <span depth="3" style="font-size: 10px; font-weight: 600">Response</span>
                    <span code style="font-size: 11px; white-space: pre-wrap; word-break: break-all">
                      {{ typeof s.response_preview === 'string' ? s.response_preview : JSON.stringify(s.response_preview, null, 2) }}
                    </span>
                  </div>
                </el-collapse-item>
              </el-collapse>
              <span v-if="s.error" depth="3" style="font-size: 10px; color: #ef4444">{{ s.error }}</span>
              <span depth="3" style="font-size: 10px">{{ formatTime(s.created_at) }}</span>
            </div>
          </div>

          <el-empty v-else-if="!loading" description="暂无 AI 调用记录" size="small" style="margin-top: 24px" />
        </el-loading>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import { storeToRefs } from 'pinia'
import {
  traceApi,
  type TraceDTO,
  type TraceStatsDTO,
  type AiTraceSpanDTO,
  type AiStageDTO,
} from '@plotpilot/api/engineCore'
import { useWorkbenchRefreshStore } from '@plotpilot/stores/workbenchRefreshStore'
import { stageLabel, STAGE_BY_KEY } from '@plotpilot/constants/aiCallStages'
import {
  TRACE_NODE_TYPE_OPTIONS,
  getAiStageTagType,
  getScoreColor,
  getTraceNodeTypeLabel,
  getTraceNodeTypeTagType,
} from '@plotpilot/domain/trace'

const props = defineProps<{ slug: string }>()

const workbenchRefresh = useWorkbenchRefreshStore()
const { deskTick } = storeToRefs(workbenchRefresh)

const activeTab = ref<'engine' | 'ai'>('ai')
const loading = ref(false)

// ── 旧版引擎 ──
const traces = ref<TraceDTO[]>([])
const stats = ref<TraceStatsDTO | null>(null)
const filterNodeType = ref<string | null>(null)

// ── AI Trace ──
const aiSpans = ref<AiTraceSpanDTO[]>([])
const aiStages = ref<AiStageDTO[]>([])
const filterStage = ref<string | null>(null)

const nodeTypeOptions = TRACE_NODE_TYPE_OPTIONS

const stageFilterOptions = computed(() => {
  const items: { label: string; value: string }[] = aiStages.value.map(s => ({
    label: `${s.stage_label || s.stage} (${s.cnt})`,
    value: s.stage,
  }))
  for (const sd of Object.values(STAGE_BY_KEY)) {
    if (!items.find(i => i.value === sd.key)) {
      items.push({ label: `${sd.label} (0)`, value: sd.key })
    }
  }
  return items
})

const nodeTypeLabel = getTraceNodeTypeLabel
const nodeTypeTagType = getTraceNodeTypeTagType
const stageTagType = getAiStageTagType
const scoreColor = getScoreColor

function formatTime(ts: string): string {
  if (!ts) return ''
  try {
    const d = new Date(ts)
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  } catch {
    return ts
  }
}

async function load() {
  if (!props.slug) return
  loading.value = true
  try {
    if (activeTab.value === 'engine') {
      const params: Record<string, unknown> = { limit: 50 }
      if (filterNodeType.value) params.node_type = filterNodeType.value
      const [traceRes, statsRes] = await Promise.all([
        traceApi.list(props.slug, params),
        traceApi.stats(props.slug).catch(() => null),
      ])
      traces.value = traceRes?.traces || []
      stats.value = statsRes
    } else {
      const [stagesRes, spansRes] = await Promise.all([
        traceApi.stages(props.slug).catch(() => null),
        filterStage.value
          ? traceApi.byStage(props.slug, filterStage.value, 50)
          : traceApi.listAi(props.slug, { limit: 1 }).then(async (list) => {
              if (list.traces.length > 0) {
                const t = list.traces[0]
                return traceApi.timeline(props.slug, t.trace_id)
              }
              return { spans: [], total: 0, trace_id: '' }
            }),
      ])
      aiStages.value = stagesRes?.stages || []
      aiSpans.value = spansRes?.spans || []
    }
  } catch {
    traces.value = []
    stats.value = null
    aiSpans.value = []
    aiStages.value = []
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.slug, deskTick.value, activeTab.value, filterNodeType.value, filterStage.value] as const,
  () => { void load() },
  { immediate: true },
)
</script>

<style scoped>
.trace-panel {
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.trace-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.stats-card {
  transition: all 0.2s ease;
}

.stats-card:hover {
  border-color: var(--n-primary-color-hover);
}

.card-title {
  font-size: 13px;
  font-weight: 600;
}

.stat-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.stats-breakdown {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--n-border-color);
}

.trace-list {
  display: flex;
  flex-direction: column;
  gap: 0;
}

.trace-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 0;
  border-left: 2px solid var(--n-border-color);
  padding-left: 14px;
  position: relative;
}

.trace-meta {
  display: flex;
  align-items: center;
  gap: 6px;
}

.trace-summary {
  font-size: 11px;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.trace-violations {
  font-size: 11px;
}

.code-block {
  max-height: 300px;
  overflow-y: auto;
}
</style>
