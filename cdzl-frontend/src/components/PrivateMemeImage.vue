<template>
  <img v-if="src && !decodeFailed" v-bind="$attrs" :src="src" :key="src" :alt="alt" @load="onDecode" @error="onDecode" />
  <span v-else role="status" class="meme-image-status">
    {{ loading ? '图片加载中…' : failed || decodeFailed ? '图片不可用' : '暂无图片' }}
    <button v-if="failed || decodeFailed" type="button" @click.stop="retry++">重试加载</button>
  </span>
  <a v-if="download && src && decoded" :href="src" :download="fileName">下载图片</a>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { loadMemeMedia } from '@/api/meme-media'
import { useMemePreview } from '@/api/meme-preview'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ owner: string | null | undefined; url: string | null | undefined; alt: string; download?: boolean }>()
const retry = ref(0)
const { src, loading, failed } = useMemePreview(() => props.owner, () => props.url, loadMemeMedia, () => retry.value)
const fileName = computed(() => props.url?.split('/').pop() || 'meme')
const decodeFailed = ref(false)
const decoded = ref(false)
function onDecode(event: Event) {
  if ((event.currentTarget as HTMLImageElement).getAttribute('src') !== src.value) return
  decoded.value = event.type === 'load'
  decodeFailed.value = !decoded.value
}
watch(src, () => { decoded.value = false; decodeFailed.value = false }, { flush: 'sync' })
</script>
