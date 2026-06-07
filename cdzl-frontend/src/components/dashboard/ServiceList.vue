<template>
  <div class="service-list">
    <div class="list-header">
      <span class="list-title">{{ title }}</span>
      <span class="list-count">
        <span class="count-run">{{ running }}</span>
        <span class="count-sep">/</span>
        <span class="count-all">{{ total }}</span>
      </span>
    </div>
    <div class="list-body">
      <div v-for="item in items" :key="item.name" class="svc-item">
        <span class="svc-dot" :class="item.status === 'running' ? 'dot-run' : 'dot-stop'"></span>
        <span class="svc-name">{{ item.name }}</span>
        <span class="svc-ports" v-if="item.ports">{{ item.ports }}</span>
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
  items: Array<{ name: string; status: string; ports?: string }>
}>()
</script>

<style scoped>
.service-list { margin-top: 10px; }
.list-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 6px;
}
.list-title { font-size: 11px; color: rgba(255,255,255,0.4); letter-spacing: 1px; text-transform: uppercase; }
.list-count { font-size: 12px; font-weight: 600; }
.count-run { color: #10B981; }
.count-sep { color: rgba(255,255,255,0.2); margin: 0 2px; }
.count-all { color: rgba(255,255,255,0.5); }
.list-body { max-height: 120px; overflow-y: auto; }
.list-body::-webkit-scrollbar { width: 2px; }
.list-body::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 2px; }
.svc-item {
  display: flex; align-items: center; gap: 8px;
  padding: 4px 0; font-size: 12px;
}
.svc-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
.dot-run { background: #10B981; box-shadow: 0 0 6px rgba(16,185,129,0.4); }
.dot-stop { background: #EF4444; }
.svc-name { color: rgba(255,255,255,0.75); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.svc-ports { color: rgba(255,255,255,0.3); font-size: 11px; font-variant-numeric: tabular-nums; }
.svc-empty { color: rgba(255,255,255,0.2); font-size: 12px; text-align: center; padding: 8px 0; }
</style>
