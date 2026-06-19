<template>
  <div class="dag-toolbar">
    <div class="toolbar-left">
      <span strong class="toolbar-title-text">🧭 DAG 可视化</span>

      <!-- 节点统计（精简） -->
      <el-tag v-if="dagStats" size="small" round>
        {{ dagStats.total }} 节点 · {{ dagStats.enabled }} 启用
        <template v-if="dagStats.running > 0">
          · <span type="info">{{ dagStats.running }} 运行中</span>
        </template>
        <template v-if="dagStats.error > 0">
          · <span type="error">{{ dagStats.error }} 错误</span>
        </template>
      </el-tag>

      <!-- ★ 托管模式状态指示 -->
      <el-tag
        v-if="autopilotStatus === 'running'"
        size="small"
        type="info"
        round
        :bordered="false"
      >
        <template #icon>
          <el-loading :size="12" />
        </template>
        托管运行中
      </el-tag>
      <el-tag
        v-else-if="autopilotStatus === 'paused'"
        size="small"
        type="warning"
        round
        :bordered="false"
      >
        ⏸️ 等待审阅
      </el-tag>
      <el-tag
        v-else-if="autopilotStatus === 'completed'"
        size="small"
        type="success"
        round
        :bordered="false"
      >
        ✅ 全书完成
      </el-tag>
      <el-tag
        v-else-if="autopilotStatus === 'error'"
        size="small"
        type="error"
        round
        :bordered="false"
      >
        ❌ 托管异常
      </el-tag>

      <!-- SSE 连接状态 -->
      <el-tooltip trigger="hover">
        <template #trigger>
          <div class="sse-indicator" :class="{ connected: sseConnected }" />
        </template>
        {{ sseConnected ? 'SSE 实时连接正常' : 'SSE 连接断开（托管未运行时不会自动重连）' }}
      </el-tooltip>

      <el-tooltip v-if="registryGapCount > 0" trigger="hover">
        <template #trigger>
          <el-tag size="small" type="error" round>缺注册 {{ registryGapCount }}</el-tag>
        </template>
        画布上有节点类型未在引擎注册表中找到，详见上方提示条。
      </el-tooltip>
      <el-tooltip v-else-if="linkageFailed" trigger="hover">
        <template #trigger>
          <el-tag size="small" type="warning" round>联动</el-tag>
        </template>
        注册表联动接口未加载完成，广场映射可能不完整。
      </el-tooltip>
    </div>

    <div class="toolbar-right">
      <!-- 版本信息 -->
      <span depth="3" class="toolbar-version" v-if="dagStats">
        v{{ dagStats.version || 1 }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useDAGStore } from '@plotpilot/stores/dagStore'

const dagStore = useDAGStore()

const registryGapCount = computed(() => dagStore.registryGaps.length)
const linkageFailed = computed(() => dagStore.registryLinkageFailed)

const props = defineProps<{
  novelId: string
  dagStats: {
    total: number
    enabled: number
    running: number
    success: number
    error: number
    bypassed: number
    version?: number
  }
  /** ★ 托管模式状态 */
  autopilotStatus: 'idle' | 'running' | 'paused' | 'completed' | 'error'
  sseConnected: boolean
}>()

defineEmits<{
  'switch-to-card': []
}>()
</script>

<style scoped>
.dag-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 16px;
  border-bottom: 1px solid var(--dag-toolbar-border);
  background: var(--dag-toolbar-bg);
  gap: 12px;
  min-height: 40px;
  flex-wrap: wrap;
  row-gap: 8px;
  flex-shrink: 0;
  position: relative;
  z-index: 20;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  min-width: 0;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.toolbar-title-text {
  font-size: 14px;
  color: var(--app-text-primary);
}

.toolbar-version {
  font-size: 11px;
}

/* ── SSE 连接指示灯 ── */
.sse-indicator {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--color-danger);
  transition: background 0.3s;
  flex-shrink: 0;
}

.sse-indicator.connected {
  background: var(--color-success);
  animation: dag-pulse 2s ease-in-out infinite;
}

@keyframes dag-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}
</style>
