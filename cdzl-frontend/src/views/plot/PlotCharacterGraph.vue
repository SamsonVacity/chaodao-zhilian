<template>
  <div class="character-graph-page">
    <div class="graph-header">
      <n-page-header @back="handleBack" title="人物关系图">
        <template #extra>
          <n-space>
            <n-button @click="handleRefresh" :loading="loading">
              <template #icon><n-icon><RefreshOutline /></n-icon></template>
              刷新
            </n-button>
          </n-space>
        </template>
      </n-page-header>
    </div>
    <div class="graph-container">
      <CharacterRelationGraph v-if="novelId" :slug="novelId" @loading="loading = $event" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NPageHeader, NButton, NSpace, NIcon } from 'naive-ui'
import { RefreshOutline } from '@vicons/ionicons5'
import CharacterRelationGraph from '@/components/plot/graphs/CharacterRelationGraph.vue'

const route = useRoute()
const router = useRouter()
const loading = ref(false)
const novelId = computed(() => route.params.novelId as string)

const handleBack = () => { router.push(`/plot/book/${novelId.value}/workbench`) }
const handleRefresh = () => { window.location.reload() }
</script>

<style scoped>
.character-graph-page {
  height: 100vh; display: flex; flex-direction: column;
  background: linear-gradient(135deg, #0a0a1a 0%, #0f172a 50%, #1a1a2e 100%);
}
.graph-header { flex-shrink: 0; padding: 8px 16px; }
.graph-container { flex: 1; overflow: hidden; padding: 16px; }
.graph-header :deep(.n-page-header__title) { color: #e2e8f0; }
.graph-header :deep(.n-button) { color: #94a3b8; }
</style>
