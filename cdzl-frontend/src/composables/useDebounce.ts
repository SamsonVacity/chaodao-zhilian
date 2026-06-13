import { ref } from 'vue'

/**
 * 防抖 composable
 * @param fn 要防抖的函数
 * @param delay 延迟毫秒数，默认 300
 */
export function useDebounceFn<T extends (...args: any[]) => any>(fn: T, delay = 300) {
  let timer: ReturnType<typeof setTimeout> | null = null

  const debounced = (...args: Parameters<T>) => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      fn(...args)
      timer = null
    }, delay)
  }

  const cancel = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  return { debounced, cancel }
}

/**
 * 搜索防抖 composable
 * @param searchFn 搜索函数
 * @param delay 延迟毫秒数，默认 300
 */
export function useSearchDebounce(searchFn: () => void, delay = 300) {
  const searchQuery = ref('')
  const { debounced, cancel } = useDebounceFn(searchFn, delay)

  const onInput = () => {
    debounced()
  }

  const onClear = () => {
    searchQuery.value = ''
    searchFn()
  }

  const onEnter = () => {
    cancel()
    searchFn()
  }

  return { searchQuery, onInput, onClear, onEnter }
}
