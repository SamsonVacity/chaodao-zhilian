<template>
  <div class="character-graph-page">
    <div class="graph-container">
      <div class="graph-toolbar">
        <el-button size="small" @click="handleRefresh" :loading="loading">
          <template #icon>
            <el-icon><RefreshOutline /></el-icon>
          </template>
          刷新
        </el-button>
      </div>
      <CharacterRelationGraph
        v-if="novelId"
        :slug="novelId"
        @loading="loading = $event"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import CharacterRelationGraph from '../components/graphs/CharacterRelationGraph.vue'

const route = useRoute()
const loading = ref(false)

const novelId = computed(() => route.params.slug as string)

const handleRefresh = () => {
  window.location.reload()
}
</script>

<style scoped>
.character-graph-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--app-page-bg);
}

.graph-container {
  flex: 1;
  overflow: hidden;
  padding: 16px;
  position: relative;
}

.graph-toolbar {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 10;
}
</style>
