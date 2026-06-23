<template>
  <div class="control-panel">
    <h4 class="panel-title">控制面板</h4>

    <div class="control-grid">
      <div class="control-group">
        <label class="control-label">目标章节数</label>
        <el-input-number
          :model-value="totalChapters"
          @update:model-value="$emit('update:totalChapters', $event)"
          :min="1" :max="500" size="small" style="width: 140px"
        />
      </div>

      <div class="control-group">
        <label class="control-label">操作</label>
        <div class="btn-cluster">
          <el-popconfirm title="确认启动自动写作？" @confirm="$emit('start')">
            <template #reference>
              <el-button type="success" size="small" :disabled="status === 'writing'">▶ 启动</el-button>
            </template>
          </el-popconfirm>
          <el-button size="small" :disabled="status !== 'writing'" @click="$emit('pause')">⏸ 暂停</el-button>
          <el-button size="small" :disabled="status !== 'paused'" @click="$emit('resume')">▶ 恢复</el-button>
          <el-popconfirm title="确认停止？进度将保留" @confirm="$emit('stop')">
            <template #reference>
              <el-button type="danger" size="small" :disabled="status === 'idle'">⏹ 停止</el-button>
            </template>
          </el-popconfirm>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  status: string
  totalChapters: number
}>()

defineEmits<{
  'update:totalChapters': [value: number]
  start: []
  pause: []
  resume: []
  stop: []
}>()
</script>

<style scoped>
.control-panel {
  padding: 16px 20px;
  border-radius: 12px;
  background: rgba(20, 20, 50, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.panel-title { margin: 0 0 14px 0; color: rgba(255,255,255,0.7); font-size: 14px; font-weight: 500; }
.control-grid { display: flex; gap: 24px; flex-wrap: wrap; }
.control-group { display: flex; flex-direction: column; gap: 8px; }
.control-label { color: rgba(255,255,255,0.35); font-size: 12px; }
.btn-cluster { display: flex; gap: 8px; flex-wrap: wrap; }
</style>
