<template>
  <el-drawer :model-value="visible" @update:model-value="$emit('update:visible', $event)" title="版本历史" direction="rtl" size="500px">
    <div class="version-list">
      <!-- 当前版本 -->
      <div class="version-item current">
        <div class="version-header">
          <el-tag size="small" type="success">当前</el-tag>
          <span class="version-words">{{ history?.current?.wordCount || 0 }} 字</span>
        </div>
        <p class="version-preview">{{ preview(history?.current?.content) }}</p>
      </div>

      <!-- 历史版本 -->
      <div
        v-for="(ver, idx) in (history?.history || [])"
        :key="idx"
        class="version-item"
        :class="{ expanded: expandedIdx === idx }"
      >
        <div class="version-header" @click="expandedIdx = expandedIdx === idx ? -1 : idx">
          <el-tag size="small" type="info">v{{ (history?.history?.length || 0) - idx }}</el-tag>
          <span class="version-time">{{ formatTime(ver.timestamp) }}</span>
          <span class="version-words">{{ ver.wordCount }} 字</span>
        </div>
        <div v-if="expandedIdx === idx" class="version-content">
          <p>{{ preview(ver.content, 500) }}</p>
          <el-button size="small" type="primary" @click="$emit('restore', idx)">恢复此版本</el-button>
        </div>
      </div>

      <el-empty v-if="!history?.history?.length" description="暂无历史版本" />
    </div>
  </el-drawer>
</template>

<script setup lang="ts">
// @ts-nocheck
import { ref } from 'vue';

interface VersionHistory {
  current?: { content?: string; wordCount?: number; status?: string };
  history?: Array<{ content?: string; wordCount?: number; status?: string; timestamp?: string }>;
}

defineProps<{
  visible: boolean;
  history?: VersionHistory | null;
}>();

defineEmits<{
  'update:visible': [val: boolean];
  'restore': [idx: number];
}>();

const expandedIdx = ref(-1);

const preview = (text?: string, len = 150) => (text || '').replace(/\n/g, ' ').substring(0, len) + (text && text.length > len ? '...' : '');
const formatTime = (ts?: string) => ts ? new Date(ts).toLocaleString('zh-CN') : '';
</script>

<style scoped>
.version-list { padding: 0; }
.version-item {
  border: 1px solid #1f2937; border-radius: 8px;
  padding: 12px; margin-bottom: 10px; cursor: pointer;
  transition: border-color .2s;
}
.version-item:hover { border-color: #3b82f6; }
.version-item.current { border-color: #22c55e; background: #0a1f0a; }
.version-header { display: flex; align-items: center; gap: 10px; }
.version-time { font-size: 12px; color: #6b7280; }
.version-words { font-size: 12px; color: #9ca3af; margin-left: auto; }
.version-preview { font-size: 13px; color: #d1d5db; margin: 8px 0 0; line-height: 1.6; }
.version-content { margin-top: 10px; padding-top: 10px; border-top: 1px solid #1f2937; }
</style>
