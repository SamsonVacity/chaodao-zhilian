import { ref, type Ref } from 'vue';

/**
 * 通用的异步状态管理 — loading / error / data 三态
 *
 * Usage:
 *   const { state, execute } = useAsyncState(() => api.fetchProjects());
 *   execute();
 *   // template: v-if="state.loading" / v-else-if="state.error" / v-else
 */
export interface AsyncState<T> {
  loading: boolean;
  error: string | null;
  data: T | null;
}

export function useAsyncState<T>(fn: () => Promise<T>) {
  const state = ref<AsyncState<T>>({
    loading: false,
    error: null,
    data: null,
  });

  async function execute(): Promise<T | null> {
    state.value = { loading: true, error: null, data: state.value.data };
    try {
      const result = await fn();
      state.value = { loading: false, error: null, data: result };
      return result;
    } catch (err: any) {
      const message = err?.message || err?.response?.data?.message || '请求失败';
      state.value = { loading: false, error: message, data: null };
      return null;
    }
  }

  function reset() {
    state.value = { loading: false, error: null, data: null };
  }

  return { state, execute, reset };
}
