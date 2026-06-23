<template>
  <div class="plot-subpage">
    <div class="page-header">
      <n-button text @click="$router.back()">
        <template #icon><n-icon><ArrowBack /></n-icon></template>
        返回
      </n-button>
      <h2>宏观重构</h2>
      <n-tag type="warning" size="small">人设冲突诊断</n-tag>
    </div>

    <!-- 快捷操作栏 -->
    <n-space class="toolbar" align="center">
      <n-button type="primary" :loading="scanning" @click="runFullDiagnosis">
        <template #icon><n-icon><ScanOutline /></n-icon></template>
        全人设诊断
      </n-button>
      <n-select
        v-model:value="selectedTrait"
        :options="traitOptions"
        placeholder="选择人设标签扫描"
        style="width: 160px"
        clearable
      />
      <n-button :disabled="!selectedTrait" :loading="scanning" @click="scanSingleTrait">
        单人设断点
      </n-button>
    </n-space>

    <!-- 诊断结果展示 -->
    <n-card v-if="latestDiagnosis" class="diagnosis-card" size="small">
      <template #header>
        <n-space align="center" justify="space-between">
          <span>最新诊断 — {{ latestDiagnosis.trait }}</span>
          <n-space>
            <n-tag :type="latestDiagnosis.resolved ? 'success' : 'warning'">
              {{ latestDiagnosis.resolved ? '已解决' : '未解决' }}
            </n-tag>
            <n-button
              v-if="!latestDiagnosis.resolved"
              size="tiny"
              type="success"
              @click="resolveDiagnosis(latestDiagnosis.id)"
            >
              标记已解决
            </n-button>
          </n-space>
        </n-space>
      </template>
      <div v-if="latestDiagnosis.breakpoint_count > 0">
        <p class="stat-line">
          发现 <strong>{{ latestDiagnosis.breakpoint_count }}</strong> 处人设断点
        </p>
        <n-table v-if="latestDiagnosis.breakpoints?.length" :single-line="false" size="small" class="bp-table">
          <thead>
            <tr>
              <th>章节</th>
              <th>类型</th>
              <th>原因</th>
              <th>标签</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="bp in latestDiagnosis.breakpoints" :key="bp.event_id">
              <td>{{ bp.chapter }}</td>
              <td>
                <n-tag :type="breakpointTypeColor(bp.breakpoint_type)" size="tiny">
                  {{ bp.breakpoint_type }}
                </n-tag>
              </td>
              <td>{{ bp.reason }}</td>
              <td>
                <n-space>
                  <n-tag v-for="t in bp.tags" :key="t" size="tiny" :bordered="false">{{ t }}</n-tag>
                </n-space>
              </td>
            </tr>
          </tbody>
        </n-table>
        <n-divider />
        <n-thing v-if="latestDiagnosis.context_patch" title="系统修正指令（context_patch）">
          <n-text depth="3">{{ latestDiagnosis.context_patch }}</n-text>
        </n-thing>
      </div>
      <n-empty v-else description="未发现人设冲突" />
    </n-card>

    <!-- 诊断历史 -->
    <n-card title="诊断历史" size="small" class="history-card" v-if="history.length > 0">
      <n-list hoverable clickable>
        <n-list-item v-for="item in history" :key="item.id">
          <n-space align="center" justify="space-between" style="width:100%">
            <div>
              <n-tag size="tiny">{{ item.trait }}</n-tag>
              <span style="margin-left:8px">{{ item.breakpoint_count }} 断点</span>
            </div>
            <div>
              <n-text depth="3" style="font-size:12px">{{ formatDate(item.created_at) }}</n-text>
              <n-tag
                :type="item.resolved ? 'success' : 'default'"
                size="tiny"
                style="margin-left:8px"
              >
                {{ item.resolved ? '✓' : '○' }}
              </n-tag>
            </div>
          </n-space>
        </n-list-item>
      </n-list>
    </n-card>

    <n-empty v-else-if="!scanning" description="暂无诊断记录，点击「全人设诊断」开始扫描" />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import {
  NButton,
  NTag,
  NSpace,
  NCard,
  NTable,
  NThing,
  NText,
  NDivider,
  NEmpty,
  NIcon,
  NSelect,
  NList,
  NListItem,
  useMessage,
} from 'naive-ui'
import { ArrowBack, ScanOutline } from '@vicons/ionicons5'
import { macroRefactorApi } from '@/api/plot/macro-refactor'
import type { MacroDiagnosisResult } from '@/api/plot/macro-refactor'

const route = useRoute()
const message = useMessage()
const novelId = route.params.novelId as string

const scanning = ref(false)
const selectedTrait = ref<string | null>(null)
const latestDiagnosis = ref<MacroDiagnosisResult | null>(null)
const history = ref<MacroDiagnosisResult[]>([])

const traitOptions = [
  { label: '冷酷', value: '冷酷' },
  { label: '理性', value: '理性' },
  { label: '谨慎', value: '谨慎' },
  { label: '温和', value: '温和' },
]

function breakpointTypeColor(type: string) {
  const map: Record<string, any> = { OOC: 'error', CHARACTER_BREAKOUT: 'info', SCAR_TRIGGERED: 'warning' }
  return map[type] || 'default'
}

function formatDate(d: string) {
  return d ? new Date(d).toLocaleDateString('zh-CN') : ''
}

async function loadHistory() {
  try {
    const res = await macroRefactorApi.getDiagnosisHistory(novelId, 20)
    history.value = res || []
    if (res?.length) {
      latestDiagnosis.value = res[0]
    } else {
      try {
        latestDiagnosis.value = await macroRefactorApi.getLatestDiagnosis(novelId)
      } catch { /* empty */ }
    }
  } catch {
    message.warning('加载诊断历史失败')
  }
}

async function runFullDiagnosis() {
  scanning.value = true
  try {
    const res = await macroRefactorApi.runDiagnosis(novelId)
    message.success(`诊断完成: ${res.total_breakpoints} 处断点, ${res.traits_scanned} 个人设`)
    await loadHistory()
  } catch (err: any) {
    message.error(`诊断失败: ${err.message || err}`)
  } finally {
    scanning.value = false
  }
}

async function scanSingleTrait() {
  if (!selectedTrait.value) return
  scanning.value = true
  try {
    const bps = await macroRefactorApi.scanBreakpoints(novelId, selectedTrait.value)
    message.success(`扫描完成: ${bps.length} 处断点`)
    // 刷新显示
    try {
      latestDiagnosis.value = await macroRefactorApi.getLatestDiagnosis(novelId)
    } catch { /* empty */ }
  } catch (err: any) {
    message.error(`扫描失败: ${err.message || err}`)
  } finally {
    scanning.value = false
  }
}

async function resolveDiagnosis(id: string) {
  try {
    await macroRefactorApi.resolveDiagnosis(novelId, id)
    message.success('已标记为已解决')
    await loadHistory()
  } catch (err: any) {
    message.error(`操作失败: ${err.message || err}`)
  }
}

onMounted(() => {
  loadHistory()
})
</script>

<style scoped>
@import './plot-subpage-common.scss';

.toolbar {
  margin-bottom: 16px;
}

.diagnosis-card {
  margin-bottom: 16px;
}

.stat-line {
  color: var(--n-text-color-2);
  margin-bottom: 12px;
}

.bp-table {
  margin-top: 8px;
}

.history-card {
  margin-bottom: 16px;
}
</style>
