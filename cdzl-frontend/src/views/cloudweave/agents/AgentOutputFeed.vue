<!--
  Agent 实时产出流组件
-->
<template>
  <div class="output-feed">
    <div class="feed-header">
      <h3>实时产出</h3>
      <el-tag size="small" :type="outputs.length > 0 ? 'success' : 'info'">
        {{ outputs.length }} 条记录
      </el-tag>
    </div>

    <div class="feed-body" ref="feedRef">
      <div v-if="outputs.length === 0" class="feed-empty">
        <p>等待 Agent 产出...</p>
      </div>
      <div v-for="(output, i) in outputs" :key="i" class="feed-item">
        <div class="item-header">
          <el-tag size="small" :type="agentTagType(output.agentType)">{{ agentLabel(output.agentType) }}</el-tag>
          <span class="item-time">{{ formatTime(output.time) }}</span>
        </div>
        <div class="item-content">{{ output.content }}</div>
        <div class="item-actions">
          <el-button link size="small" @click="$emit('insert', output.content)">
            <el-icon><DocumentCopy /></el-icon> 插入
          </el-button>
          <el-button link size="small" @click="handleCopy(output.content)">
            <el-icon><CopyDocument /></el-icon> 复制
          </el-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, nextTick, watch } from 'vue'
import { DocumentCopy, CopyDocument } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'

interface Output {
  agentType: string
  content: string
  time: number
}

const props = defineProps<{ outputs: Output[] }>()
defineEmits<{ insert: [content: string] }>()

const feedRef = ref<HTMLElement | null>(null)

const agentLabel = (type: string) => {
  const map: Record<string, string> = { concept: '构思师', character: '角色师', outliner: '大纲师', writer: '写手', reviewer: '审阅官', polisher: '润色师' }
  return map[type] || type
}

const agentTagType = (type: string) => {
  const map: Record<string, string> = { outliner: '', writer: 'success', reviewer: 'warning', polisher: 'info' }
  return (map[type] || 'info') as any
}

const formatTime = (t: number) => new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })

const handleCopy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('已复制')
  } catch { ElMessage.error('复制失败') }
}

watch(() => props.outputs.length, () => {
  nextTick(() => {
    if (feedRef.value) feedRef.value.scrollTop = feedRef.value.scrollHeight
  })
})
</script>

<style lang="scss" scoped>
.output-feed {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.feed-header {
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

.feed-body {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.feed-item {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: 10px;
  padding: 14px 16px;
}

.item-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.item-time {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.25);
}

.item-content {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.7);
  line-height: 1.6;
  margin-bottom: 8px;
  white-space: pre-wrap;
}

.item-actions {
  display: flex;
  gap: 4px;
}

.feed-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.2);
  font-size: 13px;
}
</style>
