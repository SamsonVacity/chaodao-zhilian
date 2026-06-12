<template>
  <div class="service-list">
    <div class="list-header">
      <span class="list-title">{{ title }}</span>
      <div class="list-count">
        <span class="count-run">{{ running }}</span>
        <span class="count-sep">/</span>
        <span class="count-all">{{ total }}</span>
      </div>
    </div>
    <div class="list-body">
      <div v-for="item in items" :key="item.name" class="svc-item">
        <span class="svc-dot" :class="item.status === 'running' ? 'dot-run' : 'dot-stop'"></span>
        <span class="svc-name">{{ item.name }}</span>
        <span v-if="item.memory" class="svc-memory">{{ item.memory }}</span>
        <span v-else-if="item.ports" class="svc-ports">{{ item.ports }}</span>
      </div>
      <div v-if="!items.length" class="svc-empty">暂无容器</div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  title: string
  running: number
  total: number
  items: Array<{ name: string; status: string; ports?: string; memory?: string }>
}>()
</script>

<style scoped>
.service-list { margin-top: 12px; }
.list-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 8px;
}
.list-title {
  font-size: 12px;
  color: rgba(255,255,255,0.4);
  letter-spacing: 1px;
  text-transform: uppercase;
  font-weight: 600;
}
.list-count {
  display: flex;
  align-items: center;
  font-size: 12px;
  font-weight: 600;
  background: rgba(255,255,255,0.05);
  padding: 2px 8px;
  border-radius: 6px;
}
.count-run { color: #34D399; }
.count-sep { color: rgba(255,255,255,0.2); margin: 0 3px; }
.count-all { color: rgba(255,255,255,0.45); }
.list-body {
  max-height: 140px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.list-body::-webkit-scrollbar { width: 3px; }
.list-body::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); border-radius: 3px; }
.svc-item {
  display: flex; align-items: center; gap: 8px;
  padding: 5px 8px;
  border-radius: 6px;
  font-size: 12px;
  transition: background 0.2s;
}
.svc-item:hover {
  background: rgba(255,255,255,0.04);
}
.svc-dot {
  width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0;
  transition: box-shadow 0.3s;
}
.dot-run {
  background: #34D399;
  box-shadow: 0 0 6px rgba(52, 211, 153, 0.5);
}
.dot-stop {
  background: #EF4444;
  box-shadow: 0 0 4px rgba(239, 68, 68, 0.3);
}
.svc-name {
  color: rgba(255,255,255,0.75);
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.svc-memory {
  color: rgba(255,255,255,0.4);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
.svc-empty {
  color: rgba(255,255,255,0.2);
  font-size: 12px;
  text-align: center;
  padding: 10px 0;
}
</style>
