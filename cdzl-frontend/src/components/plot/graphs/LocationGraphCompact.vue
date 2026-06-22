<template>
  <div class="lgc-root">
    <div class="lgc-toolbar">
      <n-text depth="3" class="lgc-hint">
        从三元组自动生成（只读）· 要编辑地点关系，请在「叙事与知识」中修改三元组 · 点节点进入全页查看
      </n-text>
      <n-space :size="8">
        <n-button size="small" quaternary :loading="loading" @click="reload">刷新</n-button>
        <n-button size="small" secondary @click="goFull">完整查看页</n-button>
      </n-space>
    </div>
    <div v-if="emptyHint" class="lgc-empty">
      <n-empty description="尚无地点相关三元组，请在「叙事与知识」中添加" size="small" />
    </div>
    <div v-else class="lgc-canvas">
      <GraphChart :nodes="nodes" :links="links" height="100%" @node-click="handleNodeClick" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import GraphChart from '@/components/plot/charts/GraphChart.vue'
import { convertGraph, type VisNode, type VisEdge, type EChartsNode } from '@/utils/vis-to-echarts'
import { tripleStringAttrs, locationImportanceZh, locationTypeZh } from '@/utils/knowledge-fact-display'
import { knowledgeApi } from '@/api/plot-knowledge'

const props = defineProps<{ novelId: string }>()
const router = useRouter()

interface KnowledgeTriple {
  id: string; subject: string; predicate: string; object: string
  chapter_id?: number | null; note?: string; entity_type?: string
  importance?: string; location_type?: string; description?: string
  attributes?: Record<string, unknown>
}

const loading = ref(false)
const triples = ref<KnowledgeTriple[]>([])
let requestId = 0

const graph = computed(() => {
  const locationTriples = triples.value.filter(t => t.entity_type === 'location')
  const locationMap = new Map<string, { name: string; importance?: string; location_type?: string; note?: string }>()

  locationTriples.forEach(t => {
    const a = tripleStringAttrs(t)
    const objImp = a.object_importance
    const objLt = a.object_location_type
    if (!locationMap.has(t.subject)) {
      locationMap.set(t.subject, { name: t.subject, importance: t.importance, location_type: t.location_type, note: [t.note, t.description].filter(Boolean).join('\n') || '' })
    }
    if (!locationMap.has(t.object)) {
      locationMap.set(t.object, { name: t.object, importance: objImp, location_type: objLt, note: '' })
    } else {
      const cur = locationMap.get(t.object)!
      const next = { ...cur }
      if (objImp && !cur.importance) next.importance = objImp
      if (objLt && !cur.location_type) next.location_type = objLt
      locationMap.set(t.object, next)
    }
  })

  const locations = Array.from(locationMap.entries()).map(([id, data]) => ({ id, ...data }))
  const relationships = locationTriples.map(t => ({
    id: t.id, source_id: t.subject, target_id: t.object, label: t.predicate,
    note: [t.note, t.description].filter(Boolean).join('\n') || '',
  }))
  return { locations, relationships }
})

const emptyHint = computed(() => graph.value.locations.length === 0 && !loading.value)

const getNodeColor = (importance?: string) => {
  switch (importance) {
    case 'core': return { background: '#a7f3d0', border: '#059669' }
    case 'important': return { background: '#d1fae5', border: '#10b981' }
    case 'normal': return { background: '#e5e7eb', border: '#6b7280' }
    default: return { background: '#f3f4f6', border: '#9ca3af' }
  }
}

const getNodeShape = (locationType?: string) => {
  switch (locationType) {
    case 'city': return 'circle'
    case 'region': return 'box'
    case 'building': return 'triangle'
    case 'faction': return 'diamond'
    case 'realm': return 'star'
    default: return 'circle'
  }
}

const graphData = computed(() => {
  const visNodes: VisNode[] = graph.value.locations.map(loc => {
    const importanceLabel = locationImportanceZh(loc.importance)
    const typeLabel = locationTypeZh(loc.location_type)
    return {
      id: loc.id,
      label: loc.name + (typeLabel ? `\n[${typeLabel}]` : '') + (importanceLabel ? `\n(${importanceLabel})` : ''),
      title: [loc.name, importanceLabel && `重要程度：${importanceLabel}`, typeLabel && `类型：${typeLabel}`, loc.note].filter(Boolean).join('\n'),
      color: getNodeColor(loc.importance), font: { size: 14 },
      shape: getNodeShape(loc.location_type), borderWidth: 2,
    }
  })

  const visEdges: VisEdge[] = graph.value.relationships.map(r => ({
    id: r.id, from: r.source_id, to: r.target_id, label: r.label,
    title: [r.label, r.note].filter(Boolean).join('\n') || undefined,
    arrows: 'to', font: { size: 11, align: 'middle' },
  }))

  return convertGraph(visNodes, visEdges)
})

const nodes = computed(() => graphData.value.nodes)
const links = computed(() => graphData.value.links)

const reload = async () => {
  const currentRequestId = ++requestId
  loading.value = true
  try {
    const data = await knowledgeApi.getKnowledge(props.novelId)
    if (currentRequestId === requestId) triples.value = data.facts || []
  } catch (error) {
    console.error('Failed to load knowledge data:', error)
  } finally {
    if (currentRequestId === requestId) loading.value = false
  }
}

const handleNodeClick = (node: EChartsNode) => {
  router.push({ path: `/plot/book/${props.novelId}/location-graph`, query: { focus: node.id } })
}
const goFull = () => router.push(`/plot/book/${props.novelId}/location-graph`)

watch(() => props.novelId, () => { void reload() })
onMounted(async () => { await nextTick(); await reload() })
</script>

<style scoped>
.lgc-root {
  flex: 1; min-height: 0; display: flex; flex-direction: column; position: relative;
  background: var(--app-surface-subtle); border-radius: 10px;
  border: 1px solid var(--app-border-strong); overflow: hidden;
}
.lgc-toolbar {
  flex-shrink: 0; display: flex; justify-content: space-between; align-items: flex-start;
  gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--app-border); background: var(--app-surface);
}
.lgc-hint { font-size: 11px; line-height: 1.45; max-width: min(100%, 380px); }
.lgc-hint code { font-size: 10px; padding: 0 4px; border-radius: 4px; background: rgba(79,70,229,0.08); color: #4338ca; }
.lgc-canvas { flex: 1; min-height: 500px; width: 100%; position: relative; }
.lgc-empty { flex: 1; min-height: 500px; width: 100%; display: flex; align-items: center; justify-content: center; }
</style>
