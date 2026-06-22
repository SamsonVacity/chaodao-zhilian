<template>
  <div class="plot-subpage">
    <canvas ref="bgCanvas" class="bg-canvas"></canvas>

    <header class="plot-header">
      <button class="back-btn" @click="goBack">
        <span class="back-arrow">←</span>
        <span class="back-text">返回详情</span>
      </button>
      <div class="header-title-area">
        <n-breadcrumb>
          <n-breadcrumb-item @click="goToList"><span class="breadcrumb-link">墨枢</span></n-breadcrumb-item>
          <n-breadcrumb-item @click="goBack"><span class="breadcrumb-link">{{ novelTitle }}</span></n-breadcrumb-item>
          <n-breadcrumb-item><span class="breadcrumb-current">故事规划</span></n-breadcrumb-item>
        </n-breadcrumb>
      </div>
      <div class="spacer"></div>
    </header>

    <div class="plot-body">
      <main class="plot-content">
        <h2 class="page-title">📋 故事规划</h2>

        <div class="tab-bar">
          <button v-for="t in tabs" :key="t.key" class="tab-btn" :class="{ active: activeTab === t.key }" @click="activeTab = t.key">
            {{ t.label }}
          </button>
        </div>

        <!-- 故事节点 -->
        <template v-if="activeTab === 'story-nodes'">
          <div class="toolbar">
            <span class="toolbar-title">故事节点（共 {{ list.length }} 个）</span>
            <el-button type="primary" size="small" @click="openDialog()"><el-icon><Plus /></el-icon>添加节点</el-button>
          </div>
          <ListTable :loading="loading" :list="list" :columns="nodeColumns" empty-icon="🔗" empty-text="暂无故事节点" @edit="openDialog" @delete="handleDelete" />
        </template>

        <!-- 故事线 -->
        <template v-if="activeTab === 'storylines'">
          <div class="toolbar">
            <span class="toolbar-title">故事线（共 {{ list.length }} 个）</span>
            <el-button type="primary" size="small" @click="openDialog()"><el-icon><Plus /></el-icon>添加故事线</el-button>
          </div>
          <ListTable :loading="loading" :list="list" :columns="storylineColumns" empty-icon="📜" empty-text="暂无故事线" @edit="openDialog" @delete="handleDelete" />
        </template>

        <!-- 情节弧 -->
        <template v-if="activeTab === 'plot-arcs'">
          <div class="toolbar">
            <span class="toolbar-title">情节弧（共 {{ list.length }} 个）</span>
            <el-button type="primary" size="small" @click="openDialog()"><el-icon><Plus /></el-icon>添加情节弧</el-button>
          </div>
          <ListTable :loading="loading" :list="list" :columns="arcColumns" empty-icon="📈" empty-text="暂无情节弧" @edit="openDialog" @delete="handleDelete" />
        </template>

        <!-- 情节点 -->
        <template v-if="activeTab === 'plot-points'">
          <div class="toolbar">
            <span class="toolbar-title">情节点（共 {{ list.length }} 个）</span>
            <el-button type="primary" size="small" @click="openDialog()"><el-icon><Plus /></el-icon>添加情节点</el-button>
          </div>
          <ListTable :loading="loading" :list="list" :columns="pointColumns" empty-icon="📍" empty-text="暂无情节点" @edit="openDialog" @delete="handleDelete" />
        </template>

        <!-- 伏笔 -->
        <template v-if="activeTab === 'foreshadows'">
          <div class="toolbar">
            <span class="toolbar-title">伏笔（共 {{ list.length }} 个）</span>
            <el-button type="primary" size="small" @click="openDialog()"><el-icon><Plus /></el-icon>添加伏笔</el-button>
          </div>
          <ListTable :loading="loading" :list="list" :columns="foreshadowColumns" empty-icon="🔮" empty-text="暂无伏笔" @edit="openDialog" @delete="handleDelete" />
        </template>

        <!-- 演化树 -->
        <template v-if="activeTab === 'evolution-tree'">
          <div class="toolbar">
            <span class="toolbar-title">故事演化分支树</span>
          </div>
          <div v-if="evolutionLoading" class="loading-area"><el-icon class="loading-icon" :size="28"><Loading /></el-icon></div>
          <div v-else-if="!evolutionData || evolutionData.nodes.length === 0" class="empty-area">
            <div class="empty-icon">🌳</div>
            <p>暂无演化数据，请先添加故事节点和故事线</p>
          </div>
          <div v-else class="evo-wrapper">
            <EvolutionTree :data="evolutionData" @node-click="onEvoNodeClick" />
          </div>
        </template>
      </main>
    </div>

    <!-- 弹窗 -->
    <el-dialog v-model="dialogVisible" :title="dialogTitle" width="520px" :close-on-click-modal="false" class="dark-dialog">
      <el-form :model="formData" label-position="top" class="dark-form">
        <template v-if="activeTab === 'story-nodes'">
          <el-form-item label="名称"><el-input v-model="formData.name" placeholder="节点名称" /></el-form-item>
          <el-form-item label="类型"><el-input v-model="formData.type" placeholder="如：起点、转折、高潮" /></el-form-item>
          <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="4" placeholder="节点描述" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'storylines'">
          <el-form-item label="名称"><el-input v-model="formData.name" placeholder="故事线名称" /></el-form-item>
          <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="4" placeholder="故事线描述" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'plot-arcs'">
          <el-form-item label="名称"><el-input v-model="formData.name" placeholder="情节弧名称" /></el-form-item>
          <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="4" placeholder="情节弧描述" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'plot-points'">
          <el-form-item label="名称"><el-input v-model="formData.name" placeholder="情节点名称" /></el-form-item>
          <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="4" placeholder="情节点描述" /></el-form-item>
        </template>
        <template v-else-if="activeTab === 'foreshadows'">
          <el-form-item label="名称"><el-input v-model="formData.name" placeholder="伏笔名称" /></el-form-item>
          <el-form-item label="描述"><el-input v-model="formData.description" type="textarea" :rows="4" placeholder="伏笔描述" /></el-form-item>
          <el-form-item label="状态"><el-input v-model="formData.status" placeholder="如：埋下、揭示" /></el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSave">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, watch, h } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, Plus } from '@element-plus/icons-vue'
