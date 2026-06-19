<template>
  <div class="location-graph-page" v-loading="loading">
    <div class="graph-toolbar">
      <el-button text @click="goWorkbench">
        <el-icon><ArrowLeft /></el-icon> 工作台
      </el-button>
      <h2 class="graph-title">地点关系图</h2>
      <el-button @click="loadGraph" :loading="loading">
        <el-icon><Refresh /></el-icon> 刷新
      </el-button>
    </div>

    <div class="graph-body">
      <div class="graph-main">
        <div ref="chartRef" class="echarts-chart" v-show="!loading && nodes.length > 0"></div>
        <el-empty v-if="!loading && nodes.length === 0" description="暂无地点关系数据" />
      </div>
      <aside class="graph-side">
        <div v-if="selectedNode" class="side-detail">
          <h3>{{ selectedNode.name }}</h3>
          <el-descriptions :column="1" border size="small">
            <el-descriptions-item label="类型" v-if="selectedNode.location_type">
              {{ selectedNode.location_type }}
            </el-descriptions-item>
            <el-descriptions-item label="重要程度" v-if="selectedNode.importance">
              <el-tag size="small">{{ selectedNode.importance }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="描述" v-if="selectedNode.description">
              {{ selectedNode.description }}
            </el-descriptions-item>
            <el-descriptions-item label="首次出现" v-if="selectedNode.first_appearance">
              第 {{ selectedNode.first_appearance }} 章
            </el-descriptions-item>
            <el-descriptions-item label="相关章节" v-if="selectedNode.related_chapters?.length">
              <el-tag v-for="ch in selectedNode.related_chapters" :key="ch" size="small" class="ch-tag">
                第 {{ ch }} 章
              </el-tag>
            </el-descriptions-item>
          </el-descriptions>
        </div>
        <el-empty v-else description="点击图中节点查看地点详情" :image-size="80" />
      </aside>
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
const selectedNode = ref<any>(null)

const goWorkbench = () => router.push(`/plotpilot/book/${slug.value}/workbench`)

const loadGraph = async () => {
  loading.value = true
  try {
    const res = await graphApi.locationGraph(slug.value)
    const data = res.data as any
    graphData.value = {
      nodes: (data.nodes || data.locations || []).map((n: any) => ({
        id: n.id || n.name,
        name: n.name || n.label || n.id,
        symbolSize: 24,
        itemStyle: { color: '#34d399' },
        ...n
      })),
      links: (data.links || data.edges || data.relationships || []).map((e: any) => ({
        source: e.source || e.source_id || e.from,
        target: e.target || e.target_id || e.to,
        label: { show: true, formatter: e.label || e.relationship || '' },
        lineStyle: { color: '#6ee7b7', width: 1.5 }
      }))
    }
    await nextTick()
    renderChart()
  } catch {
    ElMessage.warning('加载地点关系图失败')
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
      force: { repulsion: 350, edgeLength: [100, 280] },
      data: nodes.value.map((n: any) => ({
        ...n,
        itemStyle: { color: n.itemStyle?.color || '#34d399' }
      })),
      links: links.value,
      label: { show: true, fontSize: 12, color: '#e2e8f0' },
      lineStyle: { color: '#4a5568', curveness: 0.2 }
    }]
  }, true)

  chart.off('click')
  chart.on('click', (params: any) => {
    if (params.dataType === 'node') {
      const fullNode = graphData.value.nodes.find(
        (n: any) => (n.id || n.name) === (params.data.id || params.data.name)
      )
      selectedNode.value = fullNode || params.data
    }
  })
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
.location-graph-page {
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
.graph-body {
  flex: 1;
  min-height: 0;
  display: flex;
}
.graph-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  background: #0f172a;
}
.echarts-chart {
  width: 100%;
  height: 100%;
}
.graph-side {
  width: 340px;
  flex-shrink: 0;
  padding: 16px;
  overflow-y: auto;
  background: var(--el-bg-color);
  border-left: 1px solid var(--el-border-color-lighter);
}
.side-detail h3 {
  font-size: 16px;
  margin: 0 0 12px;
}
.ch-tag {
  margin: 2px;
}
</style>
