<!--
  关系图谱组件
  ECharts 力导向图：节点=人物，边=关系
-->
<template>
  <div class="relationship-graph">
    <div class="graph-header">
      <h3>人物关系图谱</h3>
      <div class="graph-actions">
        <el-button size="small" @click="handleAddRelation" :disabled="characters.length < 2">
          <el-icon><Plus /></el-icon> 添加关系
        </el-button>
        <el-button size="small" @click="handleRefresh">
          <el-icon><Refresh /></el-icon>
        </el-button>
      </div>
    </div>

    <div class="graph-container" ref="graphRef">
      <div v-if="characters.length === 0" class="graph-empty">
        <el-icon :size="48"><Share /></el-icon>
        <p>暂无人物数据</p>
        <p class="hint">请先在人物管理中添加人物</p>
      </div>
      <div v-else-if="!hasECharts" class="graph-empty">
        <el-icon :size="48"><Share /></el-icon>
        <p>关系图谱</p>
        <p class="hint">需要安装 echarts 依赖</p>
        <code class="install-hint">npm install echarts</code>
      </div>
    </div>

    <!-- 添加关系弹窗 -->
    <el-dialog v-model="showAddDialog" title="添加人物关系" width="440px">
      <el-form :model="relationForm" label-width="80px">
        <el-form-item label="人物A">
          <el-select v-model="relationForm.fromId" placeholder="选择人物" style="width:100%">
            <el-option v-for="c in characters" :key="c.id" :label="c.name" :value="c.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="关系">
          <el-select v-model="relationForm.relation" placeholder="选择关系类型" style="width:100%" allow-create filterable>
            <el-option v-for="r in relationTypes" :key="r" :label="r" :value="r" />
          </el-select>
        </el-form-item>
        <el-form-item label="人物B">
          <el-select v-model="relationForm.toId" placeholder="选择人物" style="width:100%">
            <el-option v-for="c in characters" :key="c.id" :label="c.name" :value="c.id" :disabled="c.id === relationForm.fromId" />
          </el-select>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="relationForm.description" placeholder="可选" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showAddDialog = false">取消</el-button>
        <el-button type="primary" @click="submitRelation">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { Plus, Refresh, Share } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import type { Character, CharacterRelation } from '@/api/cloudweave'

interface Props {
  characters: Character[]
  relations: CharacterRelation[]
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'add-relation': [data: { fromId: string; toId: string; relation: string; description?: string }]
  'delete-relation': [id: string]
}>()

const graphRef = ref<HTMLElement | null>(null)
const showAddDialog = ref(false)
const hasECharts = ref(false)
let chart: any = null

const relationForm = reactive({
  fromId: '',
  toId: '',
  relation: '',
  description: '',
})

const relationTypes = ['师徒', '恋人', '夫妻', '兄弟', '姐妹', '父子', '母子', '宿敌', '盟友', '主仆', '同门', '朋友']

const handleAddRelation = () => {
  relationForm.fromId = ''
  relationForm.toId = ''
  relationForm.relation = ''
  relationForm.description = ''
  showAddDialog.value = true
}

const submitRelation = () => {
  if (!relationForm.fromId || !relationForm.toId || !relationForm.relation) {
    return ElMessage.warning('请填写完整')
  }
  emit('add-relation', { ...relationForm })
  showAddDialog.value = false
  ElMessage.success('关系已添加')
}

const handleRefresh = () => {
  nextTick(() => renderGraph())
}

const renderGraph = async () => {
  if (!graphRef.value || props.characters.length === 0) return

  try {
    const echarts = await import('echarts') as any
    hasECharts.value = true

    if (chart) chart.dispose()
    chart = echarts.init(graphRef.value, undefined, { renderer: 'canvas' })

    const colorMap: Record<string, string> = {
      '男': '#6366F1',
      '女': '#EC4899',
    }

    const nodes = props.characters.map((c, i) => ({
      id: c.id,
      name: c.name,
      symbolSize: 40 + (c.description?.length || 0) / 5,
      itemStyle: {
        color: colorMap[c.gender || ''] || `hsl(${(i * 60) % 360}, 70%, 60%)`,
        borderColor: 'rgba(255,255,255,0.2)',
        borderWidth: 2,
        shadowBlur: 10,
        shadowColor: 'rgba(99, 102, 241, 0.3)',
      },
      label: {
        show: true,
        color: '#fff',
        fontSize: 13,
        fontWeight: 500,
      },
    }))

    const edges = props.relations.map(r => ({
      source: r.fromId,
      target: r.toId,
      label: {
        show: true,
        formatter: r.relation,
        color: 'rgba(255,255,255,0.6)',
        fontSize: 11,
      },
      lineStyle: {
        color: 'rgba(99, 102, 241, 0.4)',
        width: 2,
        curveness: 0.2,
      },
    }))

    chart.setOption({
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(15,15,35,0.95)',
        borderColor: 'rgba(255,255,255,0.1)',
        textStyle: { color: '#fff' },
      },
      series: [{
        type: 'graph',
        layout: 'force',
        data: nodes,
        links: edges,
        roam: true,
        draggable: true,
        force: {
          repulsion: 300,
          gravity: 0.1,
          edgeLength: [100, 200],
          layoutAnimation: true,
        },
        emphasis: {
          focus: 'adjacency',
          lineStyle: { width: 4 },
        },
      }],
    })

    // 点击节点
    chart.on('click', (params: any) => {
      if (params.dataType === 'node') {
        // 可以触发选中人物
      }
    })

    // 响应式
    const resizeObserver = new ResizeObserver(() => chart?.resize())
    resizeObserver.observe(graphRef.value)
  } catch {
    hasECharts.value = false
  }
}

watch(() => [props.characters, props.relations], () => {
  nextTick(renderGraph)
}, { deep: true })

onMounted(renderGraph)

onUnmounted(() => {
  if (chart) chart.dispose()
})
</script>

<style lang="scss" scoped>
.relationship-graph {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.graph-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 0 16px;

  h3 {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin: 0;
  }
}

.graph-actions {
  display: flex;
  gap: 8px;
}

.graph-container {
  flex: 1;
  min-height: 400px;
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  overflow: hidden;
}

.graph-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: rgba(255, 255, 255, 0.25);
  gap: 8px;

  p { margin: 0; font-size: 14px; }
  .hint { font-size: 12px; color: rgba(255, 255, 255, 0.15); }
  .install-hint {
    margin-top: 8px;
    padding: 6px 12px;
    background: rgba(255, 255, 255, 0.05);
    border-radius: 6px;
    font-size: 12px;
    color: rgba(255, 255, 255, 0.4);
  }
}
</style>
