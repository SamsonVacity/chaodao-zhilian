import { ref, watch } from 'vue'

/** Scope blob URLs to the current component and account. Never cache a response across logins. */
export function useMemePreview(
  owner: () => string | undefined | null,
  source: () => string | undefined | null,
  load: (url: string, signal: AbortSignal) => Promise<Blob>,
  retry: () => number = () => 0,
) {
  const src = ref('')
  const failed = ref(false)
  const loading = ref(false)
  watch([owner, source, retry] as const, async ([id, url], _, onCleanup) => {
    failed.value = false
    if (!id?.trim() || !url) return
    const controller = new AbortController()
    let objectUrl = ''
    onCleanup(() => {
      controller.abort()
      src.value = ''
      loading.value = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    })
    loading.value = true
    try {
      const blob = await load(url, controller.signal)
      if (controller.signal.aborted) return
      objectUrl = URL.createObjectURL(blob)
      src.value = objectUrl
    } catch {
      if (!controller.signal.aborted) failed.value = true
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  }, { immediate: true, flush: 'sync' })
  return { src, loading, failed }
}
