<template>
  <div class="ai-insight-card">
    <div v-if="issues.length === 0" class="insight-empty">
      ✅ 暂未发现一致性问题
    </div>
    <div v-for="issue in issues" :key="issue.chapterIndex + issue.description"
      class="insight-item" :class="'severity-' + issue.severity"
      @click="$emit('issue-click', issue.chapterIndex)">
      <div class="insight-header">
        <span class="insight-severity">{{ severityIcon(issue.severity) }}</span>
        <span class="insight-type">{{ typeLabel(issue.type) }}</span>
        <span class="insight-chapter">第{{ issue.chapterIndex }}章</span>
      </div>
      <div class="insight-desc">{{ issue.description }}</div>
      <div class="insight-suggestion">💡 {{ issue.suggestion }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ issues: any[] }>();
defineEmits(['issue-click']);

const severityIcon = (s: string) => ({ high: '🔴', medium: '🟡', low: '🟢' }[s] || '⚪');
const typeLabel = (t: string) => ({ character: '角色', plot: '情节', setting: '设定' }[t] || t);
</script>

<style scoped>
.ai-insight-card { padding: 4px; }
.insight-empty { color: #67c23a; font-size: 13px; text-align: center; padding: 16px; }
.insight-item { padding: 8px; margin-bottom: 8px; border-radius: 4px; border-left: 3px solid #e4e7ed; background: #fff; cursor: pointer; }
.insight-item:hover { background: #f5f7fa; }
.severity-high { border-left-color: #f56c6c; }
.severity-medium { border-left-color: #e6a23c; }
.severity-low { border-left-color: #67c23a; }
.insight-header { display: flex; gap: 8px; font-size: 12px; margin-bottom: 4px; }
.insight-desc { font-size: 13px; color: #303133; margin-bottom: 4px; }
.insight-suggestion { font-size: 12px; color: #409eff; }
</style>