import { NTag, NBreadcrumb, NBreadcrumbItem } from 'naive-ui'
import { useStarfield } from '@/composables/useStarfield'
import {
  plotPlanningStoryNodesApi,
  plotPlanningStorylinesApi,
  plotPlanningPlotArcsApi,
  plotPlanningPlotPointsApi,
  plotPlanningForeshadowsApi,
} from '@/api/plot'
import EvolutionTree from '@/components/plot/EvolutionTree.vue'

const router = useRouter()
const route = useRoute()
const novelId = route.params.novelId as string
const novelTitle = (route.query.title as string) || '小说详情'
const { bgCanvas } = useStarfield()

const tabs = [
  { key: 'evolution-tree', label: '演化树' },
  { key: 'story-nodes', label: '故事节点' },
  { key: 'storylines', label: '故事线' },
  { key: 'plot-arcs', label: '情节弧' },
  { key: 'plot-points', label: '情节点' },
  { key: 'foreshadows', label: '伏笔' },
]
const activeTab = ref('evolution-tree')
const list = ref<any[]>([])
const loading = ref(false)

// Evolution Tree data
const evolutionLoading = ref(false)
const evolutionData = ref<any>(null)

const buildEvolutionData = async () => {
  evolutionLoading.value = true
  try {
    const [nodes, lines] = await Promise.all([
      plotPlanningStoryNodesApi.listByNovel(novelId) as any,
      plotPlanningStorylinesApi.listByNovel(novelId) as any,
    ])

    const nodeList = Array.isArray(nodes) ? nodes : (nodes?.data || [])
    const lineList = Array.isArray(lines) ? lines : (lines?.data || [])

    const evoNodes = nodeList.map((n: any, i: number) => ({
      id: n.id,
      label: n.name || n.title || `节点${i + 1}`,
      parentId: n.parent_id || n.parentId || undefined,
      status: n.status === 'active' ? 'active' : n.status === 'dead' ? 'dead' : 'merged',
      description: n.description || '',
    }))

    // If no parent relationships, create a linear tree from storylines
    if (evoNodes.length > 0 && !evoNodes.some((n: any) => n.parentId)) {
      // Use storylines to group nodes
      if (lineList.length > 0) {
        const rootNode = {
          id: 'root-evo',
          label: lineList[0].name || '故事主线',
          status: 'active',
          description: lineList[0].description || '',
        }
        evoNodes.unshift(rootNode)
        nodeList.forEach((n: any) => {
          n.parentId = 'root-evo'
        })
      }
    }

    evolutionData.value = { nodes: evoNodes }
  } catch {
    evolutionData.value = { nodes: [] }
  } finally {
    evolutionLoading.value = false
  }
}

const onEvoNodeClick = (node: any) => {
  // Node click handled by EvolutionTree component internally
}

// Load evolution data when tab is selected
watch(activeTab, (tab) => {
  if (tab === 'evolution-tree' && !evolutionData.value) {
    buildEvolutionData()
  }
}, { immediate: true })
const dialogVisible = ref(false)
const dialogTitle = ref('')
const editingId = ref<string | null>(null)
const formData = reactive<Record<string, any>>({})

const nodeColumns = [
  { label: '名称', key: 'name', tag: false },
  { label: '类型', key: 'type', tag: true, tagType: 'info' },
  { label: '描述', key: 'description', desc: true },
]
const storylineColumns = [
  { label: '名称', key: 'name', tag: false },
  { label: '描述', key: 'description', desc: true },
]
const arcColumns = [
  { label: '名称', key: 'name', tag: false },
  { label: '描述', key: 'description', desc: true },
]
const pointColumns = [
  { label: '名称', key: 'name', tag: false },
  { label: '描述', key: 'description', desc: true },
]
const foreshadowColumns = [
  { label: '名称', key: 'name', tag: false },
  { label: '状态', key: 'status', tag: true, tagType: 'warning' },
  { label: '描述', key: 'description', desc: true },
]

