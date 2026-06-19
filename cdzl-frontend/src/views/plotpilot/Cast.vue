<template>
  <div class="cast-page">
    <header class="cast-header">
      <div class="header-left">
        <el-button text @click="goWorkbench">
          <el-icon><ArrowLeft /></el-icon> 工作台
        </el-button>
        <el-divider direction="vertical" />
        <h1 class="cast-title">人物关系网</h1>
        <span class="cast-slug">{{ slug }}</span>
      </div>
      <div class="header-right">
        <el-input v-model="searchQ" placeholder="搜索人物/关系..." clearable style="width:220px" @input="onSearch" />
        <el-button @click="loadAll">刷新</el-button>
        <el-button type="primary" @click="goCharacterGraph">关系图</el-button>
      </div>
    </header>

    <div class="cast-body">
      <div class="net-wrap">
        <div ref="chartRef" class="echarts-chart" v-loading="loading"></div>
      </div>
      <aside class="cast-side">
        <el-tabs v-model="activeTab" type="border-card">
          <el-tab-pane label="人物详情" name="node">
            <div v-if="formChar.id" class="side-form">
              <el-descriptions :column="1" border size="small">
                <el-descriptions-item label="ID">{{ formChar.id }}</el-descriptions-item>
                <el-descriptions-item label="姓名">{{ formChar.name }}</el-descriptions-item>
                <el-descriptions-item label="别名">{{ formChar.aliasesStr || '无' }}</el-descriptions-item>
                <el-descriptions-item label="角色定位">{{ formChar.role || '无' }}</el-descriptions-item>
                <el-descriptions-item label="特点">{{ formChar.traits || '无' }}</el-descriptions-item>
                <el-descriptions-item label="备注">{{ formChar.note || '无' }}</el-descriptions-item>
              </el-descriptions>
            </div>
            <el-empty v-else description="点击图中节点查看人物详情" :image-size="80" />
          </el-tab-pane>
          <el-tab-pane label="关系详情" name="edge">
            <div v-if="formRel.id" class="side-form">
              <el-descriptions :column="1" border size="small">
                <el-descriptions-item label="关系 ID">{{ formRel.id }}</el-descriptions-item>
                <el-descriptions-item label="起点人物">{{ formRel.sourceName }}</el-descriptions-item>
                <el-descriptions-item label="终点人物">{{ formRel.targetName }}</el-descriptions-item>
                <el-descriptions-item label="关系类型">{{ formRel.label }}</el-descriptions-item>
                <el-descriptions-item label="备注">{{ formRel.note || '无' }}</el-descriptions-item>
              </el-descriptions>
            </div>
            <el-empty v-else description="点击图中边查看关系详情" :image-size="80" />
          </el-tab-pane>
        </el-tabs>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft } from '@element-plus/icons-vue'
import * as echarts from 'echarts'
import { castApi } from '@/api/plotpilot'

const route = useRoute()
const router = useRouter()
const loading = ref(false)
const searchQ = ref('')
const activeTab = ref('node')
const chartRef = ref<HTMLElement | null>(null)
let chart: echarts.ECharts | null = null
let searchTimer: ReturnType<typeof setTimeout> | null = null

const slug = computed(() => route.params.slug as string)

interface CastCharacter {
  id: string; name: string; aliases?: string[]; role?: string; traits?: string; note?: string
}
interface CastRelationship {
  id: string; source_id: string; target_id: string; label?: string; note?: string; directed?: boolean
}

const characters = ref<CastCharacter[]>([])
const relationships = ref<CastRelationship[]>([])
const highlightIds = ref<Set<string>>(new Set())

const formChar = ref({ id: '', name: '', aliasesStr: '', role: '', traits: '', note: '' })
const formRel = ref({ id: '', sourceName: '', targetName: '', label: '', note: '' })

const goWorkbench = () => router.push(`/plotpilot/book/${slug.value}/workbench`)
const goCharacterGraph = () => router.push(`/plotpilot/book/${slug.value}/character-graph`)

const findCharName = (id: string) => characters.value.find(c => c.id === id)?.name || id

