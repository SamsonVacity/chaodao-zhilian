<script setup lang="ts">
import { computed } from 'vue'
import { NModal, NButton } from 'naive-ui'
import { DIRECTOR_STYLES } from '@/constants/directorStyles'
import { useDramaTheme } from '@/composables/useDramaTheme'

const props = defineProps<{ show: boolean; current?: string }>()
const emit = defineEmits<{ (e: 'update:show', v: boolean): void }>()

const { isDark } = useDramaTheme()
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
    <!-- 弹层被 teleport 到 body，不在 .drama-root 作用域内，--dr-* 变量取不到；
         这里自备一套亮/暗配色，按短剧主题切换 -->
    <div class="dsg" :class="isDark ? 'dsg-dark' : 'dsg-light'">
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
/* 亮色 */
.dsg-light {
  --d-t1: #1f2937;
  --d-t2: #4b5565;
  --d-t3: #8a94a3;
  --d-line: #e5e8ee;
  --d-tip-bg: #f6f7fb;
  --d-item-bg: #ffffff;
  --d-accent: #6d28d9;
  --d-ring: rgba(109, 40, 217, 0.16);
}
/* 暗色：弹层卡片底是 naive 深灰，文字全部提亮，描边用低透明白 */
.dsg-dark {
  --d-t1: #eef0f6;
  --d-t2: #c2c8d6;
  --d-t3: #9aa3b6;
  --d-line: rgba(255, 255, 255, 0.16);
  --d-tip-bg: rgba(255, 255, 255, 0.07);
  --d-item-bg: rgba(255, 255, 255, 0.035);
  --d-accent: #b6a0ff;
  --d-ring: rgba(167, 139, 250, 0.32);
}
.dsg-tip {
  margin: 0 0 12px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--d-t2);
  background: var(--d-tip-bg);
  border: 1px solid var(--d-line);
  border-radius: 8px;
  padding: 8px 10px;
}
.dsg-tip strong { color: var(--d-t1); }
.dsg-item {
  border: 1px solid var(--d-line);
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 8px;
  background: var(--d-item-bg);
}
.dsg-item.on {
  border-color: var(--d-accent);
  box-shadow: 0 0 0 2px var(--d-ring);
}
.dsg-hd {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.dsg-hd b {
  font-size: 13px;
  color: var(--d-t1);
}
.dsg-on {
  font-size: 10.5px;
  color: var(--d-accent);
  border: 1px solid currentColor;
  border-radius: 999px;
  padding: 0 6px;
  line-height: 1.6;
}
.dsg-lens {
  margin: 0 0 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--d-t1);
}
.dsg-kv {
  margin: 0 0 4px;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--d-t2);
  display: flex;
  gap: 8px;
}
.dsg-kv em {
  flex: 0 0 42px;
  font-style: normal;
  color: var(--d-t3);
}
.dsg-kv span {
  flex: 1;
  min-width: 0;
}
/* 细滚动条：暗色下默认白条太抢眼 */
.dsg::-webkit-scrollbar { width: 8px; }
.dsg::-webkit-scrollbar-thumb {
  background: var(--d-line);
  border-radius: 4px;
}
</style>
