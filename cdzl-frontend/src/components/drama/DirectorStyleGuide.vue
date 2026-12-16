<script setup lang="ts">
import { computed } from 'vue'
import { NModal, NButton } from 'naive-ui'
import { DIRECTOR_STYLES } from '@/constants/directorStyles'

const props = defineProps<{ show: boolean; current?: string }>()
const emit = defineEmits<{ (e: 'update:show', v: boolean): void }>()

const items = computed(() => DIRECTOR_STYLES.filter((s) => s.value))
const autoHint = computed(() => DIRECTOR_STYLES.find((s) => !s.value)?.hint || '')
</script>

<template>
  <n-modal
    :show="props.show"
    preset="card"
    title="导演风格说明（20 种）"
    style="max-width: 780px"
    @update:show="(v: boolean) => emit('update:show', v)"
  >
    <div class="dsg">
      <p class="dsg-tip">
        导演风格只影响「导演定调」及下游分镜、视频提示词的<strong>视听语言</strong>（焦段、运镜、光影、色彩、剪辑节奏），不改剧情与人物。
        <template v-if="autoHint">没选风格时：{{ autoHint }}。</template>
      </p>
      <div
        v-for="s in items"
        :key="s.value"
        class="dsg-item"
        :class="{ on: s.value === (props.current || '') }"
      >
        <div class="dsg-hd">
          <b>{{ s.label }}</b>
          <span v-if="s.value === (props.current || '')" class="dsg-on">当前使用</span>
        </div>
        <p v-if="s.lens" class="dsg-lens">{{ s.lens }}</p>
        <p v-if="s.keywords" class="dsg-kv"><em>关键词</em><span>{{ s.keywords }}</span></p>
        <p v-if="s.fit" class="dsg-kv"><em>适用</em><span>{{ s.fit }}</span></p>
        <p v-if="s.boundary" class="dsg-kv"><em>边界</em><span>{{ s.boundary }}</span></p>
      </div>
    </div>
    <template #footer>
      <div style="text-align: right">
        <n-button size="small" @click="emit('update:show', false)">关闭</n-button>
      </div>
    </template>
  </n-modal>
</template>

<style scoped>
.dsg {
  max-height: 62vh;
  overflow-y: auto;
  padding-right: 6px;
}
.dsg-tip {
  margin: 0 0 12px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--dr-text-2, #555);
  background: var(--dr-surface-2, rgba(0, 0, 0, 0.03));
  border: 1px solid var(--dr-line, rgba(0, 0, 0, 0.08));
  border-radius: 8px;
  padding: 8px 10px;
}
.dsg-item {
  border: 1px solid var(--dr-line, rgba(0, 0, 0, 0.08));
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 8px;
  background: var(--dr-surface, transparent);
}
.dsg-item.on {
  border-color: var(--dr-accent, #7c5cff);
  box-shadow: 0 0 0 2px var(--dr-sel-ring, rgba(124, 92, 255, 0.14));
}
.dsg-hd {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.dsg-hd b {
  font-size: 13px;
  color: var(--dr-text-1, #1f2328);
}
.dsg-on {
  font-size: 10.5px;
  color: var(--dr-accent, #7c5cff);
  border: 1px solid currentColor;
  border-radius: 999px;
  padding: 0 6px;
  line-height: 1.6;
}
.dsg-lens {
  margin: 0 0 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--dr-text-1, #1f2328);
}
.dsg-kv {
  margin: 0 0 4px;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--dr-text-2, #555);
  display: flex;
  gap: 8px;
}
.dsg-kv em {
  flex: 0 0 42px;
  font-style: normal;
  color: var(--dr-text-3, #888);
}
.dsg-kv span {
  flex: 1;
  min-width: 0;
}
</style>
