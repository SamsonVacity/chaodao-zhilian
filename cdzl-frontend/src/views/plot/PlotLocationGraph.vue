<template>
  <div class="location-graph-page">
    <div class="graph-header">
      <n-page-header @back="handleBack" title="地点关系图">
        <template #extra>
          <n-space>
            <n-button type="primary" @click="openTriplesDrawer">三元组表格</n-button>
            <n-button @click="handleRefresh" :loading="loading">
              <template #icon><n-icon><RefreshOutline /></n-icon></template>
              刷新
            </n-button>
          </n-space>
        </template>
      </n-page-header>
    </div>

    <div class="graph-body">
      <div class="graph-main">
        <LocationRelationGraph
          v-if="novelId" ref="locGraphRef" :slug="novelId"
          @loading="loading = $event" @node-click="handleNodeClick"
        />
      </div>
      <aside class="graph-side">
        <n-tabs v-model:value="activeTab" type="segment" animated>
          <n-tab-pane name="node" tab="地点详情">
            <div v-if="selectedNode" class="side-form">
              <n-descriptions label-placement="left" :column="1" bordered size="small">
                <n-descriptions-item label="名称">{{ selectedNode.name }}</n-descriptions-item>
                <n-descriptions-item label="类型" v-if="selectedNode.location_type">
                  {{ locationTypeLabel(selectedNode.location_type) }}
                </n-descriptions-item>
                <n-descriptions-item label="重要程度" v-if="selectedNode.importance">
                  <n-tag :type="importanceTagType(selectedNode.importance)" size="small">
                    {{ importanceLabel(selectedNode.importance) }}
                  </n-tag>
                </n-descriptions-item>
                <n-descriptions-item label="描述" v-if="selectedNode.description">
                  {{ selectedNode.description }}
                </n-descriptions-item>
                <n-descriptions-item label="首次出现" v-if="selectedNode.first_appearance">
                  第 {{ selectedNode.first_appearance }} 章
                </n-descriptions-item>
                <n-descriptions-item label="标签" v-if="selectedNode.tags?.length">
                  <n-space size="small">
                    <n-tag v-for="tag in selectedNode.tags" :key="tag" size="small" type="info">{{ tag }}</n-tag>
                  </n-space>
                </n-descriptions-item>
              </n-descriptions>
            </div>
            <n-empty v-else description="点击图中节点查看地点详情" size="small" style="margin-top: 40px;" />
          </n-tab-pane>
        </n-tabs>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NPageHeader, NButton, NSpace, NIcon, NTabs, NTabPane,
  NDescriptions, NDescriptionsItem, NTag, NEmpty,
} from 'naive-ui'
import { RefreshOutline } from '@vicons/ionicons5'
import LocationRelationGraph from '@/components/plot/graphs/LocationRelationGraph.vue'
import type { EChartsNode } from '@/utils/vis-to-echarts'
import type { ComponentPublicInstance } from 'vue'
import { getLocationTypeDetailLabel, getLocationImportanceLabel, getLocationImportanceTagType } from '@/utils/knowledge-fact-display'

const route = useRoute()
const router = useRouter()
const loading = ref(false)
const activeTab = ref<'node'>('node')
const locGraphRef = ref<ComponentPublicInstance<{ reload: () => Promise<void> }> | null>(null)

interface LocationNode extends EChartsNode {
  location_type?: string
  importance?: string
  description?: string
  first_appearance?: number
  related_chapters?: number[]
  tags?: string[]
  attributes?: Record<string, any>
}

const selectedNode = ref<LocationNode | null>(null)
const novelId = computed(() => route.params.novelId as string)

const handleBack = () => { router.push(`/plot/book/${novelId.value}/workbench`) }
const handleRefresh = () => { window.location.reload() }
const handleNodeClick = (node: EChartsNode) => { selectedNode.value = node as LocationNode; activeTab.value = 'node' }
const openTriplesDrawer = () => { router.push(`/plot/book/${novelId.value}/knowledge`) }

const locationTypeLabel = (type: string) => getLocationTypeDetailLabel(type)
const importanceLabel = (imp: string) => getLocationImportanceLabel(imp)
const importanceTagType = (imp: string) => getLocationImportanceTagType(imp)
</script>

<style scoped>
.location-graph-page {
  height: 100vh; display: flex; flex-direction: column;
  background: linear-gradient(135deg, #0a0a1a 0%, #0f172a 50%, #1a1a2e 100%);
}
.graph-header { flex-shrink: 0; padding: 8px 16px; }
.graph-body { flex: 1; min-height: 0; display: flex; }
.graph-main { flex: 1; min-width: 0; min-height: 0; padding: 16px; }
.graph-side {
  width: min(400px, 42vw); flex-shrink: 0; padding: 12px; overflow: auto;
  background: rgba(15,23,42,0.3); border-left: 1px solid rgba(148,163,184,0.08);
}
.graph-header :deep(.n-page-header__title) { color: #e2e8f0; }
.graph-header :deep(.n-button) { color: #94a3b8; }
</style>
