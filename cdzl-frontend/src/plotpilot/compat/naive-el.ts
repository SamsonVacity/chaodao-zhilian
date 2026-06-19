// Naive UI → Element Plus 消息/对话框/通知 兼容层
// 原版 PlotPilot 使用 useMessage/useDialog/useNotification
// cdzl-frontend 使用 Element Plus 全局 API

import { ElMessage, ElMessageBox, ElNotification } from 'element-plus'

export function useMessage() {
  return {
    success: (msg: string, opts?: any) => ElMessage({ type: 'success', message: msg, ...opts }),
    error: (msg: string, opts?: any) => ElMessage({ type: 'error', message: msg, ...opts }),
    warning: (msg: string, opts?: any) => ElMessage({ type: 'warning', message: msg, ...opts }),
    info: (msg: string, opts?: any) => ElMessage({ type: 'info', message: msg, ...opts }),
    loading: (msg: string, opts?: any) => ElMessage({ type: 'info', message: msg, duration: 0, ...opts }),
    destroyAll: () => ElMessage.closeAll(),
    create: (msg: string, opts?: any) => ElMessage({ message: msg, ...opts }),
  }
}

export function useDialog() {
  return {
    create: (opts: any) => {
      const { title, content, positiveText, negativeText, onPositiveClick, onNegativeClick, onClose, onMaskClick } = opts || {}
      return ElMessageBox.confirm(content || '', title || '', {
        confirmButtonText: positiveText || '确认',
        cancelButtonText: negativeText || '取消',
        type: opts?.type === 'warning' ? 'warning' : 'info',
      }).then(() => {
        onPositiveClick?.()
      }).catch(() => {
        onNegativeClick?.()
        onClose?.()
      })
    },
    success: (opts: any) => ElMessageBox.alert(opts?.content || '', opts?.title || '', { type: 'success', confirmButtonText: '确定' }),
    error: (opts: any) => ElMessageBox.alert(opts?.content || '', opts?.title || '', { type: 'error', confirmButtonText: '确定' }),
    warning: (opts: any) => ElMessageBox.alert(opts?.content || '', opts?.title || '', { type: 'warning', confirmButtonText: '确定' }),
    info: (opts: any) => ElMessageBox.alert(opts?.content || '', opts?.title || '', { type: 'info', confirmButtonText: '确定' }),
  }
}

export function useNotification() {
  return {
    success: (opts: any) => ElNotification({ type: 'success', title: opts?.title, message: opts?.content || opts?.description, ...opts }),
    error: (opts: any) => ElNotification({ type: 'error', title: opts?.title, message: opts?.content || opts?.description, ...opts }),
    warning: (opts: any) => ElNotification({ type: 'warning', title: opts?.title, message: opts?.content || opts?.description, ...opts }),
    info: (opts: any) => ElNotification({ type: 'info', title: opts?.title, message: opts?.content || opts?.description, ...opts }),
    create: (opts: any) => ElNotification(opts),
  }
}

export function useLoadingBar() {
  return {
    start: () => {},
    finish: () => {},
    error: () => {},
  }
}

export function useThemeVars() {
  return {
    primaryColor: '#4f46e5',
    primaryColorHover: '#6366f1',
    textColor1: '#0f172a',
    textColor2: '#475569',
    textColor3: '#64748b',
    borderColor: 'rgba(15, 23, 42, 0.09)',
  }
}
