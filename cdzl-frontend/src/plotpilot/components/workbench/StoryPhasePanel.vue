<template>
  <div class="story-phase-panel">
    <div class="phase-header">
      <span strong style="font-size: 14px">故事阶段</span>
      <el-button size="small" :loading="loading" @click="load">刷新</el-button>
    </div>

    <el-loading :show="loading">
      <el-card v-if="phase" size="small" border="true" class="phase-card">
        <!-- 阶段进度条（4阶段，对齐后端 StoryPhase） -->
        <div class="phase-visual">
          <div class="phase-track">
            <div
              v-for="s in PHASE_STAGES"
              :key="s.value"
              class="phase-stage"
              :class="{
                'phase-stage--active': s.value === phase.phase,
                'phase-stage--past': isPhasePast(s.value, phase.phase),
              }"
            >
              <div class="stage-dot" />
              <span depth="3" style="font-size: 10px">{{ s.label }}</span>
            </div>
          </div>
        </div>

        <!-- 当前阶段信息 -->
        <div class="phase-info">
          <el-space align="center" :size="8">
            <el-tag :type="phaseTagType" size="small" round>
              {{ phaseLabel }}
            </el-tag>
            <span depth="3" style="font-size: 12px">{{ phase.description }}</span>
          </el-space>

          <el-progress
            type="line"
            :percentage="Math.round(phase.progress * 100)"
            :height="8"
            :color="phaseColor"
            style="margin-top: 8px"
          />

          <span depth="3" style="font-size: 11px">
            进度 {{ Math.round(phase.progress * 100) }}%
          </span>
        </div>
      </el-card>

      <el-empty v-else-if="!loading" description="暂无故事阶段信息" size="small" style="margin-top: 24px" />
    </el-loading>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { storyPhaseApi, type StoryPhaseDTO } from '@plotpilot/api/engineCore'
import {
  STORY_PHASE_STAGES,
  getStoryPhaseLabel,
  getStoryPhaseTagType,
  isStoryPhasePast,
  normalizeStoryPhase,
} from '@plotpilot/domain/storyline'

const props = defineProps<{ slug: string }>()

const loading = ref(false)
const phase = ref<StoryPhaseDTO | null>(null)

const PHASE_STAGES = STORY_PHASE_STAGES
const isPhasePast = isStoryPhasePast

const phaseLabel = computed(() => {
  if (!phase.value) return ''
  return getStoryPhaseLabel(phase.value.phase)
})

const phaseTagType = computed(() => {
  if (!phase.value) return 'default'
  return getStoryPhaseTagType(phase.value.phase)
})

const phaseColor = computed(() => {
  if (!phase.value) return '#2080f0'
  const p = phase.value.progress
  if (p < 0.3) return '#2080f0'
  if (p < 0.6) return '#f59e0b'
  if (p < 0.85) return '#ef4444'
  return '#10b981'
})

async function load() {
  if (!props.slug) return
  loading.value = true
  try {
    const result = await storyPhaseApi.get(props.slug)
    // 规范化阶段值
    if (result) {
      result.phase = normalizeStoryPhase(result.phase)
    }
    phase.value = result
  } catch {
    phase.value = null
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.story-phase-panel {
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.phase-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.phase-card {
  transition: all 0.2s ease;
}

.phase-card:hover {
  border-color: var(--n-primary-color-hover);
}

.phase-visual {
  margin-bottom: 12px;
}

.phase-track {
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: relative;
  padding: 0 4px;
}

.phase-track::before {
  content: '';
  position: absolute;
  top: 7px;
  left: 16px;
  right: 16px;
  height: 2px;
  background: var(--n-border-color);
}

.phase-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  position: relative;
  z-index: 1;
}

.stage-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--n-color-modal);
  border: 2px solid var(--n-border-color);
  transition: all 0.2s ease;
}

.phase-stage--past .stage-dot {
  background: #2080f0;
  border-color: #2080f0;
}

.phase-stage--active .stage-dot {
  background: #18a058;
  border-color: #18a058;
  box-shadow: 0 0 0 3px rgba(24, 160, 88, 0.2);
}

.phase-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
