<template>
  <ChartWrapper
    :option="chartOption"
    :height="height"
    theme="dark"
    :aria-label="`关系图表 - ${nodes.length} 个节点，${links.length} 个连接`"
    @click="handleNodeClick"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ChartWrapper from './ChartWrapper.vue'
import type { EChartsOption } from 'echarts'

interface GraphNode { id: string; name: string; category?: number; [key: string]: any }
interface GraphLink { source: string; target: string; value?: number }

const props = withDefaults(defineProps<{
  nodes: GraphNode[]
  links: GraphLink[]
  categories?: string[]
  height?: string
}>(), { height: '100%', categories: () => [] })

const emit = defineEmits<{
  nodeClick: [node: GraphNode]
}>()

const nodeCount = computed(() => props.nodes.length)
const large = computed(() => nodeCount.value > 80)

const chartOption = computed<EChartsOption>(() => ({
  backgroundColor: 'transparent',
  animation: !large.value,
  series: [{
    type: 'graph',
    layout: 'force',
    data: props.nodes,
    links: props.links,
    categories: props.categories.map(name => ({ name })),
    roam: true,
    label: { show: true, position: 'right', fontSize: 12, color: '#cbd5e1' },
    lineStyle: { color: '#475569', opacity: 0.45, width: 1.5, curveness: 0.2 },
    force: {
      repulsion: large.value ? 80 : 120,
      edgeLength: large.value ? 120 : 160,
      gravity: large.value ? 0.12 : 0.08,
      layoutAnimation: !large.value,
      friction: large.value ? 0.9 : 0.6,
    },
    emphasis: { focus: 'adjacency', lineStyle: { width: 3 } },
    progressive: large.value ? 200 : 0,
    progressiveThreshold: large.value ? 80 : 9999,
  }],
  tooltip: {
    backgroundColor: '#1a2235',
    borderColor: 'rgba(148,163,184,0.12)',
    textStyle: { color: '#d1d5db', fontSize: 12 },
    formatter: (params: any) => params.dataType === 'node' ? (params.data?.name ?? '') : `${params.data?.source ?? ''} → ${params.data?.target ?? ''}`,
  },
}))

const handleNodeClick = (params: any) => {
  if (params.dataType === 'node') emit('nodeClick', params.data as GraphNode)
}
</script>
