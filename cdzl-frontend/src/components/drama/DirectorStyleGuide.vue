<script setup lang="ts">
import { computed } from 'vue'
import { NModal, NButton } from 'naive-ui'
import { DIRECTOR_STYLES, type AutoDirectorInfo } from '@/constants/directorStyles'
import { useDramaTheme } from '@/composables/useDramaTheme'

const props = defineProps<{
  show: boolean
  current?: string
  /** 当前自动模式的解析结果（仅当 current 为空时展示） */
  autoInfo?: AutoDirectorInfo
}>()
const emit = defineEmits<{ (e: 'update:show', v: boolean): void; (e: 'select', v: string): void }>()

const { isDark } = useDramaTheme()
// 含第一项「按题材自动选择」，点哪项就选哪项
const items = computed(() => DIRECTOR_STYLES)
const pick = (v: string) => {
  emit('select', v)
  emit('update:show', false)
}

/** 自动模式下给命中的导演卡片打标签（不改动按钮可用性，仍可一键锁定为手动风格） */
const autoTag = (value: string) => {
  if (!value || (props.current || '') !== '' || !props.autoInfo) return ''
  const t = props.autoInfo
  if (t.mainShort && (value === t.mainShort || t.mainShort.includes(value))) return '自动主风格'
  if (t.auxShort && (value === t.auxShort || t.auxShort.includes(value))) return '自动辅助'
  return ''
}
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
        <strong>点任意一项即可选用</strong>；选「按题材自动选择」则由模型按题材/画幅/受众挑 1 个主风格 + 1 个辅助风格，并在《导演定调.md》里说明理由。
      </p>
      <button
        v-for="s in items"
        :key="s.value"
        type="button"
        class="dsg-item"
        :class="{ on: s.value === (props.current || ''), auto: !s.value }"
        :disabled="s.value === (props.current || '')"
        @click="pick(s.value)"
      >
        <div class="dsg-hd">
          <b>{{ s.label }}</b>
          <span v-if="autoTag(s.value)" class="dsg-auto-tag">{{ autoTag(s.value) }}</span>
          <span v-if="s.value === (props.current || '')" class="dsg-on">当前使用</span>
          <span v-else class="dsg-pick">选用</span>
        </div>
        <p v-if="s.lens" class="dsg-lens">{{ s.lens }}</p>
        <p v-else class="dsg-lens">{{ s.hint }}</p>
        <div v-if="!s.value && autoInfo" class="dsg-auto-now">
          <div class="dsg-auto-now-t">{{ autoInfo.summary }}</div>
          <div v-if="autoInfo.sourceLabel" class="dsg-auto-now-s">{{ autoInfo.sourceLabel }}</div>
          <div v-if="autoInfo.reason" class="dsg-auto-now-r" :title="autoInfo.reason">{{ autoInfo.reason }}</div>
        </div>
        <p v-if="s.keywords" class="dsg-kv"><em>关键词</em><span>{{ s.keywords }}</span></p>
        <p v-if="s.fit" class="dsg-kv"><em>适用</em><span>{{ s.fit }}</span></p>
        <p v-if="s.boundary" class="dsg-kv"><em>边界</em><span>{{ s.boundary }}</span></p>
      </button>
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
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  max-height: 62vh;
  overflow-y: auto;
  padding-right: 6px;
}
@media (max-width: 640px) {
  .dsg { grid-template-columns: minmax(0, 1fr); }
}
/* 亮色（暖墨 + 琥珀） */
.dsg-light {
  --d-t1: #1c1a16;
  --d-t2: #4f4a41;
  --d-t3: #6f685c;
  --d-line: #e6e0d4;
  --d-tip-bg: #f6f2ea;
  --d-item-bg: #ffffff;
  --d-accent: #b45309;
  --d-ring: rgba(180, 83, 9, 0.12);
}
/* 暗色：弹层卡片底是 naive 深灰，描边用低透明白 */
.dsg-dark {
  --d-t1: #ece7dd;
  --d-t2: #ada698;
  --d-t3: #938b7e;
  --d-line: rgba(232, 226, 214, 0.14);
  --d-tip-bg: rgba(236, 231, 221, 0.05);
  --d-item-bg: rgba(236, 231, 221, 0.03);
  --d-accent: #e6a15b;
  --d-ring: rgba(230, 161, 91, 0.16);
}
.dsg-tip {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--d-t2);
  background: var(--d-tip-bg);
  border: 1px solid var(--d-line);
  border-radius: 8px;
  padding: 8px 10px;
}
.dsg-tip strong { color: var(--d-t1); font-weight: 600; }
.dsg-item {
  position: relative;
  display: block;
  width: 100%;
  text-align: left;
  font: inherit;
  color: inherit;
  cursor: pointer;
  border: 1px solid var(--d-line);
  border-radius: 8px;
  padding: 10px 12px;
  background: var(--d-item-bg);
  transition: border-color 0.15s, background 0.15s;
}
.dsg-item:hover:not(:disabled) {
  border-color: var(--d-t3);
  background: var(--d-tip-bg);
}
.dsg-item:focus-visible { outline: 2px solid var(--d-accent); outline-offset: 1px; }
.dsg-item:disabled { cursor: default; }
.dsg-item.on {
  border-color: var(--d-accent);
  background: var(--d-tip-bg);
  cursor: default;
}
.dsg-item.on::before {
  content: '';
  position: absolute;
  left: -1px;
  top: 10px;
  bottom: 10px;
  width: 2px;
  border-radius: 1px;
  background: var(--d-accent);
}
.dsg-item.auto { border-style: dashed; }
.dsg-auto-tag {
  font-size: 10.5px;
  border-radius: 4px;
  padding: 1px 5px;
  line-height: 1.5;
  color: var(--d-accent);
  background: transparent;
  border: 1px solid var(--d-line);
}
.dsg-auto-now {
  margin: 6px 0 8px;
  padding: 7px 9px;
  border-radius: 6px;
  background: var(--d-tip-bg);
  border: 1px dashed var(--d-line);
  cursor: default;
}
.dsg-auto-now-t { font-size: 12px; font-weight: 600; color: var(--d-t1); line-height: 1.55; }
.dsg-auto-now-s { font-size: 11px; color: var(--d-accent); margin-top: 2px; }
.dsg-auto-now-r {
  font-size: 11px;
  color: var(--d-t2);
  margin-top: 4px;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.dsg-pick {
  font-size: 10.5px;
  color: var(--d-accent);
  opacity: 0;
  transition: opacity 0.15s;
}
.dsg-item:hover .dsg-pick { opacity: 1; }
.dsg-hd {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.dsg-hd b {
  font-size: 13px;
  font-weight: 600;
  color: var(--d-t1);
}
.dsg-on {
  font-size: 10.5px;
  color: var(--d-accent);
  border: 1px solid color-mix(in srgb, var(--d-accent) 45%, transparent);
  border-radius: 4px;
  padding: 1px 5px;
  line-height: 1.5;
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
.dsg::-webkit-scrollbar { width: 8px; }
.dsg::-webkit-scrollbar-thumb {
  background: var(--d-line);
  border-radius: 4px;
}
</style>
