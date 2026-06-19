<template>
  <div class="split-pane" :style="containerStyle">
    <div class="split-pane__panel" :style="leftStyle">
      <slot name="1" />
    </div>
    <div class="split-pane__panel" :style="rightStyle">
      <slot name="2" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  direction?: 'horizontal' | 'vertical'
  defaultSize?: number
  min?: number
  max?: number
}>(), {
  direction: 'horizontal',
  defaultSize: 0.5,
  min: 0.2,
  max: 0.8,
})

const isHorizontal = computed(() => props.direction === 'horizontal')

const containerStyle = computed(() => ({
  display: 'flex',
  flexDirection: (isHorizontal.value ? 'row' : 'column') as 'row' | 'column',
  width: '100%',
  height: '100%',
  overflow: 'hidden',
}))

const leftSize = computed(() => {
  const v = Math.max(props.min, Math.min(props.max, props.defaultSize))
  return `calc(${v * 100}%)`
})

const rightSize = computed(() => {
  const v = Math.max(props.min, Math.min(props.max, 1 - props.defaultSize))
  return `calc(${v * 100}%)`
})

const leftStyle = computed(() => ({
  [isHorizontal.value ? 'width' : 'height']: leftSize.value,
  [isHorizontal.value ? 'minWidth' : 'minHeight']: `calc(${props.min * 100}%)`,
  [isHorizontal.value ? 'maxWidth' : 'maxHeight']: `calc(${props.max * 100}%)`,
  overflow: 'auto',
}))

const rightStyle = computed(() => ({
  [isHorizontal.value ? 'width' : 'height']: rightSize.value,
  [isHorizontal.value ? 'minWidth' : 'minHeight']: `calc(${props.min * 100}%)`,
  [isHorizontal.value ? 'maxWidth' : 'maxHeight']: `calc(${props.max * 100}%)`,
  overflow: 'auto',
  flex: 1,
}))
</script>
