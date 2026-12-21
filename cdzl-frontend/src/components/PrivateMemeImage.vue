<template>
  <img v-if="src && !decodeFailed" v-bind="$attrs" :src="src" :key="src" :alt="alt" @error="decodeFailed = true" />
  <span v-else role="status" class="meme-image-status">{{ loading ? '图片加载中…' : failed || decodeFailed ? '图片不可用' : '暂无图片' }}</span>
  <a v-if="download && src && !decodeFailed" :href="src" :download="fileName">下载图片</a>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { loadMemeMedia } from '@/api/meme-media'
import { useMemePreview } from '@/api/meme-preview'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ owner: string | null | undefined; url: string | null | undefined; alt: string; download?: boolean }>()
const { src, loading, failed } = useMemePreview(() => props.owner, () => props.url, loadMemeMedia)
const fileName = computed(() => props.url?.split('/').pop() || 'meme')
const decodeFailed = ref(false)
watch(src, () => { decodeFailed.value = false }, { flush: 'sync' })
</script>
