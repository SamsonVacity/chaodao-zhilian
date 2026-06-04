import { ref, watch, onUnmounted, type Ref } from 'vue';

/**
 * 自动保存 — 内容变化后 debounce 自动保存
 * 
 * Usage:
 *   const { isDirty, saving, lastSaved } = useAutoSave(content, async (val) => {
 *     await api.saveChapter(projectId, chapterId, val);
 *   });
 */
export function useAutoSave(
  content: Ref<string>,
  saveFn: (content: string) => Promise<void>,
  { debounceMs = 5000, enabled = true } = {}
) {
  const isDirty = ref(false);
  const saving = ref(false);
  const lastSaved = ref<Date | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;

  const save = async () => {
    if (saving.value || !content.value) return;
    saving.value = true;
    try {
      await saveFn(content.value);
      isDirty.value = false;
      lastSaved.value = new Date();
    } catch {
      // silent fail, will retry next interval
    } finally {
      saving.value = false;
    }
  };

  watch(content, () => {
    if (!enabled) return;
    isDirty.value = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(save, debounceMs);
  });

  // Save before unload
  const beforeUnload = () => {
    if (isDirty.value) save();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', beforeUnload);
  }

  onUnmounted(() => {
    if (timer) clearTimeout(timer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', beforeUnload);
    }
  });

  return { isDirty, saving, lastSaved, save };
}
