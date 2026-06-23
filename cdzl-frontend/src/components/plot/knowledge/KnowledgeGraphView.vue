<template>
  <div class="kgv-root">
    <div v-if="emptyHint" class="kgv-empty">
      <n-empty description="尚无三元组，可打开「三元组表格」添加" size="small" />
    </div>
    <GraphChart v-else :nodes="graphData.nodes" :links="graphData.links" height="100%" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, watchEffect, watch } from 'vue'
import { useMessage } from 'naive-ui'
import GraphChart from '@/components/plot/charts/GraphChart.vue'
import { knowledgeApi } from '@/api/plot-knowledge'
import { convertGraph, type VisNode, type VisEdge, type EChartsGraphData } from '@/utils/vis-to-echarts'
import { formatApiError } from '@/utils/plot-api-error'

const props = defineProps<{ novelId: string }>()
const emit = defineEmits<{ reload: [] }>()
const message = useMessage()

interface Fact {
  id: string; subject: string; predicate: string; object: string
  chapter_id?: number | null; note?: string
  entity_type?: 'character' | 'location' | null
}

const loading = ref(false)
const facts = ref<Fact[]>([])
const graphData = ref<EChartsGraphData>({ nodes: [], links: [] })
const emptyHint = computed(() => facts.value.length === 0 && !loading.value)

const themeColors = computed(() => {
  return {
    subject: { background: '#e0e7ff', border: '#4f46e5' },
    object: { background: '#fce7f3', border: '#be185d' },
    labelColor: '#0f172a',
    edgeColor: '#475569',
  }
})

const buildVisData = () => {
  const colors = themeColors.value
  const labelToId = new Map<string, string>()
  let nextN = 0

  const entityId = (raw: string) => { const label = (raw || '').trim() || '（空）'; if (!labelToId.has(label)) labelToId.set(label, `ent_${nextN++}`); return labelToId.get(label)! }

  const nodeSeen = new Set<string>()
  const nodes: VisNode[] = []
  const edges: VisEdge[] = []

  for (const f of facts.value) {
    const sid = entityId(f.subject)
    const oid = entityId(f.object)
    if (!nodeSeen.has(sid)) {
      nodeSeen.add(sid)
      const lab = (f.subject || '').trim() || '（空）'
      nodes.push({ id: sid, label: lab.length > 42 ? `${lab.slice(0, 40)}…` : lab, title: lab, color: colors.subject, font: { size: 13, color: colors.labelColor }, itemStyle: { color: colors.subject.background, borderColor: colors.subject.border, borderWidth: 1.5 } })
    }
    if (!nodeSeen.has(oid)) {
      nodeSeen.add(oid)
      const lab = (f.object || '').trim() || '（空）'
      nodes.push({ id: oid, label: lab.length > 42 ? `${lab.slice(0, 40)}…` : lab, title: lab, color: colors.object, font: { size: 13, color: colors.labelColor }, itemStyle: { color: colors.object.background, borderColor: colors.object.border, borderWidth: 1.5 } })
    }
    const pred = (f.predicate || '').trim() || '—'
    const ch = f.chapter_id != null && f.chapter_id >= 1 ? `第${f.chapter_id}章` : ''
    const tip = [pred, f.note, ch].filter(Boolean).join('\n')
    edges.push({ id: f.id, from: sid, to: oid, label: pred.length > 28 ? `${pred.slice(0, 26)}…` : pred, title: tip, arrows: 'to', color: colors.edgeColor, font: { size: 12, align: 'middle', color: colors.edgeColor } })
  }

  return convertGraph(nodes, edges)
}

const redraw = async () => { await nextTick(); graphData.value = buildVisData() }

const reload = async () => {
  loading.value = true
  try { const data = await knowledgeApi.getKnowledge(props.novelId); facts.value = (data.facts || []) as Fact[]; await redraw() }
  catch (e: unknown) { message.error(formatApiError(e, '加载失败')) }
  finally { loading.value = false }
}

const handleReloadEvent = () => { reload() }

watch(facts, () => { if (facts.value.length > 0) void redraw() }, { deep: false })

let themeRedrawTimer: ReturnType<typeof setTimeout> | null = null
watchEffect(() => {
  const hasData = facts.value.length > 0
  if (!hasData) return
  if (themeRedrawTimer) clearTimeout(themeRedrawTimer)
  themeRedrawTimer = setTimeout(() => { themeRedrawTimer = null; void redraw() }, 200)
})

onMounted(() => { reload(); window.addEventListener('plotpilot:knowledge:reload', handleReloadEvent) })
onUnmounted(() => { window.removeEventListener('plotpilot:knowledge:reload', handleReloadEvent); if (themeRedrawTimer) clearTimeout(themeRedrawTimer) })
</script>

<style scoped>
.kgv-root { flex: 1; min-height: 500px; position: relative; display: flex; flex-direction: column; }
.kgv-empty { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 500px; }
</style>
