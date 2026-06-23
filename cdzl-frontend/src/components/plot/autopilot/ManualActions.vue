<template>
  <div class="manual-actions">
    <h4 class="panel-title">手动操作</h4>
    <div class="action-row">
      <div class="action-group">
        <label class="action-label">指定章节</label>
        <el-input-number :model-value="chapterNum" @update:model-value="$emit('update:chapterNum', $event)" :min="1" size="small" style="width: 120px" />
      </div>
      <div class="btn-cluster">
        <el-button type="primary" size="small" @click="$emit('write')">写此章</el-button>
        <el-button size="small" @click="$emit('plan')">规划下一章</el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ chapterNum: number }>()
defineEmits<{
  'update:chapterNum': [value: number]
  write: []
  plan: []
}>()
</script>

<style scoped>
.manual-actions {
  padding: 16px 20px;
  border-radius: 12px;
  background: rgba(20, 20, 50, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.panel-title { margin: 0 0 12px 0; color: rgba(255,255,255,0.7); font-size: 14px; font-weight: 500; }
.action-row { display: flex; gap: 16px; align-items: flex-end; flex-wrap: wrap; }
.action-group { display: flex; flex-direction: column; gap: 4px; }
.action-label { color: rgba(255,255,255,0.35); font-size: 12px; }
.btn-cluster { display: flex; gap: 8px; }
</style>
