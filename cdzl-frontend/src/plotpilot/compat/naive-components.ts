/**
 * Naive UI → Element Plus 组件名兼容映射
 *
 * 森哥新代码（feedbackNotifier / StoryStructureTree 等）中
 * 脚本层通过 h() 直接引用 NButton/NSpace/NCollapse 等 Naive UI 组件名，
 * 此处映射到 Element Plus 等价组件，不改动核心业务逻辑。
 */
import type { VNodeChild } from 'vue'
import {
  ElButton,
  ElCollapse,
  ElCollapseItem,
  ElTag,
  ElTooltip,
  ElNotification,
  ElSpace,
} from 'element-plus'

// ── 类型别名 ──
export type DataTableColumns<T = any> = Array<{
  title?: string
  key?: string
  render?: (row: T, index: number) => VNodeChild
  width?: number | string
  [k: string]: any
}>

// ── 组件别名 ──
export const NButton = ElButton
export const NCollapse = ElCollapse
export const NCollapseItem = ElCollapseItem
export const NTag = ElTag
export const NTooltip = ElTooltip

// ── NSpace → el-space (Element Plus 有 ElSpace) ──
export const NSpace = ElSpace

// ── createDiscreteApi → ElNotification ──
export function createDiscreteApi(
  apis: string[],
  _opts?: Record<string, unknown>,
): Record<string, unknown> {
  const api: Record<string, unknown> = {}
  for (const name of apis) {
    if (name === 'notification') {
      // 模拟 Naive UI notification 的常用方法
      api.notification = {
        create: (opts: Record<string, unknown>) => {
          ElNotification({
            title: opts.title as string,
            message: typeof opts.description === 'function'
              ? (opts.description as () => ReturnType<typeof import('vue')['h']>)()
              : (opts.description as string),
            type: (opts.type as 'success' | 'warning' | 'error' | 'info') || 'error',
            duration: (opts.duration as number) ?? 4500,
            showClose: opts.closable as boolean ?? true,
          })
        },
        success: (opts: Record<string, unknown>) => {
          ElNotification({
            title: opts.title as string,
            message: opts.content as string,
            type: 'success',
            duration: (opts.duration as number) ?? 4500,
          })
        },
      }
    }
  }
  return api
}
