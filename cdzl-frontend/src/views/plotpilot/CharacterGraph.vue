<template>
  <div class="character-graph-page" v-loading="loading">
    <div class="graph-toolbar">
      <el-button text @click="goWorkbench">
        <el-icon><ArrowLeft /></el-icon> 工作台
      </el-button>
      <h2 class="graph-title">人物关系图</h2>
      <el-button @click="loadGraph" :loading="loading">
        <el-icon><Refresh /></el-icon> 刷新
      </el-button>
    </div>
    <div class="graph-container">
      <div ref="chartRef" class="echarts-chart" v-show="!loading && nodes.length > 0"></div>
      <el-empty v-if="!loading && nodes.length === 0" description="暂无人物关系数据" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, Refresh } from '@element-plus/icons-vue'
import * as echarts from 'echarts'
import { graphApi } from '@/api/plotpilot'

const route = useRoute()
const router = useRouter()
const loading = ref(false)
const chartRef = ref<HTMLElement | null>(null)
let chart: echarts.ECharts | null = null

const slug = computed(() => route.params.slug as string)

interface GraphData { nodes: any[]; links: any[] }

const graphData = ref<GraphData>({ nodes: [], links: [] })
const nodes = computed(() => graphData.value.nodes)
const links = computed(() => graphData.value.links)

const goWorkbench = () => router.push(`/plotpilot/book/${slug.value}/workbench`)

const loadGraph = async () => {
  loading.value = true
  try {
    const res = await graphApi.characterGraph(slug.value)
    const data = res.data as any
    // API may return { nodes, edges } or { characters, relationships }
    graphData.value = {
      nodes: (data.nodes || data.characters || []).map((n: any) => ({
        id: n.id || n.name,
        name: n.name || n.label || n.id,
        symbolSize: 28,
        itemStyle: { color: '#667eea' },
        ...n
      })),
      links: (data.links || data.edges || data.relationships || []).map((e: any) => ({
        source: e.source || e.source_id || e.from,
        target: e.target || e.target_id || e.to,
        label: { show: true, formatter: e.label || e.relationship || '' },
        lineStyle: { color: '#a0aec0', width: 1.5 }
      }))
    }
    await nextTick()
    renderChart()
  } catch {
    ElMessage.warning('加载人物关系图失败')
  } finally {
    loading.value = false
  }
}

const renderChart = () => {
  if (!chartRef.value) return
  if (!chart) {
    chart = echarts.init(chartRef.value)
  }
  chart.setOption({
    tooltip: { formatter: (p: any) => p.data?.tooltip || p.name },
    series: [{
      type: 'graph',
      layout: 'force',
      roam: true,
      draggable: true,
      force: { repulsion: 300, edgeLength: [120, 300] },
      data: nodes.value,
      links: links.value,
      label: { show: true, fontSize: 13, color: '#e2e8f0' },
      lineStyle: { color: '#4a5568', curveness: 0.2 }
    }]
  }, true)
}

const handleResize = () => chart?.resize()

onMounted(() => {
  loadGraph()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  chart?.dispose()
})
</script>

<style scoped>
.character-graph-page {
  height: calc(100vh - 73px);
  display: flex;
  flex-direction: column;
}
.graph-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 20px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  flex-shrink: 0;
}
.graph-title {
  font-size: 17px;
  font-weight: 600;
  margin: 0;
}
.graph-container {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #0f172a;
}
.echarts-chart {
  width: 100%;
  height: 100%;
}
</style>