const buildChartData = () => {
  const hi = highlightIds.value
  const nodes = characters.value.map(c => ({
    id: c.id,
    name: c.name + (c.role ? `\n${c.role}` : ''),
    symbolSize: 28,
    itemStyle: {
      color: hi.size && !hi.has(c.id) ? '#475569' : '#818cf8',
      borderColor: hi.size && !hi.has(c.id) ? '#64748b' : '#6366f1',
    },
    _raw: c,
    tooltip: [c.name, c.role, c.traits].filter(Boolean).join('\n'),
  }))

  const links = relationships.value.map(r => ({
    source: r.source_id,
    target: r.target_id,
    label: { show: true, formatter: r.label || '', fontSize: 10 },
    lineStyle: { color: '#64748b', width: 1.2, curveness: 0.2 },
    symbol: r.directed ? ['none', 'arrow'] : undefined,
    _raw: r
  }))

  return { nodes, links }
}

const renderChart = () => {
  if (!chartRef.value) return
  if (!chart) {
    chart = echarts.init(chartRef.value)
  }

  const { nodes, links } = buildChartData()
  if (!nodes.length) return

  chart.setOption({
    tooltip: {},
    series: [{
      type: 'graph',
      layout: 'force',
      roam: true,
      draggable: true,
      force: { repulsion: 400, edgeLength: [100, 300], gravity: 0.1 },
      data: nodes,
      links: links,
      label: { show: true, fontSize: 12, color: '#e2e8f0' },
      lineStyle: { color: '#475569' }
    }]
  }, true)

  chart.off('click')
  chart.on('click', (params: any) => {
    if (params.dataType === 'node') {
      const raw = params.data._raw as CastCharacter
      activeTab.value = 'node'
      formChar.value = {
        id: raw.id,
        name: raw.name,
        aliasesStr: (raw.aliases || []).join(', '),
        role: raw.role || '',
        traits: raw.traits || '',
        note: raw.note || '',
      }
    } else if (params.dataType === 'edge') {
      const raw = params.data._raw as CastRelationship
      activeTab.value = 'edge'
      formRel.value = {
        id: raw.id || '',
        sourceName: findCharName(raw.source_id),
        targetName: findCharName(raw.target_id),
        label: raw.label || '',
        note: raw.note || '',
      }
    }
  })
}

const loadAll = async () => {
  loading.value = true
  try {
    const res = await castApi.list(slug.value)
    const data = res.data as any
    characters.value = (data.characters || data.cast || data) as CastCharacter[]
    relationships.value = (data.relationships || data.edges || []) as CastRelationship[]
    highlightIds.value = new Set()
    await nextTick()
    renderChart()
  } catch {
    ElMessage.warning('加载人物数据失败')
  } finally {
    loading.value = false
  }
}

const onSearch = () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(async () => {
    const q = searchQ.value.trim()
    if (!q) {
      highlightIds.value = new Set()
      await nextTick()
      renderChart()
      return
    }
    const ids = new Set<string>()
    characters.value.forEach(c => {
      if (c.name.includes(q) || c.role?.includes(q) || c.traits?.includes(q)) ids.add(c.id)
    })
    relationships.value.forEach(r => {
      if (r.source_id.includes(q) || r.target_id.includes(q) || r.label?.includes(q)) {
        ids.add(r.source_id)
        ids.add(r.target_id)
      }
    })
    highlightIds.value = ids
    await nextTick()
    renderChart()
  }, 300)
}

const handleResize = () => chart?.resize()

onMounted(() => {
  loadAll()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  chart?.dispose()
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<style scoped>
.cast-page {
  height: calc(100vh - 73px);
  display: flex;
  flex-direction: column;
  background: var(--el-bg-color-page, #0a0a1a);
}
.cast-header {
  flex-shrink: 0;
  padding: 10px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.header-left, .header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cast-title { font-size: 18px; font-weight: 600; margin: 0; }
.cast-slug { font-size: 13px; color: var(--el-text-color-secondary); }
.cast-body { flex: 1; min-height: 0; display: flex; }
.net-wrap { flex: 1; min-width: 0; min-height: 0; background: #0f172a; }
.echarts-chart { width: 100%; height: 100%; }
.cast-side {
  width: 380px; flex-shrink: 0; padding: 12px; overflow-y: auto;
  background: var(--el-bg-color); border-left: 1px solid var(--el-border-color-lighter);
}
.side-form { padding-top: 4px; }
</style>
