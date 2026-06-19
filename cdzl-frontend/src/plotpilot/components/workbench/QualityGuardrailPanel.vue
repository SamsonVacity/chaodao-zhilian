<template>
  <div class="quality-guardrail-panel">
    <el-empty v-if="!chapter" description="请从左侧选择一个章节" style="margin-top: 48px" />

    <div v-else class="guardrail-inner">
      <!-- 顶部操作栏 -->
      <div class="guardrail-header">
        <el-space align="center" :size="8">
          <span strong>第 {{ chapter.number }} 章 质量检查</span>
          <el-tag v-if="lastReport" :type="lastReport.passed ? 'success' : 'warning'" size="small" round>
            {{ lastReport.passed ? '✓ 通过' : '✗ 未通过' }}
          </el-tag>
        </el-space>
        <el-space :size="8">
          <el-select
            v-model:value="checkMode"
            :options="modeOptions"
            size="small"
            style="width: 100px"
          />
          <el-button
            size="small"
            type="primary"
            :loading="checking"
            :disabled="checking || !chapter.word_count"
            @click="runCheck"
          >
            {{ checking ? '检查中…' : '重新检查' }}
          </el-button>
        </el-space>
      </div>

      <el-alert type="info" :show-icon="true" size="small" style="margin-bottom: 8px">
        <div>保存章节正文后，系统会在后台自动运行建议模式护栏并写入快照；此处可查看快照或手动再次检查。</div>
        <div style="margin-top: 6px; opacity: 0.92">
          分数为小说家向启发式标尺（非读者打分）：缺具体章节目标、视点元数据或可用的人设约束时会保守折价，分项意在标出问题而非追求虚高。
        </div>
      </el-alert>

      <!-- 检查结果 -->
      <el-loading :show="checking">
        <template v-if="lastReport">
          <!-- 总分雷达 -->
          <el-card size="small" border="true" class="score-card">
            <div class="overall-score">
              <el-progress
                type="circle"
                :percentage="Math.round(lastReport.overall_score * 100)"
                :stroke-width="8"
                :color="scoreColor(lastReport.overall_score)"
                :rail-color="'var(--n-border-color)'"
                style="width: 80px"
              >
                {{ Math.round(lastReport.overall_score * 100) }}
              </el-progress>
              <div class="overall-meta">
                <span depth="3" style="font-size: 12px">综合评分</span>
                <span style="font-size: 20px; font-weight: 700">{{ (lastReport.overall_score * 100).toFixed(0) }}</span>
              </div>
            </div>
          </el-card>

          <!-- 六维度条形图 -->
          <el-card size="small" border="true" class="score-card">
            <template #header>
              <span class="card-title">六维度评分</span>
            </template>
            <div class="dimension-list">
              <div v-for="dim in lastReport.dimensions" :key="dim.key" class="dimension-row">
                <span depth="3" style="font-size: 12px; min-width: 72px">{{ dim.name }}</span>
                <el-progress
                  type="line"
                  :percentage="Math.round(dim.score * 100)"
                  :height="12"
                  :color="scoreColor(dim.score)"
                  :show-indicator="false"
                  style="flex: 1"
                />
                <span style="font-size: 12px; min-width: 36px; text-align: right">
                  {{ Math.round(dim.score * 100) }}
                </span>
                <span depth="3" style="font-size: 10px; min-width: 48px; text-align: right; white-space: nowrap">
                  ×{{ (dim.weight * 100).toFixed(0) }}%
                </span>
              </div>
            </div>
          </el-card>

          <!-- 违规详情 -->
          <el-card v-if="lastReport.violations.length > 0" size="small" :bordered="true" class="score-card">
            <template #header>
              <span class="card-title">违规详情 ({{ lastReport.violations.length }})</span>
            </template>
            <el-collapse :default-expanded-names="['0']" class="violation-collapse">
              <el-collapse-item
                v-for="(v, i) in lastReport.violations"
                :key="i"
                :name="String(i)"
              >
                <template #header>
                  <el-space align="center" :size="6">
                    <el-tag :type="severityType(v.severity)" size="tiny" round>
                      {{ severityLabel(v.severity) }}
                    </el-tag>
                    <el-tag size="tiny" :bordered="false">{{ dimLabel(v.dimension) }}</el-tag>
                    <span v-if="v.character" depth="3" style="font-size: 11px">→ {{ v.character }}</span>
                  </el-space>
                </template>
                <div class="violation-detail">
                  <p v-if="v.description" class="violation-desc">{{ v.description }}</p>
                  <p v-if="v.original" class="violation-original">
                    <span depth="3">原文：</span>「{{ v.original }}」
                  </p>
                  <el-alert v-if="v.suggestion" type="info" size="small" :show-icon="false" style="margin-top: 6px">
                    💡 {{ v.suggestion }}
                  </el-alert>
                </div>
              </el-collapse-item>
            </el-collapse>
          </el-card>

          <!-- 无违规 -->
          <el-alert v-else type="success" :show-icon="true" style="margin-top: 8px">
            所有维度检查通过，无违规项。
          </el-alert>
        </template>

        <!-- 无报告且未在检查中 -->
        <el-empty
          v-else-if="!checking"
          description="尚无自动快照：请先保存本章正文；也可点「重新检查」立即运行"
          size="small"
          style="margin-top: 32px"
        />
      </el-loading>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useMessage } from '@/plotpilot/compat/naive-el'
import { ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { guardrailApi, type GuardrailCheckResponse } from '@plotpilot/api/engineCore'
import { chapterApi } from '@plotpilot/api/chapter'
import { useWorkbenchRefreshStore } from '@plotpilot/stores/workbenchRefreshStore'
import {
  GUARDRAIL_MODE_OPTIONS,
  getGuardrailDimensionLabel,
  getGuardrailScoreColor,
  getGuardrailSeverityLabel,
  getGuardrailSeverityTagType,
  type GuardrailMode,
} from '@plotpilot/domain/chapterWriting'

interface Chapter {
  id: number | string
  number: number
  title: string
  word_count: number
}

interface Props {
  slug: string
  chapter: Chapter | null
  readOnly?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  readOnly: false,
})

const message = useMessage()

const workbenchRefresh = useWorkbenchRefreshStore()
const { deskTick } = storeToRefs(workbenchRefresh)

const checking = ref(false)
const checkMode = ref<GuardrailMode>('advise')
const lastReport = ref<GuardrailCheckResponse | null>(null)

const modeOptions = GUARDRAIL_MODE_OPTIONS

function scoreColor(score: number): string {
  return getGuardrailScoreColor(score)
}

function severityType(sev: string): 'error' | 'warning' | 'info' | 'default' {
  return getGuardrailSeverityTagType(sev)
}

function severityLabel(sev: string): string {
  return getGuardrailSeverityLabel(sev)
}

function dimLabel(key: string): string {
  return getGuardrailDimensionLabel(key)
}

async function runCheck() {
  if (!props.chapter || !props.slug) return
  checking.value = true

  try {
    const chapterData = await chapterApi.getChapter(props.slug, props.chapter.number)
    const text = chapterData?.content || ''
    if (!text.trim()) {
      message.warning('该章节暂无正文内容')
      return
    }

    lastReport.value = await guardrailApi.check(props.slug, {
      text,
      mode: checkMode.value,
      chapter_goal: `第${props.chapter.number}章: ${props.chapter.title || ''}`,
      character_names: [],
      era: 'ancient',
      scene_type: 'auto',
    })
  } catch (e: any) {
    message.error(e?.message || '质量检查失败')
  } finally {
    checking.value = false
  }
}

async function hydrateFromSnapshot() {
  lastReport.value = null
  if (!props.slug || !props.chapter) return
  try {
    const snap = await chapterApi.getGuardrailSnapshot(props.slug, props.chapter.number)
    if (snap) {
      lastReport.value = snap
    }
  } catch {
    lastReport.value = null
  }
}

watch(
  () => [props.slug, props.chapter?.number] as const,
  () => {
    void hydrateFromSnapshot()
  },
  { immediate: true }
)

watch(deskTick, () => {
  void hydrateFromSnapshot()
})
</script>

<style scoped>
.quality-guardrail-panel {
  height: 100%;
  min-height: 0;
  overflow-y: auto;
}

.guardrail-inner {
  padding: 12px 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.guardrail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.score-card {
  transition: all 0.2s ease;
}

.score-card:hover {
  border-color: var(--n-primary-color-hover);
}

.card-title {
  font-size: 13px;
  font-weight: 600;
}

.overall-score {
  display: flex;
  align-items: center;
  gap: 16px;
}

.overall-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.dimension-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dimension-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.violation-collapse :deep(.n-collapse-item__header) {
  font-size: 12px;
}

.violation-detail {
  font-size: 13px;
  line-height: 1.6;
}

.violation-desc {
  margin: 0 0 4px;
}

.violation-original {
  margin: 0;
  color: var(--n-text-color-2);
  font-size: 12px;
}
</style>
