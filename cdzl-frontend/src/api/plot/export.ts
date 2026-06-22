/**
 * 墨枢 PlotPilot 导出 API 封装
 */
import request from '../request'

// ============ Export ============
export const plotExportApi = {
  /** 导出小说为 DOCX */
  exportDocx: (novelId: string, options?: { includeBible?: boolean; includePlanning?: boolean }) =>
    request.get(`/api/v1/plot/export/${novelId}/docx`, {
      params: options,
      responseType: 'blob',
    }),

  /** 导出小说为 EPUB */
  exportEpub: (novelId: string, options?: { includeBible?: boolean; includePlanning?: boolean }) =>
    request.get(`/api/v1/plot/export/${novelId}/epub`, {
      params: options,
      responseType: 'blob',
    }),

  /** 导出小说为 PDF */
  exportPdf: (novelId: string, options?: { includeBible?: boolean; includePlanning?: boolean }) =>
    request.get(`/api/v1/plot/export/${novelId}/pdf`, {
      params: options,
      responseType: 'blob',
    }),

  /** 导出大纲为 Markdown */
  exportOutline: (novelId: string) =>
    request.get(`/api/v1/plot/export/${novelId}/outline`, {
      responseType: 'blob',
    }),

  /** 导出世界圣经为 JSON */
  exportBible: (novelId: string) =>
    request.get(`/api/v1/plot/export/${novelId}/bible`, {
      responseType: 'blob',
    }),
}

/**
 * 通用文件下载辅助函数
 * 将 blob 响应触发浏览器下载
 */
export function downloadFile(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.URL.revokeObjectURL(url)
}