const apiMap: Record<string, any> = {
  'story-nodes': plotPlanningStoryNodesApi,
  'storylines': plotPlanningStorylinesApi,
  'plot-arcs': plotPlanningPlotArcsApi,
  'plot-points': plotPlanningPlotPointsApi,
  'foreshadows': plotPlanningForeshadowsApi,
}

const tabLabels: Record<string, string> = {
  'story-nodes': '故事节点',
  'storylines': '故事线',
  'plot-arcs': '情节弧',
  'plot-points': '情节点',
  'foreshadows': '伏笔',
}

const fetchList = async () => {
  const api = apiMap[activeTab.value]
  if (!api) return
  loading.value = true
  try {
    const res = await api.listByNovel(novelId) as any
    list.value = Array.isArray(res) ? res : (res?.data || [])
  } catch { ElMessage.error('加载失败') }
  finally { loading.value = false }
}

watch(activeTab, () => fetchList(), { immediate: true })

const openDialog = (item?: any) => {
  editingId.value = item?.id || null
  dialogTitle.value = item ? `编辑${tabLabels[activeTab.value]}` : `添加${tabLabels[activeTab.value]}`
  Object.keys(formData).forEach(k => delete formData[k])
  if (item) Object.assign(formData, item)
  dialogVisible.value = true
}

const handleSave = async () => {
  const api = apiMap[activeTab.value]
  if (!api) return
  try {
    if (editingId.value) {
      await api.update(editingId.value, { ...formData })
      ElMessage.success('更新成功')
    } else {
      await api.create({ ...formData, novelId })
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    fetchList()
  } catch { ElMessage.error('保存失败') }
}

const handleDelete = async (id: string) => {
  const api = apiMap[activeTab.value]
  try {
    await ElMessageBox.confirm('确定删除吗？', '确认', { type: 'warning' })
    await api.delete(id)
    ElMessage.success('删除成功')
    fetchList()
  } catch { /* cancelled */ }
}

const goBack = () => router.push(`/plot/novel/${novelId}`)
const goToList = () => router.push('/plot')
</script>

<script lang="ts">
import { defineComponent } from 'vue'
import type { PropType } from 'vue'

// 通用列表表格子组件
const ListTable = defineComponent({
  props: {
    loading: Boolean,
    list: { type: Array as PropType<any[]>, default: () => [] },
    columns: { type: Array as PropType<{ label: string; key: string; tag?: boolean; tagType?: string; desc?: boolean }[]>, required: true },
    emptyIcon: { type: String, default: '📄' },
    emptyText: { type: String, default: '暂无数据' },
  },
  emits: ['edit', 'delete'],
  setup(props, { emit }) {
    const truncate = (text: string, max = 60) => {
      if (!text) return '--'
      return text.length > max ? text.slice(0, max) + '...' : text
    }
    return () => {
      if (props.loading) {
        return h('div', { class: 'loading-area' }, [
          h('span', { class: 'loading-icon', style: 'font-size:28px' }, '⏳'),
        ])
      }
      if (props.list.length === 0) {
        return h('div', { class: 'empty-area' }, [
          h('div', { class: 'empty-icon' }, props.emptyIcon),
          h('p', props.emptyText),
        ])
      }
      return h('div', { class: 'data-table-wrapper' }, [
        h('table', { class: 'data-table' }, [
          h('thead', [
            h('tr', [
              ...props.columns.map(c => h('th', c.label)),
              h('th', '操作'),
            ]),
          ]),
          h('tbody', props.list.map((item: any) =>
            h('tr', { key: item.id }, [
              ...props.columns.map(c => {
                const val = item[c.key]
                if (c.tag) {
                  return h('td', [
                    h(NTag, { size: 'tiny', bordered: false, type: (c.tagType || 'info') as any }, () => val || '--')
                  ])
                }
                if (c.desc) {
                  return h('td', { class: 'td-desc' }, truncate(val))
                }
                return h('td', { class: !c.tag ? 'td-name' : '' }, val || '--')
              }),
              h('td', { class: 'td-actions' }, [
                h('el-button', { size: 'small', text: true, type: 'primary', onClick: () => emit('edit', item) }, () => '编辑'),
                h('el-button', { size: 'small', text: true, type: 'danger', onClick: () => emit('delete', item.id) }, () => '删除'),
              ]),
            ])
          )),
        ]),
      ])
    }
  },
})
</script>

<style lang="scss" scoped>
@use './plot-subpage-common.scss';

.evo-wrapper {
  margin-top: 8px;
}
</style>
